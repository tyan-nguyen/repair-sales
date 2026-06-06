-- Procurement + QR location runtime.
-- Scope:
-- 1) item min/reorder configuration
-- 2) location QR codes for put-away / picking
-- 3) purchase requisition -> purchase order -> multi-batch receipt
-- 4) quantity + serial receiving into exact warehouse/location

do $$
begin
  if not exists (select 1 from pg_type where typname = 'procurement_source_type') then
    create type public.procurement_source_type as enum ('MANUAL', 'MIN_STOCK', 'REPAIR_DEMAND');
  end if;

  if not exists (select 1 from pg_type where typname = 'purchase_requisition_status') then
    create type public.purchase_requisition_status as enum (
      'DRAFT',
      'SUBMITTED',
      'ORDERING',
      'PARTIAL_RECEIVED',
      'COMPLETED',
      'CANCELLED'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'purchase_order_status') then
    create type public.purchase_order_status as enum (
      'DRAFT',
      'ORDERED',
      'PARTIAL_RECEIVED',
      'RECEIVING_DONE',
      'COMPLETED',
      'CANCELLED'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'purchase_receipt_status') then
    create type public.purchase_receipt_status as enum ('OPEN', 'COMPLETED', 'CANCELLED');
  end if;

  if not exists (select 1 from pg_type where typname = 'serial_unit_status') then
    create type public.serial_unit_status as enum (
      'IN_STOCK',
      'RESERVED_REPAIR',
      'ISSUED_REPAIR',
      'SOLD',
      'INSTALLED',
      'SCRAPPED'
    );
  end if;
end;
$$;

insert into public.roles (role_code, role_name, description, is_active)
values ('PURCHASE_STAFF', 'KTMH', 'Đặt hàng, chốt PO và làm việc với nhà cung cấp.', true)
on conflict (role_code) do update
set role_name = excluded.role_name,
    description = excluded.description,
    is_active = excluded.is_active,
    updated_at = now();

alter table public.item_master
  add column if not exists min_stock_qty numeric(18,4) not null default 0,
  add column if not exists reorder_qty numeric(18,4) not null default 0,
  add column if not exists allow_qr_print boolean not null default false;

alter table public.item_master
  drop constraint if exists item_master_min_stock_non_negative,
  drop constraint if exists item_master_reorder_qty_non_negative;

alter table public.item_master
  add constraint item_master_min_stock_non_negative check (min_stock_qty >= 0),
  add constraint item_master_reorder_qty_non_negative check (reorder_qty >= 0);

alter table public.locations
  add column if not exists qr_code text;

update public.locations l
set qr_code = upper(w.warehouse_code || '-' || l.location_code)
from public.warehouses w
where l.warehouse_id = w.warehouse_id
  and (l.qr_code is null or btrim(l.qr_code) = '');

alter table public.locations
  drop constraint if exists locations_qr_code_format;

alter table public.locations
  add constraint locations_qr_code_format check (
    qr_code is null
    or (qr_code = upper(qr_code) and qr_code ~ '^[A-Z0-9_.:-]{4,80}$')
  );

create unique index if not exists locations_qr_code_unique_idx
  on public.locations (qr_code)
  where qr_code is not null;

create table if not exists public.purchase_requisitions (
  purchase_requisition_id uuid primary key default gen_random_uuid(),
  requisition_code text not null unique,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  source_type public.procurement_source_type not null default 'MANUAL',
  status public.purchase_requisition_status not null default 'DRAFT',
  created_by uuid references auth.users(id) on delete set null,
  submitted_by uuid references auth.users(id) on delete set null,
  submitted_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_requisitions_code_format check (
    requisition_code = upper(requisition_code)
    and requisition_code ~ '^[A-Z]{2,6}-[A-Z0-9_]{2,20}-[0-9]{4}-[0-9]{6}$'
  )
);

