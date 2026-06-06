create or replace function public.get_asset_use_schedule_conflicts(
  p_asset_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_ignore_line_id uuid default null
)
returns table (
  asset_id uuid,
  use_request_id uuid,
  use_request_line_id uuid,
  request_code text,
  project_ref text,
  usage_location text,
  request_status public.asset_use_request_status,
  line_status public.asset_use_line_status,
  line_seq integer,
  planned_start_at timestamptz,
  planned_end_at timestamptz,
  actual_start_at timestamptz,
  actual_end_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    l.asset_id,
    l.use_request_id,
    l.use_request_line_id,
    r.request_code,
    r.project_ref,
    r.usage_location,
    r.status,
    l.status,
    l.line_seq,
    l.planned_start_at,
    l.planned_end_at,
    l.actual_start_at,
    l.actual_end_at
  from public.asset_use_request_lines l
  join public.asset_use_requests r on r.use_request_id = l.use_request_id
  where l.asset_id = p_asset_id
    and (p_ignore_line_id is null or l.use_request_line_id <> p_ignore_line_id)
    and l.status in (
      'WAITING_ASSET_ACCOUNTING_APPROVAL',
      'WAITING_ACCOUNTING_APPROVAL',
      'APPROVED_WAITING_DISPATCH',
      'IN_USE',
      'STANDBY_ON_SITE',
      'STOPPED_DOWN',
      'UNDER_REPAIR'
    )
    and p_start_at < l.planned_end_at
    and p_end_at > l.planned_start_at
  order by l.planned_start_at, l.line_seq;
$$;

update public.asset_use_request_lines
set status = 'COMPLETED'
where actual_end_at is not null
  and return_mode in ('HOLD_ON_SITE', 'SEND_TO_REPAIR', 'HANDOVER_TO_NEXT_JOB')
  and status in ('STANDBY_ON_SITE', 'UNDER_REPAIR');

update public.asset_use_requests r
set status = 'COMPLETED'
where r.status = 'IN_PROGRESS'
  and not exists (
    select 1
    from public.asset_use_request_lines l
    where l.use_request_id = r.use_request_id
      and l.status in (
        'DRAFT',
        'WAITING_ASSET_ACCOUNTING_APPROVAL',
        'WAITING_ACCOUNTING_APPROVAL',
        'APPROVED_WAITING_DISPATCH',
        'IN_USE',
        'STANDBY_ON_SITE',
        'STOPPED_DOWN',
        'UNDER_REPAIR'
      )
  );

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

  select * into v_request
  from public.asset_use_requests
  where use_request_id = p_use_request_id
  for update;

  if v_request.use_request_id is null then
    raise exception 'Asset use request not found';
  end if;
  if v_request.status <> 'DRAFT' then
    raise exception 'Only DRAFT requests can add asset lines';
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
    notes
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
    p_notes
  )
  returning use_request_line_id into v_line_id;

  return v_line_id;
end;
$$;

create or replace function public.submit_asset_use_request(p_use_request_id uuid, p_note text default null)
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
  set status = 'WAITING_ASSET_ACCOUNTING_APPROVAL'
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

grant execute on function public.get_asset_use_schedule_conflicts(uuid, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text, boolean) to authenticated;

create or replace function public.get_asset_use_request_schedule_conflicts(p_use_request_id uuid)
returns table (
  asset_id uuid,
  asset_code text,
  asset_name text,
  use_request_id uuid,
  use_request_line_id uuid,
  request_code text,
  project_ref text,
  usage_location text,
  request_status public.asset_use_request_status,
  line_status public.asset_use_line_status,
  line_seq integer,
  planned_start_at timestamptz,
  planned_end_at timestamptz,
  actual_start_at timestamptz,
  actual_end_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.asset_id,
    a.asset_code,
    a.asset_name,
    c.use_request_id,
    c.use_request_line_id,
    c.request_code,
    c.project_ref,
    c.usage_location,
    c.request_status,
    c.line_status,
    c.line_seq,
    c.planned_start_at,
    c.planned_end_at,
    c.actual_start_at,
    c.actual_end_at
  from public.asset_use_request_lines l
  join public.assets a on a.asset_id = l.asset_id
  join lateral public.get_asset_use_schedule_conflicts(
    l.asset_id,
    l.planned_start_at,
    l.planned_end_at,
    l.use_request_line_id
  ) c on true
  where l.use_request_id = p_use_request_id
  order by c.request_code, c.line_seq;
$$;

create or replace function public.act_on_asset_use_approval_step(
  p_use_request_id uuid,
  p_action text,
  p_note text default null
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
  set status = v_to_status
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

grant execute on function public.get_asset_use_request_schedule_conflicts(uuid) to authenticated;
grant execute on function public.act_on_asset_use_approval_step(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
