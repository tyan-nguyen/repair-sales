-- Warehouse issue runtime for repair issue picking and returnable tool loans.

alter type public.stock_transaction_type add value if not exists 'ISSUE_LOAN';
alter type public.stock_transaction_type add value if not exists 'RETURN_LOAN';
alter type public.stock_purpose_code add value if not exists 'LOAN';
alter type public.serial_unit_status add value if not exists 'ON_LOAN';

do $$
begin
  if not exists (select 1 from pg_type where typname = 'warehouse_tool_loan_status') then
    create type public.warehouse_tool_loan_status as enum (
      'ACTIVE',
      'PARTIAL_RETURNED',
      'COMPLETED',
      'CANCELLED'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'warehouse_tool_loan_line_status') then
    create type public.warehouse_tool_loan_line_status as enum (
      'ON_LOAN',
      'RETURNED',
      'LOST',
      'DAMAGED',
      'CANCELLED'
    );
  end if;
end
$$;

create table if not exists public.warehouse_tool_loans (
  tool_loan_id uuid primary key default gen_random_uuid(),
  tool_loan_code text not null unique,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(warehouse_id) on delete restrict,
  borrower_name text not null,
  borrower_department_id uuid references public.departments(department_id) on delete set null,
  borrower_user_id uuid references public.user_profiles(user_id) on delete set null,
  source_doc_type text,
  source_doc_id uuid,
  purpose text,
  loaned_at timestamptz not null default timezone('utc'::text, now()),
  expected_return_at timestamptz,
  returned_at timestamptz,
  status public.warehouse_tool_loan_status not null default 'ACTIVE',
  created_by uuid references auth.users(id) on delete set null,
  cancelled_by uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,
  notes text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint warehouse_tool_loans_code_format check (
    tool_loan_code = upper(tool_loan_code)
    and tool_loan_code ~ '^[A-Z]{2,10}-[A-Z0-9_]{2,20}-[0-9]{4}-[0-9]{6}$'
  ),
  constraint warehouse_tool_loans_source_doc_check check (
    source_doc_type is null
    or (source_doc_type = upper(source_doc_type) and source_doc_type ~ '^[A-Z0-9_]{2,50}$')
  )
);

