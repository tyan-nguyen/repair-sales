# Hướng dẫn test chống thất thoát (theo vai trò)

## Tài khoản cần để test

| Vai | Role code | Việc trong luồng |
|---|---|---|
| Admin / KTMH | ADMIN | Cấu hình: cờ mặt hàng, cấu hình trục, kho phế liệu, nhóm xe |
| Kỹ thuật | REPAIR_TECH | Lắp linh kiện, quét serial, chọn vị trí |
| Thủ kho | WAREHOUSE_KEEPER | Xuất đồ mới, nhập xác cũ |
| Điều phối sửa chữa | REPAIR_COORDINATOR | Bấm hoàn tất phiếu |
| QLTS | ASSET_MANAGER | Duyệt ngoại lệ, nghiệm thu |

_(Nếu một người kiêm nhiều vai thì đăng nhập tài khoản có đủ role tương ứng.)_

---

## PHẦN A — Test được NGAY (đã build xong)

### A1. Cấu hình trục + nhóm xe — vai: **Admin**
1. Danh mục nền tảng → **Vị trí lắp trên tài sản** → khu "Cấu hình trục theo nhóm xe".
2. "+ Tạo nhóm xe mới": chọn công ty, nhập tên "Xe con 4 bánh" → Tạo.
3. Số trục = 2 (đơn), trục 1 tick lái, sơ-cua = 1 → xem trước ra `1T,1P,2T,2P,SC` → Lưu.
4. Tạo thêm nhóm "Đầu kéo 3 trục": 3 trục, trục 2-3 bánh đôi, sơ-cua 2 → ra `1T,1P,2Tn,2Tt,2Pn,2Pt,3Tn,3Tt,3Pn,3Pt,SC1,SC2`.
- **Kỳ vọng:** vị trí sinh đúng theo cấu hình.

### A2. Cờ mặt hàng "Lắp trên tài sản" — vai: **Admin/KTMH**
1. Danh mục vật tư → tạo/sửa "Lốp Michelin 11R22.5".
2. Tick **"Lắp trên tài sản"**; Quản lý khi mua/nhập = "Quản lý từng đơn vị" + nhận diện **Serial** (hoặc QR+Serial).
3. Tạo thêm "Dầu nhớt 15W40" — **KHÔNG** tick "Lắp trên tài sản" (đại diện vật tư tiêu hao).
- **Kỳ vọng:** lưu được; cột "Lắp trên tài sản" hiện đúng.

### A3. Gán nhóm cho xe + xem khối linh kiện — vai: **Admin/QLTS**
1. Tài sản → Quản lý tài sản → sửa một xe → field "Nhóm tài sản" chọn nhóm vừa tạo → lưu.
2. Mở hồ sơ xe → tab "Thông tin tài sản" → khối **"Linh kiện đang gắn trên xe (0)"**.
- **Kỳ vọng:** khối hiện, đang rỗng (chưa lắp gì).

---

## PHẦN B — Test SAU KHI build P2-3/P2-4 (chưa làm)

### B1. Thay 1 lốp — luồng đủ vai
1. **Kỹ thuật**: mở phiếu sửa của xe → đề nghị xuất "Lốp Michelin".
2. **Thủ kho**: xuất lốp (quét serial mới). → _Hệ thống_ gắn **"nợ xác: 1"**.
3. **Kỹ thuật**: lắp → quét serial lốp mới + **bấm vị trí trên sơ đồ** (vd 2P). → Sổ linh kiện thêm lốp mới ở 2P; **lốp cũ ở 2P bị đánh dấu "phải nộp xác"**.
4. **Thủ kho**: nhập xác lốp cũ → chọn kho phế liệu, quét serial cũ. → **nợ xác = 0**.
5. **Điều phối**: bấm "Hoàn tất sửa" → mở khóa được (vì nợ = 0).
6. **QLTS**: nghiệm thu.
- **Kỳ vọng:** hồ sơ xe → "Linh kiện đang gắn" thấy lốp mới ở 2P; kho phế liệu có lốp cũ (theo serial).

### B2. Thay bình điện (1 cái/xe, không vị trí) — như B1 nhưng **không hỏi vị trí**; cái cũ = bình cùng loại đang gắn.

### B3. Gắn thêm / lần đầu (không có đồ cũ)
1. **Kỹ thuật**: lắp đồ mới → khai "Gắn thêm, không có đồ cũ".
2. **QLTS/Admin**: duyệt ngoại lệ → xóa nợ xác.
- **Kỳ vọng:** chưa duyệt thì phiếu vẫn nợ xác, không hoàn tất được.

### B4. Vật tư tiêu hao (dầu nhớt — không tick "Lắp trên tài sản")
- **Kỹ thuật/Thủ kho**: xuất – dùng bình thường.
- **Kỳ vọng:** **không** phát sinh nợ xác; hoàn tất bình thường.

### B5. (CHỐNG GIAN LẬN) Kỹ thuật không nộp xác
1. Đã xuất + lắp lốp (nợ xác = 1) nhưng **chưa** nhập xác.
2. **Điều phối** bấm "Hoàn tất sửa".
- **Kỳ vọng:** **bị chặn**, báo "Còn 1 xác chưa nộp về kho". Chỉ khi **thủ kho nhập xác** mới hoàn tất được.

### B6. (Kiểm kê) phát hiện tráo
- **Kiểm kê viên (KTTS/Admin)**: quét serial từng vị trí trên xe → đối chiếu sổ.
- **Kỳ vọng:** nếu serial ở vị trí không khớp sổ → **cảnh báo nghi tráo**.

---

## Các trường hợp biên nên test

- **Lệch số lượng**: xuất 2 lốp nhưng chỉ nộp 1 xác → phiếu vẫn nợ 1, không hoàn tất được.
- **Serial xác không khớp** đồ đã xuất → cảnh báo, không cho nhập.
- **Một phiếu nhiều hạng mục**: vừa thay lốp (đòi xác) vừa thay dầu (không đòi) → chỉ lốp tính nợ xác.
- **Xe chưa gán nhóm** → lắp linh kiện không-lốp vẫn được (không cần sơ đồ); lốp thì cần nhóm có cấu hình trục.
- **Hủy thay vì trả kho** (nếu sau này bật tùy chọn): chọn "Hủy + ảnh" → bắt buộc đính ảnh.

---

## Trạng thái hiện tại
- **Phần A: test được ngay.**
- **Phần B: chờ build P2-3 (panel lắp + sơ đồ), P2-4 (panel nhập xác), P2-6 (khóa nợ xác).**
