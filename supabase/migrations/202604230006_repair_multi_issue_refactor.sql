-- Repair multi-issue refactor.
-- Scope guard: repair internal + QUANTITY item only. No approval runtime, sales, serial, transfer, or full outside repair.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'repair_issue_status') then
    create type public.repair_issue_status as enum (
      'NEW',
      'DIAGNOSING',
      'WAITING_PLAN',
      'WAITING_PARTS_OR_COST',
      'READY_FOR_EXECUTION',
      'IN_PROGRESS',
      'COMPLETED',
      'CANCELLED'
    );
  end if;
end;
$$;

create table if not exists public.repair_issues (
  repair_issue_id uuid primary key default gen_random_uuid(),
  repair_id uuid not null references public.repair_requests(repair_id) on delete cascade,
  issue_seq integer not null,
  title text not null,
  reported_symptom_detail text,
  priority text not null default 'NORMAL',
  status public.repair_issue_status not null default 'NEW',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repair_issues_seq_positive check (issue_seq > 0),
  constraint repair_issues_repair_seq_unique unique (repair_id, issue_seq)
);

create table if not exists public.repair_issue_diagnoses (
  diagnosis_id uuid primary key default gen_random_uuid(),
  repair_issue_id uuid not null references public.repair_issues(repair_issue_id) on delete cascade,
  diagnosis_seq integer not null,
  diagnosed_by uuid references auth.users(id) on delete set null,
  diagnosed_at timestamptz not null default now(),
  fault_group text,
  preliminary_cause text,
  severity text,
  can_run boolean not null default true,
  need_stop_asset boolean not null default false,
  need_deeper_inspection boolean not null default false,
  estimated_downtime text,
  notes text,
  is_current boolean not null default false,
  legacy_diagnosis_id uuid unique references public.repair_diagnoses(diagnosis_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repair_issue_diagnoses_seq_positive check (diagnosis_seq > 0),
  constraint repair_issue_diagnoses_issue_seq_unique unique (repair_issue_id, diagnosis_seq)
);

create table if not exists public.repair_issue_plans (
  plan_id uuid primary key default gen_random_uuid(),
  repair_issue_id uuid not null references public.repair_issues(repair_issue_id) on delete cascade,
  plan_seq integer not null,
  plan_type text,
  execution_mode text,
  need_parts boolean not null default false,
  need_service boolean not null default false,
  need_cost boolean not null default false,
  estimated_cost numeric(18,2) not null default 0,
  estimated_downtime text,
  notes text,
  is_selected boolean not null default false,
  legacy_plan_id uuid unique references public.repair_plans(plan_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint repair_issue_plans_seq_positive check (plan_seq > 0),
  constraint repair_issue_plans_estimated_cost_non_negative check (estimated_cost >= 0),
  constraint repair_issue_plans_issue_seq_unique unique (repair_issue_id, plan_seq)
);

alter table public.repair_part_requests
  add column if not exists repair_issue_id uuid references public.repair_issues(repair_issue_id) on delete cascade,
  add column if not exists plan_id uuid references public.repair_issue_plans(plan_id) on delete set null;

alter table public.cost_requests
  add column if not exists repair_issue_id uuid references public.repair_issues(repair_issue_id) on delete set null;

create index if not exists repair_issues_repair_id_idx on public.repair_issues(repair_id);
create index if not exists repair_issues_status_idx on public.repair_issues(status);
create index if not exists repair_issue_diagnoses_issue_idx on public.repair_issue_diagnoses(repair_issue_id, diagnosis_seq);
create index if not exists repair_issue_diagnoses_current_idx on public.repair_issue_diagnoses(repair_issue_id, is_current);
create index if not exists repair_issue_plans_issue_idx on public.repair_issue_plans(repair_issue_id, plan_seq);
create index if not exists repair_issue_plans_selected_idx on public.repair_issue_plans(repair_issue_id, is_selected);
create index if not exists repair_part_requests_issue_idx on public.repair_part_requests(repair_issue_id);
create index if not exists cost_requests_repair_issue_id_idx on public.cost_requests(repair_issue_id);

drop trigger if exists repair_issues_set_updated_at on public.repair_issues;
drop trigger if exists repair_issue_diagnoses_set_updated_at on public.repair_issue_diagnoses;
drop trigger if exists repair_issue_plans_set_updated_at on public.repair_issue_plans;
create trigger repair_issues_set_updated_at before update on public.repair_issues for each row execute function public.set_updated_at();
create trigger repair_issue_diagnoses_set_updated_at before update on public.repair_issue_diagnoses for each row execute function public.set_updated_at();
create trigger repair_issue_plans_set_updated_at before update on public.repair_issue_plans for each row execute function public.set_updated_at();

insert into public.repair_issues (
  repair_id,
  issue_seq,
  title,
  reported_symptom_detail,
  priority,
  status,
  notes,
  created_at,
  updated_at
)
select
  r.repair_id,
  1,
  'Hạng mục lỗi mặc định',
  r.symptoms,
  r.urgency,
  case
    when r.status in ('COMPLETED', 'CANCELLED', 'DIAGNOSING', 'WAITING_PLAN', 'IN_PROGRESS', 'READY_FOR_EXECUTION', 'WAITING_PARTS_OR_COST') then r.status::text::public.repair_issue_status
    when r.status = 'WAITING_PARTS' then 'WAITING_PARTS_OR_COST'::public.repair_issue_status
    else 'NEW'::public.repair_issue_status
  end,
  r.notes,
  r.created_at,
  r.updated_at
from public.repair_requests r
where not exists (
  select 1 from public.repair_issues i where i.repair_id = r.repair_id
);

with numbered as (
  select
    d.*,
    i.repair_issue_id,
    row_number() over (partition by d.repair_id order by d.diagnosed_at, d.created_at, d.diagnosis_id) as seq_no,
    row_number() over (partition by d.repair_id order by d.diagnosed_at desc, d.created_at desc, d.diagnosis_id desc) as current_rank
  from public.repair_diagnoses d
  join public.repair_issues i on i.repair_id = d.repair_id and i.issue_seq = 1
)
insert into public.repair_issue_diagnoses (
  repair_issue_id,
  diagnosis_seq,
  diagnosed_by,
  diagnosed_at,
  fault_group,
  preliminary_cause,
  severity,
  can_run,
  need_stop_asset,
  need_deeper_inspection,
  estimated_downtime,
  notes,
  is_current,
  legacy_diagnosis_id,
  created_at,
  updated_at
)
select
  repair_issue_id,
  seq_no,
  diagnosed_by,
  diagnosed_at,
  fault_group,
  coalesce(preliminary_cause, root_cause_preliminary),
  severity,
  can_run,
  need_stop_asset,
  need_deeper_inspection,
  estimated_downtime,
  notes,
  current_rank = 1,
  diagnosis_id,
  created_at,
  updated_at
from numbered
on conflict (legacy_diagnosis_id) do nothing;

with numbered as (
  select
    p.*,
    i.repair_issue_id,
    row_number() over (partition by p.repair_id order by p.created_at, p.plan_id) as seq_no,
    row_number() over (partition by p.repair_id order by p.created_at desc, p.plan_id desc) as selected_rank
  from public.repair_plans p
  join public.repair_issues i on i.repair_id = p.repair_id and i.issue_seq = 1
)
insert into public.repair_issue_plans (
  repair_issue_id,
  plan_seq,
  plan_type,
  execution_mode,
  need_parts,
  need_service,
  need_cost,
  estimated_cost,
  estimated_downtime,
  notes,
  is_selected,
  legacy_plan_id,
  created_at,
  updated_at
)
select
  repair_issue_id,
  seq_no,
  plan_type,
  execution_mode,
  need_parts,
  need_service,
  need_cost,
  estimated_cost,
  estimated_downtime,
  notes,
  selected_rank = 1,
  plan_id,
  created_at,
  updated_at
from numbered
on conflict (legacy_plan_id) do nothing;

update public.repair_part_requests p
set repair_issue_id = i.repair_issue_id
from public.repair_issues i
where p.repair_id = i.repair_id
  and i.issue_seq = 1
  and p.repair_issue_id is null;

update public.cost_requests c
set repair_issue_id = i.repair_issue_id
from public.repair_issues i
where c.source_repair_id = i.repair_id
  and i.issue_seq = 1
  and c.repair_issue_id is null;

grant select, insert, update on
  public.repair_issues,
  public.repair_issue_diagnoses,
  public.repair_issue_plans
to authenticated;

alter table public.repair_issues enable row level security;
alter table public.repair_issue_diagnoses enable row level security;
alter table public.repair_issue_plans enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'repair_issues' and policyname = 'dev authenticated all repair_issues') then
    create policy "dev authenticated all repair_issues" on public.repair_issues for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'repair_issue_diagnoses' and policyname = 'dev authenticated all repair_issue_diagnoses') then
    create policy "dev authenticated all repair_issue_diagnoses" on public.repair_issue_diagnoses for all to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'repair_issue_plans' and policyname = 'dev authenticated all repair_issue_plans') then
    create policy "dev authenticated all repair_issue_plans" on public.repair_issue_plans for all to authenticated using (true) with check (true);
  end if;
