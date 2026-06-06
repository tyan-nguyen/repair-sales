# Quy trình chống thất thoát: xuất vật tư – lắp lên xe – thu xác cũ (giả lập tình huống)

_Mục đích: xem các thao tác của từng vai có hợp lý chưa trước khi code._

---

## Nguyên tắc nền

- **"Có phải thu xác hay không" do hệ thống suy luận**, không do kỹ thuật tick:
  - Mặt hàng gắn cờ **"phải thu xác"** (vỏ, bình điện, bơm…) → hễ thủ kho xuất cho phiếu sửa là **mặc định = thay thế → nợ xác 1:1**.
  - Mặt hàng **tiêu hao** (dầu, mỡ, bulong) → không đòi xác.
- **Thủ kho** giữ hai đầu: **xuất đồ mới** và **nhập xác cũ về** → một quy trình khép kín. Số phận xác (trả kho phế liệu / hủy) do thủ kho chốt theo cấu hình mặt hàng (MUST_RETURN = bắt buộc trả kho; OPTIONAL = được chọn hủy + ảnh).
- **Vị trí**: chỉ bắt buộc cho **lốp** (sơ đồ bánh, vì có nhiều cái). Linh kiện khác chỉ cần biết **đang nằm trên xe nào** + là **thay thế** hay **gắn thêm**.
- **Sổ linh kiện** (`asset_components`) ghi linh kiện đang gắn trên xe; mọi tháo/lắp đều qua giao dịch có người + thời gian (vết kiểm toán).
- **Đường thoát có kiểm soát**: "gắn thêm / lần đầu, không có đồ cũ" phải **QLTS/Admin duyệt**, kỹ thuật không tự khai.

---

## A. Cấu hình — ai làm, làm lúc nào

Cờ "phải thu xác / tiêu hao" gắn **ngay trên danh mục vật tư**, do **KTMH** (người quản lý mặt hàng) **tự cài lúc tạo/đồng bộ mặt hàng** — không phải bước riêng. Có **2 thời điểm**, nhưng thao tác như nhau (tạo danh mục vật tư bình thường, chọn thêm cờ):

- **Giai đoạn khởi tạo (đồng bộ hóa ban đầu):** KTMH đồng bộ danh mục vật tư + cài cờ luôn cho từng mặt hàng.
- **Giai đoạn đang dùng (mua mới / phát sinh):** KTMH tạo mặt hàng mới như bình thường → cài cờ; nếu là linh kiện gắn lên xe thì lập **tài sản con/tài sản**, tạo danh mục vật tư rồi **gán vào tài sản đó + chọn cờ ngay tại đó**.

| Việc cấu hình | Vai | Lúc nào |
|---|---|---|
| Cờ **"phải thu xác"** vs **"tiêu hao"** trên mặt hàng | **KTMH** | khi tạo/đồng bộ mặt hàng |
| Chính sách xác **MUST_RETURN** vs **OPTIONAL** | **KTMH** | cùng lúc tạo mặt hàng |
| Gắn linh kiện ↔ tài sản (sổ `asset_components`) + cờ "theo dõi trên xe" | **KTMH** | khi lập tài sản con & gán vật tư |
| Tạo **kho phế liệu/xác** (một kho bình thường trong danh mục kho) | **Admin** (Danh mục kho) | 1 lần |
| Tạo **sơ đồ vị trí lốp** theo loại tài sản | **Admin** | 1 lần, chỉ cho loại nhiều-cái như lốp |

→ Vận hành hằng ngày không đụng cấu hình; KTMH chỉ cài cờ **trong lúc tạo mặt hàng** (việc vốn đã làm).

## B. Luồng chuẩn vận hành — vai ghi rõ mỗi bước

1. **Kỹ thuật (REPAIR_TECH)** — chẩn đoán hạng mục lỗi → **đề nghị xuất** phụ tùng X.
2. **Thủ kho (WAREHOUSE_KEEPER)** — **xuất X** (quét QR/serial nếu có). _Hệ thống_ tự gắn cờ: nếu X là loại "phải thu xác" → phiếu **"đang nợ xác X, SL = SL xuất"**.
3. **Kỹ thuật** — **lắp X lên xe** và xác nhận:
   - X có serial + là linh kiện theo dõi → **quét serial X**; nếu là **lốp** thì **chọn vị trí trên sơ đồ**. _Hệ thống_ tạo `asset_component` và **tự tìm cái cũ** (cùng vị trí nếu lốp; cùng loại nếu 1-cái/xe) → đánh dấu **"đã tháo, phải nộp xác"**.
4. **Kỹ thuật** (hoặc người đội) — **đem đồ cũ về kho**.
5. **Thủ kho** — **xác định loại thu hồi** rồi **nhập kho đồ cũ**: quét/nhập → _hệ thống_ chỉ cho đúng lựa chọn theo cấu hình (MUST_RETURN → "nhập kho phế liệu"; OPTIONAL → trả kho hoặc hủy + ảnh). Khi nhập:
   - Đồ cũ **bị gỡ khỏi tài sản** (sổ `asset_components` → trạng thái "đã tháo") — không còn thuộc xe nữa.
   - Đồ cũ **đẩy vào kho phế liệu** (hoặc kho đã tạo trong danh mục) → **nằm như tồn kho bình thường**, sau này thanh lý/xử lý như hàng kho. Nếu có serial → giữ nguyên serial trong kho phế liệu.
