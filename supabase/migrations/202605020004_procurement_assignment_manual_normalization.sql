do $$
begin
  if not exists (select 1 from pg_type where typname = 'procurement_normalization_status_enum') then
    create type public.procurement_normalization_status_enum as enum (
      'UNMAPPED',
      'MAPPED_TO_EXISTING',
      'CREATED_AS_NEW_ITEM'
    );
  end if;
end
$$;

alter table public.purchase_requisitions
  add column if not exists assigned_purchase_staff_user_id uuid references auth.users(id) on delete set null;

comment on column public.purchase_requisitions.assigned_purchase_staff_user_id is
  'KTMH phụ trách chính phiếu mua này. Chỉ user này được thấy và thao tác nhánh KTMH của phiếu.';

alter table public.purchase_requisition_lines
  alter column item_id drop not null;

alter table public.purchase_requisition_lines
  add column if not exists manual_item_name text,
  add column if not exists manual_item_description text,
  add column if not exists normalization_status public.procurement_normalization_status_enum not null default 'MAPPED_TO_EXISTING',
  add column if not exists normalized_item_id uuid references public.item_master(item_id) on delete set null,
  add column if not exists normalized_by uuid references auth.users(id) on delete set null,
  add column if not exists normalized_at timestamptz,
  add column if not exists normalization_note text;

update public.purchase_requisition_lines
set normalization_status = 'MAPPED_TO_EXISTING'
where item_id is not null
  and normalization_status is distinct from 'MAPPED_TO_EXISTING';

comment on column public.purchase_requisition_lines.manual_item_name is
  'Tên vật tư nhập tay khi chưa có trong danh mục chung.';
comment on column public.purchase_requisition_lines.manual_item_description is
  'Mô tả gốc do người tạo phiếu nhập tay.';
comment on column public.purchase_requisition_lines.normalization_status is
  'Trạng thái chuẩn hóa dòng tay về danh mục vật tư dùng chung.';
comment on column public.purchase_requisition_lines.normalized_item_id is
  'Item danh mục đã được KTMH ghép chuẩn hóa từ dòng tay.';

create index if not exists purchase_requisitions_assigned_purchase_staff_idx
  on public.purchase_requisitions(assigned_purchase_staff_user_id, status, created_at desc);

create index if not exists purchase_requisition_lines_normalization_status_idx
  on public.purchase_requisition_lines(normalization_status, purchase_requisition_id);
