alter table public.purchase_requisitions
  add column if not exists requested_department_id uuid references public.departments(department_id) on delete set null,
  add column if not exists target_warehouse_id uuid references public.warehouses(warehouse_id) on delete set null;

create index if not exists purchase_requisitions_requested_department_idx
  on public.purchase_requisitions(requested_department_id, created_at desc);

create index if not exists purchase_requisitions_target_warehouse_idx
  on public.purchase_requisitions(target_warehouse_id, created_at desc);

comment on column public.purchase_requisitions.requested_department_id is 'Lĩnh vực / bộ phận yêu cầu nhập hàng cho phiếu mua.';
comment on column public.purchase_requisitions.target_warehouse_id is 'Kho đích mặc định khi nhận hàng thuộc phiếu mua.';
