export default function DashboardPage() {
  return (
    <section className="space-y-6">
      <div>
        <p className="text-sm font-medium text-teal-700">Phase 0 dashboard</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Dashboard</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Khung dashboard cho hệ thống kho phụ tùng, sửa chữa, mua hàng, bán hàng và duyệt chi.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {["Inventory", "Repair", "Sales", "Cost Approval"].map((title) => (
          <div className="rounded-lg border border-slate-200 bg-white p-4" key={title}>
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
            <p className="mt-2 text-sm text-slate-500">Placeholder for later phase data.</p>
          </div>
        ))}
      </div>
    </section>
  );
}
