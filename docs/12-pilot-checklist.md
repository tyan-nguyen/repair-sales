# 12. Pilot Checklist

## 1. User test theo role

### Admin
- Route:
  - `/admin`
  - `/admin/users`
  - `/admin/asset-scopes`
  - `/admin/master-data`
- Kiểm tra:
  - tạo/sửa user profile
  - gán role
  - gán đội sửa chữa
  - gán phạm vi tài sản
  - mở asset dossier và đi link sang scope / user / repair / asset use

### Asset Manager
- Route:
  - `/admin/master-data/assets`
  - `/asset-use/requests`
  - `/repair/requests`
- Kiểm tra:
  - xem tài sản trong phạm vi
  - sửa người quản lý thực tế / người vận hành chính
  - tạo yêu cầu sử dụng tài sản
  - gửi duyệt
  - dispatch / hold / return
  - báo hư trong quá trình sử dụng
  - tạo repair request thường

### Asset Accountant
- Route:
  - `/asset-use/requests`
  - `/admin/master-data/assets`
- Kiểm tra:
  - mở phiếu sử dụng
  - duyệt / trả về / từ chối
  - mở hồ sơ tài sản để xem usage / chi phí / repair

### Repair Coordinator
- Route:
  - `/repair/requests`
  - `/repair/requests/[repair_id]`
- Kiểm tra:
  - chỉ thấy phiếu thuộc đội mình
  - tiếp nhận hồ sơ
  - thêm hạng mục lỗi
  - phân công kỹ thuật

### Repair Tech
- Route:
  - `/repair/requests`
  - `/repair/requests/[repair_id]`
- Kiểm tra:
  - chỉ thấy hạng mục lỗi được giao
  - thêm chẩn đoán
  - thêm phương án
  - tạo nhu cầu vật tư
  - tạo khoản chi mới cần duyệt

### Warehouse Keeper
- Route:
  - `/repair/requests/[repair_id]`
  - `/inventory/stock`
- Kiểm tra:
  - lưu nguồn cấp kho / vị trí
  - giữ vật tư
  - hủy giữ
  - xuất kho cho sửa chữa

### Accounting
- Route:
  - `/cost-approval`
  - `/cost-approval/[cost_request_id]`
- Kiểm tra:
  - mở khoản chi mới từ repair
  - xem trạng thái duyệt
  - duyệt / trả về / từ chối theo quyền hiện có

## 2. Checklist pilot ngắn

### Repair
1. Tạo phiếu sửa.
2. Tiếp nhận hồ sơ.
3. Thêm hạng mục lỗi.
4. Phân công kỹ thuật.
5. Thêm chẩn đoán.
6. Thêm phương án.
7. Tạo nhu cầu vật tư.
8. Giữ / xuất vật tư.
9. Tạo khoản chi mới cần duyệt.
10. Mở duyệt chi từ link trong hồ sơ sửa chữa.

### Asset Use
1. Tạo yêu cầu sử dụng tài sản.
2. Thêm ít nhất 1 asset line.
3. Gửi duyệt.
4. Kế toán tài sản duyệt.
5. Dispatch tài sản.
6. Hold / return.
7. Báo hư trong sử dụng.
8. Kiểm tra downtime và link sang repair.

### Asset / User / Scope
1. Mở hồ sơ user.
2. Gán role / đội sửa chữa / phạm vi tài sản.
3. Mở danh sách tài sản.
4. Sửa người quản lý thực tế / người vận hành chính.
5. Mở asset dossier.
6. Đi sang repair / asset use / asset scope / user profile bằng link trong app.
