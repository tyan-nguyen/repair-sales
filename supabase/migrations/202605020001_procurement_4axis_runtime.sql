-- Procurement 4-axis runtime foundation.
-- Scope:
-- 1) add purchase nature / tracking / delivery / accounting enums
-- 2) add role NV lấy hàng
-- 3) add default item-level procurement semantics
-- 4) add suggested/final semantics on purchase requisition lines
-- 5) add delivery receipt documents and identity pool foundation

do $$
begin
  if not exists (select 1 from pg_type where typname = 'purchase_nature_enum') then
    create type public.purchase_nature_enum as enum (
      'CONSUMABLE',
      'SPARE_PART',
      'RECOVERABLE_TOOL',
      'RETURNABLE_ASSET'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'tracking_mode_enum') then
    create type public.tracking_mode_enum as enum (
      'QTY',
      'UNIT_TRACKED'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'delivery_mode_enum') then
    create type public.delivery_mode_enum as enum (
      'TO_WAREHOUSE',
      'DIRECT_TO_SITE',
      'HANDOVER_DIRECT'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'accounting_treatment_enum') then
    create type public.accounting_treatment_enum as enum (
      'EXPENSE_NOW',
      'SPARE_PART_INVENTORY',
      'RECOVERABLE_TOOL',
      'FIXED_ASSET'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'delivery_receipt_status_enum') then
    create type public.delivery_receipt_status_enum as enum (
      'DRAFT',
      'IN_TRANSIT',
      'DELIVERED',
      'RECEIVED',
      'RECONCILED',
      'CANCELLED'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'identity_assignment_status_enum') then
    create type public.identity_assignment_status_enum as enum (
      'UNUSED',
      'ASSIGNED_PENDING_CONFIRM',
      'BOUND_CONFIRMED',
      'VOID'
    );
  end if;
end
$$;

insert into public.roles (role_code, role_name, description, is_active)
values ('PURCHASE_RUNNER', 'NV lấy hàng', 'Nhân viên đi mua / giao hàng, thao tác mobile-first theo phiếu giao hàng NCC.', true)
on conflict (role_code) do update
set role_name = excluded.role_name,
    description = excluded.description,
    is_active = excluded.is_active,
    updated_at = now();

alter table public.item_master
  add column if not exists purchase_nature_default public.purchase_nature_enum not null default 'CONSUMABLE',
  add column if not exists tracking_mode_default public.tracking_mode_enum not null default 'QTY',
  add column if not exists accounting_treatment_default public.accounting_treatment_enum not null default 'EXPENSE_NOW',
  add column if not exists allow_identity_pool boolean not null default false,
  add column if not exists requires_receiver_binding boolean not null default false,
  add column if not exists requires_holder_tracking boolean not null default false;

comment on column public.item_master.purchase_nature_default is
  'Default purchase nature suggested from item master.';
comment on column public.item_master.tracking_mode_default is
  'Default tracking mode suggested from item master. UNIT_TRACKED is broader than QR; QR is only one scanning medium.';
comment on column public.item_master.accounting_treatment_default is
  'Default accounting behavior for procurement lines.';
comment on column public.item_master.allow_identity_pool is
  'Whether unbound identity labels / QR pool may be used as a fallback for this item.';
comment on column public.item_master.requires_receiver_binding is
  'Whether direct delivery requires a concrete receiver target such as asset / repair issue / site receiver.';
comment on column public.item_master.requires_holder_tracking is
  'Whether holder / custody tracking is mandatory after handover.';

alter table public.purchase_requisition_lines
  add column if not exists purchase_nature_suggested public.purchase_nature_enum,
  add column if not exists tracking_mode_suggested public.tracking_mode_enum,
  add column if not exists delivery_mode_requested public.delivery_mode_enum,
  add column if not exists accounting_treatment_suggested public.accounting_treatment_enum,
  add column if not exists purchase_nature_final public.purchase_nature_enum,
  add column if not exists tracking_mode_final public.tracking_mode_enum,
  add column if not exists delivery_mode_final public.delivery_mode_enum,
  add column if not exists accounting_treatment_final public.accounting_treatment_enum,
  add column if not exists finalised_by_purchase_staff uuid references auth.users(id) on delete set null,
  add column if not exists finalised_at timestamptz,
  add column if not exists requested_by_user_id uuid references auth.users(id) on delete set null,
  add column if not exists requested_by_role_code text references public.roles(role_code) on delete set null,
  add column if not exists requested_for_department_id uuid references public.departments(department_id) on delete set null,
  add column if not exists receiver_label text,
  add column if not exists receiver_ref_type text,
  add column if not exists receiver_ref_id uuid,
  add column if not exists requires_return boolean not null default false,
  add column if not exists requires_identity_binding boolean not null default false;

comment on column public.purchase_requisition_lines.purchase_nature_suggested is
  'Initial nature proposed by requester or defaulted from item master.';
comment on column public.purchase_requisition_lines.tracking_mode_suggested is
  'Initial tracking mode proposed by requester or defaulted from item master.';
comment on column public.purchase_requisition_lines.delivery_mode_requested is
  'Requested delivery mode from the requester side.';
comment on column public.purchase_requisition_lines.accounting_treatment_suggested is
  'Initial accounting treatment suggestion from requester or defaulted from item master.';
comment on column public.purchase_requisition_lines.purchase_nature_final is
  'Final nature locked by purchase staff.';
comment on column public.purchase_requisition_lines.tracking_mode_final is
  'Final tracking mode locked by purchase staff.';
comment on column public.purchase_requisition_lines.delivery_mode_final is
  'Final delivery mode locked by purchase staff.';
