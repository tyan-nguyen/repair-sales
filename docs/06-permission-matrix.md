# 06. Permission Matrix

## 1. Vai trò gợi ý
- `REQUESTER_REPAIR`
- `MANAGER_ASSET`
- `REPAIR_TECH`
- `REPAIR_MANAGER`
- `WAREHOUSE_KEEPER`
- `PURCHASING`
- `SALES`
- `COST_APPROVER_L1`
- `COST_APPROVER_L2`
- `COST_APPROVER_L3`
- `ADMIN`

## 2. Ma trận quyền cấp cao

| Hành động | Requester | Manager Asset | Repair Tech | Warehouse | Purchasing | Sales | Approver | Admin |
|---|---|---|---|---|---|---|---|---|
| Tạo phiếu sự cố | X | X |  |  |  |  |  | X |
| Xác nhận phiếu sự cố |  | X |  |  |  |  |  | X |
| Chẩn đoán |  |  | X |  |  |  |  | X |
| Chọn phương án |  |  | X |  |  |  |  | X |
| Tạo yêu cầu vật tư sửa |  |  | X |  |  |  |  | X |
| Giữ hàng cho sửa |  |  |  | X |  |  |  | X |
| Xuất kho cho sửa |  |  |  | X |  |  |  | X |
| Tạo đơn mua |  |  |  |  | X |  |  | X |
| Nhận hàng / nhập kho |  |  |  | X | X |  |  | X |
| Tạo đơn bán |  |  |  |  |  | X |  | X |
| Giữ hàng cho bán |  |  |  | X |  | X |  | X |
| Xuất bán |  |  |  | X |  | X |  | X |
| Tạo đề nghị chi |  | X | X |  |  |  |  | X |
| Duyệt chi |  |  |  |  |  |  | X | X |
| Cấu hình master data |  |  |  |  |  |  |  | X |

## 3. Quyền theo phạm vi
Ngoài role, hệ thống phải hỗ trợ scope:
- theo công ty
- theo bộ phận
- theo kho
- theo hạn mức tiền

## 4. Quy tắc đặc biệt
1. Chỉ người có quyền mới được phá reserve.
2. Chỉ approver hợp lệ mới duyệt được cấp duyệt tương ứng.
3. Warehouse keeper chỉ thao tác được trên kho được cấp.
4. Admin không thay thế workflow; admin chỉ là quyền cấu hình và xử lý ngoại lệ.
