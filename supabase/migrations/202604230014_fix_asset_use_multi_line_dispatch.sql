-- Fix multi-line asset use dispatch.
-- After dispatching the first line, the request becomes IN_PROGRESS.
-- Remaining approved lines must still be dispatchable.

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
begin
  select * into v_line
  from public.asset_use_request_lines
  where use_request_line_id = p_use_request_line_id
  for update;

  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;
  if not public.current_user_can_operate_asset(v_line.asset_id) then
    raise exception 'Asset is outside your assigned management scope';
  end if;

  select * into v_asset
  from public.assets
  where asset_id = v_line.asset_id
  for update;

  select * into v_request
  from public.asset_use_requests
  where use_request_id = v_line.use_request_id
  for update;

  if v_request.status not in ('APPROVED_WAITING_DISPATCH', 'IN_PROGRESS')
     or v_line.status <> 'APPROVED_WAITING_DISPATCH' then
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

  update public.asset_use_request_lines
  set actual_start_at = coalesce(actual_start_at, now()),
      status = 'IN_USE',
      notes = coalesce(p_notes, notes)
  where use_request_line_id = p_use_request_line_id;

  update public.assets
  set current_status = 'IN_USE'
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
  values (v_line.asset_id, p_use_request_line_id, 'CHECK_OUT', 'YARD', 'YARD', 'SITE', v_request.usage_location, auth.uid(), p_notes);

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'DISPATCH', auth.uid(), v_line.status::text, 'IN_USE', p_notes);

  return p_use_request_line_id;
end;
$$;

grant execute on function public.dispatch_asset_use_line(uuid, text) to authenticated;

notify pgrst, 'reload schema';
