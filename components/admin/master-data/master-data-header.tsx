import Link from "next/link";

type MasterDataHeaderProps = {
  title: string;
  description: string;
  actions?: React.ReactNode;
};

export function MasterDataHeader({ title, description, actions }: MasterDataHeaderProps) {
  return (
    <div className="space-y-3">
      <Link className="text-sm font-medium text-teal-700 hover:text-teal-800" href="/admin/master-data">
        Quay lại danh mục nền tảng
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-950">{title}</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{description}</p>
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
    </div>
  );
}
