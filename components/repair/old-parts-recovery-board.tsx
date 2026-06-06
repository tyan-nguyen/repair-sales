"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { QrScannerModal } from "@/components/common/qr-scanner-modal";
import { useRoleOverride } from "@/components/layout/user-role-context";
import { Button } from "@/components/ui/button";
import { Notice, Select } from "@/components/vertical-slice/basic-controls";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type BoardRow = {
  asset_component_id: string;
  assetLabel: string;
  disposal: string | null;
  expectedQr: string | null;
  expectedSerial: string | null;
  hasSerial: boolean;
  itemName: string;
  mustReturn: boolean;
  positionLabel: string | null;
  recoveredAt: string | null;
  removedAt: string | null;
  repairCode: string | null;
  repairId: string | null;
};

type Draft = { disposal: string; warehouseId: string };

const OVERDUE_DAYS = 3;

function daysSince(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / (24 * 60 * 60 * 1000));
}

function shortDate(value: string | null): string {
  if (!value) {
    return "—";
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "2-digit" }).format(d);
}

function codeMatches(scanned: string, serial: string | null, qr: string | null): boolean {
  const s = scanned.trim().toLowerCase();
  return Boolean(s) && (s === (serial ?? "").trim().toLowerCase() || s === (qr ?? "").trim().toLowerCase());
}

