-- Repair refine patch.
-- Scope guard: refine internal repair + QUANTITY item only. No sales, serial, transfer, upload storage, or approval runtime.

alter table public.repair_requests
  add column if not exists breakdown_location text,
  add column if not exists can_still_run boolean not null default true,
  add column if not exists attachment_note text;

alter table public.repair_part_requests
  alter column warehouse_id drop not null,
  alter column location_id drop not null,
  add column if not exists request_note text;

create index if not exists repair_requests_breakdown_location_idx on public.repair_requests(breakdown_location);

create or replace function public.create_repair_request(
  p_company_id uuid,
  p_department_id uuid,
  p_asset_id uuid,
  p_symptoms text,
  p_urgency text default 'NORMAL',
  p_current_km numeric default null,
  p_notes text default null,
  p_breakdown_location text default null,
  p_can_still_run boolean default true,
  p_attachment_note text default null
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
    breakdown_location,
    can_still_run,
    attachment_note,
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
    p_breakdown_location,
    coalesce(p_can_still_run, true),
    p_attachment_note,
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

  if v_part.warehouse_id is null or v_part.location_id is null then
    raise exception 'Warehouse and location must be selected by warehouse keeper before reserving stock';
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

  if v_part.warehouse_id is null or v_part.location_id is null then
    raise exception 'Warehouse and location must be selected before issuing stock';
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

grant execute on function public.create_repair_request(uuid, uuid, uuid, text, text, numeric, text, text, boolean, text) to authenticated;

comment on column public.repair_requests.breakdown_location is 'Lightweight repair report field: where the issue happened.';
comment on column public.repair_requests.attachment_note is 'Placeholder for attachment notes or external URLs. Full upload is out of scope for this patch.';
comment on column public.repair_part_requests.request_note is 'Technician note for required repair material before warehouse keeper chooses source stock.';
