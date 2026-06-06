alter table public.warehouses
  add column if not exists warehouse_purpose text not null default 'NORMAL_MATERIALS';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'warehouses_warehouse_purpose_check'
  ) then
    alter table public.warehouses
      add constraint warehouses_warehouse_purpose_check
      check (warehouse_purpose in ('NORMAL_MATERIALS', 'REPAIR_PARTS'));
  end if;
end $$;

update public.warehouses
set warehouse_purpose = 'REPAIR_PARTS'
where warehouse_type = 'REPAIR'
  and warehouse_purpose = 'NORMAL_MATERIALS';

create index if not exists warehouses_company_purpose_idx
  on public.warehouses(company_id, warehouse_purpose, is_active);

create index if not exists warehouses_department_purpose_idx
  on public.warehouses(department_id, warehouse_purpose, is_active);

comment on column public.warehouses.warehouse_purpose is 'Phân loại công dụng vận hành của kho: kho vật tư lĩnh vực hay kho phụ tùng sửa chữa.';
