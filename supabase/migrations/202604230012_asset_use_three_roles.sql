-- Asset use role alignment:
-- ADMIN configures data/permissions.
-- ASSET_MANAGER operates assigned assets and creates/dispatches usage requests.
-- ASSET_ACCOUNTANT approves asset-use proposals.

insert into public.roles (role_code, role_name, description, is_active)
values
  ('ADMIN', 'Quản trị hệ thống', 'Cấu hình danh mục, role và phạm vi tài sản.', true),
  ('ASSET_MANAGER', 'Quản lý tài sản', 'Lập phiếu sử dụng, điều động, thu hồi và báo hư trong phạm vi tài sản được phân bổ.', true),
  ('ASSET_ACCOUNTANT', 'Kế toán tài sản', 'Duyệt đề xuất sử dụng / cho thuê nội bộ tài sản.', true)
on conflict (role_code) do update
set role_name = excluded.role_name,
    description = excluded.description,
    is_active = true;

create or replace function public.current_user_can_operate_asset(p_asset_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.current_user_has_role('ADMIN')
    or (
      public.current_user_has_role('ASSET_MANAGER')
      and public.current_user_can_access_asset(p_asset_id)
    );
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
    and status in ('DRAFT', 'RETURNED');

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (p_use_request_id, 'SUBMIT', auth.uid(), v_request.status::text, 'WAITING_ASSET_ACCOUNTING_APPROVAL', p_note);

  return p_use_request_id;
end;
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

update public.asset_use_approval_steps
set approver_role_code = 'ASSET_ACCOUNTANT'
where approver_role_code = 'ASSET_MANAGER'
  and status in ('PENDING', 'CURRENT');

grant execute on function public.current_user_can_operate_asset(uuid) to authenticated;
grant execute on function public.submit_asset_use_request(uuid, text) to authenticated;
grant execute on function public.act_on_asset_use_approval_step(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
