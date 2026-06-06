-- Sales runtime + QR outbound for quantity + serial items.
-- Scope:
-- 1) create sales order
-- 2) issue quantity from exact warehouse/location
-- 3) issue serial by item QR or serial QR
-- 4) track issued serials per sales line

do $$
begin
  if not exists (select 1 from pg_type where typname = 'sales_order_status') then
    create type public.sales_order_status as enum ('DRAFT', 'ISSUING', 'PARTIAL_ISSUED', 'COMPLETED', 'CANCELLED');
  end if;

  if not exists (
    select 1
    from pg_enum e
    join pg_type t on t.oid = e.enumtypid
    where t.typname = 'stock_transaction_type'
      and e.enumlabel = 'ISSUE_TO_SALE'
  ) then
    alter type public.stock_transaction_type add value 'ISSUE_TO_SALE';
  end if;

  if not exists (
    select 1
    from pg_enum e
    join pg_type t on t.oid = e.enumtypid
    where t.typname = 'stock_purpose_code'
      and e.enumlabel = 'SALES'
  ) then
    alter type public.stock_purpose_code add value 'SALES';
  end if;
end;
$$;

insert into public.roles (role_code, role_name, description, is_active)
values ('SALES_STAFF', 'Bán hàng', 'Tạo đơn bán và phối hợp kho xuất hàng.', true)
on conflict (role_code) do update
set role_name = excluded.role_name,
    description = excluded.description,
    is_active = excluded.is_active,
    updated_at = now();

create table if not exists public.sales_orders (
  sales_order_id uuid primary key default gen_random_uuid(),
  sales_order_code text not null unique,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  customer_id uuid references public.customers(customer_id) on delete set null,
  status public.sales_order_status not null default 'DRAFT',
  ordered_by uuid references auth.users(id) on delete set null,
  ordered_at timestamptz not null default now(),
  completed_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sales_orders_code_format check (
    sales_order_code = upper(sales_order_code)
    and sales_order_code ~ '^[A-Z]{2,6}-[A-Z0-9_]{2,20}-[0-9]{4}-[0-9]{6}$'
  )
);

create table if not exists public.sales_order_lines (
  sales_order_line_id uuid primary key default gen_random_uuid(),
  sales_order_id uuid not null references public.sales_orders(sales_order_id) on delete cascade,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  qty_ordered numeric(18,4) not null,
  qty_issued numeric(18,4) not null default 0,
  unit_price numeric(18,4) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sales_order_lines_qty_positive check (qty_ordered > 0 and qty_issued >= 0 and qty_issued <= qty_ordered),
  constraint sales_order_lines_unit_price_non_negative check (unit_price >= 0)
);

create table if not exists public.sales_order_line_serial_units (
  sales_order_line_serial_unit_id uuid primary key default gen_random_uuid(),
  sales_order_line_id uuid not null references public.sales_order_lines(sales_order_line_id) on delete cascade,
  serial_unit_id uuid not null references public.serial_units(serial_unit_id) on delete restrict,
  stock_txn_id uuid references public.stock_transactions(txn_id) on delete set null,
  issued_at timestamptz not null default now(),
  issued_by uuid references auth.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sales_order_line_serial_units_unique unique (sales_order_line_id, serial_unit_id)
);

create index if not exists sales_orders_company_status_idx
  on public.sales_orders(company_id, status, ordered_at desc);
create index if not exists sales_order_lines_order_idx
  on public.sales_order_lines(sales_order_id);
create index if not exists sales_order_line_serial_units_line_idx
  on public.sales_order_line_serial_units(sales_order_line_id, issued_at desc);
create index if not exists sales_order_line_serial_units_serial_idx
  on public.sales_order_line_serial_units(serial_unit_id);

create trigger sales_orders_set_updated_at before update on public.sales_orders for each row execute function public.set_updated_at();
create trigger sales_order_lines_set_updated_at before update on public.sales_order_lines for each row execute function public.set_updated_at();
create trigger sales_order_line_serial_units_set_updated_at before update on public.sales_order_line_serial_units for each row execute function public.set_updated_at();

create or replace function public.refresh_sales_order_status(
  p_sales_order_id uuid
)
returns public.sales_order_status
language plpgsql
as $$
declare
  v_ordered numeric(18,4);
  v_issued numeric(18,4);
  v_status public.sales_order_status;
