# 01. Scope V1

## 1. Mục tiêu
Xây dựng một web app nội bộ dùng chung cho:
- quản lý kho phụ tùng ô tô nhiều kho / nhiều điểm chứa
- phục vụ sửa chữa nội bộ xe/tài sản
- phục vụ bán phụ tùng
- phát sinh đề nghị chi từ nhánh sửa chữa và đưa về luồng duyệt chi chung

## 2. Nguyên tắc thiết kế
1. Một **item master chung** cho cả sửa chữa và bán hàng.
2. Một **inventory core chung** nhưng có nhiều kho, nhiều location, nhiều trạng thái.
3. Không quản lý mọi item giống nhau; phải phân loại theo `SERIAL`, `QUANTITY`, `SERVICE/DIRECT USE`.
4. Mọi giao dịch phải có **mục đích** rõ ràng: mua, bán, sửa, lắp tài sản, thu hồi, điều chuyển, bảo hành, hủy.
5. UX ưu tiên **quét mã – chọn nhanh – nhập tay là dự phòng**.

## 3. Trong phạm vi V1

### 3.1 Inventory Core
- Danh mục hàng hóa / vật tư / phụ tùng
- Danh mục kho và location/bin
- Quản lý item theo `SERIAL` hoặc `QUANTITY`
- Nhập mua
- Nhập trực tiếp dùng ngay cho repair
- Điều chuyển kho
- Giữ hàng (reserve)
- Xuất kho cho sửa chữa
- Xuất bán
- Thu hồi sau sửa chữa
- Kiểm kê cơ bản
- Tra cứu tồn toàn hệ thống / theo kho / theo location

### 3.2 Repair
- Phiếu sự cố xe
- Chẩn đoán
- Phương án xử lý
- Xác định nhu cầu vật tư / dịch vụ
- Lấy vật tư từ kho hoặc mua trực tiếp dùng ngay
- Tháo / lắp / thu hồi
- Sinh đề nghị chi từ hồ sơ sửa chữa
- Duyệt chi nhiều cấp

### 3.3 Sales
- Đơn bán phụ tùng cơ bản
- Giữ hàng cho đơn bán
- Soạn / xuất bán
- Trả hàng bán cơ bản

### 3.4 Procurement
- Đề nghị mua / đặt mua
- Nhận hàng
- Nhập kho hoặc nhận trực tiếp cho repair

## 4. Ngoài phạm vi V1
- Kế toán tài chính đầy đủ và định khoản sâu
- CRM bán hàng đầy đủ
- AI/OCR tự động toàn diện
- Bảo hành nhiều tầng quá chi tiết
- Dashboard BI sâu
- Quản lý sản xuất / BOM cửa nhôm / gia công dự án

## 5. Kết quả cần đạt sau V1
- Xem được tồn nhiều kho/location
- Biết item nào đang trong kho, item nào đã giữ, item serial nào đang gắn trên xe
- Tạo được phiếu sửa và cấp vật tư cho sửa
- Sinh được đề nghị chi từ repair và duyệt chi
- Tạo được đơn bán phụ tùng cơ bản và xuất bán từ cùng lõi kho
