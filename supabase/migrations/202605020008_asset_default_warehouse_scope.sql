begin;

alter table public.assets
add column if not exists default_warehouse_id uuid null references public.warehouses(warehouse_id);

update public.assets as a
set default_warehouse_id = l.warehouse_id
from public.locations l
where a.default_warehouse_id is null
  and a.default_location_id = l.location_id;

create index if not exists idx_assets_default_warehouse_id on public.assets(default_warehouse_id);

commit;
