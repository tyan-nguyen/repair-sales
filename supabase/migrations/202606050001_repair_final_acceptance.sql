-- Nghiệm thu sau sửa chữa: người đề xuất (hoặc QLTS/Admin) xác nhận + đánh giá khi nhận tài sản về.
-- Khép vòng trạng thái: nghiệm thu Đạt -> phiếu COMPLETED + tài sản về NORMAL; Không đạt -> quay lại IN_PROGRESS.

-- 1) Trạng thái phiếu sửa: chờ nghiệm thu sau khi đội sửa hoàn tất phần kỹ thuật.
alter type public.repair_status add value if not exists 'WAITING_FINAL_ACCEPTANCE';

-- 2) Các trường lưu kết quả nghiệm thu.
alter table public.repair_requests
  add column if not exists final_accept_result text,
  add column if not exists final_accept_rating integer,
  add column if not exists final_accept_condition text,
  add column if not exists final_accept_notes text,
  add column if not exists final_accepted_by uuid references auth.users(id) on delete set null,
  add column if not exists final_accepted_at timestamptz;

comment on column public.repair_requests.final_accept_result is 'Kết quả nghiệm thu: PASS (đạt) | FAIL (không đạt).';
comment on column public.repair_requests.final_accept_rating is 'Điểm đánh giá đội sửa 1-5.';
comment on column public.repair_requests.final_accept_condition is 'Tình trạng tài sản sau sửa: NORMAL | MINOR_FAULT.';

-- 3) Đội sửa hoàn tất phần kỹ thuật -> chuyển sang chờ người đề xuất nghiệm thu.
create or replace function public.submit_repair_for_acceptance(p_repair_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_repair_id uuid;
begin
  update public.repair_requests
  set status = 'WAITING_FINAL_ACCEPTANCE'
  where repair_id = p_repair_id
    and status not in ('COMPLETED', 'CANCELLED', 'WAITING_FINAL_ACCEPTANCE')
  returning repair_id into v_repair_id;

  if v_repair_id is null then
    raise exception 'Phiếu sửa không ở trạng thái có thể gửi nghiệm thu.';
  end if;

  update public.asset_usage_downtime_logs
  set ended_at = now()
  where repair_request_id = p_repair_id
    and ended_at is null;

  return v_repair_id;
end;
$$;

grant execute on function public.submit_repair_for_acceptance(uuid) to authenticated;

-- 4) Người đề xuất / QLTS / Admin nghiệm thu.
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

    if v_repair.asset_id is not null then
      update public.assets
      set current_status = 'NORMAL'
      where asset_id = v_repair.asset_id;
    end if;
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
  end if;

  return p_repair_id;
end;
$$;

grant execute on function public.confirm_repair_acceptance(uuid, text, integer, text, text) to authenticated;
