alter table public.warehouses
  add column if not exists department_id uuid references public.departments(department_id) on delete set null;

create index if not exists warehouses_department_id_idx
  on public.warehouses(department_id, is_active);

create table if not exists public.user_role_domain_scopes (
  scope_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(user_id) on delete cascade,
  role_code text not null references public.roles(role_code) on delete restrict,
  department_id uuid references public.departments(department_id) on delete cascade,
  warehouse_id uuid references public.warehouses(warehouse_id) on delete cascade,
  is_global_scope boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_role_domain_scopes_scope_shape_check check (
    (is_global_scope = true and department_id is null and warehouse_id is null)
    or
    (is_global_scope = false and department_id is not null)
  )
);

create unique index if not exists user_role_domain_scopes_unique_idx
  on public.user_role_domain_scopes(
    user_id,
    role_code,
    is_global_scope,
    coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(warehouse_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

create index if not exists user_role_domain_scopes_user_idx
  on public.user_role_domain_scopes(user_id, is_active);

create index if not exists user_role_domain_scopes_role_idx
  on public.user_role_domain_scopes(role_code, is_active);

create index if not exists user_role_domain_scopes_department_idx
  on public.user_role_domain_scopes(department_id, is_active);

create index if not exists user_role_domain_scopes_warehouse_idx
  on public.user_role_domain_scopes(warehouse_id, is_active);

create or replace function public.validate_user_role_domain_scope()
returns trigger
language plpgsql
as $$
declare
  v_warehouse_department uuid;
begin
  if new.is_global_scope then
    new.department_id := null;
    new.warehouse_id := null;
    return new;
  end if;

  if new.department_id is null then
    raise exception 'department_id is required when scope is not global';
  end if;

  if new.warehouse_id is not null then
    select department_id
      into v_warehouse_department
    from public.warehouses
    where warehouse_id = new.warehouse_id;

    if not found then
      raise exception 'warehouse_id % does not exist', new.warehouse_id;
    end if;

    if v_warehouse_department is not null and v_warehouse_department <> new.department_id then
      raise exception 'warehouse_id % does not belong to department_id %', new.warehouse_id, new.department_id;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists user_role_domain_scopes_validate on public.user_role_domain_scopes;
create trigger user_role_domain_scopes_validate
before insert or update on public.user_role_domain_scopes
for each row
execute function public.validate_user_role_domain_scope();

drop trigger if exists user_role_domain_scopes_set_updated_at on public.user_role_domain_scopes;
create trigger user_role_domain_scopes_set_updated_at
before update on public.user_role_domain_scopes
for each row
execute function public.set_updated_at();

grant select, insert, update on table public.user_role_domain_scopes to authenticated;

alter table public.user_role_domain_scopes enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'user_role_domain_scopes'
      and policyname = 'dev authenticated all user_role_domain_scopes'
  ) then
    create policy "dev authenticated all user_role_domain_scopes"
      on public.user_role_domain_scopes
      for all
      to authenticated
      using (true)
      with check (true);
  end if;
end $$;

comment on column public.warehouses.department_id is 'Lĩnh vực / bộ phận vận hành chính của kho.';
comment on table public.user_role_domain_scopes is 'Admin assigns app roles to operating domains (departments) and optional warehouses. Global roles keep is_global_scope=true.';
