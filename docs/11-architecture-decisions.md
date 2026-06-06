# 11. Architecture Decisions

Tài liệu này khóa các quyết định thiết kế bắt buộc cho các phase sau. Phase 0 chỉ bootstrap project; không implement business logic trong file code.

## 1. Chính sách giá vốn

- `QUANTITY` item dùng weighted average cost theo `company + warehouse + item`.
- `SERIAL` item dùng specific cost theo từng serial.
- `SERVICE` / `DIRECT_USE` không vào stock balance.

Dữ liệu cần chuẩn bị:
- `stock_balances.avg_cost` chỉ áp dụng cho `QUANTITY` item.
- `serial_records.acquisition_cost`.
- `stock_transactions.unit_cost`.
- `stock_transactions.extended_cost`.

## 2. Hạn mức duyệt chi

Không hard-code route duyệt chi.

Cần data model:
- `approval_policies`.
- `cost_approval_steps`.

Route duyệt theo `company + cost_type + amount`.

## 3. Cấu trúc giá đơn bán

Đơn bán không chỉ là phiếu xuất kho.

`sales_orders` cần:
- `currency_code`.
- `subtotal_amount`.
- `discount_amount`.
- `tax_amount`.
- `grand_total`.

`sales_order_lines` cần:
- `qty_ordered`.
- `uom`.
- `unit_price`.
- `discount_percent`.
- `discount_amount`.
- `tax_rate`.
- `tax_amount`.
- `line_subtotal`.
- `line_total`.
- `reserved_qty`.
- `issued_qty`.

## 4. In-transit

V1 dùng pseudo warehouse transit, ví dụ `WH_TRANSIT`.

- `TRANSFER_OUT`: từ kho đi sang `WH_TRANSIT`.
- `TRANSFER_IN`: từ `WH_TRANSIT` sang kho đến.

Không dùng cách làm khiến tồn toàn hệ thống bị hụt hoặc mơ hồ trong lúc hàng đang đi đường.

## 5. Reservation lifecycle

Reservation có trạng thái:
- `ACTIVE`.
- `CONSUMED`.
- `RELEASED`.
- `EXPIRED`.
- `CANCELLED`.

Bảng `reservations` cần tối thiểu:
- `reservation_id`.
- `reservation_type`.
- `source_doc_type`.
- `source_doc_id`.
- `warehouse_id`.
- `location_id`.
- `item_id`.
- `serial_record_id`.
- `qty_reserved`.
- `status`.
- `reserved_at`.
- `reserved_by`.
- `expires_at`.
- `released_at`.
- `release_reason`.

Yêu cầu kỹ thuật:
- Reserve phải chạy atomically trong DB transaction/RPC.
- Không dùng logic client đọc tồn rồi tự trừ.
- Phải chống race condition khi 2 người cùng reserve món cuối.

## 6. Đánh số chứng từ

Format:

```text
<PREFIX>-<COMPANY_CODE>-<YYYY>-<NNNNNN>
```

Ví dụ:
- `SC-NT-2026-000001`.
- `DC-NT-2026-000001`.
- `DB-NT-2026-000001`.

Quy tắc:
- Reset theo năm.
- Sequence theo `company + prefix + year`.
- Không nhét warehouse vào mã chứng từ.
- Cần bảng `document_sequences`.

## 7. Asset Use RPC chuẩn

Từ sau pilot cleanup, flow thêm / sửa line của `Asset Use` chỉ dùng:

- `public.add_asset_use_request_line_v2(...)`
- `public.update_asset_use_request_line_v2(...)`

Không tiếp tục dùng overload cũ:

- `public.add_asset_use_request_line(...)`
- `public.update_asset_use_request_line(...)`

Lý do:
- overload cũ đã từng gây lệch logic conflict giữa các phiên bản function
- môi trường migrate nhiều vòng có thể bám nhầm chữ ký cũ
- kết quả là sinh ra false-positive như `CONFLICT_DETECTED` hoặc `NO_MATCH_FOUND`

Nguyên tắc:
- frontend chỉ gọi RPC `v2`
- DB môi trường pilot phải drop overload cũ bằng migration cleanup
- nếu popup conflict vẫn rơi vào nhánh không truy ra được blocker cụ thể, coi đó là dấu hiệu môi trường còn stale function body, không coi như bằng chứng asset chắc chắn đang bị phiếu khác giữ