comment on column public.purchase_requisition_lines.accounting_treatment_final is
  'Final accounting treatment locked by purchase staff.';
comment on column public.purchase_requisition_lines.receiver_label is
  'Human-readable receiver / destination label for direct delivery or immediate handover.';
comment on column public.purchase_requisition_lines.receiver_ref_type is
  'Polymorphic receiver target, e.g. REPAIR_ISSUE / ASSET / SITE / DEPARTMENT / USER.';
comment on column public.purchase_requisition_lines.receiver_ref_id is
  'Polymorphic receiver target id stored without FK to support multiple receiver domains.';

create index if not exists purchase_requisition_lines_final_flow_idx
  on public.purchase_requisition_lines(
    purchase_nature_final,
    tracking_mode_final,
    delivery_mode_final,
    accounting_treatment_final
  );

create table if not exists public.purchase_delivery_receipts (
  purchase_delivery_receipt_id uuid primary key default gen_random_uuid(),
  purchase_requisition_id uuid not null references public.purchase_requisitions(purchase_requisition_id) on delete cascade,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  vendor_id uuid references public.vendors(vendor_id) on delete set null,
  delivery_receipt_code text not null unique,
  status public.delivery_receipt_status_enum not null default 'DRAFT',
  delivery_mode public.delivery_mode_enum not null default 'TO_WAREHOUSE',
  created_by uuid references auth.users(id) on delete set null,
  runner_user_id uuid references auth.users(id) on delete set null,
  delivered_at timestamptz,
  received_at timestamptz,
  received_by uuid references auth.users(id) on delete set null,
  reconciled_at timestamptz,
  reconciled_by uuid references auth.users(id) on delete set null,
  receiver_label text,
  receiver_ref_type text,
  receiver_ref_id uuid,
  receiver_confirmed_by_name text,
  receiver_confirmation_note text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.purchase_delivery_receipt_lines (
  purchase_delivery_receipt_line_id uuid primary key default gen_random_uuid(),
  purchase_delivery_receipt_id uuid not null references public.purchase_delivery_receipts(purchase_delivery_receipt_id) on delete cascade,
  purchase_requisition_line_id uuid not null references public.purchase_requisition_lines(purchase_requisition_line_id) on delete cascade,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  qty_sent numeric(18,4) not null default 0,
  qty_received numeric(18,4) not null default 0,
  unit_cost numeric(18,4) not null default 0,
  warehouse_id uuid references public.warehouses(warehouse_id) on delete set null,
  location_id uuid references public.locations(location_id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_delivery_receipt_lines_qty_check check (qty_sent >= 0 and qty_received >= 0),
  constraint purchase_delivery_receipt_lines_unit_cost_check check (unit_cost >= 0)
);

create table if not exists public.purchase_delivery_receipt_documents (
  purchase_delivery_receipt_document_id uuid primary key default gen_random_uuid(),
  purchase_delivery_receipt_id uuid not null references public.purchase_delivery_receipts(purchase_delivery_receipt_id) on delete cascade,
  document_type text not null,
  file_name text not null,
  file_url text not null,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.identity_pool_units (
  identity_pool_unit_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  identity_code text not null unique,
  qr_code text not null unique,
  status public.identity_assignment_status_enum not null default 'UNUSED',
  reserved_for_item_id uuid references public.item_master(item_id) on delete set null,
  reserved_for_ref_type text,
  reserved_for_ref_id uuid,
  bound_serial_unit_id uuid references public.serial_units(serial_unit_id) on delete set null,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz,
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  evidence_photo_url text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists purchase_delivery_receipts_requisition_idx
  on public.purchase_delivery_receipts(purchase_requisition_id, status, delivery_mode);
create index if not exists purchase_delivery_receipts_runner_idx
  on public.purchase_delivery_receipts(runner_user_id, status, created_at desc);
create index if not exists purchase_delivery_receipt_lines_receipt_idx
  on public.purchase_delivery_receipt_lines(purchase_delivery_receipt_id);
create index if not exists identity_pool_units_status_idx
  on public.identity_pool_units(company_id, status, reserved_for_item_id);

create trigger purchase_delivery_receipts_set_updated_at
before update on public.purchase_delivery_receipts
for each row execute function public.set_updated_at();

create trigger purchase_delivery_receipt_lines_set_updated_at
before update on public.purchase_delivery_receipt_lines
for each row execute function public.set_updated_at();

create trigger identity_pool_units_set_updated_at
before update on public.identity_pool_units
for each row execute function public.set_updated_at();

alter table public.purchase_delivery_receipts enable row level security;
alter table public.purchase_delivery_receipt_lines enable row level security;
alter table public.purchase_delivery_receipt_documents enable row level security;
alter table public.identity_pool_units enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'purchase_delivery_receipts'
      and policyname = 'dev authenticated all purchase_delivery_receipts'
  ) then
    create policy "dev authenticated all purchase_delivery_receipts"
      on public.purchase_delivery_receipts
      for all to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'purchase_delivery_receipt_lines'
      and policyname = 'dev authenticated all purchase_delivery_receipt_lines'
  ) then
    create policy "dev authenticated all purchase_delivery_receipt_lines"
      on public.purchase_delivery_receipt_lines
      for all to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'purchase_delivery_receipt_documents'
      and policyname = 'dev authenticated all purchase_delivery_receipt_documents'
  ) then
    create policy "dev authenticated all purchase_delivery_receipt_documents"
      on public.purchase_delivery_receipt_documents
      for all to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'identity_pool_units'
      and policyname = 'dev authenticated all identity_pool_units'
  ) then
    create policy "dev authenticated all identity_pool_units"
      on public.identity_pool_units
      for all to authenticated
      using (true)
      with check (true);
  end if;
end
$$;
