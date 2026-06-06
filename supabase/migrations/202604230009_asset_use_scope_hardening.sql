-- Asset use scope and hardening patch.
-- Adds asset groups, manager scopes, overlap checks, dispatch guards, and downtime closing.

create table if not exists public.asset_groups (
  asset_group_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  group_code text not null,
  group_name text not null,
  asset_type public.asset_type,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_groups_code_format check (group_code = upper(group_code) and group_code ~ '^[A-Z0-9_]{2,50}$'),
  constraint asset_groups_company_code_unique unique (company_id, group_code)
);

create table if not exists public.asset_group_members (
  asset_group_id uuid not null references public.asset_groups(asset_group_id) on delete cascade,
  asset_id uuid not null references public.assets(asset_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (asset_group_id, asset_id),
  constraint asset_group_members_asset_unique unique (asset_id)
);

create table if not exists public.asset_manager_scopes (
  scope_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(user_id) on delete cascade,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  scope_type text not null,
  asset_group_id uuid references public.asset_groups(asset_group_id) on delete cascade,
  asset_id uuid references public.assets(asset_id) on delete cascade,
  include_mode boolean not null default true,
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_manager_scopes_scope_type_check check (scope_type in ('GROUP', 'ASSET')),
  constraint asset_manager_scopes_scope_target_check check (
    (scope_type = 'GROUP' and asset_group_id is not null and asset_id is null)
    or (scope_type = 'ASSET' and asset_id is not null and asset_group_id is null)
  )
);

create unique index if not exists asset_manager_scopes_unique_idx
  on public.asset_manager_scopes(user_id, scope_type, coalesce(asset_group_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(asset_id, '00000000-0000-0000-0000-000000000000'::uuid));

create index if not exists asset_group_members_asset_idx on public.asset_group_members(asset_id);
create index if not exists asset_manager_scopes_user_idx on public.asset_manager_scopes(user_id, is_active);
create index if not exists asset_manager_scopes_group_idx on public.asset_manager_scopes(asset_group_id, is_active);
create index if not exists asset_manager_scopes_asset_idx on public.asset_manager_scopes(asset_id, is_active);

drop trigger if exists asset_groups_set_updated_at on public.asset_groups;
drop trigger if exists asset_manager_scopes_set_updated_at on public.asset_manager_scopes;
create trigger asset_groups_set_updated_at before update on public.asset_groups for each row execute function public.set_updated_at();
create trigger asset_manager_scopes_set_updated_at before update on public.asset_manager_scopes for each row execute function public.set_updated_at();

-- Backfill one default group per company + asset type, then place each asset into its type group.
insert into public.asset_groups (company_id, group_code, group_name, asset_type)
select distinct
  company_id,
  'AUTO_' || asset_type::text,
  'Nhóm ' || asset_type::text,
  asset_type
from public.assets
on conflict (company_id, group_code) do nothing;

insert into public.asset_group_members (asset_group_id, asset_id)
select g.asset_group_id, a.asset_id
from public.assets a
join public.asset_groups g
  on g.company_id = a.company_id
 and g.asset_type = a.asset_type
where not exists (
  select 1 from public.asset_group_members existing where existing.asset_id = a.asset_id
)
on conflict do nothing;

create or replace function public.current_user_profile()
returns table (
  user_id uuid,
  email_login text,
  full_name text,
  primary_company_id uuid,
  department_id uuid
)
language sql
stable
security definer
set search_path = public
as $$
  select up.user_id, up.email_login, up.full_name, up.primary_company_id, up.department_id
  from public.user_profiles up
  where up.user_id = auth.uid()
    and up.is_active = true;
$$;

create or replace function public.current_user_can_access_asset(p_asset_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.current_user_has_role('ADMIN')
    or (
      exists (
        select 1
        from public.asset_manager_scopes s
        where s.user_id = auth.uid()
          and s.is_active = true
          and s.include_mode = true
          and (
            (s.scope_type = 'ASSET' and s.asset_id = p_asset_id)
            or (
              s.scope_type = 'GROUP'
              and exists (
                select 1
                from public.asset_group_members gm
                where gm.asset_group_id = s.asset_group_id
                  and gm.asset_id = p_asset_id
              )
            )
          )
      )
      and not exists (
        select 1
        from public.asset_manager_scopes s
        where s.user_id = auth.uid()
          and s.is_active = true
          and s.include_mode = false
          and (
            (s.scope_type = 'ASSET' and s.asset_id = p_asset_id)
            or (
              s.scope_type = 'GROUP'
              and exists (
                select 1
                from public.asset_group_members gm
                where gm.asset_group_id = s.asset_group_id
                  and gm.asset_id = p_asset_id
              )
            )
          )
      )
    );
$$;

create or replace function public.get_current_user_asset_scope()
returns table (
  asset_id uuid,
  asset_code text,
  asset_name text,
  plate_no text,
  asset_type public.asset_type,
  current_status public.asset_status,
  asset_group_id uuid,
  group_code text,
  group_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.asset_id,
    a.asset_code,
    a.asset_name,
    a.plate_no,
    a.asset_type,
    a.current_status,
    g.asset_group_id,
    g.group_code,
    g.group_name
  from public.assets a
  left join public.asset_group_members gm on gm.asset_id = a.asset_id
  left join public.asset_groups g on g.asset_group_id = gm.asset_group_id
  where a.is_active = true
    and public.current_user_can_access_asset(a.asset_id)
  order by a.asset_code;
$$;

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
    from public.asset_use_request_lines l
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
  );
$$;

create or replace function public.create_asset_use_request_for_current_user(
  p_project_ref text,
  p_purpose text,
  p_planned_start_at timestamptz,
  p_planned_end_at timestamptz,
  p_usage_location text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile record;
  v_id uuid;
begin
  select * into v_profile from public.current_user_profile() limit 1;
  if v_profile.user_id is null then
    raise exception 'Active user profile is required';
  end if;
  if v_profile.primary_company_id is null then
    raise exception 'User profile primary_company_id is required';
  end if;
  if v_profile.department_id is null then
    raise exception 'User profile department_id is required';
  end if;
  if p_planned_end_at <= p_planned_start_at then
    raise exception 'Planned end must be after planned start';
  end if;

  insert into public.asset_use_requests (
    request_code,
    company_id,
    requesting_department_id,
    project_ref,
    purpose,
    requested_by,
    planned_start_at,
    planned_end_at,
    usage_location,
    notes
  )
  values (
    public.next_document_code(v_profile.primary_company_id, 'DT'),
    v_profile.primary_company_id,
    v_profile.department_id,
    p_project_ref,
    p_purpose,
    auth.uid(),
    p_planned_start_at,
    p_planned_end_at,
    p_usage_location,
    p_notes
  )
  returning use_request_id into v_id;

  return v_id;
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
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.asset_use_requests%rowtype;
  v_assignment public.asset_management_assignments%rowtype;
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
  values
    (p_use_request_id, 1, 'ASSET_ACCOUNTANT', 'CURRENT'),
    (p_use_request_id, 2, 'ACCOUNTING', 'PENDING');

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
  if not (public.current_user_has_role('PRODUCTION_MANAGER') or public.current_user_has_role('ADMIN')) then
    raise exception 'PRODUCTION_MANAGER role is required to dispatch asset';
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
  v_new_line_status public.asset_use_line_status;
  v_asset_status public.asset_status;
  v_movement public.asset_movement_type;
begin
  select * into v_line from public.asset_use_request_lines where use_request_line_id = p_use_request_line_id for update;
  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;

  if v_line.status not in ('IN_USE', 'STANDBY_ON_SITE', 'STOPPED_DOWN', 'UNDER_REPAIR') then
    raise exception 'Only active asset use lines can be completed/returned';
  end if;
  if p_return_mode = 'HOLD_ON_SITE' and p_hold_until is null then
    raise exception 'Hold until is required for HOLD_ON_SITE';
  end if;

  if p_return_mode = 'HOLD_ON_SITE' then
    v_new_line_status := 'STANDBY_ON_SITE';
    v_asset_status := 'STANDBY_ON_SITE';
    v_movement := 'MOVE_TO_SITE_HOLD';
  elsif p_return_mode = 'HANDOVER_TO_NEXT_JOB' then
    v_new_line_status := 'COMPLETED';
    v_asset_status := 'IN_USE';
    v_movement := 'HANDOVER_NEXT_JOB';
  elsif p_return_mode = 'SEND_TO_REPAIR' then
    v_new_line_status := 'UNDER_REPAIR';
    v_asset_status := 'UNDER_REPAIR';
    v_movement := 'SEND_TO_REPAIR';
  else
    v_new_line_status := 'RETURNED_TO_YARD';
    v_asset_status := 'NORMAL';
    v_movement := 'RETURN_TO_YARD';
  end if;

  update public.asset_usage_downtime_logs
  set ended_at = now()
  where use_request_line_id = p_use_request_line_id
    and ended_at is null;

  update public.asset_use_request_lines
  set actual_end_at = case when p_return_mode in ('RETURN_TO_YARD', 'HANDOVER_TO_NEXT_JOB') then coalesce(actual_end_at, now()) else actual_end_at end,
      return_mode = p_return_mode,
      return_location_type = p_return_location_type,
      return_location_text = p_return_location_text,
      hold_until = p_hold_until,
      next_handover_line_id = p_next_handover_line_id,
      status = v_new_line_status,
      notes = coalesce(p_notes, notes)
  where use_request_line_id = p_use_request_line_id;

  update public.assets set current_status = v_asset_status where asset_id = v_line.asset_id;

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
    null,
    coalesce(p_return_location_type, 'YARD'),
    p_return_location_text,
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
begin
  select * into v_line from public.asset_use_request_lines where use_request_line_id = p_use_request_line_id for update;
  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;
  if v_line.status <> 'STOPPED_DOWN' then
    raise exception 'Only STOPPED_DOWN usage lines can be resumed';
  end if;

  update public.asset_usage_downtime_logs
  set ended_at = now()
  where use_request_line_id = p_use_request_line_id
    and ended_at is null;

  update public.asset_use_request_lines
  set status = 'IN_USE',
      notes = coalesce(p_notes, notes)
  where use_request_line_id = p_use_request_line_id;

  update public.assets
  set current_status = 'IN_USE'
  where asset_id = v_line.asset_id;

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'RETURN_ASSET', auth.uid(), 'STOPPED_DOWN', 'IN_USE', p_notes);

  return p_use_request_line_id;
end;
$$;

grant select, insert, update on table public.asset_groups to authenticated;
grant select, insert, update, delete on table public.asset_group_members to authenticated;
grant select, insert, update on table public.asset_manager_scopes to authenticated;
grant execute on function public.current_user_profile() to authenticated;
grant execute on function public.current_user_can_access_asset(uuid) to authenticated;
grant execute on function public.get_current_user_asset_scope() to authenticated;
grant execute on function public.asset_use_has_schedule_conflict(uuid, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.create_asset_use_request_for_current_user(text, text, timestamptz, timestamptz, text, text) to authenticated;
grant execute on function public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text) to authenticated;
grant execute on function public.submit_asset_use_request(uuid, text) to authenticated;
grant execute on function public.dispatch_asset_use_line(uuid, text) to authenticated;
grant execute on function public.complete_asset_use_line(uuid, public.asset_return_mode, public.asset_location_type, text, timestamptz, uuid, text) to authenticated;
grant execute on function public.resume_asset_use_line(uuid, text) to authenticated;

alter table public.asset_groups enable row level security;
alter table public.asset_group_members enable row level security;
alter table public.asset_manager_scopes enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_groups' and policyname = 'dev authenticated all asset_groups') then
    create policy "dev authenticated all asset_groups" on public.asset_groups for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_group_members' and policyname = 'dev authenticated all asset_group_members') then
    create policy "dev authenticated all asset_group_members" on public.asset_group_members for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_manager_scopes' and policyname = 'dev authenticated all asset_manager_scopes') then
    create policy "dev authenticated all asset_manager_scopes" on public.asset_manager_scopes for all to authenticated using (true) with check (true);
  end if;
end
$$;

comment on table public.asset_groups is 'Asset grouping for fast manager scope assignment.';
comment on table public.asset_manager_scopes is 'Include/exclude scopes assigning users to asset groups or individual assets.';
