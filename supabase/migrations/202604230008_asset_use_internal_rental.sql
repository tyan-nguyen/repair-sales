-- Asset Use / Internal Rental Workflow.
-- Scope guard: no sales, serial lifecycle, transfer, external notifications, or full accounting settlement.
-- Usage/rental charge is separate from repair cost_requests.

alter type public.asset_status add value if not exists 'IN_USE';
alter type public.asset_status add value if not exists 'IN_USE_WITH_FAULT';
alter type public.asset_status add value if not exists 'STANDBY_ON_SITE';
alter type public.asset_status add value if not exists 'STOPPED_DOWN';

do $$
begin
  if not exists (select 1 from pg_type where typname = 'asset_use_request_status') then
    create type public.asset_use_request_status as enum (
      'DRAFT',
      'WAITING_ASSET_ACCOUNTING_APPROVAL',
      'WAITING_ACCOUNTING_APPROVAL',
      'APPROVED_WAITING_DISPATCH',
      'IN_PROGRESS',
      'COMPLETED',
      'RETURNED',
      'REJECTED',
      'CANCELLED'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'asset_use_line_status') then
    create type public.asset_use_line_status as enum (
      'DRAFT',
      'WAITING_ASSET_ACCOUNTING_APPROVAL',
      'WAITING_ACCOUNTING_APPROVAL',
      'APPROVED_WAITING_DISPATCH',
      'IN_USE',
      'STANDBY_ON_SITE',
      'STOPPED_DOWN',
      'UNDER_REPAIR',
      'RETURNED_TO_YARD',
      'COMPLETED',
      'CANCELLED'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'asset_use_approval_step_status') then
    create type public.asset_use_approval_step_status as enum (
      'PENDING',
      'CURRENT',
      'APPROVED',
      'RETURNED',
      'REJECTED'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'asset_charge_basis') then
    create type public.asset_charge_basis as enum ('HOUR', 'DAY', 'SHIFT', 'TRIP', 'MONTH', 'FLAT');
  end if;

  if not exists (select 1 from pg_type where typname = 'asset_return_mode') then
    create type public.asset_return_mode as enum ('RETURN_TO_YARD', 'HOLD_ON_SITE', 'HANDOVER_TO_NEXT_JOB', 'SEND_TO_REPAIR');
  end if;

  if not exists (select 1 from pg_type where typname = 'asset_movement_type') then
    create type public.asset_movement_type as enum (
      'CHECK_OUT',
      'CHECK_IN',
      'MOVE_TO_SITE_HOLD',
      'HANDOVER_NEXT_JOB',
      'SEND_TO_REPAIR',
      'RETURN_TO_YARD'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'asset_location_type') then
    create type public.asset_location_type as enum ('YARD', 'SITE', 'PROJECT', 'REPAIR', 'OTHER');
  end if;

  if not exists (select 1 from pg_type where typname = 'asset_usage_fault_mode') then
    create type public.asset_usage_fault_mode as enum ('RUNNING_WITH_FAULT', 'STOPPED_DOWN');
  end if;
end
$$;

insert into public.roles (role_code, role_name, description, is_active)
values
  ('ASSET_ACCOUNTANT', 'Ke toan tai san', 'Duyet lich va tinh phi su dung tai san.', true),
  ('ACCOUNTING', 'Ke toan', 'Duyet chi phi thue/su dung noi bo.', true),
  ('PRODUCTION_MANAGER', 'Quan ly san xuat', 'Dieu dong va xuat tai san di su dung.', true)
on conflict (role_code) do update
set role_name = excluded.role_name,
    description = excluded.description,
    is_active = true,
    updated_at = now();

create table if not exists public.asset_management_assignments (
  assignment_id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(asset_id) on delete cascade,
  managing_department_id uuid not null references public.departments(department_id) on delete restrict,
  effective_from date not null default current_date,
  effective_to date,
  is_current boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_management_assignments_effective_range check (effective_to is null or effective_to >= effective_from)
);

create unique index if not exists asset_management_assignments_one_current_idx
  on public.asset_management_assignments(asset_id)
  where is_current = true;

insert into public.asset_management_assignments (asset_id, managing_department_id, effective_from, is_current, notes)
select asset_id, department_id, current_date, true, 'Initial assignment from asset.department_id'
from public.assets
where department_id is not null
on conflict do nothing;

