# 04. Data Dictionary (Cấp cao)

## 1. Quy tắc item
Mỗi item master phải có tối thiểu:
- `item_code`
- `item_name`
- `item_group_id`
- `manage_method`: `SERIAL` / `QUANTITY` / `SERVICE`
- `can_sell`
- `can_use_for_repair`
- `allow_direct_use_from_vendor`
- `has_recovery`
- `recovery_method`: `DETAIL` / `QUANTITY` / `NONE`
- `primary_uom`
- `handling_uom`
- `need_location_control`
- `need_asset_install_tracking`
- `active`

## 2. COMPANY
- `company_id`
- `company_code`
- `company_name`
- `active`

## 3. DEPARTMENT
- `department_id`
- `department_code`
- `department_name`
- `company_id`
- `active`

## 4. USER
- `user_id`
- `name`
- `email_login`
- `phone`
- `role_set`
- `department_id`
- `warehouse_scope`
- `active`

## 5. ROLE
- `role_code`
- `role_name`
- `description`

## 6. WAREHOUSE
- `warehouse_id`
- `warehouse_code`
- `warehouse_name`
- `warehouse_type` (`MAIN`, `REPAIR`, `STORE`, `BRANCH`, `MOBILE`, `TRANSIT`)
- `company_id`
- `active`

## 7. LOCATION
- `location_id`
- `warehouse_id`
- `location_code`
- `location_name`
- `location_type`
- `parent_location_id`
- `active`

Gợi ý `location_type`:
- `SHELF`
- `BIN`
- `HOLD_REPAIR`
- `HOLD_SALES`
- `RECOVERY`
- `TRANSIT`
- `WARRANTY`
- `DISPOSAL`
- `ASSET`

## 8. ITEM_GROUP
- `item_group_id`
- `item_group_code`
- `item_group_name`
- `parent_group_id`

## 9. UOM
- `uom_id`
- `uom_code`
- `uom_name`

## 10. UOM_CONVERSION
- `conversion_id`
- `item_id`
- `from_uom`
- `to_uom`
- `factor`

## 11. VENDOR
- `vendor_id`
- `vendor_code`
- `vendor_name`
- `phone`
- `address`
- `active`

## 12. CUSTOMER
- `customer_id`
- `customer_code`
- `customer_name`
- `phone`
- `address`
- `active`

## 13. ASSET_VEHICLE
- `asset_id`
- `asset_code`
- `plate_no`
- `vehicle_type`
- `department_id`
- `current_status`
- `active`

## 14. ASSET_POSITION
- `position_id`
- `asset_type`
- `position_code`
- `position_name`
- `allowed_item_group`
- `active`

## 15. SERIAL_RECORD
- `serial_record_id`
- `item_id`
- `internal_serial_code`
- `vendor_serial`
- `acquisition_cost`
- `current_status`
- `current_warehouse_id`
- `current_location_id`
- `current_asset_id`
- `current_position_code`
- `purchase_date`
- `vendor_id`
- `image_url`
- `active`

## 16. STOCK_BALANCE
- `company_id`
- `warehouse_id`
- `location_id`
- `item_id`
- `qty_on_hand`
- `qty_reserved_repair`
- `qty_reserved_sales`
- `qty_available`
- `avg_cost`

Ghi chú:
- `avg_cost` chỉ áp dụng cho `QUANTITY` item.
- Giá vốn bình quân gia quyền di động tính theo `company_id + warehouse_id + item_id`.
- `SERVICE` / `DIRECT_USE` không vào stock balance.

## 17. STOCK_TRANSACTION
- `txn_id`
- `txn_type`
- `txn_datetime`
- `item_id`
- `serial_record_id`
- `qty`
- `uom`
- `warehouse_from`
- `location_from`
- `warehouse_to`
- `location_to`
- `purpose_code`
- `ref_doc_type`
- `ref_doc_id`
- `unit_cost`
- `extended_cost`
- `performed_by`
- `notes`

