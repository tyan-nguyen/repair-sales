# Chống thất thoát: xác đồ cũ khi thay & quản lý linh kiện giá trị trên tài sản

_Mục tiêu: chống thất thoát/đánh tráo vật tư – linh kiện, nhưng thao tác phải mượt, ít nhập lại, tự động tối đa._

---

## 1. Nền tảng đã có (tận dụng, không làm lại)

- `item_master.manage_method`: phân biệt **SERIAL** (theo từng cái) vs **QUANTITY** (theo số lượng).
- `serial_units`: mỗi đơn vị serial/QR, trạng thái `IN_STOCK → RESERVED_REPAIR → ISSUED_REPAIR → INSTALLED / SCRAPPED / SOLD`. Đã có QR code.
- `repair_part_requests` + `repair_part_issue_events(_units)`: thủ kho xuất vật tư cho phiếu sửa (kèm serial nếu có).
- `repair_part_usage_events(_units)`: kỹ thuật **xác nhận** số phận vật tư đã xuất — `CONFIRMED_USED / PARTIAL_USED / NOT_USED_RETURN / REMOVED_FROM_ASSET / SCRAPPED`, kèm serial.

**Hai khoảng trống cần lấp:**

1. Chưa **bắt buộc nộp "xác" đồ cũ** khi thay đồ mới (REPLACE_NEW) → không chứng minh được đã thay thật.
2. `serial_units` **chưa gắn với tài sản nào** (không biết 4 cái vỏ đang ở xe nào, vị trí nào) → không quản được linh kiện giá trị trên xe.

---

## 2. Tính năng 1 — Thay thế phải có "xác" đồ cũ

### Nguyên tắc — SUY LUẬN tự động, không tin "tick" của kỹ thuật
Nghĩa vụ nộp xác **không dựa vào việc kỹ thuật chọn "thay thế"** (họ có thể cố tình tick sai để khỏi nộp xác). Thay vào đó **suy ra từ việc thực tế đã xuất vật tư + cấu hình của mặt hàng**:

- Mặt hàng gắn cờ **"linh kiện phải thu xác"** (vỏ, bình điện, bơm, máy phát…): **hễ được xuất cho phiếu sửa là mặc định = thay thế** ⇒ **bắt buộc thu xác 1:1**. Kỹ thuật **không thể tắt** yêu cầu này.
- Vật tư **tiêu hao** (dầu, mỡ, bulong nhỏ…) gắn cờ "không cần xác" ⇒ không đòi.
- Trường hợp **lắp thêm / lần đầu** (thật sự không có đồ cũ): là **ngoại lệ phải được QLTS/Admin duyệt** và ghi log — kỹ thuật một mình **không tự khai** được. Nhờ vậy đường thoát vẫn có nhưng không bị lạm dụng.

→ Vì muốn có đồ mới thì phải **qua thủ kho xuất**, mà hễ xuất linh kiện loại "phải thu xác" là hệ thống tự đòi xác — nên kỹ thuật không né được bằng cách tick sai.

Khi đã xác định là thay thế, **thủ kho** chốt số phận đồ cũ (cấp đồ mới + thu đồ cũ = một quy trình khép kín). Hai khả năng:
- **Trả về kho phế liệu/xác** (kho riêng, để đối chiếu/thanh lý sau), hoặc
- **Hủy tại chỗ (SCRAPPED) kèm ảnh** chứng minh.

### Cấu hình theo mặt hàng (item_master)
Thêm `old_part_return_policy` cho từng mặt hàng:
- **MUST_RETURN** (bắt buộc lưu kho): thủ kho **buộc thu về kho**, **không được chọn hủy**. Dành cho đồ giá trị/cần đối chiếu.
- **OPTIONAL**: thủ kho được phép chọn trả kho hoặc hủy + ảnh.

### Luồng (ít thao tác nhất)
1. Kỹ thuật xác nhận lắp đồ mới (đã có sẵn `repair_part_usage_events`).
2. **Thủ kho thu đồ cũ về** và chốt số phận: hệ thống chỉ hiện đúng lựa chọn theo `old_part_return_policy` (MUST_RETURN → chỉ "trả kho"; OPTIONAL → cho chọn). Mặc định **1 đổi 1** (số xác = số đồ mới thay).
3. **Nếu mặt hàng quản lý serial/QR:** đồ cũ thu về **nhập lại kho theo đúng serial/QR của nó** (giữ nguyên định danh, chuyển trạng thái về kho phế liệu) → kiểm kê viên sau này có dữ kiện đối chiếu từng cái.
4. **Chốt chặn:** hạng mục REPLACE_NEW **không hoàn tất được** nếu chưa có bản ghi "thu xác cũ" khớp số lượng/serial. Lệch → cảnh báo.

