drop function if exists public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text, boolean);
drop function if exists public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text, boolean, timestamptz);
drop function if exists public.update_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, text);
drop function if exists public.update_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, text, timestamptz);

create or replace function public.asset_use_has_schedule_conflict(
  p_asset_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_ignore_line_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.explain_asset_use_schedule_blocker(p_asset_id, p_start_at, p_end_at, p_ignore_line_id) blocker
    where coalesce(blocker.blocker_type, 'NO_MATCH_FOUND') <> 'NO_MATCH_FOUND'
  );
$$;

create or replace function public.add_asset_use_request_line(
  p_use_request_id uuid,
  p_asset_id uuid,
  p_planned_start_at timestamptz default null,
  p_planned_end_at timestamptz default null,
  p_charge_basis public.asset_charge_basis default 'DAY',
  p_base_rate numeric default 0,
  p_standby_rate numeric default 0,
  p_overtime_rate numeric default 0,
  p_notes text default null,
  p_allow_schedule_overlap boolean default false,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.asset_use_requests%rowtype;
  v_assignment public.asset_management_assignments%rowtype;
  v_asset public.assets%rowtype;
  v_line_id uuid;
  v_line_seq integer;
  v_start timestamptz;
  v_end timestamptz;
  v_estimated numeric;
  v_blocker record;
begin
  if not public.current_user_can_access_asset(p_asset_id) then
    raise exception 'Asset is outside your assigned management scope';
  end if;

  if not (public.current_user_has_role('ASSET_MANAGER') or public.current_user_has_role('ADMIN')) then
    raise exception 'ASSET_MANAGER role is required to edit this asset use request';
  end if;

  select * into v_request
  from public.asset_use_requests
  where use_request_id = p_use_request_id
  for update;

  if v_request.use_request_id is null then
    raise exception 'Asset use request not found';
  end if;
  if v_request.status not in ('DRAFT', 'RETURNED', 'WAITING_ASSET_ACCOUNTING_APPROVAL') then
    raise exception 'Only DRAFT, RETURNED, or waiting-for-approval requests can add asset lines';
  end if;
  if p_expected_updated_at is not null and v_request.updated_at is distinct from p_expected_updated_at then
    raise exception 'Asset use request was updated by another user. Please reload and try again.';
  end if;

  select * into v_assignment
  from public.asset_management_assignments
  where asset_id = p_asset_id
    and is_current = true
  limit 1;

  select * into v_asset
  from public.assets
  where asset_id = p_asset_id
  for update;

  if v_asset.asset_id is null then
    raise exception 'Asset not found';
  end if;
  if v_asset.current_status in ('IN_USE', 'IN_USE_WITH_FAULT', 'STANDBY_ON_SITE', 'STOPPED_DOWN', 'UNDER_REPAIR') then
    raise exception 'Asset current status does not allow new rental/use request';
  end if;

  if exists (
    select 1
    from public.asset_use_request_lines l
    join public.asset_management_assignments a on a.assignment_id = l.asset_management_assignment_id
    where l.use_request_id = p_use_request_id
      and a.managing_department_id is distinct from v_assignment.managing_department_id
  ) then
    raise exception 'This request already contains assets from another managing department';
  end if;

  v_start := coalesce(p_planned_start_at, v_request.planned_start_at);
  v_end := coalesce(p_planned_end_at, v_request.planned_end_at);
  if v_end <= v_start then
    raise exception 'Line planned end must be after planned start';
  end if;

  select *
  into v_blocker
  from public.explain_asset_use_schedule_blocker(p_asset_id, v_start, v_end, null)
  limit 1;

  if coalesce(v_blocker.blocker_type, 'NO_MATCH_FOUND') <> 'NO_MATCH_FOUND' then
    raise exception 'ASSET_USE_CONFLICT|%|%|%|%|%|%|%|%|%',
      v_blocker.blocker_type,
      coalesce(v_blocker.request_code, 'Phiếu đang chặn tài sản'),
      coalesce(v_blocker.line_seq, 0),
      coalesce(v_blocker.request_status_text, v_blocker.blocker_type),
      coalesce(v_blocker.line_status_text, v_blocker.blocker_type),
      coalesce(v_blocker.project_ref, '-'),
      coalesce(v_blocker.usage_location, '-'),
      coalesce(v_blocker.use_request_id::text, ''),
      coalesce(v_blocker.use_request_line_id::text, '');
  end if;

  select coalesce(max(line_seq), 0) + 1
  into v_line_seq
  from public.asset_use_request_lines
  where use_request_id = p_use_request_id;

  v_estimated := public.calculate_asset_line_estimated_charge(p_charge_basis, p_base_rate, v_start, v_end);

  insert into public.asset_use_request_lines (
    use_request_id,
    asset_id,
    asset_management_assignment_id,
    line_seq,
    planned_start_at,
    planned_end_at,
    charge_basis,
    base_rate,
    standby_rate,
    overtime_rate,
    estimated_charge,
    approved_charge,
    notes,
    status
  )
  values (
    p_use_request_id,
    p_asset_id,
    v_assignment.assignment_id,
    v_line_seq,
    v_start,
    v_end,
    p_charge_basis,
    coalesce(p_base_rate, 0),
    coalesce(p_standby_rate, 0),
    coalesce(p_overtime_rate, 0),
    v_estimated,
    v_estimated,
    p_notes,
    case when v_request.status = 'WAITING_ASSET_ACCOUNTING_APPROVAL' then 'WAITING_ASSET_ACCOUNTING_APPROVAL'::public.asset_use_line_status else 'DRAFT'::public.asset_use_line_status end
  )
  returning use_request_line_id into v_line_id;

  perform public.sync_asset_use_request_plan_window(p_use_request_id);

  return v_line_id;
end;
$$;

create or replace function public.add_asset_use_request_line(
  p_use_request_id uuid,
  p_asset_id uuid,
  p_planned_start_at timestamptz default null,
  p_planned_end_at timestamptz default null,
  p_charge_basis public.asset_charge_basis default 'DAY',
  p_base_rate numeric default 0,
  p_standby_rate numeric default 0,
  p_overtime_rate numeric default 0,
  p_notes text default null,
  p_allow_schedule_overlap boolean default false
)
returns uuid
language sql
security definer
set search_path = public
as $$
  select public.add_asset_use_request_line(
    p_use_request_id => p_use_request_id,
    p_asset_id => p_asset_id,
    p_planned_start_at => p_planned_start_at,
    p_planned_end_at => p_planned_end_at,
    p_charge_basis => p_charge_basis,
    p_base_rate => p_base_rate,
    p_standby_rate => p_standby_rate,
    p_overtime_rate => p_overtime_rate,
    p_notes => p_notes,
    p_allow_schedule_overlap => p_allow_schedule_overlap,
    p_expected_updated_at => null
  );
$$;

create or replace function public.update_asset_use_request_line(
  p_use_request_line_id uuid,
  p_asset_id uuid,
  p_planned_start_at timestamptz,
  p_planned_end_at timestamptz,
  p_charge_basis public.asset_charge_basis default 'DAY',
  p_base_rate numeric default 0,
  p_notes text default null,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.asset_use_request_lines%rowtype;
  v_request public.asset_use_requests%rowtype;
  v_assignment public.asset_management_assignments%rowtype;
  v_asset public.assets%rowtype;
  v_estimated numeric;
  v_blocker record;
begin
  if not (public.current_user_has_role('ASSET_MANAGER') or public.current_user_has_role('ADMIN')) then
    raise exception 'ASSET_MANAGER role is required to edit this asset use line';
  end if;

  select * into v_line
  from public.asset_use_request_lines
  where use_request_line_id = p_use_request_line_id
  for update;

  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;

  select * into v_request
  from public.asset_use_requests
  where use_request_id = v_line.use_request_id
  for update;

  if v_request.status not in ('DRAFT', 'RETURNED', 'WAITING_ASSET_ACCOUNTING_APPROVAL') then
    raise exception 'Only DRAFT, RETURNED, or waiting-for-approval requests can edit asset lines';
  end if;
  if v_line.status not in ('DRAFT', 'WAITING_ASSET_ACCOUNTING_APPROVAL') then
    raise exception 'Only non-dispatched lines can be edited';
  end if;
  if p_expected_updated_at is not null and v_request.updated_at is distinct from p_expected_updated_at then
    raise exception 'Asset use request was updated by another user. Please reload and try again.';
  end if;

  if not public.current_user_can_access_asset(p_asset_id) then
    raise exception 'Asset is outside your assigned management scope';
  end if;

  select * into v_asset
  from public.assets
  where asset_id = p_asset_id
  for update;

  if v_asset.asset_id is null then
    raise exception 'Asset not found';
  end if;
  if v_asset.current_status in ('IN_USE', 'IN_USE_WITH_FAULT', 'STANDBY_ON_SITE', 'STOPPED_DOWN', 'UNDER_REPAIR') then
    raise exception 'Asset current status does not allow new rental/use request';
  end if;

  if p_planned_end_at <= p_planned_start_at then
    raise exception 'Line planned end must be after planned start';
  end if;

  select *
  into v_blocker
  from public.explain_asset_use_schedule_blocker(p_asset_id, p_planned_start_at, p_planned_end_at, p_use_request_line_id)
  limit 1;

  if coalesce(v_blocker.blocker_type, 'NO_MATCH_FOUND') <> 'NO_MATCH_FOUND' then
    raise exception 'ASSET_USE_CONFLICT|%|%|%|%|%|%|%|%|%',
      v_blocker.blocker_type,
      coalesce(v_blocker.request_code, 'Phiếu đang chặn tài sản'),
      coalesce(v_blocker.line_seq, 0),
      coalesce(v_blocker.request_status_text, v_blocker.blocker_type),
      coalesce(v_blocker.line_status_text, v_blocker.blocker_type),
      coalesce(v_blocker.project_ref, '-'),
      coalesce(v_blocker.usage_location, '-'),
      coalesce(v_blocker.use_request_id::text, ''),
      coalesce(v_blocker.use_request_line_id::text, '');
  end if;

  select * into v_assignment
  from public.asset_management_assignments
  where asset_id = p_asset_id
    and is_current = true
  limit 1;

  if exists (
    select 1
    from public.asset_use_request_lines l
    join public.asset_management_assignments a on a.assignment_id = l.asset_management_assignment_id
    where l.use_request_id = v_line.use_request_id
      and l.use_request_line_id <> p_use_request_line_id
      and a.managing_department_id is distinct from v_assignment.managing_department_id
  ) then
    raise exception 'This request already contains assets from another managing department';
  end if;

  v_estimated := public.calculate_asset_line_estimated_charge(p_charge_basis, p_base_rate, p_planned_start_at, p_planned_end_at);

  update public.asset_use_request_lines
  set asset_id = p_asset_id,
      asset_management_assignment_id = v_assignment.assignment_id,
      planned_start_at = p_planned_start_at,
      planned_end_at = p_planned_end_at,
      charge_basis = p_charge_basis,
      base_rate = coalesce(p_base_rate, 0),
      estimated_charge = v_estimated,
      approved_charge = v_estimated,
      notes = nullif(trim(coalesce(p_notes, '')), '')
  where use_request_line_id = p_use_request_line_id;

  perform public.sync_asset_use_request_plan_window(v_line.use_request_id);

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'UPDATE_LINE', auth.uid(), v_request.status::text, v_request.status::text, format('Cap nhat line #%s', v_line.line_seq));

  return p_use_request_line_id;
end;
$$;

create or replace function public.update_asset_use_request_line(
  p_use_request_line_id uuid,
  p_asset_id uuid,
  p_planned_start_at timestamptz,
  p_planned_end_at timestamptz,
  p_charge_basis public.asset_charge_basis default 'DAY',
  p_base_rate numeric default 0,
  p_notes text default null
)
returns uuid
language sql
security definer
set search_path = public
as $$
  select public.update_asset_use_request_line(
    p_use_request_line_id => p_use_request_line_id,
    p_asset_id => p_asset_id,
    p_planned_start_at => p_planned_start_at,
    p_planned_end_at => p_planned_end_at,
    p_charge_basis => p_charge_basis,
    p_base_rate => p_base_rate,
    p_notes => p_notes,
    p_expected_updated_at => null
  );
$$;

grant execute on function public.asset_use_has_schedule_conflict(uuid, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text, boolean) to authenticated;
grant execute on function public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text, boolean, timestamptz) to authenticated;
grant execute on function public.update_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, text) to authenticated;
grant execute on function public.update_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, text, timestamptz) to authenticated;

notify pgrst, 'reload schema';
