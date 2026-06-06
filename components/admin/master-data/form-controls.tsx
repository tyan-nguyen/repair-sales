"use client";

import { MasterDataOption } from "@/lib/master-data/schema";

type FieldShellProps = {
  className?: string;
  children: React.ReactNode;
  label: string;
};

export function FieldShell({ children, className, label }: FieldShellProps) {
  return (
    <label className={`space-y-2 text-sm ${className ?? ""}`}>
      <span className="font-medium text-slate-800">{label}</span>
      {children}
    </label>
  );
}

export const inputClassName =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100 disabled:text-slate-500";

type SelectControlProps = {
  disabled?: boolean;
  includeBlank?: boolean;
  onChange: (value: string) => void;
  options: MasterDataOption[];
  value: string;
};

export function SelectControl({ disabled, includeBlank = true, onChange, options, value }: SelectControlProps) {
  return (
    <select
      className={inputClassName}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      value={value}
>
      {includeBlank ? <option value="">Chọn...</option> : null}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

type CheckboxControlProps = {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
};

export function CheckboxControl({ checked, disabled, label, onChange }: CheckboxControlProps) {
  return (
    <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
      <input
        checked={checked}
        className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
      {label}
    </label>
  );
}

type StatusMessageProps = {
  message: string | null;
  tone: "error" | "success";
};

export function StatusMessage({ message, tone }: StatusMessageProps) {
  if (!message) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed right-5 top-20 z-[120] max-w-md">
      <p
      className={
        tone === "error"
          ? "pointer-events-auto rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 shadow-lg shadow-red-100/70"
          : "pointer-events-auto rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 shadow-lg shadow-emerald-100/70"
      }
    >
      {message}
      </p>
    </div>
  );
}
