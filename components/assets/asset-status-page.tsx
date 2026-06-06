"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useRoleOverride } from "@/components/layout/user-role-context";
import { assetStatusLabel, assetStatusTone } from "@/lib/assets/asset-status-display";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type Row = Record<string, unknown>;

type AssetRow = Row & {
  asset_code?: string | null;
  asset_id: string;
  asset_name?: string | null;
  current_status?: string | null;
  default_location_id?: string | null;
  department_id?: string | null;
  managing_department_id?: string | null;
  plate_no?: string | null;
};

type RepairRow = Row & {
  asset_id?: string | null;
  repair_id: string;
  status?: string | null;
  urgency?: string | null;
};

type UseLineRow = Row & {
  asset_id?: string | null;
  hold_until?: string | null;
  planned_end_at?: string | null;
  status?: string | null;
  use_request_id?: string | null;
  use_request_line_id: string;
};

const closedStatusTokens = ["DONE", "CLOSED", "COMPLETED", "CANCELLED", "RETURNED", "FINISHED"];
const activeUseStatuses = ["IN_USE", "STOPPED_DOWN", "STANDBY_ON_SITE", "IN_USE_WITH_FAULT"];
const highUrgencyTokens = ["HIGH", "URGENT", "CRITICAL", "KHAN"];

function asText(value: unknown, fallback = "-") {
  if (typeof value === "string" && value.trim()) {
    return value;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return fallback;
}

function isClosedStatus(status: unknown) {
  const normalized = asText(status, "").toUpperCase();
  return closedStatusTokens.some((token) => normalized.includes(token));
}

function assetLabel(asset: AssetRow) {
  const code = asText(asset.asset_code, "");
  const name = asText(asset.asset_name, "");
  if (code && name) {
    return `${code} - ${name}`;
  }
  return code || name || "Tài sản";
}

function shortDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit" }).format(date);
}

// Nhắc thu hồi theo dòng sử dụng đang mở: quá hạn / sắp đến hạn / còn hạn.
function dueReminderForLine(line: UseLineRow): { label: string; tone: "danger" | "warning" | "muted" } | null {
  if (!activeUseStatuses.includes(asText(line.status, ""))) {
    return null;
  }
  const isStandby = asText(line.status, "") === "STANDBY_ON_SITE";
  const target = isStandby && typeof line.hold_until === "string" ? line.hold_until : line.planned_end_at;
  if (typeof target !== "string" || !target) {
    return null;
  }
  const endTime = new Date(target).getTime();
  if (Number.isNaN(endTime)) {
    return null;
  }
  const now = Date.now();
  if (endTime < now) {
    return { label: `Quá hạn ${shortDate(target)}`, tone: "danger" };
  }
  if (endTime - now <= 24 * 60 * 60 * 1000) {
    return { label: `Đến hạn ${shortDate(target)}`, tone: "warning" };
  }
  return { label: `Đến ${shortDate(target)}`, tone: "muted" };
}

function reminderClass(tone: "danger" | "warning" | "muted") {
  if (tone === "danger") {
    return "text-rose-600";
  }
  if (tone === "warning") {
    return "text-amber-600";
  }
  return "text-slate-500";
}

function statusTextClass(tone: "default" | "success" | "warning" | "danger" | "primary") {
  switch (tone) {
    case "success":
      return "text-emerald-600";
    case "warning":
      return "text-amber-600";
    case "danger":
      return "text-rose-600";
    case "primary":
      return "text-sky-700";
    default:
      return "text-slate-600";
  }
}

