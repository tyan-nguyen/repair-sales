-- Vertical Slice 1: quantity inventory basic flow + repair basic flow + cost request basic flow.
-- Scope guard: no sales flow, no serial records, no serial install/remove, no transfer, no approval runtime.

create type public.stock_transaction_type as enum (
  'PURCHASE_RECEIPT',
  'RESERVE_FOR_REPAIR',
  'ISSUE_TO_REPAIR',
  'RELEASE_RESERVATION'
);

create type public.stock_purpose_code as enum (
  'REPAIR',
  'PURCHASE',
  'ADJUSTMENT'
);

create type public.reservation_type as enum (
  'REPAIR'
);

create type public.reservation_status as enum (
  'ACTIVE',
  'CONSUMED',
  'RELEASED',
  'EXPIRED',
  'CANCELLED'
);

create type public.repair_status as enum (
  'NEW',
  'WAITING_MANAGER_CONFIRM',
  'DIAGNOSING',
  'WAITING_PLAN',
  'WAITING_PARTS',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED'
);

create type public.repair_plan_status as enum (
  'DRAFT',
  'APPROVED',
  'CANCELLED'
);

create type public.cost_request_status as enum (
  'DRAFT',
  'SUBMITTED',
  'CLOSED',
  'CANCELLED'
);

