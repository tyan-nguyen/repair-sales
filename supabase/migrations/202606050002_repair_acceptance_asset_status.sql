-- Điều chỉnh: đội sửa hoàn tất là tài sản về vận hành ngay (NORMAL), không chờ nghiệm thu.
-- (Tài sản có thể được sửa ngay tại công trường và cho chạy lại liền.)
-- Phiếu vẫn ở "Chờ nghiệm thu" để người đề xuất xác nhận + đánh giá.
-- Nghiệm thu Đạt -> đóng phiếu (tài sản đã NORMAL từ trước). Không đạt -> phiếu quay lại Đang sửa, tài sản về UNDER_REPAIR.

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

  -- Đội sửa đã xong phần kỹ thuật -> tài sản vận hành lại ngay.
  if v_repair.asset_id is not null then
    update public.assets
    set current_status = 'NORMAL'
    where asset_id = v_repair.asset_id;
  end if;

  return v_repair.repair_id;
end;
$$;

grant execute on function public.submit_repair_for_acceptance(uuid) to authenticated;

create or replace function public.confirm_repair_acceptance(
  p_repair_id uuid,
  p_result text,
  p_rating integer default null,
  p_condition text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_repair public.repair_requests%rowtype;
  v_is_privileged boolean;
begin
  select * into v_repair from public.repair_requests where repair_id = p_repair_id;
  if v_repair.repair_id is null then
    raise exception 'Không tìm thấy phiếu sửa.';
  end if;
  if v_repair.status <> 'WAITING_FINAL_ACCEPTANCE' then
    raise exception 'Phiếu sửa không ở trạng thái chờ nghiệm thu.';
  end if;

  select exists (
    select 1 from public.user_profile_roles upr
    where upr.user_id = auth.uid() and upr.role_code in ('ADMIN', 'ASSET_MANAGER')
  ) into v_is_privileged;

  if not (v_is_privileged or v_repair.reported_by = auth.uid()) then
    raise exception 'Chỉ người đề xuất phiếu hoặc QLTS/Admin mới được nghiệm thu.';
  end if;

  if p_result not in ('PASS', 'FAIL') then
    raise exception 'Kết quả nghiệm thu không hợp lệ.';
  end if;
  if p_rating is not null and (p_rating < 1 or p_rating > 5) then
    raise exception 'Điểm đánh giá phải từ 1 đến 5.';
  end if;

  if p_result = 'PASS' then
    update public.repair_requests
    set status = 'COMPLETED',
        final_accept_result = 'PASS',
        final_accept_rating = p_rating,
        final_accept_condition = p_condition,
        final_accept_notes = p_notes,
        final_accepted_by = auth.uid(),
        final_accepted_at = now()
    where repair_id = p_repair_id;
    -- Tài sản đã về NORMAL từ lúc đội sửa hoàn tất, không cần đổi lại.
  else
    update public.repair_requests
    set status = 'IN_PROGRESS',
        final_accept_result = 'FAIL',
        final_accept_rating = p_rating,
        final_accept_condition = p_condition,
        final_accept_notes = p_notes,
        final_accepted_by = auth.uid(),
        final_accepted_at = now()
    where repair_id = p_repair_id;
    -- Không đạt -> quay lại đang sửa.
    if v_repair.asset_id is not null then
      update public.assets
      set current_status = 'UNDER_REPAIR'
      where asset_id = v_repair.asset_id;
    end if;
  end if;

  return p_repair_id;
end;
$$;

grant execute on function public.confirm_repair_acceptance(uuid, text, integer, text, text) to authenticated;