create table if not exists public.asset_use_requests (
  use_request_id uuid primary key default gen_random_uuid(),
  request_code text not null unique,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  requesting_department_id uuid not null references public.departments(department_id) on delete restrict,
  project_ref text,
  purpose text not null,
  requested_by uuid references auth.users(id) on delete set null,
  requested_at timestamptz not null default now(),
  planned_start_at timestamptz not null,
  planned_end_at timestamptz not null,
  usage_location text,
  status public.asset_use_request_status not null default 'DRAFT',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_use_requests_plan_range check (planned_end_at > planned_start_at)
);

create table if not exists public.asset_use_request_lines (
  use_request_line_id uuid primary key default gen_random_uuid(),
  use_request_id uuid not null references public.asset_use_requests(use_request_id) on delete cascade,
  asset_id uuid not null references public.assets(asset_id) on delete restrict,
  asset_management_assignment_id uuid references public.asset_management_assignments(assignment_id) on delete set null,
  line_seq integer not null,
  planned_start_at timestamptz not null,
  planned_end_at timestamptz not null,
  actual_start_at timestamptz,
  actual_end_at timestamptz,
  return_mode public.asset_return_mode,
  return_location_type public.asset_location_type,
  return_location_text text,
  hold_until timestamptz,
  next_handover_line_id uuid,
  charge_basis public.asset_charge_basis not null default 'DAY',
  base_rate numeric(18,2) not null default 0,
  standby_rate numeric(18,2) not null default 0,
  overtime_rate numeric(18,2) not null default 0,
  estimated_charge numeric(18,2) not null default 0,
  approved_charge numeric(18,2) not null default 0,
  status public.asset_use_line_status not null default 'DRAFT',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_use_lines_seq_positive check (line_seq > 0),
  constraint asset_use_lines_plan_range check (planned_end_at > planned_start_at),
  constraint asset_use_lines_rates_non_negative check (base_rate >= 0 and standby_rate >= 0 and overtime_rate >= 0 and estimated_charge >= 0 and approved_charge >= 0),
  constraint asset_use_lines_request_seq_unique unique (use_request_id, line_seq)
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'asset_use_lines_next_handover_fk'
  ) then
    alter table public.asset_use_request_lines
      add constraint asset_use_lines_next_handover_fk
      foreign key (next_handover_line_id) references public.asset_use_request_lines(use_request_line_id) on delete set null;
  end if;
end
$$;

create table if not exists public.asset_use_approval_steps (
  step_id uuid primary key default gen_random_uuid(),
  use_request_id uuid not null references public.asset_use_requests(use_request_id) on delete cascade,
  approval_level integer not null,
  approver_role_code text not null references public.roles(role_code) on delete restrict,
  assigned_user_id uuid references auth.users(id) on delete set null,
  status public.asset_use_approval_step_status not null default 'PENDING',
  acted_at timestamptz,
  acted_by uuid references auth.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_use_approval_steps_level_check check (approval_level in (1, 2)),
  constraint asset_use_approval_steps_request_level_unique unique (use_request_id, approval_level)
);

create table if not exists public.asset_use_approval_logs (
  log_id uuid primary key default gen_random_uuid(),
  use_request_id uuid not null references public.asset_use_requests(use_request_id) on delete cascade,
  step_id uuid references public.asset_use_approval_steps(step_id) on delete set null,
  action text not null,
  action_by uuid references auth.users(id) on delete set null,
  action_at timestamptz not null default now(),
  from_status text,
  to_status text,
  note text,
  created_at timestamptz not null default now(),
  constraint asset_use_approval_logs_action_check check (action in ('SUBMIT', 'APPROVE', 'RETURN', 'REJECT', 'DISPATCH', 'RETURN_ASSET', 'INCIDENT'))
);

