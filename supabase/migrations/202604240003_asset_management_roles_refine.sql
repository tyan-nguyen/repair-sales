alter table public.assets
  add column if not exists actual_manager_name text,
  add column if not exists primary_operator_name text;

update public.assets asset
set actual_manager_name = coalesce(
  asset.actual_manager_name,
  nullif(trim(coalesce(profile.full_name, profile.email_login)), '')
)
from public.user_profiles profile
where asset.owner_user_id = profile.user_id
  and asset.actual_manager_name is null;

comment on column public.assets.actual_manager_name is 'Actual real-world manager of the asset. Not required to be a software user.';
comment on column public.assets.primary_operator_name is 'Primary operator or day-to-day user of the asset. Not required to be a software user.';

notify pgrst, 'reload schema';
