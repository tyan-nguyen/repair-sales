# 03. Workflow & State Machine

## 1. Luồng sửa chữa xe → duyệt chi

### Bước 1. Báo hư
Người thực hiện: lái xe / người đại diện / quản lý xe

Thông tin:
- xe / biển số
- thời điểm phát hiện
- địa điểm
- km hiện tại
- dấu hiệu / triệu chứng
- mức độ khẩn cấp
- ảnh / video nếu có

Đầu ra:
- Phiếu sự cố `SC`

### Bước 2. Quản lý xác nhận
Người thực hiện: quản lý xe / quản lý tài sản

Quyết định:
- hợp lệ / không hợp lệ
- theo dõi thêm / chuyển sửa chữa
- có dừng xe hay không

### Bước 3. Chẩn đoán
Người thực hiện: bộ phận sửa chữa

Thông tin:
- cụm hư hỏng
- nguyên nhân sơ bộ
- mức độ hư
- có liên quan item không
- item thuộc loại serial hay quantity

Đầu ra:
- Phiếu chẩn đoán `CD`

### Bước 4. Chọn phương án xử lý
Khuyến nghị dùng cách phân nhóm:
- Sửa phục hồi + nội bộ
- Sửa phục hồi + thuê ngoài
- Thay mới + nội bộ lắp
- Thay mới + thuê ngoài lắp
- Theo dõi thêm
- Không sửa

Đầu ra:
- Phiếu phương án `PA`

### Bước 5. Xác định nguồn vật tư / dịch vụ
Nguồn có thể là:
- lấy từ kho hiện có
- điều chuyển từ kho khác
- mua trực tiếp dùng ngay
- thuê dịch vụ ngoài

Nếu có tháo/lắp:
- xác định item cũ
- xác định item mới
- xác định trạng thái món tháo ra

### Bước 6. Sinh đề nghị chi khi có phát sinh tiền
Chỉ sinh khi:
- mua mới
- thuê ngoài
- phát sinh chi phí dịch vụ

Đầu ra:
- Phiếu đề nghị chi `DC`

### Bước 7. Duyệt chi
- duyệt cấp 1
- duyệt cấp 2
- duyệt cấp 3 nếu vượt hạn mức

## 2. Luồng mua về nhập kho
1. Tạo đề nghị mua / PO
2. Duyệt mua
3. NCC giao hàng
4. Nhập kho vào warehouse/location chỉ định
5. Nếu serial item: sinh serial record + tem QR nội bộ
6. Cập nhật tồn

## 3. Luồng mua trực tiếp dùng ngay cho repair
1. Phiếu sửa xác định cần mua dùng ngay
2. Tạo yêu cầu mua trực tiếp
3. NCC giao thẳng tới điểm sửa
4. Ghi nhận nhận trực tiếp cho phiếu sửa
5. Nếu serial item: tạo serial record và lắp thẳng cho tài sản
6. Nếu quantity item: ghi nhận số lượng dùng thực tế

## 4. Luồng xuất kho cho sửa chữa
1. Phiếu sửa xác định cần vật tư
2. Kiểm tra tồn khả dụng
3. Giữ hàng nếu cần
4. Xuất kho theo mục đích `ISSUE_TO_REPAIR`
5. Nếu item cần lắp tài sản: sinh giao dịch lắp
6. Nếu tháo món cũ: sinh giao dịch tháo/thu hồi

## 5. Luồng thu hồi
### Thu hồi chi tiết (`DETAIL`)
Áp dụng cho serial item.
Bắt buộc lưu:
- serial/mã nội bộ
- xe/tài sản tháo ra từ đâu
- vị trí
- tình trạng sau tháo
- location mới
- ảnh nếu cần

### Thu hồi số lượng (`QUANTITY`)
Áp dụng cho item quantity.
Lưu:
- mã hàng
- số lượng thu hồi
- tình trạng chung
- location nhập lại

### Không thu hồi (`NONE`)
Áp dụng cho vật tư tiêu hao hoặc dịch vụ.

## 6. Luồng bán phụ tùng
1. Tạo đơn bán
2. Kiểm tra tồn khả dụng
3. Giữ hàng cho đơn bán
4. Soạn hàng
5. Xuất bán theo mục đích `ISSUE_TO_SALES`
6. Nếu khách trả hàng: nhập lại theo `SALES_RETURN`

## 7. Luồng điều chuyển kho
1. Tạo yêu cầu điều chuyển
2. Duyệt điều chuyển
3. `TRANSFER_OUT`
4. `IN_TRANSIT`
5. `TRANSFER_IN`

## 8. State machine chính thức

### 8.1 Phiếu sửa chữa
- `NEW`
- `WAITING_MANAGER_CONFIRM`
- `WAITING_REPAIR_ACCEPT`
- `DIAGNOSING`
- `WAITING_PLAN`
- `WAITING_PARTS_OR_COST_APPROVAL`
- `WAITING_COST_APPROVAL`
- `IN_PROGRESS`
- `WAITING_ACCEPTANCE`
- `COMPLETED`
- `MONITORING`
- `CANCELLED`
- `REJECTED`

### 8.2 Phiếu đề nghị chi
- `DRAFT`
- `WAITING_APPROVAL_L1`
- `WAITING_APPROVAL_L2`
- `WAITING_APPROVAL_L3`
- `APPROVED`
- `RETURNED`
- `REJECTED`
- `CLOSED`

### 8.3 Đơn mua / nhận hàng
- `DRAFT`
- `WAITING_APPROVAL`
- `APPROVED`
- `ORDERED`
- `PARTIALLY_RECEIVED`
- `FULLY_RECEIVED`
- `CLOSED`
- `CANCELLED`

### 8.4 Đơn bán
- `DRAFT`
- `WAITING_CONFIRM`
- `RESERVED`
- `PICKING`
- `SHIPPED`
- `COMPLETED`
- `CANCELLED`
- `RETURN_PARTIAL`
- `RETURNED`

### 8.5 Serial item
- `IN_STOCK`
- `RESERVED_FOR_REPAIR`
- `RESERVED_FOR_SALES`
- `IN_TRANSIT`
- `INSTALLED_ON_ASSET`
- `REMOVED_WAITING_EVAL`
- `WAITING_WARRANTY`
- `WAITING_REPAIR_OUTSIDE`
- `HOLD_FOR_DISPOSAL`
- `DISPOSED`

### 8.6 Tài sản / xe
- `NORMAL`
- `WAITING_CHECK`
- `UNDER_REPAIR`
- `WAITING_ACCEPTANCE`
- `ACTIVE_AGAIN`
- `STOPPED`
