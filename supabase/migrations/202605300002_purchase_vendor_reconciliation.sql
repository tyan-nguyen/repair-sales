do $$
begin
  create type public.purchase_vendor_reconciliation_status as enum ('SAVED', 'CLOSED', 'CANCELLED');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.purchase_vendor_reconciliations (
  purchase_vendor_reconciliation_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  purchase_order_id uuid not null references public.purchase_orders(purchase_order_id) on delete cascade,
  vendor_id uuid not null references public.vendors(vendor_id) on delete restrict,
  status public.purchase_vendor_reconciliation_status not null default 'SAVED',
  total_bill_qty numeric(18, 4) not null default 0,
  total_amount numeric(18, 4) not null default 0,
  reconciled_by uuid references auth.users(id) on delete set null,
  reconciled_at timestamptz not null default timezone('utc'::text, now()),
  notes text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint purchase_vendor_reconciliations_total_check check (total_bill_qty >= 0 and total_amount >= 0),
  constraint purchase_vendor_reconciliations_unique unique (purchase_order_id, vendor_id)
);

create table if not exists public.purchase_vendor_reconciliation_lines (
  purchase_vendor_reconciliation_line_id uuid primary key default gen_random_uuid(),
  purchase_vendor_reconciliation_id uuid not null references public.purchase_vendor_reconciliations(purchase_vendor_reconciliation_id) on delete cascade,
  purchase_order_id uuid not null references public.purchase_orders(purchase_order_id) on delete cascade,
  vendor_id uuid not null references public.vendors(vendor_id) on delete restrict,
  item_id uuid not null references public.item_master(item_id) on delete restrict,
  qty_ordered numeric(18, 4) not null default 0,
  qty_delivered numeric(18, 4) not null default 0,
  qty_received numeric(18, 4) not null default 0,
  bill_qty numeric(18, 4) not null default 0,
  unit_price numeric(18, 4) not null default 0,
  line_amount numeric(18, 4) generated always as (bill_qty * unit_price) stored,
  discrepancy_reason text,
  discrepancy_note text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint purchase_vendor_reconciliation_lines_qty_check check (
    qty_ordered >= 0
    and qty_delivered >= 0
    and qty_received >= 0
    and bill_qty >= 0
    and unit_price >= 0
  ),
  constraint purchase_vendor_reconciliation_lines_unique unique (purchase_vendor_reconciliation_id, item_id)
);

create table if not exists public.purchase_vendor_reconciliation_receipt_lines (
  purchase_vendor_reconciliation_receipt_line_id uuid primary key default gen_random_uuid(),
  purchase_vendor_reconciliation_id uuid not null references public.purchase_vendor_reconciliations(purchase_vendor_reconciliation_id) on delete cascade,
  purchase_vendor_reconciliation_line_id uuid not null references public.purchase_vendor_reconciliation_lines(purchase_vendor_reconciliation_line_id) on delete cascade,
  purchase_delivery_receipt_id uuid not null references public.purchase_delivery_receipts(purchase_delivery_receipt_id) on delete cascade,
  purchase_delivery_receipt_line_id uuid not null references public.purchase_delivery_receipt_lines(purchase_delivery_receipt_line_id) on delete cascade,
  qty_sent numeric(18, 4) not null default 0,
  qty_received numeric(18, 4) not null default 0,
  created_at timestamptz not null default timezone('utc'::text, now()),
  constraint purchase_vendor_reconciliation_receipt_lines_qty_check check (qty_sent >= 0 and qty_received >= 0),
  constraint purchase_vendor_reconciliation_receipt_lines_unique unique (
    purchase_vendor_reconciliation_line_id,
    purchase_delivery_receipt_line_id
  )
);

