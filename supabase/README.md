# Supabase

Supabase Auth is used through `@supabase/ssr`.

## Phase 1 schema foundation

Creates master/config foundation for:

- organization and user profiles: `companies`, `departments`, `roles`, `user_profiles`, role/scope junction tables
- warehouse/location master: `warehouses`, `locations`
- item master data: `item_groups`, `uoms`, `item_master`, `uom_conversions`
- partners: `vendors`, `customers`
- assets: `assets`, `asset_positions`, `asset_position_allowed_item_groups`
- approval config: `cost_types`, `approval_policies`
- document numbering: `document_sequences`

Migration:

- `migrations/202604220001_phase1_master_data_foundation.sql`

Seed:

- `seed/001_phase1_master_data_seed.sql`
- `seed.sql`

Run local reset with seed:

```bash
supabase start
supabase db reset
```

Apply to a linked dev project:

```bash
supabase db push
```

Then run the seed file through Supabase SQL Editor or `psql`:

```bash
psql "$SUPABASE_DB_URL" -f supabase/seed/001_phase1_master_data_seed.sql
```

## Scope guard

Phase 1 creates only master/config foundation tables. It intentionally does not create:

- `stock_balances`
- `stock_transactions`
- `serial_records`
- `reservations`
- `repair_requests`
- `sales_orders`
- `purchase_orders`
- approval runtime logs

## Vertical Slice 1

Migration:

- `migrations/202604220002_vertical_slice1_quantity_repair_cost.sql`

Creates only the tables and RPCs needed for:

- quantity stock receipt
- quantity stock inquiry
- repair request basic flow
- repair part request reserve/issue for `QUANTITY` items
- basic cost request from repair

It intentionally does not create or implement:

- serial records or serial install/remove
- sales orders or issue to sales
- transfer
- warranty/recovery detail
- approval runtime flow

## Current limitations

- RLS policies are not detailed yet.
- Inventory core is only implemented as a narrow `QUANTITY` vertical slice.
- Seeds are idempotent where practical.
- `user_profiles` seed is soft: it only creates a profile for `admin@example.com` if that Auth user already exists.

## Repair cost approval runtime

Migration:

- `migrations/202604230007_cost_approval_runtime.sql`

Creates only the runtime needed for repair `cost_requests`:

- `cost_approval_steps`
- `cost_approval_logs`
- RPC `submit_cost_request`
- RPC `act_on_cost_approval_step`
- role helper RPCs for the UI
- partial unique indexes so each repair issue has only one current diagnosis and one selected plan

It intentionally does not implement:

- sales approval
- purchase approval
- full production RLS
- serial, transfer, warranty, or outside repair runtime

Run the migration in Supabase SQL Editor after the previous repair migrations:

```bash
pbcopy < supabase/migrations/202604230007_cost_approval_runtime.sql
```

Then paste into SQL Editor and click Run.

## Dev users for multi-account approval testing

Create these users manually in Supabase Authentication first:

- `repair.tech@example.com`
- `warehouse.keeper@example.com`
- `approver.l1@example.com`
- `approver.l2@example.com`
- `approver.l3@example.com`
- `admin@example.com`

After creating the Auth users, map profiles and roles with:

```bash
pbcopy < supabase/seed/002_dev_test_user_role_mapping.sql
```

Paste into SQL Editor and click Run. The mapping seed is soft: missing Auth users are ignored, and existing profiles/roles are reused.
