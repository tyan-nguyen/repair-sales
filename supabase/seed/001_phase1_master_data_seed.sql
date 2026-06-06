-- Phase 1 seed data for local/dev.
-- This file avoids transaction/business tables and only seeds master/config data.

insert into public.companies (company_id, company_code, company_name, is_active)
values
  ('00000000-0000-0000-0000-000000000001', 'NT', 'Cong ty Noi That NT', true)
on conflict (company_code) do nothing;

insert into public.departments (department_id, company_id, department_code, department_name, is_active)
values
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'Bo phan sua chua', true),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000001', 'WAREHOUSE', 'Bo phan kho', true),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000001', 'SALES', 'Bo phan ban hang', true),
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000000001', 'ADMIN', 'Quan tri he thong', true)
on conflict (company_id, department_code) do nothing;

insert into public.roles (role_code, role_name, description, is_active)
values
  ('REQUESTER_REPAIR', 'Nguoi bao hu', 'Tao phieu su co sua chua.', true),
  ('MANAGER_ASSET', 'Quan ly tai san', 'Xac nhan va theo doi tai san/xe.', true),
  ('REPAIR_TECH', 'Ky thuat sua chua', 'Chan doan va de xuat phuong an sua chua.', true),
  ('REPAIR_MANAGER', 'Quan ly sua chua', 'Quan ly ho so va dieu phoi sua chua.', true),
  ('WAREHOUSE_KEEPER', 'Thu kho', 'Thao tac kho trong pham vi duoc cap.', true),
  ('PURCHASING', 'Mua hang', 'Tao va theo doi mua hang.', true),
  ('SALES', 'Ban hang', 'Tao va theo doi don ban.', true),
  ('COST_APPROVER_L1', 'Duyet chi cap 1', 'Duyet chi cap 1 theo chinh sach.', true),
  ('COST_APPROVER_L2', 'Duyet chi cap 2', 'Duyet chi cap 2 theo chinh sach.', true),
  ('COST_APPROVER_L3', 'Duyet chi cap 3', 'Duyet chi cap 3 theo chinh sach.', true),
  ('ADMIN', 'Quan tri vien', 'Cau hinh master data va xu ly ngoai le.', true)
on conflict (role_code) do nothing;

insert into public.warehouses (warehouse_id, company_id, warehouse_code, warehouse_name, warehouse_type, is_active)
values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000001', 'WH_MAIN', 'Kho tong', 'MAIN', true),
  ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000001', 'WH_REPAIR', 'Kho xuong sua chua', 'REPAIR', true),
  ('00000000-0000-0000-0000-000000000203', '00000000-0000-0000-0000-000000000001', 'WH_STORE', 'Kho cua hang', 'STORE', true),
  ('00000000-0000-0000-0000-000000000204', '00000000-0000-0000-0000-000000000001', 'WH_TRANSIT', 'Kho hang dang di duong', 'TRANSIT', true)
on conflict (company_id, warehouse_code) do nothing;

insert into public.locations (location_id, warehouse_id, parent_location_id, location_code, location_name, location_type, is_active)
values
  ('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-000000000201', null, 'MAIN_SHELF_A', 'Ke A kho tong', 'SHELF', true),
  ('00000000-0000-0000-0000-000000000302', '00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000301', 'MAIN_BIN_A01', 'O A01 kho tong', 'BIN', true),
  ('00000000-0000-0000-0000-000000000303', '00000000-0000-0000-0000-000000000202', null, 'REPAIR_HOLD', 'Khu cho sua chua', 'HOLD_REPAIR', true),
  ('00000000-0000-0000-0000-000000000304', '00000000-0000-0000-0000-000000000203', null, 'STORE_HOLD', 'Khu cho ban hang', 'HOLD_SALES', true),
  ('00000000-0000-0000-0000-000000000305', '00000000-0000-0000-0000-000000000204', null, 'TRANSIT_DEFAULT', 'Vi tri transit mac dinh', 'TRANSIT', true),
  ('00000000-0000-0000-0000-000000000306', '00000000-0000-0000-0000-000000000202', null, 'RECOVERY_AREA', 'Khu thu hoi', 'RECOVERY', true)
on conflict (warehouse_id, location_code) do nothing;

insert into public.uoms (uom_id, uom_code, uom_name, is_active)
values
  ('00000000-0000-0000-0000-000000000401', 'PCS', 'Cai', true),
  ('00000000-0000-0000-0000-000000000402', 'SET', 'Bo', true),
  ('00000000-0000-0000-0000-000000000403', 'L', 'Lit', true),
  ('00000000-0000-0000-0000-000000000404', 'HOUR', 'Gio cong', true)
