import Link from "next/link";

export default function InventoryPage() {
  return (
    <section className="space-y-6">
      <div>
        <p className="text-sm font-medium text-teal-700">Vertical Slice 1</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Kho</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Luồng kho cơ bản cho hàng hóa số lượng: nhập kho test và xem tồn. Không có serial, bán hàng, chuyển kho trong vòng này.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Link className="rounded-lg border border-slate-200 bg-white p-4 hover:border-teal-600" href="/inventory/receipt">
          <h2 className="font-semibold text-slate-950">Nhập kho cơ bản</h2>
          <p className="mt-2 text-sm text-slate-600">Nhập tồn cho item QUANTITY.</p>
        </Link>
        <Link className="rounded-lg border border-slate-200 bg-white p-4 hover:border-teal-600" href="/inventory/stock">
          <h2 className="font-semibold text-slate-950">Tra cứu tồn kho</h2>
          <p className="mt-2 text-sm text-slate-600">Xem tồn thực tế, đã giữ, khả dụng và giá vốn bình quân.</p>
        </Link>
      </div>
    </section>
  );
}
