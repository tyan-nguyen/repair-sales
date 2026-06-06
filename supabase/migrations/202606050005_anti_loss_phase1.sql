-- PHA 1 chống thất thoát: cờ mặt hàng, cấu hình trục, sổ linh kiện trên tài sản, ghi nhận thu xác.
-- Toàn bộ là THÊM MỚI (cột có default / bảng mới / hàm mới) — không phá luồng hiện tại.
-- Ràng buộc "nợ xác = 0 mới hoàn tất" KHÔNG bật ở pha này (sẽ wire ở Pha 2 cùng giao diện thu xác)
-- để tránh kẹt khi chưa có chỗ nhập xác.

-- 1) Cờ trên danh mục vật tư (KTMH cài lúc tạo/đồng bộ mặt hàng).
alter table public.item_master
  add column if not exists old_part_policy text not null default 'CONSUMABLE',
  add column if not exists track_on_asset boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'item_master_old_part_policy_check') then
    alter table public.item_master
      add constraint item_master_old_part_policy_check
      check (old_part_policy in ('CONSUMABLE', 'RETURN_REQUIRED', 'RETURN_OR_SCRAP'));
  end if;
end
$$;

comment on column public.item_master.old_part_policy is
  'CONSUMABLE: tiêu hao, không thu xác. RETURN_REQUIRED: phải thu xác, bắt buộc nhập kho. RETURN_OR_SCRAP: phải thu xác, được trả kho hoặc hủy + ảnh.';
comment on column public.item_master.track_on_asset is
  'true = linh kiện được theo dõi trong sổ asset_components (vd vỏ, bình điện, bơm).';

-- 2) Cấu hình trục: mẫu trên nhóm xe + ghi đè trên từng xe.
alter table public.asset_groups
  add column if not exists axle_config jsonb;
alter table public.assets
  add column if not exists axle_config_override jsonb;

comment on column public.asset_groups.axle_config is
  'Cấu hình trục mẫu của nhóm xe. Vd {"axles":[{"no":1,"steer":true,"dual":false},{"no":2,"steer":false,"dual":true}],"spares":1}';
comment on column public.assets.axle_config_override is
  'Ghi đè cấu hình trục cho xe đặc biệt; null = kế thừa từ nhóm.';

-- 3) Sổ linh kiện gắn trên tài sản.
create table if not exists public.asset_components (
  asset_component_id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(asset_id) on delete cascade,
  position_code text,
  position_label text,
  item_id uuid references public.item_master(item_id) on delete set null,
  serial_unit_id uuid references public.serial_units(serial_unit_id) on delete set null,
  self_tag_code text,
  spec text,
  status text not null default 'INSTALLED',
  installed_repair_id uuid references public.repair_requests(repair_id) on delete set null,
  installed_by uuid references auth.users(id) on delete set null,
  installed_at timestamptz not null default now(),
  removed_repair_id uuid references public.repair_requests(repair_id) on delete set null,
  removed_by uuid references auth.users(id) on delete set null,
  removed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_components_status_check check (status in ('INSTALLED', 'REMOVED'))
);

create index if not exists asset_components_asset_idx on public.asset_components(asset_id, status);
create index if not exists asset_components_serial_idx on public.asset_components(serial_unit_id);
-- chỉ 1 linh kiện đang gắn tại mỗi vị trí trên một xe
create unique index if not exists asset_components_one_per_position
  on public.asset_components(asset_id, position_code)
  where status = 'INSTALLED' and position_code is not null;

drop trigger if exists asset_components_set_updated_at on public.asset_components;
create trigger asset_components_set_updated_at
before update on public.asset_components
for each row execute function public.set_updated_at();

-- 4) Ghi nhận thu xác đồ cũ (thủ kho nhập xác về).
create table if not exists public.repair_part_return_events (
  repair_part_return_event_id uuid primary key default gen_random_uuid(),
  repair_id uuid not null references public.repair_requests(repair_id) on delete cascade,
  repair_part_request_id uuid references public.repair_part_requests(repair_part_request_id) on delete set null,
  asset_id uuid references public.assets(asset_id) on delete set null,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  qty_returned numeric(18,4) not null default 0,
  disposal text not null default 'RETURN_TO_SCRAP',
  scrap_warehouse_id uuid references public.warehouses(warehouse_id) on delete set null,
  serial_unit_id uuid references public.serial_units(serial_unit_id) on delete set null,
  evidence_url text,
  notes text,
  returned_by uuid references auth.users(id) on delete set null,
  returned_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repair_part_return_events_disposal_check check (disposal in ('RETURN_TO_SCRAP', 'SCRAPPED')),
  constraint repair_part_return_events_qty_check check (qty_returned >= 0)
);

create index if not exists repair_part_return_events_repair_idx on public.repair_part_return_events(repair_id, item_id);

drop trigger if exists repair_part_return_events_set_updated_at on public.repair_part_return_events;
create trigger repair_part_return_events_set_updated_at
before update on public.repair_part_return_events
for each row execute function public.set_updated_at();

-- 5) RLS cho 2 bảng mới (theo mẫu các bảng khác).
alter table public.asset_components enable row level security;
alter table public.repair_part_return_events enable row level security;

drop policy if exists asset_components_authenticated_all on public.asset_components;
create policy asset_components_authenticated_all on public.asset_components
for all to authenticated using (true) with check (true);

drop policy if exists repair_part_return_events_authenticated_all on public.repair_part_return_events;
create policy repair_part_return_events_authenticated_all on public.repair_part_return_events
for all to authenticated using (true) with check (true);

-- 6) Hàm tính "nợ xác" còn lại của một phiếu = (đã xuất loại phải thu) - (đã thu xác).
--    Dùng ở Pha 2 để chặn hoàn tất khi còn > 0.
create or replace function public.repair_outstanding_old_parts(p_repair_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  with required as (
    select coalesce(sum(rpr.qty_issued), 0) as qty
    from public.repair_part_requests rpr
    join public.item_master im on im.item_id = rpr.item_id
    where rpr.repair_id = p_repair_id
      and im.old_part_policy in ('RETURN_REQUIRED', 'RETURN_OR_SCRAP')
  ),
  returned as (
    select coalesce(sum(rre.qty_returned), 0) as qty
    from public.repair_part_return_events rre
    where rre.repair_id = p_repair_id
  )
  select greatest((select qty from required) - (select qty from returned), 0);
$$;

grant execute on function public.repair_outstanding_old_parts(uuid) to authenticated;
