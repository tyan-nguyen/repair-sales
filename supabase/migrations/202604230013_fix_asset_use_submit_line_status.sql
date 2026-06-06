-- Fix submit_asset_use_request comparing asset_use_line_status with RETURNED.
-- RETURNED belongs to asset_use_request_status, not asset_use_line_status.

create or replace function public.submit_asset_use_request(p_use_request_id uuid, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.asset_use_requests%rowtype;
  v_conflict_asset_id uuid;
  v_outside_scope_asset_id uuid;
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

  select l.asset_id into v_outside_scope_asset_id
  from public.asset_use_request_lines l
  where l.use_request_id = p_use_request_id
    and not public.current_user_can_operate_asset(l.asset_id)
  limit 1;
  if v_outside_scope_asset_id is not null then
    raise exception 'One or more assets are outside your assigned management scope';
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

  v_conflict_asset_id := null;

  select l.asset_id into v_conflict_asset_id
  from public.asset_use_request_lines l
  where l.use_request_id = p_use_request_id
    and public.asset_use_has_schedule_conflict(l.asset_id, l.planned_start_at, l.planned_end_at, l.use_request_line_id)
  limit 1;
  if v_conflict_asset_id is not null then
    raise exception 'One or more assets already have active/approved usage lines in the same time range';
  end if;

  delete from public.asset_use_approval_steps where use_request_id = p_use_request_id;

  insert into public.asset_use_approval_steps (use_request_id, approval_level, approver_role_code, status)
  values (p_use_request_id, 1, 'ASSET_ACCOUNTANT', 'CURRENT');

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

grant execute on function public.submit_asset_use_request(uuid, text) to authenticated;

notify pgrst, 'reload schema';
