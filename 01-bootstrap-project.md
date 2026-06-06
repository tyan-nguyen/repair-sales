# Prompt 01 – Bootstrap project hoàn chỉnh cho Codex

Copy nguyên prompt bên dưới vào Codex.

---

Bạn đang giúp tôi bootstrap một dự án web app nội bộ cho bài toán **kho phụ tùng ô tô nhiều kho / nhiều location**, phục vụ đồng thời:
1. **Sửa chữa nội bộ xe/tài sản**
2. **Bán phụ tùng**
3. **Mua hàng / nhập kho**
4. **Đề nghị chi từ nhánh sửa chữa và duyệt chi**

## 1) Bối cảnh nghiệp vụ
- Đây là phần mềm nội bộ cho doanh nghiệp.
- Cùng một item có thể:
  - mua về nhập kho
  - bán cho khách
  - xuất cho sửa chữa nội bộ
  - lắp lên tài sản/xe
  - tháo ra thu hồi
- Hệ thống phải hỗ trợ nhiều kho / nhiều location / nhiều trạng thái hàng hóa.
- Chúng tôi sẽ build theo hướng:
  - **Inventory Core chung**
  - rồi nối thêm các nhánh **Repair**, **Sales**, **Procurement**, **Cost Approval**

## 2) Stack công nghệ bắt buộc
Hãy bootstrap dự án theo stack sau:
- **Next.js** mới nhất dùng **App Router**
- **TypeScript**
- **Tailwind CSS**
- **shadcn/ui**
- **Supabase** cho database/auth/storage
- phù hợp deploy lên **Vercel**

## 3) Mục tiêu của prompt này
Prompt này **chỉ bootstrap khung dự án**, chưa làm logic nghiệp vụ chi tiết.

Tôi muốn sau khi xong prompt này, dự án phải có:
- cấu trúc thư mục sạch, có thể mở rộng theo module
- kết nối Supabase cơ bản
- login page cơ bản
- protected dashboard layout
- sidebar cho các module chính
- một số page placeholder để sau này làm tiếp
- file README setup rõ ràng
- không làm business logic sâu ở bước này

## 4) Yêu cầu kiến trúc thư mục
Hãy tổ chức project gần như sau (có thể điều chỉnh hợp lý nhưng phải giữ tư duy module hóa):

```text
app/
  (auth)/
  dashboard/
  inventory/
  repair/
  procurement/
  sales/
  cost-approval/
  admin/

components/
  ui/
  inventory/
  repair/
  sales/
  shared/

lib/
  auth/
  db/
  inventory/
  repair/
  sales/
  procurement/
  approval/
  utils/

supabase/
  migrations/
  seed/
  policies/

docs/
prompts/
```

## 5) Yêu cầu routing
Tạo các route/page placeholder tối thiểu:
- `/login`
- `/dashboard`
- `/inventory`
- `/repair`
- `/procurement`
- `/sales`
- `/cost-approval`
- `/admin`

Mỗi page module có thể chỉ là placeholder page ở bước này, nhưng phải:
- dùng chung layout dashboard
- hiển thị tên module rõ ràng
- chuẩn bị sẵn nơi để sau này gắn list/filter/form

## 6) Authentication ở mức bootstrap
Tạo auth flow cơ bản:
- login page
- kiểm tra session
- route protection cơ bản cho dashboard/module pages
- logout button cơ bản

Yêu cầu:
- nếu chưa login thì không vào dashboard/module pages được
- nếu đã login thì vào `/dashboard`
- auth có thể dùng Supabase Auth
- chưa cần role-based authorization sâu ở bước này

## 7) Dashboard layout
Tạo layout dashboard có:
- sidebar trái
- topbar đơn giản
- nội dung main
- sidebar có menu:
  - Dashboard
  - Inventory
  - Repair
  - Procurement
  - Sales
  - Cost Approval
  - Admin

Yêu cầu UI:
- gọn, sạch, hiện đại
- dễ dùng cho phần mềm nội bộ
- dùng shadcn/ui nếu phù hợp
- responsive ở mức cơ bản

## 8) Chuẩn code
Yêu cầu:
- TypeScript strict-friendly
- code tách file rõ ràng
- có utility functions hợp lý
- có server/client boundary rõ ràng
- không nhét toàn bộ logic vào một file
- có comments ngắn ở chỗ cần thiết
- có error handling cơ bản
- không hardcode lung tung

## 9) Supabase integration
Thiết lập:
- helper tạo Supabase client cho server
- helper tạo Supabase client cho browser/client
- env variables được đọc từ `.env.local.example`

Tạo file ví dụ cho các biến:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Nếu cần thêm secret/server env thì giải thích rõ trong README.

## 10) README bắt buộc phải có
Tạo README với các phần:
- project overview
- tech stack
- local setup
- env setup
- run dev
- connect Supabase
- deploy notes
- folder structure explanation
- next steps

## 11) Những gì KHÔNG làm ở prompt này
Không làm trong bước bootstrap:
- schema nghiệp vụ đầy đủ
- item master CRUD
- stock transaction logic
- repair workflow
- sales workflow
- cost approval workflow
- role/permission matrix sâu
- QR/serial logic

Những phần đó sẽ làm ở các prompt sau.

## 12) Deliverables tôi cần
Hãy trả ra đầy đủ:
1. cây thư mục chính
2. toàn bộ file code cần tạo/chỉnh cho bootstrap
3. README rõ ràng
4. hướng dẫn chạy local
5. ghi chú phần nào đang là placeholder
6. nếu cần package mới thì cập nhật `package.json`

## 13) Acceptance criteria
Chỉ coi là xong khi:
- `npm install` chạy được
- `npm run dev` chạy được
- login page có sẵn
- dashboard layout có sẵn
- các route module vào được sau login
- logout hoạt động
- code organized theo module
- sẵn sàng để làm tiếp Prompt 02 cho schema master data

## 14) Cách trả lời
- Trả lời như một developer đang giao code hoàn chỉnh
- Nếu có quyết định kỹ thuật, nêu ngắn gọn lý do
- Ưu tiên code dùng được ngay với ít chỉnh sửa nhất
- Không bỏ sót file quan trọng
- Không chỉ đưa dàn ý; hãy đưa ra code/files cụ thể

Bắt đầu bootstrap dự án ngay.
