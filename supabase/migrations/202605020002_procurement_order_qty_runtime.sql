-- Procurement order quantity runtime.
-- Scope:
-- 1) let PURCHASE_STAFF decide qty_to_order per requisition line
-- 2) create PO from explicit line quantities instead of forcing requested_qty

create or replace function public.create_purchase_order_from_requisition_v2(
  p_purchase_requisition_id uuid,
  p_line_orders jsonb,
  p_vendor_id uuid default null,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_requisition public.purchase_requisitions%rowtype;
  v_purchase_order_id uuid;
  v_company_id uuid;
  v_line_order jsonb;
  v_line public.purchase_requisition_lines%rowtype;
  v_qty_to_order numeric(18,4);
begin
  select * into v_requisition
  from public.purchase_requisitions
  where purchase_requisition_id = p_purchase_requisition_id
  for update;

  if v_requisition.purchase_requisition_id is null then
    raise exception 'Purchase requisition not found';
  end if;

  if p_line_orders is null or jsonb_typeof(p_line_orders) <> 'array' or jsonb_array_length(p_line_orders) = 0 then
    raise exception 'Line order payload is required';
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

  for v_line_order in
    select value
    from jsonb_array_elements(p_line_orders)
  loop
    v_qty_to_order := coalesce((v_line_order ->> 'qty_to_order')::numeric, 0);
    if v_qty_to_order <= 0 then
      continue;
    end if;

    select * into v_line
    from public.purchase_requisition_lines
    where purchase_requisition_line_id = (v_line_order ->> 'purchase_requisition_line_id')::uuid
      and purchase_requisition_id = p_purchase_requisition_id
    for update;

    if v_line.purchase_requisition_line_id is null then
      raise exception 'Purchase requisition line not found';
    end if;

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
      v_qty_to_order,
      v_line.notes
    );

    update public.purchase_requisition_lines
    set ordered_qty = ordered_qty + v_qty_to_order
    where purchase_requisition_line_id = v_line.purchase_requisition_line_id;
  end loop;

  if not exists (
    select 1
    from public.purchase_order_lines
    where purchase_order_id = v_purchase_order_id
  ) then
    delete from public.purchase_orders
    where purchase_order_id = v_purchase_order_id;
    raise exception 'No purchase order lines were created';
  end if;

  perform public.refresh_purchase_requisition_status(p_purchase_requisition_id);

  return v_purchase_order_id;
end;
$$;
