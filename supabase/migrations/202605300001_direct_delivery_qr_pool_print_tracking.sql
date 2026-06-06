alter table public.direct_delivery_qr_pool
  add column if not exists printed_at timestamp with time zone null,
  add column if not exists printed_by uuid null,
  add column if not exists print_count integer not null default 0;