on conflict (uom_code) do nothing;

insert into public.item_groups (item_group_id, item_group_code, item_group_name, parent_group_id, is_active)
values
  ('00000000-0000-0000-0000-000000000501', 'PARTS', 'Phu tung', null, true),
  ('00000000-0000-0000-0000-000000000502', 'TIRES', 'Lop xe', '00000000-0000-0000-0000-000000000501', true),
  ('00000000-0000-0000-0000-000000000503', 'BATTERY', 'Binh dien', '00000000-0000-0000-0000-000000000501', true),
  ('00000000-0000-0000-0000-000000000504', 'FLUIDS', 'Dau nhot va dung dich', '00000000-0000-0000-0000-000000000501', true),
  ('00000000-0000-0000-0000-000000000505', 'SERVICES', 'Dich vu', null, true)
on conflict (item_group_code) do nothing;

insert into public.item_master (
  item_id,
  item_code,
  item_name,
  item_group_id,
  manage_method,
  can_sell,
  can_use_for_repair,
  allow_direct_use_from_vendor,
  has_recovery,
  recovery_method,
  primary_uom_id,
  handling_uom_id,
  need_location_control,
  need_asset_install_tracking,
  is_active
)
values
  (
    '00000000-0000-0000-0000-000000000601',
    'TIRE_900R20',
    'Lop xe 900R20',
    '00000000-0000-0000-0000-000000000502',
    'SERIAL',
    true,
    true,
    false,
    true,
    'DETAIL',
    '00000000-0000-0000-0000-000000000401',
    '00000000-0000-0000-0000-000000000401',
    true,
    true,
    true
  ),
  (
    '00000000-0000-0000-0000-000000000602',
    'ENGINE_OIL_15W40',
    'Dau dong co 15W40',
    '00000000-0000-0000-0000-000000000504',
    'QUANTITY',
    true,
    true,
    true,
    false,
    'NONE',
    '00000000-0000-0000-0000-000000000403',
    '00000000-0000-0000-0000-000000000403',
    true,
    false,
    true
  ),
  (
    '00000000-0000-0000-0000-000000000603',
    'OUTSIDE_REPAIR_SERVICE',
    'Dich vu sua chua ngoai',
    '00000000-0000-0000-0000-000000000505',
    'SERVICE',
    false,
    true,
    true,
    false,
    'NONE',
    '00000000-0000-0000-0000-000000000404',
    '00000000-0000-0000-0000-000000000404',
    false,
    false,
    true
  )
on conflict (item_code) do nothing;

insert into public.uom_conversions (conversion_id, item_id, from_uom_id, to_uom_id, factor, is_active)
values
  ('00000000-0000-0000-0000-000000000701', '00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-000000000402', '00000000-0000-0000-0000-000000000401', 4, true)
on conflict (item_id, from_uom_id, to_uom_id) do nothing;

insert into public.vendors (vendor_id, vendor_code, vendor_name, contact_name, phone, email, address, is_active)
values
  ('00000000-0000-0000-0000-000000000801', 'VENDOR_TIRE', 'Nha cung cap lop xe', 'Lien he NCC lop', '0900000001', 'vendor.tire@example.com', 'Dia chi NCC lop', true),
  ('00000000-0000-0000-0000-000000000802', 'VENDOR_SERVICE', 'Nha cung cap dich vu sua chua', 'Lien he NCC dich vu', '0900000002', 'vendor.service@example.com', 'Dia chi NCC dich vu', true)
on conflict (vendor_code) do nothing;

insert into public.customers (customer_id, customer_code, customer_name, contact_name, phone, email, address, is_active)
values
  ('00000000-0000-0000-0000-000000000901', 'CUSTOMER_RETAIL', 'Khach le phu tung', 'Lien he khach le', '0910000001', 'customer.retail@example.com', 'Dia chi khach le', true)
on conflict (customer_code) do nothing;

insert into public.assets (asset_id, company_id, department_id, asset_code, asset_name, plate_no, asset_type, current_status, is_active)
values
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000101', 'TRUCK_001', 'Xe tai 001', '51C-00001', 'VEHICLE', 'NORMAL', true)
on conflict (company_id, asset_code) do nothing;

insert into public.asset_positions (position_id, asset_type, position_code, position_name, is_active)
values
  ('00000000-0000-0000-0000-000000001101', 'VEHICLE', 'FRONT_LEFT_TIRE', 'Lop truoc trai', true),
  ('00000000-0000-0000-0000-000000001102', 'VEHICLE', 'FRONT_RIGHT_TIRE', 'Lop truoc phai', true),
  ('00000000-0000-0000-0000-000000001103', 'VEHICLE', 'BATTERY_SLOT', 'Vi tri binh dien', true)
