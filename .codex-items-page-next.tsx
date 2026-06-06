"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  CheckboxControl,
  FieldShell,
  inputClassName,
  SelectControl,
  StatusMessage,
} from "@/components/admin/master-data/form-controls";
import {
  MasterDataOption,
  MasterDataRow,
  formatBoolean,
  itemManageMethods,
  normalizeCode,
  recoveryMethods,
  toOptions,
} from "@/lib/master-data/schema";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type ReferenceState = {
  itemGroups: MasterDataOption[];
  uoms: MasterDataOption[];
};

const initialForm: MasterDataRow = {
  allow_direct_use_from_vendor: false,
  can_sell: false,
  can_use_for_repair: true,
  handling_uom_id: "",
  has_recovery: false,
  is_active: true,
  item_code: "",
  item_group_id: "",
  item_name: "",
  manage_method: itemManageMethods[0]?.value ?? "SERIAL",
  need_asset_install_tracking: false,
  need_location_control: true,
  primary_uom_id: "",
  recovery_method: recoveryMethods[0]?.value ?? "NONE",
};

const activeFilterOptions = [
  { label: "Tất cả", value: "" },
  { label: "Đang hoạt động", value: "true" },
  { label: "Ngưng hoạt động", value: "false" },
];

function buildSuggestedAutoCode(rows: MasterDataRow[], editingId: string | null) {
  const pattern = /^HH_(\d{4})$/;
  const nextNumber =
    rows
      .filter((row) => String(row.item_id ?? "") !== String(editingId ?? ""))
      .reduce((max, row) => {
        const value = String(row.item_code ?? "");
        const match = value.match(pattern);
        if (!match) {
          return max;
        }
        return Math.max(max, Number(match[1]));
      }, 0) + 1;

  return `HH_${String(nextNumber).padStart(4, "0")}`;
}

function buildPayload(form: MasterDataRow, editingId: string | null, autoCodePreview: string) {
  const payload: MasterDataRow = {
    allow_direct_use_from_vendor: Boolean(form.allow_direct_use_from_vendor),
    can_sell: Boolean(form.can_sell),
    can_use_for_repair: Boolean(form.can_use_for_repair),
    handling_uom_id: form.handling_uom_id === "" ? null : form.handling_uom_id,
    has_recovery: Boolean(form.has_recovery),
    is_active: Boolean(form.is_active),
    item_code: editingId ? normalizeCode(form.item_code) : autoCodePreview,
    item_group_id: form.item_group_id === "" ? null : form.item_group_id,
    item_name: form.item_name,
    manage_method: form.manage_method,
    need_asset_install_tracking: Boolean(form.need_asset_install_tracking),
    need_location_control: Boolean(form.need_location_control),
    primary_uom_id: form.primary_uom_id,
    recovery_method: form.recovery_method,
  };

  if (payload.manage_method === "SERVICE") {
    payload.has_recovery = false;
    payload.recovery_method = "NONE";
    payload.need_asset_install_tracking = false;
    payload.need_location_control = false;
  }

  if (!payload.has_recovery) {
    payload.recovery_method = "NONE";
  }

  if (payload.has_recovery && payload.recovery_method === "NONE") {
    payload.recovery_method = payload.manage_method === "SERIAL" ? "DETAIL" : "QUANTITY";
  }

  return payload;
}

function displayOptionLabel(options: MasterDataOption[], value: unknown) {
  return options.find((option) => option.value === value)?.label ?? String(value ?? "");
}

