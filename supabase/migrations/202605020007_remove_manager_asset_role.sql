begin;

insert into public.roles (role_code, role_name, description, is_active)
values (
  'ASSET_MANAGER',
  'Quản lý tài sản',
  'Thao tác sử dụng, điều động, thu hồi, báo hư và lập đề xuất sửa chữa trong phạm vi tài sản được giao.',
  true
)
on conflict (role_code) do update
set
  role_name = excluded.role_name,
  description = excluded.description,
  is_active = true;

insert into public.user_profile_roles (user_id, role_code)
select upr.user_id, 'ASSET_MANAGER'
from public.user_profile_roles upr
where upr.role_code = 'MANAGER_ASSET'
  and not exists (
    select 1
    from public.user_profile_roles existed
    where existed.user_id = upr.user_id
      and existed.role_code = 'ASSET_MANAGER'
  );

delete from public.user_profile_roles
where role_code = 'MANAGER_ASSET';

insert into public.user_role_domain_scopes (user_id, role_code, department_id, warehouse_id, is_global_scope, is_active)
select scope.user_id, 'ASSET_MANAGER', scope.department_id, scope.warehouse_id, scope.is_global_scope, scope.is_active
from public.user_role_domain_scopes scope
where scope.role_code = 'MANAGER_ASSET'
  and not exists (
    select 1
    from public.user_role_domain_scopes existed
    where existed.user_id = scope.user_id
      and existed.role_code = 'ASSET_MANAGER'
      and existed.department_id is not distinct from scope.department_id
      and existed.warehouse_id is not distinct from scope.warehouse_id
      and existed.is_global_scope = scope.is_global_scope
      and existed.is_active = scope.is_active
  );

delete from public.user_role_domain_scopes
where role_code = 'MANAGER_ASSET';

update public.roles
set is_active = false
where role_code = 'MANAGER_ASSET';

commit;
