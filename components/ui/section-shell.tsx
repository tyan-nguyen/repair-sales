import { cn } from "@/lib/utils/cn";

export function SectionShell({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-[var(--radius-card)] border border-slate-200 bg-white px-5 py-5 shadow-[var(--shadow-card)] md:px-6",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function SegmentedTabs<T extends string>({
  active,
  items,
  onChange,
}: {
  active: T;
  items: Array<{ label: string; value: T }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2 rounded-[22px] border border-slate-200 bg-white p-2 shadow-[var(--shadow-card)]">
      {items.map((item) => (
        <button
          className={cn(
            "inline-flex h-11 items-center justify-center rounded-[16px] px-4 text-sm font-semibold transition",
            active === item.value
              ? "bg-[color:var(--primary)] text-white"
              : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
          )}
          key={item.value}
          onClick={() => onChange(item.value)}
          type="button"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function DataTableShell({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("overflow-hidden rounded-[24px] border border-slate-200 bg-white", className)}>
      {children}
    </div>
  );
}