export default function ItemsPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [rows, setRows] = useState<MasterDataRow[]>([]);
  const [referenceOptions, setReferenceOptions] = useState<ReferenceState>({ itemGroups: [], uoms: [] });
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [form, setForm] = useState<MasterDataRow>(initialForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showCreatePanel, setShowCreatePanel] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const autoCodePreview = useMemo(() => buildSuggestedAutoCode(rows, editingId), [editingId, rows]);

  const visibleRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return rows.filter((row) => {
      const matchesSearch =
        !normalizedSearch ||
        [String(row.item_code ?? ""), String(row.item_name ?? "")]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);

      const matchesActive = !activeFilter || String(Boolean(row.is_active)) === activeFilter;

      return matchesSearch && matchesActive;
    });
  }, [activeFilter, rows, search]);

  async function loadData() {
    setErrorMessage(null);
    setIsLoading(true);

    const [itemGroupsResult, uomsResult, itemsResult] = await Promise.all([
      supabase.from("item_groups").select("*").order("item_group_name", { ascending: true }),
      supabase.from("uoms").select("*").order("uom_code", { ascending: true }),
      supabase.from("item_master").select("*").order("item_code", { ascending: true }),
    ]);

    if (itemGroupsResult.error || uomsResult.error || itemsResult.error) {
      setErrorMessage(
        itemGroupsResult.error?.message ??
          uomsResult.error?.message ??
          itemsResult.error?.message ??
          "Không tải được dữ liệu.",
      );
      setIsLoading(false);
      return;
    }

    setReferenceOptions({
      itemGroups: (itemGroupsResult.data ?? []).map((row) => ({
        label: row.item_group_name,
        value: row.item_group_id,
      })),
      uoms: (uomsResult.data ?? []).map((row) => ({
        label: row.uom_code,
        value: row.uom_id,
      })),
    });
    setRows((itemsResult.data ?? []) as MasterDataRow[]);
    setIsLoading(false);
  }

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resetForm() {
    setForm(initialForm);
    setEditingId(null);
    setShowAdvanced(false);
  }

  function closeCreatePanel() {
    resetForm();
    setShowCreatePanel(false);
    setErrorMessage(null);
    setSuccessMessage(null);
  }

  function openCreatePanel() {
    resetForm();
    setShowCreatePanel(true);
    setErrorMessage(null);
    setSuccessMessage(null);
  }

  function setFormValue(name: string, value: boolean | string) {
    setForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  async function handleEdit(row: MasterDataRow) {
    setEditingId(String(row.item_id));
    setForm({
      allow_direct_use_from_vendor: Boolean(row.allow_direct_use_from_vendor),
      can_sell: Boolean(row.can_sell),
      can_use_for_repair: Boolean(row.can_use_for_repair),
      handling_uom_id: row.handling_uom_id ?? "",
      has_recovery: Boolean(row.has_recovery),
      is_active: Boolean(row.is_active),
      item_code: row.item_code ?? "",
      item_group_id: row.item_group_id ?? "",
      item_name: row.item_name ?? "",
      manage_method: row.manage_method ?? itemManageMethods[0]?.value ?? "SERIAL",
      need_asset_install_tracking: Boolean(row.need_asset_install_tracking),
      need_location_control: Boolean(row.need_location_control),
      primary_uom_id: row.primary_uom_id ?? "",
      recovery_method: row.recovery_method ?? recoveryMethods[0]?.value ?? "NONE",
    });
    setShowAdvanced(true);
    setShowCreatePanel(true);
    setErrorMessage(null);
    setSuccessMessage(null);
  }

  async function handleToggleActive(row: MasterDataRow) {
    setErrorMessage(null);
    setSuccessMessage(null);

    const { error } = await supabase
      .from("item_master")
      .update({ is_active: !row.is_active })
      .eq("item_id", row.item_id);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setSuccessMessage("Đã cập nhật trạng thái.");
    await loadData();
  }

  async function saveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!String(form.item_name ?? "").trim()) {
      setErrorMessage("Tên hàng hóa là bắt buộc.");
      return;
    }

    if (!String(form.manage_method ?? "").trim()) {
      setErrorMessage("Cách quản lý là bắt buộc.");
      return;
    }

    if (!String(form.primary_uom_id ?? "").trim()) {
      setErrorMessage("Đơn vị chính là bắt buộc.");
      return;
    }

    const payload = buildPayload(form, editingId, autoCodePreview);

    if (payload.has_recovery && payload.recovery_method === "NONE") {
      setErrorMessage("Khi bật thu hồi, cách thu hồi phải là theo chi tiết hoặc theo số lượng.");
      return;
    }

    if (payload.manage_method === "SERVICE" && payload.need_asset_install_tracking) {
      setErrorMessage("Hàng hóa loại dịch vụ không cần theo dõi lắp trên tài sản.");
      return;
    }

    setIsSaving(true);

    const result = editingId
      ? await supabase.from("item_master").update(payload).eq("item_id", editingId).select("*").single()
      : await supabase.from("item_master").insert(payload).select("*").single();

    if (result.error) {
      setIsSaving(false);
      setErrorMessage(result.error.message);
      return;
    }

    setIsSaving(false);
    setSuccessMessage(editingId ? "Đã cập nhật thành công." : "Đã tạo mới thành công.");
    closeCreatePanel();
    await loadData();
  }

  return (
    <section className="space-y-6">
      <div className="space-y-6 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-3">
            <Link className="text-sm font-medium text-teal-700 hover:text-teal-800" href="/admin/master-data">
              Quay lại danh mục nền tảng
            </Link>
            <div className="space-y-2">
              <h1 className="text-3xl font-semibold text-slate-900 md:text-4xl">Danh mục hàng hóa</h1>
              <p className="max-w-3xl text-base text-slate-600">
                Khi mở vào sẽ hiện danh sách hàng hóa. Bấm <span className="font-semibold">Thêm mới</span> để mở form gồm
                thông tin cơ bản và thông tin nâng cao; bấm <span className="font-semibold">X</span> để đóng và quay lại
                danh sách.
              </p>
            </div>
          </div>

          {showCreatePanel ? (
            <button
              className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-slate-300 text-2xl font-medium text-slate-600 hover:bg-slate-100"
              onClick={closeCreatePanel}
              type="button"
            >
              ×
            </button>
          ) : (
            <button
              className="rounded-md bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800"
              onClick={openCreatePanel}
              type="button"
            >
              Thêm mới
            </button>
          )}
        </div>

        <StatusMessage message={errorMessage} tone="error" />
        <StatusMessage message={successMessage} tone="success" />

        {showCreatePanel ? (
          <div className="space-y-6 border-t border-slate-200 pt-6">
            <form className="space-y-6" onSubmit={saveForm}>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-5">
                <div className="mb-5 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">Tạo mới</div>
                  <h2 className="text-2xl font-semibold text-slate-900">1. Thông tin cơ bản</h2>
                  <p className="text-sm text-slate-600">
                    Nhập các thông tin cần thiết để tạo nhanh hàng hóa trước, phần nâng cao có thể mở thêm ở dưới.
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-6 xl:grid-cols-12">
                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Mã hàng hóa">
                    <input
                      className={inputClassName}
                      disabled
                      value={editingId ? String(form.item_code ?? "") : autoCodePreview}
                    />
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Tên hàng hóa">
                    <input
                      className={inputClassName}
                      disabled={isSaving}
                      onChange={(event) => setFormValue("item_name", event.target.value)}
                      required
                      value={String(form.item_name ?? "")}
                    />
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Nhóm hàng">
                    <SelectControl
                      disabled={isSaving}
                      includeBlank
                      onChange={(value) => setFormValue("item_group_id", value)}
                      options={referenceOptions.itemGroups}
                      value={String(form.item_group_id ?? "")}
                    />
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Cách quản lý">
                    <SelectControl
                      disabled={isSaving}
                      onChange={(value) => setFormValue("manage_method", value)}
                      options={toOptions(itemManageMethods)}
                      value={String(form.manage_method ?? "")}
                    />
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Đơn vị chính">
                    <SelectControl
                      disabled={isSaving}
                      onChange={(value) => setFormValue("primary_uom_id", value)}
                      options={referenceOptions.uoms}
                      value={String(form.primary_uom_id ?? "")}
                    />
                  </FieldShell>
                </div>
              </div>

              <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
                <button
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  onClick={() => setShowAdvanced((current) => !current)}
                  type="button"
                >
                  {showAdvanced ? "Ẩn thông tin nâng cao" : "Mở thông tin nâng cao"}
                </button>

                {showAdvanced ? (
                  <div className="space-y-5 border-t border-slate-200 pt-5">
                    <div className="space-y-2">
                      <h3 className="text-xl font-semibold text-slate-900">2. Thông tin nâng cao</h3>
                      <p className="text-sm text-slate-600">
                        Đây là các cấu hình mở rộng để dùng dần cho kho, sửa chữa, bán hàng và theo dõi lắp trên tài sản.
                      </p>
                    </div>

                    <div className="grid gap-4 md:grid-cols-6 xl:grid-cols-12">
                      <FieldShell className="md:col-span-3 xl:col-span-4" label="Cách thu hồi">
                        <SelectControl
                          disabled={isSaving || !Boolean(form.has_recovery)}
                          onChange={(value) => setFormValue("recovery_method", value)}
                          options={toOptions(recoveryMethods)}
                          value={String(form.recovery_method ?? "")}
                        />
                      </FieldShell>

                      <FieldShell className="md:col-span-3 xl:col-span-4" label="Đơn vị thao tác">
                        <SelectControl
                          disabled={isSaving}
                          includeBlank
                          onChange={(value) => setFormValue("handling_uom_id", value)}
                          options={referenceOptions.uoms}
                          value={String(form.handling_uom_id ?? "")}
                        />
                      </FieldShell>

                      {[
                        { label: "Được bán", name: "can_sell" },
                        { label: "Được dùng cho sửa chữa", name: "can_use_for_repair" },
                        { label: "Cho phép dùng trực tiếp từ nhà cung cấp", name: "allow_direct_use_from_vendor" },
                        { label: "Có thu hồi", name: "has_recovery" },
                        { label: "Cần quản lý vị trí kho", name: "need_location_control" },
                        { label: "Cần theo dõi lắp trên tài sản", name: "need_asset_install_tracking" },
                        { label: "Đang hoạt động", name: "is_active" },
                      ].map((field) => (
                        <div className="flex items-end md:col-span-3 xl:col-span-4" key={field.name}>
                          <CheckboxControl
                            checked={Boolean(form[field.name])}
                            disabled={isSaving}
                            label={field.label}
                            onChange={(checked) => setFormValue(field.name, checked)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSaving}
                  type="submit"
                >
                  {isSaving ? "Đang lưu..." : editingId ? "Cập nhật" : "Tạo mới"}
                </button>
                <button
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  disabled={isSaving}
                  onClick={closeCreatePanel}
                  type="button"
                >
                  Hủy
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-6 border-t border-slate-200 pt-6">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">Danh sách</div>
              <h2 className="text-2xl font-semibold text-slate-900">Hàng hóa hiện có</h2>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <input
                className={inputClassName}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tìm mã hàng, tên hàng..."
                value={search}
              />
              <SelectControl onChange={(value) => setActiveFilter(value)} options={activeFilterOptions} value={activeFilter} />
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Mã hàng hóa</th>
                    <th className="px-4 py-3">Tên hàng hóa</th>
                    <th className="px-4 py-3">Nhóm hàng</th>
                    <th className="px-4 py-3">Cách quản lý</th>
                    <th className="px-4 py-3">Được bán</th>
                    <th className="px-4 py-3">Dùng sửa chữa</th>
                    <th className="px-4 py-3">Hoạt động</th>
                    <th className="px-4 py-3">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoading ? (
                    <tr>
                      <td className="px-4 py-6 text-slate-500" colSpan={8}>
                        Đang tải...
                      </td>
                    </tr>
                  ) : visibleRows.length === 0 ? (
                    <tr>
                      <td className="px-4 py-6 text-slate-500" colSpan={8}>
                        Không có dữ liệu.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row) => (
                      <tr className="align-top" key={String(row.item_id)}>
                        <td className="px-4 py-3 font-medium text-slate-900">{String(row.item_code ?? "")}</td>
                        <td className="px-4 py-3 text-slate-700">{String(row.item_name ?? "")}</td>
                        <td className="px-4 py-3 text-slate-700">
                          {displayOptionLabel(referenceOptions.itemGroups, row.item_group_id)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {displayOptionLabel(toOptions(itemManageMethods), row.manage_method)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{formatBoolean(row.can_sell)}</td>
                        <td className="px-4 py-3 text-slate-700">{formatBoolean(row.can_use_for_repair)}</td>
                        <td className="px-4 py-3 text-slate-700">{formatBoolean(row.is_active)}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <button
                            className="font-medium text-teal-700 hover:text-teal-800"
                            onClick={() => void handleEdit(row)}
                            type="button"
                          >
                            Sửa
                          </button>
                          <button
                            className="ml-4 font-medium text-slate-600 hover:text-slate-950"
                            onClick={() => void handleToggleActive(row)}
                            type="button"
                          >
                            {row.is_active ? "Ngưng hoạt động" : "Kích hoạt"}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