create table if not exists public.warehouse_tool_loan_lines (
  tool_loan_line_id uuid primary key default gen_random_uuid(),
  tool_loan_id uuid not null references public.warehouse_tool_loans(tool_loan_id) on delete cascade,
  serial_unit_id uuid not null references public.serial_units(serial_unit_id) on delete restrict,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  qr_code text not null,
  serial_no text,
  loaned_at timestamptz not null default timezone('utc'::text, now()),
  returned_at timestamptz,
  return_location_id uuid references public.locations(location_id) on delete set null,
  status public.warehouse_tool_loan_line_status not null default 'ON_LOAN',
  return_condition_note text,
  notes text,
  issue_txn_id uuid references public.stock_transactions(txn_id) on delete set null,
  return_txn_id uuid references public.stock_transactions(txn_id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create unique index if not exists warehouse_tool_loan_lines_active_serial_idx
  on public.warehouse_tool_loan_lines(serial_unit_id)
  where status = 'ON_LOAN';

create index if not exists warehouse_tool_loans_warehouse_status_idx
  on public.warehouse_tool_loans(warehouse_id, status, loaned_at desc);
create index if not exists warehouse_tool_loan_lines_loan_idx
  on public.warehouse_tool_loan_lines(tool_loan_id, status);
create index if not exists warehouse_tool_loan_lines_serial_idx
  on public.warehouse_tool_loan_lines(serial_unit_id);

drop trigger if exists warehouse_tool_loans_set_updated_at on public.warehouse_tool_loans;
create trigger warehouse_tool_loans_set_updated_at
before update on public.warehouse_tool_loans
for each row execute function public.set_updated_at();

drop trigger if exists warehouse_tool_loan_lines_set_updated_at on public.warehouse_tool_loan_lines;
create trigger warehouse_tool_loan_lines_set_updated_at
before update on public.warehouse_tool_loan_lines
for each row execute function public.set_updated_at();

create or replace function public.current_user_can_operate_warehouse(p_warehouse_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.current_user_has_role('ADMIN')
    or exists (
      select 1
      from public.user_role_domain_scopes scope
      left join public.warehouses w on w.warehouse_id = p_warehouse_id
      where scope.user_id = auth.uid()
        and scope.role_code = 'WAREHOUSE_KEEPER'
        and scope.is_active = true
        and (
          scope.is_global_scope = true
          or scope.warehouse_id = p_warehouse_id
          or (scope.warehouse_id is null and scope.department_id is not null and scope.department_id = w.department_id)
        )
    );
$$;

create or replace function public.refresh_warehouse_tool_loan_status(p_tool_loan_id uuid)
returns public.warehouse_tool_loan_status
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer := 0;
  v_open integer := 0;
  v_status public.warehouse_tool_loan_status;
begin
  select count(*), count(*) filter (where status = 'ON_LOAN')
  into v_total, v_open
  from public.warehouse_tool_loan_lines
  where tool_loan_id = p_tool_loan_id
    and status <> 'CANCELLED';

  v_status := case
    when v_total = 0 then 'CANCELLED'
    when v_open = 0 then 'COMPLETED'
    when v_open < v_total then 'PARTIAL_RETURNED'
    else 'ACTIVE'
  end;

  update public.warehouse_tool_loans
  set status = v_status,
      returned_at = case when v_status = 'COMPLETED' then coalesce(returned_at, timezone('utc'::text, now())) else null end
  where tool_loan_id = p_tool_loan_id;

  return v_status;
end;
$$;

create or replace function public.create_warehouse_tool_loan(
  p_warehouse_id uuid,
  p_borrower_name text,
  p_borrower_department_id uuid default null,
  p_borrower_user_id uuid default null,
  p_source_doc_type text default null,
  p_source_doc_id uuid default null,
  p_expected_return_at timestamptz default null,
  p_purpose text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_warehouse public.warehouses%rowtype;
  v_loan_id uuid;
begin
  if not public.current_user_can_operate_warehouse(p_warehouse_id) then
    raise exception 'You do not have permission to create loans for this warehouse';
  end if;

  select * into v_warehouse
  from public.warehouses
  where warehouse_id = p_warehouse_id
    and is_active = true;

  if v_warehouse.warehouse_id is null then
    raise exception 'Warehouse not found';
  end if;

  if nullif(trim(coalesce(p_borrower_name, '')), '') is null then
    raise exception 'Borrower name is required';
  end if;

  insert into public.warehouse_tool_loans (
    tool_loan_code,
    company_id,
    warehouse_id,
    borrower_name,
    borrower_department_id,
    borrower_user_id,
    source_doc_type,
    source_doc_id,
    expected_return_at,
    purpose,
    notes,
    created_by
  )
  values (
    public.next_document_code(v_warehouse.company_id, 'XK'),
    v_warehouse.company_id,
    p_warehouse_id,
    trim(p_borrower_name),
    p_borrower_department_id,
    p_borrower_user_id,
    nullif(upper(trim(coalesce(p_source_doc_type, ''))), ''),
    p_source_doc_id,
    p_expected_return_at,
    nullif(trim(coalesce(p_purpose, '')), ''),
    nullif(trim(coalesce(p_notes, '')), ''),
    auth.uid()
  )
  returning tool_loan_id into v_loan_id;

  return v_loan_id;
end;
$$;

create or replace function public.add_warehouse_tool_loan_line_by_qr(
  p_tool_loan_id uuid,
  p_qr_code text,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan public.warehouse_tool_loans%rowtype;
  v_serial public.serial_units%rowtype;
  v_item public.item_master%rowtype;
  v_balance public.stock_balances%rowtype;
  v_txn_id uuid;
  v_line_id uuid;
begin
  select * into v_loan
  from public.warehouse_tool_loans
  where tool_loan_id = p_tool_loan_id
  for update;

  if v_loan.tool_loan_id is null then
    raise exception 'Tool loan not found';
  end if;

  if v_loan.status in ('COMPLETED', 'CANCELLED') then
    raise exception 'Tool loan is already closed';
  end if;

  if not public.current_user_can_operate_warehouse(v_loan.warehouse_id) then
    raise exception 'You do not have permission to issue tools from this warehouse';
  end if;

  select * into v_serial
  from public.serial_units
  where qr_code = trim(p_qr_code)
  for update;

  if v_serial.serial_unit_id is null then
    raise exception 'QR/serial unit not found';
  end if;

  if v_serial.warehouse_id <> v_loan.warehouse_id then
    raise exception 'This unit is not in the loan warehouse';
  end if;

  if v_serial.status <> 'IN_STOCK' then
    raise exception 'This unit is not available for loan';
  end if;

  select * into v_item
  from public.item_master
  where item_id = v_serial.item_id;

  if v_item.manage_method = 'QUANTITY'
     and coalesce(v_item.tracking_mode_default::text, '') <> 'UNIT_TRACKED' then
    raise exception 'Only identity-tracked tools/assets can be loaned';
  end if;

  if coalesce(v_item.purchase_nature_default::text, '') not in ('RECOVERABLE_TOOL', 'RETURNABLE_ASSET')
     and coalesce(v_item.requires_holder_tracking, false) = false then
    raise exception 'This item is not configured as a returnable tool/asset';
  end if;

  select * into v_balance
  from public.stock_balances
  where company_id = v_serial.company_id
    and warehouse_id = v_serial.warehouse_id
    and location_id = v_serial.location_id
    and item_id = v_serial.item_id
  for update;

  if v_balance.stock_balance_id is null or v_balance.qty_on_hand < 1 then
    raise exception 'Stock balance is not available for this unit';
  end if;

  update public.stock_balances
  set qty_on_hand = qty_on_hand - 1
  where stock_balance_id = v_balance.stock_balance_id;

  execute
    'update public.serial_units set status = $1::public.serial_unit_status, notes = coalesce($2, notes) where serial_unit_id = $3'
  using 'ON_LOAN', nullif(trim(coalesce(p_notes, '')), ''), v_serial.serial_unit_id;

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
    'ISSUE_LOAN',
    v_serial.company_id,
    v_serial.item_id,
    1,
    v_item.primary_uom_id,
    v_serial.warehouse_id,
    v_serial.location_id,
    'LOAN',
    'WAREHOUSE_TOOL_LOAN',
    p_tool_loan_id,
    v_balance.avg_cost,
    v_balance.avg_cost,
    auth.uid(),
    coalesce(nullif(trim(coalesce(p_notes, '')), ''), v_serial.qr_code)
  )
  returning txn_id into v_txn_id;

  insert into public.warehouse_tool_loan_lines (
    tool_loan_id,
    serial_unit_id,
    item_id,
    qr_code,
    serial_no,
    notes,
    issue_txn_id
  )
  values (
    p_tool_loan_id,
    v_serial.serial_unit_id,
    v_serial.item_id,
    v_serial.qr_code,
    v_serial.serial_no,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_txn_id
  )
  returning tool_loan_line_id into v_line_id;

  perform public.refresh_warehouse_tool_loan_status(p_tool_loan_id);

  return v_line_id;
end;
$$;

create or replace function public.return_warehouse_tool_loan_line_by_qr(
  p_qr_code text,
  p_return_location_id uuid default null,
  p_return_condition_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.warehouse_tool_loan_lines%rowtype;
  v_loan public.warehouse_tool_loans%rowtype;
  v_serial public.serial_units%rowtype;
  v_location_id uuid;
  v_balance public.stock_balances%rowtype;
  v_item public.item_master%rowtype;
  v_txn_id uuid;
begin
  select * into v_serial
  from public.serial_units
  where qr_code = trim(p_qr_code)
  for update;

  if v_serial.serial_unit_id is null then
    raise exception 'QR/serial unit not found';
  end if;

  select * into v_line
  from public.warehouse_tool_loan_lines
  where serial_unit_id = v_serial.serial_unit_id
    and status = 'ON_LOAN'
  for update;

  if v_line.tool_loan_line_id is null then
    raise exception 'This unit is not currently on loan';
  end if;

  select * into v_loan
  from public.warehouse_tool_loans
  where tool_loan_id = v_line.tool_loan_id
  for update;

  if not public.current_user_can_operate_warehouse(v_loan.warehouse_id) then
    raise exception 'You do not have permission to return tools to this warehouse';
  end if;

  v_location_id := coalesce(p_return_location_id, v_serial.location_id);

  if not exists (
    select 1
    from public.locations
    where location_id = v_location_id
      and warehouse_id = v_loan.warehouse_id
      and is_active = true
  ) then
    raise exception 'Return location does not belong to the loan warehouse';
  end if;

  select * into v_item
  from public.item_master
  where item_id = v_serial.item_id;

  insert into public.stock_balances (company_id, warehouse_id, location_id, item_id, qty_on_hand, avg_cost)
  values (v_serial.company_id, v_loan.warehouse_id, v_location_id, v_serial.item_id, 0, 0)
  on conflict (company_id, warehouse_id, location_id, item_id) do nothing;

  select * into v_balance
  from public.stock_balances
  where company_id = v_serial.company_id
    and warehouse_id = v_loan.warehouse_id
    and location_id = v_location_id
    and item_id = v_serial.item_id
  for update;

  update public.stock_balances
  set qty_on_hand = qty_on_hand + 1
  where stock_balance_id = v_balance.stock_balance_id;

  update public.serial_units
  set status = 'IN_STOCK',
      warehouse_id = v_loan.warehouse_id,
      location_id = v_location_id,
      notes = coalesce(nullif(trim(coalesce(p_return_condition_note, '')), ''), notes)
  where serial_unit_id = v_serial.serial_unit_id;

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
    'RETURN_LOAN',
    v_serial.company_id,
    v_serial.item_id,
    1,
    v_item.primary_uom_id,
    v_loan.warehouse_id,
    v_location_id,
    'LOAN',
    'WAREHOUSE_TOOL_LOAN',
    v_loan.tool_loan_id,
    v_balance.avg_cost,
    v_balance.avg_cost,
    auth.uid(),
    nullif(trim(coalesce(p_return_condition_note, '')), '')
  )
  returning txn_id into v_txn_id;

  update public.warehouse_tool_loan_lines
  set status = 'RETURNED',
      returned_at = timezone('utc'::text, now()),
      return_location_id = v_location_id,
      return_condition_note = nullif(trim(coalesce(p_return_condition_note, '')), ''),
      return_txn_id = v_txn_id
  where tool_loan_line_id = v_line.tool_loan_line_id;

  perform public.refresh_warehouse_tool_loan_status(v_loan.tool_loan_id);

  return v_line.tool_loan_line_id;
end;
$$;

grant select, insert, update on table public.warehouse_tool_loans to authenticated;
grant select, insert, update on table public.warehouse_tool_loan_lines to authenticated;
grant execute on function public.current_user_can_operate_warehouse(uuid) to authenticated;
grant execute on function public.refresh_warehouse_tool_loan_status(uuid) to authenticated;
grant execute on function public.create_warehouse_tool_loan(uuid, text, uuid, uuid, text, uuid, timestamptz, text, text) to authenticated;
grant execute on function public.add_warehouse_tool_loan_line_by_qr(uuid, text, text) to authenticated;
grant execute on function public.return_warehouse_tool_loan_line_by_qr(text, uuid, text) to authenticated;

alter table public.warehouse_tool_loans enable row level security;
alter table public.warehouse_tool_loan_lines enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'warehouse_tool_loans'
      and policyname = 'dev authenticated all warehouse_tool_loans'
  ) then
    create policy "dev authenticated all warehouse_tool_loans"
      on public.warehouse_tool_loans
      for all
      to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'warehouse_tool_loan_lines'
      and policyname = 'dev authenticated all warehouse_tool_loan_lines'
  ) then
    create policy "dev authenticated all warehouse_tool_loan_lines"
      on public.warehouse_tool_loan_lines
      for all
      to authenticated
      using (true)
      with check (true);
  end if;
end
$$;