### Cần thêm (DB)
- 1 kho loại **"PHE_LIEU/XAC"** (dùng `warehouse_purpose` hoặc `warehouse_type` sẵn có).
- Bản ghi "nộp xác": tái dùng `repair_part_usage_events` với `usage_status = REMOVED_FROM_ASSET` + đích đến (kho phế liệu) **hoặc** `SCRAPPED` + ảnh; thêm cột `old_part_evidence_url` (ảnh) nếu cần.
- Ràng buộc ở hàm hoàn tất hạng mục: REPLACE_NEW ⇒ phải có usage_event loại nộp xác khớp số lượng.

### Tự động
- Số lượng xác mặc định = số lượng thay → khỏi nhập.
- Quét QR thay vì gõ.
- Ảnh chỉ bắt buộc khi chọn "Hủy tại chỗ".

---

## 3. Tính năng 2 — Quản lý linh kiện giá trị trên tài sản (chống đánh tráo)

Ví dụ: xe có 4 vỏ Michelin, bình điện, máy phát… cần biết cái nào đang ở xe nào, vị trí nào, và không bị tráo.

### Bảng mới: `asset_components` (sổ linh kiện gắn trên tài sản)
Mỗi dòng = một linh kiện đang/đã gắn:
- `asset_id`, `position` (vd "Lốp trước trái" — lấy từ danh mục vị trí để chuẩn hóa)
- `item_id` (loại linh kiện, tùy chọn)
- `serial_unit_id` (nếu là serial nhà SX — liên kết thẳng)
- `self_tag_code` (mã QR/niêm phong **tự dán**, cho thứ không có serial)
- `spec` (hãng/size/DOT… cho thứ không tag được)
- `installed_at / installed_by`, `removed_at / removed_by`, `status (INSTALLED/REMOVED)`

### Ba mức theo dõi (vì "không phải cái nào cũng quản được") — theo cách ngành đang làm

**Mức 1 — Định danh bền của nhà sản xuất (mạnh nhất, không bóc/tráo được):**
- **RFID nhúng trong sản phẩm:** vỏ Michelin đời mới có **chip RFID đúc chìm trong cao su** (TireTag) chứa serial — ~98% lốp tải Michelin hiện có. Quét đầu đọc RFID là ra serial, **không bóc ra được vì nằm trong lốp** → chống tráo gần như tuyệt đối cho vỏ.
- **Mã đúc/khắc chìm:** vỏ xe có **DOT/TIN** đúc chìm; kim loại thì **khắc/đóng số chìm**. Vĩnh viễn, tráo là lộ.
- Hệ thống chỉ cần **đọc/quét và lưu** mã này vào `serial_unit` / `asset_components`.

**Mức 2 — Tem CHỐNG GIẢ (tamper-evident), KHÔNG dùng QR thường:**
- Đúng lo ngại của anh: QR giấy thường **bóc dán cái khác được**. Giải pháp ngành: **tem hủy (destructible / void label)** — bóc ra là **vỡ vụn hoặc để lại chữ "VOID"**, **không dán lại / không chuyển sang vật khác được**.
- Dùng cho linh kiện không có mã nhà SX. Ghi `self_tag_code`, kiểm tra bằng quét.

**Mức 3 — Kiểm kê định kỳ + thông số + ảnh (cho thứ không tag được, hoặc mã có sẵn nhưng không nhìn thấy):**
- Ghi hãng/size/DOT/số máy + **ảnh** tại lúc lắp; kiểm kê định kỳ đối chiếu ảnh/thông số; lệch → cảnh báo nghi tráo.
- Với "mã có nhưng không thấy được": RFID đọc không cần nhìn; hoặc ghi nhận **đúng lúc tháo/lắp** (lúc thấy được) rồi dựa vào sổ + kiểm kê.

### Lưu ý thẳng thắn
**Không phần mềm nào chống tráo 100%.** Mục tiêu thực tế là **làm cho việc tráo khó và dễ bị phát hiện**: định danh bền (RFID/DOT/khắc) + tem hủy + **quy trình thủ kho thu hồi xác** + **kiểm kê định kỳ quét đối chiếu**. Bốn lớp này cộng lại là mức mà các đội xe/EAM chuyên nghiệp đang dùng.

