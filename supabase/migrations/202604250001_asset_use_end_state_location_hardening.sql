alter table public.assets
  add column if not exists current_location_type public.asset_location_type,
  add column if not exists current_location_text text,
  add column if not exists current_location_updated_at timestamptz,
  add column if not exists latest_usage_end_state public.asset_return_mode;

update public.assets a
set current_location_type = coalesce(a.current_location_type, 'YARD'::public.asset_location_type),
    current_location_text = coalesce(
      a.current_location_text,
      case
        when l.location_id is not null then l.location_code || ' - ' || l.location_name
        else 'Bãi gốc / vị trí mặc định'
      end
    ),
    current_location_updated_at = coalesce(a.current_location_updated_at, now())
from public.locations l
where a.default_location_id = l.location_id
  and (
    a.current_location_type is null
    or a.current_location_text is null
    or a.current_location_updated_at is null
  );

update public.assets
set current_location_type = coalesce(current_location_type, 'YARD'::public.asset_location_type),
    current_location_text = coalesce(current_location_text, 'Bãi gốc / vị trí mặc định'),
    current_location_updated_at = coalesce(current_location_updated_at, now())
where current_location_type is null
   or current_location_text is null
   or current_location_updated_at is null;

create or replace function public.dispatch_asset_use_line(p_use_request_line_id uuid, p_notes text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.asset_use_request_lines%rowtype;
  v_request public.asset_use_requests%rowtype;
  v_asset public.assets%rowtype;
  v_site_text text;
begin
  if not (public.current_user_has_role('ASSET_MANAGER') or public.current_user_has_role('ADMIN')) then
    raise exception 'ASSET_MANAGER role is required to dispatch asset';
  end if;

  select * into v_line from public.asset_use_request_lines where use_request_line_id = p_use_request_line_id for update;
  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;

  select * into v_asset from public.assets where asset_id = v_line.asset_id for update;
  select * into v_request from public.asset_use_requests where use_request_id = v_line.use_request_id for update;

  if v_request.status <> 'APPROVED_WAITING_DISPATCH' or v_line.status <> 'APPROVED_WAITING_DISPATCH' then
    raise exception 'Asset use line must be approved before dispatch';
  end if;
  if v_asset.current_status in ('UNDER_REPAIR', 'STOPPED_DOWN') then
    raise exception 'Asset cannot be dispatched while UNDER_REPAIR or STOPPED_DOWN';
  end if;
  if public.asset_use_has_schedule_conflict(v_line.asset_id, v_line.planned_start_at, v_line.planned_end_at, v_line.use_request_line_id) then
    raise exception 'Asset has another active/approved usage line in this time range';
  end if;
  if exists (
    select 1
    from public.asset_use_request_lines l
    where l.asset_id = v_line.asset_id
      and l.use_request_line_id <> v_line.use_request_line_id
      and l.status in ('IN_USE', 'STANDBY_ON_SITE', 'STOPPED_DOWN', 'UNDER_REPAIR')
  ) then
    raise exception 'Asset is already active on another usage line';
  end if;

  v_site_text := coalesce(nullif(trim(v_request.usage_location), ''), 'Đang sử dụng tại công trình');

  update public.asset_use_request_lines
  set actual_start_at = coalesce(actual_start_at, now()),
      status = 'IN_USE',
      notes = coalesce(p_notes, notes)
  where use_request_line_id = p_use_request_line_id;

  update public.assets
  set current_status = 'IN_USE',
      current_location_type = 'SITE',
      current_location_text = v_site_text,
      current_location_updated_at = now(),
      latest_usage_end_state = null
  where asset_id = v_line.asset_id;

  update public.asset_use_requests
  set status = 'IN_PROGRESS'
  where use_request_id = v_line.use_request_id;

  insert into public.asset_movements (
    asset_id,
    use_request_line_id,
    movement_type,
    from_location_type,
    from_location_ref,
    to_location_type,
    to_location_ref,
    moved_by,
    notes
  )
  values (v_line.asset_id, p_use_request_line_id, 'CHECK_OUT', 'YARD', coalesce(v_asset.current_location_text, 'Bãi gốc / vị trí mặc định'), 'SITE', v_site_text, auth.uid(), p_notes);

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'DISPATCH', auth.uid(), v_line.status::text, 'IN_USE', p_notes);

  return p_use_request_line_id;
end;
$$;

