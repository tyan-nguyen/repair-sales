-- Thu hồi đồ cũ đã tháo (nhánh riêng, KHÔNG chặn hoàn tất phiếu).
-- Thủ kho xác nhận đã thu đồ cũ (đã đánh dấu REMOVED) về kho phế liệu.

alter table public.asset_components
  add column if not exists recovered_at timestamptz,
  add column if not exists recovered_by uuid references auth.users(id) on delete set null,
  add column if not exists recovery_warehouse_id uuid references public.warehouses(warehouse_id) on delete set null,
  add column if not exists recovery_disposal text;
