alter table public.item_master
add column if not exists identity_mode_default text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'item_master_identity_mode_default_check'
  ) then
    alter table public.item_master
    add constraint item_master_identity_mode_default_check
    check (
      identity_mode_default is null
      or identity_mode_default in ('QR', 'SERIAL', 'QR_AND_SERIAL')
    );
  end if;
end $$;

update public.item_master
set identity_mode_default =
  case
    when manage_method = 'SERVICE' then null
    when coalesce(tracking_mode_default, 'QTY') <> 'UNIT_TRACKED' then null
    when coalesce(allow_qr_print, false) then 'QR_AND_SERIAL'
    else 'SERIAL'
  end
where identity_mode_default is null;
