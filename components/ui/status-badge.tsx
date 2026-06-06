import { cn } from "@/lib/utils/cn";

type StatusTone = "default" | "success" | "warning" | "danger" | "primary";

const toneClassMap: Record<StatusTone, string> = {
  danger: "bg-[color:var(--danger-soft)] text-[color:var(--danger)] border-[color:var(--danger)]/15",
  default: "bg-slate-100 text-slate-700 border-slate-200",
  primary: "bg-[color:var(--primary)]/10 text-[color:var(--primary)] border-[color:var(--primary)]/15",
  success: "bg-[color:var(--success-soft)] text-[color:var(--success)] border-[color:var(--success)]/15",
  warning: "bg-[color:var(--warning-soft)] text-[color:var(--warning)] border-[color:var(--warning)]/15",
};

export function StatusBadge({
  children,
  className,
  tone = "default",
}: {
  children: React.ReactNode;
  className?: string;
  tone?: StatusTone;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]",
        toneClassMap[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