export function AssetStatusPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const { actualScopeRows, effectiveDepartmentIds, effectiveRoles } = useRoleOverride();
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [repairs, setRepairs] = useState<RepairRow[]>([]);
  const [useLines, setUseLines] = useState<UseLineRow[]>([]);
  const [departments, setDepartments] = useState<Row[]>([]);
  const [locations, setLocations] = useState<Row[]>([]);
  const [useRequests, setUseRequests] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const isAdmin = effectiveRoles.includes("ADMIN");
  const canUsePage = isAdmin || effectiveRoles.includes("ASSET_MANAGER");

  const scopedDepartmentIds = useMemo(() => {
    if (isAdmin || effectiveDepartmentIds === null) {
      return null;
    }
    const fromRoleScope = actualScopeRows
      .filter((row) => row.role_code === "ASSET_MANAGER" && row.is_active !== false)
      .map((row) => row.department_id)
      .filter(Boolean) as string[];
    return Array.from(new Set(fromRoleScope.length > 0 ? fromRoleScope : effectiveDepartmentIds));
  }, [actualScopeRows, effectiveDepartmentIds, isAdmin]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setNotice(null);

    const [{ data: assetRows, error: assetError }, { data: deptRows }, { data: locRows }] = await Promise.all([
      supabase.from("assets").select("*").order("asset_code", { ascending: true }),
      supabase.from("departments").select("department_id, department_code, department_name"),
      supabase.from("locations").select("location_id, location_code, location_name"),
    ]);

    if (assetError) {
      setNotice(assetError.message || "Không đọc được danh sách tài sản.");
      setAssets([]);
      setLoading(false);
      return;
    }

    setDepartments((deptRows ?? []) as Row[]);
    setLocations((locRows ?? []) as Row[]);

    const scopedAssets = ((assetRows ?? []) as AssetRow[]).filter((asset) => {
      if (!scopedDepartmentIds) {
        return true;
      }
      return scopedDepartmentIds.includes(asText(asset.department_id, ""))
        || scopedDepartmentIds.includes(asText(asset.managing_department_id, ""));
    });

    setAssets(scopedAssets);
    const assetIds = scopedAssets.map((asset) => asset.asset_id);

    if (assetIds.length === 0) {
      setRepairs([]);
      setUseLines([]);
      setUseRequests([]);
      setLoading(false);
      return;
    }

    const { data: repairRows, error: repairError } = await supabase
      .from("repair_requests")
      .select("*")
      .in("asset_id", assetIds)
      .order("reported_at", { ascending: false });

    if (repairError) {
      setNotice(repairError.message || "Không đọc được lịch sử sửa chữa.");
    }

    setRepairs((repairRows ?? []) as RepairRow[]);

    const { data: useLineRows } = await supabase
      .from("asset_use_request_lines")
      .select("*")
      .in("asset_id", assetIds)
      .order("created_at", { ascending: false })
      .limit(500);

    const loadedUseLines = (useLineRows ?? []) as UseLineRow[];
    setUseLines(loadedUseLines);

    const useRequestIds = Array.from(new Set(loadedUseLines.map((line) => line.use_request_id).filter(Boolean))) as string[];
    if (useRequestIds.length > 0) {
      const { data: requestRows } = await supabase
        .from("asset_use_requests")
        .select("use_request_id, request_code, project_ref, usage_location")
        .in("use_request_id", useRequestIds);
      setUseRequests((requestRows ?? []) as Row[]);
    } else {
      setUseRequests([]);
    }

    setLoading(false);
  }, [scopedDepartmentIds, supabase]);

  useEffect(() => {
    if (canUsePage) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadData();
    } else {
      setLoading(false);
    }
  }, [canUsePage, loadData]);

  const departmentLabelById = useMemo(() => {
    const map = new Map<string, string>();
    departments.forEach((dept) => {
      const id = asText(dept.department_id, "");
      if (id) {
        map.set(id, asText(dept.department_code, asText(dept.department_name, "-")));
      }
    });
    return map;
  }, [departments]);

  const locationLabelById = useMemo(() => {
    const map = new Map<string, string>();
    locations.forEach((loc) => {
      const id = asText(loc.location_id, "");
      if (id) {
        map.set(id, asText(loc.location_name, asText(loc.location_code, "-")));
      }
    });
    return map;
  }, [locations]);

  const useRequestById = useMemo(() => {
    const map = new Map<string, Row>();
    useRequests.forEach((request) => {
      const id = asText(request.use_request_id, "");
      if (id) {
        map.set(id, request);
      }
    });
    return map;
  }, [useRequests]);

  const activeRepairByAsset = useMemo(() => {
    const map = new Map<string, RepairRow[]>();
    repairs.forEach((repair) => {
      const assetId = asText(repair.asset_id, "");
      if (!assetId || isClosedStatus(repair.status)) {
        return;
      }
      map.set(assetId, [...(map.get(assetId) ?? []), repair]);
    });
    return map;
  }, [repairs]);

  const activeUseByAsset = useMemo(() => {
    const map = new Map<string, UseLineRow[]>();
    useLines.forEach((line) => {
      const assetId = asText(line.asset_id, "");
      if (!assetId || isClosedStatus(line.status)) {
        return;
      }
      map.set(assetId, [...(map.get(assetId) ?? []), line]);
    });
    return map;
  }, [useLines]);

  const filteredAssets = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return assets.filter((asset) => {
      const haystack = `${assetLabel(asset)} ${asText(asset.plate_no, "")} ${asText(asset.current_status, "")}`.toLowerCase();
      if (normalizedQuery && !haystack.includes(normalizedQuery)) {
        return false;
      }
      if (statusFilter === "REPAIR") {
        return (activeRepairByAsset.get(asset.asset_id) ?? []).length > 0;
      }
      if (statusFilter === "USE") {
        return (activeUseByAsset.get(asset.asset_id) ?? []).length > 0;
      }
      if (statusFilter === "IDLE") {
        return (activeRepairByAsset.get(asset.asset_id) ?? []).length === 0
          && (activeUseByAsset.get(asset.asset_id) ?? []).length === 0;
      }
      return true;
    });
  }, [activeRepairByAsset, activeUseByAsset, assets, query, statusFilter]);

  const summary = useMemo(() => ({
    activeRepair: assets.filter((asset) => (activeRepairByAsset.get(asset.asset_id) ?? []).length > 0).length,
    activeUse: assets.filter((asset) => (activeUseByAsset.get(asset.asset_id) ?? []).length > 0).length,
    idle: assets.filter((asset) => (activeRepairByAsset.get(asset.asset_id) ?? []).length === 0 && (activeUseByAsset.get(asset.asset_id) ?? []).length === 0).length,
    total: assets.length,
  }), [activeRepairByAsset, activeUseByAsset, assets]);

  // Gom dữ liệu hiển thị cho một dòng tài sản (lĩnh vực, vị trí, đang khai thác, sửa chữa).
  function rowView(asset: AssetRow) {
    const deptId = asText(asset.managing_department_id, asText(asset.department_id, ""));
    const department = departmentLabelById.get(deptId) ?? "—";
    const activeRepairs = activeRepairByAsset.get(asset.asset_id) ?? [];
    const activeLine = (activeUseByAsset.get(asset.asset_id) ?? [])[0] ?? null;
    const activeRequest = activeLine ? useRequestById.get(asText(activeLine.use_request_id, "")) ?? null : null;
    const reminder = activeLine ? dueReminderForLine(activeLine) : null;
    const project = activeRequest ? asText(activeRequest.project_ref, asText(activeRequest.usage_location, "—")) : "—";
    const location = activeLine
      ? asText(activeRequest?.usage_location, asText(activeRequest?.project_ref, "Đang ở công trình"))
      : locationLabelById.get(asText(asset.default_location_id, "")) ?? "—";
    const highUrgency = activeRepairs.some((repair) => highUrgencyTokens.includes(asText(repair.urgency, "").toUpperCase()));
    return { activeRepairs, activeLine, department, highUrgency, location, project, reminder };
  }

  if (!canUsePage) {
    return (
      <main className="space-y-6">
        <section>
          <p className="text-xl text-[color:var(--primary)]">Tài sản</p>
          <h1 className="mt-4 text-4xl font-bold text-slate-950">Tài sản</h1>
        </section>
        <div className="border-t border-slate-200 pt-6 text-xl text-slate-600">
          Tài khoản hiện tại chưa có quyền xem danh sách tài sản.
        </div>
      </main>
    );
  }

  return (
    <main className="space-y-8">
      <section>
        <h1 className="text-3xl font-bold text-slate-950">Tài sản</h1>
      </section>

      <section className="grid gap-5 border-y border-slate-200 py-6 md:grid-cols-4">
        {[
          ["Tổng tài sản", summary.total],
          ["Đang sửa", summary.activeRepair],
          ["Đang sử dụng", summary.activeUse],
          ["Sẵn sàng/khác", summary.idle],
        ].map(([label, value]) => (
          <div key={label}>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-950">{value}</p>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3 border-b border-slate-200 pb-6 md:flex-row md:items-end">
        <label className="flex-1">
          <span className="text-sm font-semibold text-slate-700">Tìm tài sản</span>
          <input
            className="mt-2 h-12 w-full rounded-lg border border-slate-200 bg-white px-4 text-lg outline-none focus:border-[color:var(--primary)]"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Mã, tên, biển số..."
            value={query}
          />
        </label>
        <label className="md:w-64">
          <span className="text-sm font-semibold text-slate-700">Lọc nhanh</span>
          <select
            className="mt-2 h-12 w-full rounded-lg border border-slate-200 bg-white px-4 text-lg outline-none focus:border-[color:var(--primary)]"
            onChange={(event) => setStatusFilter(event.target.value)}
            value={statusFilter}
          >
            <option value="ALL">Tất cả</option>
            <option value="REPAIR">Đang sửa chữa</option>
            <option value="USE">Đang sử dụng</option>
            <option value="IDLE">Không có việc mở</option>
          </select>
        </label>
        <button
          className="h-12 border border-slate-200 px-6 text-lg font-semibold text-slate-700"
          onClick={() => void loadData()}
          type="button"
        >
          Tải lại
        </button>
        {isAdmin ? (
          <Link
            className="flex h-12 items-center border border-slate-200 px-6 text-lg font-semibold text-slate-700 hover:border-[color:var(--primary)]"
            href="/admin/master-data/assets"
          >
            Quản lý tài sản
          </Link>
        ) : null}
      </section>

      {notice ? <div className="border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">{notice}</div> : null}

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-2xl font-bold text-slate-950">Danh sách tài sản</h2>
          <span className="text-lg text-slate-500">{loading ? "Đang tải..." : `${filteredAssets.length} dòng`}</span>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <div className="grid min-w-[860px] grid-cols-[1.6fr_0.9fr_1.1fr_1.1fr_1.2fr_1fr] bg-slate-50 px-5 py-4 text-xs font-bold uppercase tracking-[0.18em] text-slate-500">
            <div>Tài sản</div>
            <div>Lĩnh vực</div>
            <div>Tình trạng</div>
            <div>Vị trí hiện tại</div>
            <div>Đang khai thác</div>
            <div>Sửa chữa</div>
          </div>
          <div className="min-w-[860px] divide-y divide-slate-200">
            {filteredAssets.map((asset) => {
              const view = rowView(asset);
              return (
                <div
                  className="grid grid-cols-[1.6fr_0.9fr_1.1fr_1.1fr_1.2fr_1fr] items-center px-5 py-4 hover:bg-slate-50"
                  key={asset.asset_id}
                >
                  <div className="pr-3">
                    <Link
                      className="font-semibold text-slate-950 hover:text-[color:var(--primary)] hover:underline"
                      href={`/admin/master-data/assets/${asset.asset_id}`}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {asText(asset.asset_name, assetLabel(asset))}
                    </Link>
                  </div>
                  <div className="pr-3 text-slate-600">{view.department}</div>
                  <div className="pr-3">
                    <span className={`font-semibold ${statusTextClass(assetStatusTone(asset.current_status))}`}>{assetStatusLabel(asset.current_status)}</span>
                  </div>
                  <div className="pr-3 text-slate-600">{view.location}</div>
                  <div className="pr-3">
                    {view.activeLine ? (
                      <>
                        <p className="text-slate-700">{view.project}</p>
                        {view.reminder ? <p className={`text-sm ${reminderClass(view.reminder.tone)}`}>{view.reminder.label}</p> : null}
                      </>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </div>
                  <div>
                    {view.activeRepairs.length > 0 ? (
                      <>
                        <p className="text-slate-700">{view.activeRepairs.length} phiếu</p>
                        {view.highUrgency ? <p className="text-sm text-rose-600">Ưu tiên cao</p> : null}
                      </>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-4 md:hidden">
          {filteredAssets.map((asset) => {
            const view = rowView(asset);
            return (
              <Link
                className="block border-b border-slate-200 py-4"
                href={`/admin/master-data/assets/${asset.asset_id}`}
                key={asset.asset_id}
                rel="noopener noreferrer"
                target="_blank"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-lg font-bold text-slate-950">{asText(asset.asset_name, assetLabel(asset))}</p>
                  <span className={`font-semibold ${statusTextClass(assetStatusTone(asset.current_status))}`}>{assetStatusLabel(asset.current_status)}</span>
                </div>
                <p className="mt-1 text-sm text-slate-500">{view.department} · {view.location}</p>
                <p className="mt-1 text-sm text-slate-600">
                  {view.activeLine ? `Khai thác: ${view.project}` : "Chưa khai thác"}
                  {view.reminder ? <span className={`ml-1 ${reminderClass(view.reminder.tone)}`}>· {view.reminder.label}</span> : null}
                  {view.activeRepairs.length > 0 ? <span className="ml-1 text-rose-600">· {view.activeRepairs.length} phiếu sửa</span> : null}
                </p>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}
