create or replace function public.sync_asset_use_request_plan_window(p_use_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_min_start timestamptz;
  v_max_end timestamptz;
begin
  select min(planned_start_at), max(planned_end_at)
  into v_min_start, v_max_end
  from public.asset_use_request_lines
  where use_request_id = p_use_request_id;

  if v_min_start is not null and v_max_end is not null then
    update public.asset_use_requests
    set planned_start_at = v_min_start,
        planned_end_at = v_max_end,
        updated_at = now()
    where use_request_id = p_use_request_id;
  else
    update public.asset_use_requests
    set updated_at = now()
    where use_request_id = p_use_request_id;
  end if;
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
  if public.asset_use_has_schedule_conflict(p_asset_id, v_start, v_end, null) then
    raise exception 'Asset already has an active/approved usage line overlapping this planned time';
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

create or replace function public.update_asset_use_request_header(
  p_use_request_id uuid,
  p_project_ref text default null,
  p_purpose text default null,
  p_usage_location text default null,
  p_notes text default null,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.asset_use_requests%rowtype;
begin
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
    raise exception 'Only DRAFT, RETURNED, or waiting-for-approval requests can be edited';
  end if;
  if p_expected_updated_at is not null and v_request.updated_at is distinct from p_expected_updated_at then
    raise exception 'Asset use request was updated by another user. Please reload and try again.';
  end if;

  update public.asset_use_requests
  set project_ref = nullif(trim(coalesce(p_project_ref, '')), ''),
      purpose = coalesce(nullif(trim(coalesce(p_purpose, '')), ''), v_request.purpose),
      usage_location = nullif(trim(coalesce(p_usage_location, '')), ''),
      notes = nullif(trim(coalesce(p_notes, '')), ''),
      updated_at = now()
  where use_request_id = p_use_request_id;

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (p_use_request_id, 'UPDATE_REQUEST', auth.uid(), v_request.status::text, v_request.status::text, 'Cap nhat thong tin phieu su dung tai san');

  return p_use_request_id;
end;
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

  if public.asset_use_has_schedule_conflict(p_asset_id, p_planned_start_at, p_planned_end_at, p_use_request_line_id) then
    raise exception 'Asset already has an active/approved usage line overlapping this planned time';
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

create or replace function public.delete_asset_use_request_line(
  p_use_request_line_id uuid,
  p_note text default null,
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
begin
  if not (public.current_user_has_role('ASSET_MANAGER') or public.current_user_has_role('ADMIN')) then
    raise exception 'ASSET_MANAGER role is required to delete this asset use line';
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
    raise exception 'Only DRAFT, RETURNED, or waiting-for-approval requests can delete asset lines';
  end if;
  if v_line.status not in ('DRAFT', 'WAITING_ASSET_ACCOUNTING_APPROVAL') then
    raise exception 'Only non-dispatched lines can be deleted';
  end if;
  if p_expected_updated_at is not null and v_request.updated_at is distinct from p_expected_updated_at then
    raise exception 'Asset use request was updated by another user. Please reload and try again.';
  end if;

  delete from public.asset_use_request_lines
  where use_request_line_id = p_use_request_line_id;

  perform public.sync_asset_use_request_plan_window(v_line.use_request_id);

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'DELETE_LINE', auth.uid(), v_request.status::text, v_request.status::text, coalesce(p_note, format('Xoa line #%s', v_line.line_seq)));

  return v_line.use_request_id;
end;
$$;

create or replace function public.delete_asset_use_request(
  p_use_request_id uuid,
  p_note text default null,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.asset_use_requests%rowtype;
begin
  if not (public.current_user_has_role('ASSET_MANAGER') or public.current_user_has_role('ADMIN')) then
    raise exception 'ASSET_MANAGER role is required to delete this asset use request';
  end if;

  select * into v_request
  from public.asset_use_requests
  where use_request_id = p_use_request_id
  for update;

  if v_request.use_request_id is null then
    raise exception 'Asset use request not found';
  end if;
  if v_request.status not in ('DRAFT', 'RETURNED', 'WAITING_ASSET_ACCOUNTING_APPROVAL') then
    raise exception 'Only DRAFT, RETURNED, or waiting-for-approval requests can be deleted';
  end if;
  if p_expected_updated_at is not null and v_request.updated_at is distinct from p_expected_updated_at then
    raise exception 'Asset use request was updated by another user. Please reload and try again.';
  end if;
  if exists (
    select 1
    from public.asset_use_request_lines
    where use_request_id = p_use_request_id
      and status not in ('DRAFT', 'WAITING_ASSET_ACCOUNTING_APPROVAL')
  ) then
    raise exception 'Only requests without downstream line actions can be deleted';
  end if;

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (p_use_request_id, 'DELETE_REQUEST', auth.uid(), v_request.status::text, 'DELETED', coalesce(p_note, 'Xoa phieu su dung tai san khi chua co downstream'));

  delete from public.asset_use_requests
  where use_request_id = p_use_request_id;

  return p_use_request_id;
end;
$$;

create or replace function public.submit_asset_use_request(
  p_use_request_id uuid,
  p_note text default null,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.asset_use_requests%rowtype;
  v_conflict_asset_id uuid;
begin
  select * into v_request
  from public.asset_use_requests
  where use_request_id = p_use_request_id
  for update;

  if v_request.use_request_id is null then
    raise exception 'Asset use request not found';
  end if;
  if v_request.status not in ('DRAFT', 'RETURNED') then
    raise exception 'Only DRAFT or RETURNED asset use requests can be submitted';
  end if;
  if p_expected_updated_at is not null and v_request.updated_at is distinct from p_expected_updated_at then
    raise exception 'Asset use request was updated by another user. Please reload and try again.';
  end if;
  if not exists (select 1 from public.asset_use_request_lines where use_request_id = p_use_request_id) then
    raise exception 'At least one asset line is required before submit';
  end if;

  select l.asset_id into v_conflict_asset_id
  from public.asset_use_request_lines l
  join public.asset_use_request_lines other
    on other.use_request_id = l.use_request_id
   and other.use_request_line_id <> l.use_request_line_id
   and other.asset_id = l.asset_id
   and l.planned_start_at < other.planned_end_at
   and l.planned_end_at > other.planned_start_at
  where l.use_request_id = p_use_request_id
  limit 1;
  if v_conflict_asset_id is not null then
    raise exception 'This request has overlapping lines for the same asset';
  end if;

  delete from public.asset_use_approval_steps where use_request_id = p_use_request_id;

  insert into public.asset_use_approval_steps (use_request_id, approval_level, approver_role_code, status)
  values
    (p_use_request_id, 1, 'ASSET_ACCOUNTANT', 'CURRENT'),
    (p_use_request_id, 2, 'ACCOUNTING', 'PENDING');

  update public.asset_use_requests
  set status = 'WAITING_ASSET_ACCOUNTING_APPROVAL',
      updated_at = now()
  where use_request_id = p_use_request_id;

  update public.asset_use_request_lines
  set status = 'WAITING_ASSET_ACCOUNTING_APPROVAL'
  where use_request_id = p_use_request_id
    and status = 'DRAFT';

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (p_use_request_id, 'SUBMIT', auth.uid(), v_request.status::text, 'WAITING_ASSET_ACCOUNTING_APPROVAL', p_note);

  return p_use_request_id;
end;
$$;

create or replace function public.act_on_asset_use_approval_step(
  p_use_request_id uuid,
  p_action text,
  p_note text default null,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.asset_use_requests%rowtype;
  v_step public.asset_use_approval_steps%rowtype;
  v_action text := upper(p_action);
  v_to_status public.asset_use_request_status;
  v_conflict record;
begin
  select * into v_request
  from public.asset_use_requests
  where use_request_id = p_use_request_id
  for update;

  if v_request.use_request_id is null then
    raise exception 'Asset use request not found';
  end if;
  if p_expected_updated_at is not null and v_request.updated_at is distinct from p_expected_updated_at then
    raise exception 'Asset use request was updated by another user. Please reload and try again.';
  end if;

  select * into v_step
  from public.asset_use_approval_steps
  where use_request_id = p_use_request_id
    and status = 'CURRENT'
  order by approval_level
  limit 1
  for update;

  if v_step.step_id is null then
    raise exception 'No current approval step found';
  end if;

  if not (
    public.current_user_has_role('ADMIN')
    or public.current_user_has_role(v_step.approver_role_code)
    or v_step.assigned_user_id = auth.uid()
  ) then
    raise exception 'ASSET_ACCOUNTANT role is required for this asset use approval step';
  end if;

  if v_action = 'APPROVE' then
    select *
    into v_conflict
    from public.get_asset_use_request_schedule_conflicts(p_use_request_id)
    limit 1;

    if v_conflict.use_request_line_id is not null then
      raise exception 'Không thể duyệt vì tài sản % đang trùng lịch với phiếu % (line #% từ % đến %). Hãy trả về để QLTS xử lý trước.',
        coalesce(v_conflict.asset_code || ' - ' || v_conflict.asset_name, v_conflict.asset_id::text),
        v_conflict.request_code,
        v_conflict.line_seq,
        to_char(v_conflict.planned_start_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI'),
        to_char(v_conflict.planned_end_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI');
    end if;

    update public.asset_use_approval_steps
    set status = 'APPROVED',
        acted_at = now(),
        acted_by = auth.uid(),
        note = p_note
    where step_id = v_step.step_id;
    v_to_status := 'APPROVED_WAITING_DISPATCH';
  elsif v_action = 'RETURN' then
    update public.asset_use_approval_steps
    set status = 'RETURNED',
        acted_at = now(),
        acted_by = auth.uid(),
        note = p_note
    where step_id = v_step.step_id;
    v_to_status := 'RETURNED';
  elsif v_action = 'REJECT' then
    update public.asset_use_approval_steps
    set status = 'REJECTED',
        acted_at = now(),
        acted_by = auth.uid(),
        note = p_note
    where step_id = v_step.step_id;
    v_to_status := 'REJECTED';
  else
    raise exception 'Unsupported action: %', p_action;
  end if;

  update public.asset_use_requests
  set status = v_to_status,
      updated_at = now()
  where use_request_id = p_use_request_id;

  update public.asset_use_request_lines
  set status = case
    when v_to_status = 'APPROVED_WAITING_DISPATCH' then 'APPROVED_WAITING_DISPATCH'::public.asset_use_line_status
    when v_to_status = 'RETURNED' then 'DRAFT'::public.asset_use_line_status
    when v_to_status = 'REJECTED' then 'CANCELLED'::public.asset_use_line_status
    else status
  end
  where use_request_id = p_use_request_id
    and status not in ('IN_USE', 'COMPLETED', 'CANCELLED');

  insert into public.asset_use_approval_logs (use_request_id, step_id, action, action_by, from_status, to_status, note)
  values (p_use_request_id, v_step.step_id, v_action, auth.uid(), v_request.status::text, v_to_status::text, p_note);

  return p_use_request_id;
end;
$$;

create or replace function public.revisit_asset_use_approval(
  p_use_request_id uuid,
  p_action text,
  p_note text default null,
  p_expected_updated_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.asset_use_requests%rowtype;
  v_action text := upper(p_action);
begin
  if not (public.current_user_has_role('ASSET_ACCOUNTANT') or public.current_user_has_role('ADMIN')) then
    raise exception 'ASSET_ACCOUNTANT role is required to revisit this approval';
  end if;

  select * into v_request
  from public.asset_use_requests
  where use_request_id = p_use_request_id
  for update;

  if v_request.use_request_id is null then
    raise exception 'Asset use request not found';
  end if;
  if v_request.status <> 'APPROVED_WAITING_DISPATCH' then
    raise exception 'Only APPROVED_WAITING_DISPATCH requests can be revisited';
  end if;
  if p_expected_updated_at is not null and v_request.updated_at is distinct from p_expected_updated_at then
    raise exception 'Asset use request was updated by another user. Please reload and try again.';
  end if;
  if exists (
    select 1
    from public.asset_use_request_lines
    where use_request_id = p_use_request_id
      and (actual_start_at is not null or status in ('IN_USE', 'STANDBY_ON_SITE', 'STOPPED_DOWN', 'UNDER_REPAIR', 'COMPLETED', 'RETURNED_TO_YARD'))
  ) then
    raise exception 'This request already has downstream dispatch/runtime actions';
  end if;

  if v_action not in ('RETURN', 'REJECT') then
    raise exception 'Unsupported revisit action: %', p_action;
  end if;

  update public.asset_use_requests
  set status = case
        when v_action = 'RETURN' then 'RETURNED'::public.asset_use_request_status
        else 'REJECTED'::public.asset_use_request_status
      end,
      updated_at = now()
  where use_request_id = p_use_request_id;

  update public.asset_use_request_lines
  set status = case
        when v_action = 'RETURN' then 'DRAFT'::public.asset_use_line_status
        else 'CANCELLED'::public.asset_use_line_status
      end
  where use_request_id = p_use_request_id
    and status = 'APPROVED_WAITING_DISPATCH';

  update public.asset_use_approval_steps
  set status = case
        when v_action = 'RETURN' then 'RETURNED'::public.asset_use_approval_step_status
        else 'REJECTED'::public.asset_use_approval_step_status
      end,
      acted_at = coalesce(acted_at, now()),
      acted_by = coalesce(acted_by, auth.uid()),
      note = coalesce(p_note, note)
  where use_request_id = p_use_request_id
    and status in ('PENDING', 'CURRENT', 'APPROVED');

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (
    p_use_request_id,
    v_action,
    auth.uid(),
    v_request.status::text,
    case when v_action = 'RETURN' then 'RETURNED' else 'REJECTED' end,
    p_note
  );

  return p_use_request_id;
end;
$$;

grant execute on function public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text, boolean, timestamptz) to authenticated;
grant execute on function public.update_asset_use_request_header(uuid, text, text, text, text, timestamptz) to authenticated;
grant execute on function public.update_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, text, timestamptz) to authenticated;
grant execute on function public.delete_asset_use_request_line(uuid, text, timestamptz) to authenticated;
grant execute on function public.delete_asset_use_request(uuid, text, timestamptz) to authenticated;
grant execute on function public.submit_asset_use_request(uuid, text, timestamptz) to authenticated;
grant execute on function public.act_on_asset_use_approval_step(uuid, text, text, timestamptz) to authenticated;
grant execute on function public.revisit_asset_use_approval(uuid, text, text, timestamptz) to authenticated;

notify pgrst, 'reload schema';
