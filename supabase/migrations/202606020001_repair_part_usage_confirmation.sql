-- Repair technician confirmation for issued repair parts.
-- Stores quantity confirmations and scanned QR/serial units after warehouse issue.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'repair_part_usage_status') then
    create type public.repair_part_usage_status as enum (
      'CONFIRMED_USED',
      'PARTIAL_USED',
      'NOT_USED_RETURN',
      'REMOVED_FROM_ASSET',
      'SCRAPPED'
    );
  end if;
end
$$;

create table if not exists public.repair_part_usage_events (
  repair_part_usage_event_id uuid primary key default gen_random_uuid(),
  repair_id uuid not null references public.repair_requests(repair_id) on delete cascade,
  repair_issue_id uuid references public.repair_issues(repair_issue_id) on delete cascade,
  repair_part_request_id uuid not null references public.repair_part_requests(repair_part_request_id) on delete cascade,
  repair_part_issue_event_id uuid references public.repair_part_issue_events(repair_part_issue_event_id) on delete set null,
  asset_id uuid references public.assets(asset_id) on delete set null,
  company_id uuid not null references public.companies(company_id) on delete restrict,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  qty_confirmed numeric(18,4) not null default 0,
  usage_status public.repair_part_usage_status not null default 'CONFIRMED_USED',
  notes text,
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz not null default timezone('utc'::text, now()),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint repair_part_usage_events_qty_non_negative check (qty_confirmed >= 0)
);

create table if not exists public.repair_part_usage_event_units (
  repair_part_usage_event_unit_id uuid primary key default gen_random_uuid(),
  repair_part_usage_event_id uuid not null references public.repair_part_usage_events(repair_part_usage_event_id) on delete cascade,
  repair_part_issue_event_unit_id uuid references public.repair_part_issue_event_units(repair_part_issue_event_unit_id) on delete set null,
  serial_unit_id uuid not null references public.serial_units(serial_unit_id) on delete restrict,
  qr_code text,
  serial_no text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint repair_part_usage_event_units_event_serial_unique unique (repair_part_usage_event_id, serial_unit_id)
);

create index if not exists repair_part_usage_events_repair_idx
  on public.repair_part_usage_events(repair_id, repair_issue_id, confirmed_at desc);
create index if not exists repair_part_usage_events_part_request_idx
  on public.repair_part_usage_events(repair_part_request_id, repair_part_issue_event_id);
create index if not exists repair_part_usage_event_units_serial_idx
  on public.repair_part_usage_event_units(serial_unit_id);

drop trigger if exists repair_part_usage_events_set_updated_at on public.repair_part_usage_events;
create trigger repair_part_usage_events_set_updated_at
before update on public.repair_part_usage_events
for each row execute function public.set_updated_at();

drop trigger if exists repair_part_usage_event_units_set_updated_at on public.repair_part_usage_event_units;
create trigger repair_part_usage_event_units_set_updated_at
before update on public.repair_part_usage_event_units
for each row execute function public.set_updated_at();

alter table public.repair_part_usage_events enable row level security;
alter table public.repair_part_usage_event_units enable row level security;

drop policy if exists repair_part_usage_events_authenticated_all on public.repair_part_usage_events;
create policy repair_part_usage_events_authenticated_all
on public.repair_part_usage_events
for all
to authenticated
using (true)
with check (true);

drop policy if exists repair_part_usage_event_units_authenticated_all on public.repair_part_usage_event_units;
create policy repair_part_usage_event_units_authenticated_all
on public.repair_part_usage_event_units
for all
to authenticated
using (true)
with check (true);
