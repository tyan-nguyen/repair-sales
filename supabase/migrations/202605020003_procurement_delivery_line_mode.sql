alter table public.purchase_delivery_receipt_lines
  add column if not exists delivery_mode public.delivery_mode_enum not null default 'TO_WAREHOUSE';

comment on column public.purchase_delivery_receipt_lines.delivery_mode is
  'Line-level delivery mode so one NCC receipt can mix warehouse receipt and direct-use lines.';
