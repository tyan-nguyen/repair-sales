-- Approval runtime for repair cost requests only.
-- Scope guard: no sales approval, purchase approval, serial, transfer, or outside repair runtime.

alter type public.cost_request_status add value if not exists 'WAITING_APPROVAL_L1';
alter type public.cost_request_status add value if not exists 'WAITING_APPROVAL_L2';
alter type public.cost_request_status add value if not exists 'WAITING_APPROVAL_L3';
alter type public.cost_request_status add value if not exists 'APPROVED';
alter type public.cost_request_status add value if not exists 'RETURNED';
alter type public.cost_request_status add value if not exists 'REJECTED';

do $$
begin
  if not exists (select 1 from pg_type where typname = 'cost_approval_step_status') then
    create type public.cost_approval_step_status as enum (
      'PENDING',
      'CURRENT',
      'APPROVED',
      'RETURNED',
      'REJECTED',
      'SKIPPED'
    );
  end if;
end
$$;

-- Normalize existing issue history before adding partial unique indexes.
with ranked as (
  select
    diagnosis_id,
    row_number() over (
      partition by repair_issue_id
      order by is_current desc, diagnosis_seq desc, created_at desc
    ) as rn
  from public.repair_issue_diagnoses
  where is_current = true
)
update public.repair_issue_diagnoses d
set is_current = false
from ranked r
where d.diagnosis_id = r.diagnosis_id
  and r.rn > 1;

with ranked as (
  select
    plan_id,
    row_number() over (
      partition by repair_issue_id
      order by is_selected desc, plan_seq desc, created_at desc
    ) as rn
  from public.repair_issue_plans
  where is_selected = true
)
update public.repair_issue_plans p
set is_selected = false
from ranked r
where p.plan_id = r.plan_id
  and r.rn > 1;

create unique index if not exists repair_issue_diagnoses_one_current_idx
  on public.repair_issue_diagnoses(repair_issue_id)
  where is_current = true;

create unique index if not exists repair_issue_plans_one_selected_idx
  on public.repair_issue_plans(repair_issue_id)
  where is_selected = true;

create unique index if not exists repair_issues_repair_issue_seq_unique_idx
  on public.repair_issues(repair_id, issue_seq);

insert into public.approval_policies (
  approval_policy_id,
  company_id,
  source_module,
  cost_type_code,
  min_amount,
  max_amount,
  approval_level,
  approver_role_code,
  is_active,
  effective_from,
  effective_to
)
values
  ('00000000-0000-0000-0000-000000001205', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OTHER_REPAIR_COST', 0, 5000000, 1, 'COST_APPROVER_L1', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001206', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OTHER_REPAIR_COST', 5000000.01, 20000000, 2, 'COST_APPROVER_L2', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001207', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OTHER_REPAIR_COST', 20000000.01, null, 3, 'COST_APPROVER_L3', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001208', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OUTSIDE_SERVICE', 10000000.01, 30000000, 2, 'COST_APPROVER_L2', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001209', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OUTSIDE_SERVICE', 30000000.01, null, 3, 'COST_APPROVER_L3', true, '2026-01-01', null)
on conflict (approval_policy_id) do nothing;

create table if not exists public.cost_approval_steps (
  step_id uuid primary key default gen_random_uuid(),
  cost_request_id uuid not null references public.cost_requests(cost_request_id) on delete cascade,
  approval_level integer not null,
  approver_role_code text not null references public.roles(role_code) on delete restrict,
  assigned_user_id uuid references auth.users(id) on delete set null,
  status public.cost_approval_step_status not null default 'PENDING',
  acted_at timestamptz,
  acted_by uuid references auth.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cost_approval_steps_level_range check (approval_level between 1 and 3),
  constraint cost_approval_steps_action_consistency check (
    (status in ('PENDING', 'CURRENT') and acted_at is null and acted_by is null)
    or (status in ('APPROVED', 'RETURNED', 'REJECTED', 'SKIPPED') and acted_at is not null and acted_by is not null)
  ),
  constraint cost_approval_steps_request_level_unique unique (cost_request_id, approval_level)
);

create table if not exists public.cost_approval_logs (
  log_id uuid primary key default gen_random_uuid(),
  cost_request_id uuid not null references public.cost_requests(cost_request_id) on delete cascade,
  step_id uuid references public.cost_approval_steps(step_id) on delete set null,
  action text not null,
  action_by uuid references auth.users(id) on delete set null,
  action_at timestamptz not null default now(),
  from_status text,
  to_status text,
  note text,
  created_at timestamptz not null default now(),
  constraint cost_approval_logs_action_check check (action in ('SUBMIT', 'APPROVE', 'RETURN', 'REJECT'))
);

create index if not exists cost_approval_steps_request_status_idx
  on public.cost_approval_steps(cost_request_id, status, approval_level);
create index if not exists cost_approval_steps_role_status_idx
  on public.cost_approval_steps(approver_role_code, status);
create index if not exists cost_approval_steps_assigned_user_idx
  on public.cost_approval_steps(assigned_user_id);
create index if not exists cost_approval_logs_request_idx
  on public.cost_approval_logs(cost_request_id, action_at desc);
create index if not exists cost_requests_issue_status_idx
  on public.cost_requests(repair_issue_id, status);

drop trigger if exists cost_approval_steps_set_updated_at on public.cost_approval_steps;
create trigger cost_approval_steps_set_updated_at
before update on public.cost_approval_steps
for each row execute function public.set_updated_at();

create or replace function public.current_user_has_role(p_role_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_profile_roles upr
    join public.user_profiles up on up.user_id = upr.user_id
    join public.roles r on r.role_code = upr.role_code
    where upr.user_id = auth.uid()
      and upr.role_code = p_role_code
      and up.is_active = true
      and r.is_active = true
  );
$$;

create or replace function public.get_current_user_role_codes()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(upr.role_code order by upr.role_code), '{}'::text[])
  from public.user_profile_roles upr
  join public.user_profiles up on up.user_id = upr.user_id
  join public.roles r on r.role_code = upr.role_code
  where upr.user_id = auth.uid()
    and up.is_active = true
    and r.is_active = true;
