"use client";

import Link from "next/link";
import { ReactNode } from "react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { formatBoolean, MasterDataOption, MasterDataRow, normalizeCode } from "@/lib/master-data/schema";
import { CheckboxControl, FieldShell, inputClassName, SelectControl, StatusMessage } from "./form-controls";
import { MasterDataHeader } from "./master-data-header";

export type ReferenceConfig = {
  idColumn: string;
  labelColumn: string;
  table: string;
};

export type FieldConfig = {
  autoCode?: {
    digits?: number;
    prefix: string;
  };
  autoUppercase?: boolean;
  defaultValue?: boolean | number | string | null;
  hiddenInTable?: boolean;
  label: string;
  layout?: {
    md?: 1 | 2 | 3 | 4 | 5 | 6;
    xl?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
  };
  name: string;
  options?: MasterDataOption[];
  reference?: string;
  required?: boolean;
  type: "checkbox" | "email" | "number" | "select" | "textarea" | "text";
};

type FilterConfig = {
  label: string;
  name: string;
  options?: MasterDataOption[];
  reference?: string;
  type: "boolean" | "select";
};

type CrudPageProps = {
  detailBasePath?: string;
  description: string;
  fields: FieldConfig[];
  filters?: FilterConfig[];
  extraFormFields?: ReactNode;
  orderBy: string;
  onAfterSave?: (savedRow: MasterDataRow, editingId: string | null) => Promise<void> | void;
  onEditRow?: (row: MasterDataRow) => Promise<void> | void;
  onResetForm?: () => void;
  primaryKey: string;
  references?: Record<string, ReferenceConfig>;
  searchFields: string[];
  table: string;
  title: string;
  transformBeforeSave?: (payload: MasterDataRow) => MasterDataRow;
  validateBeforeSave?: (payload: MasterDataRow) => string | null;
};

type ReferenceState = Record<string, MasterDataOption[]>;

function emptyFilters(filters: FilterConfig[] = []) {
  return filters.reduce<Record<string, string>>((acc, filter) => {
    acc[filter.name] = "";
    return acc;
  }, {});
}

function getInitialForm(fields: FieldConfig[]) {
  return fields.reduce<MasterDataRow>((acc, field) => {
    acc[field.name] = field.defaultValue ?? (field.type === "checkbox" ? false : "");
    return acc;
  }, {});
}

function getValue(row: MasterDataRow, field: FieldConfig) {
  const value = row[field.name];
  if (field.type === "checkbox") {
    return Boolean(value);
  }
  if (value === null || value === undefined) {
    return "";
  }
  return String(value);
}

function getStringValue(row: MasterDataRow, field: FieldConfig) {
  const value = getValue(row, field);
  return typeof value === "boolean" ? String(value) : value;
}

function displayValue(row: MasterDataRow, field: FieldConfig, referenceOptions: ReferenceState) {
  const value = row[field.name];

  if (field.type === "checkbox") {
    return formatBoolean(value);
  }

  if (field.reference) {
    return referenceOptions[field.reference]?.find((option) => option.value === value)?.label ?? String(value ?? "");
  }

  if (field.options) {
    return field.options.find((option) => option.value === value)?.label ?? String(value ?? "");
  }

  return String(value ?? "");
}

function buildPayload(fields: FieldConfig[], form: MasterDataRow) {
  return fields.reduce<MasterDataRow>((acc, field) => {
    const value = form[field.name];

    if (field.type === "checkbox") {
      acc[field.name] = Boolean(value);
      return acc;
    }

    if (field.type === "number") {
      acc[field.name] = value === "" || value === null || value === undefined ? null : Number(value);
      return acc;
    }

    if (field.autoCode) {
      acc[field.name] = value === "" || value === null || value === undefined ? null : normalizeCode(value);
      return acc;
    }

    if (field.autoUppercase) {
      acc[field.name] = normalizeCode(value);
      return acc;
    }

    acc[field.name] = value === "" ? null : value;
    return acc;
  }, {});
}

