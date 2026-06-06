# Kho phụ tùng - Sửa chữa - Bán hàng - Duyệt chi

Web app nội bộ quản lý kho phụ tùng, sửa chữa, mua hàng, bán hàng và duyệt chi.

## Tech stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- Supabase Auth
- Vercel-ready structure

## Local setup

```bash
npm install
cp .env.local.example .env.local
npm run dev
```

Mở `http://localhost:3000`.

## Env setup

Tạo project Supabase, bật Email/Password Auth, rồi điền:

```bash
NEXT_PUBLIC_SUPABASE_URL=your-supabase-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Phase 1 chưa dùng server secret key.

## Supabase

Auth được khởi tạo bằng `@supabase/ssr`:

- `lib/supabase/browser.ts` cho client components.
- `lib/supabase/server.ts` cho server components và protected layout.

Phase 1 đã có migration master/config foundation:

- `supabase/migrations/202604220001_phase1_master_data_foundation.sql`
- `supabase/seed/001_phase1_master_data_seed.sql`
- `supabase/seed.sql`

Chạy bằng Supabase CLI:

```bash
supabase start
supabase db reset
```

Hoặc apply lên dev project đã link:

```bash
supabase db push
```

Sau đó chạy seed bằng SQL Editor của Supabase hoặc bằng `psql`:

```bash
psql "$SUPABASE_DB_URL" -f supabase/seed/001_phase1_master_data_seed.sql
```

## Folder structure

```text
app/
  (auth)/login/
  (protected)/
    dashboard/
    inventory/
    repair/
    procurement/
    sales/
    cost-approval/
    admin/
components/
  auth/
  layout/
  shared/
  ui/
  inventory/
  repair/
  sales/
lib/
  auth/
  db/
  supabase/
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

## Current scope

- Login page cơ bản.
- Protected dashboard layout.
- Sidebar module: Inventory, Repair, Procurement, Sales, Cost Approval, Admin.
- Placeholder pages để nối business logic ở các phase sau.
- Phase 1 Supabase schema foundation cho master data, approval policy config, document sequences.

## Not included yet

- Inventory transactions.
- Stock balances.
- Serial records.
- Reservations.
- Repair workflow.
- Sales workflow.
- Purchase workflow.
- Approval runtime logs.
- Workflow kho, sửa chữa, mua hàng, bán hàng, duyệt chi.
- Role-based authorization sâu.
- QR/serial logic.
