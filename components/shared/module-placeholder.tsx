type ModulePlaceholderProps = {
  title: string;
  description: string;
};

export function ModulePlaceholder({ title, description }: ModulePlaceholderProps) {
  return (
    <section className="space-y-6">
      <div>
        <p className="text-sm font-medium text-teal-700">Phase 0 placeholder</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">{title}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{description}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">List area</h2>
          <p className="mt-2 text-sm text-slate-500">Reserved for tables and quick filters.</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">Form area</h2>
          <p className="mt-2 text-sm text-slate-500">Reserved for create and edit flows.</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">Status area</h2>
          <p className="mt-2 text-sm text-slate-500">Reserved for workflow states and actions.</p>
        </div>
      </div>
    </section>
  );
}
