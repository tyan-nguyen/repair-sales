"use client";

import { useEffect, useMemo, useState } from "react";

import { CheckboxControl, FieldShell, inputClassName, SelectControl, StatusMessage } from "@/components/admin/master-data/form-controls";
import { MasterDataHeader } from "@/components/admin/master-data/master-data-header";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type VendorRow = {
  address: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  bank_branch: string | null;
  bank_name: string | null;
  contact_email: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_title: string | null;
  created_at: string;
  credit_days: number | null;
  credit_limit: number | null;
  email: string | null;
  is_active: boolean;
  legal_representative: string | null;
  payable_account_code: string | null;
  payment_term_code: string | null;
  payment_terms: string | null;
  phone: string | null;
  tax_code: string | null;
  updated_at: string;
  vendor_code: string;
  vendor_id: string;
  vendor_name: string;
};

type ExpandedSection = "bank" | "contact" | "payment" | null;

type VendorFormState = {
  address: string;
  bank_account_name: string;
  bank_account_number: string;
  bank_branch: string;
  bank_name: string;
  contact_email: string;
  contact_name: string;
  contact_phone: string;
  contact_title: string;
  credit_days: string;
  credit_limit: string;
  email: string;
  is_active: boolean;
  legal_representative: string;
  payable_account_code: string;
  payment_term_code: string;
  payment_terms: string;
  phone: string;
  tax_code: string;
  vendor_code: string;
  vendor_name: string;
};

function emptyForm(): VendorFormState {
  return {
    address: "",
    bank_account_name: "",
    bank_account_number: "",
    bank_branch: "",
    bank_name: "",
    contact_email: "",
    contact_name: "",
    contact_phone: "",
    contact_title: "",
    credit_days: "",
    credit_limit: "",
    email: "",
    is_active: true,
    legal_representative: "",
    payable_account_code: "",
    payment_term_code: "",
    payment_terms: "",
    phone: "",
    tax_code: "",
    vendor_code: "",
    vendor_name: "",
  };
}

function normalizeCode(value: string) {
  return value.trim().toUpperCase();
}

function buildSuggestedVendorCode(vendors: VendorRow[], editingCode: string | null = null) {
  const pattern = /^NCC_(\d{4})$/;
  const nextNumber =
    vendors
      .filter((vendor) => vendor.vendor_code !== editingCode)
      .map((vendor) => {
        const match = vendor.vendor_code.match(pattern);
        return match ? Number(match[1]) : 0;
      })
      .reduce((maxValue, current) => Math.max(maxValue, current), 0) + 1;

  return `NCC_${String(nextNumber).padStart(4, "0")}`;
}

function trimOrNull(value: string) {
  const normalized = value.trim();
  return normalized ? normalized : null;
}

const paymentTermOptions = [
  { label: "Thanh toán ngay", value: "IMMEDIATE" },
  { label: "Công nợ theo hợp đồng", value: "CREDIT" },
  { label: "Tạm ứng + quyết toán", value: "ADVANCE_SETTLEMENT" },
  { label: "Khác", value: "OTHER" },
];

const payableAccountOptions = [
  { label: "331 - Phải trả cho người bán", value: "331" },
  { label: "336 - Phải trả nội bộ", value: "336" },
  { label: "338 - Phải trả, phải nộp khác", value: "338" },
];

const contactTitleOptions = [
  { label: "Ông", value: "MR" },
  { label: "Bà", value: "MS" },
  { label: "Anh/Chị", value: "MIXED" },
  { label: "Phòng ban", value: "DEPARTMENT" },
];

