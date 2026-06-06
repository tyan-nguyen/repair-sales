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

  if v_part.repair_issue_id is null then
    raise exception 'Repair issue is required before reserving stock';
  end if;

  select * into v_repair
  from public.repair_requests
  where repair_id = v_part.repair_id;

  if not exists (
    select 1
    from public.repair_issue_diagnoses
    where repair_issue_id = v_part.repair_issue_id
  ) then
    raise exception 'Repair issue diagnosis is required before reserving stock';
  end if;

  if not exists (
    select 1
    from public.repair_issue_plans
    where repair_issue_id = v_part.repair_issue_id
  ) then
    raise exception 'Repair issue plan is required before reserving stock';
  end if;

  select * into v_item
  from public.item_master
  where item_id = v_part.item_id;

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
    'REPAIR_ISSUE',
    v_part.repair_issue_id,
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

  if v_part.repair_issue_id is null then
    raise exception 'Repair issue is required before issuing stock';
  end if;

  select * into v_repair
  from public.repair_requests
  where repair_id = v_part.repair_id;

  if not exists (
    select 1
    from public.repair_issue_diagnoses
    where repair_issue_id = v_part.repair_issue_id
  ) then
    raise exception 'Repair issue diagnosis is required before issuing stock';
  end if;

  if not exists (
    select 1
    from public.repair_issue_plans
    where repair_issue_id = v_part.repair_issue_id
  ) then
    raise exception 'Repair issue plan is required before issuing stock';
  end if;

  select * into v_item
  from public.item_master
  where item_id = v_part.item_id;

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

  return v_txn_id;
end;
$$;

grant execute on function public.reserve_repair_stock(uuid, numeric, timestamptz) to authenticated;
grant execute on function public.issue_repair_stock(uuid, numeric) to authenticated;