create or replace function public.complete_asset_use_line(
  p_use_request_line_id uuid,
  p_return_mode public.asset_return_mode,
  p_return_location_type public.asset_location_type default 'YARD',
  p_return_location_text text default null,
  p_hold_until timestamptz default null,
  p_next_handover_line_id uuid default null,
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
  v_asset public.assets%rowtype;
  v_next_line public.asset_use_request_lines%rowtype;
  v_next_request public.asset_use_requests%rowtype;
  v_new_line_status public.asset_use_line_status;
  v_asset_status public.asset_status;
  v_movement public.asset_movement_type;
  v_effective_location_type public.asset_location_type;
  v_effective_location_text text;
  v_default_yard_text text;
begin
  select * into v_line
  from public.asset_use_request_lines
  where use_request_line_id = p_use_request_line_id
  for update;

  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;

  if v_line.status not in ('IN_USE', 'STANDBY_ON_SITE', 'STOPPED_DOWN') then
    raise exception 'Only active asset use lines can be completed/returned';
  end if;

  select * into v_request
  from public.asset_use_requests
  where use_request_id = v_line.use_request_id
  for update;

  select * into v_asset
  from public.assets
  where asset_id = v_line.asset_id
  for update;

  select coalesce(location_code || ' - ' || location_name, 'Bãi gốc / vị trí mặc định')
  into v_default_yard_text
  from public.locations
  where location_id = v_asset.default_location_id;

  v_default_yard_text := coalesce(v_default_yard_text, 'Bãi gốc / vị trí mặc định');

  if p_return_mode = 'HOLD_ON_SITE' then
    if p_hold_until is null then
      raise exception 'Hold until is required for HOLD_ON_SITE';
    end if;
    if p_hold_until <= now() then
      raise exception 'Hold until must be later than now';
    end if;
    if coalesce(nullif(trim(p_return_location_text), ''), nullif(trim(v_request.usage_location), '')) is null then
      raise exception 'Site / current location is required for HOLD_ON_SITE';
    end if;
  end if;

  if p_return_mode = 'HANDOVER_TO_NEXT_JOB' then
    if p_next_handover_line_id is null then
      raise exception 'Next usage line is required for HANDOVER_TO_NEXT_JOB';
    end if;

    select * into v_next_line
    from public.asset_use_request_lines
    where use_request_line_id = p_next_handover_line_id
    for update;

    if v_next_line.use_request_line_id is null then
      raise exception 'Next usage line not found';
    end if;
    if v_next_line.asset_id <> v_line.asset_id then
      raise exception 'Next usage line must belong to the same asset';
    end if;
    if v_next_line.use_request_line_id = v_line.use_request_line_id then
      raise exception 'Current line cannot hand over to itself';
    end if;
    if v_next_line.status <> 'APPROVED_WAITING_DISPATCH' then
      raise exception 'Next usage line must be approved and waiting dispatch before handover';
    end if;
    if v_next_line.planned_start_at < coalesce(v_line.actual_start_at, v_line.planned_start_at) then
      raise exception 'Next usage line timing is not valid for handover';
    end if;

    select * into v_next_request
    from public.asset_use_requests
    where use_request_id = v_next_line.use_request_id
    for update;
  end if;

  if p_return_mode = 'HOLD_ON_SITE' then
    v_new_line_status := 'COMPLETED';
    v_asset_status := 'STANDBY_ON_SITE';
    v_movement := 'MOVE_TO_SITE_HOLD';
    v_effective_location_type := 'SITE';
    v_effective_location_text := coalesce(nullif(trim(p_return_location_text), ''), nullif(trim(v_request.usage_location), ''), 'Công trình đang giữ tài sản');
  elsif p_return_mode = 'HANDOVER_TO_NEXT_JOB' then
    v_new_line_status := 'COMPLETED';
    v_asset_status := 'IN_USE';
    v_movement := 'HANDOVER_NEXT_JOB';
    v_effective_location_type := 'SITE';
    v_effective_location_text := coalesce(nullif(trim(v_next_request.usage_location), ''), nullif(trim(p_return_location_text), ''), 'Công trình kế tiếp');
  elsif p_return_mode = 'SEND_TO_REPAIR' then
    v_new_line_status := 'COMPLETED';
    v_asset_status := 'UNDER_REPAIR';
    v_movement := 'SEND_TO_REPAIR';
    v_effective_location_type := 'REPAIR';
    v_effective_location_text := coalesce(nullif(trim(p_return_location_text), ''), 'Đang chuyển đi sửa');
  else
    v_new_line_status := 'RETURNED_TO_YARD';
    v_asset_status := 'NORMAL';
    v_movement := 'RETURN_TO_YARD';
    v_effective_location_type := 'YARD';
    v_effective_location_text := coalesce(nullif(trim(p_return_location_text), ''), v_default_yard_text);
  end if;

  update public.asset_usage_downtime_logs
  set ended_at = now()
  where use_request_line_id = p_use_request_line_id
    and ended_at is null;

  update public.asset_use_request_lines
  set actual_end_at = coalesce(actual_end_at, now()),
      return_mode = p_return_mode,
      return_location_type = v_effective_location_type,
      return_location_text = v_effective_location_text,
      hold_until = case when p_return_mode = 'HOLD_ON_SITE' then p_hold_until else null end,
      next_handover_line_id = case when p_return_mode = 'HANDOVER_TO_NEXT_JOB' then p_next_handover_line_id else null end,
      status = v_new_line_status,
      notes = coalesce(p_notes, notes)
  where use_request_line_id = p_use_request_line_id;

  if p_return_mode = 'HANDOVER_TO_NEXT_JOB' then
    update public.asset_use_request_lines
    set actual_start_at = coalesce(actual_start_at, now()),
        status = 'IN_USE',
        notes = coalesce(p_notes, notes)
    where use_request_line_id = p_next_handover_line_id;

    update public.asset_use_requests
    set status = 'IN_PROGRESS'
    where use_request_id = v_next_line.use_request_id;
  end if;

  if p_return_mode = 'SEND_TO_REPAIR'
     and not exists (
       select 1
       from public.repair_requests r
       where r.asset_use_request_line_id = p_use_request_line_id
         and r.status not in ('COMPLETED', 'CANCELLED')
     ) then
    perform public.create_repair_request(
      v_request.company_id,
      v_request.requesting_department_id,
      v_line.asset_id,
      coalesce(nullif(trim(p_notes), ''), 'Chuyển đi sửa sau khi kết thúc line sử dụng'),
      'HIGH',
      null,
      p_notes,
      coalesce(v_request.usage_location, p_return_location_text),
      false,
      'Sinh tự động từ end-state SEND_TO_REPAIR',
      null
    );
  end if;

  update public.assets
  set current_status = v_asset_status,
      current_location_type = v_effective_location_type,
      current_location_text = v_effective_location_text,
      current_location_updated_at = now(),
      latest_usage_end_state = p_return_mode
  where asset_id = v_line.asset_id;

  insert into public.asset_movements (
    asset_id,
    use_request_line_id,
    movement_type,
    from_location_type,
    from_location_ref,
    to_location_type,
    to_location_ref,
    moved_by,
    notes
  )
  values (
    v_line.asset_id,
    p_use_request_line_id,
    v_movement,
    'SITE',
    coalesce(v_request.usage_location, v_asset.current_location_text, 'Công trình hiện tại'),
    v_effective_location_type,
    v_effective_location_text,
    auth.uid(),
    p_notes
  );

  if not exists (
    select 1 from public.asset_use_request_lines
    where use_request_id = v_line.use_request_id
      and status in ('DRAFT', 'WAITING_ASSET_ACCOUNTING_APPROVAL', 'WAITING_ACCOUNTING_APPROVAL', 'APPROVED_WAITING_DISPATCH', 'IN_USE', 'STANDBY_ON_SITE', 'STOPPED_DOWN', 'UNDER_REPAIR')
  ) then
    update public.asset_use_requests
    set status = 'COMPLETED'
    where use_request_id = v_line.use_request_id;
  end if;

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'RETURN_ASSET', auth.uid(), v_line.status::text, v_new_line_status::text, p_notes);

  return p_use_request_line_id;
