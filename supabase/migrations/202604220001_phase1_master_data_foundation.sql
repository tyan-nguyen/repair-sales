-- Phase 1: master data + config schema foundation.
-- This migration intentionally does not create inventory transactions,
-- stock balances, serial records, reservations, repair requests, sales orders,
-- purchase orders, or approval runtime logs.

create extension if not exists pgcrypto;

create type public.warehouse_type as enum (
  'MAIN',
  'REPAIR',
  'STORE',
  'BRANCH',
  'MOBILE',
  'TRANSIT'
);

create type public.location_type as enum (
  'SHELF',
  'BIN',
  'HOLD_REPAIR',
  'HOLD_SALES',
  'RECOVERY',
  'TRANSIT',
  'WARRANTY',
  'DISPOSAL',
  'ASSET'
);

create type public.item_manage_method as enum (
  'SERIAL',
  'QUANTITY',
  'SERVICE'
);

create type public.recovery_method as enum (
  'DETAIL',
  'QUANTITY',
  'NONE'
);

create type public.asset_type as enum (
  'VEHICLE',
  'EQUIPMENT',
  'TOOL',
  'OTHER'
);

create type public.asset_status as enum (
  'NORMAL',
  'WAITING_CHECK',
  'UNDER_REPAIR',
  'WAITING_ACCEPTANCE',
  'ACTIVE_AGAIN',
  'STOPPED'
);

create type public.approval_source_module as enum (
  'REPAIR',
  'PROCUREMENT',
  'SALES',
  'ADMIN'
);

create table public.companies (
  company_id uuid primary key default gen_random_uuid(),
  company_code text not null,
  company_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint companies_company_code_format check (company_code = upper(company_code) and company_code ~ '^[A-Z0-9_]{2,20}$'),
  constraint companies_company_code_unique unique (company_code)
);

create table public.departments (
  department_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  department_code text not null,
  department_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint departments_department_code_format check (department_code = upper(department_code) and department_code ~ '^[A-Z0-9_]{2,30}$'),
  constraint departments_company_code_unique unique (company_id, department_code)
);

create table public.roles (
  role_code text primary key,
  role_name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint roles_role_code_format check (role_code = upper(role_code) and role_code ~ '^[A-Z0-9_]{2,50}$')
);

create table public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email_login text not null,
  phone text,
  primary_company_id uuid references public.companies(company_id) on delete restrict,
  department_id uuid references public.departments(department_id) on delete set null,
  warehouse_scope jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_profiles_email_login_unique unique (email_login),
  constraint user_profiles_warehouse_scope_array check (jsonb_typeof(warehouse_scope) = 'array')
);

create table public.user_profile_roles (
  user_id uuid not null references public.user_profiles(user_id) on delete cascade,
  role_code text not null references public.roles(role_code) on delete restrict,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_code)
);

create table public.warehouses (
  warehouse_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  warehouse_code text not null,
  warehouse_name text not null,
  warehouse_type public.warehouse_type not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint warehouses_warehouse_code_format check (warehouse_code = upper(warehouse_code) and warehouse_code ~ '^[A-Z0-9_]{2,30}$'),
  constraint warehouses_company_code_unique unique (company_id, warehouse_code)
);