6. _Hệ thống_ **đối chiếu 1:1**: đủ xác → mở khóa hoàn tất; thiếu → **chặn + cảnh báo**.
7. **Điều phối/Admin (REPAIR_COORDINATOR)** — **hoàn tất hạng mục & phiếu** (chỉ bấm được khi nợ xác = 0) → gửi nghiệm thu.
8. **QLTS / người đề xuất (ASSET_MANAGER)** — **nghiệm thu** (như quy trình đã có) → tài sản về vận hành.

_Vai chỉ vào khi cần:_ **QLTS/Admin** duyệt **ngoại lệ "gắn thêm/không có xác"**; **Kiểm kê viên** (KTTS hoặc Admin) quét đối chiếu định kỳ.

---

## Giả lập các tình huống

### TH1 — Thay 1 lốp Michelin (serial/RFID, có vị trí)
1. KT: đề nghị xuất "Lốp Michelin 11R22.5" cho hạng mục "Lốp sau phải 1 mòn".
2. Thủ kho: quét RFID lốp mới → xuất. Hệ thống: lốp = "phải thu xác" → **phiếu nợ 1 xác lốp**.
3. KT: lắp lốp → **quét RFID lốp mới** + **bấm vị trí "Lốp sau phải 1" trên sơ đồ**. Hệ thống: ghi lốp mới INSTALLED ở vị trí đó; **lốp cũ ở vị trí đó → "đã tháo, phải nộp"**.
4. KT mang lốp cũ về kho.
5. Thủ kho: **quét RFID lốp cũ** (hoặc nhập) → nhập lại kho phế liệu theo serial.
6. Hệ thống: nợ xác = 0 → cho hoàn tất. ✔
   _Kiểm kê sau này: quét RFID từng bánh đối chiếu sổ; lệch → cảnh báo nghi tráo._

### TH2 — Thay bình điện (serial, 1-cái/xe, KHÔNG cần vị trí)
1. KT: đề nghị xuất "Bình điện 100Ah".
2. Thủ kho: xuất (quét serial). Hệ thống: bình điện = "phải thu xác" → **nợ 1 xác**.
3. KT: lắp → quét serial bình mới. Hệ thống: ghi bình mới INSTALLED trên xe; **bình cũ cùng loại đang gắn → "đã tháo, phải nộp"** (không hỏi vị trí).
4–6. Thủ kho nhập bình cũ về (theo serial) → nợ xác = 0 → hoàn tất. ✔

### TH3 — Gắn thêm / lắp lần đầu (KHÔNG có đồ cũ)
_Ví dụ: lắp thêm 1 đèn LED mà xe chưa từng có._
1. KT: đề nghị xuất "Đèn LED".
2. Thủ kho: xuất. Hệ thống: nếu đèn là "phải thu xác" → tạm **nợ 1 xác**.
3. KT: lắp → khai **"Gắn thêm, không có đồ cũ"**. → Sinh **yêu cầu duyệt ngoại lệ** gửi QLTS/Admin.
4. **QLTS/Admin duyệt ngoại lệ** (có ghi log) → **xóa nợ xác**. Không duyệt thì phiếu vẫn nợ, không hoàn tất được.
   _Kỹ thuật một mình không tự bỏ được nợ xác._

### TH4 — Vật tư tiêu hao (dầu nhớt, mỡ)
1. KT: đề nghị xuất "Dầu nhớt 15W40 x 10L".
2. Thủ kho: xuất. Hệ thống: dầu = "tiêu hao" → **không nợ xác**.
3. KT: xác nhận đã dùng. Hoàn tất bình thường. ✔

### TH5 — Kỹ thuật cố tình KHÔNG nộp xác (chặn gian lận)
1–3. Như TH1: đã xuất lốp mới, đã lắp → **nợ 1 xác lốp**.
4. KT lờ đi, muốn đóng hạng mục để lấy lốp cũ ra ngoài.
5. Hệ thống: còn **nợ 1 xác** → **không cho hoàn tất**, hiện cảnh báo "Còn 1 xác lốp chưa nộp về kho".
6. Chỉ khi thủ kho **nhập xác lốp cũ** thì mới thông. → Kỹ thuật không né được vì nút hoàn tất bị khóa và đồ mới phải qua thủ kho.

### TH6 — Linh kiện rẻ/không quản (không gắn cờ "phải thu xác")
1–3. Xuất – lắp bình thường, **không đòi xác, không ghi sổ linh kiện**. Nhẹ nhàng, không làm phiền.

---

## Tóm tắt thao tác mỗi vai

- **KTMH** (lúc tạo/đồng bộ mặt hàng): cài cờ "phải thu xác"/"tiêu hao", chính sách MUST_RETURN/OPTIONAL, gán linh kiện vào tài sản. **Admin** (1 lần): tạo kho phế liệu + sơ đồ vị trí lốp.
- **Kỹ thuật (REPAIR_TECH):** đề nghị xuất → (sau khi có đồ) **quét serial + chọn vị trí nếu là lốp** → mang đồ cũ về. (2–3 chạm)
- **Thủ kho (WAREHOUSE_KEEPER):** **quét xuất đồ mới** → **quét nhập xác cũ** (chọn trả kho/hủy theo cấu hình). (2 chạm)
- **Điều phối (REPAIR_COORDINATOR):** bấm **hoàn tất hạng mục/phiếu** — chỉ mở khóa khi nợ xác = 0.
- **QLTS (ASSET_MANAGER):** **nghiệm thu** phiếu; **duyệt ngoại lệ** "gắn thêm/không có xác".
- **Kiểm kê viên (KTTS/Admin):** quét đối chiếu linh kiện trên xe định kỳ, lệch → cảnh báo.

→ Đa số là **quét QR/RFID**, mặc định 1-đổi-1, hệ thống tự suy "thay thế" từ việc xuất + cờ mặt hàng. Ít gõ, khó gian lận.
