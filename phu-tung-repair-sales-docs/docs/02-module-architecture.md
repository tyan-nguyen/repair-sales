# 02. Module Architecture

## 1. Kiến trúc phân hệ
Hệ thống chia thành 5 phân hệ lõi:

### A. Inventory Core
- Item master
- Warehouse master
- Location/Bin master
- Stock balance
- Stock transaction
- Serial records
- Reservation (giữ hàng)
- Transfer / in-transit
- Stock inquiry

### B. Repair
- Phiếu sự cố xe
- Phiếu chẩn đoán
- Phiếu phương án xử lý
- Yêu cầu vật tư / dịch vụ
- Xuất vật tư cho sửa chữa
- Lắp / tháo / thu hồi
- Phiếu đề nghị chi từ sửa chữa

### C. Procurement
- Đề nghị mua
- Đơn mua / PO
- Nhận hàng
- Nhập kho
- Nhận trực tiếp cho phiếu sửa

### D. Sales
- Đơn bán
- Giữ hàng cho đơn bán
- Soạn hàng
- Xuất bán
- Trả hàng

### E. Cost Approval
- Phiếu đề nghị chi
- Duyệt nhiều cấp
- Theo dõi chờ duyệt / đã duyệt / trả lại / từ chối

## 2. Mối liên hệ
- Inventory Core là lõi dùng chung.
- Repair dùng Inventory để giữ hàng, xuất kho, lắp, tháo, thu hồi.
- Sales dùng Inventory để giữ hàng, xuất bán, trả hàng.
- Procurement dùng Inventory để nhập kho hoặc nhận trực tiếp dùng ngay.
- Cost Approval nhận dữ liệu đầu vào từ Repair khi phát sinh chi phí.

## 3. Mô hình tư duy đúng
Không xây:
- kho sửa chữa riêng
- kho bán hàng riêng

Mà xây:
- **1 lõi kho chung**
- rồi gắn **Repair** và **Sales** vào cùng lõi đó bằng các loại giao dịch khác nhau.

## 4. Location model
Một item có thể đi qua nhiều nơi:
- kho tổng
- kho xưởng sửa
- kho cửa hàng
- kho chi nhánh
- xe dịch vụ / kho di động
- in-transit
- đang gắn trên tài sản
- khu chờ bảo hành / thanh lý

=> vì vậy hệ thống phải quản lý được **warehouse + location + status**.