on conflict (asset_type, position_code) do nothing;

insert into public.asset_position_allowed_item_groups (position_id, item_group_id)
values
  ('00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000502'),
  ('00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000502'),
  ('00000000-0000-0000-0000-000000001103', '00000000-0000-0000-0000-000000000503')
on conflict (position_id, item_group_id) do nothing;

insert into public.cost_types (cost_type_code, cost_type_name, description, is_active)
values
  ('PART_PURCHASE', 'Mua phu tung', 'Chi phi mua phu tung cho sua chua hoac kho.', true),
  ('OUTSIDE_SERVICE', 'Thue dich vu ngoai', 'Chi phi thue dich vu sua chua ben ngoai.', true),
  ('OTHER_REPAIR_COST', 'Chi phi sua chua khac', 'Chi phi khac phat sinh tu ho so sua chua.', true)
on conflict (cost_type_code) do nothing;

insert into public.approval_policies (
  approval_policy_id,
  company_id,
  source_module,
  cost_type_code,
  min_amount,
  max_amount,
  approval_level,
  approver_role_code,
  is_active,
  effective_from,
  effective_to
)
values
  ('00000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'PART_PURCHASE', 0, 5000000, 1, 'COST_APPROVER_L1', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001202', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'PART_PURCHASE', 5000000.01, 20000000, 2, 'COST_APPROVER_L2', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001203', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'PART_PURCHASE', 20000000.01, 999999999999.99, 3, 'COST_APPROVER_L3', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001204', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OUTSIDE_SERVICE', 0, 10000000, 1, 'COST_APPROVER_L1', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001205', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OTHER_REPAIR_COST', 0, 5000000, 1, 'COST_APPROVER_L1', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001206', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OTHER_REPAIR_COST', 5000000.01, 20000000, 2, 'COST_APPROVER_L2', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001207', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OTHER_REPAIR_COST', 20000000.01, null, 3, 'COST_APPROVER_L3', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001208', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OUTSIDE_SERVICE', 10000000.01, 30000000, 2, 'COST_APPROVER_L2', true, '2026-01-01', null),
  ('00000000-0000-0000-0000-000000001209', '00000000-0000-0000-0000-000000000001', 'REPAIR', 'OUTSIDE_SERVICE', 30000000.01, null, 3, 'COST_APPROVER_L3', true, '2026-01-01', null)
on conflict (
  company_id,
  source_module,
  cost_type_code,
  min_amount,
  max_amount,
  approval_level,
  effective_from
) do nothing;

insert into public.document_sequences (document_sequence_id, company_id, doc_prefix, year_no, current_no, updated_at)
values
  ('00000000-0000-0000-0000-000000001301', '00000000-0000-0000-0000-000000000001', 'SC', 2026, 0, now()),
  ('00000000-0000-0000-0000-000000001302', '00000000-0000-0000-0000-000000000001', 'DC', 2026, 0, now()),
  ('00000000-0000-0000-0000-000000001303', '00000000-0000-0000-0000-000000000001', 'DB', 2026, 0, now()),
  ('00000000-0000-0000-0000-000000001304', '00000000-0000-0000-0000-000000000001', 'PN', 2026, 0, now()),
  ('00000000-0000-0000-0000-000000001305', '00000000-0000-0000-0000-000000000001', 'CK', 2026, 0, now())
on conflict (company_id, doc_prefix, year_no) do nothing;

insert into public.user_profiles (
  user_id,
  full_name,
  email_login,
  phone,
  primary_company_id,
  department_id,
  warehouse_scope,
  is_active
)
select
  au.id,
  coalesce(au.raw_user_meta_data ->> 'full_name', 'Admin Dev'),
  au.email,
  null,
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000104',
  jsonb_build_array('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000204'),
  true
from auth.users au
where au.email = 'admin@example.com'
on conflict (user_id) do nothing;

insert into public.user_profile_roles (user_id, role_code)
select up.user_id, 'ADMIN'
from public.user_profiles up
where up.email_login = 'admin@example.com'
on conflict (user_id, role_code) do nothing;

insert into public.user_warehouse_scopes (user_id, warehouse_id)
select up.user_id, w.warehouse_id
from public.user_profiles up
cross join public.warehouses w
where up.email_login = 'admin@example.com'
  and w.warehouse_code in ('WH_MAIN', 'WH_REPAIR', 'WH_TRANSIT')
on conflict (user_id, warehouse_id) do nothing;