end;
$$;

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
begin
  select * into v_line from public.asset_use_request_lines where use_request_line_id = p_use_request_line_id for update;
  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;
  if v_line.status <> 'STOPPED_DOWN' then
    raise exception 'Only STOPPED_DOWN usage lines can be resumed';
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

create or replace function public.report_asset_usage_incident(
  p_use_request_line_id uuid,
  p_fault_mode public.asset_usage_fault_mode,
  p_symptoms text,
  p_notes text default null,
  p_assigned_repair_team_id uuid default null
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
  v_site_text text;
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

  v_site_text := coalesce(nullif(trim(v_request.usage_location), ''), 'Đang sử dụng tại công trình');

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
    can_still_run,
    assigned_repair_team_id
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
    p_fault_mode = 'RUNNING_WITH_FAULT',
    p_assigned_repair_team_id
  )
  returning repair_id into v_repair_id;

  insert into public.repair_issues (
    repair_id,
    issue_seq,
    title,
    reported_symptom_detail,
    priority,
    status,
    assigned_repair_team_id,
    notes
  )
  values (
    v_repair_id,
    1,
    'Báo hư trong quá trình sử dụng',
    p_symptoms,
    case when p_fault_mode = 'STOPPED_DOWN' then 'HIGH' else 'NORMAL' end,
    'NEW',
    p_assigned_repair_team_id,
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
      end,
      current_location_type = 'SITE',
      current_location_text = v_site_text,
      current_location_updated_at = now()
  where asset_id = v_line.asset_id;

  insert into public.asset_movements (asset_id, use_request_line_id, movement_type, from_location_type, to_location_type, moved_by, notes)
  values (v_line.asset_id, p_use_request_line_id, 'SEND_TO_REPAIR', 'SITE', 'REPAIR', auth.uid(), p_notes);

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'INCIDENT', auth.uid(), v_line.status::text, p_fault_mode::text, p_notes);

  return v_repair_id;
end;
$$;

notify pgrst, 'reload schema';
