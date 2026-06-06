do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'direct_delivery_qr_pool_status_enum'
  ) then
    create type public.direct_delivery_qr_pool_status_enum as enum ('AVAILABLE', 'ACTIVATED', 'USED', 'CANCELLED');
  end if;
end
$$;

create table if not exists public.direct_delivery_qr_pool (
  direct_delivery_qr_pool_id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(company_id) on delete cascade,
  item_id uuid not null references public.item_master(item_id) on delete cascade,
  qr_code text not null unique,
  status public.direct_delivery_qr_pool_status_enum not null default 'AVAILABLE',
  created_by uuid null references auth.users(id) on delete set null,
  activated_by uuid null references auth.users(id) on delete set null,
  activated_at timestamptz null,
  used_at timestamptz null,
  notes text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.purchase_delivery_direct_activations (
  direct_delivery_activation_id uuid primary key default gen_random_uuid(),
  purchase_delivery_receipt_line_id uuid not null references public.purchase_delivery_receipt_lines(purchase_delivery_receipt_line_id) on delete cascade,
  direct_delivery_qr_pool_id uuid null references public.direct_delivery_qr_pool(direct_delivery_qr_pool_id) on delete set null,
  item_id uuid not null references public.item_master(item_id) on delete cascade,
  qr_code text not null,
  serial_no text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists purchase_delivery_direct_activations_line_qr_key
  on public.purchase_delivery_direct_activations (purchase_delivery_receipt_line_id, qr_code);

alter table public.direct_delivery_qr_pool enable row level security;
alter table public.purchase_delivery_direct_activations enable row level security;

drop policy if exists direct_delivery_qr_pool_authenticated_all on public.direct_delivery_qr_pool;
create policy direct_delivery_qr_pool_authenticated_all
  on public.direct_delivery_qr_pool
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists purchase_delivery_direct_activations_authenticated_all on public.purchase_delivery_direct_activations;
create policy purchase_delivery_direct_activations_authenticated_all
  on public.purchase_delivery_direct_activations
  for all
  to authenticated
  using (true)
  with check (true);
