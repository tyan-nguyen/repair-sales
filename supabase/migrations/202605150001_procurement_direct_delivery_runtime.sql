do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'direct_delivery_after_use_enum'
  ) then
    create type public.direct_delivery_after_use_enum as enum (
      'USE_NOW',
      'LOAN_HANDOVER'
    );
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'direct_delivery_status_enum'
  ) then
    create type public.direct_delivery_status_enum as enum (
      'PENDING',
      'DELIVERED_USE',
      'ON_LOAN',
      'HANDED_OVER',
      'RETURNED'
    );
  end if;
end
$$;

alter table public.purchase_delivery_receipt_lines
  add column if not exists after_delivery_action public.direct_delivery_after_use_enum,
  add column if not exists receiver_name text,
  add column if not exists receiver_department_id uuid references public.departments(department_id),
  add column if not exists expected_return_at timestamptz,
  add column if not exists direct_delivery_status public.direct_delivery_status_enum;

create table if not exists public.purchase_delivery_direct_confirmations (
  purchase_delivery_direct_confirmation_id uuid primary key default gen_random_uuid(),
  purchase_delivery_receipt_line_id uuid not null references public.purchase_delivery_receipt_lines(purchase_delivery_receipt_line_id) on delete cascade,
  purchase_requisition_line_id uuid not null references public.purchase_requisition_lines(purchase_requisition_line_id) on delete cascade,
  company_id uuid not null references public.companies(company_id) on delete cascade,
  item_id uuid not null references public.item_master(item_id),
  confirmed_qty numeric(18,4) not null default 0,
  after_delivery_action public.direct_delivery_after_use_enum not null,
  direct_delivery_status public.direct_delivery_status_enum not null default 'PENDING',
  receiver_name text,
  receiver_department_id uuid references public.departments(department_id),
  expected_return_at timestamptz,
  qr_code text,
  serial_no text,
  notes text,
  confirmed_by uuid references public.user_profiles(user_id),
  confirmed_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint purchase_delivery_direct_confirmations_qty_check check (confirmed_qty > 0)
);

create index if not exists purchase_delivery_direct_confirmations_receipt_line_idx
  on public.purchase_delivery_direct_confirmations(purchase_delivery_receipt_line_id);

create index if not exists purchase_delivery_direct_confirmations_requisition_line_idx
  on public.purchase_delivery_direct_confirmations(purchase_requisition_line_id);

drop trigger if exists purchase_delivery_direct_confirmations_set_updated_at on public.purchase_delivery_direct_confirmations;
create trigger purchase_delivery_direct_confirmations_set_updated_at
before update on public.purchase_delivery_direct_confirmations
for each row execute function public.set_updated_at();

alter table public.purchase_delivery_direct_confirmations enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'purchase_delivery_direct_confirmations'
      and policyname = 'dev authenticated all purchase_delivery_direct_confirmations'
  ) then
    create policy "dev authenticated all purchase_delivery_direct_confirmations"
      on public.purchase_delivery_direct_confirmations
      for all
      to authenticated
      using (true)
      with check (true);
  end if;
end
$$;