create table public.stock_balances (
  stock_balance_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(warehouse_id) on delete restrict,
  location_id uuid not null references public.locations(location_id) on delete restrict,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  qty_on_hand numeric(18,4) not null default 0,
  qty_reserved_repair numeric(18,4) not null default 0,
  qty_reserved_sales numeric(18,4) not null default 0,
  qty_available numeric(18,4) generated always as (qty_on_hand - qty_reserved_repair - qty_reserved_sales) stored,
  avg_cost numeric(18,4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stock_balances_qty_non_negative check (
    qty_on_hand >= 0
    and qty_reserved_repair >= 0
    and qty_reserved_sales >= 0
    and qty_on_hand >= qty_reserved_repair + qty_reserved_sales
  ),
  constraint stock_balances_avg_cost_non_negative check (avg_cost >= 0),
  constraint stock_balances_scope_unique unique (company_id, warehouse_id, location_id, item_id)
);

create table public.stock_transactions (
  txn_id uuid primary key default gen_random_uuid(),
  txn_type public.stock_transaction_type not null,
  txn_datetime timestamptz not null default now(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  qty numeric(18,4) not null,
  uom_id uuid references public.uoms(uom_id) on delete restrict,
  warehouse_from uuid references public.warehouses(warehouse_id) on delete restrict,
  location_from uuid references public.locations(location_id) on delete restrict,
  warehouse_to uuid references public.warehouses(warehouse_id) on delete restrict,
  location_to uuid references public.locations(location_id) on delete restrict,
  purpose_code public.stock_purpose_code not null,
  ref_doc_type text not null,
  ref_doc_id uuid not null,
  unit_cost numeric(18,4) not null default 0,
  extended_cost numeric(18,4) not null default 0,
  performed_by uuid references auth.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  constraint stock_transactions_qty_positive check (qty > 0),
  constraint stock_transactions_cost_non_negative check (unit_cost >= 0 and extended_cost >= 0),
  constraint stock_transactions_ref_doc_type_check check (ref_doc_type = upper(ref_doc_type) and ref_doc_type ~ '^[A-Z0-9_]{2,50}$')
);

create table public.repair_requests (
  repair_id uuid primary key default gen_random_uuid(),
  repair_code text not null unique,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  department_id uuid references public.departments(department_id) on delete set null,
  asset_id uuid references public.assets(asset_id) on delete restrict,
  reported_by uuid references auth.users(id) on delete set null,
  reported_at timestamptz not null default now(),
  symptoms text not null,
  urgency text not null default 'NORMAL',
  current_km numeric(18,2),
  status public.repair_status not null default 'NEW',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repair_requests_code_format check (repair_code = upper(repair_code) and repair_code ~ '^[A-Z]{2}-[A-Z0-9_]{2,20}-[0-9]{4}-[0-9]{6}$')
);

create table public.repair_diagnoses (
  diagnosis_id uuid primary key default gen_random_uuid(),
  repair_id uuid not null references public.repair_requests(repair_id) on delete cascade,
  diagnosed_by uuid references auth.users(id) on delete set null,
  diagnosed_at timestamptz not null default now(),
  fault_group text,
  root_cause_preliminary text,
  severity text,
  can_run boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.repair_plans (
  plan_id uuid primary key default gen_random_uuid(),
  repair_id uuid not null references public.repair_requests(repair_id) on delete cascade,
  plan_type text,
  execution_mode text,
  need_cost boolean not null default false,
  need_parts boolean not null default true,
  need_service boolean not null default false,
  estimated_cost numeric(18,2) not null default 0,
  estimated_downtime text,
  status public.repair_plan_status not null default 'DRAFT',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repair_plans_estimated_cost_non_negative check (estimated_cost >= 0)
);

create table public.repair_part_requests (
  repair_part_request_id uuid primary key default gen_random_uuid(),
  repair_id uuid not null references public.repair_requests(repair_id) on delete cascade,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(warehouse_id) on delete restrict,
  location_id uuid not null references public.locations(location_id) on delete restrict,
  qty_requested numeric(18,4) not null,
  qty_reserved numeric(18,4) not null default 0,
  qty_issued numeric(18,4) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repair_part_requests_qty_check check (
    qty_requested > 0
    and qty_reserved >= 0
    and qty_issued >= 0
    and qty_reserved + qty_issued <= qty_requested
  )
);

create table public.reservations (
  reservation_id uuid primary key default gen_random_uuid(),
  reservation_type public.reservation_type not null,
  source_doc_type text not null,
  source_doc_id uuid not null,
  repair_part_request_id uuid references public.repair_part_requests(repair_part_request_id) on delete cascade,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(warehouse_id) on delete restrict,
  location_id uuid not null references public.locations(location_id) on delete restrict,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  qty_reserved numeric(18,4) not null,
  status public.reservation_status not null default 'ACTIVE',
  reserved_at timestamptz not null default now(),
  reserved_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz,
  released_at timestamptz,
  release_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reservations_qty_positive check (qty_reserved > 0),
  constraint reservations_source_doc_type_check check (source_doc_type = upper(source_doc_type) and source_doc_type ~ '^[A-Z0-9_]{2,50}$')
);

create table public.cost_requests (
  cost_request_id uuid primary key default gen_random_uuid(),
  cost_request_code text not null unique,
  source_module text not null default 'REPAIR',
  source_repair_id uuid references public.repair_requests(repair_id) on delete restrict,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  department_id uuid references public.departments(department_id) on delete set null,
  cost_type_code text not null references public.cost_types(cost_type_code) on delete restrict,
  amount_estimated numeric(18,2) not null,
  vendor_id uuid references public.vendors(vendor_id) on delete set null,
  status public.cost_request_status not null default 'DRAFT',
  submitted_by uuid references auth.users(id) on delete set null,
  submitted_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cost_requests_amount_estimated_non_negative check (amount_estimated >= 0),
  constraint cost_requests_source_module_check check (source_module = 'REPAIR'),
  constraint cost_requests_code_format check (cost_request_code = upper(cost_request_code) and cost_request_code ~ '^[A-Z]{2}-[A-Z0-9_]{2,20}-[0-9]{4}-[0-9]{6}$')
);

create index stock_balances_item_id_idx on public.stock_balances(item_id);
create index stock_balances_warehouse_location_idx on public.stock_balances(warehouse_id, location_id);
create index stock_transactions_company_item_idx on public.stock_transactions(company_id, item_id);
create index stock_transactions_ref_doc_idx on public.stock_transactions(ref_doc_type, ref_doc_id);
create index stock_transactions_type_datetime_idx on public.stock_transactions(txn_type, txn_datetime);
create index repair_requests_company_status_idx on public.repair_requests(company_id, status);
create index repair_requests_asset_id_idx on public.repair_requests(asset_id);
create index repair_requests_department_id_idx on public.repair_requests(department_id);
create index repair_diagnoses_repair_id_idx on public.repair_diagnoses(repair_id);
create index repair_plans_repair_id_idx on public.repair_plans(repair_id);
create index repair_part_requests_repair_id_idx on public.repair_part_requests(repair_id);
create index repair_part_requests_item_id_idx on public.repair_part_requests(item_id);
create index repair_part_requests_source_idx on public.repair_part_requests(warehouse_id, location_id, item_id);
create index reservations_status_source_idx on public.reservations(status, source_doc_type, source_doc_id);
create index reservations_repair_part_request_id_idx on public.reservations(repair_part_request_id);
create index reservations_stock_scope_idx on public.reservations(company_id, warehouse_id, location_id, item_id);
create index cost_requests_source_repair_id_idx on public.cost_requests(source_repair_id);
create index cost_requests_company_status_idx on public.cost_requests(company_id, status);
create index cost_requests_cost_type_code_idx on public.cost_requests(cost_type_code);

create trigger stock_balances_set_updated_at before update on public.stock_balances for each row execute function public.set_updated_at();
create trigger repair_requests_set_updated_at before update on public.repair_requests for each row execute function public.set_updated_at();
create trigger repair_diagnoses_set_updated_at before update on public.repair_diagnoses for each row execute function public.set_updated_at();
create trigger repair_plans_set_updated_at before update on public.repair_plans for each row execute function public.set_updated_at();
create trigger repair_part_requests_set_updated_at before update on public.repair_part_requests for each row execute function public.set_updated_at();
create trigger reservations_set_updated_at before update on public.reservations for each row execute function public.set_updated_at();
create trigger cost_requests_set_updated_at before update on public.cost_requests for each row execute function public.set_updated_at();

create or replace function public.next_document_code(p_company_id uuid, p_doc_prefix text)
returns text
language plpgsql
as $$
declare
  v_company_code text;
  v_year integer := extract(year from now())::integer;
  v_next_no integer;
  v_prefix text := upper(trim(p_doc_prefix));
begin
  select company_code into v_company_code
  from public.companies
  where company_id = p_company_id;

  if v_company_code is null then
    raise exception 'Company not found';
  end if;

  insert into public.document_sequences (company_id, doc_prefix, year_no, current_no)
  values (p_company_id, v_prefix, v_year, 0)
  on conflict (company_id, doc_prefix, year_no) do nothing;

  update public.document_sequences
  set current_no = current_no + 1,
      updated_at = now()
  where company_id = p_company_id
    and doc_prefix = v_prefix
    and year_no = v_year
  returning current_no into v_next_no;

  return format('%s-%s-%s-%s', v_prefix, v_company_code, v_year, lpad(v_next_no::text, 6, '0'));
end;
$$;

create or replace function public.receive_quantity_stock(
  p_company_id uuid,
  p_warehouse_id uuid,
  p_location_id uuid,
  p_item_id uuid,
  p_qty numeric,
  p_unit_cost numeric,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_balance public.stock_balances%rowtype;
  v_item public.item_master%rowtype;
  v_txn_id uuid;
  v_old_qty numeric(18,4);
  v_old_avg_cost numeric(18,4);
  v_new_qty numeric(18,4);
  v_new_avg_cost numeric(18,4);
begin
  if p_qty <= 0 then
    raise exception 'Quantity must be greater than 0';
  end if;

  if p_unit_cost < 0 then
    raise exception 'Unit cost cannot be negative';
  end if;

  select * into v_item from public.item_master where item_id = p_item_id;
  if v_item.item_id is null then
    raise exception 'Item not found';
  end if;
  if v_item.manage_method <> 'QUANTITY' then
    raise exception 'Only QUANTITY items are supported in this slice';
  end if;

  if not exists (
    select 1
    from public.warehouses w
    join public.locations l on l.warehouse_id = w.warehouse_id
    where w.company_id = p_company_id
      and w.warehouse_id = p_warehouse_id
      and l.location_id = p_location_id
  ) then
    raise exception 'Warehouse/location does not belong to company';
  end if;

  insert into public.stock_balances (company_id, warehouse_id, location_id, item_id, qty_on_hand, avg_cost)
  values (p_company_id, p_warehouse_id, p_location_id, p_item_id, 0, 0)
  on conflict (company_id, warehouse_id, location_id, item_id) do nothing;

  select * into v_balance
  from public.stock_balances
  where company_id = p_company_id
    and warehouse_id = p_warehouse_id
    and location_id = p_location_id
    and item_id = p_item_id
  for update;

  v_old_qty := v_balance.qty_on_hand;
  v_old_avg_cost := v_balance.avg_cost;
  v_new_qty := v_old_qty + p_qty;
  v_new_avg_cost := case
    when v_new_qty = 0 then 0
    else ((v_old_qty * v_old_avg_cost) + (p_qty * p_unit_cost)) / v_new_qty
  end;

  update public.stock_balances
  set qty_on_hand = v_new_qty,
      avg_cost = v_new_avg_cost
  where stock_balance_id = v_balance.stock_balance_id;

  insert into public.stock_transactions (
    txn_type,
    company_id,
    item_id,
    qty,
    uom_id,
    warehouse_to,
    location_to,
    purpose_code,
    ref_doc_type,
    ref_doc_id,
    unit_cost,
    extended_cost,
    performed_by,
    notes
  )
  values (
    'PURCHASE_RECEIPT',
    p_company_id,
    p_item_id,
    p_qty,
    v_item.primary_uom_id,
    p_warehouse_id,
    p_location_id,
    'PURCHASE',
    'BASIC_RECEIPT',
    gen_random_uuid(),
    p_unit_cost,
    p_qty * p_unit_cost,
    auth.uid(),
    p_notes
  )
  returning txn_id into v_txn_id;

  return v_txn_id;
end;
$$;

create or replace function public.reserve_repair_stock(
  p_repair_part_request_id uuid,
  p_qty numeric,
  p_expires_at timestamptz default null
)
returns uuid
language plpgsql
as $$
declare
  v_part public.repair_part_requests%rowtype;
  v_repair public.repair_requests%rowtype;
  v_balance public.stock_balances%rowtype;
  v_item public.item_master%rowtype;
  v_reservation_id uuid;
begin
  if p_qty <= 0 then
    raise exception 'Reserve quantity must be greater than 0';
  end if;

  select * into v_part
  from public.repair_part_requests
  where repair_part_request_id = p_repair_part_request_id
  for update;

  if v_part.repair_part_request_id is null then
    raise exception 'Repair part request not found';
  end if;

  select * into v_repair from public.repair_requests where repair_id = v_part.repair_id;
  select * into v_item from public.item_master where item_id = v_part.item_id;
  if v_item.manage_method <> 'QUANTITY' then
    raise exception 'Only QUANTITY items are supported in this slice';
  end if;

  if v_part.qty_reserved + v_part.qty_issued + p_qty > v_part.qty_requested then
    raise exception 'Reserve quantity exceeds requested remaining quantity';
  end if;

  select * into v_balance
  from public.stock_balances
  where company_id = v_repair.company_id
    and warehouse_id = v_part.warehouse_id
    and location_id = v_part.location_id
    and item_id = v_part.item_id
  for update;

  if v_balance.stock_balance_id is null then
    raise exception 'No stock balance found';
  end if;

  if v_balance.qty_available < p_qty then
    raise exception 'Not enough available quantity';
  end if;

  update public.stock_balances
  set qty_reserved_repair = qty_reserved_repair + p_qty
  where stock_balance_id = v_balance.stock_balance_id;

  update public.repair_part_requests
  set qty_reserved = qty_reserved + p_qty
  where repair_part_request_id = p_repair_part_request_id;

  insert into public.reservations (
    reservation_type,
    source_doc_type,
    source_doc_id,
    repair_part_request_id,
    company_id,
    warehouse_id,
    location_id,
    item_id,
    qty_reserved,
    status,
    reserved_by,
    expires_at
  )
  values (
    'REPAIR',
    'REPAIR_REQUEST',
    v_repair.repair_id,
    p_repair_part_request_id,
    v_repair.company_id,
    v_part.warehouse_id,
    v_part.location_id,
    v_part.item_id,
    p_qty,
    'ACTIVE',
    auth.uid(),
    p_expires_at
  )
  returning reservation_id into v_reservation_id;

  insert into public.stock_transactions (
    txn_type,
    company_id,
    item_id,
    qty,
    uom_id,
    warehouse_from,
    location_from,
    purpose_code,
    ref_doc_type,
    ref_doc_id,
    unit_cost,
    extended_cost,
    performed_by
  )
  values (
    'RESERVE_FOR_REPAIR',
    v_repair.company_id,
    v_part.item_id,
    p_qty,
    v_item.primary_uom_id,
    v_part.warehouse_id,
    v_part.location_id,
    'REPAIR',
    'REPAIR_PART_REQUEST',
    p_repair_part_request_id,
    v_balance.avg_cost,
    p_qty * v_balance.avg_cost,
    auth.uid()
  );

  return v_reservation_id;
end;
$$;

create or replace function public.issue_repair_stock(
  p_repair_part_request_id uuid,
  p_qty numeric
)
returns uuid
language plpgsql
as $$
declare
  v_part public.repair_part_requests%rowtype;
  v_repair public.repair_requests%rowtype;
  v_balance public.stock_balances%rowtype;
  v_item public.item_master%rowtype;
  v_txn_id uuid;
begin
  if p_qty <= 0 then
    raise exception 'Issue quantity must be greater than 0';
  end if;

  select * into v_part
  from public.repair_part_requests
  where repair_part_request_id = p_repair_part_request_id
  for update;

  if v_part.repair_part_request_id is null then
    raise exception 'Repair part request not found';
  end if;

  select * into v_repair from public.repair_requests where repair_id = v_part.repair_id;
  select * into v_item from public.item_master where item_id = v_part.item_id;
  if v_item.manage_method <> 'QUANTITY' then
    raise exception 'Only QUANTITY items are supported in this slice';
  end if;

  if v_part.qty_reserved < p_qty then
    raise exception 'Issue quantity must be reserved first';
  end if;

  if v_part.qty_reserved <> p_qty then
    raise exception 'This slice issues the full reserved quantity at once';
  end if;

  select * into v_balance
  from public.stock_balances
  where company_id = v_repair.company_id
    and warehouse_id = v_part.warehouse_id
    and location_id = v_part.location_id
    and item_id = v_part.item_id
  for update;

  if v_balance.qty_on_hand < p_qty or v_balance.qty_reserved_repair < p_qty then
    raise exception 'Not enough reserved stock to issue';
  end if;

  update public.stock_balances
  set qty_on_hand = qty_on_hand - p_qty,
      qty_reserved_repair = qty_reserved_repair - p_qty
  where stock_balance_id = v_balance.stock_balance_id;

  update public.repair_part_requests
  set qty_reserved = qty_reserved - p_qty,
      qty_issued = qty_issued + p_qty
  where repair_part_request_id = p_repair_part_request_id;

  update public.reservations
  set status = 'CONSUMED',
      released_at = now(),
      release_reason = 'ISSUED_TO_REPAIR'
  where reservation_id in (
    select reservation_id
    from public.reservations
    where repair_part_request_id = p_repair_part_request_id
      and status = 'ACTIVE'
    order by reserved_at
    for update
  );

  insert into public.stock_transactions (
    txn_type,
    company_id,
    item_id,
    qty,
    uom_id,
    warehouse_from,
    location_from,
    purpose_code,
    ref_doc_type,
    ref_doc_id,
    unit_cost,
    extended_cost,
    performed_by
  )
  values (
    'ISSUE_TO_REPAIR',
    v_repair.company_id,
    v_part.item_id,
    p_qty,
    v_item.primary_uom_id,
    v_part.warehouse_id,
    v_part.location_id,
    'REPAIR',
    'REPAIR_PART_REQUEST',
    p_repair_part_request_id,
    v_balance.avg_cost,
    p_qty * v_balance.avg_cost,
    auth.uid()
  )
  returning txn_id into v_txn_id;

  update public.repair_requests
  set status = 'IN_PROGRESS'
  where repair_id = v_repair.repair_id
    and status <> 'COMPLETED';

  return v_txn_id;
end;
$$;

create or replace function public.create_repair_request(
  p_company_id uuid,
  p_department_id uuid,
  p_asset_id uuid,
  p_symptoms text,
  p_urgency text default 'NORMAL',
  p_current_km numeric default null
)
returns uuid
language plpgsql
as $$
declare
  v_repair_id uuid;
begin
  insert into public.repair_requests (
    repair_code,
    company_id,
    department_id,
    asset_id,
    reported_by,
    symptoms,
    urgency,
    current_km,
    status
  )
  values (
    public.next_document_code(p_company_id, 'SC'),
    p_company_id,
    p_department_id,
    p_asset_id,
    auth.uid(),
    p_symptoms,
    coalesce(nullif(trim(p_urgency), ''), 'NORMAL'),
    p_current_km,
    'NEW'
  )
  returning repair_id into v_repair_id;

  return v_repair_id;
end;
$$;

create or replace function public.create_cost_request_from_repair(
  p_repair_id uuid,
  p_cost_type_code text,
  p_amount_estimated numeric,
  p_vendor_id uuid default null,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_repair public.repair_requests%rowtype;
  v_cost_request_id uuid;
begin
  if p_amount_estimated < 0 then
    raise exception 'Estimated amount cannot be negative';
  end if;

  select * into v_repair from public.repair_requests where repair_id = p_repair_id;
  if v_repair.repair_id is null then
    raise exception 'Repair request not found';
  end if;

  insert into public.cost_requests (
    cost_request_code,
    source_module,
    source_repair_id,
    company_id,
    department_id,
    cost_type_code,
    amount_estimated,
    vendor_id,
    status,
    submitted_by,
    notes
  )
  values (
    public.next_document_code(v_repair.company_id, 'DC'),
    'REPAIR',
    p_repair_id,
    v_repair.company_id,
    v_repair.department_id,
    p_cost_type_code,
    p_amount_estimated,
    p_vendor_id,
    'DRAFT',
    auth.uid(),
    p_notes
  )
  returning cost_request_id into v_cost_request_id;

  update public.repair_requests
  set status = 'WAITING_PARTS'
  where repair_id = p_repair_id
    and status in ('NEW', 'WAITING_MANAGER_CONFIRM', 'DIAGNOSING', 'WAITING_PLAN');

  return v_cost_request_id;
end;
$$;

comment on table public.stock_balances is 'Vertical Slice 1 supports QUANTITY items only. SERIAL and SERVICE stock handling are out of scope.';
comment on table public.reservations is 'Vertical Slice 1 supports REPAIR reservations only.';
comment on table public.repair_part_requests is 'Quantity item requests for repair; reserve and issue through RPC only.';
