import Link from "next/link";

const adminGroups = [
  {
    title: "Người dùng & phân quyền",
    note: "Vào đây để quản lý user profile, role, đội sửa chữa và phạm vi tài sản trong phần mềm.",
    links: [
      { href: "/admin/users", label: "Người dùng & hồ sơ" },
      { href: "/admin/asset-scopes", label: "Quyền & phạm vi tài sản" },
    ],
  },
  {
    title: "Danh mục & hồ sơ tài sản",
    note: "Vào đây để tạo danh mục nền, chỉnh hồ sơ tài sản và mở dossier của từng tài sản.",
    links: [
      { href: "/admin/master-data", label: "Danh mục nền tảng" },
      { href: "/admin/master-data/assets", label: "Tài sản / xe" },
    ],
  },
];

export default function AdminPage() {
  return (
    <section className="space-y-6">
      <div>
        <p className="text-sm font-medium text-teal-700">Quản trị</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Trung tâm thiết lập</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Chọn đúng khu để quản lý user, quyền trong phần mềm, danh mục tài sản và hồ sơ tài sản mà không bị lẫn giữa các nhóm chức năng.
        </p>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {adminGroups.map((group) => (
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm" key={group.title}>
            <div className="border-b border-slate-200 px-6 py-5">
              <h2 className="text-xl font-semibold text-slate-950">{group.title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{group.note}</p>
            </div>

            <div className="flex flex-wrap gap-3 px-6 py-5">
              {group.links.map((link) => (
                <Link
                  className="inline-flex rounded-xl border border-teal-300 px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50"
                  href={link.href}
                  key={link.href}
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}
