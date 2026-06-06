-- Mục #4: Chặn "cho chạy lại" (resume) một dòng sử dụng đang Dừng máy nếu tài sản còn phiếu sửa CHƯA hoàn tất.
-- Phiếu ở 'WAITING_FINAL_ACCEPTANCE' (chờ nghiệm thu) coi như đội sửa đã xong -> vẫn cho chạy lại.

create or replace function public.resume_asset_use_line(p_use_request_line_id uuid, p_notes text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.asset_use_request_lines%rowtype;
  v_request public.asset_use_requests%rowtype;
  v_site_text text;
  v_open_repair_count integer;
begin
  select * into v_line from public.asset_use_request_lines where use_request_line_id = p_use_request_line_id for update;
  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;
  if v_line.status <> 'STOPPED_DOWN' then
    raise exception 'Only STOPPED_DOWN usage lines can be resumed';
  end if;

  -- Còn phiếu sửa chưa hoàn tất trên tài sản này thì không cho chạy lại.
  select count(*) into v_open_repair_count
  from public.repair_requests
  where asset_id = v_line.asset_id
    and status not in ('COMPLETED', 'CANCELLED', 'WAITING_FINAL_ACCEPTANCE');
  if v_open_repair_count > 0 then
    raise exception 'Tài sản còn phiếu sửa chưa hoàn tất, không thể cho chạy lại. Hãy hoàn tất sửa chữa trước.';
  end if;

  select * into v_request
  from public.asset_use_requests
  where use_request_id = v_line.use_request_id
  for update;

  v_site_text := coalesce(nullif(trim(v_request.usage_location), ''), 'Đang sử dụng tại công trình');

  update public.asset_usage_downtime_logs
  set ended_at = now()
  where use_request_line_id = p_use_request_line_id
    and ended_at is null;

  update public.asset_use_request_lines
  set status = 'IN_USE',
      notes = coalesce(p_notes, notes)
  where use_request_line_id = p_use_request_line_id;

  update public.assets
  set current_status = 'IN_USE',
      current_location_type = 'SITE',
      current_location_text = v_site_text,
      current_location_updated_at = now()
  where asset_id = v_line.asset_id;

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'RETURN_ASSET', auth.uid(), 'STOPPED_DOWN', 'IN_USE', p_notes);

  return p_use_request_line_id;
end;
$$;

grant execute on function public.resume_asset_use_line(uuid, text) to authenticated;
