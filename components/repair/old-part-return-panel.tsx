"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type ReturnItem = {
  item_id: string;
  label: string;
  qtyIssued: number;
  qtyReturned: number;
};

export function OldPartReturnPanel({
  assetId,
  onChanged,
  repairId,
}: {
  assetId: string | null;
  onChanged?: () => void;
  repairId: string;
}) {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [items, setItems] = useState<ReturnItem[]>([]);
  const [warehouses, setWarehouses] = useState<Array<{ label: string; value: string }>>([]);
  const [outstanding, setOutstanding] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, { disposal: string; qty: string; warehouseId: string; notes: string }>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const [{ data: partRows }, { data: returnRows }, { data: warehouseRows }, outstandingResult] = await Promise.all([
      supabase
        .from("repair_part_requests")
        .select("item_id, qty_issued, item_master(item_code, item_name, need_asset_install_tracking)")
        .eq("repair_id", repairId),
      supabase.from("repair_part_return_events").select("item_id, qty_returned").eq("repair_id", repairId),
      supabase.from("warehouses").select("warehouse_id, warehouse_code, warehouse_name").eq("is_active", true).order("warehouse_code"),
      supabase.rpc("repair_outstanding_old_parts", { p_repair_id: repairId }),
    ]);

    const returnedByItem = new Map<string, number>();
    ((returnRows ?? []) as Array<{ item_id: string; qty_returned: number }>).forEach((row) => {
      returnedByItem.set(row.item_id, (returnedByItem.get(row.item_id) ?? 0) + Number(row.qty_returned ?? 0));
    });

    const trackedMap = new Map<string, ReturnItem>();
    ((partRows ?? []) as Array<Record<string, unknown>>).forEach((row) => {
      const meta = row.item_master as { item_code?: string; item_name?: string; need_asset_install_tracking?: boolean } | null;
      const itemId = String(row.item_id ?? "");
      const qty = Number(row.qty_issued ?? 0);
      if (!itemId || !meta?.need_asset_install_tracking || qty <= 0) {
        return;
      }
      const current = trackedMap.get(itemId);
      trackedMap.set(itemId, {
        item_id: itemId,
        label: `${meta.item_code ?? ""} - ${meta.item_name ?? ""}`,
        qtyIssued: (current?.qtyIssued ?? 0) + qty,
        qtyReturned: returnedByItem.get(itemId) ?? 0,
      });
    });

    setItems(Array.from(trackedMap.values()));
    setWarehouses(
      ((warehouseRows ?? []) as Array<{ warehouse_id: string; warehouse_code: string; warehouse_name: string }>).map((row) => ({
        label: `${row.warehouse_code} - ${row.warehouse_name}`,
        value: row.warehouse_id,
      })),
    );
    setOutstanding(Number(outstandingResult.data ?? 0));
  }, [repairId, supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [loadData]);

  async function returnPart(item: ReturnItem) {
    const remaining = Math.max(item.qtyIssued - item.qtyReturned, 0);
    const draft = drafts[item.item_id] ?? { disposal: "RETURN_TO_SCRAP", notes: "", qty: String(remaining), warehouseId: "" };
    const qty = Number(draft.qty || 0);
    if (qty <= 0) {
      setMessage("Số lượng xác nhập phải lớn hơn 0.");
      return;
    }
    if (draft.disposal === "RETURN_TO_SCRAP" && !draft.warehouseId) {
      setMessage("Chọn kho phế liệu để nhập xác về.");
      return;
    }
    setSaving(true);
    setMessage(null);
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from("repair_part_return_events").insert({
      asset_id: assetId,
      disposal: draft.disposal,
      item_id: item.item_id,
      notes: draft.notes || null,
      qty_returned: qty,
      repair_id: repairId,
      returned_by: auth.user?.id ?? null,
      scrap_warehouse_id: draft.disposal === "RETURN_TO_SCRAP" ? draft.warehouseId : null,
    });
    setSaving(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setMessage("Đã nhập xác cũ về kho.");
    onChanged?.();
    await loadData();
  }

  if (items.length === 0) {
    return null;
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-950">Nhập xác đồ cũ về kho (thủ kho)</h2>
        <span className={`rounded-md px-2 py-1 text-xs font-semibold ${outstanding > 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>
          {outstanding > 0 ? `Đang nợ xác: ${outstanding}` : "Đã đủ xác"}
        </span>
      </div>
      <p className="mt-1 text-sm text-slate-600">Thu đồ cũ về theo từng mặt hàng. Phiếu chỉ hoàn tất khi nợ xác = 0.</p>
      <div className="mt-4 space-y-4">
        {items.map((item) => {
          const remaining = Math.max(item.qtyIssued - item.qtyReturned, 0);
          const draft = drafts[item.item_id] ?? { disposal: "RETURN_TO_SCRAP", notes: "", qty: String(remaining), warehouseId: "" };
          return (
            <div className="rounded-md border border-slate-200 p-3" key={item.item_id}>
              <p className="text-sm font-medium text-slate-900">
                {item.label} <span className="text-xs font-normal text-slate-500">· đã xuất {item.qtyIssued} · đã thu xác {item.qtyReturned} · còn {remaining}</span>
              </p>
              {remaining <= 0 ? (
                <p className="mt-1 text-xs text-emerald-700">Đã thu đủ xác.</p>
              ) : (
                <>
                  <div className="mt-2 grid gap-3 md:grid-cols-3">
                    <label className="text-sm">
                      <span className="text-xs text-slate-500">Số lượng xác</span>
                      <input
                        className={controlClass}
                        min="0"
                        onChange={(event) => setDrafts((current) => ({ ...current, [item.item_id]: { ...draft, qty: event.target.value } }))}
                        type="number"
                        value={draft.qty}
                      />
                    </label>
                    <label className="text-sm">
                      <span className="text-xs text-slate-500">Xử lý</span>
                      <Select
                        includeBlank={false}
                        onChange={(value) => setDrafts((current) => ({ ...current, [item.item_id]: { ...draft, disposal: value } }))}
                        options={[
                          { label: "Trả kho phế liệu", value: "RETURN_TO_SCRAP" },
                          { label: "Hủy (có ảnh)", value: "SCRAPPED" },
                        ]}
                        value={draft.disposal}
                      />
                    </label>
                    {draft.disposal === "RETURN_TO_SCRAP" ? (
                      <label className="text-sm">
                        <span className="text-xs text-slate-500">Kho nhận</span>
                        <Select
                          onChange={(value) => setDrafts((current) => ({ ...current, [item.item_id]: { ...draft, warehouseId: value } }))}
                          options={warehouses}
                          value={draft.warehouseId}
                        />
                      </label>
                    ) : null}
                  </div>
                  <Button className="mt-3" disabled={saving} onClick={() => returnPart(item)} size="sm" type="button">
                    Nhập xác về kho
                  </Button>
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-3">
        <Notice message={message} tone={message && message.startsWith("Đã") ? "success" : "error"} />
      </div>
    </section>
  );
}
