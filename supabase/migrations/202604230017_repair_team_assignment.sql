-- Repair team assignment foundation.
-- QLTS proposes a repair team. The selected team accepts the repair and assigns technicians per issue.

insert into public.roles (role_code, role_name, description, is_active)
values
  ('REPAIR_COORDINATOR', 'Điều phối sửa chữa', 'Tiếp nhận phiếu sửa của đội, tách lỗi và phân công nhân sự trong đội.', true),
  ('REPAIR_TECH', 'Kỹ thuật sửa chữa', 'Chẩn đoán, lập phương án và xử lý hạng mục lỗi được giao.', true)
on conflict (role_code) do update
set role_name = excluded.role_name,
    description = excluded.description,
    is_active = true;

create table if not exists public.repair_teams (
  repair_team_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  team_code text not null,
  team_name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repair_teams_code_format check (team_code = upper(team_code) and team_code ~ '^[A-Z0-9_]{2,40}$'),
  constraint repair_teams_company_code_unique unique (company_id, team_code)
);

create table if not exists public.repair_team_members (
  repair_team_member_id uuid primary key default gen_random_uuid(),
  repair_team_id uuid not null references public.repair_teams(repair_team_id) on delete cascade,
  user_id uuid not null references public.user_profiles(user_id) on delete cascade,
  member_role text not null,
  specialty text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repair_team_members_role_check check (member_role in ('COORDINATOR', 'TECH')),
  constraint repair_team_members_unique unique (repair_team_id, user_id, member_role)
);

alter table public.repair_requests
  add column if not exists assigned_repair_team_id uuid references public.repair_teams(repair_team_id) on delete set null;

alter table public.repair_issues
  add column if not exists assigned_repair_team_id uuid references public.repair_teams(repair_team_id) on delete set null,
  add column if not exists assigned_technician_id uuid references public.user_profiles(user_id) on delete set null;

create index if not exists repair_teams_company_active_idx on public.repair_teams(company_id, is_active);
create index if not exists repair_team_members_team_role_idx on public.repair_team_members(repair_team_id, member_role, is_active);
create index if not exists repair_team_members_user_idx on public.repair_team_members(user_id, is_active);
create index if not exists repair_requests_assigned_team_idx on public.repair_requests(assigned_repair_team_id, status);
create index if not exists repair_issues_assigned_team_idx on public.repair_issues(assigned_repair_team_id, status);
create index if not exists repair_issues_assigned_technician_idx on public.repair_issues(assigned_technician_id, status);

drop trigger if exists repair_teams_set_updated_at on public.repair_teams;
create trigger repair_teams_set_updated_at before update on public.repair_teams for each row execute function public.set_updated_at();

drop trigger if exists repair_team_members_set_updated_at on public.repair_team_members;
create trigger repair_team_members_set_updated_at before update on public.repair_team_members for each row execute function public.set_updated_at();

insert into public.repair_teams (company_id, team_code, team_name, description, is_active)
values
  ('00000000-0000-0000-0000-000000000001', 'DOI_SUA_XE', 'Đội sửa xe', 'Tiếp nhận và xử lý lỗi xe.', true),
  ('00000000-0000-0000-0000-000000000001', 'DOI_SUA_MAY_MOC', 'Đội sửa máy móc thiết bị', 'Tiếp nhận và xử lý lỗi máy móc, thiết bị.', true)
on conflict (company_id, team_code) do update
set team_name = excluded.team_name,
    description = excluded.description,
    is_active = true;

update public.repair_issues i
set assigned_repair_team_id = r.assigned_repair_team_id
from public.repair_requests r
where i.repair_id = r.repair_id
  and i.assigned_repair_team_id is null
  and r.assigned_repair_team_id is not null;

create or replace function public.create_repair_request(
  p_company_id uuid,
  p_department_id uuid,
  p_asset_id uuid,
  p_symptoms text,
  p_urgency text default 'NORMAL',
  p_current_km numeric default null,
  p_notes text default null,
  p_breakdown_location text default null,
  p_can_still_run boolean default true,
  p_attachment_note text default null,
  p_assigned_repair_team_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_repair_id uuid;
begin
  insert into public.repair_requests (
    repair_code,
    company_id,
    department_id,
    asset_id,
    reported_by,
    symptoms,
    urgency,
    current_km,
    notes,
    breakdown_location,
    can_still_run,
    attachment_note,
    assigned_repair_team_id,
    status
  )
  values (
    public.next_document_code(p_company_id, 'SC'),
    p_company_id,
    p_department_id,
    p_asset_id,
    auth.uid(),
    p_symptoms,
    coalesce(nullif(trim(p_urgency), ''), 'NORMAL'),
    p_current_km,
    p_notes,
    p_breakdown_location,
    coalesce(p_can_still_run, true),
    p_attachment_note,
    p_assigned_repair_team_id,
    'NEW'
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
    'Hạng mục lỗi ban đầu',
    p_symptoms,
    coalesce(nullif(trim(p_urgency), ''), 'NORMAL'),
    'NEW',
    p_assigned_repair_team_id,
    p_notes
  )
  on conflict do nothing;

  return v_repair_id;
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
  end
  where asset_id = v_line.asset_id;

  insert into public.asset_movements (asset_id, use_request_line_id, movement_type, from_location_type, to_location_type, moved_by, notes)
  values (v_line.asset_id, p_use_request_line_id, 'SEND_TO_REPAIR', 'SITE', 'REPAIR', auth.uid(), p_notes);

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'INCIDENT', auth.uid(), v_line.status::text, p_fault_mode::text, p_notes);

  return v_repair_id;
end;
$$;

grant select, insert, update on table public.repair_teams to authenticated;
grant select, insert, update on table public.repair_team_members to authenticated;
grant execute on function public.create_repair_request(uuid, uuid, uuid, text, text, numeric, text, text, boolean, text, uuid) to authenticated;
grant execute on function public.report_asset_usage_incident(uuid, public.asset_usage_fault_mode, text, text, uuid) to authenticated;

alter table public.repair_teams enable row level security;
alter table public.repair_team_members enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'repair_teams' and policyname = 'dev authenticated all repair_teams') then
    create policy "dev authenticated all repair_teams" on public.repair_teams for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'repair_team_members' and policyname = 'dev authenticated all repair_team_members') then
    create policy "dev authenticated all repair_team_members" on public.repair_team_members for all to authenticated using (true) with check (true);
  end if;
end
$$;

notify pgrst, 'reload schema';
