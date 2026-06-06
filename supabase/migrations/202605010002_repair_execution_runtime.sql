-- Repair execution runtime.
-- Scope:
-- 1) work execution log per selected repair plan/work item
-- 2) transport/rescue events per repair plan/work item

do $$
begin
  if not exists (select 1 from pg_type where typname = 'repair_work_event_type') then
    create type public.repair_work_event_type as enum (
      'STARTED',
      'PAUSED',
      'RESUMED',
      'COMPLETED'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'repair_transport_event_type') then
    create type public.repair_transport_event_type as enum (
      'INITIAL_RESCUE',
      'MOVE_INTERNAL',
      'TRANSFER_OUTSIDE',
      'RETURN_FROM_OUTSIDE',
      'OTHER'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'repair_transport_status') then
    create type public.repair_transport_status as enum (
      'PLANNED',
      'IN_PROGRESS',
      'DONE',
      'CANCELLED'
    );
  end if;
end;
$$;

create table if not exists public.repair_plan_work_logs (
  work_log_id uuid primary key default gen_random_uuid(),
  repair_issue_id uuid not null references public.repair_issues(repair_issue_id) on delete cascade,
  plan_id uuid not null references public.repair_issue_plans(plan_id) on delete cascade,
  event_type public.repair_work_event_type not null,
  event_at timestamptz not null default now(),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.repair_plan_transport_events (
  transport_event_id uuid primary key default gen_random_uuid(),
  repair_issue_id uuid not null references public.repair_issues(repair_issue_id) on delete cascade,
  plan_id uuid not null references public.repair_issue_plans(plan_id) on delete cascade,
  event_type public.repair_transport_event_type not null,
  event_at timestamptz not null default now(),
  vendor_id uuid references public.vendors(vendor_id) on delete set null,
  status public.repair_transport_status not null default 'PLANNED',
  amount_estimated numeric(18,2) not null default 0,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repair_plan_transport_events_amount_non_negative check (amount_estimated >= 0)
);

create index if not exists repair_plan_work_logs_plan_idx
  on public.repair_plan_work_logs(plan_id, event_at desc);

create index if not exists repair_plan_transport_events_plan_idx
  on public.repair_plan_transport_events(plan_id, event_at desc);

drop trigger if exists repair_plan_transport_events_set_updated_at on public.repair_plan_transport_events;
create trigger repair_plan_transport_events_set_updated_at
before update on public.repair_plan_transport_events
for each row execute function public.set_updated_at();

grant select, insert, update on
  public.repair_plan_work_logs,
  public.repair_plan_transport_events
to authenticated;

alter table public.repair_plan_work_logs enable row level security;
alter table public.repair_plan_transport_events enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'repair_plan_work_logs'
      and policyname = 'dev authenticated all repair_plan_work_logs'
  ) then
    create policy "dev authenticated all repair_plan_work_logs"
      on public.repair_plan_work_logs
      for all
      to authenticated
      using (true)
      with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'repair_plan_transport_events'
      and policyname = 'dev authenticated all repair_plan_transport_events'
  ) then
    create policy "dev authenticated all repair_plan_transport_events"
      on public.repair_plan_transport_events
      for all
      to authenticated
      using (true)
      with check (true);
  end if;
end;
$$;

comment on table public.repair_plan_work_logs is 'Execution milestones for each repair work item/plan.';
comment on table public.repair_plan_transport_events is 'Rescue/transport/towing events for each repair work item/plan.';
