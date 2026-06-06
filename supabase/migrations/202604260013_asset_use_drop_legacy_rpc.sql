drop function if exists public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text);
drop function if exists public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text, boolean);
drop function if exists public.add_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text, boolean, timestamptz);

drop function if exists public.update_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, text);
drop function if exists public.update_asset_use_request_line(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, text, timestamptz);

comment on function public.add_asset_use_request_line_v2(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, numeric, numeric, text, boolean, timestamptz)
  is 'Primary Asset Use line creation RPC. Legacy add_asset_use_request_line overloads were removed to avoid stale conflict logic.';

comment on function public.update_asset_use_request_line_v2(uuid, uuid, timestamptz, timestamptz, public.asset_charge_basis, numeric, text, timestamptz)
  is 'Primary Asset Use line update RPC. Legacy update_asset_use_request_line overloads were removed to avoid stale conflict logic.';
