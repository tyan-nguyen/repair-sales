import Link from "next/link";
import { masterDataNavSections } from "@/lib/master-data/nav";

const setupSequence = [
  "1. Bộ phận",
  "2. Quyền & phạm vi tài sản",
  "3. Nhà cung cấp",
  "4. Kho",
  "5. Vị trí kho",
  "6. Nhóm hàng hóa",
  "7. Đơn vị tính",
  "8. Danh mục hàng hóa",
  "9. Tài sản / xe",
  "10. Vị trí lắp trên tài sản",
];

export function MasterDataHome() {
  return (
    <section className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-6 py-5">
          <p className="text-sm font-medium text-teal-700">Quản trị</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950">Danh mục nền tảng</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            Tạo danh mục theo đúng thứ tự để tránh tình trạng màn sau thiếu dropdown hoặc phải quay lại nhập bổ sung ở nhiều nơi.
          </p>
        </div>

        <div className="px-6 py-4">
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
            {setupSequence.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        </div>
      </section>

      {masterDataNavSections.map((section) => (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm" key={section.key}>
          <div className="border-b border-slate-200 px-6 py-5">
            <h2 className="text-xl font-semibold text-slate-950">{section.title}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">{section.note}</p>
          </div>

          <div className="grid gap-4 px-6 py-5 md:grid-cols-2 xl:grid-cols-3">
            {section.items.map((item) => (
              <Link
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition hover:border-teal-600 hover:bg-white"
                href={item.href}
                key={item.href}
              >
                <h3 className="text-base font-semibold text-slate-950">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
