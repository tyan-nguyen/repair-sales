# Phân tích & hệ thống lại 3 chức năng tài sản

_Phạm vi: Hồ sơ tài sản · Trạng thái tài sản · Yêu cầu sử dụng tài sản._
_Mục đích: làm rõ mục tiêu từng chức năng, hành vi theo role, chỗ chồng chéo, và đề xuất gộp/hệ thống lại._

---

## 1. Tóm tắt nhanh

| Chức năng | Route | Bản chất | Sửa dữ liệu? | Role thấy trong menu |
|---|---|---|---|---|
| **Hồ sơ tài sản** | `/admin/master-data/assets` | Master data + bảng điều khiển vòng đời tài sản | Có (CRUD ở danh sách); trang chi tiết chỉ xem | **ADMIN** |
| **Trạng thái tài sản** | `/asset-status` | Bảng theo dõi trạng thái + lịch sử (sửa/dùng), chỉ xem | Không | **ADMIN, ASSET_MANAGER** |
| **Yêu cầu sử dụng tài sản** | `/asset-use/requests` | Quy trình giao dịch: lập phiếu → duyệt → xuất → sử dụng → thu hồi | Có (toàn bộ workflow) | **ADMIN, ASSET_MANAGER, ASSET_ACCOUNTANT** |

Vai trò viết tắt: **QLTS** = ASSET_MANAGER (Quản lý tài sản) · **KTTS** = ASSET_ACCOUNTANT (Kế toán tài sản) · **Thủ kho** = WAREHOUSE_KEEPER.

---

## 2. Mục tiêu & chi tiết từng chức năng

### 2.1. Hồ sơ tài sản (Asset Dossier)

**Mục tiêu:** Nơi quản trị dữ liệu gốc của tài sản và xem toàn bộ vòng đời ở một chỗ.

Gồm 2 lớp:

- **Danh sách `/admin/master-data/assets`** — có CRUD đầy đủ: tạo/sửa/ngưng-kích hoạt tài sản, upload tài liệu, đổi người quản lý thực tế/người vận hành, đổi đơn vị quản lý (tự đóng assignment cũ + tạo assignment mới trong `asset_management_assignments`).
- **Chi tiết `/admin/master-data/assets/[asset_id]`** — chỉ xem, gom 11 nhóm dữ liệu: thông số kỹ thuật, đơn vị quản lý, người liên quan, tài liệu, thống kê chi phí lũy kế, lịch sử sử dụng + downtime, phiếu sửa chữa + hạng mục lỗi + chẩn đoán/phương án, vật tư đã xuất, khoản chi cần duyệt, movements.

**Nguồn dữ liệu (chuẩn nhất trong 3 chức năng):** đơn vị quản lý lấy theo thứ tự `asset_management_assignments.managing_department_id` (is_current) → `assets.managing_department_id` → `assets.department_id`.

**Theo role:** Menu chỉ mở cho **ADMIN**. Trang không tự kiểm tra role ở tầng UI ngoài việc yêu cầu đăng nhập.

### 2.2. Trạng thái tài sản (Asset Status)

**Mục tiêu:** Cho QLTS một cửa sổ **chỉ-xem** để theo dõi nhanh: tài sản nào đang sửa, đang dùng, hay rảnh, kèm lịch sử sửa chữa và lịch sử sử dụng.

**Người dùng xem/làm:**

- 4 ô tóm tắt: Tổng / Đang sửa / Đang dùng / Rảnh.
- Bảng tài sản + badge trạng thái + số phiếu sửa/dùng đang mở.
- Tìm kiếm, lọc nhanh (ALL / REPAIR / USE / IDLE), menu ⋮ mở lịch sử.
- Chi tiết theo tài sản với 2 tab: **Sửa chữa** (phiếu đang mở + toàn bộ lịch sử + issue/part count) và **Sử dụng** (các dòng sử dụng: dự kiến vs thực tế).
- **Không ghi dữ liệu gì.** Cũng không link sang trang khác.

