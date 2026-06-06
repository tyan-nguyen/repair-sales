-- Repair-first workflow patch.
-- Scope guard: internal repair + QUANTITY item only. No sales, serial, transfer, warranty, or approval runtime.

alter type public.repair_status add value if not exists 'WAITING_ACCEPTANCE';
alter type public.repair_status add value if not exists 'WAITING_PARTS_OR_COST';
alter type public.repair_status add value if not exists 'READY_FOR_EXECUTION';

alter table public.repair_requests
  add column if not exists accepted_at timestamptz,
  add column if not exists accepted_by uuid references auth.users(id) on delete set null,
  add column if not exists assigned_technician_id uuid references auth.users(id) on delete set null,
  add column if not exists notes text;

alter table public.repair_diagnoses
  add column if not exists preliminary_cause text,
  add column if not exists need_stop_asset boolean not null default false,
  add column if not exists need_deeper_inspection boolean not null default false,
  add column if not exists estimated_downtime text;

alter table public.repair_part_requests
  add column if not exists status text not null default 'REQUESTED';

alter table public.cost_requests
  add column if not exists estimated_amount numeric(18,2) not null default 0;

update public.cost_requests
set estimated_amount = amount_estimated
where estimated_amount = 0
  and amount_estimated <> 0;

create index if not exists repair_requests_assigned_technician_id_idx on public.repair_requests(assigned_technician_id);
create index if not exists repair_requests_accepted_at_idx on public.repair_requests(accepted_at);
create index if not exists repair_part_requests_status_idx on public.repair_part_requests(status);

alter table public.repair_part_requests
  drop constraint if exists repair_part_requests_status_check;

alter table public.repair_part_requests
  add constraint repair_part_requests_status_check check (
    status in ('REQUESTED', 'RESERVED', 'PARTIALLY_ISSUED', 'ISSUED', 'RELEASED', 'CANCELLED')
  );

create or replace function public.accept_repair_request(p_repair_id uuid)
returns uuid
language plpgsql
as $$
declare
  v_repair_id uuid;
begin
  update public.repair_requests
  set accepted_at = coalesce(accepted_at, now()),
      accepted_by = coalesce(accepted_by, auth.uid()),
      assigned_technician_id = coalesce(assigned_technician_id, auth.uid()),
      status = 'DIAGNOSING'
  where repair_id = p_repair_id
    and status in ('NEW', 'WAITING_ACCEPTANCE')
  returning repair_id into v_repair_id;

  if v_repair_id is null then
    raise exception 'Repair request is not waiting for acceptance';
  end if;

  return v_repair_id;
end;
$$;

create or replace function public.create_repair_request(
  p_company_id uuid,
  p_department_id uuid,
  p_asset_id uuid,
  p_symptoms text,
  p_urgency text default 'NORMAL',
  p_current_km numeric default null,
  p_notes text default null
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
    notes,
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
    p_notes,
    'NEW'
  )
  returning repair_id into v_repair_id;

  return v_repair_id;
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

  if not exists (select 1 from public.repair_diagnoses where repair_id = v_repair.repair_id) then
    raise exception 'Repair diagnosis is required before reserving stock';
  end if;

  if not exists (select 1 from public.repair_plans where repair_id = v_repair.repair_id) then
    raise exception 'Repair plan is required before reserving stock';
  end if;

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
  set qty_reserved = qty_reserved + p_qty,
      status = case
        when qty_reserved + p_qty + qty_issued >= qty_requested then 'RESERVED'
        else 'REQUESTED'
      end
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

  update public.repair_requests
  set status = 'READY_FOR_EXECUTION'
  where repair_id = v_repair.repair_id
    and status not in ('IN_PROGRESS', 'COMPLETED', 'CANCELLED');

  return v_reservation_id;
end;
$$;

create or replace function public.release_repair_reservation(
  p_repair_part_request_id uuid,
  p_reason text default 'USER_RELEASED'
)
returns uuid
language plpgsql
as $$
declare
  v_part public.repair_part_requests%rowtype;
  v_repair public.repair_requests%rowtype;
  v_balance public.stock_balances%rowtype;
  v_item public.item_master%rowtype;
  v_qty numeric(18,4);
  v_txn_id uuid;
begin
  select * into v_part
  from public.repair_part_requests
  where repair_part_request_id = p_repair_part_request_id
  for update;

  if v_part.repair_part_request_id is null then
    raise exception 'Repair part request not found';
  end if;

  v_qty := v_part.qty_reserved;

  if v_qty <= 0 then
    raise exception 'No reserved quantity to release';
  end if;

  select * into v_repair from public.repair_requests where repair_id = v_part.repair_id;
  select * into v_item from public.item_master where item_id = v_part.item_id;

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

  update public.stock_balances
  set qty_reserved_repair = qty_reserved_repair - v_qty
  where stock_balance_id = v_balance.stock_balance_id;

  update public.repair_part_requests
  set qty_reserved = 0,
      status = case when qty_issued > 0 then 'PARTIALLY_ISSUED' else 'RELEASED' end
  where repair_part_request_id = p_repair_part_request_id;

  update public.reservations
  set status = 'RELEASED',
      released_at = now(),
      release_reason = p_reason
  where repair_part_request_id = p_repair_part_request_id
    and status = 'ACTIVE';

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
    'RELEASE_RESERVATION',
    v_repair.company_id,
    v_part.item_id,
    v_qty,
    v_item.primary_uom_id,
    v_part.warehouse_id,
    v_part.location_id,
    'REPAIR',
    'REPAIR_PART_REQUEST',
    p_repair_part_request_id,
    v_balance.avg_cost,
    v_qty * v_balance.avg_cost,
    auth.uid(),
    p_reason
  )
  returning txn_id into v_txn_id;

  return v_txn_id;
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

  if not exists (select 1 from public.repair_diagnoses where repair_id = v_repair.repair_id) then
    raise exception 'Repair diagnosis is required before issuing stock';
  end if;

  if not exists (select 1 from public.repair_plans where repair_id = v_repair.repair_id) then
    raise exception 'Repair plan is required before issuing stock';
  end if;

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
      qty_issued = qty_issued + p_qty,
      status = case
        when qty_issued + p_qty >= qty_requested then 'ISSUED'
        else 'PARTIALLY_ISSUED'
      end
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
    and status not in ('COMPLETED', 'CANCELLED');

  return v_txn_id;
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

  if not exists (select 1 from public.repair_diagnoses where repair_id = p_repair_id) then
    raise exception 'Repair diagnosis is required before creating a cost request';
  end if;

  if not exists (select 1 from public.repair_plans where repair_id = p_repair_id) then
    raise exception 'Repair plan is required before creating a cost request';
  end if;

  insert into public.cost_requests (
    cost_request_code,
    source_module,
    source_repair_id,
    company_id,
    department_id,
    cost_type_code,
    amount_estimated,
    estimated_amount,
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
    p_amount_estimated,
    p_vendor_id,
    'DRAFT',
    auth.uid(),
    p_notes
  )
  returning cost_request_id into v_cost_request_id;

  update public.repair_requests
  set status = 'WAITING_PARTS_OR_COST'
  where repair_id = p_repair_id
    and status not in ('READY_FOR_EXECUTION', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

  return v_cost_request_id;
end;
$$;

grant execute on function public.accept_repair_request(uuid) to authenticated;
grant execute on function public.create_repair_request(uuid, uuid, uuid, text, text, numeric, text) to authenticated;
grant execute on function public.release_repair_reservation(uuid, text) to authenticated;

comment on table public.repair_requests is 'Repair-first workflow: report issue, accept, diagnose, plan, then request parts/cost.';