export function OldPartsRecoveryBoard() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const { actualScopeRows, effectiveRoles } = useRoleOverride();
  const [pending, setPending] = useState<BoardRow[]>([]);
  const [scrapped, setScrapped] = useState<BoardRow[]>([]);
  const [warehouses, setWarehouses] = useState<Array<{ label: string; value: string }>>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [defaultWarehouseId, setDefaultWarehouseId] = useState("");
  const [query, setQuery] = useState("");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [view, setView] = useState<"PENDING" | "SCRAPPED">("PENDING");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [scanComponentId, setScanComponentId] = useState<string | null>(null);

  const isAdmin = effectiveRoles.includes("ADMIN");
  const canUsePage = isAdmin || effectiveRoles.includes("WAREHOUSE_KEEPER");

  const scopedWarehouseIds = useMemo(() => {
    if (isAdmin) {
      return null;
    }
    const ids = Array.from(new Set(actualScopeRows.filter((row) => row.role_code === "WAREHOUSE_KEEPER").map((row) => row.warehouse_id).filter(Boolean))) as string[];
    return ids.length > 0 ? ids : [];
  }, [actualScopeRows, isAdmin]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setMessage(null);

    const [{ data: pendingRows, error }, { data: scrappedRows }] = await Promise.all([
      supabase
        .from("asset_components")
        .select("asset_component_id, asset_id, item_id, serial_unit_id, position_label, position_code, removed_at, removed_repair_id")
        .eq("status", "REMOVED")
        .is("recovered_at", null)
        .order("removed_at", { ascending: true }),
      supabase
        .from("asset_components")
        .select("asset_component_id, asset_id, item_id, serial_unit_id, position_label, position_code, removed_at, removed_repair_id, recovered_at, recovery_disposal")
        .eq("recovery_disposal", "SCRAPPED")
        .order("recovered_at", { ascending: false })
        .limit(300),
    ]);

    if (error) {
      setMessage(error.message || "Không đọc được danh sách đồ cũ chờ thu hồi.");
      setPending([]);
      setLoading(false);
      return;
    }

    type Raw = {
      asset_component_id: string;
      asset_id: string;
      item_id: string | null;
      serial_unit_id: string | null;
      position_label: string | null;
      position_code: string | null;
      removed_at: string | null;
      removed_repair_id: string | null;
      recovered_at?: string | null;
      recovery_disposal?: string | null;
    };
    const pendRaw = (pendingRows ?? []) as Raw[];
    const scrapRaw = (scrappedRows ?? []) as Raw[];
    const all = [...pendRaw, ...scrapRaw];

    const assetIds = Array.from(new Set(all.map((c) => c.asset_id).filter(Boolean))) as string[];
    const itemIds = Array.from(new Set(all.map((c) => c.item_id).filter(Boolean))) as string[];
    const serialIds = Array.from(new Set(all.map((c) => c.serial_unit_id).filter(Boolean))) as string[];
    const repairIds = Array.from(new Set(all.map((c) => c.removed_repair_id).filter(Boolean))) as string[];
    const scopeSet = scopedWarehouseIds && scopedWarehouseIds.length > 0 ? new Set(scopedWarehouseIds) : null;

    const [assetResult, itemResult, serialResult, repairResult, warehouseResult] = await Promise.all([
      assetIds.length > 0 ? supabase.from("assets").select("asset_id, asset_code, asset_name").in("asset_id", assetIds) : Promise.resolve({ data: [] }),
      itemIds.length > 0 ? supabase.from("item_master").select("item_id, item_code, item_name, must_return_to_scrap").in("item_id", itemIds) : Promise.resolve({ data: [] }),
      serialIds.length > 0 ? supabase.from("serial_units").select("serial_unit_id, serial_no, qr_code").in("serial_unit_id", serialIds) : Promise.resolve({ data: [] }),
      repairIds.length > 0 ? supabase.from("repair_requests").select("repair_id, repair_code").in("repair_id", repairIds) : Promise.resolve({ data: [] }),
      supabase.from("warehouses").select("warehouse_id, warehouse_code, warehouse_name").eq("is_active", true).order("warehouse_code"),
    ]);

    const assetLabel = new Map(((assetResult.data ?? []) as Array<{ asset_id: string; asset_code: string; asset_name: string }>).map((r) => [r.asset_id, r.asset_name || r.asset_code]));
    const itemRows = (itemResult.data ?? []) as Array<{ item_id: string; item_code: string; item_name: string; must_return_to_scrap?: boolean }>;
    const itemName = new Map(itemRows.map((r) => [r.item_id, `${r.item_code} - ${r.item_name}`]));
    const itemMustReturn = new Map(itemRows.map((r) => [r.item_id, Boolean(r.must_return_to_scrap)]));
    const serialRows = (serialResult.data ?? []) as Array<{ serial_unit_id: string; serial_no: string; qr_code: string }>;
    const serialNo = new Map(serialRows.map((r) => [r.serial_unit_id, r.serial_no]));
    const serialQr = new Map(serialRows.map((r) => [r.serial_unit_id, r.qr_code]));
    const repairCode = new Map(((repairResult.data ?? []) as Array<{ repair_id: string; repair_code: string }>).map((r) => [r.repair_id, r.repair_code]));

    const toRow = (c: Raw): BoardRow => ({
      asset_component_id: c.asset_component_id,
      assetLabel: assetLabel.get(c.asset_id) ?? "Tài sản",
      disposal: c.recovery_disposal ?? null,
      expectedQr: c.serial_unit_id ? serialQr.get(c.serial_unit_id) ?? null : null,
      expectedSerial: c.serial_unit_id ? serialNo.get(c.serial_unit_id) ?? null : null,
      hasSerial: Boolean(c.serial_unit_id),
      itemName: c.item_id ? itemName.get(c.item_id) ?? "Linh kiện" : "Linh kiện",
      mustReturn: c.item_id ? itemMustReturn.get(c.item_id) ?? false : false,
      positionLabel: c.position_label || c.position_code,
      recoveredAt: c.recovered_at ?? null,
      removedAt: c.removed_at,
      repairCode: c.removed_repair_id ? repairCode.get(c.removed_repair_id) ?? null : null,
      repairId: c.removed_repair_id,
    });

    setPending(pendRaw.map(toRow));
    setScrapped(scrapRaw.map(toRow));

    const wh = ((warehouseResult.data ?? []) as Array<{ warehouse_id: string; warehouse_code: string; warehouse_name: string }>)
      .filter((r) => (scopeSet ? scopeSet.has(r.warehouse_id) : true))
      .map((r) => ({ label: `${r.warehouse_code} - ${r.warehouse_name}`, value: r.warehouse_id }));
    setWarehouses(wh);
    setDefaultWarehouseId((current) => current || (wh.length === 1 ? wh[0].value : ""));
    setLoading(false);
  }, [scopedWarehouseIds, supabase]);

  useEffect(() => {
    if (canUsePage) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadData();
    } else {
      setLoading(false);
    }
  }, [canUsePage, loadData]);

  const draftFor = useCallback((row: BoardRow): Draft => drafts[row.asset_component_id] ?? { disposal: "RETURN_TO_SCRAP", warehouseId: defaultWarehouseId }, [drafts, defaultWarehouseId]);

  const filteredPending = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pending.filter((row) => {
      if (onlyOverdue && (daysSince(row.removedAt) ?? 0) < OVERDUE_DAYS) {
        return false;
      }
      return !q || `${row.itemName} ${row.expectedSerial ?? ""} ${row.assetLabel} ${row.repairCode ?? ""} ${row.positionLabel ?? ""}`.toLowerCase().includes(q);
    });
  }, [pending, query, onlyOverdue]);

  const summary = useMemo(
    () => ({ total: pending.length, overdue: pending.filter((r) => (daysSince(r.removedAt) ?? 0) >= OVERDUE_DAYS).length, mustReturn: pending.filter((r) => r.mustReturn).length }),
    [pending],
  );

  const doRecover = useCallback(
    async (row: BoardRow, scannedCode?: string): Promise<boolean> => {
      const draft = draftFor(row);
      const disposal = row.mustReturn ? "RETURN_TO_SCRAP" : draft.disposal;
      if (disposal === "RETURN_TO_SCRAP" && !draft.warehouseId) {
        setMessage(`Chọn kho phế liệu cho: ${row.itemName}.`);
        return false;
      }
      if (disposal === "RETURN_TO_SCRAP" && row.hasSerial && !codeMatches(scannedCode ?? "", row.expectedSerial, row.expectedQr)) {
        setMessage(`Cần quét đúng QR đồ cũ (serial cần thu: ${row.expectedSerial ?? "—"}).`);
        return false;
      }
      const { error } = await supabase.rpc("recover_old_part_to_scrap", {
        p_asset_component_id: row.asset_component_id,
        p_disposal: disposal,
        p_location_id: null,
        p_scanned_code: scannedCode ?? null,
        p_warehouse_id: disposal === "RETURN_TO_SCRAP" ? draft.warehouseId : null,
      });
      if (error) {
        setMessage(error.message);
        return false;
      }
      setPending((current) => current.filter((r) => r.asset_component_id !== row.asset_component_id));
      return true;
    },
    [draftFor, supabase],
  );

  async function handleRecoverOne(row: BoardRow) {
    setSaving(true);
    setMessage(null);
    const ok = await doRecover(row);
    if (ok) {
      setMessage("Đã thu hồi 1 đồ cũ.");
    }
    setSaving(false);
  }

  async function handleScanResult(code: string) {
    const row = pending.find((r) => r.asset_component_id === scanComponentId);
    setScanComponentId(null);
    if (!row) {
      return;
    }
    setSaving(true);
    setMessage(null);
    const ok = await doRecover(row, code);
    if (ok) {
      setMessage("Đã quét khớp & thu về kho phế liệu.");
    }
    setSaving(false);
  }

  async function handleRecoverAll() {
    // Bulk: chỉ hàng KHÔNG serial, trả kho phế liệu, đã có kho nhận. Hàng serial phải quét riêng.
    const targets = filteredPending.filter((row) => {
      const draft = draftFor(row);
      const disposal = row.mustReturn ? "RETURN_TO_SCRAP" : draft.disposal;
      return disposal === "RETURN_TO_SCRAP" && !row.hasSerial && Boolean(draft.warehouseId);
    });
    if (targets.length === 0) {
      setMessage("Không có hàng (không serial) đủ điều kiện thu hàng loạt. Hàng có serial phải quét từng cái.");
      return;
    }
    setSaving(true);
    setMessage(null);
    let done = 0;
    for (const row of targets) {
      const ok = await doRecover(row);
      if (ok) {
        done += 1;
      } else {
        break;
      }
    }
    setSaving(false);
    if (done > 0) {
      setMessage(`Đã thu hồi ${done} đồ cũ về kho phế liệu.`);
    }
  }

  if (!canUsePage) {
    return (
      <main className="space-y-6">
        <h1 className="text-3xl font-bold text-slate-950">Thu hồi đồ cũ</h1>
        <div className="border-t border-slate-200 pt-6 text-slate-600">Tài khoản hiện tại không có quyền thu hồi đồ cũ (cần vai trò Thủ kho).</div>
      </main>
    );
  }

  return (
    <main className="space-y-6">
      <section>
        <h1 className="text-3xl font-bold text-slate-950">Thu hồi đồ cũ</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Tất cả đồ cũ đã tháo từ các phiếu sửa đang chờ thủ kho thu về kho phế liệu. Hàng có serial phải quét QR đối chiếu; hàng số lượng thu nhanh.
        </p>
      </section>

      <section className="grid gap-4 border-y border-slate-200 py-5 md:grid-cols-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Đang chờ thu</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">{summary.total}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Quá hạn (≥{OVERDUE_DAYS} ngày)</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{summary.overdue}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Bắt buộc lưu kho</p>
          <p className="mt-1 text-2xl font-bold text-slate-950">{summary.mustReturn}</p>
        </div>
      </section>

      <div className="flex gap-2">
        <button className={`h-9 rounded-md border px-4 text-sm font-semibold ${view === "PENDING" ? "border-[color:var(--primary)] text-[color:var(--primary)]" : "border-slate-200 text-slate-600"}`} onClick={() => setView("PENDING")} type="button">
          Chờ thu ({pending.length})
        </button>
        <button className={`h-9 rounded-md border px-4 text-sm font-semibold ${view === "SCRAPPED" ? "border-[color:var(--primary)] text-[color:var(--primary)]" : "border-slate-200 text-slate-600"}`} onClick={() => setView("SCRAPPED")} type="button">
          Đã hủy chờ kiểm kê ({scrapped.length})
        </button>
      </div>

      {view === "PENDING" ? (
        <>
          <section className="flex flex-col gap-3 md:flex-row md:items-end">
            <label className="flex-1">
              <span className="text-sm font-semibold text-slate-700">Tìm</span>
              <input className="mt-1 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 outline-none focus:border-[color:var(--primary)]" onChange={(event) => setQuery(event.target.value)} placeholder="Mặt hàng, serial, tài sản, mã phiếu..." value={query} />
            </label>
            <label className="md:w-72">
              <span className="text-sm font-semibold text-slate-700">Kho phế liệu mặc định</span>
              <Select
                onChange={(value) => {
                  setDefaultWarehouseId(value);
                  setDrafts((cur) => {
                    const next = { ...cur };
                    pending.forEach((row) => {
                      next[row.asset_component_id] = { disposal: next[row.asset_component_id]?.disposal ?? "RETURN_TO_SCRAP", warehouseId: value };
                    });
                    return next;
                  });
                }}
                options={warehouses}
                value={defaultWarehouseId}
              />
            </label>
            <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
              <input checked={onlyOverdue} onChange={(event) => setOnlyOverdue(event.target.checked)} type="checkbox" />
              Chỉ quá hạn
            </label>
            <Button disabled={saving || filteredPending.length === 0} onClick={() => void handleRecoverAll()} type="button" variant="outline">
              Thu tất cả (không serial)
            </Button>
            <button className="h-11 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700" onClick={() => void loadData()} type="button">
              Tải lại
            </button>
          </section>

          <Notice message={message} tone={message && message.startsWith("Đã") ? "success" : "error"} />

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-950">Danh sách chờ thu</h2>
              <span className="text-sm text-slate-500">{loading ? "Đang tải..." : `${filteredPending.length} dòng`}</span>
            </div>

            {filteredPending.length === 0 && !loading ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-slate-500">Không có đồ cũ nào chờ thu hồi.</div>
            ) : (
              <div className="space-y-2">
                {filteredPending.map((row) => {
                  const draft = draftFor(row);
                  const days = daysSince(row.removedAt);
                  const overdue = (days ?? 0) >= OVERDUE_DAYS;
                  const disposal = row.mustReturn ? "RETURN_TO_SCRAP" : draft.disposal;
                  const needScan = disposal === "RETURN_TO_SCRAP" && row.hasSerial;
                  return (
                    <div className="rounded-lg border border-slate-200 p-3 md:grid md:grid-cols-[1.6fr_1.1fr_0.8fr_1fr_1.1fr_auto] md:items-center md:gap-3" key={row.asset_component_id}>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">
                          {row.itemName} {row.hasSerial ? <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] text-sky-700">serial</span> : null}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {row.expectedSerial ? `${row.expectedSerial} · ` : ""}
                          {row.assetLabel}
                          {row.positionLabel ? ` · ${row.positionLabel}` : ""}
                        </p>
                      </div>
                      <div className="mt-1 text-sm md:mt-0">
                        {row.repairId ? (
                          <Link className="text-sky-700 hover:underline" href={`/repair/requests/${row.repairId}`} rel="noopener noreferrer" target="_blank">
                            {row.repairCode ?? "Phiếu sửa"}
                          </Link>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </div>
                      <div className="mt-1 text-sm md:mt-0">
                        <span className={overdue ? "font-semibold text-rose-600" : "text-slate-600"}>
                          {shortDate(row.removedAt)}
                          {days !== null ? ` · ${days}n` : ""}
                        </span>
                      </div>
                      <div className="mt-2 md:mt-0">
                        {row.mustReturn ? (
                          <span className="inline-block rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-600">Bắt buộc trả kho</span>
                        ) : (
                          <Select
                            includeBlank={false}
                            onChange={(value) => setDrafts((cur) => ({ ...cur, [row.asset_component_id]: { ...draft, disposal: value } }))}
                            options={[
                              { label: "Trả kho phế liệu", value: "RETURN_TO_SCRAP" },
                              { label: "Hủy (có ảnh)", value: "SCRAPPED" },
                            ]}
                            value={draft.disposal}
                          />
                        )}
                      </div>
                      <div className="mt-2 md:mt-0">
                        {disposal === "RETURN_TO_SCRAP" ? (
                          <Select onChange={(value) => setDrafts((cur) => ({ ...cur, [row.asset_component_id]: { ...draft, warehouseId: value } }))} options={warehouses} value={draft.warehouseId} />
                        ) : (
                          <span className="text-xs text-slate-400">Không nhập kho</span>
                        )}
                      </div>
                      <div className="mt-2 md:mt-0">
                        {needScan ? (
                          <Button disabled={saving} onClick={() => setScanComponentId(row.asset_component_id)} size="sm" type="button">
                            Quét & thu
                          </Button>
                        ) : (
                          <Button disabled={saving} onClick={() => void handleRecoverOne(row)} size="sm" type="button">
                            Thu
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-950">Đã hủy — chờ kiểm kê/thanh lý</h2>
            <button className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700" onClick={() => void loadData()} type="button">
              Tải lại
            </button>
          </div>
          {scrapped.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-slate-500">Chưa có đồ cũ nào bị hủy.</div>
          ) : (
            <div className="space-y-2">
              {scrapped.map((row) => (
                <div className="rounded-lg border border-slate-200 p-3 md:flex md:items-center md:justify-between md:gap-3" key={row.asset_component_id}>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{row.itemName}</p>
                    <p className="truncate text-xs text-slate-500">
                      {row.expectedSerial ? `${row.expectedSerial} · ` : ""}
                      {row.assetLabel}
                      {row.positionLabel ? ` · ${row.positionLabel}` : ""}
                    </p>
                  </div>
                  <div className="mt-1 flex items-center gap-4 text-sm md:mt-0">
                    {row.repairId ? (
                      <Link className="text-sky-700 hover:underline" href={`/repair/requests/${row.repairId}`} rel="noopener noreferrer" target="_blank">
                        {row.repairCode ?? "Phiếu sửa"}
                      </Link>
                    ) : null}
                    <span className="text-slate-500">Hủy {shortDate(row.recoveredAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {scanComponentId ? <QrScannerModal onClose={() => setScanComponentId(null)} onResult={handleScanResult} title="Quét QR đồ cũ" /> : null}
    </main>
  );
}
