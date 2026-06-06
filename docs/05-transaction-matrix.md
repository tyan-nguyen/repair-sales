# 05. Transaction Matrix

| Tình huống | Chứng từ nguồn | Transaction type | Tác động tồn |
|---|---|---|---|
| Mua về nhập kho | PO / receipt | `PURCHASE_RECEIPT` | Tăng tồn kho/location |
| Mua trực tiếp dùng ngay cho repair | repair / PO | `DIRECT_RECEIPT_TO_REPAIR` | Không qua lưu kho truyền thống hoặc ghi nhận vào repair location |
| Giữ hàng cho sửa chữa | repair | `RESERVE_FOR_REPAIR` | Giảm khả dụng, chưa giảm tồn tổng |
| Giữ hàng cho bán hàng | sales order | `RESERVE_FOR_SALES` | Giảm khả dụng, chưa giảm tồn tổng |
| Xuất cho sửa chữa | repair | `ISSUE_TO_REPAIR` | Giảm tồn kho |
| Lắp lên tài sản | repair | `INSTALL_ON_ASSET` | Chuyển serial/location sang tài sản |
| Tháo khỏi tài sản | repair | `REMOVE_FROM_ASSET` | Rời tài sản, sang trạng thái/location mới |
| Thu hồi chi tiết | repair | `RETURN_DETAIL_TO_STOCK` | Serial về kho/location phù hợp |
| Thu hồi theo số lượng | repair | `RETURN_QTY_TO_STOCK` | Tăng tồn theo số lượng |
| Xuất bán | sales order | `ISSUE_TO_SALES` | Giảm tồn kho |
| Trả hàng khách | sales return | `SALES_RETURN` | Tăng tồn hoặc đưa vào khu chờ kiểm |
| Điều chuyển đi | transfer | `TRANSFER_OUT` | Từ kho đi sang pseudo warehouse transit, ví dụ `WH_TRANSIT` |
| Điều chuyển đến | transfer | `TRANSFER_IN` | Từ pseudo warehouse transit sang kho đến |
| Gửi bảo hành / sửa ngoài | business doc | `SEND_OUTSIDE` | Rời kho nội bộ sang location đặc biệt |
| Nhận lại từ bảo hành / sửa ngoài | business doc | `RECEIVE_BACK` | Về kho/location phù hợp |
| Hủy / thanh lý | disposal doc | `SCRAP` / `DISPOSAL` | Loại khỏi tồn |

## 1. Purpose code
Ngoài `txn_type`, mỗi giao dịch nên có `purpose_code` để phân biệt ngữ cảnh:
- `REPAIR`
- `SALES`
- `ASSET_INSTALL`
- `TRANSFER`
- `RECOVERY`
- `WARRANTY`
- `DISPOSAL`
- `ADJUSTMENT`

## 2. Quy tắc bắt buộc
1. Mọi transaction phải có `ref_doc_type` và `ref_doc_id`.
2. Service item không làm thay đổi stock balance.
3. Serial item phải đi qua transaction theo đúng từng serial.
4. Một serial không được vừa ở kho vừa ở asset cùng lúc.
5. Reserve chỉ làm giảm khả dụng, không làm giảm tồn tổng.
6. `QUANTITY` item dùng weighted average cost theo `company + warehouse + item`.
7. `SERIAL` item dùng specific cost theo từng serial.
8. `SERVICE` / `DIRECT_USE` không vào stock balance.
9. In-transit V1 dùng pseudo warehouse transit, không làm hụt tồn toàn hệ thống.
10. Reserve phải được thực hiện atomically trong DB transaction/RPC, không đọc tồn và tự trừ ở client.
