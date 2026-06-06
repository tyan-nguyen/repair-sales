create or replace function public.issue_repair_stock_flexible(
  p_repair_part_request_id uuid,
  p_qty numeric,
  p_warehouse_id uuid,
  p_location_id uuid,
  p_receiver_name text default null,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_part public.repair_part_requests%rowtype;
  v_repair public.repair_requests%rowtype;
  v_item public.item_master%rowtype;
  v_balance public.stock_balances%rowtype;
  v_txn_id uuid;
  v_event_id uuid;
  v_reserved_for_request numeric(18,4) := 0;
  v_reserved_to_consume numeric(18,4) := 0;
  v_available_now numeric(18,4) := 0;
  v_reservation public.reservations%rowtype;
  v_remaining_consume numeric(18,4) := 0;
  v_mapped_item_id uuid;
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

  if v_part.item_id is null then
    select coalesce(normalized_item_id, item_id)
      into v_mapped_item_id
    from public.purchase_requisition_lines
    where source_repair_part_request_id = p_repair_part_request_id
      and coalesce(normalized_item_id, item_id) is not null
    order by created_at desc
    limit 1;

    if v_mapped_item_id is not null then
      update public.repair_part_requests
      set item_id = v_mapped_item_id,
          manual_item_name = null,
          normalized_requested_name = null,
          pending_catalog_match = false
      where repair_part_request_id = p_repair_part_request_id;

      select * into v_part
      from public.repair_part_requests
      where repair_part_request_id = p_repair_part_request_id
      for update;
    end if;
  end if;

  if v_part.item_id is null then
    raise exception 'Repair part request is not linked to a catalog item';
  end if;

  if v_part.repair_issue_id is null then
    raise exception 'Repair issue is required before issuing stock';
  end if;

  if p_qty > (v_part.qty_requested - v_part.qty_issued) then
    raise exception 'Issue quantity exceeds requested quantity';
  end if;

  if p_warehouse_id is null or p_location_id is null then
    raise exception 'Warehouse and location must be selected before issuing stock';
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
    raise exception 'Use tracked issue flow for identity-managed items';
  end if;

  select * into v_balance
  from public.stock_balances
  where company_id = v_repair.company_id
    and warehouse_id = p_warehouse_id
    and location_id = p_location_id
    and item_id = v_part.item_id
  for update;

  if v_balance.stock_balance_id is null then
    raise exception 'Stock balance not found for selected location';
  end if;

  select coalesce(sum(qty_reserved), 0) into v_reserved_for_request
  from public.reservations
  where repair_part_request_id = p_repair_part_request_id
    and warehouse_id = p_warehouse_id
    and location_id = p_location_id
    and status = 'ACTIVE';

  v_available_now := v_balance.qty_on_hand - v_balance.qty_reserved_sales - greatest(v_balance.qty_reserved_repair - v_reserved_for_request, 0);
  if v_available_now < p_qty then
    raise exception 'Selected location only has % available', v_available_now;
  end if;

  v_reserved_to_consume := least(v_part.qty_reserved, p_qty);
  if v_reserved_to_consume > 0 then
    v_remaining_consume := v_reserved_to_consume;
    for v_reservation in
      select *
      from public.reservations
      where repair_part_request_id = p_repair_part_request_id
        and warehouse_id = p_warehouse_id
        and location_id = p_location_id
        and status = 'ACTIVE'
      order by reserved_at
      for update
    loop
      exit when v_remaining_consume <= 0;
      if v_reservation.qty_reserved <= v_remaining_consume then
        update public.reservations
        set status = 'CONSUMED',
            released_at = now(),
            release_reason = 'ISSUED_TO_REPAIR'
        where reservation_id = v_reservation.reservation_id;
        v_remaining_consume := v_remaining_consume - v_reservation.qty_reserved;
      else
        update public.reservations
        set qty_reserved = qty_reserved - v_remaining_consume
        where reservation_id = v_reservation.reservation_id;
        v_remaining_consume := 0;
      end if;
    end loop;
  end if;

  update public.stock_balances
  set qty_on_hand = qty_on_hand - p_qty,
      qty_reserved_repair = greatest(qty_reserved_repair - v_reserved_to_consume, 0)
  where stock_balance_id = v_balance.stock_balance_id;

  update public.repair_part_requests
  set warehouse_id = p_warehouse_id,
      location_id = p_location_id,
      qty_reserved = greatest(qty_reserved - v_reserved_to_consume, 0),
      qty_issued = qty_issued + p_qty,
      status = case
        when qty_issued + p_qty >= qty_requested then 'ISSUED'
        else 'PARTIALLY_ISSUED'
      end
  where repair_part_request_id = p_repair_part_request_id;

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
    'ISSUE_TO_REPAIR',
    v_repair.company_id,
    v_part.item_id,
    p_qty,
    v_item.primary_uom_id,
    p_warehouse_id,
    p_location_id,
    'REPAIR',
    'REPAIR_PART_REQUEST',
    p_repair_part_request_id,
    v_balance.avg_cost,
    v_balance.avg_cost * p_qty,
    auth.uid(),
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning txn_id into v_txn_id;

  insert into public.repair_part_issue_events (
    repair_part_request_id,
    company_id,
    item_id,
    warehouse_id,
    location_id,
    qty_issued,
    receiver_name,
    notes,
    stock_txn_id,
    issued_by
  )
  values (
    p_repair_part_request_id,
    v_repair.company_id,
    v_part.item_id,
    p_warehouse_id,
    p_location_id,
    p_qty,
    nullif(trim(coalesce(p_receiver_name, '')), ''),
    nullif(trim(coalesce(p_notes, '')), ''),
    v_txn_id,
    auth.uid()
  )
  returning repair_part_issue_event_id into v_event_id;

  return v_event_id;
end;
$$;

create or replace function public.issue_repair_tracked_unit(
  p_repair_part_request_id uuid,
  p_serial_unit_id uuid,
  p_receiver_name text default null,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_part public.repair_part_requests%rowtype;
  v_repair public.repair_requests%rowtype;
  v_item public.item_master%rowtype;
  v_serial public.serial_units%rowtype;
  v_balance public.stock_balances%rowtype;
  v_txn_id uuid;
  v_event_id uuid;
  v_mapped_item_id uuid;
begin
  select * into v_part
  from public.repair_part_requests
  where repair_part_request_id = p_repair_part_request_id
  for update;

  if v_part.repair_part_request_id is null then
    raise exception 'Repair part request not found';
  end if;

  if v_part.item_id is null then
    select coalesce(normalized_item_id, item_id)
      into v_mapped_item_id
    from public.purchase_requisition_lines
    where source_repair_part_request_id = p_repair_part_request_id
      and coalesce(normalized_item_id, item_id) is not null
    order by created_at desc
    limit 1;

    if v_mapped_item_id is not null then
      update public.repair_part_requests
      set item_id = v_mapped_item_id,
          manual_item_name = null,
          normalized_requested_name = null,
          pending_catalog_match = false
      where repair_part_request_id = p_repair_part_request_id;

      select * into v_part
      from public.repair_part_requests
      where repair_part_request_id = p_repair_part_request_id
      for update;
    end if;
  end if;

  if v_part.item_id is null then
    raise exception 'Repair part request is not linked to a catalog item';
  end if;

  if v_part.repair_issue_id is null then
    raise exception 'Repair issue is required before issuing stock';
  end if;

  if v_part.qty_issued + 1 > v_part.qty_requested then
    raise exception 'Issued quantity exceeds requested quantity';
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

  if v_item.manage_method = 'QUANTITY' then
    raise exception 'Use quantity issue flow for QUANTITY items';
  end if;

  select * into v_serial
  from public.serial_units
  where serial_unit_id = p_serial_unit_id
  for update;

  if v_serial.serial_unit_id is null then
    raise exception 'Tracked unit not found';
  end if;

  if v_serial.item_id <> v_part.item_id then
    raise exception 'Tracked unit does not belong to this item';
  end if;

  if v_serial.company_id <> v_repair.company_id then
    raise exception 'Tracked unit does not belong to this company';
  end if;

  if v_serial.status <> 'IN_STOCK' then
    raise exception 'Tracked unit is not available for issue';
  end if;

  select * into v_balance
  from public.stock_balances
  where company_id = v_repair.company_id
    and warehouse_id = v_serial.warehouse_id
    and location_id = v_serial.location_id
    and item_id = v_serial.item_id
  for update;

  if v_balance.stock_balance_id is null or v_balance.qty_on_hand < 1 then
    raise exception 'Tracked stock balance is invalid';
  end if;

  update public.stock_balances
  set qty_on_hand = qty_on_hand - 1
  where stock_balance_id = v_balance.stock_balance_id;

  update public.serial_units
  set status = 'ISSUED_REPAIR',
      notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), notes)
  where serial_unit_id = v_serial.serial_unit_id;

  update public.repair_part_requests
  set qty_issued = qty_issued + 1,
      status = case
        when qty_issued + 1 >= qty_requested then 'ISSUED'
        else 'PARTIALLY_ISSUED'
      end
  where repair_part_request_id = p_repair_part_request_id;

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
    'ISSUE_TO_REPAIR',
    v_repair.company_id,
    v_part.item_id,
    1,
    v_item.primary_uom_id,
    v_serial.warehouse_id,
    v_serial.location_id,
    'REPAIR',
    'REPAIR_PART_REQUEST',
    p_repair_part_request_id,
    v_balance.avg_cost,
    v_balance.avg_cost,
    auth.uid(),
    coalesce(nullif(trim(coalesce(p_notes, '')), ''), coalesce(v_serial.qr_code, v_serial.serial_no))
  )
  returning txn_id into v_txn_id;

  insert into public.repair_part_issue_events (
    repair_part_request_id,
    company_id,
    item_id,
    warehouse_id,
    location_id,
    qty_issued,
    receiver_name,
    notes,
    stock_txn_id,
    issued_by
  )
  values (
    p_repair_part_request_id,
    v_repair.company_id,
    v_part.item_id,
    v_serial.warehouse_id,
    v_serial.location_id,
    1,
    nullif(trim(coalesce(p_receiver_name, '')), ''),
    nullif(trim(coalesce(p_notes, '')), ''),
    v_txn_id,
    auth.uid()
  )
  returning repair_part_issue_event_id into v_event_id;

  insert into public.repair_part_issue_event_units (
    repair_part_issue_event_id,
    serial_unit_id,
    stock_txn_id
  )
  values (
    v_event_id,
    v_serial.serial_unit_id,
    v_txn_id
  );

  return v_event_id;
end;
$$;