end;
$$;

create or replace function public.reserve_repair_stock(
  p_repair_part_request_id uuid,
  p_qty numeric,
  p_expires_at timestamptz default null
)
returns uuid
language plpgsql
as $$
declare
  v_part public.repair_part_requests%rowtype;
  v_repair public.repair_requests%rowtype;
  v_balance public.stock_balances%rowtype;
  v_item public.item_master%rowtype;
  v_reservation_id uuid;
begin
  if p_qty <= 0 then
    raise exception 'Reserve quantity must be greater than 0';
  end if;

  select * into v_part
  from public.repair_part_requests
  where repair_part_request_id = p_repair_part_request_id
  for update;

  if v_part.repair_part_request_id is null then
    raise exception 'Repair part request not found';
  end if;

  if v_part.warehouse_id is null or v_part.location_id is null then
    raise exception 'Warehouse and location must be selected by warehouse keeper before reserving stock';
  end if;

  if v_part.repair_issue_id is null then
    raise exception 'Repair issue is required before reserving stock';
  end if;

  select * into v_repair from public.repair_requests where repair_id = v_part.repair_id;

  if not exists (select 1 from public.repair_issue_diagnoses where repair_issue_id = v_part.repair_issue_id) then
    raise exception 'Repair issue diagnosis is required before reserving stock';
  end if;

  if not exists (select 1 from public.repair_issue_plans where repair_issue_id = v_part.repair_issue_id) then
    raise exception 'Repair issue plan is required before reserving stock';
  end if;

  select * into v_item from public.item_master where item_id = v_part.item_id;
  if v_item.manage_method <> 'QUANTITY' then
    raise exception 'Only QUANTITY items are supported in this slice';
  end if;

  if v_part.qty_reserved + v_part.qty_issued + p_qty > v_part.qty_requested then
    raise exception 'Reserve quantity exceeds requested remaining quantity';
  end if;

  select * into v_balance
  from public.stock_balances
  where company_id = v_repair.company_id
    and warehouse_id = v_part.warehouse_id
    and location_id = v_part.location_id
    and item_id = v_part.item_id
  for update;

  if v_balance.stock_balance_id is null then
    raise exception 'No stock balance found';
  end if;

  if v_balance.qty_available < p_qty then
    raise exception 'Not enough available quantity';
  end if;

  update public.stock_balances
  set qty_reserved_repair = qty_reserved_repair + p_qty
  where stock_balance_id = v_balance.stock_balance_id;

  update public.repair_part_requests
  set qty_reserved = qty_reserved + p_qty,
      status = case
        when qty_reserved + p_qty + qty_issued >= qty_requested then 'RESERVED'
        else 'REQUESTED'
      end
  where repair_part_request_id = p_repair_part_request_id;

  insert into public.reservations (
    reservation_type,
    source_doc_type,
    source_doc_id,
    repair_part_request_id,
    company_id,
    warehouse_id,
    location_id,
    item_id,
    qty_reserved,
    status,
    reserved_by,
    expires_at
  )
  values (
    'REPAIR',
    'REPAIR_ISSUE',
    v_part.repair_issue_id,
    p_repair_part_request_id,
    v_repair.company_id,
    v_part.warehouse_id,
    v_part.location_id,
    v_part.item_id,
    p_qty,
    'ACTIVE',
    auth.uid(),
    p_expires_at
  )
  returning reservation_id into v_reservation_id;

  insert into public.stock_transactions (
    txn_type,
    company_id,
    item_id,
    qty,
    uom_id,
    warehouse_from,
    location_from,
    purpose_code,
    ref_doc_type,
    ref_doc_id,
    unit_cost,
    extended_cost,
    performed_by
  )
  values (
    'RESERVE_FOR_REPAIR',
    v_repair.company_id,
    v_part.item_id,
    p_qty,
    v_item.primary_uom_id,
    v_part.warehouse_id,
    v_part.location_id,
    'REPAIR',
    'REPAIR_PART_REQUEST',
    p_repair_part_request_id,
    v_balance.avg_cost,
    p_qty * v_balance.avg_cost,
    auth.uid()
  );

  update public.repair_issues
  set status = 'READY_FOR_EXECUTION'
  where repair_issue_id = v_part.repair_issue_id
    and status not in ('IN_PROGRESS', 'COMPLETED', 'CANCELLED');

  update public.repair_requests
  set status = 'READY_FOR_EXECUTION'
  where repair_id = v_repair.repair_id
    and status not in ('IN_PROGRESS', 'COMPLETED', 'CANCELLED');

  return v_reservation_id;
