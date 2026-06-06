-- Tái dùng cờ có sẵn "Lắp trên tài sản" (item_master.need_asset_install_tracking) làm điều kiện
-- "phải thu xác khi thay" — thay cho cột old_part_policy mới (để trơ, không dùng) nhằm tránh config trùng.

create or replace function public.repair_outstanding_old_parts(p_repair_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  with required as (
    select coalesce(sum(rpr.qty_issued), 0) as qty
    from public.repair_part_requests rpr
    join public.item_master im on im.item_id = rpr.item_id
    where rpr.repair_id = p_repair_id
      and im.need_asset_install_tracking = true
  ),
  returned as (
    select coalesce(sum(rre.qty_returned), 0) as qty
    from public.repair_part_return_events rre
    where rre.repair_id = p_repair_id
  )
  select greatest((select qty from required) - (select qty from returned), 0);
$$;

grant execute on function public.repair_outstanding_old_parts(uuid) to authenticated;