function applyRequiredReferenceDefaults(
  fields: FieldConfig[],
  form: MasterDataRow,
  referenceOptions: ReferenceState,
) {
  return fields.reduce<MasterDataRow>((acc, field) => {
    if (field.type === "select" && field.required && (acc[field.name] === "" || acc[field.name] === null || acc[field.name] === undefined)) {
      if (field.reference) {
        acc[field.name] = referenceOptions[field.reference]?.[0]?.value ?? "";
      } else {
        acc[field.name] = field.options?.[0]?.value ?? "";
      }
    }
    return acc;
  }, { ...form });
}

function filterRows(rows: MasterDataRow[], search: string, filters: Record<string, string>, searchFields: string[]) {
  const normalizedSearch = search.trim().toLowerCase();

  return rows.filter((row) => {
    const matchesSearch =
      !normalizedSearch ||
      searchFields.some((fieldName) =>
        String(row[fieldName] ?? "")
          .toLowerCase()
          .includes(normalizedSearch),
      );

    const matchesFilters = Object.entries(filters).every(([fieldName, filterValue]) => {
      if (!filterValue) {
        return true;
      }

      if (filterValue === "true" || filterValue === "false") {
        return String(Boolean(row[fieldName])) === filterValue;
      }

      return String(row[fieldName] ?? "") === filterValue;
    });

    return matchesSearch && matchesFilters;
  });
}

function fieldLayoutClass(field: FieldConfig) {
  const mdSpanMap: Record<1 | 2 | 3 | 4 | 5 | 6, string> = {
    1: "md:col-span-1",
    2: "md:col-span-2",
    3: "md:col-span-3",
    4: "md:col-span-4",
    5: "md:col-span-5",
    6: "md:col-span-6",
  };
  const xlSpanMap: Record<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12, string> = {
    1: "xl:col-span-1",
    2: "xl:col-span-2",
    3: "xl:col-span-3",
    4: "xl:col-span-4",
    5: "xl:col-span-5",
    6: "xl:col-span-6",
    7: "xl:col-span-7",
    8: "xl:col-span-8",
    9: "xl:col-span-9",
    10: "xl:col-span-10",
    11: "xl:col-span-11",
    12: "xl:col-span-12",
  };

  return [
    field.layout?.md ? mdSpanMap[field.layout.md] : "md:col-span-3",
    field.layout?.xl ? xlSpanMap[field.layout.xl] : "xl:col-span-4",
  ].join(" ");
}

function buildSuggestedAutoCode(
  rows: MasterDataRow[],
  fieldName: string,
  prefix: string,
  digits = 4,
  editingId: string | null,
  primaryKey: string,
) {
  const pattern = new RegExp(`^${prefix}_(\\d{${digits}})$`);
  const nextNumber =
    rows
      .filter((row) => String(row[primaryKey] ?? "") !== String(editingId ?? ""))
      .reduce((max, row) => {
        const value = String(row[fieldName] ?? "");
        const match = value.match(pattern);
        if (!match) {
          return max;
        }
        return Math.max(max, Number(match[1]));
      }, 0) + 1;

  return `${prefix}_${String(nextNumber).padStart(digits, "0")}`;
}

