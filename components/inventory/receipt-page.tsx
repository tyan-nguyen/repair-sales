"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRoleOverride } from "@/components/layout/user-role-context";
import { Field, Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { Option, rowOptions } from "@/lib/vertical-slice/options";

type ReceiptForm = {
  company_id: string;
  item_id: string;
  location_id: string;
  notes: string;
  qty: string;
  unit_cost: string;
  warehouse_id: string;
};

type WarehouseOption = Option & {
  companyId: string;
  departmentId?: string | null;
};

const initialForm: ReceiptForm = {
  company_id: "",
  item_id: "",
  location_id: "",
  notes: "",
  qty: "10",
  unit_cost: "0",
  warehouse_id: "",
};

export function ReceiptPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const { actualScopeRows, effectiveRoles } = useRoleOverride();
  const [form, setForm] = useState<ReceiptForm>(initialForm);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [locations, setLocations] = useState<(Option & { warehouseId: string })[]>([]);
  const [items, setItems] = useState<Option[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const inventoryScopedDepartmentIds = useMemo(() => {
    if (effectiveRoles.includes("ADMIN")) return null;
    const scopedRows = actualScopeRows.filter((row) => row.role_code === "WAREHOUSE_KEEPER");
    const departmentIds = Array.from(new Set(scopedRows.map((row) => row.department_id).filter(Boolean))) as string[];
    return departmentIds.length > 0 ? departmentIds : [];
  }, [actualScopeRows, effectiveRoles]);
  const inventoryScopedWarehouseIds = useMemo(() => {
    if (effectiveRoles.includes("ADMIN")) return null;
    const scopedRows = actualScopeRows.filter((row) => row.role_code === "WAREHOUSE_KEEPER");
    const warehouseIds = Array.from(new Set(scopedRows.map((row) => row.warehouse_id).filter(Boolean))) as string[];
    return warehouseIds.length > 0 ? warehouseIds : [];
  }, [actualScopeRows, effectiveRoles]);

  const locationOptions = locations.filter((location) => !form.warehouse_id || location.warehouseId === form.warehouse_id);
  const selectedWarehouse = warehouses.find((warehouse) => warehouse.value === form.warehouse_id);

  async function loadOptions() {
    const [warehouseResult, locationResult, itemResult] = await Promise.all([
      supabase.from("warehouses").select("*").eq("is_active", true).order("warehouse_code"),
      supabase.from("locations").select("*").eq("is_active", true).order("location_code"),
      supabase
        .from("item_master")
        .select("*")
        .eq("manage_method", "QUANTITY")
        .eq("is_active", true)
        .order("item_code"),
    ]);

    const error = warehouseResult.error ?? locationResult.error ?? itemResult.error;
    if (error) {
      setErrorMessage(error.message);
      return;
    }

    const warehouseRows = (warehouseResult.data ?? []) as Array<Record<string, string>>;
    const scopedWarehouseRows = warehouseRows.filter(
      (row) =>
        (!inventoryScopedWarehouseIds || inventoryScopedWarehouseIds.includes(String(row.warehouse_id))) &&
        (!inventoryScopedDepartmentIds || !row.department_id || inventoryScopedDepartmentIds.includes(String(row.department_id))),
    );
    const warehouseOptions = scopedWarehouseRows.map((row) => ({
      companyId: row.company_id,
      departmentId: row.department_id ? String(row.department_id) : null,
      label: `${row.warehouse_code} - ${row.warehouse_name}`,
      value: row.warehouse_id,
    }));
    const itemOptions = rowOptions(itemResult.data ?? [], "item_id", ["item_code", "item_name"]);
    const locationRows = (locationResult.data ?? []) as Array<Record<string, string>>;

    setWarehouses(warehouseOptions);
    setItems(itemOptions);
    setLocations(
      locationRows
        .filter((row) => warehouseOptions.some((warehouse) => warehouse.value === row.warehouse_id))
        .map((row) => ({
        label: `${row.location_code} - ${row.location_name}`,
        value: row.location_id,
        warehouseId: row.warehouse_id,
      })),
    );
    setForm((current) => ({
      ...current,
      company_id: current.company_id || warehouseOptions.find((warehouse) => warehouse.value === current.warehouse_id)?.companyId || warehouseOptions[0]?.companyId || "",
      item_id: current.item_id || itemOptions[0]?.value || "",
      warehouse_id: current.warehouse_id || warehouseOptions[0]?.value || "",
    }));
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadOptions().catch((error: Error) => setErrorMessage(error.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const companyId = selectedWarehouse?.companyId || form.company_id;
    if (!companyId || !form.warehouse_id || !form.location_id || !form.item_id) {
      setErrorMessage("Vui lòng chọn kho, vị trí và hàng hóa số lượng trước khi nhập kho.");
      return;
    }

    setIsSaving(true);

    const { error } = await supabase.rpc("receive_quantity_stock", {
      p_company_id: companyId,
      p_item_id: form.item_id,
      p_location_id: form.location_id,
      p_notes: form.notes || null,
      p_qty: Number(form.qty),
      p_unit_cost: Number(form.unit_cost),
      p_warehouse_id: form.warehouse_id,
    });

    setIsSaving(false);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setSuccessMessage("Đã nhập kho. Tồn kho đã được cập nhật.");
  }

  return (
    <section className="space-y-6">
      <div>
        <p className="text-sm font-medium text-teal-700">Kho</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Nhập kho cơ bản</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Nhập tồn test cho item QUANTITY. Không tạo PO, không xử lý SERIAL trong slice này.
        </p>
      </div>

      <form className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={submitReceipt}>
        <div className="rounded-md bg-slate-50 p-3 text-sm text-slate-700 md:col-span-2 xl:col-span-3">
          Công ty được xác định tự động theo kho được chọn. Người nhập kho không cần chọn lại công ty.
        </div>
        <Field label="Kho">
          <Select
            onChange={(value) => {
              const warehouse = warehouses.find((row) => row.value === value);
              setForm((current) => ({ ...current, company_id: warehouse?.companyId || "", location_id: "", warehouse_id: value }));
            }}
            options={warehouses}
            value={form.warehouse_id}
          />
        </Field>
        <Field label="Vị trí">
          <Select onChange={(value) => setForm((current) => ({ ...current, location_id: value }))} options={locationOptions} value={form.location_id} />
        </Field>
        <Field label="Hàng hóa số lượng">
          <Select onChange={(value) => setForm((current) => ({ ...current, item_id: value }))} options={items} value={form.item_id} />
        </Field>
        <Field label="Số lượng">
          <input className={controlClass} min="0.0001" onChange={(event) => setForm((current) => ({ ...current, qty: event.target.value }))} required step="0.0001" type="number" value={form.qty} />
        </Field>
        <Field label="Đơn giá vốn">
          <input className={controlClass} min="0" onChange={(event) => setForm((current) => ({ ...current, unit_cost: event.target.value }))} required step="0.0001" type="number" value={form.unit_cost} />
        </Field>
        <div className="md:col-span-2 xl:col-span-3">
          <Field label="Ghi chú">
            <textarea className={`${controlClass} min-h-24`} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} value={form.notes} />
          </Field>
        </div>
        <div>
          <button className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60" disabled={isSaving} type="submit">
            {isSaving ? "Đang nhập..." : "Nhập kho"}
          </button>
        </div>
      </form>

      <Notice message={errorMessage} tone="error" />
      <Notice message={successMessage} tone="success" />
    </section>
  );
}