end;
$$;

create or replace function public.issue_repair_stock(
  p_repair_part_request_id uuid,
  p_qty numeric
)
returns uuid
language plpgsql
as $$
declare
  v_part public.repair_part_requests%rowtype;
  v_repair public.repair_requests%rowtype;
  v_balance public.stock_balances%rowtype;
  v_item public.item_master%rowtype;
  v_txn_id uuid;
begin
  if p_qty <= 0 then
    raise exception 'Issue quantity must be greater than 0';
  end if;

  select * into v_part
  from public.repair_part_requests
  where repair_part_request_id = p_repair_part_request_id
  for update;

  if v_part.repair_part_request_id is null then
    raise exception 'Repair part request not found';
  end if;

  if v_part.warehouse_id is null or v_part.location_id is null then
    raise exception 'Warehouse and location must be selected before issuing stock';
  end if;

  if v_part.repair_issue_id is null then
    raise exception 'Repair issue is required before issuing stock';
  end if;

  select * into v_repair from public.repair_requests where repair_id = v_part.repair_id;

  if not exists (select 1 from public.repair_issue_diagnoses where repair_issue_id = v_part.repair_issue_id) then
    raise exception 'Repair issue diagnosis is required before issuing stock';
  end if;

  if not exists (select 1 from public.repair_issue_plans where repair_issue_id = v_part.repair_issue_id) then
    raise exception 'Repair issue plan is required before issuing stock';
  end if;

  select * into v_item from public.item_master where item_id = v_part.item_id;
  if v_item.manage_method <> 'QUANTITY' then
    raise exception 'Only QUANTITY items are supported in this slice';
  end if;

  if v_part.qty_reserved < p_qty then
    raise exception 'Issue quantity must be reserved first';
  end if;

  if v_part.qty_reserved <> p_qty then
    raise exception 'This slice issues the full reserved quantity at once';
  end if;

  select * into v_balance
  from public.stock_balances
  where company_id = v_repair.company_id
    and warehouse_id = v_part.warehouse_id
    and location_id = v_part.location_id
    and item_id = v_part.item_id
  for update;

  if v_balance.qty_on_hand < p_qty or v_balance.qty_reserved_repair < p_qty then
    raise exception 'Not enough reserved stock to issue';
  end if;

  update public.stock_balances
  set qty_on_hand = qty_on_hand - p_qty,
      qty_reserved_repair = qty_reserved_repair - p_qty
  where stock_balance_id = v_balance.stock_balance_id;

  update public.repair_part_requests
  set qty_reserved = qty_reserved - p_qty,
      qty_issued = qty_issued + p_qty,
      status = case
        when qty_issued + p_qty >= qty_requested then 'ISSUED'
        else 'PARTIALLY_ISSUED'
      end
  where repair_part_request_id = p_repair_part_request_id;

  update public.reservations
  set status = 'CONSUMED',
      released_at = now(),
      release_reason = 'ISSUED_TO_REPAIR'
  where reservation_id in (
    select reservation_id
    from public.reservations
    where repair_part_request_id = p_repair_part_request_id
      and status = 'ACTIVE'
    order by reserved_at
    for update
  );

  insert into public.stock_transactions (
    txn_type,
    company_id,
    item_id,
    qty,
    uom_id,
    warehouse_from,
    location_from,
    purpose_code,
    ref_doc_type,
    ref_doc_id,
    unit_cost,
    extended_cost,
    performed_by
  )
  values (
    'ISSUE_TO_REPAIR',
    v_repair.company_id,
    v_part.item_id,
    p_qty,
    v_item.primary_uom_id,
    v_part.warehouse_id,
    v_part.location_id,
    'REPAIR',
    'REPAIR_PART_REQUEST',
    p_repair_part_request_id,
    v_balance.avg_cost,
    p_qty * v_balance.avg_cost,
    auth.uid()
  )
  returning txn_id into v_txn_id;

  update public.repair_issues
  set status = 'IN_PROGRESS'
  where repair_issue_id = v_part.repair_issue_id
    and status not in ('COMPLETED', 'CANCELLED');

  update public.repair_requests
  set status = 'IN_PROGRESS'
  where repair_id = v_repair.repair_id
    and status not in ('COMPLETED', 'CANCELLED');

  return v_txn_id;
