-- Ensure repair part request note exists in dev databases that missed the refine migration.

alter table public.repair_part_requests
  add column if not exists request_note text;

comment on column public.repair_part_requests.request_note is
  'Technician note for required repair material before warehouse keeper chooses source stock.';

notify pgrst, 'reload schema';