begin
  select coalesce(sum(qty_ordered), 0), coalesce(sum(qty_issued), 0)
  into v_ordered, v_issued
  from public.sales_order_lines
  where sales_order_id = p_sales_order_id;

  if v_ordered = 0 then
    v_status := 'DRAFT';
  elsif v_issued = 0 then
    v_status := 'ISSUING';
  elsif v_issued < v_ordered then
    v_status := 'PARTIAL_ISSUED';
  else
    v_status := 'COMPLETED';
  end if;

  update public.sales_orders
  set status = v_status,
      completed_by = case when v_status = 'COMPLETED' then auth.uid() else completed_by end,
      completed_at = case when v_status = 'COMPLETED' then coalesce(completed_at, now()) else null end
  where sales_order_id = p_sales_order_id;

  return v_status;
end;
$$;

create or replace function public.create_sales_order(
  p_company_id uuid,
  p_customer_id uuid default null,
  p_notes text default null,
  p_lines jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
as $$
declare
  v_sales_order_id uuid;
  v_line jsonb;
  v_item public.item_master%rowtype;
  v_qty numeric(18,4);
  v_price numeric(18,4);
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Sales order requires at least one line';
  end if;

  insert into public.sales_orders (
    sales_order_code,
    company_id,
    customer_id,
    status,
    ordered_by,
    notes
  )
  values (
    public.next_document_code(p_company_id, 'SO'),
    p_company_id,
    p_customer_id,
    'ISSUING',
    auth.uid(),
    p_notes
  )
  returning sales_order_id into v_sales_order_id;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_qty := coalesce((v_line ->> 'qty_ordered')::numeric, 0);
    v_price := coalesce((v_line ->> 'unit_price')::numeric, 0);

    if v_qty <= 0 then
      raise exception 'Sales line quantity must be greater than 0';
    end if;

    select * into v_item
    from public.item_master
    where item_id = (v_line ->> 'item_id')::uuid;

    if v_item.item_id is null then
      raise exception 'Sales line item not found';
    end if;

    if not v_item.can_sell then
      raise exception 'Item % is not allowed for sales', v_item.item_code;
    end if;

    if v_item.manage_method = 'SERVICE' then
      raise exception 'SERVICE item cannot be issued from warehouse in this sales slice';
    end if;

    insert into public.sales_order_lines (
      sales_order_id,
      item_id,
      qty_ordered,
      unit_price,
      notes
    )
    values (
      v_sales_order_id,
      v_item.item_id,
      v_qty,
      v_price,
      nullif(v_line ->> 'notes', '')
    );
  end loop;

  perform public.refresh_sales_order_status(v_sales_order_id);
  return v_sales_order_id;
end;
$$;

create or replace function public.issue_sales_quantity(
  p_sales_order_line_id uuid,
  p_qty numeric,
  p_warehouse_id uuid,
  p_location_id uuid,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_line public.sales_order_lines%rowtype;
  v_order public.sales_orders%rowtype;
  v_item public.item_master%rowtype;
  v_balance public.stock_balances%rowtype;
  v_txn_id uuid;
begin
  if p_qty <= 0 then
    raise exception 'Issue quantity must be greater than 0';
  end if;

  select * into v_line
  from public.sales_order_lines
  where sales_order_line_id = p_sales_order_line_id
  for update;

  if v_line.sales_order_line_id is null then
    raise exception 'Sales order line not found';
  end if;

  select * into v_order
  from public.sales_orders
  where sales_order_id = v_line.sales_order_id
  for update;

  select * into v_item
  from public.item_master
  where item_id = v_line.item_id;

  if v_item.manage_method <> 'QUANTITY' then
    raise exception 'Use serial issue flow for SERIAL items';
  end if;

  if v_line.qty_issued + p_qty > v_line.qty_ordered then
    raise exception 'Issue quantity exceeds ordered quantity';
  end if;

  select * into v_balance
  from public.stock_balances
  where company_id = v_order.company_id
    and warehouse_id = p_warehouse_id
    and location_id = p_location_id
    and item_id = v_line.item_id
  for update;

  if v_balance.stock_balance_id is null then
    raise exception 'No stock source found';
  end if;

  if v_balance.qty_available < p_qty then
    raise exception 'Not enough available quantity';
  end if;

  update public.stock_balances
  set qty_on_hand = qty_on_hand - p_qty
  where stock_balance_id = v_balance.stock_balance_id;

  update public.sales_order_lines
  set qty_issued = qty_issued + p_qty
  where sales_order_line_id = p_sales_order_line_id;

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
    performed_by,
    notes
  )
  values (
    'ISSUE_TO_SALE',
    v_order.company_id,
    v_line.item_id,
    p_qty,
    v_item.primary_uom_id,
    p_warehouse_id,
    p_location_id,
    'SALES',
    'SALES_ORDER_LINE',
    p_sales_order_line_id,
    v_balance.avg_cost,
    p_qty * v_balance.avg_cost,
    auth.uid(),
    p_notes
  )
  returning txn_id into v_txn_id;

  perform public.refresh_sales_order_status(v_order.sales_order_id);
  return v_txn_id;
end;
$$;

create or replace function public.issue_sales_serial_unit(
  p_sales_order_line_id uuid,
  p_serial_unit_id uuid default null,
  p_serial_qr_code text default null,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_line public.sales_order_lines%rowtype;
  v_order public.sales_orders%rowtype;
  v_item public.item_master%rowtype;
  v_serial public.serial_units%rowtype;
  v_balance public.stock_balances%rowtype;
  v_txn_id uuid;
begin
  select * into v_line
  from public.sales_order_lines
  where sales_order_line_id = p_sales_order_line_id
  for update;

  if v_line.sales_order_line_id is null then
    raise exception 'Sales order line not found';
  end if;

  select * into v_order
  from public.sales_orders
  where sales_order_id = v_line.sales_order_id
  for update;

  select * into v_item
  from public.item_master
  where item_id = v_line.item_id;

  if v_item.manage_method <> 'SERIAL' then
    raise exception 'This sales line is not a SERIAL item';
  end if;

  if v_line.qty_issued + 1 > v_line.qty_ordered then
    raise exception 'Issued quantity exceeds ordered quantity';
  end if;

  if p_serial_unit_id is not null then
    select * into v_serial
    from public.serial_units
    where serial_unit_id = p_serial_unit_id
    for update;
  else
    select * into v_serial
    from public.serial_units
    where qr_code = upper(trim(p_serial_qr_code))
    for update;
  end if;

  if v_serial.serial_unit_id is null then
    raise exception 'Serial unit not found';
  end if;

  if v_serial.item_id <> v_line.item_id then
    raise exception 'Serial unit does not belong to this item';
  end if;

  if v_serial.company_id <> v_order.company_id then
    raise exception 'Serial unit does not belong to this company';
  end if;

  if v_serial.status <> 'IN_STOCK' then
    raise exception 'Serial unit is not available for issue';
  end if;

  select * into v_balance
  from public.stock_balances
  where company_id = v_order.company_id
    and warehouse_id = v_serial.warehouse_id
    and location_id = v_serial.location_id
    and item_id = v_serial.item_id
  for update;

  if v_balance.stock_balance_id is null or v_balance.qty_on_hand < 1 then
    raise exception 'Serial stock balance is invalid';
  end if;

  update public.stock_balances
  set qty_on_hand = qty_on_hand - 1
  where stock_balance_id = v_balance.stock_balance_id;

  update public.serial_units
  set status = 'SOLD',
      notes = coalesce(p_notes, notes)
  where serial_unit_id = v_serial.serial_unit_id;

  update public.sales_order_lines
  set qty_issued = qty_issued + 1
  where sales_order_line_id = p_sales_order_line_id;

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
    performed_by,
    notes
  )
  values (
    'ISSUE_TO_SALE',
    v_order.company_id,
    v_line.item_id,
    1,
    v_item.primary_uom_id,
    v_serial.warehouse_id,
    v_serial.location_id,
    'SALES',
    'SALES_ORDER_LINE',
    p_sales_order_line_id,
    v_balance.avg_cost,
    v_balance.avg_cost,
    auth.uid(),
    coalesce(p_notes, v_serial.qr_code)
  )
  returning txn_id into v_txn_id;

  insert into public.sales_order_line_serial_units (
    sales_order_line_id,
    serial_unit_id,
    stock_txn_id,
    issued_by,
    notes
  )
  values (
    p_sales_order_line_id,
    v_serial.serial_unit_id,
    v_txn_id,
    auth.uid(),
    p_notes
  );

  perform public.refresh_sales_order_status(v_order.sales_order_id);
  return v_txn_id;
end;
$$;

grant select, insert, update on
  public.sales_orders,
  public.sales_order_lines,
  public.sales_order_line_serial_units
to authenticated;

alter table public.sales_orders enable row level security;
alter table public.sales_order_lines enable row level security;
alter table public.sales_order_line_serial_units enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'sales_orders' and policyname = 'dev authenticated all sales_orders'
  ) then
    create policy "dev authenticated all sales_orders"
      on public.sales_orders
      for all
      to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'sales_order_lines' and policyname = 'dev authenticated all sales_order_lines'
  ) then
    create policy "dev authenticated all sales_order_lines"
      on public.sales_order_lines
      for all
      to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'sales_order_line_serial_units' and policyname = 'dev authenticated all sales_order_line_serial_units'
  ) then
    create policy "dev authenticated all sales_order_line_serial_units"
      on public.sales_order_line_serial_units
      for all
      to authenticated
      using (true)
      with check (true);
  end if;
end;
$$;
