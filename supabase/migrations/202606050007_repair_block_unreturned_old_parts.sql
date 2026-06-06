-- ĐÃ HỦY khóa "nợ xác = 0 mới hoàn tất": thu hồi chuyển sang nhánh riêng, KHÔNG chặn phiếu.
-- File này giờ định nghĩa lại hàm về bản KHÔNG khóa (an toàn để chạy db push dù trước đó đã chạy hay chưa).

create or replace function public.submit_repair_for_acceptance(p_repair_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_repair public.repair_requests%rowtype;
begin
  update public.repair_requests
  set status = 'WAITING_FINAL_ACCEPTANCE'
  where repair_id = p_repair_id
    and status not in ('COMPLETED', 'CANCELLED', 'WAITING_FINAL_ACCEPTANCE')
  returning * into v_repair;

  if v_repair.repair_id is null then
    raise exception 'Phiếu sửa không ở trạng thái có thể gửi nghiệm thu.';
  end if;

  update public.asset_usage_downtime_logs
  set ended_at = now()
  where repair_request_id = p_repair_id
    and ended_at is null;

  if v_repair.asset_id is not null then
    update public.assets
    set current_status = 'NORMAL'
    where asset_id = v_repair.asset_id;
  end if;

  return v_repair.repair_id;
end;
$$;

grant execute on function public.submit_repair_for_acceptance(uuid) to authenticated;
