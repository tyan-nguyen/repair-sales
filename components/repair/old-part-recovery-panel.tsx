"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { QrScannerModal } from "@/components/common/qr-scanner-modal";
import { Button } from "@/components/ui/button";
import { Notice, Select } from "@/components/vertical-slice/basic-controls";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type RemovedComponent = {
  asset_component_id: string;
  expectedQr: string | null;
  expectedSerial: string | null;
  hasSerial: boolean;
  itemName: string | null;
  mustReturn: boolean;
  positionLabel: string | null;
};

type LocationOption = { code: string; label: string; value: string; warehouseId: string };

type Draft = { disposal: string; locationId: string; scannedCode: string; warehouseId: string };

const emptyDraft: Draft = { disposal: "RETURN_TO_SCRAP", locationId: "", scannedCode: "", warehouseId: "" };

function codeMatches(scanned: string, serial: string | null, qr: string | null): boolean {
  const s = scanned.trim().toLowerCase();
  if (!s) {
    return false;
  }
  return s === (serial ?? "").trim().toLowerCase() || s === (qr ?? "").trim().toLowerCase();
}

export function OldPartRecoveryPanel({ onChanged, repairId, scopedWarehouseIds }: { onChanged?: () => void; repairId: string; scopedWarehouseIds?: string[] | null }) {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [rows, setRows] = useState<RemovedComponent[]>([]);
  const [warehouses, setWarehouses] = useState<Array<{ label: string; value: string }>>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [scanTarget, setScanTarget] = useState<{ componentId: string; mode: "part" | "location" } | null>(null);

  const loadData = useCallback(async () => {
    const { data: compRows } = await supabase
      .from("asset_components")
      .select("asset_component_id, position_label, position_code, item_id, serial_unit_id")
      .eq("removed_repair_id", repairId)
      .eq("status", "REMOVED")
      .is("recovered_at", null);

    const comps = (compRows ?? []) as Array<{ asset_component_id: string; position_label: string | null; position_code: string | null; item_id: string | null; serial_unit_id: string | null }>;
    const itemIds = Array.from(new Set(comps.map((row) => row.item_id).filter(Boolean))) as string[];
    const serialIds = Array.from(new Set(comps.map((row) => row.serial_unit_id).filter(Boolean))) as string[];

    const [itemResult, serialResult, warehouseResult] = await Promise.all([
      itemIds.length > 0 ? supabase.from("item_master").select("item_id, item_code, item_name, must_return_to_scrap").in("item_id", itemIds) : Promise.resolve({ data: [] }),
      serialIds.length > 0 ? supabase.from("serial_units").select("serial_unit_id, serial_no, qr_code").in("serial_unit_id", serialIds) : Promise.resolve({ data: [] }),
      supabase.from("warehouses").select("warehouse_id, warehouse_code, warehouse_name").eq("is_active", true).order("warehouse_code"),
    ]);

    const itemRows = (itemResult.data ?? []) as Array<{ item_id: string; item_code: string; item_name: string; must_return_to_scrap?: boolean }>;
    const itemName = new Map(itemRows.map((row) => [row.item_id, `${row.item_code} - ${row.item_name}`]));
    const itemMustReturn = new Map(itemRows.map((row) => [row.item_id, Boolean(row.must_return_to_scrap)]));
    const serialRows = (serialResult.data ?? []) as Array<{ serial_unit_id: string; serial_no: string; qr_code: string }>;
    const serialNo = new Map(serialRows.map((row) => [row.serial_unit_id, row.serial_no]));
    const serialQr = new Map(serialRows.map((row) => [row.serial_unit_id, row.qr_code]));

    setRows(
      comps.map((row) => ({
        asset_component_id: row.asset_component_id,
        expectedQr: row.serial_unit_id ? serialQr.get(row.serial_unit_id) ?? null : null,
        expectedSerial: row.serial_unit_id ? serialNo.get(row.serial_unit_id) ?? null : null,
        hasSerial: Boolean(row.serial_unit_id),
        itemName: row.item_id ? itemName.get(row.item_id) ?? null : null,
        mustReturn: row.item_id ? itemMustReturn.get(row.item_id) ?? false : false,
        positionLabel: row.position_label || row.position_code,
      })),
    );

    const scopeSet = scopedWarehouseIds && scopedWarehouseIds.length > 0 ? new Set(scopedWarehouseIds) : null;
    const wh = ((warehouseResult.data ?? []) as Array<{ warehouse_id: string; warehouse_code: string; warehouse_name: string }>).filter((row) => (scopeSet ? scopeSet.has(row.warehouse_id) : true));
    setWarehouses(wh.map((row) => ({ label: `${row.warehouse_code} - ${row.warehouse_name}`, value: row.warehouse_id })));

    const warehouseIds = wh.map((row) => row.warehouse_id);
    if (warehouseIds.length > 0) {
      const { data: locRows } = await supabase
        .from("locations")
        .select("location_id, location_code, location_name, warehouse_id")
        .eq("is_active", true)
        .in("warehouse_id", warehouseIds)
        .order("location_code");
      setLocations(
        ((locRows ?? []) as Array<{ location_id: string; location_code: string; location_name: string; warehouse_id: string }>).map((row) => ({
          code: row.location_code,
          label: `${row.location_code} - ${row.location_name}`,
          value: row.location_id,
          warehouseId: row.warehouse_id,
        })),
      );
    } else {
      setLocations([]);
    }
  }, [repairId, scopedWarehouseIds, supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [loadData]);

  const draftFor = useCallback((id: string): Draft => drafts[id] ?? emptyDraft, [drafts]);

  function setDraft(id: string, patch: Partial<Draft>) {
    setDrafts((current) => ({ ...current, [id]: { ...(current[id] ?? emptyDraft), ...patch } }));
  }

  function handleScan(code: string) {
    if (!scanTarget) {
      return;
    }
    const { componentId, mode } = scanTarget;
    if (mode === "part") {
      setDraft(componentId, { scannedCode: code });
    } else {
      const draft = draftFor(componentId);
      const loc = locations.find((item) => item.warehouseId === draft.warehouseId && item.code.trim().toLowerCase() === code.trim().toLowerCase());
      if (loc) {
        setDraft(componentId, { locationId: loc.value });
        setMessage(null);
      } else {
        setMessage(`Không thấy kệ có mã "${code}" trong kho đã chọn.`);
      }
    }
    setScanTarget(null);
  }

  async function recover(comp: RemovedComponent) {
    const draft = draftFor(comp.asset_component_id);
    const disposal = comp.mustReturn ? "RETURN_TO_SCRAP" : draft.disposal;
    if (disposal === "RETURN_TO_SCRAP" && !draft.warehouseId) {
      setMessage("Chọn kho phế liệu để thu về.");
      return;
    }
    if (disposal === "RETURN_TO_SCRAP" && comp.hasSerial && !codeMatches(draft.scannedCode, comp.expectedSerial, comp.expectedQr)) {
      setMessage(`Cần quét/nhập đúng QR của đồ cũ (serial cần thu: ${comp.expectedSerial ?? "—"}).`);
      return;
    }
    setSaving(true);
    setMessage(null);
    const { error } = await supabase.rpc("recover_old_part_to_scrap", {
      p_asset_component_id: comp.asset_component_id,
      p_disposal: disposal,
      p_location_id: disposal === "RETURN_TO_SCRAP" && draft.locationId ? draft.locationId : null,
      p_scanned_code: draft.scannedCode || null,
      p_warehouse_id: disposal === "RETURN_TO_SCRAP" ? draft.warehouseId : null,
    });
    setSaving(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setMessage(disposal === "RETURN_TO_SCRAP" ? "Đã thu về kho phế liệu (đã cập nhật tồn kho)." : "Đã ghi nhận hủy đồ cũ.");
    onChanged?.();
    await loadData();
  }

  if (rows.length === 0) {
    return null;
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold text-slate-950">
        Thu hồi đồ cũ đã tháo <span className="text-xs font-normal text-slate-500">· Thủ kho · không chặn hoàn tất phiếu</span>
      </h2>
      <div className="mt-3 space-y-3">
        {rows.map((comp) => {
          const draft = draftFor(comp.asset_component_id);
          const disposal = comp.mustReturn ? "RETURN_TO_SCRAP" : draft.disposal;
          const matched = comp.hasSerial && codeMatches(draft.scannedCode, comp.expectedSerial, comp.expectedQr);
          const locOptions = locations.filter((item) => item.warehouseId === draft.warehouseId).map((item) => ({ label: item.label, value: item.value }));
          return (
            <div className="rounded-md border border-slate-200 p-3" key={comp.asset_component_id}>
              <p className="text-sm font-medium text-slate-900">
                {comp.itemName || "Linh kiện"}{" "}
                {comp.expectedSerial ? <span className="text-xs font-normal text-slate-500">· {comp.expectedSerial}</span> : null}{" "}
                {comp.positionLabel ? <span className="text-xs font-normal text-slate-500">· {comp.positionLabel}</span> : null}
              </p>

              {comp.hasSerial && disposal === "RETURN_TO_SCRAP" ? (
                <div className="mt-2 rounded-md bg-slate-50 p-2">
                  <div className="flex items-center gap-2">
                    <Button onClick={() => setScanTarget({ componentId: comp.asset_component_id, mode: "part" })} size="sm" type="button" variant="outline">
                      Quét QR đồ cũ
                    </Button>
                    {draft.scannedCode ? (
                      matched ? (
                        <span className="text-sm font-semibold text-emerald-600">✓ Khớp</span>
                      ) : (
                        <span className="text-sm font-semibold text-rose-600">✕ Không khớp ({draft.scannedCode})</span>
                      )
                    ) : (
                      <span className="text-xs text-slate-500">Bắt buộc quét để đối chiếu</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Serial cần thu: <span className="font-mono">{comp.expectedSerial ?? "—"}</span></p>
                </div>
              ) : null}

              <div className="mt-2 grid gap-3 md:grid-cols-2">
                {comp.mustReturn ? (
                  <div className="text-sm">
                    <span className="text-xs text-slate-500">Xử lý</span>
                    <div className="mt-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">Bắt buộc trả kho phế liệu (cấm hủy)</div>
                  </div>
                ) : (
                  <label className="text-sm">
                    <span className="text-xs text-slate-500">Xử lý</span>
                    <Select
                      includeBlank={false}
                      onChange={(value) => setDraft(comp.asset_component_id, { disposal: value })}
                      options={[
                        { label: "Trả kho phế liệu", value: "RETURN_TO_SCRAP" },
                        { label: "Hủy (có ảnh)", value: "SCRAPPED" },
                      ]}
                      value={draft.disposal}
                    />
                  </label>
                )}
                {disposal === "RETURN_TO_SCRAP" ? (
                  <label className="text-sm">
                    <span className="text-xs text-slate-500">Kho nhận</span>
                    <Select onChange={(value) => setDraft(comp.asset_component_id, { locationId: "", warehouseId: value })} options={warehouses} value={draft.warehouseId} />
                  </label>
                ) : null}
              </div>

              {disposal === "RETURN_TO_SCRAP" && draft.warehouseId ? (
                <div className="mt-2">
                  <span className="text-xs text-slate-500">Kệ (tùy chọn)</span>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="flex-1">
                      <Select onChange={(value) => setDraft(comp.asset_component_id, { locationId: value })} options={locOptions} value={draft.locationId} />
                    </div>
                    <Button onClick={() => setScanTarget({ componentId: comp.asset_component_id, mode: "location" })} size="sm" type="button" variant="outline">
                      Quét kệ
                    </Button>
                  </div>
                </div>
              ) : null}

              <Button className="mt-3" disabled={saving} onClick={() => recover(comp)} size="sm" type="button">
                Đã thu về kho
              </Button>
            </div>
          );
        })}
      </div>
      <div className="mt-3">
        <Notice message={message} tone={message && message.startsWith("Đã") ? "success" : "error"} />
      </div>

      {scanTarget ? (
        <QrScannerModal
          onClose={() => setScanTarget(null)}
          onResult={handleScan}
          title={scanTarget.mode === "part" ? "Quét QR đồ cũ" : "Quét mã kệ"}
        />
      ) : null}
    </section>
  );
}