end;
$$;

create or replace function public.create_cost_request_from_repair(
  p_repair_id uuid,
  p_cost_type_code text,
  p_amount_estimated numeric,
  p_vendor_id uuid default null,
  p_notes text default null,
  p_repair_issue_id uuid default null
)
returns uuid
language plpgsql
as $$
declare
  v_repair public.repair_requests%rowtype;
  v_issue public.repair_issues%rowtype;
  v_cost_request_id uuid;
begin
  if p_amount_estimated < 0 then
    raise exception 'Estimated amount cannot be negative';
  end if;

  select * into v_repair from public.repair_requests where repair_id = p_repair_id;
  if v_repair.repair_id is null then
    raise exception 'Repair request not found';
  end if;

  if p_repair_issue_id is null then
    select * into v_issue
    from public.repair_issues
    where repair_id = p_repair_id
    order by issue_seq
    limit 1;
  else
    select * into v_issue
    from public.repair_issues
    where repair_issue_id = p_repair_issue_id
      and repair_id = p_repair_id;
  end if;

  if v_issue.repair_issue_id is null then
    raise exception 'Repair issue not found';
  end if;

  if not exists (select 1 from public.repair_issue_plans where repair_issue_id = v_issue.repair_issue_id) then
    raise exception 'Repair issue plan is required before creating a cost request';
  end if;

  insert into public.cost_requests (
    cost_request_code,
    source_module,
    source_repair_id,
    repair_issue_id,
    company_id,
    department_id,
    cost_type_code,
    amount_estimated,
    estimated_amount,
    vendor_id,
    status,
    submitted_by,
    notes
  )
  values (
    public.next_document_code(v_repair.company_id, 'DC'),
    'REPAIR',
    p_repair_id,
    v_issue.repair_issue_id,
    v_repair.company_id,
    v_repair.department_id,
    p_cost_type_code,
    p_amount_estimated,
    p_amount_estimated,
    p_vendor_id,
    'DRAFT',
    auth.uid(),
    p_notes
  )
  returning cost_request_id into v_cost_request_id;

  update public.repair_issues
  set status = 'WAITING_PARTS_OR_COST'
  where repair_issue_id = v_issue.repair_issue_id
    and status not in ('READY_FOR_EXECUTION', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

  update public.repair_requests
  set status = 'WAITING_PARTS_OR_COST'
  where repair_id = p_repair_id
    and status not in ('READY_FOR_EXECUTION', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

  return v_cost_request_id;
end;
$$;

grant execute on function public.create_cost_request_from_repair(uuid, text, numeric, uuid, text, uuid) to authenticated;

comment on table public.repair_issues is 'Child issue/fault tickets under one repair request. Parts and extra cost requests should attach to issues.';
comment on table public.repair_issue_diagnoses is 'Diagnosis history per repair issue.';
comment on table public.repair_issue_plans is 'Repair measures/plans per repair issue.';
