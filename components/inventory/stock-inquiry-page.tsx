"use client";

import { useEffect, useMemo, useState } from "react";
import { useRoleOverride } from "@/components/layout/user-role-context";
import { Field, Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { formatMoney, formatQty, Option, rowOptions } from "@/lib/vertical-slice/options";

type StockRow = {
  avg_cost: number;
  item_id: string;
  location_id: string;
  qty_available: number;
  qty_on_hand: number;
  qty_reserved_repair: number;
  qty_reserved_sales: number;
  stock_balance_id: string;
  warehouse_id: string;
};

type MasterItemRow = {
  item_code: string;
  item_id: string;
  item_name: string;
};

type WarehouseMetaRow = {
  department_id?: string | null;
  warehouse_code: string;
  warehouse_id: string;
  warehouse_name: string;
};

type LocationMetaRow = {
  location_code: string;
  location_id: string;
  location_name: string;
};

export function StockInquiryPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const { actualScopeRows, effectiveRoles } = useRoleOverride();
  const [rows, setRows] = useState<StockRow[]>([]);
  const [items, setItems] = useState<Record<string, string>>({});
  const [warehouses, setWarehouses] = useState<Record<string, string>>({});
  const [warehouseDepartmentById, setWarehouseDepartmentById] = useState<Record<string, string>>({});
  const [locations, setLocations] = useState<Record<string, string>>({});
  const [itemOptions, setItemOptions] = useState<Option[]>([]);
  const [warehouseOptions, setWarehouseOptions] = useState<Option[]>([]);
  const [itemFilter, setItemFilter] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [search, setSearch] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const inventoryScopedDepartmentIds = useMemo(() => {
    if (effectiveRoles.includes("ADMIN") || effectiveRoles.includes("PURCHASE_STAFF")) return null;
    const scopedRows = actualScopeRows.filter((row) => row.role_code === "WAREHOUSE_KEEPER");
    const departmentIds = Array.from(new Set(scopedRows.map((row) => row.department_id).filter(Boolean))) as string[];
    return departmentIds.length > 0 ? departmentIds : [];
  }, [actualScopeRows, effectiveRoles]);
  const inventoryScopedWarehouseIds = useMemo(() => {
    if (effectiveRoles.includes("ADMIN") || effectiveRoles.includes("PURCHASE_STAFF")) return null;
    const scopedRows = actualScopeRows.filter((row) => row.role_code === "WAREHOUSE_KEEPER");
    const warehouseIds = Array.from(new Set(scopedRows.map((row) => row.warehouse_id).filter(Boolean))) as string[];
    return warehouseIds.length > 0 ? warehouseIds : [];
  }, [actualScopeRows, effectiveRoles]);

  const visibleRows = rows.filter((row) => {
    const itemLabel = items[row.item_id] ?? "";
    const locationLabel = locations[row.location_id] ?? "";
    const matchesSearch =
      !search.trim() ||
      itemLabel.toLowerCase().includes(search.trim().toLowerCase()) ||
      locationLabel.toLowerCase().includes(search.trim().toLowerCase());
    const matchesItem = !itemFilter || row.item_id === itemFilter;
    const matchesWarehouse = !warehouseFilter || row.warehouse_id === warehouseFilter;
    const matchesScope =
      (!inventoryScopedWarehouseIds || inventoryScopedWarehouseIds.includes(row.warehouse_id)) &&
      (!inventoryScopedDepartmentIds || !warehouseDepartmentById[row.warehouse_id] || inventoryScopedDepartmentIds.includes(warehouseDepartmentById[row.warehouse_id]));
    return matchesSearch && matchesItem && matchesWarehouse && matchesScope;
  });

  async function loadData() {
    setIsLoading(true);
    const [stockResult, itemResult, warehouseResult, locationResult] = await Promise.all([
      supabase.from("stock_balances").select("*").order("created_at", { ascending: false }),
      supabase.from("item_master").select("*").order("item_code"),
      supabase.from("warehouses").select("*").order("warehouse_code"),
      supabase.from("locations").select("*").order("location_code"),
    ]);

    const error = stockResult.error ?? itemResult.error ?? warehouseResult.error ?? locationResult.error;
    if (error) {
      setErrorMessage(error.message);
      setIsLoading(false);
      return;
    }

    const itemRows = (itemResult.data ?? []) as MasterItemRow[];
    const warehouseRows = (warehouseResult.data ?? []) as WarehouseMetaRow[];
    const locationRows = (locationResult.data ?? []) as LocationMetaRow[];

    setRows((stockResult.data ?? []) as StockRow[]);
    setItems(Object.fromEntries(itemRows.map((row) => [row.item_id, `${row.item_code} - ${row.item_name}`])));
    setWarehouses(Object.fromEntries(warehouseRows.map((row) => [row.warehouse_id, `${row.warehouse_code} - ${row.warehouse_name}`])));
    setWarehouseDepartmentById(Object.fromEntries(warehouseRows.map((row) => [row.warehouse_id, String(row.department_id ?? "")])));
    setLocations(Object.fromEntries(locationRows.map((row) => [row.location_id, `${row.location_code} - ${row.location_name}`])));
    setItemOptions(rowOptions(itemRows, "item_id", ["item_code", "item_name"]));
    setWarehouseOptions(
      rowOptions(
        warehouseRows.filter(
          (row) =>
            (!inventoryScopedWarehouseIds || inventoryScopedWarehouseIds.includes(row.warehouse_id)) &&
            (!inventoryScopedDepartmentIds || !row.department_id || inventoryScopedDepartmentIds.includes(row.department_id)),
        ),
        "warehouse_id",
        ["warehouse_code", "warehouse_name"],
      ),
    );
    setIsLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData().catch((error: Error) => {
      setErrorMessage(error.message);
      setIsLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="space-y-6">
      <div>
        <p className="text-sm font-medium text-teal-700">Kho</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Tra cứu tồn kho</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Xem tồn cơ bản cho hàng hóa số lượng: tồn thực tế, đã giữ cho sửa chữa/bán hàng, khả dụng và giá vốn bình quân.
        </p>
      </div>

      <Notice message={errorMessage} tone="error" />

      <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 md:grid-cols-3">
        <Field label="Tìm kiếm">
          <input className={controlClass} onChange={(event) => setSearch(event.target.value)} placeholder="Hàng hóa hoặc vị trí..." value={search} />
        </Field>
        <Field label="Hàng hóa">
          <Select onChange={setItemFilter} options={itemOptions} value={itemFilter} />
        </Field>
        <Field label="Kho">
          <Select onChange={setWarehouseFilter} options={warehouseOptions} value={warehouseFilter} />
        </Field>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Hàng hóa</th>
              <th className="px-4 py-3">Kho</th>
              <th className="px-4 py-3">Vị trí</th>
              <th className="px-4 py-3">Tồn thực tế</th>
              <th className="px-4 py-3">Giữ sửa chữa</th>
              <th className="px-4 py-3">Giữ bán hàng</th>
              <th className="px-4 py-3">Khả dụng</th>
              <th className="px-4 py-3">Giá vốn BQ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading ? (
              <tr><td className="px-4 py-6 text-slate-500" colSpan={8}>Đang tải...</td></tr>
            ) : visibleRows.length === 0 ? (
              <tr><td className="px-4 py-6 text-slate-500" colSpan={8}>Chưa có tồn kho.</td></tr>
            ) : (
              visibleRows.map((row) => (
                <tr key={row.stock_balance_id}>
                  <td className="px-4 py-3 text-slate-700">{items[row.item_id]}</td>
                  <td className="px-4 py-3 text-slate-700">{warehouses[row.warehouse_id]}</td>
                  <td className="px-4 py-3 text-slate-700">{locations[row.location_id]}</td>
                  <td className="px-4 py-3 text-slate-700">{formatQty(row.qty_on_hand)}</td>
                  <td className="px-4 py-3 text-slate-700">{formatQty(row.qty_reserved_repair)}</td>
                  <td className="px-4 py-3 text-slate-700">{formatQty(row.qty_reserved_sales)}</td>
                  <td className="px-4 py-3 font-semibold text-slate-950">{formatQty(row.qty_available)}</td>
                  <td className="px-4 py-3 text-slate-700">{formatMoney(row.avg_cost)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
