# 09. UAT Checklist

## 1. Kịch bản test tối thiểu
1. Mua về nhập kho item serial.
2. Mua về nhập kho item quantity.
3. Mua trực tiếp dùng ngay cho phiếu sửa.
4. Giữ hàng cho phiếu sửa.
5. Giữ hàng cho đơn bán.
6. Xuất từ kho cho sửa chữa.
7. Thay serial item cho xe và thu hồi món cũ.
8. Thu hồi theo số lượng.
9. Xuất bán item quantity.
10. Xuất bán item serial.
11. Điều chuyển giữa 2 kho.
12. Kiểm tra tồn khả dụng sau reserve.
13. Sinh đề nghị chi từ phiếu sửa và duyệt nhiều cấp.
14. Trả hàng bán và cập nhật lại tồn.
15. Tra cứu serial item đang ở location nào.

## 2. Người test nên có
- thủ kho
- kỹ thuật sửa chữa
- quản lý sửa chữa
- bộ phận mua hàng
- bộ phận bán hàng
- người duyệt chi

## 3. Nguyên tắc test
- Test theo kịch bản nghiệp vụ thật, không chỉ test CRUD.
- Mỗi bug cần ghi:
  - bước tái hiện
  - dữ liệu test
  - kết quả hiện tại
  - kết quả mong muốn
  - mức độ ảnh hưởng

## 4. Ví dụ ca test quan trọng
### Ca 1
Mua lốp mới nhập kho → chuyển về kho sửa → lắp cho xe → tháo lốp cũ → thu hồi.

### Ca 2
Xe hư khẩn cấp → mua trực tiếp bình từ NCC → lắp luôn → sinh đề nghị chi.

### Ca 3
Reserve hàng cho đơn bán và cho phiếu sửa cùng lúc để kiểm tra xung đột tồn khả dụng.
