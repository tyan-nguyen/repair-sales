begin;

insert into public.roles (role_code, role_name, description, is_active)
values
  ('PURCHASE_STAFF', 'KTMH', 'Đặt hàng, chốt PO và làm việc với nhà cung cấp.', true),
  ('SALES_STAFF', 'Bán hàng', 'Tạo đơn bán và phối hợp kho xuất hàng.', true)
on conflict (role_code) do update
set
  role_name = excluded.role_name,
  description = excluded.description,
  is_active = true;

insert into public.user_profile_roles (user_id, role_code)
select upr.user_id, 'PURCHASE_STAFF'
from public.user_profile_roles upr
where upr.role_code = 'PURCHASING'
  and not exists (
    select 1
    from public.user_profile_roles existed
    where existed.user_id = upr.user_id
      and existed.role_code = 'PURCHASE_STAFF'
  );

insert into public.user_profile_roles (user_id, role_code)
select upr.user_id, 'SALES_STAFF'
from public.user_profile_roles upr
where upr.role_code = 'SALES'
  and not exists (
    select 1
    from public.user_profile_roles existed
    where existed.user_id = upr.user_id
      and existed.role_code = 'SALES_STAFF'
  );

delete from public.user_profile_roles
where role_code in ('PURCHASING', 'SALES');

insert into public.user_role_domain_scopes (user_id, role_code, department_id, warehouse_id, is_global_scope, is_active)
select scope.user_id, 'PURCHASE_STAFF', scope.department_id, scope.warehouse_id, scope.is_global_scope, scope.is_active
from public.user_role_domain_scopes scope
where scope.role_code = 'PURCHASING'
  and not exists (
    select 1
    from public.user_role_domain_scopes existed
    where existed.user_id = scope.user_id
      and existed.role_code = 'PURCHASE_STAFF'
      and existed.department_id is not distinct from scope.department_id
      and existed.warehouse_id is not distinct from scope.warehouse_id
      and existed.is_global_scope = scope.is_global_scope
      and existed.is_active = scope.is_active
  );

insert into public.user_role_domain_scopes (user_id, role_code, department_id, warehouse_id, is_global_scope, is_active)
select scope.user_id, 'SALES_STAFF', scope.department_id, scope.warehouse_id, scope.is_global_scope, scope.is_active
from public.user_role_domain_scopes scope
where scope.role_code = 'SALES'
  and not exists (
    select 1
    from public.user_role_domain_scopes existed
    where existed.user_id = scope.user_id
      and existed.role_code = 'SALES_STAFF'
      and existed.department_id is not distinct from scope.department_id
      and existed.warehouse_id is not distinct from scope.warehouse_id
      and existed.is_global_scope = scope.is_global_scope
      and existed.is_active = scope.is_active
  );

delete from public.user_role_domain_scopes
where role_code in ('PURCHASING', 'SALES');

update public.roles
set is_active = false
where role_code in ('PURCHASING', 'SALES');

commit;
