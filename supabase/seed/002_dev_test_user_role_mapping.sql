-- Optional dev helper.
-- Run this after creating these users in Supabase Authentication.
-- Missing auth users are ignored, so the file is safe to run repeatedly.

with desired_users(email_login, full_name, role_code) as (
  values
    ('repair.tech@example.com', 'Ky thuat sua chua', 'REPAIR_TECH'),
    ('warehouse.keeper@example.com', 'Thu kho', 'WAREHOUSE_KEEPER'),
    ('approver.l1@example.com', 'Nguoi duyet chi L1', 'COST_APPROVER_L1'),
    ('approver.l2@example.com', 'Nguoi duyet chi L2', 'COST_APPROVER_L2'),
    ('approver.l3@example.com', 'Nguoi duyet chi L3', 'COST_APPROVER_L3'),
    ('asset.accountant@example.com', 'Ke toan tai san', 'ASSET_ACCOUNTANT'),
    ('accounting@example.com', 'Ke toan', 'ACCOUNTING'),
    ('production.manager@example.com', 'Quan ly san xuat', 'PRODUCTION_MANAGER'),
    ('admin@example.com', 'Admin Dev', 'ADMIN')
),
matched_auth as (
  select
    au.id as user_id,
    au.email as email_login,
    du.full_name,
    du.role_code
  from auth.users au
  join desired_users du on du.email_login = au.email
)
insert into public.user_profiles (
  user_id,
  full_name,
  email_login,
  primary_company_id,
  department_id,
  warehouse_scope,
  is_active
)
select
  ma.user_id,
  ma.full_name,
  ma.email_login,
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000101',
  '[]'::jsonb,
  true
from matched_auth ma
on conflict (user_id) do update
set full_name = excluded.full_name,
    email_login = excluded.email_login,
    primary_company_id = excluded.primary_company_id,
    department_id = excluded.department_id,
    is_active = true,
    updated_at = now();

with desired_users(email_login, role_code) as (
  values
    ('repair.tech@example.com', 'REPAIR_TECH'),
    ('warehouse.keeper@example.com', 'WAREHOUSE_KEEPER'),
    ('approver.l1@example.com', 'COST_APPROVER_L1'),
    ('approver.l2@example.com', 'COST_APPROVER_L2'),
    ('approver.l3@example.com', 'COST_APPROVER_L3'),
    ('asset.accountant@example.com', 'ASSET_ACCOUNTANT'),
    ('accounting@example.com', 'ACCOUNTING'),
    ('production.manager@example.com', 'PRODUCTION_MANAGER'),
    ('admin@example.com', 'ADMIN')
)
insert into public.user_profile_roles (user_id, role_code)
select au.id, du.role_code
from auth.users au
join desired_users du on du.email_login = au.email
on conflict (user_id, role_code) do nothing;
