# 08. Implementation Roadmap

## 1. Phase 0 – Bootstrap project
Mục tiêu:
- tạo repo
- tạo project Next.js
- kết nối Supabase
- login/auth cơ bản
- layout dashboard khung

Definition of Done:
- login chạy được
- dashboard khung chạy được
- Supabase kết nối ổn
- repo có README và docs

## 2. Phase 1 – Master data nền tảng
Làm trước:
- company
- department
- role/user
- warehouse, bao gồm pseudo warehouse transit như `WH_TRANSIT`
- location
- item group
- item master
- uom / uom conversion
- vendor / customer
- asset/vehicle
- asset position

Definition of Done:
- CRUD master data chạy ổn
- item/warehouse/location/asset/user có thể tạo-sửa-khóa

## 3. Phase 2 – Inventory Core
Làm tiếp:
- stock balance
- stock transaction
- serial record
- purchase receipt
- reservation lifecycle
- atomic reserve RPC/DB transaction
- transfer out / pseudo warehouse transit / transfer in
- stock inquiry
- weighted average cost cho `QUANTITY`
- specific cost cho `SERIAL`

Definition of Done:
- nhập kho được
- điều chuyển được
- reserve được, chống race condition khi nhiều người cùng giữ tồn cuối
- tra cứu tồn đúng
- transaction log đúng

## 4. Phase 3 – Repair V1
Làm tiếp:
- repair request
- diagnosis
- repair plan
- issue to repair
- install/remove on asset
- recovery detail / quantity
- cost request
- approval policy và approval steps theo `company + cost_type + amount`

Definition of Done:
- tạo phiếu sửa được
- chẩn đoán được
- cấp phát vật tư cho sửa được
- thu hồi cơ bản được
- sinh đề nghị chi được

## 5. Phase 4 – Sales V1
Làm tiếp:
- sales order basic có subtotal, discount, tax, grand total
- sales order lines có giá, chiết khấu, thuế, reserved qty, issued qty
- reserve for sales
- issue to sales
- sales return basic

Definition of Done:
- tạo đơn bán được
- giữ hàng cho đơn bán được
- xuất bán được
- tồn kho phản ánh đúng

## 6. Phase 5 – Hardening & UX
Làm tiếp:
- QR label flow
- dashboard việc cần làm
- audit log rõ hơn
- báo cáo V1
- tối ưu mobile flow

## 7. Backlog ưu tiên cao nhất
1. Auth + user/role
2. Warehouse/location master
3. Item master
4. Stock balance + stock transaction
5. Purchase receipt
6. Reserve
7. Transfer
8. Repair request + diagnosis + plan
9. Issue to repair + install/remove + recovery
10. Cost request + approval
11. Sales order + issue to sales
