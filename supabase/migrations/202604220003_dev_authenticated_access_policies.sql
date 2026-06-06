-- Development access policies for authenticated users.
-- This keeps the app testable before detailed RLS is designed.
-- Do not treat this as production permission hardening.

grant usage on schema public to authenticated;

grant select, insert, update on
  public.companies,
  public.departments,
  public.roles,
  public.user_profiles,
  public.user_profile_roles,
  public.warehouses,
  public.user_warehouse_scopes,
  public.locations,
  public.item_groups,
  public.uoms,
  public.item_master,
  public.uom_conversions,
  public.vendors,
  public.customers,
  public.assets,
  public.asset_positions,
  public.asset_position_allowed_item_groups,
  public.cost_types,
  public.approval_policies,
  public.document_sequences,
  public.stock_balances,
  public.stock_transactions,
  public.repair_requests,
  public.repair_diagnoses,
  public.repair_plans,
  public.repair_part_requests,
  public.reservations,
  public.cost_requests
to authenticated;

grant execute on function public.next_document_code(uuid, text) to authenticated;
grant execute on function public.receive_quantity_stock(uuid, uuid, uuid, uuid, numeric, numeric, text) to authenticated;
grant execute on function public.reserve_repair_stock(uuid, numeric, timestamptz) to authenticated;
grant execute on function public.issue_repair_stock(uuid, numeric) to authenticated;
grant execute on function public.create_repair_request(uuid, uuid, uuid, text, text, numeric) to authenticated;
grant execute on function public.create_cost_request_from_repair(uuid, text, numeric, uuid, text) to authenticated;

alter table public.companies enable row level security;
alter table public.departments enable row level security;
alter table public.roles enable row level security;
alter table public.user_profiles enable row level security;
alter table public.user_profile_roles enable row level security;
alter table public.warehouses enable row level security;
alter table public.user_warehouse_scopes enable row level security;
alter table public.locations enable row level security;
alter table public.item_groups enable row level security;
alter table public.uoms enable row level security;
alter table public.item_master enable row level security;
alter table public.uom_conversions enable row level security;
alter table public.vendors enable row level security;
alter table public.customers enable row level security;
alter table public.assets enable row level security;
alter table public.asset_positions enable row level security;
alter table public.asset_position_allowed_item_groups enable row level security;
alter table public.cost_types enable row level security;
alter table public.approval_policies enable row level security;
alter table public.document_sequences enable row level security;
alter table public.stock_balances enable row level security;
alter table public.stock_transactions enable row level security;
alter table public.repair_requests enable row level security;
alter table public.repair_diagnoses enable row level security;
alter table public.repair_plans enable row level security;
alter table public.repair_part_requests enable row level security;
alter table public.reservations enable row level security;
alter table public.cost_requests enable row level security;

create policy "dev authenticated all companies" on public.companies for all to authenticated using (true) with check (true);
create policy "dev authenticated all departments" on public.departments for all to authenticated using (true) with check (true);
create policy "dev authenticated all roles" on public.roles for all to authenticated using (true) with check (true);
create policy "dev authenticated all user_profiles" on public.user_profiles for all to authenticated using (true) with check (true);
create policy "dev authenticated all user_profile_roles" on public.user_profile_roles for all to authenticated using (true) with check (true);
create policy "dev authenticated all warehouses" on public.warehouses for all to authenticated using (true) with check (true);
create policy "dev authenticated all user_warehouse_scopes" on public.user_warehouse_scopes for all to authenticated using (true) with check (true);
create policy "dev authenticated all locations" on public.locations for all to authenticated using (true) with check (true);
create policy "dev authenticated all item_groups" on public.item_groups for all to authenticated using (true) with check (true);
create policy "dev authenticated all uoms" on public.uoms for all to authenticated using (true) with check (true);
create policy "dev authenticated all item_master" on public.item_master for all to authenticated using (true) with check (true);
create policy "dev authenticated all uom_conversions" on public.uom_conversions for all to authenticated using (true) with check (true);
create policy "dev authenticated all vendors" on public.vendors for all to authenticated using (true) with check (true);
create policy "dev authenticated all customers" on public.customers for all to authenticated using (true) with check (true);
create policy "dev authenticated all assets" on public.assets for all to authenticated using (true) with check (true);
create policy "dev authenticated all asset_positions" on public.asset_positions for all to authenticated using (true) with check (true);
create policy "dev authenticated all asset_position_allowed_item_groups" on public.asset_position_allowed_item_groups for all to authenticated using (true) with check (true);
create policy "dev authenticated all cost_types" on public.cost_types for all to authenticated using (true) with check (true);
create policy "dev authenticated all approval_policies" on public.approval_policies for all to authenticated using (true) with check (true);
create policy "dev authenticated all document_sequences" on public.document_sequences for all to authenticated using (true) with check (true);
create policy "dev authenticated all stock_balances" on public.stock_balances for all to authenticated using (true) with check (true);
create policy "dev authenticated all stock_transactions" on public.stock_transactions for all to authenticated using (true) with check (true);
create policy "dev authenticated all repair_requests" on public.repair_requests for all to authenticated using (true) with check (true);
create policy "dev authenticated all repair_diagnoses" on public.repair_diagnoses for all to authenticated using (true) with check (true);
create policy "dev authenticated all repair_plans" on public.repair_plans for all to authenticated using (true) with check (true);
create policy "dev authenticated all repair_part_requests" on public.repair_part_requests for all to authenticated using (true) with check (true);
create policy "dev authenticated all reservations" on public.reservations for all to authenticated using (true) with check (true);
create policy "dev authenticated all cost_requests" on public.cost_requests for all to authenticated using (true) with check (true);
