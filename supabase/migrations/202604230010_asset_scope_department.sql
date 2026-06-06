-- Add department-based asset management scope.
-- This completes Role + Scope where scope can be department, group, or individual asset.

alter table public.asset_manager_scopes
  add column if not exists department_id uuid references public.departments(department_id) on delete cascade;

drop index if exists public.asset_manager_scopes_unique_idx;

alter table public.asset_manager_scopes
  drop constraint if exists asset_manager_scopes_scope_type_check,
  drop constraint if exists asset_manager_scopes_scope_target_check;

alter table public.asset_manager_scopes
  add constraint asset_manager_scopes_scope_type_check
  check (scope_type in ('DEPARTMENT', 'GROUP', 'ASSET')),
  add constraint asset_manager_scopes_scope_target_check
  check (
    (scope_type = 'DEPARTMENT' and department_id is not null and asset_group_id is null and asset_id is null)
    or (scope_type = 'GROUP' and asset_group_id is not null and department_id is null and asset_id is null)
    or (scope_type = 'ASSET' and asset_id is not null and department_id is null and asset_group_id is null)
  );

create unique index if not exists asset_manager_scopes_unique_idx
  on public.asset_manager_scopes(
    user_id,
    scope_type,
    coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(asset_group_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(asset_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

create index if not exists asset_manager_scopes_department_idx
  on public.asset_manager_scopes(department_id, is_active);

create or replace function public.current_user_can_access_asset(p_asset_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.current_user_has_role('ADMIN')
    or (
      exists (
        select 1
        from public.asset_manager_scopes s
        join public.assets a on a.asset_id = p_asset_id
        where s.user_id = auth.uid()
          and s.is_active = true
          and s.include_mode = true
          and (
            (s.scope_type = 'ASSET' and s.asset_id = p_asset_id)
            or (
              s.scope_type = 'GROUP'
              and exists (
                select 1
                from public.asset_group_members gm
                where gm.asset_group_id = s.asset_group_id
                  and gm.asset_id = p_asset_id
              )
            )
            or (
              s.scope_type = 'DEPARTMENT'
              and a.department_id = s.department_id
            )
          )
      )
      and not exists (
        select 1
        from public.asset_manager_scopes s
        join public.assets a on a.asset_id = p_asset_id
        where s.user_id = auth.uid()
          and s.is_active = true
          and s.include_mode = false
          and (
            (s.scope_type = 'ASSET' and s.asset_id = p_asset_id)
            or (
              s.scope_type = 'GROUP'
              and exists (
                select 1
                from public.asset_group_members gm
                where gm.asset_group_id = s.asset_group_id
                  and gm.asset_id = p_asset_id
              )
            )
            or (
              s.scope_type = 'DEPARTMENT'
              and a.department_id = s.department_id
            )
          )
      )
    );
$$;

create or replace function public.get_current_user_asset_scope()
returns table (
  asset_id uuid,
  asset_code text,
  asset_name text,
  plate_no text,
  asset_type public.asset_type,
  current_status public.asset_status,
  asset_group_id uuid,
  group_code text,
  group_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.asset_id,
    a.asset_code,
    a.asset_name,
    a.plate_no,
    a.asset_type,
    a.current_status,
    g.asset_group_id,
    g.group_code,
    g.group_name
  from public.assets a
  left join public.asset_group_members gm on gm.asset_id = a.asset_id
  left join public.asset_groups g on g.asset_group_id = gm.asset_group_id
  where a.is_active = true
    and public.current_user_can_access_asset(a.asset_id)
  order by a.asset_code;
$$;

grant execute on function public.current_user_can_access_asset(uuid) to authenticated;
grant execute on function public.get_current_user_asset_scope() to authenticated;

comment on column public.asset_manager_scopes.department_id is 'Department scope: user can manage assets whose assets.department_id matches this department. Individual ASSET exclude scopes can remove exceptions.';