create table public.user_warehouse_scopes (
  user_id uuid not null references public.user_profiles(user_id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(warehouse_id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (user_id, warehouse_id)
);

create table public.locations (
  location_id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(warehouse_id) on delete restrict,
  parent_location_id uuid references public.locations(location_id) on delete restrict,
  location_code text not null,
  location_name text not null,
  location_type public.location_type not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint locations_location_code_format check (location_code = upper(location_code) and location_code ~ '^[A-Z0-9_]{2,40}$'),
  constraint locations_warehouse_code_unique unique (warehouse_id, location_code),
  constraint locations_parent_not_self check (parent_location_id is null or parent_location_id <> location_id)
);

create table public.item_groups (
  item_group_id uuid primary key default gen_random_uuid(),
  item_group_code text not null,
  item_group_name text not null,
  parent_group_id uuid references public.item_groups(item_group_id) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint item_groups_item_group_code_format check (item_group_code = upper(item_group_code) and item_group_code ~ '^[A-Z0-9_]{2,40}$'),
  constraint item_groups_item_group_code_unique unique (item_group_code),
  constraint item_groups_parent_not_self check (parent_group_id is null or parent_group_id <> item_group_id)
);

create table public.uoms (
  uom_id uuid primary key default gen_random_uuid(),
  uom_code text not null,
  uom_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uoms_uom_code_format check (uom_code = upper(uom_code) and uom_code ~ '^[A-Z0-9_]{1,20}$'),
  constraint uoms_uom_code_unique unique (uom_code)
);

create table public.item_master (
  item_id uuid primary key default gen_random_uuid(),
  item_code text not null,
  item_name text not null,
  item_group_id uuid not null references public.item_groups(item_group_id) on delete restrict,
  manage_method public.item_manage_method not null,
  can_sell boolean not null default false,
  can_use_for_repair boolean not null default true,
  allow_direct_use_from_vendor boolean not null default false,
  has_recovery boolean not null default false,
  recovery_method public.recovery_method not null default 'NONE',
  primary_uom_id uuid not null references public.uoms(uom_id) on delete restrict,
  handling_uom_id uuid references public.uoms(uom_id) on delete restrict,
  need_location_control boolean not null default true,
  need_asset_install_tracking boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint item_master_item_code_format check (item_code = upper(item_code) and item_code ~ '^[A-Z0-9_.-]{2,50}$'),
  constraint item_master_item_code_unique unique (item_code),
  constraint item_master_recovery_consistency check (
    (has_recovery = true and recovery_method <> 'NONE')
    or (has_recovery = false and recovery_method = 'NONE')
  ),
  constraint item_master_service_recovery_none check (
    manage_method <> 'SERVICE'
    or (has_recovery = false and recovery_method = 'NONE' and need_asset_install_tracking = false)
  )
);

create table public.uom_conversions (
  conversion_id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.item_master(item_id) on delete cascade,
  from_uom_id uuid not null references public.uoms(uom_id) on delete restrict,
  to_uom_id uuid not null references public.uoms(uom_id) on delete restrict,
  factor numeric(18,6) not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uom_conversions_factor_positive check (factor > 0),
  constraint uom_conversions_different_uom check (from_uom_id <> to_uom_id),
  constraint uom_conversions_item_from_to_unique unique (item_id, from_uom_id, to_uom_id)
);

create table public.vendors (
  vendor_id uuid primary key default gen_random_uuid(),
  vendor_code text not null,
  vendor_name text not null,
  contact_name text,
  phone text,
  email text,
  address text,
  tax_code text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vendors_vendor_code_format check (vendor_code = upper(vendor_code) and vendor_code ~ '^[A-Z0-9_]{2,40}$'),
  constraint vendors_vendor_code_unique unique (vendor_code)
);

create table public.customers (
  customer_id uuid primary key default gen_random_uuid(),
  customer_code text not null,
  customer_name text not null,
  contact_name text,
  phone text,
  email text,
  address text,
  tax_code text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_customer_code_format check (customer_code = upper(customer_code) and customer_code ~ '^[A-Z0-9_]{2,40}$'),
  constraint customers_customer_code_unique unique (customer_code)
);

create table public.assets (
  asset_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  department_id uuid references public.departments(department_id) on delete set null,
  asset_code text not null,
  asset_name text not null,
  plate_no text,
  asset_type public.asset_type not null default 'VEHICLE',
  current_status public.asset_status not null default 'NORMAL',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assets_asset_code_format check (asset_code = upper(asset_code) and asset_code ~ '^[A-Z0-9_.-]{2,50}$'),
  constraint assets_company_asset_code_unique unique (company_id, asset_code),
  constraint assets_company_plate_no_unique unique (company_id, plate_no)
);

create table public.asset_positions (
  position_id uuid primary key default gen_random_uuid(),
  asset_type public.asset_type not null,
  position_code text not null,
  position_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_positions_position_code_format check (position_code = upper(position_code) and position_code ~ '^[A-Z0-9_]{2,50}$'),
  constraint asset_positions_type_code_unique unique (asset_type, position_code)
);

create table public.asset_position_allowed_item_groups (
  position_id uuid not null references public.asset_positions(position_id) on delete cascade,
  item_group_id uuid not null references public.item_groups(item_group_id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (position_id, item_group_id)
);

create table public.cost_types (
  cost_type_code text primary key,
  cost_type_name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cost_types_cost_type_code_format check (cost_type_code = upper(cost_type_code) and cost_type_code ~ '^[A-Z0-9_]{2,50}$')
);

create table public.approval_policies (
  approval_policy_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  source_module public.approval_source_module not null,
  cost_type_code text not null references public.cost_types(cost_type_code) on delete restrict,
  min_amount numeric(18,2) not null default 0,
  max_amount numeric(18,2),
  approval_level integer not null,
  approver_role_code text not null references public.roles(role_code) on delete restrict,
  is_active boolean not null default true,
  effective_from date not null default current_date,
  effective_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint approval_policies_amount_range check (min_amount >= 0 and (max_amount is null or max_amount >= min_amount)),
  constraint approval_policies_level_positive check (approval_level > 0),
  constraint approval_policies_effective_range check (effective_to is null or effective_to >= effective_from),
  constraint approval_policies_route_level_unique unique (
    company_id,
    source_module,
    cost_type_code,
    min_amount,
    max_amount,
    approval_level,
    effective_from
  )
);

create table public.document_sequences (
  document_sequence_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  doc_prefix text not null,
  year_no integer not null,
  current_no integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint document_sequences_doc_prefix_format check (doc_prefix = upper(doc_prefix) and doc_prefix ~ '^[A-Z]{2,10}$'),
  constraint document_sequences_year_no_valid check (year_no between 2000 and 9999),
  constraint document_sequences_current_no_non_negative check (current_no >= 0),
  constraint document_sequences_company_prefix_year_unique unique (company_id, doc_prefix, year_no)
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create index departments_company_id_idx on public.departments(company_id);
create index user_profiles_primary_company_id_idx on public.user_profiles(primary_company_id);
create index user_profiles_department_id_idx on public.user_profiles(department_id);
create index user_profile_roles_role_code_idx on public.user_profile_roles(role_code);
create index warehouses_company_id_idx on public.warehouses(company_id);
create index user_warehouse_scopes_warehouse_id_idx on public.user_warehouse_scopes(warehouse_id);
create index locations_warehouse_id_idx on public.locations(warehouse_id);
create index locations_parent_location_id_idx on public.locations(parent_location_id);
create index item_groups_parent_group_id_idx on public.item_groups(parent_group_id);
create index item_master_item_group_id_idx on public.item_master(item_group_id);
create index item_master_manage_method_idx on public.item_master(manage_method);
create index item_master_primary_uom_id_idx on public.item_master(primary_uom_id);
create index item_master_handling_uom_id_idx on public.item_master(handling_uom_id);
create index uom_conversions_item_id_idx on public.uom_conversions(item_id);
create index uom_conversions_from_uom_id_idx on public.uom_conversions(from_uom_id);
create index uom_conversions_to_uom_id_idx on public.uom_conversions(to_uom_id);
create index assets_company_id_idx on public.assets(company_id);
create index assets_department_id_idx on public.assets(department_id);
create index asset_position_allowed_item_groups_item_group_id_idx on public.asset_position_allowed_item_groups(item_group_id);
create index approval_policies_route_idx on public.approval_policies(company_id, source_module, cost_type_code, min_amount, max_amount);
create index approval_policies_active_effective_lookup_idx on public.approval_policies(company_id, source_module, cost_type_code, is_active, effective_from, effective_to);
create index approval_policies_cost_type_code_idx on public.approval_policies(cost_type_code);
create index approval_policies_role_idx on public.approval_policies(approver_role_code);
create index document_sequences_lookup_idx on public.document_sequences(company_id, doc_prefix, year_no);

create trigger companies_set_updated_at before update on public.companies for each row execute function public.set_updated_at();
create trigger departments_set_updated_at before update on public.departments for each row execute function public.set_updated_at();
create trigger roles_set_updated_at before update on public.roles for each row execute function public.set_updated_at();
create trigger user_profiles_set_updated_at before update on public.user_profiles for each row execute function public.set_updated_at();
create trigger warehouses_set_updated_at before update on public.warehouses for each row execute function public.set_updated_at();
create trigger locations_set_updated_at before update on public.locations for each row execute function public.set_updated_at();
create trigger item_groups_set_updated_at before update on public.item_groups for each row execute function public.set_updated_at();
create trigger uoms_set_updated_at before update on public.uoms for each row execute function public.set_updated_at();
create trigger item_master_set_updated_at before update on public.item_master for each row execute function public.set_updated_at();
create trigger uom_conversions_set_updated_at before update on public.uom_conversions for each row execute function public.set_updated_at();
create trigger vendors_set_updated_at before update on public.vendors for each row execute function public.set_updated_at();
create trigger customers_set_updated_at before update on public.customers for each row execute function public.set_updated_at();
create trigger assets_set_updated_at before update on public.assets for each row execute function public.set_updated_at();
create trigger asset_positions_set_updated_at before update on public.asset_positions for each row execute function public.set_updated_at();
create trigger asset_position_allowed_item_groups_set_updated_at before update on public.asset_position_allowed_item_groups for each row execute function public.set_updated_at();
create trigger cost_types_set_updated_at before update on public.cost_types for each row execute function public.set_updated_at();
create trigger approval_policies_set_updated_at before update on public.approval_policies for each row execute function public.set_updated_at();
create trigger document_sequences_set_updated_at before update on public.document_sequences for each row execute function public.set_updated_at();

comment on table public.item_master is 'Phase 1 master data only. QUANTITY costing, SERIAL costing, stock balances, serial records, and stock transactions are implemented in later phases.';
comment on column public.item_master.manage_method is 'QUANTITY uses weighted average cost in Phase 2. SERIAL uses specific cost per serial in Phase 2. SERVICE does not enter stock balance.';
comment on table public.warehouses is 'Includes TRANSIT pseudo warehouse support, e.g. WH_TRANSIT, for V1 in-transit transfers.';
comment on table public.approval_policies is 'Configuration foundation for routing approval by company + source module + cost type + amount. Runtime approval logs are out of Phase 1.';
comment on table public.document_sequences is 'Document numbering foundation for <PREFIX>-<COMPANY_CODE>-<YYYY>-<NNNNNN>, scoped by company + prefix + year.';
comment on table public.asset_position_allowed_item_groups is 'Allows each asset position to accept multiple item groups for later install/remove validation.';