create table if not exists public.purchase_vendor_reconciliation_unlock_logs (
  purchase_vendor_reconciliation_unlock_log_id uuid primary key default gen_random_uuid(),
  purchase_vendor_reconciliation_id uuid not null references public.purchase_vendor_reconciliations(purchase_vendor_reconciliation_id) on delete cascade,
  unlocked_by uuid references auth.users(id) on delete set null,
  reason text not null,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create table if not exists public.purchase_vendor_reconciliation_period_locks (
  purchase_vendor_reconciliation_period_lock_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete restrict,
  vendor_id uuid not null references public.vendors(vendor_id) on delete restrict,
  period_from date not null,
  period_to date not null,
  status public.purchase_vendor_reconciliation_status not null default 'CLOSED',
  closed_by uuid references auth.users(id) on delete set null,
  closed_at timestamptz not null default timezone('utc'::text, now()),
  notes text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint purchase_vendor_reconciliation_period_locks_date_check check (period_from <= period_to),
  constraint purchase_vendor_reconciliation_period_locks_unique unique (vendor_id, period_from, period_to)
);

create table if not exists public.purchase_vendor_reconciliation_period_unlock_logs (
  purchase_vendor_reconciliation_period_unlock_log_id uuid primary key default gen_random_uuid(),
  purchase_vendor_reconciliation_period_lock_id uuid not null references public.purchase_vendor_reconciliation_period_locks(purchase_vendor_reconciliation_period_lock_id) on delete cascade,
  unlocked_by uuid references auth.users(id) on delete set null,
  reason text not null,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists purchase_vendor_reconciliations_order_idx
  on public.purchase_vendor_reconciliations(purchase_order_id);

create index if not exists purchase_vendor_reconciliations_vendor_idx
  on public.purchase_vendor_reconciliations(vendor_id);

create index if not exists purchase_vendor_reconciliation_lines_header_idx
  on public.purchase_vendor_reconciliation_lines(purchase_vendor_reconciliation_id);

create index if not exists purchase_vendor_reconciliation_receipt_lines_header_idx
  on public.purchase_vendor_reconciliation_receipt_lines(purchase_vendor_reconciliation_id);

create index if not exists purchase_vendor_reconciliation_unlock_logs_header_idx
  on public.purchase_vendor_reconciliation_unlock_logs(purchase_vendor_reconciliation_id);

create index if not exists purchase_vendor_reconciliation_period_locks_vendor_idx
  on public.purchase_vendor_reconciliation_period_locks(vendor_id, period_from, period_to);

create index if not exists purchase_vendor_reconciliation_period_unlock_logs_lock_idx
  on public.purchase_vendor_reconciliation_period_unlock_logs(purchase_vendor_reconciliation_period_lock_id);

alter table public.purchase_vendor_reconciliations enable row level security;
alter table public.purchase_vendor_reconciliation_lines enable row level security;
alter table public.purchase_vendor_reconciliation_receipt_lines enable row level security;
alter table public.purchase_vendor_reconciliation_unlock_logs enable row level security;
alter table public.purchase_vendor_reconciliation_period_locks enable row level security;
alter table public.purchase_vendor_reconciliation_period_unlock_logs enable row level security;

drop policy if exists "dev authenticated all purchase_vendor_reconciliations" on public.purchase_vendor_reconciliations;
create policy "dev authenticated all purchase_vendor_reconciliations"
  on public.purchase_vendor_reconciliations
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "dev authenticated all purchase_vendor_reconciliation_lines" on public.purchase_vendor_reconciliation_lines;
create policy "dev authenticated all purchase_vendor_reconciliation_lines"
  on public.purchase_vendor_reconciliation_lines
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "dev authenticated all purchase_vendor_reconciliation_receipt_lines" on public.purchase_vendor_reconciliation_receipt_lines;
create policy "dev authenticated all purchase_vendor_reconciliation_receipt_lines"
  on public.purchase_vendor_reconciliation_receipt_lines
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "dev authenticated all purchase_vendor_reconciliation_unlock_logs" on public.purchase_vendor_reconciliation_unlock_logs;
create policy "dev authenticated all purchase_vendor_reconciliation_unlock_logs"
  on public.purchase_vendor_reconciliation_unlock_logs
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "dev authenticated all purchase_vendor_reconciliation_period_locks" on public.purchase_vendor_reconciliation_period_locks;
create policy "dev authenticated all purchase_vendor_reconciliation_period_locks"
  on public.purchase_vendor_reconciliation_period_locks
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "dev authenticated all purchase_vendor_reconciliation_period_unlock_logs" on public.purchase_vendor_reconciliation_period_unlock_logs;
create policy "dev authenticated all purchase_vendor_reconciliation_period_unlock_logs"
  on public.purchase_vendor_reconciliation_period_unlock_logs
  for all
  to authenticated
  using (true)
  with check (true);

drop trigger if exists purchase_vendor_reconciliations_set_updated_at on public.purchase_vendor_reconciliations;
create trigger purchase_vendor_reconciliations_set_updated_at
  before update on public.purchase_vendor_reconciliations
  for each row execute function public.set_updated_at();

drop trigger if exists purchase_vendor_reconciliation_lines_set_updated_at on public.purchase_vendor_reconciliation_lines;
create trigger purchase_vendor_reconciliation_lines_set_updated_at
  before update on public.purchase_vendor_reconciliation_lines
  for each row execute function public.set_updated_at();

drop trigger if exists purchase_vendor_reconciliation_period_locks_set_updated_at on public.purchase_vendor_reconciliation_period_locks;
create trigger purchase_vendor_reconciliation_period_locks_set_updated_at
  before update on public.purchase_vendor_reconciliation_period_locks
  for each row execute function public.set_updated_at();