create table if not exists public.asset_movements (
  movement_id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(asset_id) on delete restrict,
  use_request_line_id uuid references public.asset_use_request_lines(use_request_line_id) on delete set null,
  movement_type public.asset_movement_type not null,
  from_location_type public.asset_location_type,
  from_location_ref text,
  to_location_type public.asset_location_type,
  to_location_ref text,
  moved_at timestamptz not null default now(),
  moved_by uuid references auth.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.asset_rate_cards (
  rate_card_id uuid primary key default gen_random_uuid(),
  asset_id uuid references public.assets(asset_id) on delete cascade,
  asset_type public.asset_type,
  charge_basis public.asset_charge_basis not null default 'DAY',
  base_rate numeric(18,2) not null default 0,
  standby_rate numeric(18,2) not null default 0,
  overtime_rate numeric(18,2) not null default 0,
  effective_from date not null default current_date,
  effective_to date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_rate_cards_scope_check check (asset_id is not null or asset_type is not null),
  constraint asset_rate_cards_effective_range check (effective_to is null or effective_to >= effective_from),
  constraint asset_rate_cards_rates_non_negative check (base_rate >= 0 and standby_rate >= 0 and overtime_rate >= 0)
);

create table if not exists public.asset_usage_downtime_logs (
  downtime_id uuid primary key default gen_random_uuid(),
  use_request_line_id uuid not null references public.asset_use_request_lines(use_request_line_id) on delete cascade,
  asset_id uuid not null references public.assets(asset_id) on delete restrict,
  fault_mode public.asset_usage_fault_mode not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  is_billable_pause boolean not null default false,
  repair_request_id uuid references public.repair_requests(repair_id) on delete set null,
  repair_issue_id uuid references public.repair_issues(repair_issue_id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_usage_downtime_logs_range check (ended_at is null or ended_at >= started_at)
);

alter table public.repair_requests
  add column if not exists asset_use_request_line_id uuid references public.asset_use_request_lines(use_request_line_id) on delete set null,
  add column if not exists repair_origin text not null default 'NORMAL';

create index if not exists asset_management_assignments_asset_idx on public.asset_management_assignments(asset_id, is_current);
create index if not exists asset_use_requests_company_status_idx on public.asset_use_requests(company_id, status);
create index if not exists asset_use_requests_requesting_department_idx on public.asset_use_requests(requesting_department_id);
create index if not exists asset_use_lines_request_idx on public.asset_use_request_lines(use_request_id, line_seq);
create index if not exists asset_use_lines_asset_status_idx on public.asset_use_request_lines(asset_id, status);
create index if not exists asset_use_lines_planned_end_idx on public.asset_use_request_lines(planned_end_at, status);
create index if not exists asset_use_approval_steps_request_status_idx on public.asset_use_approval_steps(use_request_id, status, approval_level);
create index if not exists asset_movements_asset_moved_at_idx on public.asset_movements(asset_id, moved_at desc);
create index if not exists asset_movements_line_idx on public.asset_movements(use_request_line_id);
create index if not exists asset_usage_downtime_line_idx on public.asset_usage_downtime_logs(use_request_line_id, started_at desc);
create index if not exists repair_requests_asset_use_line_idx on public.repair_requests(asset_use_request_line_id);

drop trigger if exists asset_management_assignments_set_updated_at on public.asset_management_assignments;
drop trigger if exists asset_use_requests_set_updated_at on public.asset_use_requests;
drop trigger if exists asset_use_request_lines_set_updated_at on public.asset_use_request_lines;
drop trigger if exists asset_use_approval_steps_set_updated_at on public.asset_use_approval_steps;
drop trigger if exists asset_rate_cards_set_updated_at on public.asset_rate_cards;
drop trigger if exists asset_usage_downtime_logs_set_updated_at on public.asset_usage_downtime_logs;
create trigger asset_management_assignments_set_updated_at before update on public.asset_management_assignments for each row execute function public.set_updated_at();
create trigger asset_use_requests_set_updated_at before update on public.asset_use_requests for each row execute function public.set_updated_at();
create trigger asset_use_request_lines_set_updated_at before update on public.asset_use_request_lines for each row execute function public.set_updated_at();
create trigger asset_use_approval_steps_set_updated_at before update on public.asset_use_approval_steps for each row execute function public.set_updated_at();
create trigger asset_rate_cards_set_updated_at before update on public.asset_rate_cards for each row execute function public.set_updated_at();
create trigger asset_usage_downtime_logs_set_updated_at before update on public.asset_usage_downtime_logs for each row execute function public.set_updated_at();

create or replace function public.asset_use_duration_hours(p_start timestamptz, p_end timestamptz)
returns numeric
language sql
immutable
as $$
  select greatest(extract(epoch from (p_end - p_start)) / 3600, 0)::numeric;
$$;

create or replace function public.calculate_asset_line_estimated_charge(
  p_charge_basis public.asset_charge_basis,
  p_base_rate numeric,
  p_planned_start_at timestamptz,
  p_planned_end_at timestamptz
)
returns numeric
language plpgsql
immutable
as $$
declare
  v_hours numeric := public.asset_use_duration_hours(p_planned_start_at, p_planned_end_at);
begin
  return case p_charge_basis
    when 'HOUR' then v_hours * p_base_rate
    when 'DAY' then ceil(v_hours / 24) * p_base_rate
    when 'SHIFT' then ceil(v_hours / 8) * p_base_rate
    when 'MONTH' then ceil(v_hours / (24 * 30)) * p_base_rate
    else p_base_rate
  end;
end;
$$;

create or replace function public.create_asset_use_request(
  p_company_id uuid,
  p_requesting_department_id uuid,
  p_project_ref text,
  p_purpose text,
  p_planned_start_at timestamptz,
  p_planned_end_at timestamptz,
  p_usage_location text default null,
  p_notes text default null
)
returns uuid
language plpgsql
as $$
declare
  v_id uuid;
begin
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
    public.next_document_code(p_company_id, 'DT'),
    p_company_id,
    p_requesting_department_id,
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
  v_next public.asset_use_approval_steps%rowtype;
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
    v_step.assigned_user_id = auth.uid()
    or public.current_user_has_role(v_step.approver_role_code)
  ) then
    raise exception 'You do not have the required role for this asset use approval step';
  end if;

  if v_action = 'APPROVE' then
    update public.asset_use_approval_steps
    set status = 'APPROVED',
        acted_at = now(),
        acted_by = auth.uid(),
        note = p_note
    where step_id = v_step.step_id;

    select * into v_next
    from public.asset_use_approval_steps
    where use_request_id = p_use_request_id
      and status = 'PENDING'
    order by approval_level
    limit 1
    for update;

    if v_next.step_id is null then
      v_to_status := 'APPROVED_WAITING_DISPATCH';
    else
      update public.asset_use_approval_steps set status = 'CURRENT' where step_id = v_next.step_id;
      v_to_status := 'WAITING_ACCOUNTING_APPROVAL';
    end if;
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
    when v_to_status = 'WAITING_ACCOUNTING_APPROVAL' then 'WAITING_ACCOUNTING_APPROVAL'::public.asset_use_line_status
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

create or replace function public.dispatch_asset_use_line(p_use_request_line_id uuid, p_notes text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line public.asset_use_request_lines%rowtype;
  v_request public.asset_use_requests%rowtype;
begin
  if not (public.current_user_has_role('PRODUCTION_MANAGER') or public.current_user_has_role('ADMIN')) then
    raise exception 'PRODUCTION_MANAGER role is required to dispatch asset';
  end if;

  select * into v_line from public.asset_use_request_lines where use_request_line_id = p_use_request_line_id for update;
  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;
  select * into v_request from public.asset_use_requests where use_request_id = v_line.use_request_id for update;

  if v_request.status <> 'APPROVED_WAITING_DISPATCH' or v_line.status <> 'APPROVED_WAITING_DISPATCH' then
    raise exception 'Asset use line must be approved before dispatch';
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
  v_downtime_id uuid;
begin
  select * into v_line from public.asset_use_request_lines where use_request_line_id = p_use_request_line_id for update;
  if v_line.use_request_line_id is null then
    raise exception 'Asset use line not found';
  end if;
  if v_line.status not in ('IN_USE', 'STANDBY_ON_SITE', 'STOPPED_DOWN') then
    raise exception 'Incident can only be created for active usage lines';
  end if;
  select * into v_request from public.asset_use_requests where use_request_id = v_line.use_request_id;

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
  )
  returning downtime_id into v_downtime_id;

  update public.asset_use_request_lines
  set status = case when p_fault_mode = 'STOPPED_DOWN' then 'STOPPED_DOWN' else 'IN_USE' end
  where use_request_line_id = p_use_request_line_id;

  update public.assets
  set current_status = case when p_fault_mode = 'STOPPED_DOWN' then 'STOPPED_DOWN'::public.asset_status else 'IN_USE_WITH_FAULT'::public.asset_status end
  where asset_id = v_line.asset_id;

  insert into public.asset_movements (asset_id, use_request_line_id, movement_type, from_location_type, to_location_type, moved_by, notes)
  values (v_line.asset_id, p_use_request_line_id, 'SEND_TO_REPAIR', 'SITE', 'REPAIR', auth.uid(), p_notes);

  insert into public.asset_use_approval_logs (use_request_id, action, action_by, from_status, to_status, note)
  values (v_line.use_request_id, 'INCIDENT', auth.uid(), v_line.status::text, p_fault_mode::text, p_notes);

  return v_repair_id;
end;
$$;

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
  p_attachment_note text default null
)
returns uuid
language plpgsql
as $$
declare
  v_repair_id uuid;
  v_managing_department_id uuid;
