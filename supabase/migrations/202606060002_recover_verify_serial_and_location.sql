-- Nâng cấp thu hồi đồ cũ: đối chiếu serial (chặn nếu lệch) + chọn/scan kệ như nhập kho.
-- - Hàng có serial: BẮT BUỘC quét QR / nhập serial khớp với serial đã tháo, sai thì chặn.
-- - Cho phép truyền p_location_id (kệ). Nếu không truyền: tự chọn kệ phế liệu (DISPOSAL/RECOVERY) hoặc tạo.

drop function if exists public.recover_old_part_to_scrap(uuid, text, uuid);

create or replace function public.recover_old_part_to_scrap(
  p_asset_component_id uuid,
  p_disposal text,
  p_warehouse_id uuid default null,
  p_location_id uuid default null,
  p_scanned_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_comp public.asset_components%rowtype;
  v_company uuid;
  v_item uuid;
  v_serial public.serial_units%rowtype;
  v_must_return boolean := false;
  v_location_id uuid;
  v_balance public.stock_balances%rowtype;
  v_uom uuid;
  v_scan text := lower(btrim(coalesce(p_scanned_code, '')));
begin
  select * into v_comp
  from public.asset_components
  where asset_component_id = p_asset_component_id
  for update;

  if v_comp.asset_component_id is null then
    raise exception 'Không tìm thấy linh kiện cần thu hồi.';
  end if;
  if v_comp.status <> 'REMOVED' then
    raise exception 'Linh kiện chưa ở trạng thái đã tháo (REMOVED).';
  end if;
  if v_comp.recovered_at is not null then
    raise exception 'Linh kiện này đã được thu hồi trước đó.';
  end if;
  if p_disposal not in ('RETURN_TO_SCRAP', 'SCRAPPED') then
    raise exception 'Hình thức xử lý không hợp lệ.';
  end if;

  -- cờ bắt buộc lưu kho phế liệu (cấm hủy)
  if v_comp.item_id is not null then
    select coalesce(must_return_to_scrap, false) into v_must_return
    from public.item_master where item_id = v_comp.item_id;
  end if;
  if v_must_return and p_disposal <> 'RETURN_TO_SCRAP' then
    raise exception 'Mặt hàng này bắt buộc trả kho phế liệu, không được hủy.';
  end if;

  -- Đối chiếu danh tính: hàng có serial thì phải quét/nhập đúng mã (QR hoặc serial).
  if v_comp.serial_unit_id is not null then
    select * into v_serial from public.serial_units where serial_unit_id = v_comp.serial_unit_id for update;
    if p_disposal = 'RETURN_TO_SCRAP' then
      if v_scan = '' then
        raise exception 'Cần quét QR hoặc nhập serial đồ cũ để đối chiếu (serial cần thu: %).', v_serial.serial_no;
      end if;
      if v_scan <> lower(btrim(v_serial.qr_code)) and v_scan <> lower(btrim(v_serial.serial_no)) then
        raise exception 'Mã quét không khớp đồ cũ đã tháo (cần serial: %).', v_serial.serial_no;
      end if;
    elsif v_scan <> '' then
      -- Hủy: nếu có quét mà lệch thì cũng chặn.
      if v_scan <> lower(btrim(v_serial.qr_code)) and v_scan <> lower(btrim(v_serial.serial_no)) then
        raise exception 'Mã quét không khớp đồ cũ đã tháo (cần serial: %).', v_serial.serial_no;
      end if;
    end if;
  end if;

  select company_id into v_company from public.assets where asset_id = v_comp.asset_id;

  if p_disposal = 'RETURN_TO_SCRAP' then
    if p_warehouse_id is null then
      raise exception 'Chọn kho phế liệu để thu về.';
    end if;
    if not public.current_user_can_operate_warehouse(p_warehouse_id) then
      raise exception 'Bạn không có quyền nhập kho phế liệu này.';
    end if;

    -- Kệ: ưu tiên kệ người dùng chọn (phải thuộc kho & đang hoạt động).
    if p_location_id is not null then
      if not exists (
        select 1 from public.locations
        where location_id = p_location_id and warehouse_id = p_warehouse_id and is_active = true
      ) then
        raise exception 'Kệ không thuộc kho phế liệu đã chọn.';
      end if;
      v_location_id := p_location_id;
    end if;

    if v_location_id is null then
      select location_id into v_location_id
      from public.locations
      where warehouse_id = p_warehouse_id and is_active = true and location_type in ('DISPOSAL', 'RECOVERY')
      order by created_at limit 1;
    end if;
    if v_location_id is null then
      select location_id into v_location_id
      from public.locations
      where warehouse_id = p_warehouse_id and is_active = true
      order by created_at limit 1;
    end if;
    if v_location_id is null then
      insert into public.locations (warehouse_id, location_code, location_name, location_type, is_active)
      values (p_warehouse_id, 'PHE_LIEU', 'Khu phế liệu', 'DISPOSAL', true)
      returning location_id into v_location_id;
    end if;

    if v_comp.serial_unit_id is not null then
      v_item := v_serial.item_id;
      if v_company is null then v_company := v_serial.company_id; end if;
    else
      v_item := v_comp.item_id;
    end if;

    if v_item is null or v_company is null then
      raise exception 'Thiếu thông tin mặt hàng/công ty để nhập kho phế liệu.';
    end if;

    select primary_uom_id into v_uom from public.item_master where item_id = v_item;

    insert into public.stock_balances (company_id, warehouse_id, location_id, item_id, qty_on_hand, avg_cost)
    values (v_company, p_warehouse_id, v_location_id, v_item, 0, 0)
    on conflict (company_id, warehouse_id, location_id, item_id) do nothing;

    select * into v_balance
    from public.stock_balances
    where company_id = v_company and warehouse_id = p_warehouse_id
      and location_id = v_location_id and item_id = v_item
    for update;

    update public.stock_balances
    set qty_on_hand = qty_on_hand + 1
    where stock_balance_id = v_balance.stock_balance_id;

    if v_comp.serial_unit_id is not null then
      update public.serial_units
      set status = 'IN_STOCK', warehouse_id = p_warehouse_id, location_id = v_location_id
      where serial_unit_id = v_comp.serial_unit_id;
    end if;

    insert into public.stock_transactions (
      txn_type, company_id, item_id, qty, uom_id,
      warehouse_to, location_to, purpose_code,
      ref_doc_type, ref_doc_id, unit_cost, extended_cost, performed_by, notes
    ) values (
      'RECOVER_TO_SCRAP', v_company, v_item, 1, v_uom,
      p_warehouse_id, v_location_id, 'ADJUSTMENT',
      'ASSET_COMPONENT_RECOVERY', v_comp.asset_component_id, 0, 0, auth.uid(),
      'Thu hồi đồ cũ từ phiếu sửa chữa'
    );
  else
    -- SCRAPPED: hủy, không nhập kho; serial (nếu có) chuyển SCRAPPED -> còn lưu vết để kiểm kê.
    if v_comp.serial_unit_id is not null then
      update public.serial_units set status = 'SCRAPPED'
      where serial_unit_id = v_comp.serial_unit_id;
    end if;
  end if;

  update public.asset_components
  set recovered_at = now(),
      recovered_by = auth.uid(),
      recovery_disposal = p_disposal,
      recovery_warehouse_id = case when p_disposal = 'RETURN_TO_SCRAP' then p_warehouse_id else null end
  where asset_component_id = p_asset_component_id;

  return p_asset_component_id;
end;
$$;

grant execute on function public.recover_old_part_to_scrap(uuid, text, uuid, uuid, text) to authenticated;
