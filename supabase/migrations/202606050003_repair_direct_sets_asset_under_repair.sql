-- Mục #2: Tạo phiếu sửa (đặc biệt tạo trực tiếp khi xe nằm bãi) -> tài sản chuyển "Đang sửa chữa".
-- Dùng trigger sau khi insert repair_requests để không phải viết lại hàm create_repair_request.
-- Bảo vệ: không đè nếu tài sản đang trong lượt sử dụng (IN_USE / IN_USE_WITH_FAULT / STANDBY_ON_SITE / STOPPED_DOWN)
--   -> các trạng thái đó do luồng "báo hư khi đang dùng" quyết định, không để phiếu sửa ghi đè nhầm.

create or replace function public.repair_request_set_asset_under_repair()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.asset_id is not null then
    update public.assets
    set current_status = 'UNDER_REPAIR'
    where asset_id = new.asset_id
      and current_status not in (
        'IN_USE',
        'IN_USE_WITH_FAULT',
        'STANDBY_ON_SITE',
        'STOPPED_DOWN',
        'UNDER_REPAIR'
      );
  end if;
  return new;
end;
$$;

drop trigger if exists repair_requests_set_asset_under_repair on public.repair_requests;
create trigger repair_requests_set_asset_under_repair
after insert on public.repair_requests
for each row execute function public.repair_request_set_asset_under_repair();