export function CrudPage({
  detailBasePath,
  description,
  fields,
  filters = [],
  extraFormFields,
  orderBy,
  onAfterSave,
  onEditRow,
  onResetForm,
  primaryKey,
  references = {},
  searchFields,
  table,
  title,
  transformBeforeSave,
  validateBeforeSave,
}: CrudPageProps) {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [rows, setRows] = useState<MasterDataRow[]>([]);
  const [referenceOptions, setReferenceOptions] = useState<ReferenceState>({});
  const [search, setSearch] = useState("");
  const [filterValues, setFilterValues] = useState(() => emptyFilters(filters));
  const [form, setForm] = useState<MasterDataRow>(() => getInitialForm(fields));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const visibleFields = fields.filter((field) => !field.hiddenInTable);
  const visibleRows = filterRows(rows, search, filterValues, searchFields);
  const autoCodePreview = useMemo(
    () =>
      fields.reduce<Record<string, string>>((acc, field) => {
        if (!field.autoCode) {
          return acc;
        }
        acc[field.name] = buildSuggestedAutoCode(
          rows,
          field.name,
          field.autoCode.prefix,
          field.autoCode.digits,
          editingId,
          primaryKey,
        );
        return acc;
      }, {}),
    [editingId, fields, primaryKey, rows],
  );

  async function loadData() {
    setErrorMessage(null);
    setIsLoading(true);

    const referenceEntries = await Promise.all(
      Object.entries(references).map(async ([key, reference]) => {
        const { data, error } = await supabase
          .from(reference.table)
          .select("*")
          .order(reference.labelColumn, { ascending: true });

        if (error) {
          throw error;
        }

        const options = (data ?? []).map((row) => {
          const refRow = row as unknown as Record<string, string>;
          return {
            label: refRow[reference.labelColumn],
            value: refRow[reference.idColumn],
          };
        });

        return [key, options] as const;
      }),
    );

    const { data, error } = await supabase.from(table).select("*").order(orderBy, { ascending: true });

    if (error) {
      setErrorMessage(error.message);
      setIsLoading(false);
      return;
    }

    setReferenceOptions(Object.fromEntries(referenceEntries));
    setRows((data ?? []) as MasterDataRow[]);
    setForm((current) => applyRequiredReferenceDefaults(fields, current, Object.fromEntries(referenceEntries)));
    setIsLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData().catch((error: Error) => {
      setErrorMessage(error.message);
      setIsLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table]);

  function resetForm() {
    setForm(getInitialForm(fields));
    setEditingId(null);
    onResetForm?.();
  }

  async function editRow(row: MasterDataRow) {
    setEditingId(String(row[primaryKey]));
    setForm(
      fields.reduce<MasterDataRow>((acc, field) => {
        acc[field.name] = row[field.name] ?? (field.type === "checkbox" ? false : "");
        return acc;
      }, {}),
    );
    setSuccessMessage(null);
    setErrorMessage(null);
    await onEditRow?.(row);
  }

  async function saveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);

    const formWithDefaults = applyRequiredReferenceDefaults(fields, form, referenceOptions);
    setForm(formWithDefaults);

    let payload = buildPayload(fields, formWithDefaults);
    fields.forEach((field) => {
      if (!field.autoCode || editingId) {
        return;
      }
      payload[field.name] = autoCodePreview[field.name];
    });
    payload = transformBeforeSave ? transformBeforeSave(payload) : payload;

    const validationMessage = validateBeforeSave ? validateBeforeSave(payload) : null;
    if (validationMessage) {
      setErrorMessage(validationMessage);
      setIsSaving(false);
      return;
    }

    const result = editingId
      ? await supabase.from(table).update(payload).eq(primaryKey, editingId).select("*").single()
      : await supabase.from(table).insert(payload).select("*").single();

    if (result.error) {
      setIsSaving(false);
      setErrorMessage(result.error.message);
      return;
    }

    if (result.data) {
      try {
        await onAfterSave?.(result.data as MasterDataRow, editingId);
      } catch (error) {
        setIsSaving(false);
        setErrorMessage(error instanceof Error ? error.message : "Không lưu được dữ liệu liên quan.");
        return;
      }
    }

    setIsSaving(false);
    setSuccessMessage(editingId ? "Đã cập nhật thành công." : "Đã tạo mới thành công.");
    resetForm();
    await loadData();
  }

  async function toggleActive(row: MasterDataRow) {
    setErrorMessage(null);
    setSuccessMessage(null);

    const { error } = await supabase.from(table).update({ is_active: !row.is_active }).eq(primaryKey, row[primaryKey]);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setSuccessMessage("Đã cập nhật trạng thái.");
    await loadData();
  }

  function setFormValue(field: FieldConfig, value: boolean | string) {
    setForm((current) => ({
      ...current,
      [field.name]: field.autoUppercase && typeof value === "string" ? normalizeCode(value) : value,
    }));
  }

  return (
    <section className="space-y-6">
      <MasterDataHeader description={description} title={title} />

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <form className="grid gap-4 md:grid-cols-6 xl:grid-cols-12" onSubmit={saveForm}>
          {fields.map((field) => {
            if (field.type === "checkbox") {
              return (
                <div className={`flex items-end ${fieldLayoutClass(field)}`} key={field.name}>
                  <CheckboxControl
                    checked={Boolean(form[field.name])}
                    disabled={isSaving}
                    label={field.label}
                    onChange={(checked) => setFormValue(field, checked)}
                  />
                </div>
              );
            }

            if (field.type === "select") {
              return (
                <FieldShell className={fieldLayoutClass(field)} key={field.name} label={field.label}>
                  <SelectControl
                    disabled={isSaving}
                    includeBlank={!field.required}
                    onChange={(value) => setFormValue(field, value)}
                    options={field.reference ? referenceOptions[field.reference] ?? [] : field.options ?? []}
                    value={getStringValue(form, field)}
                  />
                </FieldShell>
              );
            }

            if (field.type === "textarea") {
              return (
                <FieldShell className={fieldLayoutClass(field)} key={field.name} label={field.label}>
                  <textarea
                    className={`${inputClassName} min-h-24`}
                    disabled={isSaving}
                    onChange={(event) => setFormValue(field, event.target.value)}
                    required={field.required}
                    value={getStringValue(form, field)}
                  />
                </FieldShell>
              );
            }

            return (
              <FieldShell className={fieldLayoutClass(field)} key={field.name} label={field.label}>
                <input
                  className={inputClassName}
                  disabled={isSaving || Boolean(field.autoCode)}
                  onChange={(event) => setFormValue(field, event.target.value)}
                  required={field.required}
                  type={field.type}
                  value={field.autoCode && !editingId ? (autoCodePreview[field.name] ?? "") : getStringValue(form, field)}
                />
              </FieldShell>
            );
          })}

          {extraFormFields}

          <div className="flex items-end justify-end gap-2 border-t border-slate-200 pt-4 md:col-span-6 xl:col-span-12">
            <button
              className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? "Đang lưu..." : editingId ? "Cập nhật" : "Tạo mới"}
            </button>
            {editingId ? (
              <button
                className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                disabled={isSaving}
                onClick={resetForm}
                type="button"
              >
                Hủy
              </button>
            ) : null}
          </div>
        </form>
      </div>

      <StatusMessage message={errorMessage} tone="error" />
      <StatusMessage message={successMessage} tone="success" />

      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="grid gap-3 border-b border-slate-200 p-4 md:grid-cols-3">
          <input
            className={inputClassName}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm kiếm..."
            value={search}
          />
          {filters.map((filter) => (
            <SelectControl
              includeBlank
              key={filter.name}
              onChange={(value) => setFilterValues((current) => ({ ...current, [filter.name]: value }))}
              options={
                filter.type === "boolean"
                  ? [
                      { label: "Đang hoạt động", value: "true" },
                      { label: "Ngưng hoạt động", value: "false" },
                    ]
                  : filter.reference
                    ? referenceOptions[filter.reference] ?? []
                    : filter.options ?? []
              }
              value={filterValues[filter.name] ?? ""}
            />
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                {visibleFields.map((field) => (
                  <th className="px-4 py-3" key={field.name}>
                    {field.label}
                  </th>
                ))}
                <th className="px-4 py-3">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td className="px-4 py-6 text-slate-500" colSpan={visibleFields.length + 1}>
                    Đang tải...
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td className="px-4 py-6 text-slate-500" colSpan={visibleFields.length + 1}>
                    Không có dữ liệu.
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => (
                  <tr className="align-top" key={String(row[primaryKey])}>
                    {visibleFields.map((field) => (
                      <td className="max-w-xs px-4 py-3 text-slate-700" key={field.name}>
                        {displayValue(row, field, referenceOptions)}
                      </td>
                    ))}
                    <td className="whitespace-nowrap px-4 py-3">
                      <button className="font-medium text-teal-700 hover:text-teal-800" onClick={() => void editRow(row)}>
                        Sửa
                      </button>
                      {detailBasePath ? (
                        <Link
                          className="ml-4 font-medium text-teal-700 hover:text-teal-800"
                          href={`${detailBasePath}/${String(row[primaryKey])}`}
                        >
                          Hồ sơ
                        </Link>
                      ) : null}
                      {"is_active" in row ? (
                        <button
                          className="ml-4 font-medium text-slate-600 hover:text-slate-950"
                          onClick={() => toggleActive(row)}
                        >
                          {row.is_active ? "Ngưng hoạt động" : "Kích hoạt"}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