Ghi chú:
- `unit_cost` là giá vốn đơn vị tại thời điểm giao dịch.
- `extended_cost = qty * unit_cost` cho item quản lý theo số lượng.
- `SERIAL` item dùng specific cost từ từng `serial_records.acquisition_cost`.

## 18. REPAIR_REQUEST (`SC`)
- `repair_id`
- `repair_code`
- `asset_id`
- `reported_by`
- `reported_at`
- `symptoms`
- `urgency`
- `current_km`
- `status`

## 19. REPAIR_DIAGNOSIS (`CD`)
- `diagnosis_id`
- `repair_id`
- `diagnosed_by`
- `diagnosed_at`
- `fault_group`
- `root_cause_preliminary`
- `severity`
- `can_run`
- `notes`

## 20. REPAIR_PLAN (`PA`)
- `plan_id`
- `repair_id`
- `plan_type`
- `execution_mode`
- `need_cost`
- `need_parts`
- `need_service`
- `estimated_cost`
- `estimated_downtime`
- `status`

## 21. COST_REQUEST (`DC`)
- `cost_request_id`
- `source_module`
- `source_repair_id`
- `company_id`
- `department_id`
- `cost_type`
- `amount_estimated`
- `vendor_id`
- `status`
- `submitted_by`
- `submitted_at`

## 22. APPROVAL_POLICY
- `approval_policy_id`
- `company_id`
- `cost_type`
- `min_amount`
- `max_amount`
- `active`

Route duyệt chi không hard-code; xác định theo `company_id + cost_type + amount`.

## 23. COST_APPROVAL_STEP
- `cost_approval_step_id`
- `approval_policy_id`
- `step_order`
- `approver_role`
- `approver_user_id`
- `amount_limit`
- `active`

## 24. PURCHASE_ORDER
- `purchase_order_id`
- `purchase_order_code`
- `vendor_id`
- `warehouse_id`
- `status`
- `created_by`
- `created_at`

## 25. SALES_ORDER
- `sales_order_id`
- `sales_order_code`
- `customer_id`
- `warehouse_id`
- `currency_code`
- `subtotal_amount`
- `discount_amount`
- `tax_amount`
- `grand_total`
- `status`
- `created_by`
- `created_at`

## 26. SALES_ORDER_LINE
- `sales_order_line_id`
- `sales_order_id`
- `item_id`
- `qty_ordered`
- `uom`
- `unit_price`
- `discount_percent`
- `discount_amount`
- `tax_rate`
- `tax_amount`
- `line_subtotal`
- `line_total`
- `reserved_qty`
- `issued_qty`

## 27. RESERVATION
- `reservation_id`
- `reservation_type`
- `source_doc_type`
- `source_doc_id`
- `warehouse_id`
- `location_id`
- `item_id`
- `serial_record_id`
- `qty_reserved`
- `status`: `ACTIVE` / `CONSUMED` / `RELEASED` / `EXPIRED` / `CANCELLED`
- `reserved_at`
- `reserved_by`
- `expires_at`
- `released_at`
- `release_reason`

Ghi chú:
- Reserve phải chạy atomically trong DB transaction/RPC.
- Không dùng logic client đọc tồn rồi tự trừ.
- Phải chống race condition khi nhiều người cùng reserve tồn cuối.

## 28. DOCUMENT_SEQUENCE
- `document_sequence_id`
- `company_id`
- `company_code`
- `prefix`
- `year`
- `current_number`
- `updated_at`

Format chứng từ: `<PREFIX>-<COMPANY_CODE>-<YYYY>-<NNNNNN>`.

Quy tắc:
- Reset theo năm.
- Sequence theo `company + prefix + year`.
- Không nhét warehouse vào mã chứng từ.

Ví dụ:
- `SC-NT-2026-000001`
- `DC-NT-2026-000001`
- `DB-NT-2026-000001`

## 29. Ghi chú thiết kế
- `vendor_serial` không dùng làm khóa thao tác chính cho serial item.
- Mã thao tác chính ngoài hiện trường nên là `internal_serial_code` + QR nội bộ.
- `qty_available = qty_on_hand - qty_reserved_repair - qty_reserved_sales`.
