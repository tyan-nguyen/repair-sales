"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice, Select } from "@/components/vertical-slice/basic-controls";
import { effectiveAxleConfig, generateTirePositions, type TirePosition } from "@/lib/assets/axle-positions";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type TrackedItem = {
  item_id: string;
  label: string;
  qtyIssued: number;
};

type SerialOption = {
  label: string;
  value: string;
};

type InstalledComponent = {
  asset_component_id: string;
  item_id: string | null;
  position_code: string | null;
};

function TirePicker({ onChange, positions, value }: { onChange: (code: string) => void; positions: TirePosition[]; value: string }) {
  const axleNos = Array.from(new Set(positions.filter((pos) => pos.axleNo != null).map((pos) => pos.axleNo as number))).sort((a, b) => a - b);
  const spares = positions.filter((pos) => pos.axleNo == null);
  const wheelClass = (code: string) =>
    `flex h-12 w-9 items-center justify-center rounded-md border text-[11px] ${value === code ? "border-teal-700 bg-teal-600 font-semibold text-white" : "border-slate-300 bg-white text-slate-700 hover:border-teal-500"}`;
  return (
    <div className="rounded-md bg-slate-50 p-3">
      <div className="flex flex-col items-center gap-2">
        {axleNos.map((no) => {
          const left = positions.filter((pos) => pos.axleNo === no && pos.side === "T");
          const right = positions.filter((pos) => pos.axleNo === no && pos.side === "P");
          return (
            <div className="flex flex-col items-center gap-1" key={no}>
              <span className="text-[10px] text-slate-400">Trục {no}</span>
              <div className="flex items-center gap-8">
                <div className="flex gap-1">
                  {left.map((pos) => (
                    <button className={wheelClass(pos.code)} key={pos.code} onClick={() => onChange(pos.code)} title={pos.label} type="button">{pos.code}</button>
                  ))}
                </div>
                <div className="flex gap-1">
                  {right.map((pos) => (
                    <button className={wheelClass(pos.code)} key={pos.code} onClick={() => onChange(pos.code)} title={pos.label} type="button">{pos.code}</button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
        {spares.length > 0 ? (
          <div className="mt-1 flex items-center gap-1">
            <span className="mr-1 text-[10px] text-slate-400">Sơ-cua</span>
            {spares.map((pos) => (
              <button className={wheelClass(pos.code)} key={pos.code} onClick={() => onChange(pos.code)} title={pos.label} type="button">{pos.code}</button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="mt-2 flex items-center justify-center gap-3">
        <span className="text-xs text-teal-700">{value ? `Đã chọn: ${value}` : "Chưa chọn vị trí"}</span>
        <button className="text-xs text-slate-500 underline" onClick={() => onChange("")} type="button">Không theo vị trí</button>
      </div>
    </div>
  );
}

export function AssetComponentInstallPanel({
  assetId,
  onChanged,
  repairId,
}: {
  assetId: string;
  onChanged?: () => void;
  repairId: string;
}) {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [items, setItems] = useState<TrackedItem[]>([]);
  const [positions, setPositions] = useState<TirePosition[]>([]);
  const [installed, setInstalled] = useState<InstalledComponent[]>([]);
  const [serialsByItem, setSerialsByItem] = useState<Record<string, SerialOption[]>>({});
  const [drafts, setDrafts] = useState<Record<string, { position: string; serialUnitId: string }>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const { data: partRows } = await supabase
      .from("repair_part_requests")
      .select("item_id, qty_issued, item_master(item_code, item_name, need_asset_install_tracking)")
      .eq("repair_id", repairId);

    const trackedMap = new Map<string, TrackedItem>();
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
      });
    });
    const tracked = Array.from(trackedMap.values());
    setItems(tracked);

    const [{ data: assetRow }, { data: memberRow }, { data: compRows }] = await Promise.all([
      supabase.from("assets").select("axle_config_override").eq("asset_id", assetId).maybeSingle(),
      supabase.from("asset_group_members").select("asset_group_id").eq("asset_id", assetId).maybeSingle(),
      supabase.from("asset_components").select("asset_component_id, item_id, position_code").eq("asset_id", assetId).eq("status", "INSTALLED"),
    ]);

    let groupConfig: unknown = null;
    if (memberRow?.asset_group_id) {
      const { data: groupRow } = await supabase
        .from("asset_groups")
        .select("axle_config")
        .eq("asset_group_id", memberRow.asset_group_id)
        .maybeSingle();
      groupConfig = groupRow?.axle_config ?? null;
    }
    setPositions(generateTirePositions(effectiveAxleConfig(assetRow?.axle_config_override, groupConfig)));
    setInstalled((compRows ?? []) as InstalledComponent[]);

    const itemIds = tracked.map((item) => item.item_id);
    if (itemIds.length > 0) {
      const { data: serialRows } = await supabase
        .from("serial_units")
        .select("serial_unit_id, item_id, serial_no, status")
        .in("item_id", itemIds)
        .in("status", ["IN_STOCK", "ISSUED_REPAIR"]);
      const grouped: Record<string, SerialOption[]> = {};
      ((serialRows ?? []) as Array<{ serial_unit_id: string; item_id: string; serial_no: string }>).forEach((row) => {
        (grouped[row.item_id] ??= []).push({ label: row.serial_no, value: row.serial_unit_id });
      });
      setSerialsByItem(grouped);
    } else {
      setSerialsByItem({});
    }
  }, [assetId, repairId, supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, [loadData]);

  async function install(item: TrackedItem) {
    const draft = drafts[item.item_id] ?? { position: "", serialUnitId: "" };
    if (!draft.serialUnitId) {
      setMessage("Chọn serial của linh kiện mới trước khi lắp.");
      return;
    }
    setSaving(true);
    setMessage(null);
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id ?? null;
    const positionCode = draft.position || null;
    const positionLabel = positionCode ? positions.find((pos) => pos.code === positionCode)?.label ?? positionCode : null;

    let removeQuery = supabase
      .from("asset_components")
      .update({ removed_at: new Date().toISOString(), removed_by: uid, removed_repair_id: repairId, status: "REMOVED" })
      .eq("asset_id", assetId)
      .eq("status", "INSTALLED");
    removeQuery = positionCode ? removeQuery.eq("position_code", positionCode) : removeQuery.eq("item_id", item.item_id);
    await removeQuery;

    const { error } = await supabase.from("asset_components").insert({
      asset_id: assetId,
      installed_by: uid,
      installed_repair_id: repairId,
      item_id: item.item_id,
      position_code: positionCode,
      position_label: positionLabel,
      serial_unit_id: draft.serialUnitId,
      status: "INSTALLED",
    });
    if (!error) {
      await supabase.from("serial_units").update({ status: "INSTALLED" }).eq("serial_unit_id", draft.serialUnitId);
    }
    setSaving(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setMessage("Đã lắp linh kiện lên xe và đánh dấu cái cũ đã tháo.");
    setDrafts((current) => ({ ...current, [item.item_id]: { position: "", serialUnitId: "" } }));
    onChanged?.();
    await loadData();
  }

  if (items.length === 0) {
    return null;
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold text-slate-950">Lắp linh kiện lên xe</h2>
      <p className="mt-1 text-sm text-slate-600">Linh kiện có cờ &quot;Lắp trên tài sản&quot; đã xuất cho phiếu này. Chọn serial mới + vị trí rồi bấm Lắp — hệ thống tự đánh dấu cái cũ đã tháo.</p>
      <div className="mt-4 space-y-4">
        {items.map((item) => {
          const draft = drafts[item.item_id] ?? { position: "", serialUnitId: "" };
          const serials = serialsByItem[item.item_id] ?? [];
          const oldAtPosition = draft.position
            ? installed.find((comp) => comp.position_code === draft.position)
            : installed.find((comp) => comp.item_id === item.item_id && !comp.position_code);
          return (
            <div className="rounded-md border border-slate-200 p-3" key={item.item_id}>
              <p className="text-sm font-medium text-slate-900">{item.label} <span className="text-xs font-normal text-slate-500">· đã xuất {item.qtyIssued}</span></p>
              <div className="mt-2 max-w-sm">
                <label className="text-sm">
                  <span className="text-xs text-slate-500">Serial linh kiện mới</span>
                  <Select
                    onChange={(value) => setDrafts((current) => ({ ...current, [item.item_id]: { ...draft, serialUnitId: value } }))}
                    options={serials}
                    value={draft.serialUnitId}
                  />
                  {serials.length === 0 ? <span className="text-xs text-rose-600">Chưa có serial trong kho/đã xuất cho mặt hàng này.</span> : null}
                </label>
              </div>
              {positions.length > 0 ? (
                <div className="mt-3">
                  <span className="text-xs text-slate-500">Vị trí lắp — bấm sơ đồ</span>
                  <TirePicker
                    onChange={(code) => setDrafts((current) => ({ ...current, [item.item_id]: { ...draft, position: code } }))}
                    positions={positions}
                    value={draft.position}
                  />
                </div>
              ) : null}
              {oldAtPosition ? (
                <p className="mt-2 text-xs text-amber-700">Cái cũ ở đây sẽ được đánh dấu &quot;đã tháo, phải nộp xác&quot;.</p>
              ) : null}
              <Button className="mt-3" disabled={saving} onClick={() => install(item)} size="sm" type="button">
                Lắp lên xe
              </Button>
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
