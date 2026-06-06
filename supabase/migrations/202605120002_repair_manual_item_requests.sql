alter table public.repair_part_requests
  alter column item_id drop not null;

alter table public.repair_part_requests
  add column if not exists manual_item_name text,
  add column if not exists normalized_requested_name text,
  add column if not exists pending_catalog_match boolean not null default false;

update public.repair_part_requests
set pending_catalog_match = false
where pending_catalog_match is null;

alter table public.repair_part_requests
  drop constraint if exists repair_part_requests_item_or_manual_check;

alter table public.repair_part_requests
  add constraint repair_part_requests_item_or_manual_check check (
    item_id is not null
    or coalesce(nullif(trim(manual_item_name), ''), null) is not null
  );

create index if not exists repair_part_requests_manual_name_idx
  on public.repair_part_requests(normalized_requested_name);