create table if not exists public.purchase_requisition_lines (
  purchase_requisition_line_id uuid primary key default gen_random_uuid(),
  purchase_requisition_id uuid not null references public.purchase_requisitions(purchase_requisition_id) on delete cascade,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  source_type public.procurement_source_type not null default 'MANUAL',
  source_repair_part_request_id uuid references public.repair_part_requests(repair_part_request_id) on delete set null,
  requested_qty numeric(18,4) not null,
  ordered_qty numeric(18,4) not null default 0,
  received_qty numeric(18,4) not null default 0,
  preferred_vendor_id uuid references public.vendors(vendor_id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_requisition_lines_qty_check check (
    requested_qty > 0
    and ordered_qty >= 0
    and received_qty >= 0
  )
);

create table if not exists public.purchase_orders (
  purchase_order_id uuid primary key default gen_random_uuid(),
  purchase_order_code text not null unique,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  purchase_requisition_id uuid references public.purchase_requisitions(purchase_requisition_id) on delete set null,
  vendor_id uuid references public.vendors(vendor_id) on delete set null,
  status public.purchase_order_status not null default 'DRAFT',
  ordered_by uuid references auth.users(id) on delete set null,
  ordered_at timestamptz,
  receiving_closed_by uuid references auth.users(id) on delete set null,
  receiving_closed_at timestamptz,
  completed_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_orders_code_format check (
    purchase_order_code = upper(purchase_order_code)
    and purchase_order_code ~ '^[A-Z]{2,6}-[A-Z0-9_]{2,20}-[0-9]{4}-[0-9]{6}$'
  )
);

create table if not exists public.purchase_order_lines (
  purchase_order_line_id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders(purchase_order_id) on delete cascade,
  purchase_requisition_line_id uuid references public.purchase_requisition_lines(purchase_requisition_line_id) on delete set null,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  qty_ordered numeric(18,4) not null,
  qty_received numeric(18,4) not null default 0,
  estimated_unit_price numeric(18,4) not null default 0,
  actual_unit_price numeric(18,4) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_order_lines_qty_check check (qty_ordered > 0 and qty_received >= 0),
  constraint purchase_order_lines_price_check check (estimated_unit_price >= 0 and actual_unit_price >= 0)
);

create table if not exists public.purchase_receipts (
  purchase_receipt_id uuid primary key default gen_random_uuid(),
  purchase_receipt_code text not null unique,
  purchase_order_id uuid not null references public.purchase_orders(purchase_order_id) on delete cascade,
  receipt_batch_no integer not null,
  status public.purchase_receipt_status not null default 'OPEN',
  received_by uuid references auth.users(id) on delete set null,
  received_at timestamptz not null default now(),
  completed_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_receipts_batch_positive check (receipt_batch_no > 0),
  constraint purchase_receipts_order_batch_unique unique (purchase_order_id, receipt_batch_no)
);

create table if not exists public.purchase_receipt_lines (
  purchase_receipt_line_id uuid primary key default gen_random_uuid(),
  purchase_receipt_id uuid not null references public.purchase_receipts(purchase_receipt_id) on delete cascade,
  purchase_order_line_id uuid not null references public.purchase_order_lines(purchase_order_line_id) on delete cascade,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(warehouse_id) on delete restrict,
  location_id uuid not null references public.locations(location_id) on delete restrict,
  qty_received numeric(18,4) not null,
  unit_cost numeric(18,4) not null default 0,
  qr_print_requested boolean not null default false,
  qr_label text,
  stock_txn_id uuid references public.stock_transactions(txn_id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_receipt_lines_qty_positive check (qty_received > 0),
  constraint purchase_receipt_lines_unit_cost_non_negative check (unit_cost >= 0)
);

create table if not exists public.serial_units (
  serial_unit_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  purchase_receipt_line_id uuid references public.purchase_receipt_lines(purchase_receipt_line_id) on delete set null,
  warehouse_id uuid not null references public.warehouses(warehouse_id) on delete restrict,
  location_id uuid not null references public.locations(location_id) on delete restrict,
  serial_no text not null,
  qr_code text not null,
  status public.serial_unit_status not null default 'IN_STOCK',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint serial_units_serial_unique unique (item_id, serial_no),
  constraint serial_units_qr_code_unique unique (qr_code)
);

create index if not exists purchase_requisitions_company_status_idx
  on public.purchase_requisitions(company_id, status, source_type);
create index if not exists purchase_requisition_lines_requisition_idx
  on public.purchase_requisition_lines(purchase_requisition_id);
create index if not exists purchase_requisition_lines_source_repair_idx
  on public.purchase_requisition_lines(source_repair_part_request_id);
create index if not exists purchase_orders_company_status_idx
  on public.purchase_orders(company_id, status);
create index if not exists purchase_orders_requisition_idx
  on public.purchase_orders(purchase_requisition_id);
create index if not exists purchase_order_lines_po_idx
  on public.purchase_order_lines(purchase_order_id);
create index if not exists purchase_receipts_po_status_idx
  on public.purchase_receipts(purchase_order_id, status);
create index if not exists purchase_receipt_lines_receipt_idx
  on public.purchase_receipt_lines(purchase_receipt_id);
create index if not exists serial_units_stock_scope_idx
  on public.serial_units(company_id, item_id, warehouse_id, location_id, status);

create trigger purchase_requisitions_set_updated_at before update on public.purchase_requisitions for each row execute function public.set_updated_at();
create trigger purchase_requisition_lines_set_updated_at before update on public.purchase_requisition_lines for each row execute function public.set_updated_at();
create trigger purchase_orders_set_updated_at before update on public.purchase_orders for each row execute function public.set_updated_at();
create trigger purchase_order_lines_set_updated_at before update on public.purchase_order_lines for each row execute function public.set_updated_at();
create trigger purchase_receipts_set_updated_at before update on public.purchase_receipts for each row execute function public.set_updated_at();
create trigger purchase_receipt_lines_set_updated_at before update on public.purchase_receipt_lines for each row execute function public.set_updated_at();
create trigger serial_units_set_updated_at before update on public.serial_units for each row execute function public.set_updated_at();

create or replace function public.refresh_purchase_requisition_status(p_purchase_requisition_id uuid)
returns public.purchase_requisition_status
language plpgsql
as $$
declare
  v_requested numeric(18,4);
  v_received numeric(18,4);
  v_ordered numeric(18,4);
  v_status public.purchase_requisition_status;
begin
  select
    coalesce(sum(requested_qty), 0),
    coalesce(sum(received_qty), 0),
    coalesce(sum(ordered_qty), 0)
  into v_requested, v_received, v_ordered
  from public.purchase_requisition_lines
  where purchase_requisition_id = p_purchase_requisition_id;

  v_status := case
    when v_requested = 0 then 'DRAFT'
    when v_received >= v_requested then 'COMPLETED'
    when v_received > 0 then 'PARTIAL_RECEIVED'
    when v_ordered > 0 then 'ORDERING'
    else 'SUBMITTED'
  end;

  update public.purchase_requisitions
  set status = v_status
  where purchase_requisition_id = p_purchase_requisition_id;

  return v_status;
end;
$$;

create or replace function public.refresh_purchase_order_status(p_purchase_order_id uuid)
returns public.purchase_order_status
language plpgsql
as $$
declare
  v_ordered numeric(18,4);
  v_received numeric(18,4);
  v_current public.purchase_order_status;
  v_status public.purchase_order_status;
begin
  select status into v_current
  from public.purchase_orders
  where purchase_order_id = p_purchase_order_id
  for update;

  if v_current is null then
    raise exception 'Purchase order not found';
  end if;

  if v_current in ('RECEIVING_DONE', 'COMPLETED', 'CANCELLED') then
    return v_current;
  end if;

  select
    coalesce(sum(qty_ordered), 0),
    coalesce(sum(qty_received), 0)
  into v_ordered, v_received
  from public.purchase_order_lines
  where purchase_order_id = p_purchase_order_id;

  v_status := case
    when v_ordered = 0 then 'DRAFT'
    when v_received = 0 then 'ORDERED'
    else 'PARTIAL_RECEIVED'
  end;

  update public.purchase_orders
  set status = v_status
  where purchase_order_id = p_purchase_order_id;

  return v_status;
end;
$$;

create or replace function public.receive_procurement_stock(
  p_company_id uuid,
  p_warehouse_id uuid,
  p_location_id uuid,
  p_item_id uuid,
  p_qty numeric,
  p_unit_cost numeric,
  p_ref_doc_type text,
  p_ref_doc_id uuid,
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

  if v_item.manage_method = 'SERVICE' then
    raise exception 'SERVICE items cannot be stocked';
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
    upper(trim(p_ref_doc_type)),
    p_ref_doc_id,
    p_unit_cost,
    p_qty * p_unit_cost,
    auth.uid(),
    p_notes
  )
  returning txn_id into v_txn_id;

  return v_txn_id;
end;
$$;

create or replace function public.create_purchase_order_from_requisition(
  p_purchase_requisition_id uuid,
  p_vendor_id uuid default null,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_requisition public.purchase_requisitions%rowtype;
  v_line public.purchase_requisition_lines%rowtype;
  v_purchase_order_id uuid;
  v_company_id uuid;
begin
  select * into v_requisition
  from public.purchase_requisitions
  where purchase_requisition_id = p_purchase_requisition_id
  for update;

  if v_requisition.purchase_requisition_id is null then
    raise exception 'Purchase requisition not found';
  end if;

  v_company_id := v_requisition.company_id;

  insert into public.purchase_orders (
    purchase_order_code,
    company_id,
    purchase_requisition_id,
    vendor_id,
    status,
    ordered_by,
    ordered_at,
    notes
  )
  values (
    public.next_document_code(v_company_id, 'PO'),
    v_company_id,
    p_purchase_requisition_id,
    p_vendor_id,
    'ORDERED',
    auth.uid(),
    now(),
    p_notes
  )
  returning purchase_order_id into v_purchase_order_id;

  for v_line in
    select *
    from public.purchase_requisition_lines
    where purchase_requisition_id = p_purchase_requisition_id
      and requested_qty > ordered_qty
    order by created_at
  loop
    insert into public.purchase_order_lines (
      purchase_order_id,
      purchase_requisition_line_id,
      item_id,
      qty_ordered,
      notes
    )
    values (
      v_purchase_order_id,
      v_line.purchase_requisition_line_id,
      v_line.item_id,
      v_line.requested_qty - v_line.ordered_qty,
      v_line.notes
    );

    update public.purchase_requisition_lines
    set ordered_qty = requested_qty
    where purchase_requisition_line_id = v_line.purchase_requisition_line_id;
  end loop;

  perform public.refresh_purchase_requisition_status(p_purchase_requisition_id);

  return v_purchase_order_id;
end;
$$;

create or replace function public.create_purchase_receipt_batch(
  p_purchase_order_id uuid,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_po public.purchase_orders%rowtype;
  v_next_batch integer;
  v_receipt_id uuid;
begin
  select * into v_po
  from public.purchase_orders
  where purchase_order_id = p_purchase_order_id
  for update;

  if v_po.purchase_order_id is null then
    raise exception 'Purchase order not found';
  end if;

  select coalesce(max(receipt_batch_no), 0) + 1
  into v_next_batch
  from public.purchase_receipts
  where purchase_order_id = p_purchase_order_id;

  insert into public.purchase_receipts (
    purchase_receipt_code,
    purchase_order_id,
    receipt_batch_no,
    status,
    received_by,
    notes
  )
  values (
    public.next_document_code(v_po.company_id, 'PGR'),
    p_purchase_order_id,
    v_next_batch,
    'OPEN',
    auth.uid(),
    p_notes
  )
  returning purchase_receipt_id into v_receipt_id;

  return v_receipt_id;
end;
$$;

create or replace function public.receive_purchase_order_line(
  p_purchase_receipt_id uuid,
  p_purchase_order_line_id uuid,
  p_qty numeric,
  p_warehouse_id uuid,
  p_location_id uuid,
  p_unit_cost numeric,
  p_print_qr boolean default false,
  p_notes text default null,
  p_serial_nos text[] default null
)
returns uuid
language plpgsql
as $$
declare
  v_receipt public.purchase_receipts%rowtype;
  v_po public.purchase_orders%rowtype;
  v_line public.purchase_order_lines%rowtype;
  v_requisition_line public.purchase_requisition_lines%rowtype;
  v_item public.item_master%rowtype;
  v_receipt_line_id uuid;
  v_stock_txn_id uuid;
  v_current_serial text;
  v_new_actual_price numeric(18,4);
begin
  if p_qty <= 0 then
    raise exception 'Quantity must be greater than 0';
  end if;

  select * into v_receipt
  from public.purchase_receipts
  where purchase_receipt_id = p_purchase_receipt_id
  for update;

  if v_receipt.purchase_receipt_id is null then
    raise exception 'Purchase receipt not found';
  end if;

  if v_receipt.status <> 'OPEN' then
    raise exception 'Receipt batch is not open';
  end if;

  select * into v_line
  from public.purchase_order_lines
  where purchase_order_line_id = p_purchase_order_line_id
  for update;

  if v_line.purchase_order_line_id is null then
    raise exception 'Purchase order line not found';
  end if;

  if v_line.purchase_order_id <> v_receipt.purchase_order_id then
    raise exception 'Receipt line does not belong to this purchase order';
  end if;

  if v_line.qty_received + p_qty > v_line.qty_ordered then
    raise exception 'Received quantity exceeds ordered quantity';
  end if;

  select * into v_po
  from public.purchase_orders
  where purchase_order_id = v_line.purchase_order_id
  for update;

  select * into v_item
  from public.item_master
  where item_id = v_line.item_id;

  if v_item.manage_method = 'SERVICE' then
    raise exception 'SERVICE items cannot be received into stock';
  end if;

  if v_item.manage_method = 'SERIAL' then
    if p_qty <> trunc(p_qty) then
      raise exception 'SERIAL items must be received by whole units';
    end if;
    if coalesce(array_length(p_serial_nos, 1), 0) <> p_qty::integer then
      raise exception 'Serial list count must match quantity received';
    end if;
  end if;

  insert into public.purchase_receipt_lines (
    purchase_receipt_id,
    purchase_order_line_id,
    item_id,
    warehouse_id,
    location_id,
    qty_received,
    unit_cost,
    qr_print_requested,
    qr_label,
    notes
  )
  values (
    p_purchase_receipt_id,
    p_purchase_order_line_id,
    v_line.item_id,
    p_warehouse_id,
    p_location_id,
    p_qty,
    p_unit_cost,
    p_print_qr,
    case when p_print_qr then 'PRINT_QR' else null end,
    p_notes
  )
  returning purchase_receipt_line_id into v_receipt_line_id;

  v_stock_txn_id := public.receive_procurement_stock(
    v_po.company_id,
    p_warehouse_id,
    p_location_id,
    v_line.item_id,
    p_qty,
    p_unit_cost,
    'PURCHASE_RECEIPT_LINE',
    v_receipt_line_id,
    p_notes
  );

  update public.purchase_receipt_lines
  set stock_txn_id = v_stock_txn_id
  where purchase_receipt_line_id = v_receipt_line_id;

  if v_item.manage_method = 'SERIAL' then
    foreach v_current_serial in array p_serial_nos loop
      insert into public.serial_units (
        company_id,
        item_id,
        purchase_receipt_line_id,
        warehouse_id,
        location_id,
        serial_no,
        qr_code,
        status,
        notes
      )
      values (
        v_po.company_id,
        v_line.item_id,
        v_receipt_line_id,
        p_warehouse_id,
        p_location_id,
        upper(trim(v_current_serial)),
        upper(trim(v_item.item_code || '-' || trim(v_current_serial))),
        'IN_STOCK',
        p_notes
      );
    end loop;
  end if;

  v_new_actual_price := case
    when v_line.qty_received + p_qty = 0 then 0
    else ((v_line.qty_received * v_line.actual_unit_price) + (p_qty * p_unit_cost)) / (v_line.qty_received + p_qty)
  end;

  update public.purchase_order_lines
  set qty_received = qty_received + p_qty,
      actual_unit_price = v_new_actual_price
  where purchase_order_line_id = p_purchase_order_line_id;

  if v_line.purchase_requisition_line_id is not null then
    update public.purchase_requisition_lines
    set received_qty = received_qty + p_qty
    where purchase_requisition_line_id = v_line.purchase_requisition_line_id
    returning * into v_requisition_line;

    perform public.refresh_purchase_requisition_status(v_requisition_line.purchase_requisition_id);
  end if;

  perform public.refresh_purchase_order_status(v_line.purchase_order_id);

  return v_receipt_line_id;
end;
$$;

create or replace function public.complete_purchase_receipt_batch(
  p_purchase_receipt_id uuid
)
returns uuid
language plpgsql
as $$
declare
  v_receipt public.purchase_receipts%rowtype;
begin
  select * into v_receipt
  from public.purchase_receipts
  where purchase_receipt_id = p_purchase_receipt_id
  for update;

  if v_receipt.purchase_receipt_id is null then
    raise exception 'Purchase receipt not found';
  end if;

  update public.purchase_receipts
  set status = 'COMPLETED',
      completed_by = auth.uid(),
      completed_at = now()
  where purchase_receipt_id = p_purchase_receipt_id;

  return p_purchase_receipt_id;
end;
$$;

create or replace function public.close_purchase_order_receiving(
  p_purchase_order_id uuid
)
returns uuid
language plpgsql
as $$
declare
  v_po public.purchase_orders%rowtype;
begin
  select * into v_po
  from public.purchase_orders
  where purchase_order_id = p_purchase_order_id
  for update;

  if v_po.purchase_order_id is null then
    raise exception 'Purchase order not found';
  end if;

  update public.purchase_orders
  set status = 'RECEIVING_DONE',
      receiving_closed_by = auth.uid(),
      receiving_closed_at = now()
  where purchase_order_id = p_purchase_order_id;

  return p_purchase_order_id;
end;
$$;

create or replace function public.complete_purchase_order(
  p_purchase_order_id uuid,
  p_vendor_id uuid default null,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_po public.purchase_orders%rowtype;
  v_req_id uuid;
begin
  select * into v_po
  from public.purchase_orders
  where purchase_order_id = p_purchase_order_id
  for update;

  if v_po.purchase_order_id is null then
    raise exception 'Purchase order not found';
  end if;

  update public.purchase_orders
  set vendor_id = coalesce(p_vendor_id, vendor_id),
      notes = coalesce(p_notes, notes),
      status = 'COMPLETED',
      completed_by = auth.uid(),
      completed_at = now()
  where purchase_order_id = p_purchase_order_id;

  v_req_id := v_po.purchase_requisition_id;
  if v_req_id is not null then
    perform public.refresh_purchase_requisition_status(v_req_id);
  end if;

  return p_purchase_order_id;
end;
$$;
