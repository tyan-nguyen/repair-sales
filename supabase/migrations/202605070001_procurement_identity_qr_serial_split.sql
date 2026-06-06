alter table public.serial_units
  alter column serial_no drop not null;

create or replace function public.receive_purchase_order_line(
  p_purchase_receipt_id uuid,
  p_purchase_order_line_id uuid,
  p_qty numeric,
  p_warehouse_id uuid,
  p_location_id uuid,
  p_unit_cost numeric,
  p_print_qr boolean default false,
  p_notes text default null,
  p_serial_nos text[] default null,
  p_identity_qr_code text default null,
  p_identity_serial_no text default null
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
  v_tracking_mode public.tracking_mode_enum;
  v_identity_mode text;
  v_current_qr text;
  v_current_vendor_serial text;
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

  if v_line.purchase_requisition_line_id is not null then
    select * into v_requisition_line
    from public.purchase_requisition_lines
    where purchase_requisition_line_id = v_line.purchase_requisition_line_id;
  end if;

  v_tracking_mode := coalesce(
    v_requisition_line.tracking_mode_final,
    v_requisition_line.tracking_mode_suggested,
    v_item.tracking_mode_default,
    case
      when v_item.manage_method = 'SERIAL' or coalesce(v_item.allow_qr_print, false) then 'UNIT_TRACKED'::public.tracking_mode_enum
      else 'QTY'::public.tracking_mode_enum
    end
  );

  v_identity_mode := case
    when v_item.identity_mode_default in ('QR', 'SERIAL', 'QR_AND_SERIAL') then v_item.identity_mode_default
    when coalesce(v_item.allow_qr_print, false) then 'QR_AND_SERIAL'
    else 'SERIAL'
  end;

  if v_tracking_mode = 'UNIT_TRACKED' then
    if p_qty <> trunc(p_qty) then
      raise exception 'UNIT_TRACKED items must be received by whole units';
    end if;

    if p_identity_qr_code is not null or p_identity_serial_no is not null then
      if p_qty <> 1 then
        raise exception 'Identity tracked receive by QR/serial only supports 1 unit per call';
      end if;
      if v_identity_mode = 'QR' and coalesce(nullif(trim(p_identity_qr_code), ''), '') = '' then
        raise exception 'QR code is required';
      end if;
      if v_identity_mode = 'SERIAL' and coalesce(nullif(trim(p_identity_serial_no), ''), '') = '' then
        raise exception 'Serial is required';
      end if;
      if v_identity_mode = 'QR_AND_SERIAL' and (
        coalesce(nullif(trim(p_identity_qr_code), ''), '') = ''
        or coalesce(nullif(trim(p_identity_serial_no), ''), '') = ''
      ) then
        raise exception 'Both QR code and serial are required';
      end if;
    elsif coalesce(array_length(p_serial_nos, 1), 0) <> p_qty::integer then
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

  if v_tracking_mode = 'UNIT_TRACKED' then
    if p_identity_qr_code is not null or p_identity_serial_no is not null then
      v_current_qr := case
        when p_identity_qr_code is null or btrim(p_identity_qr_code) = '' then null
        else upper(trim(p_identity_qr_code))
      end;
      v_current_vendor_serial := case
        when p_identity_serial_no is null or btrim(p_identity_serial_no) = '' then null
        else upper(trim(p_identity_serial_no))
      end;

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
        v_current_vendor_serial,
        coalesce(v_current_qr, upper(trim(v_item.item_code || '-' || gen_random_uuid()::text))),
        'IN_STOCK'::public.serial_unit_status,
        p_notes
      );
    else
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
          upper(trim(v_item.item_code || '-' || replace(trim(v_current_serial), ' ', '-'))),
          'IN_STOCK'::public.serial_unit_status,
          p_notes
        );
      end loop;
    end if;
  end if;

  v_new_actual_price := case
    when v_line.qty_received + p_qty = 0 then 0
    else ((v_line.qty_received * v_line.actual_unit_price) + (p_qty * p_unit_cost)) / (v_line.qty_received + p_qty)
  end;

  update public.purchase_order_lines
  set qty_received = qty_received + p_qty,
      actual_unit_price = v_new_actual_price
  where purchase_order_line_id = p_purchase_order_line_id;

  if v_requisition_line.purchase_requisition_line_id is not null then
    update public.purchase_requisition_lines
    set received_qty = received_qty + p_qty
    where purchase_requisition_line_id = v_requisition_line.purchase_requisition_line_id;
  end if;

  update public.purchase_orders
  set status = case
      when not exists (
        select 1
        from public.purchase_order_lines pol
        where pol.purchase_order_id = v_po.purchase_order_id
          and pol.qty_received < pol.qty_ordered
      ) then 'RECEIVING_DONE'::public.purchase_order_status
      when exists (
        select 1
        from public.purchase_order_lines pol
        where pol.purchase_order_id = v_po.purchase_order_id
          and pol.qty_received > 0
      ) then 'PARTIAL_RECEIVED'::public.purchase_order_status
      else status
    end
  where purchase_order_id = v_po.purchase_order_id;

  update public.purchase_receipts
  set status = 'COMPLETED'::public.purchase_receipt_status,
      received_at = coalesce(received_at, now())
  where purchase_receipt_id = p_purchase_receipt_id
    and not exists (
      select 1
      from public.purchase_order_lines pol
      where pol.purchase_order_id = v_po.purchase_order_id
        and pol.qty_received < pol.qty_ordered
    );

  return v_receipt_line_id;
end;
$$;
