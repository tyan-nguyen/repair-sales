# 10. Technology Direction

## 1. Stack đề xuất
### Frontend
- Next.js (App Router)
- TypeScript
- Tailwind CSS
- shadcn/ui

### Backend / BaaS
- Supabase PostgreSQL
- Supabase Auth
- Supabase Storage

### Source control
- GitHub

### Deploy
- Vercel

### Hỗ trợ phân tích và phát triển
- ChatGPT: BA/PM/spec/testing support
- Codex: code generation, refactor, bug fix theo module

## 2. Vì sao chọn stack này
- phù hợp với cách làm `spec → prompt → code → test`
- dễ tách module
- dễ deploy bản test nhanh
- Supabase phù hợp cho CRUD, auth, storage, dữ liệu nghiệp vụ
- Next.js phù hợp cho web app nội bộ dùng cả desktop và mobile web

## 3. Môi trường
Khuyến nghị có 3 môi trường:
- `local/dev`
- `staging`
- `production`

## 4. Cấu trúc repo gợi ý
```text
phu-tung-repair-sales/
├─ app/
├─ components/
├─ lib/
├─ supabase/
│  ├─ migrations/
│  ├─ seed/
│  └─ policies/
├─ docs/
├─ prompts/
└─ package.json
```

## 5. Cách dùng Codex đúng
### Không nên
- giao làm cả ERP trong một lần
- để Codex tự suy diễn toàn bộ nghiệp vụ
- sửa trực tiếp trên production

### Nên
- giao theo module nhỏ
- mỗi prompt có: bối cảnh, phạm vi, dữ liệu, rule, output, acceptance criteria
- commit nhỏ và test theo vòng

## 6. Chu trình làm việc gợi ý
1. Bạn chốt nghiệp vụ bằng lời.
2. ChatGPT chuyển thành workflow + field list + rule + acceptance criteria.
3. Codex code một module nhỏ.
4. Commit GitHub, deploy staging.
5. Bạn test bằng ngôn ngữ nghiệp vụ.
6. ChatGPT chuyển feedback thành prompt sửa.
7. Codex sửa tiếp.