begin
  select managing_department_id
  into v_managing_department_id
  from public.asset_management_assignments
  where asset_id = p_asset_id
    and is_current = true
  limit 1;

  if v_managing_department_id is not null and v_managing_department_id <> p_department_id then
    raise exception 'Only the current managing department can create a normal repair request for this asset';
  end if;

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
    status,
    repair_origin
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
    'NEW',
    'NORMAL'
  )
  returning repair_id into v_repair_id;

  return v_repair_id;
end;
$$;

grant select, insert, update on table public.asset_management_assignments to authenticated;
grant select, insert, update on table public.asset_use_requests to authenticated;
grant select, insert, update on table public.asset_use_request_lines to authenticated;
grant select, insert, update on table public.asset_use_approval_steps to authenticated;
grant select, insert on table public.asset_use_approval_logs to authenticated;
grant select, insert on table public.asset_movements to authenticated;
grant select, insert, update on table public.asset_rate_cards to authenticated;
grant select, insert, update on table public.asset_usage_downtime_logs to authenticated;

grant execute on function public.create_asset_use_request(uuid, uuid, text, text, timestamptz, timestamptz, text, text) to authenticated;
grant execute on function public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text) to authenticated;
grant execute on function public.submit_asset_use_request(uuid, text) to authenticated;
grant execute on function public.act_on_asset_use_approval_step(uuid, text, text) to authenticated;
grant execute on function public.dispatch_asset_use_line(uuid, text) to authenticated;
grant execute on function public.complete_asset_use_line(uuid, public.asset_return_mode, public.asset_location_type, text, timestamptz, uuid, text) to authenticated;
grant execute on function public.report_asset_usage_incident(uuid, public.asset_usage_fault_mode, text, text) to authenticated;
grant execute on function public.create_repair_request(uuid, uuid, uuid, text, text, numeric, text, text, boolean, text) to authenticated;

