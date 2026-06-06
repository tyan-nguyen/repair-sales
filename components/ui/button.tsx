"use client";

import { cn } from "@/lib/utils/cn";

type ButtonVariant = "primary" | "outline" | "danger" | "ghost";
type ButtonSize = "sm" | "md" | "lg" | "icon";

const variantClassMap: Record<ButtonVariant, string> = {
  danger:
    "border border-[color:var(--danger)]/20 bg-[color:var(--danger-soft)] text-[color:var(--danger)] hover:bg-[color:var(--danger)]/12",
  ghost: "border border-transparent bg-transparent text-slate-700 hover:bg-slate-100",
  outline: "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
  primary: "border border-[color:var(--primary)] bg-[color:var(--primary)] text-white hover:bg-[color:var(--primary-hover)]",
};

const sizeClassMap: Record<ButtonSize, string> = {
  icon: "h-11 w-11 rounded-[var(--radius-button)] px-0 text-base",
  lg: "h-12 rounded-[var(--radius-button)] px-5 text-sm",
  md: "h-11 rounded-[var(--radius-button)] px-4 text-sm",
  sm: "h-10 rounded-[var(--radius-button)] px-3.5 text-sm",
};

export function Button({
  children,
  className,
  size = "md",
  variant = "primary",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  size?: ButtonSize;
  variant?: ButtonVariant;
}) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 font-semibold transition disabled:cursor-not-allowed disabled:opacity-45",
        variantClassMap[variant],
        sizeClassMap[size],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
