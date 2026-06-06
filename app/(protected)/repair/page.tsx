import Link from "next/link";

export default function RepairPage() {
  return (
    <section className="space-y-6">
      <div>
        <p className="text-sm font-medium text-teal-700">Vertical Slice 1</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Sửa chữa</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Luồng sửa chữa cơ bản: tạo phiếu sửa, chẩn đoán/phương án, yêu cầu vật tư số lượng, giữ/xuất kho và sinh đề nghị chi.
        </p>
      </div>

      <Link className="inline-flex rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800" href="/repair/requests">
        Mở phiếu sửa chữa
      </Link>
    </section>
  );
}
