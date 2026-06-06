create or replace function public.add_asset_use_request_line(
  p_use_request_id uuid,
  p_asset_id uuid,
  p_planned_start_at timestamptz default null,
  p_planned_end_at timestamptz default null,
  p_charge_basis public.asset_charge_basis default 'DAY',
  p_base_rate numeric default 0,
  p_standby_rate numeric default 0,
  p_overtime_rate numeric default 0,
  p_notes text default null,
  p_allow_schedule_overlap boolean default false
)
returns uuid
language sql
security definer
set search_path = public
as $$
  select public.add_asset_use_request_line(
    p_use_request_id => p_use_request_id,
    p_asset_id => p_asset_id,
    p_planned_start_at => p_planned_start_at,
    p_planned_end_at => p_planned_end_at,
    p_charge_basis => p_charge_basis,
    p_base_rate => p_base_rate,
    p_standby_rate => p_standby_rate,
    p_overtime_rate => p_overtime_rate,
    p_notes => p_notes,
    p_allow_schedule_overlap => p_allow_schedule_overlap,
    p_expected_updated_at => null
  );
$$;

grant execute on function public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text, boolean) to authenticated;

notify pgrst, 'reload schema';
