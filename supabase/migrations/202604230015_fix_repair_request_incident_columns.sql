-- Ensure repair report fields exist for asset usage incident integration.
-- Safe to run even if the earlier repair refine migration already added them.

alter table public.repair_requests
  add column if not exists breakdown_location text,
  add column if not exists can_still_run boolean not null default true,
  add column if not exists attachment_note text;

create index if not exists repair_requests_breakdown_location_idx
  on public.repair_requests(breakdown_location);

comment on column public.repair_requests.breakdown_location is 'Where the repair issue happened. Used by normal repair reports and usage incidents.';
comment on column public.repair_requests.can_still_run is 'Whether the asset can still run after the reported issue.';
comment on column public.repair_requests.attachment_note is 'Lightweight placeholder for image/video links or attachment notes.';

notify pgrst, 'reload schema';
