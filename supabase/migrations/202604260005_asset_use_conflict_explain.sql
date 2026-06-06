create or replace function public.asset_use_has_schedule_conflict(
  p_asset_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_ignore_line_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.asset_use_request_lines l
    where l.asset_id = p_asset_id
      and (p_ignore_line_id is null or l.use_request_line_id <> p_ignore_line_id)
      and l.status in (
        'WAITING_ASSET_ACCOUNTING_APPROVAL',
        'WAITING_ACCOUNTING_APPROVAL',
        'APPROVED_WAITING_DISPATCH',
        'IN_USE',
        'STANDBY_ON_SITE',
        'STOPPED_DOWN',
        'UNDER_REPAIR'
      )
      and p_start_at < l.planned_end_at
      and p_end_at > l.planned_start_at
  );
$$;

create or replace function public.get_asset_use_schedule_conflicts(
  p_asset_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_ignore_line_id uuid default null
)
returns table (
  asset_id uuid,
  use_request_id uuid,
  use_request_line_id uuid,
  request_code text,
  project_ref text,
  usage_location text,
  request_status public.asset_use_request_status,
  line_status public.asset_use_line_status,
  line_seq integer,
  planned_start_at timestamptz,
  planned_end_at timestamptz,
  actual_start_at timestamptz,
  actual_end_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    l.asset_id,
    l.use_request_id,
    l.use_request_line_id,
    r.request_code,
    r.project_ref,
    r.usage_location,
    r.status,
    l.status,
    l.line_seq,
    l.planned_start_at,
    l.planned_end_at,
    l.actual_start_at,
    l.actual_end_at
  from public.asset_use_request_lines l
  join public.asset_use_requests r on r.use_request_id = l.use_request_id
  where l.asset_id = p_asset_id
    and (p_ignore_line_id is null or l.use_request_line_id <> p_ignore_line_id)
    and l.status in (
      'WAITING_ASSET_ACCOUNTING_APPROVAL',
      'WAITING_ACCOUNTING_APPROVAL',
      'APPROVED_WAITING_DISPATCH',
      'IN_USE',
      'STANDBY_ON_SITE',
      'STOPPED_DOWN',
      'UNDER_REPAIR'
    )
    and p_start_at < l.planned_end_at
    and p_end_at > l.planned_start_at
  order by l.planned_start_at, l.line_seq;
$$;

create or replace function public.get_asset_use_schedule_overlaps_any_status(
  p_asset_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_ignore_line_id uuid default null
)
returns table (
  asset_id uuid,
  use_request_id uuid,
  use_request_line_id uuid,
  request_code text,
  project_ref text,
  usage_location text,
  request_status public.asset_use_request_status,
  line_status public.asset_use_line_status,
  line_seq integer,
  planned_start_at timestamptz,
  planned_end_at timestamptz,
  actual_start_at timestamptz,
  actual_end_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    l.asset_id,
    l.use_request_id,
    l.use_request_line_id,
    r.request_code,
    r.project_ref,
    r.usage_location,
    r.status,
    l.status,
    l.line_seq,
    l.planned_start_at,
    l.planned_end_at,
    l.actual_start_at,
    l.actual_end_at
  from public.asset_use_request_lines l
  join public.asset_use_requests r on r.use_request_id = l.use_request_id
  where l.asset_id = p_asset_id
    and (p_ignore_line_id is null or l.use_request_line_id <> p_ignore_line_id)
    and p_start_at < l.planned_end_at
    and p_end_at > l.planned_start_at
  order by l.planned_start_at, l.line_seq;
$$;

grant execute on function public.asset_use_has_schedule_conflict(uuid, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.get_asset_use_schedule_conflicts(uuid, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.get_asset_use_schedule_overlaps_any_status(uuid, timestamptz, timestamptz, uuid) to authenticated;

create or replace function public.explain_asset_use_schedule_blocker(
  p_asset_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_ignore_line_id uuid default null
)
returns table (
  blocker_type text,
  asset_current_status text,
  asset_id uuid,
  use_request_id uuid,
  use_request_line_id uuid,
  request_code text,
  project_ref text,
  usage_location text,
  request_status_text text,
  line_status_text text,
  line_seq integer,
  planned_start_at timestamptz,
  planned_end_at timestamptz,
  actual_start_at timestamptz,
  actual_end_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_asset public.assets%rowtype;
begin
  select * into v_asset
  from public.assets
  where asset_id = p_asset_id;

  if exists (
    select 1
    from public.asset_use_request_lines l
    where l.asset_id = p_asset_id
      and (p_ignore_line_id is null or l.use_request_line_id <> p_ignore_line_id)
      and l.status in (
        'WAITING_ASSET_ACCOUNTING_APPROVAL',
        'WAITING_ACCOUNTING_APPROVAL',
        'APPROVED_WAITING_DISPATCH',
        'IN_USE',
        'STANDBY_ON_SITE',
        'STOPPED_DOWN',
        'UNDER_REPAIR'
      )
      and p_start_at < l.planned_end_at
      and p_end_at > l.planned_start_at
  ) then
    return query
    select
      'ACTIVE_CONFLICT'::text,
      v_asset.current_status::text,
      l.asset_id,
      l.use_request_id,
      l.use_request_line_id,
      r.request_code,
      r.project_ref,
      r.usage_location,
      r.status::text,
      l.status::text,
      l.line_seq,
      l.planned_start_at,
      l.planned_end_at,
      l.actual_start_at,
      l.actual_end_at
    from public.asset_use_request_lines l
    join public.asset_use_requests r on r.use_request_id = l.use_request_id
    where l.asset_id = p_asset_id
      and (p_ignore_line_id is null or l.use_request_line_id <> p_ignore_line_id)
      and l.status in (
        'WAITING_ASSET_ACCOUNTING_APPROVAL',
        'WAITING_ACCOUNTING_APPROVAL',
        'APPROVED_WAITING_DISPATCH',
        'IN_USE',
        'STANDBY_ON_SITE',
        'STOPPED_DOWN',
        'UNDER_REPAIR'
      )
      and p_start_at < l.planned_end_at
      and p_end_at > l.planned_start_at
    order by l.planned_start_at, l.line_seq;
    return;
  end if;

  if exists (
    select 1
    from public.asset_use_request_lines l
    where l.asset_id = p_asset_id
      and (p_ignore_line_id is null or l.use_request_line_id <> p_ignore_line_id)
      and p_start_at < l.planned_end_at
      and p_end_at > l.planned_start_at
  ) then
    return query
    select
      'OVERLAP_ANY_STATUS'::text,
      v_asset.current_status::text,
      l.asset_id,
      l.use_request_id,
      l.use_request_line_id,
      r.request_code,
      r.project_ref,
      r.usage_location,
      r.status::text,
      l.status::text,
      l.line_seq,
      l.planned_start_at,
      l.planned_end_at,
      l.actual_start_at,
      l.actual_end_at
    from public.asset_use_request_lines l
    join public.asset_use_requests r on r.use_request_id = l.use_request_id
    where l.asset_id = p_asset_id
      and (p_ignore_line_id is null or l.use_request_line_id <> p_ignore_line_id)
      and p_start_at < l.planned_end_at
      and p_end_at > l.planned_start_at
    order by l.planned_start_at, l.line_seq;
    return;
  end if;

  if v_asset.current_status in ('IN_USE', 'IN_USE_WITH_FAULT', 'STANDBY_ON_SITE', 'STOPPED_DOWN', 'UNDER_REPAIR') then
    return query
    select
      'CURRENT_STATUS'::text,
      v_asset.current_status::text,
      v_asset.asset_id,
      null::uuid,
      null::uuid,
      'Trạng thái hiện tại của tài sản'::text,
      null::text,
      null::text,
      v_asset.current_status::text,
      v_asset.current_status::text,
      0,
      p_start_at,
      p_end_at,
      null::timestamptz,
      null::timestamptz;
    return;
  end if;

  return query
  select
    'NO_MATCH_FOUND'::text,
    coalesce(v_asset.current_status::text, 'UNKNOWN'),
    v_asset.asset_id,
    null::uuid,
    null::uuid,
    'Không tìm thấy line chồng thời gian trong DB'::text,
    null::text,
    null::text,
    'NO_MATCH_FOUND'::text,
    'NO_MATCH_FOUND'::text,
    0,
    p_start_at,
    p_end_at,
    null::timestamptz,
    null::timestamptz;
end;
$$;

grant execute on function public.explain_asset_use_schedule_blocker(uuid, timestamptz, timestamptz, uuid) to authenticated;

notify pgrst, 'reload schema';