**Theo role:** Dùng được nếu **ADMIN hoặc ASSET_MANAGER** (`canUsePage`). Lọc tài sản theo `department_id` HOẶC `managing_department_id` trong phạm vi của QLTS.

### 2.3. Yêu cầu sử dụng tài sản (Asset Use Request)

**Mục tiêu:** Bộ máy quy trình điều động tài sản đi sử dụng/cho thuê nội bộ, đầy đủ duyệt và kiểm tra xung đột lịch.

**Workflow (phiếu):** DRAFT → WAITING_ASSET_ACCOUNTING_APPROVAL → APPROVED_WAITING_DISPATCH → IN_PROGRESS → COMPLETED, với nhánh RETURNED / REJECTED / CANCELLED.

**Workflow (dòng tài sản):** DRAFT → … → APPROVED_WAITING_DISPATCH → IN_USE → (STOPPED_DOWN / STANDBY_ON_SITE / UNDER_REPAIR) → RETURNED_TO_YARD / COMPLETED.

**Theo role:**

- **QLTS (ASSET_MANAGER):** lập/sửa/xóa phiếu & dòng, gửi duyệt, xuất tài sản (dispatch), báo hư, phục hồi, kết thúc & chọn cách trả về. Thấy mọi trạng thái trong phạm vi của mình.
- **KTTS (ASSET_ACCOUNTANT) / ACCOUNTING:** duyệt / trả về / từ chối phiếu; kiểm tra xung đột lịch. Không thấy DRAFT/RETURNED.
- **ADMIN:** thấy tất cả.
- Phiếu chỉ hiện nếu **mọi dòng** đều thuộc phạm vi tài sản của user.

**RPC chính:** `create_asset_use_request_for_current_user`, `add/update/delete_asset_use_request_line(_v2)`, `submit_asset_use_request`, `act_on_asset_use_approval_step`, `dispatch_asset_use_line`, `complete_asset_use_line`, `report_asset_usage_incident`, `resume_asset_use_line`, các RPC kiểm tra xung đột lịch.

---

## 3. Ma trận theo role (ai dùng để làm gì)

| Role | Hồ sơ tài sản | Trạng thái tài sản | Yêu cầu sử dụng tài sản |
|---|---|---|---|
| **ADMIN** | Quản trị data + xem vòng đời | Xem toàn bộ | Xem & thao tác tất cả |
| **QLTS (ASSET_MANAGER)** | ❌ không có trong menu | ✅ Theo dõi tài sản trong lĩnh vực mình | ✅ Lập phiếu → xuất → thu hồi |
| **KTTS (ASSET_ACCOUNTANT)** | ❌ | ❌ | ✅ Duyệt / trả / từ chối |
| **Thủ kho, Sửa chữa, Mua hàng…** | ❌ | ❌ | ❌ |

**Nhận xét quan trọng:** QLTS **không** truy cập được Hồ sơ tài sản (chỉ ADMIN). Vì vậy "Trạng thái tài sản" hiện đang là **cửa sổ duy nhất** để QLTS nhìn thấy bức tranh vòng đời tài sản — nó lấp một khoảng trống thật, chứ không hoàn toàn thừa.

---

## 4. Chồng chéo & rủi ro lệch dữ liệu

### 4.1. Chồng chéo hiển thị

1. **Lịch sử sử dụng** xuất hiện ở cả _Trạng thái tài sản_ (tab "Sử dụng") lẫn _Yêu cầu sử dụng_ và _Hồ sơ tài sản_.
2. **Lịch sử sửa chữa + trạng thái + chi phí** xuất hiện ở cả _Trạng thái tài sản_ lẫn _Hồ sơ tài sản_ (Hồ sơ chi tiết hơn nhiều).
3. Mỗi trang **tự viết lại** logic tính "đang mở/đang đóng" theo cách riêng → dễ lệch khi sửa một bên.

### 4.2. Ba nguồn "đơn vị quản lý" khác nhau (rủi ro cao nhất)