### Mô hình vị trí lốp (phủ từ xe con tới container)
Theo **TRỤC – PHÍA – TRONG/NGOÀI**, sinh từ "cấu hình trục" của xe:
- Mỗi xe có **cấu hình trục**: số trục · mỗi trục mỗi bên mấy bánh (1 đơn / 2 đôi) · trục lái.
- Hệ thống tự sinh mã vị trí `{trục}{T/P}{N/Tr nếu đôi}`:
  - **Xe con** (2 trục đơn): `1T, 1P, 2T, 2P` (Trục 1 = trước, Trục 2 = sau).
  - **Đầu kéo 3 trục** (trục 1 lái đơn, 2–3 đôi): `1T,1P · 2T-ngoài,2T-trong,2P-ngoài,2P-trong · 3T-...` (+ **sơ-cua**).
- **Cấu hình trục gắn trên NHÓM XE** (`asset_groups` đã có sẵn): tạo xe → chọn nhóm → **kế thừa cấu hình trục**. Xe đặc biệt thì **override riêng**. (Vẫn cho phép đặt thẳng trên 1 xe nếu không dùng nhóm.)
- Lúc lắp: **sơ đồ bấm chọn** đúng theo cấu hình xe đó; lốp sơ-cua cũng là 1 vị trí.

### Vị trí lấy ở đâu khi lắp? (hệ thống không tự biết — phải ghi, nhưng nhẹ)
- **Danh mục vị trí theo loại tài sản** (admin set 1 lần): vd xe tải = "Lốp trước trái/phải, Lốp sau trái 1/2, Lốp sau phải 1/2, Bình điện…". Lúc lắp chỉ **chọn từ danh sách ngắn** của đúng xe đó.
- **Nhẹ nhất — QR tại vị trí:** dán sẵn 1 tem QR ở mỗi vị trí trên xe (vd cạnh mỗi mâm bánh). Khi lắp: **quét QR vị trí + quét serial/RFID linh kiện** → hệ thống tự ghép "linh kiện ↔ vị trí", không cần gõ/chọn.
- **Sơ đồ bấm chọn:** hiện sơ đồ xe, kỹ thuật bấm đúng vị trí.
- **Linh kiện chỉ-1-cái-trên-xe** (bình điện, bơm): **khỏi cần vị trí** — cái cũ = cái đang gắn cùng loại trên xe đó.

Khi lắp cái mới vào vị trí P, hệ thống tìm linh kiện đang INSTALLED tại P → **tự đánh dấu nó là "tháo ra, phải thu xác"**. Nhờ có vị trí nên biết chính xác tháo cái nào.

### Chống đánh tráo
- Mọi **thay/tháo linh kiện đều phải qua giao dịch** (gắn với phiếu sửa hoặc thao tác lắp đặt) có **người + thời gian** → vết kiểm toán đầy đủ, không sửa lén được.
- Chức năng **"Kiểm tra linh kiện"**: quét QR/serial từng vị trí trên xe → đối chiếu sổ; nếu serial/tem không khớp vị trí đã đăng ký → **cảnh báo nghi tráo**.
- Trong **hồ sơ tài sản** thêm khối "Linh kiện đang gắn" (vị trí · loại · serial/tem · ngày lắp) để nhìn phát biết.

### Tích hợp với Tính năng 1 (ít nhập nhất)
Khi thay một linh kiện **được theo dõi**, **một thao tác** làm cả hai việc:
- Ghi "tháo cũ → nộp xác" (Tính năng 1), và
- Ghi "lắp mới → cập nhật `asset_components`" + serial mới `INSTALLED` (Tính năng 2).
Kỹ thuật chỉ quét QR cũ + QR mới, hệ thống tự cập nhật cả hai sổ.

---

## 4. Lộ trình triển khai (phân pha)

- **Pha 1 (DB):** tạo `asset_components`; thêm kho phế liệu/xác; ràng buộc REPLACE_NEW phải nộp xác; hàm cập nhật linh kiện khi lắp/tháo qua phiếu sửa.
- **Pha 2 (UI):** trong phiếu sửa bước thay thế → lắp mới (quét) + nộp xác cũ (quét/ảnh) trong cùng một form; trong hồ sơ tài sản thêm khối "Linh kiện đang gắn".
- **Pha 3:** màn "Kiểm tra linh kiện định kỳ" (quét đối chiếu, cảnh báo lệch) + báo cáo thất thoát.

---

## 5. Tóm tắt giá trị
- Thay đồ ⇒ luôn có xác cũ đối chứng (1 đổi 1), không hoàn tất được nếu thiếu.
- Linh kiện giá trị trên xe được "định danh" theo 3 mức tùy khả năng, có sổ + vết kiểm toán + kiểm tra QR ⇒ khó tráo, dễ phát hiện.
- Thao tác chủ yếu là **quét QR**, mặc định 1-đổi-1, một lần thao tác cập nhật cả hai sổ ⇒ nhanh, ít sai.