export default function VendorsPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [search, setSearch] = useState("");
  const [filterActive, setFilterActive] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [openActionMenuVendorId, setOpenActionMenuVendorId] = useState<string | null>(null);
  const [expandedSection, setExpandedSection] = useState<ExpandedSection>(null);
  const [form, setForm] = useState<VendorFormState>(emptyForm());

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!openActionMenuVendorId) {
      return;
    }

    function handleCloseActionMenu() {
      setOpenActionMenuVendorId(null);
    }

    document.addEventListener("click", handleCloseActionMenu);
    return () => document.removeEventListener("click", handleCloseActionMenu);
  }, [openActionMenuVendorId]);

  async function loadData() {
    setIsLoading(true);
    setErrorMessage(null);

    const { data, error } = await supabase.from("vendors").select("*").order("vendor_code");

    if (error) {
      setErrorMessage(error.message);
      setIsLoading(false);
      return;
    }

    setVendors((data ?? []) as VendorRow[]);
    setIsLoading(false);
  }

  function resetForm(options?: { preserveStatus?: boolean }) {
    setForm({ ...emptyForm(), vendor_code: buildSuggestedVendorCode(vendors) });
    setEditingId(null);
    setExpandedSection(null);
    if (!options?.preserveStatus) {
      setErrorMessage(null);
      setSuccessMessage(null);
    }
  }

  function closeEditor() {
    setIsEditorOpen(false);
    resetForm();
  }

  function openCreateEditor() {
    resetForm();
    setIsEditorOpen(true);
  }

  function startEdit(vendor: VendorRow) {
    setEditingId(vendor.vendor_id);
    setForm({
      address: vendor.address || "",
      bank_account_name: vendor.bank_account_name || "",
      bank_account_number: vendor.bank_account_number || "",
      bank_branch: vendor.bank_branch || "",
      bank_name: vendor.bank_name || "",
      contact_email: vendor.contact_email || "",
      contact_name: vendor.contact_name || "",
      contact_phone: vendor.contact_phone || "",
      contact_title: vendor.contact_title || "",
      credit_days: vendor.credit_days ? String(vendor.credit_days) : "",
      credit_limit: vendor.credit_limit ? String(vendor.credit_limit) : "",
      email: vendor.email || "",
      is_active: vendor.is_active,
      legal_representative: vendor.legal_representative || "",
      payable_account_code: vendor.payable_account_code || "",
      payment_term_code: vendor.payment_term_code || "",
      payment_terms: vendor.payment_terms || "",
      phone: vendor.phone || "",
      tax_code: vendor.tax_code || "",
      vendor_code: vendor.vendor_code,
      vendor_name: vendor.vendor_name,
    });

    if (vendor.bank_name || vendor.bank_account_name || vendor.bank_account_number || vendor.bank_branch) {
      setExpandedSection("bank");
    } else if (vendor.payment_term_code || vendor.payment_terms || vendor.credit_days || vendor.credit_limit || vendor.payable_account_code) {
      setExpandedSection("payment");
    } else if (vendor.contact_name || vendor.contact_title || vendor.legal_representative) {
      setExpandedSection("contact");
    } else {
      setExpandedSection(null);
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsEditorOpen(true);
  }

  function updateForm<K extends keyof VendorFormState>(key: K, value: VendorFormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveForm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!form.vendor_name.trim()) {
      setErrorMessage("Tên nhà cung cấp là bắt buộc.");
      return;
    }

    setIsSaving(true);

    const payload = {
      address: trimOrNull(form.address),
      bank_account_name: trimOrNull(form.bank_account_name),
      bank_account_number: trimOrNull(form.bank_account_number),
      bank_branch: trimOrNull(form.bank_branch),
      bank_name: trimOrNull(form.bank_name),
      contact_email: trimOrNull(form.contact_email),
      contact_name: trimOrNull(form.contact_name),
      contact_phone: trimOrNull(form.contact_phone),
      contact_title: trimOrNull(form.contact_title),
      credit_days: form.credit_days ? Number(form.credit_days) : null,
      credit_limit: form.credit_limit ? Number(form.credit_limit) : null,
      email: trimOrNull(form.email),
      is_active: form.is_active,
      legal_representative: trimOrNull(form.legal_representative),
      payable_account_code: trimOrNull(form.payable_account_code),
      payment_term_code: trimOrNull(form.payment_term_code),
      payment_terms: trimOrNull(form.payment_terms),
      phone: trimOrNull(form.phone),
      tax_code: trimOrNull(form.tax_code),
      vendor_code: editingId ? normalizeCode(form.vendor_code) : buildSuggestedVendorCode(vendors),
      vendor_name: form.vendor_name.trim(),
    };

    const result = editingId
      ? await supabase.from("vendors").update(payload).eq("vendor_id", editingId).select("*").single()
      : await supabase.from("vendors").insert(payload).select("*").single();

    if (result.error) {
      setIsSaving(false);
      setErrorMessage(result.error.message);
      return;
    }

    setIsSaving(false);
    await loadData();

    if (editingId) {
      setSuccessMessage("Đã cập nhật nhà cung cấp.");
      setIsEditorOpen(false);
      resetForm({ preserveStatus: true });
    } else {
      resetForm({ preserveStatus: true });
      setIsEditorOpen(true);
      setSuccessMessage("Đã tạo mới nhà cung cấp.");
    }
  }

  async function toggleActive(vendor: VendorRow) {
    setErrorMessage(null);
    setSuccessMessage(null);

    const { error } = await supabase
      .from("vendors")
      .update({ is_active: !vendor.is_active })
      .eq("vendor_id", vendor.vendor_id);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setSuccessMessage("Đã cập nhật trạng thái nhà cung cấp.");
    await loadData();
  }

  const visibleVendors = vendors.filter((vendor) => {
    const normalizedSearch = search.trim().toLowerCase();
    const matchesSearch =
      !normalizedSearch ||
      [vendor.vendor_code, vendor.vendor_name, vendor.tax_code, vendor.phone, vendor.email]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedSearch));

    const matchesActive =
      !filterActive ||
      (filterActive === "true" && vendor.is_active) ||
      (filterActive === "false" && !vendor.is_active);

    return matchesSearch && matchesActive;
  });

  return (
    <section className="space-y-6 bg-white px-4 md:px-6">
      <MasterDataHeader
        actions={
          <button
            className="rounded-xl bg-[#1f5d7a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#184a61]"
            onClick={openCreateEditor}
            type="button"
          >
            Thêm mới
          </button>
        }
        description="Quản lý thông tin cơ bản, điều khoản thanh toán và tài khoản ngân hàng của nhà cung cấp."
        title="Nhà cung cấp"
      />

      <StatusMessage message={errorMessage} tone="error" />
      <StatusMessage message={successMessage} tone="success" />

      <section className="border-t border-slate-200 pt-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Danh sách</p>
          <h2 className="mt-1 text-2xl font-semibold text-slate-950">Nhà cung cấp hiện có</h2>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <FieldShell label="Tìm kiếm">
            <input
              className={inputClassName}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm mã, tên, MST, điện thoại..."
              value={search}
            />
          </FieldShell>
          <FieldShell label="Lọc theo hoạt động">
            <select className={inputClassName} onChange={(event) => setFilterActive(event.target.value)} value={filterActive}>
              <option value="">Tất cả</option>
              <option value="true">Đang hoạt động</option>
              <option value="false">Ngưng hoạt động</option>
            </select>
          </FieldShell>
        </div>

        <div className="mt-5 hidden overflow-x-auto md:block">
          <table className="min-w-full text-left text-sm">
            <thead className="sticky top-0 z-10 bg-white text-xs uppercase tracking-[0.18em] text-slate-500">
              <tr className="border-y border-slate-200">
                <th className="px-4 py-3">Mã NCC</th>
                <th className="px-4 py-3">Tên NCC</th>
                <th className="px-4 py-3">MST</th>
                <th className="px-4 py-3">Liên hệ</th>
                <th className="px-4 py-3">Điện thoại</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Địa chỉ</th>
                <th className="px-4 py-3">Hoạt động</th>
                <th className="px-4 py-3 text-right"></th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td className="px-4 py-5 text-slate-500" colSpan={9}>Đang tải dữ liệu nhà cung cấp...</td>
                </tr>
              ) : visibleVendors.length === 0 ? (
                <tr>
                  <td className="px-4 py-5 text-slate-500" colSpan={9}>Chưa có nhà cung cấp phù hợp bộ lọc.</td>
                </tr>
              ) : visibleVendors.map((vendor) => (
                <tr
                  className="cursor-pointer border-t border-slate-200 hover:bg-slate-50"
                  key={vendor.vendor_id}
                  onClick={() => startEdit(vendor)}
                >
                  <td className="px-4 py-3 font-semibold text-slate-950">{vendor.vendor_code}</td>
                  <td className="px-4 py-3 text-slate-700">{vendor.vendor_name}</td>
                  <td className="px-4 py-3 text-slate-700">{vendor.tax_code || "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{vendor.contact_name || "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{vendor.phone || "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{vendor.email || "-"}</td>
                  <td className="max-w-xs px-4 py-3 text-slate-700">{vendor.address || "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{vendor.is_active ? "Có" : "Không"}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="relative flex justify-end">
                      <button
                        aria-label="Mở menu thao tác"
                        className="inline-flex h-10 w-8 items-center justify-center text-2xl font-semibold leading-none text-slate-500 hover:text-slate-800"
                        onClick={(event) => {
                          event.stopPropagation();
                          setOpenActionMenuVendorId((current) => (current === vendor.vendor_id ? null : vendor.vendor_id));
                        }}
                        type="button"
                      >
                        ⋮
                      </button>
                      {openActionMenuVendorId === vendor.vendor_id ? (
                        <div
                          className="absolute right-0 top-12 z-10 w-44 rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <button
                            className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                            onClick={() => {
                              setOpenActionMenuVendorId(null);
                              startEdit(vendor);
                            }}
                            type="button"
                          >
                            Sửa
                          </button>
                          <button
                            className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                            onClick={() => {
                              setOpenActionMenuVendorId(null);
                              void toggleActive(vendor);
                            }}
                            type="button"
                          >
                            {vendor.is_active ? "Ngưng hoạt động" : "Kích hoạt"}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-5 space-y-3 md:hidden">
          {isLoading ? (
            <p className="text-sm text-slate-500">Đang tải dữ liệu nhà cung cấp...</p>
          ) : visibleVendors.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có nhà cung cấp phù hợp bộ lọc.</p>
          ) : visibleVendors.map((vendor) => (
            <div className="border-t border-slate-200 py-4 first:border-t-0" key={vendor.vendor_id} onClick={() => startEdit(vendor)} role="button" tabIndex={0}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{vendor.vendor_code}</p>
                  <h3 className="mt-1 text-base font-semibold text-slate-950">{vendor.vendor_name}</h3>
                </div>
                <span className="text-xs font-medium text-slate-500">{vendor.is_active ? "Hoạt động" : "Ngưng"}</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <MobileMetric label="MST" value={vendor.tax_code || "-"} />
                <MobileMetric label="Liên hệ" value={vendor.contact_name || "-"} />
                <MobileMetric label="Điện thoại" value={vendor.phone || "-"} />
                <MobileMetric label="Email" value={vendor.email || "-"} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {isEditorOpen ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-50">
          <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur md:px-8 lg:px-10">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Nhà cung cấp</p>
                <h2 className="mt-1 text-3xl font-semibold text-slate-950">{editingId ? "Sửa nhà cung cấp" : "Tạo nhà cung cấp mới"}</h2>
                <p className="mt-2 text-sm text-slate-600">Nhập thông tin cơ bản trước, rồi mở rộng thêm liên hệ, điều khoản thanh toán và tài khoản ngân hàng khi cần.</p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                  onClick={() => resetForm()}
                  type="button"
                >
                  {editingId ? "Tạo biểu mẫu mới" : "Xóa nhập liệu"}
                </button>
                <button
                  className="rounded-xl bg-[#1f5d7a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#184a61] disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSaving}
                  form="vendor-editor-form"
                  type="submit"
                >
                  {isSaving ? "Đang lưu..." : editingId ? "Lưu cập nhật" : "Tạo nhà cung cấp"}
                </button>
                <button
                  aria-label="Đóng biểu mẫu nhà cung cấp"
                  className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-300 bg-white text-3xl font-light text-slate-700 hover:bg-slate-50"
                  onClick={closeEditor}
                  type="button"
                >
                  ×
                </button>
              </div>
            </div>
          </div>

          <div className="mx-auto w-full max-w-[1480px] px-5 py-6 md:px-8 lg:px-10">
            <form className="space-y-5 bg-white px-4 md:px-6" id="vendor-editor-form" onSubmit={saveForm}>
              <section className="border-t border-slate-200 pt-5 first:border-t-0 first:pt-0">
                <div className="mb-4">
                  <h3 className="text-lg font-semibold text-slate-950">1. Thông tin cơ bản</h3>
                </div>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <FieldShell label="Mã nhà cung cấp">
                    <input className={inputClassName} disabled value={editingId ? form.vendor_code : buildSuggestedVendorCode(vendors)} />
                  </FieldShell>
                  <FieldShell label="Tên nhà cung cấp">
                    <input className={inputClassName} onChange={(event) => updateForm("vendor_name", event.target.value)} required value={form.vendor_name} />
                  </FieldShell>
                  <FieldShell label="Mã số thuế">
                    <input className={inputClassName} onChange={(event) => updateForm("tax_code", event.target.value)} value={form.tax_code} />
                  </FieldShell>
                  <FieldShell label="Điện thoại công ty">
                    <input className={inputClassName} onChange={(event) => updateForm("phone", event.target.value)} value={form.phone} />
                  </FieldShell>
                  <FieldShell label="Email công ty">
                    <input className={inputClassName} onChange={(event) => updateForm("email", event.target.value)} type="email" value={form.email} />
                  </FieldShell>
                  <FieldShell className="md:col-span-2 xl:col-span-3" label="Địa chỉ">
                    <input className={inputClassName} onChange={(event) => updateForm("address", event.target.value)} value={form.address} />
                  </FieldShell>
                  <div className="flex items-end">
                    <CheckboxControl checked={form.is_active} label="Đang hoạt động" onChange={(checked) => updateForm("is_active", checked)} />
                  </div>
                </div>
              </section>

              <section className="border-t border-slate-200 pt-5">
                <div className="mb-4 flex flex-wrap gap-2">
                  <ExpandButton active={expandedSection === "contact"} label="Thông tin liên hệ" onClick={() => setExpandedSection((current) => (current === "contact" ? null : "contact"))} />
                  <ExpandButton active={expandedSection === "payment"} label="Điều khoản thanh toán" onClick={() => setExpandedSection((current) => (current === "payment" ? null : "payment"))} />
                  <ExpandButton active={expandedSection === "bank"} label="Tài khoản ngân hàng" onClick={() => setExpandedSection((current) => (current === "bank" ? null : "bank"))} />
                </div>

                {expandedSection === "contact" ? (
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <FieldShell label="Xưng hô">
                      <SelectControl includeBlank onChange={(value) => updateForm("contact_title", value)} options={contactTitleOptions} value={form.contact_title} />
                    </FieldShell>
                    <FieldShell label="Họ và tên">
                      <input className={inputClassName} onChange={(event) => updateForm("contact_name", event.target.value)} value={form.contact_name} />
                    </FieldShell>
                    <FieldShell label="Email người liên hệ">
                      <input className={inputClassName} onChange={(event) => updateForm("contact_email", event.target.value)} type="email" value={form.contact_email} />
                    </FieldShell>
                    <FieldShell label="Số điện thoại người liên hệ">
                      <input className={inputClassName} onChange={(event) => updateForm("contact_phone", event.target.value)} value={form.contact_phone} />
                    </FieldShell>
                    <FieldShell className="md:col-span-2 xl:col-span-2" label="Đại diện theo PL">
                      <input className={inputClassName} onChange={(event) => updateForm("legal_representative", event.target.value)} value={form.legal_representative} />
                    </FieldShell>
                  </div>
                ) : null}

                {expandedSection === "payment" ? (
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <FieldShell label="Điều khoản thanh toán">
                      <SelectControl includeBlank onChange={(value) => updateForm("payment_term_code", value)} options={paymentTermOptions} value={form.payment_term_code} />
                    </FieldShell>
                    <FieldShell label="Số ngày được nợ">
                      <input className={inputClassName} min="0" onChange={(event) => updateForm("credit_days", event.target.value)} type="number" value={form.credit_days} />
                    </FieldShell>
                    <FieldShell label="Số nợ tối đa">
                      <input className={inputClassName} min="0" onChange={(event) => updateForm("credit_limit", event.target.value)} type="number" value={form.credit_limit} />
                    </FieldShell>
                    <FieldShell label="Tài khoản công nợ phải trả">
                      <SelectControl includeBlank onChange={(value) => updateForm("payable_account_code", value)} options={payableAccountOptions} value={form.payable_account_code} />
                    </FieldShell>
                    <FieldShell className="md:col-span-2 xl:col-span-4" label="Ghi chú điều khoản">
                      <textarea className={`${inputClassName} min-h-24`} onChange={(event) => updateForm("payment_terms", event.target.value)} value={form.payment_terms} />
                    </FieldShell>
                  </div>
                ) : null}

                {expandedSection === "bank" ? (
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <FieldShell label="Tên ngân hàng">
                      <input className={inputClassName} onChange={(event) => updateForm("bank_name", event.target.value)} value={form.bank_name} />
                    </FieldShell>
                    <FieldShell label="Số tài khoản">
                      <input className={inputClassName} onChange={(event) => updateForm("bank_account_number", event.target.value)} value={form.bank_account_number} />
                    </FieldShell>
                    <FieldShell label="Tên chủ tài khoản">
                      <input className={inputClassName} onChange={(event) => updateForm("bank_account_name", event.target.value)} value={form.bank_account_name} />
                    </FieldShell>
                    <FieldShell label="Chi nhánh">
                      <input className={inputClassName} onChange={(event) => updateForm("bank_branch", event.target.value)} value={form.bank_branch} />
                    </FieldShell>
                  </div>
                ) : null}
              </section>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function ExpandButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`rounded-t-lg border px-4 py-3 text-left text-sm font-semibold ${
        active
          ? "border-slate-300 bg-sky-100 text-slate-950"
          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      }`}
      onClick={onClick}
      type="button"
    >
      {label}
    </button>
  );
}

function MobileMetric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-1 text-sm text-slate-900">{value}</p>
    </div>
  );
}
