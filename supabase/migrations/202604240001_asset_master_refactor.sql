-- Asset master refactor for long-term asset dossier, repair, and asset use workflows.
-- Keep legacy columns compatible while adding richer asset metadata.

alter table public.assets
  add column if not exists default_location_id uuid references public.locations(location_id) on delete set null,
  add column if not exists manufacture_year integer,
  add column if not exists serial_no text,
  add column if not exists model text,
  add column if not exists origin_country text,
  add column if not exists warranty_period_months integer,
  add column if not exists supplier_vendor_id uuid references public.vendors(vendor_id) on delete set null,
  add column if not exists description text,
  add column if not exists owner_user_id uuid references auth.users(id) on delete set null,
  add column if not exists managing_department_id uuid references public.departments(department_id) on delete set null,
  add column if not exists maintenance_vendor_id uuid references public.vendors(vendor_id) on delete set null,
  add column if not exists maintenance_department_id uuid references public.departments(department_id) on delete set null,
  add column if not exists purchase_date date,
  add column if not exists in_service_date date,
  add column if not exists warranty_expiry_date date,
  add column if not exists deactivated_date date,
  add column if not exists active boolean;

update public.assets
set
  managing_department_id = coalesce(managing_department_id, department_id),
  department_id = coalesce(department_id, managing_department_id),
  active = coalesce(active, is_active, true);

alter table public.assets
  alter column active set default true;

update public.assets
set active = true
where active is null;

alter table public.assets
  alter column active set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'assets_manufacture_year_check'
  ) then
    alter table public.assets
      add constraint assets_manufacture_year_check
      check (manufacture_year is null or manufacture_year between 1950 and 2100);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'assets_warranty_period_months_check'
  ) then
    alter table public.assets
      add constraint assets_warranty_period_months_check
      check (warranty_period_months is null or warranty_period_months >= 0);
  end if;
end
$$;

create index if not exists assets_default_location_idx on public.assets(default_location_id);
create index if not exists assets_supplier_vendor_idx on public.assets(supplier_vendor_id);
create index if not exists assets_owner_user_idx on public.assets(owner_user_id);
create index if not exists assets_managing_department_idx on public.assets(managing_department_id);
create index if not exists assets_maintenance_vendor_idx on public.assets(maintenance_vendor_id);
create index if not exists assets_maintenance_department_idx on public.assets(maintenance_department_id);
create index if not exists assets_serial_no_idx on public.assets(serial_no);
create index if not exists assets_current_status_active_idx on public.assets(current_status, active);

create or replace function public.sync_asset_master_columns()
returns trigger
language plpgsql
as $$
declare
  v_base_date date;
begin
  if new.managing_department_id is null and new.department_id is not null then
    new.managing_department_id = new.department_id;
  end if;

  if new.department_id is null and new.managing_department_id is not null then
    new.department_id = new.managing_department_id;
  end if;

  if new.active is null and new.is_active is not null then
    new.active = new.is_active;
  end if;

  if new.is_active is null and new.active is not null then
    new.is_active = new.active;
  end if;

  if new.warranty_expiry_date is null and new.warranty_period_months is not null then
    v_base_date = coalesce(new.in_service_date, new.purchase_date);
    if v_base_date is not null then
      new.warranty_expiry_date = (v_base_date + make_interval(months => new.warranty_period_months))::date;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists assets_sync_asset_master_columns on public.assets;
create trigger assets_sync_asset_master_columns
before insert or update on public.assets
for each row execute function public.sync_asset_master_columns();

create table if not exists public.asset_documents (
  asset_document_id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(asset_id) on delete cascade,
  file_name text not null,
  file_url text not null,
  document_type text,
  note text,
  uploaded_by uuid references auth.users(id) on delete set null,
  uploaded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_documents_file_name_not_blank check (btrim(file_name) <> ''),
  constraint asset_documents_file_url_not_blank check (btrim(file_url) <> '')
);

create index if not exists asset_documents_asset_idx on public.asset_documents(asset_id, uploaded_at desc);
create index if not exists asset_documents_uploaded_by_idx on public.asset_documents(uploaded_by);

drop trigger if exists asset_documents_set_updated_at on public.asset_documents;
create trigger asset_documents_set_updated_at
before update on public.asset_documents
for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.asset_documents to authenticated;

alter table public.asset_documents enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'asset_documents'
      and policyname = 'dev authenticated all asset_documents'
  ) then
    create policy "dev authenticated all asset_documents"
      on public.asset_documents
      for all
      to authenticated
      using (true)
      with check (true);
  end if;
end
$$;

comment on column public.assets.default_location_id is 'Default warehouse/location where the asset normally stays.';
comment on column public.assets.serial_no is 'Separate technical serial number. Do not reuse plate_no.';
comment on column public.assets.plate_no is 'Vehicle plate number when applicable.';
comment on column public.assets.supplier_vendor_id is 'Supplier/vendor from which the asset was purchased.';
comment on column public.assets.managing_department_id is 'Current managing department for the asset. Synced with legacy department_id for backward compatibility.';
comment on column public.assets.owner_user_id is 'User currently responsible for the asset.';
comment on column public.assets.active is 'New canonical active flag. Synced with legacy is_active.';
comment on table public.asset_documents is 'Asset document metadata. File upload storage is outside scope for now.';

notify pgrst, 'reload schema';
