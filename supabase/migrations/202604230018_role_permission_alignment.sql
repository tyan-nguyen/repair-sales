-- Role alignment for current UI/runtime permissions.

insert into public.roles (role_code, role_name, description, is_active)
values
  ('ADMIN', 'Quản trị hệ thống', 'Cấu hình danh mục, role, phạm vi tài sản và hỗ trợ vận hành.', true),
  ('ASSET_MANAGER', 'Quản lý tài sản', 'Lập phiếu sử dụng, điều động, thu hồi, báo hư và lập đề xuất sửa chữa trong phạm vi tài sản được giao.', true),
  ('ASSET_ACCOUNTANT', 'Kế toán tài sản', 'Duyệt đề xuất sử dụng / cho thuê nội bộ tài sản.', true),
  ('REPAIR_COORDINATOR', 'Điều phối sửa chữa', 'Tiếp nhận phiếu sửa của đội, tách hạng mục lỗi và phân công kỹ thuật.', true),
  ('REPAIR_TECH', 'Kỹ thuật sửa chữa', 'Chẩn đoán, lập phương án và tạo nhu cầu sửa chữa cho hạng mục được giao.', true),
  ('WAREHOUSE_KEEPER', 'Thủ kho', 'Xử lý nguồn kho, giữ vật tư và xuất vật tư cho sửa chữa.', true)
on conflict (role_code) do update
set role_name = excluded.role_name,
    description = excluded.description,
    is_active = true,
    updated_at = now();

notify pgrst, 'reload schema';
