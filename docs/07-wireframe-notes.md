# 07. Wireframe Notes

## 1. Nguyên tắc UX
- Quét là chính.
- Chọn nhanh là ưu tiên thứ hai.
- Nhập tay là dự phòng.
- Một thao tác thực tế nên tối đa 1–2 lần quét + vài nút xác nhận.

## 2. Giao diện nên chia 2 ngữ cảnh

### A. Mobile / tablet
Dùng cho:
- báo hư
- chẩn đoán nhanh
- xuất/lắp/tháo/thu hồi
- nhập nhận hàng nhanh
- tra cứu item/serial/location

### B. Desktop / back office
Dùng cho:
- master data
- duyệt chi
- đơn mua / đơn bán
- báo cáo
- cấu hình quyền
- kiểm kê và điều chuyển

## 3. Danh sách màn hình chính V1

### Dashboard
- việc cần xử lý hôm nay
- phiếu sửa chờ chẩn đoán
- phiếu chờ duyệt chi
- đơn bán chờ xuất
- hàng sắp thiếu

### Repair
- danh sách phiếu sự cố
- chi tiết phiếu sửa
- màn hình chẩn đoán
- màn hình phương án xử lý
- yêu cầu vật tư / dịch vụ
- màn hình lắp / tháo / thu hồi
- lịch sử sửa theo xe

### Inventory
- item master
- warehouse master
- location master
- tồn theo kho
- tồn theo location
- tra cứu serial
- điều chuyển kho
- kiểm kê

### Procurement
- đề nghị mua
- đơn mua
- nhận hàng / nhập kho
- nhận trực tiếp cho repair

### Sales
- đơn bán
- giữ hàng
- soạn / xuất bán
- trả hàng

### Cost Approval
- danh sách đề nghị chi
- chi tiết đề nghị chi
- duyệt / trả lại / từ chối

### Admin
- user / role
- company / department
- item group / uom / conversion
- lý do hư / trạng thái thu hồi / mẫu công việc sửa

## 4. Flow thao tác nhanh gợi ý

### 4.1 Báo hư
- quét mã xe
- chụp ảnh
- chọn triệu chứng nhanh
- nhập km
- gửi phiếu

### 4.2 Thay serial item
- quét mã xe
- chọn vị trí
- quét serial cũ
- chọn trạng thái thu hồi
- quét serial mới
- xác nhận lắp

### 4.3 Nhập nhận hàng
- chọn PO hoặc repair
- quét item
- xác nhận số lượng hoặc serial
- quét location nhập
- hoàn tất
