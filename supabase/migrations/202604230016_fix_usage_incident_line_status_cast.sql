-- Fix enum cast in report_asset_usage_incident.
-- asset_use_request_lines.status is asset_use_line_status, so CASE branches must return that enum type.

create or replace function public.report_asset_usage_incident(
  p_use_request_line_id uuid,
  p_fault_mode public.asset_usage_fault_mode,
  p_symptoms text,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.asset_use_request_lines%rowtype;
  v_request public.asset_use_requests%rowtype;
  v_repair_id uuid;
  v_issue_id uuid;
begin
  select * into v_line
  from public.asset_use_request_lines
  where use_request_line_id = p_use_request_line_id
  for update;

  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;
  if v_line.status not in ('IN_USE', 'STANDBY_ON_SITE', 'STOPPED_DOWN') then
    raise exception 'Incident can only be created for active usage lines';
  end if;
  if not public.current_user_can_operate_asset(v_line.asset_id) then
    raise exception 'Asset is outside your assigned management scope';
  end if;

  select * into v_request
  from public.asset_use_requests
  where use_request_id = v_line.use_request_id;

  insert into public.repair_requests (
    repair_code,
    company_id,
    department_id,
    asset_id,
    reported_by,
    symptoms,
    urgency,
    notes,
    status,
    asset_use_request_line_id,
    repair_origin,
    breakdown_location,
    can_still_run
  )
  values (
    public.next_document_code(v_request.company_id, 'SC'),
    v_request.company_id,
    v_request.requesting_department_id,
    v_line.asset_id,
    auth.uid(),
    p_symptoms,
    case when p_fault_mode = 'STOPPED_DOWN' then 'HIGH' else 'NORMAL' end,
    p_notes,
    'NEW',
    p_use_request_line_id,
    'USAGE_INCIDENT',
    v_request.usage_location,
    p_fault_mode = 'RUNNING_WITH_FAULT'
  )
  returning repair_id into v_repair_id;

  insert into public.repair_issues (
    repair_id,
    issue_seq,
    title,
    reported_symptom_detail,
    priority,
    status,
    notes
  )
  values (
    v_repair_id,
    1,
    'Báo hư trong quá trình sử dụng',
    p_symptoms,
    case when p_fault_mode = 'STOPPED_DOWN' then 'HIGH' else 'NORMAL' end,
    'NEW',
    p_notes
  )
  returning repair_issue_id into v_issue_id;

  insert into public.asset_usage_downtime_logs (
    use_request_line_id,
    asset_id,
    fault_mode,
    is_billable_pause,
    repair_request_id,
    repair_issue_id,
    notes
  )
  values (
    p_use_request_line_id,
    v_line.asset_id,
    p_fault_mode,
    p_fault_mode = 'STOPPED_DOWN',
    v_repair_id,
    v_issue_id,
    p_notes
  );

  update public.asset_use_request_lines
  set status = case
    when p_fault_mode = 'STOPPED_DOWN' then 'STOPPED_DOWN'::public.asset_use_line_status
    else 'IN_USE'::public.asset_use_line_status
  end
  where use_request_line_id = p_use_request_line_id;

  update public.assets
  set current_status = case
    when p_fault_mode = 'STOPPED_DOWN' then 'STOPPED_DOWN'::public.asset_status
    else 'IN_USE_WITH_FAULT'::public.asset_status
  end
  where asset_id = v_line.asset_id;

  insert into public.asset_movements (
    asset_id,
    use_request_line_id,
    movement_type,
    from_location_type,
    to_location_type,
    moved_by,
    notes
  )
  values (
    v_line.asset_id,
    p_use_request_line_id,
    'SEND_TO_REPAIR',
    'SITE',
    'REPAIR',
    auth.uid(),
    p_notes
  );

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'INCIDENT', auth.uid(), v_line.status::text, p_fault_mode::text, p_notes);

  return v_repair_id;
end;
$$;

grant execute on function public.report_asset_usage_incident(uuid, public.asset_usage_fault_mode, text, text) to authenticated;

notify pgrst, 'reload schema';
