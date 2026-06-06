"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Option } from "@/lib/vertical-slice/options";

export const controlClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100";

export function Field({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <label className="space-y-2 text-sm">
      <span className="font-medium text-slate-800">{label}</span>
      {children}
    </label>
  );
}

export function Select({
  className,
  disabled,
  includeBlank = true,
  onChange,
  options,
  value,
}: {
  className?: string;
  disabled?: boolean;
  includeBlank?: boolean;
  onChange: (value: string) => void;
  options: Option[];
  value: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedOption = useMemo(() => options.find((option) => option.value === value) ?? null, [options, value]);
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery(selectedOption?.label ?? "");
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [selectedOption]);

  const filteredOptions = options.filter((option) => option.label.toLowerCase().includes(query.toLowerCase().trim()));

  function selectValue(nextValue: string) {
    const nextOption = options.find((option) => option.value === nextValue) ?? null;
    onChange(nextValue);
    setQuery(nextOption?.label ?? "");
    setIsOpen(false);
  }

  return (
    <div className="relative" ref={containerRef}>
      <input
        className={`${controlClass} pr-9 ${className ?? ""}`}
        disabled={disabled}
        value={isOpen ? query : selectedOption?.label ?? ""}
        onChange={(event) => {
          setQuery(event.target.value);
          setIsOpen(true);
        }}
        onFocus={() => {
          if (!disabled) {
            setQuery("");
            setIsOpen(true);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setIsOpen(false);
            setQuery(selectedOption?.label ?? "");
          }
          if (event.key === "Enter") {
            event.preventDefault();
            if (includeBlank && query.trim() === "") {
              selectValue("");
              return;
            }
            if (filteredOptions.length === 1) {
              selectValue(filteredOptions[0].value);
            }
          }
        }}
        placeholder={includeBlank ? "Chọn..." : ""}
      />
      <button
        aria-label="Mở danh sách"
        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-slate-400 hover:text-slate-700 disabled:cursor-not-allowed"
        disabled={disabled}
        onClick={() => {
          if (isOpen) {
            setIsOpen(false);
            setQuery("");
          } else {
            setQuery("");
            setIsOpen(true);
          }
        }}
        type="button"
      >
        <svg className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 20 20">
          <path d="m5 8 5 5 5-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
        </svg>
      </button>
      {isOpen ? (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          {includeBlank ? (
            <button
              className="block w-full px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50"
              onMouseDown={(event) => {
                event.preventDefault();
                selectValue("");
              }}
              type="button"
            >
              Chọn...
            </button>
          ) : null}
          {filteredOptions.length > 0 ? (
            filteredOptions.map((option) => (
              <button
                className={`block w-full px-3 py-2 text-left text-sm hover:bg-slate-50 ${
                  option.value === value ? "bg-slate-50 font-semibold text-slate-950" : "text-slate-700"
                }`}
                key={option.value}
                onMouseDown={(event) => {
                  event.preventDefault();
                  selectValue(option.value);
                }}
                type="button"
              >
                {option.label}
              </button>
            ))
          ) : (
            <p className="px-3 py-2 text-sm text-slate-500">Không có kết quả phù hợp.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function Notice({ message, tone }: { message: string | null; tone: "error" | "success" }) {
  if (!message) return null;

  return (
    <p
      className={
        tone === "error"
          ? "rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          : "rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
      }
    >
      {message}
    </p>
  );
}

export function MenuFlyout({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`absolute right-0 z-40 rounded-md border border-slate-200 bg-white py-1 shadow-lg ${className ?? ""}`}>
      {children}
    </div>
  );
}

export function MenuAction({
  children,
  disabled,
  onClick,
  tone,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  tone?: string;
}) {
  const toneClass = tone === "danger" ? "text-red-700 hover:bg-red-50" : "text-slate-700 hover:bg-slate-50";

  return (
    <button
      className={`block w-full px-3 py-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-50 ${toneClass}`}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

export function CenterModal({
  actions,
  children,
  isOpen,
  onClose,
  title,
}: {
  actions: React.ReactNode;
  children: React.ReactNode;
  isOpen: boolean;
  onClose: () => void;
  title: string;
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 py-6">
      <div className="w-full max-w-3xl rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-lg font-bold text-slate-950">{title}</h3>
          </div>
          <button
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:border-slate-400 hover:text-slate-900"
            onClick={onClose}
            type="button"
          >
            Đóng
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        <div className="flex justify-end gap-3 border-t border-slate-200 px-5 py-4">{actions}</div>
      </div>
    </div>
  );
}