$$;

create or replace function public.submit_cost_request(
  p_cost_request_id uuid,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.cost_requests%rowtype;
  v_max_level integer;
  v_first_level integer;
  v_step_count integer := 0;
  v_policy record;
  v_from_status text;
  v_to_status public.cost_request_status;
begin
  select *
  into v_request
  from public.cost_requests
  where cost_request_id = p_cost_request_id
  for update;

  if v_request.cost_request_id is null then
    raise exception 'Cost request not found';
  end if;

  if auth.uid() is null then
    raise exception 'Login is required';
  end if;

  if v_request.status not in ('DRAFT', 'RETURNED') then
    raise exception 'Only DRAFT or RETURNED cost requests can be submitted';
  end if;

  if not (
    v_request.submitted_by = auth.uid()
    or public.current_user_has_role('REPAIR_TECH')
    or public.current_user_has_role('REPAIR_MANAGER')
    or public.current_user_has_role('ADMIN')
  ) then
    raise exception 'You do not have permission to submit this cost request';
  end if;

  select max(ap.approval_level)
  into v_max_level
  from public.approval_policies ap
  where ap.company_id = v_request.company_id
    and ap.source_module = 'REPAIR'
    and ap.cost_type_code = v_request.cost_type_code
    and ap.is_active = true
    and ap.effective_from <= current_date
    and (ap.effective_to is null or ap.effective_to >= current_date)
    and ap.min_amount <= v_request.amount_estimated
    and (ap.max_amount is null or ap.max_amount >= v_request.amount_estimated);

  if v_max_level is null then
    raise exception 'No approval policy found for this company, cost type, and amount';
  end if;

  if v_max_level > 3 then
    raise exception 'Approval level % is not supported in this runtime', v_max_level;
  end if;

  delete from public.cost_approval_steps
  where cost_request_id = v_request.cost_request_id;

  for v_policy in
    select distinct on (ap.approval_level)
      ap.approval_level,
      ap.approver_role_code
    from public.approval_policies ap
    where ap.company_id = v_request.company_id
      and ap.source_module = 'REPAIR'
      and ap.cost_type_code = v_request.cost_type_code
      and ap.is_active = true
      and ap.effective_from <= current_date
      and (ap.effective_to is null or ap.effective_to >= current_date)
      and ap.approval_level <= v_max_level
    order by ap.approval_level, ap.min_amount desc
  loop
    if v_first_level is null then
      v_first_level := v_policy.approval_level;
    end if;

    insert into public.cost_approval_steps (
      cost_request_id,
      approval_level,
      approver_role_code,
      status
    )
    values (
      v_request.cost_request_id,
      v_policy.approval_level,
      v_policy.approver_role_code,
      case when v_policy.approval_level = v_first_level then 'CURRENT'::public.cost_approval_step_status else 'PENDING'::public.cost_approval_step_status end
    );

    v_step_count := v_step_count + 1;
  end loop;

  if v_step_count = 0 or v_first_level is null then
    raise exception 'No approval steps can be generated from policy';
  end if;

  v_from_status := v_request.status::text;
  v_to_status := ('WAITING_APPROVAL_L' || v_first_level)::public.cost_request_status;

  update public.cost_requests
  set status = v_to_status,
      submitted_by = coalesce(submitted_by, auth.uid()),
      submitted_at = now(),
      updated_at = now()
  where cost_request_id = v_request.cost_request_id;

  insert into public.cost_approval_logs (
    cost_request_id,
    action,
    action_by,
    from_status,
    to_status,
    note
  )
  values (
    v_request.cost_request_id,
    'SUBMIT',
    auth.uid(),
    v_from_status,
    v_to_status::text,
    p_note
  );

  return v_request.cost_request_id;
end;
$$;

create or replace function public.act_on_cost_approval_step(
  p_cost_request_id uuid,
  p_action text,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.cost_requests%rowtype;
  v_step public.cost_approval_steps%rowtype;
  v_next_step public.cost_approval_steps%rowtype;
  v_action text := upper(p_action);
  v_from_status text;
  v_to_status public.cost_request_status;
begin
  select *
  into v_request
  from public.cost_requests
  where cost_request_id = p_cost_request_id
  for update;

  if v_request.cost_request_id is null then
    raise exception 'Cost request not found';
  end if;

  if auth.uid() is null then
    raise exception 'Login is required';
  end if;

  if v_action not in ('APPROVE', 'RETURN', 'REJECT') then
    raise exception 'Unsupported approval action: %', p_action;
  end if;

  select *
  into v_step
  from public.cost_approval_steps
  where cost_request_id = v_request.cost_request_id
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
    raise exception 'You do not have the required approver role for this step';
  end if;

  v_from_status := v_request.status::text;

  if v_action = 'APPROVE' then
    update public.cost_approval_steps
    set status = 'APPROVED',
        acted_at = now(),
        acted_by = auth.uid(),
        note = p_note
    where step_id = v_step.step_id;

    select *
    into v_next_step
    from public.cost_approval_steps
    where cost_request_id = v_request.cost_request_id
      and status = 'PENDING'
    order by approval_level
    limit 1
    for update;

    if v_next_step.step_id is null then
      v_to_status := 'APPROVED';
    else
      update public.cost_approval_steps
      set status = 'CURRENT'
      where step_id = v_next_step.step_id;

      v_to_status := ('WAITING_APPROVAL_L' || v_next_step.approval_level)::public.cost_request_status;
    end if;

  elsif v_action = 'RETURN' then
    update public.cost_approval_steps
    set status = 'RETURNED',
        acted_at = now(),
        acted_by = auth.uid(),
        note = p_note
    where step_id = v_step.step_id;

    v_to_status := 'RETURNED';

  else
    update public.cost_approval_steps
    set status = 'REJECTED',
        acted_at = now(),
        acted_by = auth.uid(),
        note = p_note
    where step_id = v_step.step_id;

    v_to_status := 'REJECTED';
  end if;

  update public.cost_requests
  set status = v_to_status,
      updated_at = now()
  where cost_request_id = v_request.cost_request_id;

  insert into public.cost_approval_logs (
    cost_request_id,
    step_id,
    action,
    action_by,
    from_status,
    to_status,
    note
  )
  values (
    v_request.cost_request_id,
    v_step.step_id,
    v_action,
    auth.uid(),
    v_from_status,
    v_to_status::text,
    p_note
  );

  return v_request.cost_request_id;
end;
$$;

grant select, insert, update on table public.cost_approval_steps to authenticated;
grant select, insert on table public.cost_approval_logs to authenticated;
grant execute on function public.current_user_has_role(text) to authenticated;
grant execute on function public.get_current_user_role_codes() to authenticated;
grant execute on function public.submit_cost_request(uuid, text) to authenticated;
grant execute on function public.act_on_cost_approval_step(uuid, text, text) to authenticated;

alter table public.cost_approval_steps enable row level security;
alter table public.cost_approval_logs enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'cost_approval_steps' and policyname = 'dev authenticated read cost_approval_steps') then
    create policy "dev authenticated read cost_approval_steps" on public.cost_approval_steps for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'cost_approval_logs' and policyname = 'dev authenticated read cost_approval_logs') then
    create policy "dev authenticated read cost_approval_logs" on public.cost_approval_logs for select to authenticated using (true);
  end if;
end
$$;

comment on table public.cost_approval_steps is 'Runtime approval steps for repair cost_requests. Current slice supports L1-L3.';
comment on table public.cost_approval_logs is 'Append-only approval action log for repair cost_requests.';
