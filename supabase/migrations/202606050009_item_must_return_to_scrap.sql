-- Cờ trên danh mục vật tư: bắt buộc lưu kho phế liệu (cấm hủy) khi thu hồi đồ cũ.
-- Tick = thủ kho buộc trả kho phế liệu; không tick = thủ kho được chọn trả kho hoặc hủy.

alter table public.item_master
  add column if not exists must_return_to_scrap boolean not null default false;

comment on column public.item_master.must_return_to_scrap is
  'true = đồ cũ bắt buộc lưu kho phế liệu, thủ kho không được hủy.';