| Chức năng | Lấy lĩnh vực từ |
|---|---|
| Hồ sơ tài sản | `asset_management_assignments` → `managing_department_id` → `department_id` (chuẩn) |
| Trạng thái tài sản | `department_id` **hoặc** `managing_department_id` (chỉ đọc cột) |
| Yêu cầu sử dụng | **chỉ** `department_id` (cột cũ) |

Trigger `sync_asset_master_columns()` chỉ đồng bộ khi một cột đang NULL; khi đổi đơn vị quản lý lúc cả hai cột đã có giá trị thì **không** sync, và việc reassign qua `asset_management_assignments` cũng **không** ghi ngược về cột `assets`. → Sau khi đổi lĩnh vực, 3 chức năng có thể hiểu khác nhau. Đây là gốc rễ sâu của lỗi "đã gán QLTS nhưng phiếu không thấy tài sản".

### 4.3. Phân loại màu trạng thái sai (Trạng thái tài sản)

`statusTone` đoán màu bằng dò chuỗi con, không khớp enum thật (`NORMAL, WAITING_CHECK, UNDER_REPAIR, WAITING_ACCEPTANCE, ACTIVE_AGAIN, STOPPED, IN_USE, IN_USE_WITH_FAULT, STANDBY_ON_SITE, STOPPED_DOWN`). Hệ quả: `IN_USE_WITH_FAULT` (có hỏng) hiện xám thay vì cảnh báo; `NORMAL`, `IN_USE`, `STANDBY_ON_SITE` đều hiện xám. Cả Hồ sơ lẫn Trạng thái còn hiển thị enum tiếng Anh thô, chưa dịch.

---

## 5. Đề xuất hệ thống lại

### Nguyên tắc

- **Yêu cầu sử dụng tài sản**: giữ nguyên là module giao dịch độc lập — mục tiêu khác hẳn (workflow), không nên gộp vào chỗ chỉ-xem.
- **Hồ sơ tài sản** và **Trạng thái tài sản**: gộp, vì cùng trả lời câu hỏi "tài sản này đang thế nào / lịch sử ra sao".

### Phương án A — Gộp về 1 "Trung tâm tài sản" (khuyến nghị)

Một mục menu duy nhất **"Tài sản"**, vào là danh sách + 4 ô tóm tắt + bộ lọc (lấy từ Trạng thái tài sản). Click 1 tài sản → trang hồ sơ đầy đủ (lấy từ Hồ sơ tài sản) với:

- Phần sửa dữ liệu **chỉ hiện cho ADMIN**; QLTS xem read-only.
- Tab lịch sử sửa chữa / sử dụng dùng chung component.

Kết quả: 3 mục menu → 2 ("Tài sản" + "Yêu cầu sử dụng"), QLTS được xem hồ sơ chuẩn, xóa hẳn phần trùng.

### Phương án B — Giữ 3 nhưng dọn trùng

- Mở Hồ sơ tài sản (read-only) cho QLTS.
- Biến "Trạng thái tài sản" thành dashboard nhẹ, **link** sang Hồ sơ / Yêu cầu sử dụng thay vì vẽ lại lịch sử.

### Sửa xuyên suốt (làm trong cả 2 phương án)

1. **Thống nhất 1 nguồn "đơn vị quản lý"** cho cả 3 chức năng (đề xuất: `managing_department_id`, hoặc bảng assignment). Trước mắt cho _Yêu cầu sử dụng_ đọc thêm `managing_department_id`.
2. **Trigger/RPC đồng bộ** `department_id` ↔ `managing_department_id` cả khi update (không chỉ khi NULL), và ghi ngược khi reassign.
3. **Một helper chung** ánh xạ enum trạng thái → nhãn tiếng Việt + màu, dùng cho cả 3 nơi.

---

## 6. Việc nên làm trước (ưu tiên)

1. Đọc thêm `managing_department_id` ở _Yêu cầu sử dụng_ — sửa nhanh, nhiều khả năng đóng dứt điểm lỗi đã gặp.
2. Helper nhãn + màu trạng thái dùng chung.
3. Quyết định Phương án A hay B rồi triển khai gộp.
4. Trigger đồng bộ cột lĩnh vực ở tầng DB.