alter table public.asset_management_assignments enable row level security;
alter table public.asset_use_requests enable row level security;
alter table public.asset_use_request_lines enable row level security;
alter table public.asset_use_approval_steps enable row level security;
alter table public.asset_use_approval_logs enable row level security;
alter table public.asset_movements enable row level security;
alter table public.asset_rate_cards enable row level security;
alter table public.asset_usage_downtime_logs enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_management_assignments' and policyname = 'dev authenticated all asset_management_assignments') then
    create policy "dev authenticated all asset_management_assignments" on public.asset_management_assignments for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_use_requests' and policyname = 'dev authenticated all asset_use_requests') then
    create policy "dev authenticated all asset_use_requests" on public.asset_use_requests for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_use_request_lines' and policyname = 'dev authenticated all asset_use_request_lines') then
    create policy "dev authenticated all asset_use_request_lines" on public.asset_use_request_lines for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_use_approval_steps' and policyname = 'dev authenticated all asset_use_approval_steps') then
    create policy "dev authenticated all asset_use_approval_steps" on public.asset_use_approval_steps for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_use_approval_logs' and policyname = 'dev authenticated all asset_use_approval_logs') then
    create policy "dev authenticated all asset_use_approval_logs" on public.asset_use_approval_logs for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_movements' and policyname = 'dev authenticated all asset_movements') then
    create policy "dev authenticated all asset_movements" on public.asset_movements for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_rate_cards' and policyname = 'dev authenticated all asset_rate_cards') then
    create policy "dev authenticated all asset_rate_cards" on public.asset_rate_cards for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_usage_downtime_logs' and policyname = 'dev authenticated all asset_usage_downtime_logs') then
    create policy "dev authenticated all asset_usage_downtime_logs" on public.asset_usage_downtime_logs for all to authenticated using (true) with check (true);
  end if;
end
$$;

comment on table public.asset_use_requests is 'Internal asset use/rental request header. This is separate from repair cost_requests.';
comment on table public.asset_use_request_lines is 'One asset use request may contain many asset lines. Dispatch and return happen at line level.';
comment on table public.asset_usage_downtime_logs is 'Downtime/incident during asset use. STOPPED_DOWN pauses billable duration in the basic calculation.';
