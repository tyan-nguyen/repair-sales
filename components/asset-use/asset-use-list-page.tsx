"use client";

import Link from "next/link";
import { FormEvent, Fragment, useEffect, useMemo, useState } from "react";

import { useRoleOverride, useUserRoles } from "@/components/layout/user-role-context";
import { Button } from "@/components/ui/button";
import { PageHeader, SectionHeader, SummaryPanel } from "@/components/ui/page-header";
import { DataTableShell, SectionShell } from "@/components/ui/section-shell";
import { CenterModal, Field, Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
import { isAssetInScope } from "@/lib/assets/asset-scope";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { Option, rowOptions } from "@/lib/vertical-slice/options";
type UseRequestRow = {
  company_id: string;
  created_at: string;
  planned_end_at: string;
  planned_start_at: string;
  project_ref: string | null;
  purpose: string;
  request_code: string;
  requesting_department_id: string;
  status: string;
  use_request_id: string;
  usage_location: string | null;
};

type UseLineRow = {
  asset_id: string;
  base_rate: number | null;
  charge_basis: string | null;
  hold_until: string | null;
  notes: string | null;
  planned_start_at: string;
  planned_end_at: string;
  status: string;
  use_request_id: string;
  use_request_line_id: string;
};

type AssetRow = {
  asset_code: string;
  current_status?: string | null;
  asset_id: string;
  asset_name: string;
  default_location_id?: string | null;
  default_warehouse_id?: string | null;
  department_id?: string | null;
  group_code?: string | null;
};

type AssetMetaRow = {
  asset_code: string;
  asset_id: string;
  asset_name: string;
  current_status: string | null;
  default_location_id: string | null;
  default_warehouse_id: string | null;
  department_id: string | null;
  managing_department_id: string | null;
};

type LocationMetaRow = {
  location_id: string;
  warehouse_id: string | null;
};

type DraftAssetLine = {
  asset_id: string;
  base_rate: string;
  charge_basis: string;
  notes: string;
  planned_end_at: string;
  planned_start_at: string;
};

type ScheduleConflictRow = {
  actual_end_at: string | null;
  actual_start_at: string | null;
  asset_id: string;
  line_seq: number;
  line_status: string;
  planned_end_at: string;
  planned_start_at: string;
  project_ref: string | null;
  request_code: string;
  request_status: string;
  usage_location: string | null;
  use_request_id: string;
  use_request_line_id: string;
};

type ConflictReviewItem = ScheduleConflictRow & {
  blocker_type?: string | null;
  draftIndex: number;
};

type ScheduleBlockerExplainRow = {
  actual_end_at: string | null;
  actual_start_at: string | null;
  asset_current_status: string;
  asset_id: string;
  blocker_type: string;
  line_seq: number;
  line_status_text: string;
  planned_end_at: string;
  planned_start_at: string;
  project_ref: string | null;
  request_code: string;
  request_status_text: string;
  usage_location: string | null;
  use_request_id: string | null;
  use_request_line_id: string | null;
};

type ConflictReviewState = {
  conflicts: ConflictReviewItem[];
  reason: "ASSET_STATUS" | "SCHEDULE";
} | null;

function errorMessageOf(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === "string" && error.trim()) {
    return error;
  }

  if (error && typeof error === "object") {
    const maybeMessage = "message" in error ? (error as { message?: unknown }).message : null;
    if (typeof maybeMessage === "string" && maybeMessage.trim()) {
      return maybeMessage;
    }
    try {
      return JSON.stringify(error);
    } catch {
      return fallback;
    }
  }

  return fallback;
}

function parseConflictMessage(line: DraftAssetLine, draftIndex: number, message: string): ConflictReviewItem[] {
  const parts = message.split("|");
  if (parts.length < 8 || parts[0] !== "ASSET_USE_CONFLICT") {
    return [];
  }

  const [, blockerType, requestCode, lineSeqRaw, requestStatus, lineStatus, projectRef, usageLocation, useRequestId = "", useRequestLineId = ""] = parts;
  return [{
    actual_end_at: null,
    actual_start_at: null,
    asset_id: line.asset_id,
    draftIndex,
    line_seq: Number(lineSeqRaw || 0),
    line_status: lineStatus || blockerType || "BLOCKED",
    planned_end_at: line.planned_end_at,
    planned_start_at: line.planned_start_at,
    project_ref: projectRef && projectRef !== "-" ? projectRef : null,
    request_code: requestCode || "Phiếu đang chặn tài sản",
    request_status: requestStatus || blockerType || "BLOCKED",
    usage_location: usageLocation && usageLocation !== "-" ? usageLocation : null,
    use_request_id: useRequestId,
    use_request_line_id: useRequestLineId || `parsed-${blockerType}-${line.asset_id}`,
  }];
}

function friendlyAssetUseError(message: string) {
  const normalized = message.toLowerCase();

  if (normalized.includes("updated by another user")) {
    return "Phiếu vừa được người khác cập nhật. Vui lòng tải lại trước khi tiếp tục.";
  }

  if (normalized.includes("asset current status does not allow new rental/use request")) {
    return "Tài sản đang ở trạng thái không thể cho thuê/đi sử dụng tiếp. Hãy xử lý trạng thái thực tế của tài sản trước.";
  }

  if (normalized.includes("overlap") || normalized.includes("chồng") || normalized.includes("schedule")) {
    return "Tài sản đang bị trùng lịch sử dụng. Vui lòng chọn khoảng thời gian khác hoặc dùng tài sản khác.";
  }

  if (normalized.includes("not in scope") || normalized.includes("scope")) {
    return "Tài khoản hiện tại chưa được cấp phạm vi tài sản này trong phần mềm.";
  }

  if (normalized.includes("permission") || normalized.includes("not allowed")) {
    return "Tài khoản hiện tại chưa có quyền thực hiện thao tác này.";
  }

  return message;
}

function isUnknownConflict(conflict: { request_status: string; line_status: string; blocker_type?: string | null }) {
  return conflict.request_status === "CONFLICT_DETECTED"
    || conflict.line_status === "CONFLICT_DETECTED"
    || conflict.request_status === "NO_MATCH_FOUND"
    || conflict.line_status === "NO_MATCH_FOUND"
    || conflict.blocker_type === "NO_MATCH_FOUND";
}

function conflictHeadline(conflict: { request_code: string; line_seq: number; request_status: string; line_status: string; blocker_type?: string | null }) {
  if (isUnknownConflict(conflict)) {
    return "Hệ thống chưa truy ra được dòng đang chặn cụ thể.";
  }

  return conflict.line_seq > 0 ? `${conflict.request_code} · line #${conflict.line_seq}` : conflict.request_code;
}

function conflictBody(conflict: { request_code: string; line_seq: number; request_status: string; line_status: string; blocker_type?: string | null }) {
  if (isUnknownConflict(conflict)) {
    return "Hệ thống đang báo xung đột nhưng chưa truy ra được dòng chặn cụ thể. Đây thường là dấu hiệu môi trường còn RPC cũ hoặc migration cleanup chưa đủ. Hãy mở hồ sơ tài sản để kiểm tra line active và xác nhận môi trường đã chạy cleanup RPC cũ.";
  }

  return `Asset này hiện đang bị giữ bởi phiếu ${conflict.request_code}${conflict.line_seq > 0 ? ` (line #${conflict.line_seq})` : ""}. Hãy xử lý phiếu đang chặn trước khi lập đề xuất mới.`;
}

const statusLabels: Record<string, string> = {
  APPROVED_WAITING_DISPATCH: "Đã duyệt, chờ điều động",
  CANCELLED: "Đã hủy",
  COMPLETED: "Hoàn tất",
  DRAFT: "Nháp",
  IN_PROGRESS: "Đang sử dụng",
  REJECTED: "Từ chối",
  RETURNED: "Trả về",
  RETURNED_TO_YARD: "Hoàn tất",
  STANDBY_ON_SITE: "Giữ tại công trình",
  STOPPED_DOWN: "Tạm dừng",
  UNDER_REPAIR: "Chuyển đi sửa",
  WAITING_ACCOUNTING_APPROVAL: "Chờ xác nhận",
  WAITING_ASSET_ACCOUNTING_APPROVAL: "Chờ kế toán tài sản duyệt",
};

const chargeBasisOptions = [
  { label: "Giờ", value: "HOUR" },
  { label: "Ngày", value: "DAY" },
  { label: "Ca", value: "SHIFT" },
  { label: "Chuyến", value: "TRIP" },
  { label: "Tháng", value: "MONTH" },
  { label: "Trọn gói", value: "FLAT" },
];

const proposalFieldClass =
  "w-full border-0 border-b border-slate-200 bg-transparent px-0 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-0 disabled:bg-transparent";

const proposalTableFieldClass =
  "w-full border-0 border-b border-slate-200 bg-transparent px-0 py-2 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-0 disabled:bg-transparent";

function datetimeLocalValue(offsetHours: number) {
  const date = new Date(Date.now() + offsetHours * 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function toIso(value: string) {
  return new Date(value).toISOString();
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString("vi-VN") : "-";
}

function newDraftLine(assetId = ""): DraftAssetLine {
  return {
    asset_id: assetId,
    base_rate: "0",
    charge_basis: "DAY",
    notes: "",
    planned_end_at: datetimeLocalValue(32),
    planned_start_at: datetimeLocalValue(8),
  };
}

function chargeBasisLabel(value: string | null) {
  return chargeBasisOptions.find((option) => option.value === value)?.label ?? "Ngày";
}

function reminderForRequest(request: UseRequestRow, lines: UseLineRow[]) {
  const now = Date.now();
  const requestLines = lines.filter((line) => line.use_request_id === request.use_request_id);
  const hasHoldOverdue = requestLines.some((line) => line.status === "STANDBY_ON_SITE" && line.hold_until && new Date(line.hold_until).getTime() < now);
  const hasOverdue = requestLines.some((line) => ["IN_USE", "STOPPED_DOWN", "STANDBY_ON_SITE"].includes(line.status) && new Date(line.planned_end_at).getTime() < now);
  const hasDueSoon = requestLines.some((line) => {
    const endTime = new Date(line.planned_end_at).getTime();
    return ["IN_USE", "STOPPED_DOWN", "STANDBY_ON_SITE"].includes(line.status) && endTime >= now && endTime - now <= 24 * 60 * 60 * 1000;
  });

  if (hasHoldOverdue) return "Hết hạn giữ tại công trình";
  if (hasOverdue) return "Quá hạn thu hồi";
  if (hasDueSoon) return "Sắp đến hạn thu hồi";
  return "-";
}

function reminderSeverityForLine(line: UseLineRow) {
  const now = Date.now();
  if (line.status === "STANDBY_ON_SITE" && line.hold_until && new Date(line.hold_until).getTime() < now) {
    return "danger";
  }
  if (["IN_USE", "STOPPED_DOWN", "STANDBY_ON_SITE"].includes(line.status) && new Date(line.planned_end_at).getTime() < now) {
    return "danger";
  }
  if (["IN_USE", "STOPPED_DOWN", "STANDBY_ON_SITE"].includes(line.status)) {
    const endTime = new Date(line.planned_end_at).getTime();
    if (endTime >= now && endTime - now <= 24 * 60 * 60 * 1000) {
      return "warning";
    }
  }
  return "normal";
}

function reminderLabelForLine(line: UseLineRow) {
  const severity = reminderSeverityForLine(line);
  if (severity === "danger") {
    return line.status === "STANDBY_ON_SITE" && line.hold_until ? "Hết hạn giữ" : "Quá hạn thu hồi";
  }
  if (severity === "warning") {
    return "Sắp thu hồi";
  }
  return "Bình thường";
}

function operationalStepLabel(line: UseLineRow, requestStatus: string) {
  if (line.status === "COMPLETED" || line.status === "RETURNED_TO_YARD") return "Hoàn tất";
  if (line.status === "IN_USE") return "Đang sử dụng";
  if (line.status === "STANDBY_ON_SITE") return "Giữ tại công trình";
  if (line.status === "STOPPED_DOWN") return "Tạm dừng";
  if (line.status === "UNDER_REPAIR") return "Chuyển đi sửa";
  if (line.status === "APPROVED_WAITING_DISPATCH") return "Chờ điều động";
  if (line.status === "WAITING_ASSET_ACCOUNTING_APPROVAL") return "Chờ kế toán tài sản duyệt";
  return statusLabels[requestStatus] ?? statusLabels[line.status] ?? line.status;
}

function summarizeChildSteps(lines: UseLineRow[], requestStatus: string) {
  const counts = new Map<string, number>();
  lines.forEach((line) => {
    const label = operationalStepLabel(line, requestStatus);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  });
  return Array.from(counts.entries())
    .map(([label, count]) => `${count} ${label.toLowerCase()}`)
    .join(" • ");
}

export function AssetUseListPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const userRoles = useUserRoles();
  const {
    actualScopeRows,
    canImpersonate,
    roleOverride,
    scopeOverrideDepartmentId,
    scopeOverrideWarehouseId,
  } = useRoleOverride();
  const [requests, setRequests] = useState<UseRequestRow[]>([]);
  const [lines, setLines] = useState<UseLineRow[]>([]);
  const [assets, setAssets] = useState<Option[]>([]);
  const [assetRows, setAssetRows] = useState<AssetRow[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [reminderFilter, setReminderFilter] = useState("");
  const [form, setForm] = useState({
    notes: "",
    planned_end_at: datetimeLocalValue(32),
    planned_start_at: datetimeLocalValue(8),
    project_ref: "",
    purpose: "",
    usage_location: "",
  });
  const [draftLines, setDraftLines] = useState<DraftAssetLine[]>([newDraftLine()]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [conflictReview, setConflictReview] = useState<ConflictReviewState>(null);
  const [expandedRequestIds, setExpandedRequestIds] = useState<Record<string, boolean>>({});
  const assetScopedDepartmentIds = useMemo(() => {
    if (userRoles.includes("ADMIN")) {
      return null;
    }

    if (canImpersonate && roleOverride) {
      if (!["ASSET_MANAGER", "WAREHOUSE_KEEPER"].includes(roleOverride)) {
        return null;
      }
      if (scopeOverrideWarehouseId) {
        return scopeOverrideDepartmentId ? [scopeOverrideDepartmentId] : null;
      }
      return scopeOverrideDepartmentId ? [scopeOverrideDepartmentId] : null;
    }

    const scopedRows = actualScopeRows.filter((row) => ["ASSET_MANAGER", "WAREHOUSE_KEEPER"].includes(row.role_code));
    if (scopedRows.some((row) => row.is_global_scope)) {
      return null;
    }

    const departmentIds = Array.from(new Set(scopedRows.map((row) => row.department_id).filter(Boolean))) as string[];
    return departmentIds.length > 0 ? departmentIds : [];
  }, [actualScopeRows, canImpersonate, roleOverride, scopeOverrideDepartmentId, scopeOverrideWarehouseId, userRoles]);

  const assetScopedWarehouseIds = useMemo(() => {
    if (userRoles.includes("ADMIN")) {
      return null;
    }

    if (canImpersonate && roleOverride) {
      if (!["ASSET_MANAGER", "WAREHOUSE_KEEPER"].includes(roleOverride)) {
        return null;
      }
      return scopeOverrideWarehouseId ? [scopeOverrideWarehouseId] : null;
    }

    const scopedRows = actualScopeRows.filter((row) => ["ASSET_MANAGER", "WAREHOUSE_KEEPER"].includes(row.role_code));
    if (scopedRows.some((row) => row.is_global_scope)) {
      return null;
    }

    const warehouseIds = Array.from(new Set(scopedRows.map((row) => row.warehouse_id).filter(Boolean))) as string[];
    return warehouseIds.length > 0 ? warehouseIds : [];
  }, [actualScopeRows, canImpersonate, roleOverride, scopeOverrideWarehouseId, userRoles]);
  const managingDepartmentByAssetId = useMemo(
    () => new Map(assetRows.map((asset) => [asset.asset_id, asset.department_id ?? null])),
    [assetRows],
  );
  const assetRowById = useMemo(() => new Map(assetRows.map((asset) => [asset.asset_id, asset])), [assetRows]);
  const assetLabelById = useMemo(
    () => new Map(assetRows.map((asset) => [asset.asset_id, `${asset.asset_code} - ${asset.asset_name}`])),
    [assetRows],
  );
  const dueSoonCount = requests.filter((request) => reminderForRequest(request, lines) === "Sắp đến hạn thu hồi").length;
  const overdueCount = requests.filter((request) => reminderForRequest(request, lines) === "Quá hạn thu hồi").length;
  const holdOverdueCount = requests.filter((request) => reminderForRequest(request, lines) === "Hết hạn giữ tại công trình").length;

  function isAssetUnavailableForNewRequest(assetId: string) {
    const status = assetRows.find((asset) => asset.asset_id === assetId)?.current_status;
    return status ? ["IN_USE", "IN_USE_WITH_FAULT", "STANDBY_ON_SITE", "STOPPED_DOWN", "UNDER_REPAIR"].includes(status) : false;
  }

  async function loadData() {
    setIsLoading(true);
    setErrorMessage(null);
    const authResult = await supabase.auth.getUser();
    const currentUserId = authResult.data.user?.id ?? "";
    const [requestResult, lineResult, profileResult, assetResult, locationResult, roleResult] = await Promise.all([
      supabase.from("asset_use_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("asset_use_request_lines").select("use_request_line_id, use_request_id, asset_id, status, planned_start_at, planned_end_at, hold_until, charge_basis, base_rate, notes"),
      supabase.rpc("current_user_profile"),
      supabase.from("assets").select("asset_id, asset_code, asset_name, current_status, department_id, managing_department_id, default_location_id, default_warehouse_id").eq("is_active", true),
      supabase.from("locations").select("location_id, warehouse_id"),
      currentUserId ? supabase.from("user_profile_roles").select("role_code").eq("user_id", currentUserId) : Promise.resolve({ data: [], error: null }),
    ]);

    const error = requestResult.error ?? lineResult.error ?? profileResult.error ?? assetResult.error ?? locationResult.error ?? roleResult.error;
    if (error) {
      setErrorMessage(friendlyAssetUseError(error.message));
    } else {
      const locationWarehouseById = new Map(
        ((locationResult.data ?? []) as LocationMetaRow[]).map((row) => [row.location_id, row.warehouse_id ?? null]),
      );
      const loadedRoles = ((roleResult.data ?? []) as Array<{ role_code: string }>).map((row) => row.role_code);
      const scopedAssets = ((assetResult.data ?? []) as AssetMetaRow[]).filter((asset) => {
        const warehouseId = asset.default_warehouse_id ?? (asset.default_location_id ? locationWarehouseById.get(asset.default_location_id) ?? null : null);
        return isAssetInScope({
          assetDepartmentIds: [asset.department_id, asset.managing_department_id],
          assetWarehouseId: warehouseId,
          scopedDepartmentIds: assetScopedDepartmentIds,
          scopedWarehouseIds: assetScopedWarehouseIds,
        });
      });
      const scopedAssetIdSet = new Set(scopedAssets.map((asset) => asset.asset_id));
      const loadedRequests = (requestResult.data ?? []) as UseRequestRow[];
      const loadedLines = (lineResult.data ?? []) as UseLineRow[];
      const managerVisibleStatuses = new Set<string>(["DRAFT", "WAITING_ASSET_ACCOUNTING_APPROVAL", "APPROVED_WAITING_DISPATCH", "IN_PROGRESS", "COMPLETED", "RETURNED", "REJECTED", "CANCELLED"]);
      const accountantVisibleStatuses = new Set<string>(["WAITING_ASSET_ACCOUNTING_APPROVAL", "APPROVED_WAITING_DISPATCH", "IN_PROGRESS", "COMPLETED", "REJECTED", "CANCELLED"]);
      const isAdmin = loadedRoles.includes("ADMIN");
      const isAssetManager = loadedRoles.includes("ASSET_MANAGER");
      const isAssetAccountantOnly = !isAdmin && !isAssetManager && loadedRoles.includes("ASSET_ACCOUNTANT");
      const visibleRequestIds = new Set(
        loadedRequests
          .filter((request) => {
            if (isAdmin) return true;
            if (isAssetAccountantOnly && !accountantVisibleStatuses.has(request.status)) return false;
            if (!isAssetAccountantOnly && !managerVisibleStatuses.has(request.status)) return false;
            const requestLines = loadedLines.filter((line) => line.use_request_id === request.use_request_id);
            return requestLines.length > 0 && requestLines.every((line) => scopedAssetIdSet.has(line.asset_id));
          })
          .map((request) => request.use_request_id),
      );
      setRequests(loadedRequests.filter((request) => visibleRequestIds.has(request.use_request_id)));
      setLines(loadedLines.filter((line) => visibleRequestIds.has(line.use_request_id)));
      setAssetRows(scopedAssets as AssetRow[]);
      setAssets(rowOptions(scopedAssets, "asset_id", ["asset_code", "asset_name", "group_code"]));
      setDraftLines((current) => current.map((line) => ({ ...line, asset_id: line.asset_id || scopedAssets[0]?.asset_id || "" })));
    }
    setIsLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData().catch((error: Error) => {
      setErrorMessage(error.message);
      setIsLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetScopedDepartmentIds, assetScopedWarehouseIds]);

  async function getScheduleConflictsForLine(line: DraftAssetLine) {
    const { data, error } = await supabase.rpc("get_asset_use_schedule_conflicts", {
      p_asset_id: line.asset_id,
      p_end_at: toIso(line.planned_end_at),
      p_ignore_line_id: null,
      p_start_at: toIso(line.planned_start_at),
    });

    if (error) {
      throw new Error(errorMessageOf(error, "Không lấy được chi tiết xung đột lịch sử dụng."));
    }

    return (data ?? []) as ScheduleConflictRow[];
  }

  async function getScheduleConflictFallbacksForLine(line: DraftAssetLine) {
    const { data, error } = await supabase.rpc("explain_asset_use_schedule_blocker", {
      p_asset_id: line.asset_id,
      p_end_at: toIso(line.planned_end_at),
      p_ignore_line_id: null,
      p_start_at: toIso(line.planned_start_at),
    });

    if (error) {
      throw new Error(errorMessageOf(error, "Không diễn giải được line đang chặn tài sản."));
    }

    const rows = (data ?? []) as ScheduleBlockerExplainRow[];
    return rows.map((row) => ({
      actual_end_at: row.actual_end_at,
      actual_start_at: row.actual_start_at,
      asset_id: row.asset_id,
      blocker_type: row.blocker_type,
      line_seq: row.line_seq,
      line_status: row.line_status_text,
      planned_end_at: row.planned_end_at,
      planned_start_at: row.planned_start_at,
      project_ref: row.project_ref,
      request_code: row.request_code,
      request_status: row.request_status_text,
      usage_location: row.usage_location,
      use_request_id: row.use_request_id ?? "",
      use_request_line_id: row.use_request_line_id ?? `explain-${row.blocker_type}-${line.asset_id}`,
    }));
  }

  async function openConflictReviewFromLineError(line: DraftAssetLine, draftIndex: number, message: string) {
    const parsedConflicts = parseConflictMessage(line, draftIndex, message);
    if (parsedConflicts.length > 0) {
      setConflictReview({
        conflicts: parsedConflicts,
        reason: "SCHEDULE",
      });
      return true;
    }

    if (message.toLowerCase().includes("asset current status does not allow new rental/use request")) {
      const asset = assetRows.find((item) => item.asset_id === line.asset_id);
      setConflictReview({
        conflicts: [{
          actual_end_at: null,
          actual_start_at: null,
          asset_id: line.asset_id,
          blocker_type: "ASSET_STATUS",
          draftIndex,
          line_seq: 0,
          line_status: asset?.current_status || "UNAVAILABLE",
          planned_end_at: line.planned_end_at,
          planned_start_at: line.planned_start_at,
          project_ref: null,
          request_code: "Trạng thái hiện tại của tài sản",
          request_status: asset?.current_status || "UNAVAILABLE",
          usage_location: null,
          use_request_id: "",
          use_request_line_id: `status-fallback-${draftIndex}`,
        }],
        reason: "ASSET_STATUS",
      });
      return true;
    }

    if (message.toLowerCase().includes("overlap") || message.toLowerCase().includes("schedule")) {
      const conflicts = await getScheduleConflictsForLine(line);
      const resolvedConflicts = conflicts.length > 0 ? conflicts : await getScheduleConflictFallbacksForLine(line);
      setConflictReview({
        conflicts:
          resolvedConflicts.length > 0
            ? resolvedConflicts.map((conflict) => ({ ...conflict, draftIndex }))
            : [{
                actual_end_at: null,
                actual_start_at: null,
                asset_id: line.asset_id,
                blocker_type: "CONFLICT_DETECTED",
                draftIndex,
                line_seq: 0,
                line_status: "CONFLICT_DETECTED",
                planned_end_at: line.planned_end_at,
                planned_start_at: line.planned_start_at,
                project_ref: null,
                request_code: "Hệ thống phát hiện trùng lịch ở bước lưu",
                request_status: "CONFLICT_DETECTED",
                usage_location: null,
                use_request_id: "",
                use_request_line_id: `schedule-fallback-${draftIndex}`,
              }],
        reason: "SCHEDULE",
      });
      return true;
    }

    return false;
  }

  async function createRequestAfterReview(validLines: DraftAssetLine[]) {
    const { data, error } = await supabase.rpc("create_asset_use_request_for_current_user", {
      p_notes: form.notes || null,
      p_planned_end_at: toIso(validLines[0].planned_end_at),
      p_planned_start_at: toIso(validLines[0].planned_start_at),
      p_project_ref: form.project_ref || null,
      p_purpose: form.purpose,
      p_usage_location: form.usage_location || null,
    });

    if (error) {
      setIsSaving(false);
      setErrorMessage(friendlyAssetUseError(error.message));
      return;
    }

    for (const [draftIndex, line] of validLines.entries()) {
      const { error: lineError } = await supabase.rpc("add_asset_use_request_line_v2", {
        p_allow_schedule_overlap: false,
        p_asset_id: line.asset_id,
        p_base_rate: Number(line.base_rate || 0),
        p_charge_basis: line.charge_basis,
        p_notes: line.notes || null,
        p_overtime_rate: 0,
        p_planned_end_at: toIso(line.planned_end_at),
        p_planned_start_at: toIso(line.planned_start_at),
        p_standby_rate: 0,
        p_use_request_id: data,
      });

      if (lineError) {
        setIsSaving(false);
        if (await openConflictReviewFromLineError(line, draftIndex, lineError.message)) {
          return;
        }
        setErrorMessage(friendlyAssetUseError(lineError.message));
        return;
      }
    }

    setIsSaving(false);
    setConflictReview(null);
    setSuccessMessage("Đã tạo yêu cầu sử dụng tài sản. Hệ thống sẽ mở chi tiết phiếu để bạn tiếp tục gửi duyệt hoặc thêm xử lý.");
    await loadData();
    if (data) {
      window.location.href = `/asset-use/requests/${data}`;
    }
  }

  async function createRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validLines = draftLines.filter((line) => line.asset_id && line.planned_start_at && line.planned_end_at);
    if (validLines.length === 0) {
      setErrorMessage("Vui lòng thêm ít nhất một dòng tài sản cần sử dụng.");
      return;
    }
    if (new Set(validLines.map((line) => line.asset_id)).size !== validLines.length) {
      setErrorMessage("Một phiếu không nên thêm trùng cùng một tài sản nhiều lần. Vui lòng kiểm tra lại danh sách dòng tài sản.");
      return;
    }
    if (validLines.some((line) => new Date(line.planned_end_at).getTime() <= new Date(line.planned_start_at).getTime())) {
      setErrorMessage("Ngày kết thúc dự kiến phải lớn hơn ngày bắt đầu dự kiến ở tất cả các dòng tài sản.");
      return;
    }
    const managingDepartments = Array.from(new Set(validLines.map((line) => managingDepartmentByAssetId.get(line.asset_id) || "__NONE__")));
    if (managingDepartments.length > 1) {
      setErrorMessage("Một phiếu sử dụng chỉ nên chứa các tài sản cùng đơn vị quản lý tài sản. Vui lòng tách thành nhiều phiếu khác nhau.");
      return;
    }
    if (!assets.length) {
      setErrorMessage("Tài khoản hiện tại chưa có tài sản nào trong phạm vi phần mềm để lập yêu cầu sử dụng.");
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const reviewItems: ConflictReviewItem[] = [];
      let conflictReason: "ASSET_STATUS" | "SCHEDULE" = "SCHEDULE";
      for (const [draftIndex, line] of validLines.entries()) {
        if (isAssetUnavailableForNewRequest(line.asset_id)) {
          const asset = assetRows.find((item) => item.asset_id === line.asset_id);
          reviewItems.push({
            actual_end_at: null,
            actual_start_at: null,
            asset_id: line.asset_id,
            draftIndex,
            line_seq: 0,
            line_status: asset?.current_status || "UNAVAILABLE",
            planned_end_at: line.planned_end_at,
            planned_start_at: line.planned_start_at,
            project_ref: null,
            request_code: "Trạng thái hiện tại của tài sản",
            request_status: asset?.current_status || "UNAVAILABLE",
            usage_location: null,
            use_request_id: "",
            use_request_line_id: `status-${draftIndex}`,
          });
          conflictReason = "ASSET_STATUS";
          continue;
        }
        const conflicts = await getScheduleConflictsForLine(line);
        reviewItems.push(...conflicts.map((conflict) => ({ ...conflict, draftIndex })));
      }

      if (reviewItems.length > 0) {
        setConflictReview({ conflicts: reviewItems, reason: conflictReason });
        setIsSaving(false);
        return;
      }
    } catch (error) {
      setIsSaving(false);
      setErrorMessage(friendlyAssetUseError(errorMessageOf(error, "Không kiểm tra được lịch sử dụng của tài sản.")));
      return;
    }

    await createRequestAfterReview(validLines);
  }

  const requestSummaries = requests.map((request) => {
    const requestLines = lines.filter((line) => line.use_request_id === request.use_request_id);
    const firstAsset = requestLines.length > 0 ? assetRowById.get(requestLines[0].asset_id) : null;
    const assetSummary = firstAsset
      ? requestLines.length === 1
        ? `${firstAsset.asset_code} - ${firstAsset.asset_name}`
        : `${firstAsset.asset_code} + ${requestLines.length - 1} tài sản khác`
      : "-";
    const stepLabels = Array.from(new Set(requestLines.map((line) => operationalStepLabel(line, request.status))));
    const parentStep = requestLines.length === 0
      ? (statusLabels[request.status] ?? request.status)
      : stepLabels.length === 1
        ? stepLabels[0]
        : "Nhiều bước vận hành";
    const childStepSummary = requestLines.length > 0 ? summarizeChildSteps(requestLines, request.status) : "";
    const hasDanger = requestLines.some((line) => reminderSeverityForLine(line) === "danger");
    const hasWarning = !hasDanger && requestLines.some((line) => reminderSeverityForLine(line) === "warning");
    const rowToneClass = hasDanger
      ? "bg-red-50 hover:bg-red-50"
      : hasWarning
        ? "bg-amber-50 hover:bg-amber-50"
        : "bg-white hover:bg-slate-50";
    const reminder = reminderForRequest(request, lines);

    return {
      assetSummary,
      childStepSummary,
      hasDanger,
      hasWarning,
      parentStep,
      reminder,
      request,
      requestLines,
      rowToneClass,
    };
  }).filter((summary) => {
    const requestedStep = statusFilter ? (statusLabels[statusFilter] ?? statusFilter).toLowerCase() : "";
    const matchesStep = !statusFilter
      || summary.parentStep === (statusLabels[statusFilter] ?? statusFilter)
      || summary.childStepSummary.toLowerCase().includes(requestedStep);
    return matchesStep && (!reminderFilter || summary.reminder === reminderFilter);
  });

  function updateDraftLine(index: number, patch: Partial<DraftAssetLine>) {
    setDraftLines((current) => current.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line)));
  }

  function addDraftLine() {
    setDraftLines((current) => [...current, newDraftLine(assets[0]?.value || "")]);
  }

  function removeDraftLine(index: number) {
    setDraftLines((current) => (current.length === 1 ? current : current.filter((_, lineIndex) => lineIndex !== index)));
  }

  function toggleExpandedRequest(useRequestId: string) {
    setExpandedRequestIds((current) => ({ ...current, [useRequestId]: !current[useRequestId] }));
  }

  return (
    <div className="space-y-5">
      <CenterModal
        actions={
          <Button onClick={() => setConflictReview(null)} type="button" variant="outline">
            Đổi tài sản / đóng lại
          </Button>
        }
        isOpen={Boolean(conflictReview)}
        onClose={() => setConflictReview(null)}
        title={conflictReview?.reason === "ASSET_STATUS" ? "Tài sản chưa đủ điều kiện cho thuê / sử dụng" : "Tài sản đang trùng lịch dự kiến"}
      >
        <p className="text-sm leading-6 text-slate-700">
          {conflictReview?.reason === "ASSET_STATUS"
            ? "Tài sản đang ở trạng thái thực tế không thể cho thuê hoặc xuất đi sử dụng tiếp. Hãy xử lý xong trạng thái hiện tại của tài sản trước, rồi mới lập đề xuất mới."
            : "Đề xuất này đang trùng với phiếu sử dụng đã có. Hệ thống đang ưu tiên trạng thái thực tế của tài sản trước, sau đó mới xét tới thời gian dự kiến. Hãy đổi tài sản khác hoặc xử lý line hiện tại trước."}
        </p>
        <div className="mt-4 space-y-3">
          {conflictReview?.conflicts.map((conflict, index) => (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4" key={`${conflict.use_request_line_id}-${index}`}>
              <p className="text-sm font-semibold text-slate-950">
                Dòng dự thảo #{conflict.draftIndex + 1} · {assetLabelById.get(conflict.asset_id) || conflict.asset_id}
              </p>
              <p className="mt-2 text-sm text-slate-700">
                {conflictBody(conflict)}
              </p>
              <div className="mt-3 grid gap-3 text-sm md:grid-cols-2">
                <Info label="Đang trùng với phiếu" value={conflictHeadline(conflict)} />
                <Info label="Trạng thái phiếu / line" value={`${statusLabels[conflict.request_status] ?? conflict.request_status} / ${statusLabels[conflict.line_status] ?? conflict.line_status}`} />
                <Info label="Dự án / công trình" value={conflict.project_ref || "-"} />
                <Info label="Địa điểm sử dụng" value={conflict.usage_location || "-"} />
                <Info label="Bắt đầu dự kiến" value={formatDate(conflict.planned_start_at)} />
                <Info label="Kết thúc dự kiến" value={formatDate(conflict.planned_end_at)} />
                <Info label="Bắt đầu thực tế" value={formatDate(conflict.actual_start_at)} />
                <Info label="Kết thúc thực tế" value={formatDate(conflict.actual_end_at)} />
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                {conflict.use_request_id ? (
                  <Link href={`/asset-use/requests/${conflict.use_request_id}`} onClick={() => setConflictReview(null)}>
                    <Button type="button" variant="outline">Mở phiếu đang chặn</Button>
                  </Link>
                ) : null}
                {conflict.asset_id ? (
                  <Link href={`/admin/master-data/assets/${conflict.asset_id}`} onClick={() => setConflictReview(null)}>
                    <Button type="button" variant="outline">Mở hồ sơ tài sản</Button>
                  </Link>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </CenterModal>
      <Notice message={errorMessage} tone="error" />
      <Notice message={successMessage} tone="success" />

      <PageHeader
        description="Theo dõi đề xuất sử dụng tài sản, nhắc thu hồi và mở nhanh form tạo phiếu mới cho điều phối vận hành."
        eyebrow="Phiếu tiếp nhận"
        title="Yêu cầu sử dụng tài sản"
        actions={
          <Button onClick={() => setIsCreateOpen((current) => !current)} type="button" variant={isCreateOpen ? "outline" : "primary"}>
            {isCreateOpen ? "Thu gọn tạo yêu cầu" : "Tạo yêu cầu"}
          </Button>
        }
      />

      <SectionShell className="px-0 py-0">
        <div className="sticky top-[72px] z-20 border-b border-slate-200 bg-white">
          <div className="px-5 py-4">
            <SectionHeader title="Danh sách đề xuất" />
          </div>

          <div className="grid gap-4 border-t border-slate-200 px-5 py-4 md:grid-cols-4">
            <Info label="Tài sản trong phạm vi" value={String(assets.length)} />
            <Info label="Sắp đến hạn thu hồi" value={String(dueSoonCount)} />
            <Info label="Quá hạn thu hồi" value={String(overdueCount)} />
            <Info label="Hết hạn giữ tại công trình" value={String(holdOverdueCount)} />
          </div>

          <div className="grid gap-3 border-t border-slate-200 px-5 py-4 md:grid-cols-3">
            <Field label="Bước vận hành">
              <select className={controlClass} onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}>
                <option value="">Tất cả</option>
                {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Field label="Nhắc thu hồi">
              <select className={controlClass} onChange={(event) => setReminderFilter(event.target.value)} value={reminderFilter}>
                <option value="">Tất cả</option>
                <option value="Sắp đến hạn thu hồi">Sắp đến hạn thu hồi</option>
                <option value="Quá hạn thu hồi">Quá hạn thu hồi</option>
                <option value="Hết hạn giữ tại công trình">Hết hạn giữ tại công trình</option>
              </select>
            </Field>
          </div>
        </div>

        <div className="overflow-x-auto">
          <DataTableShell className="hidden rounded-none border-0 md:block">
            <table className="min-w-full text-left text-sm md:table">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                <th className="px-5 py-3">Mã yêu cầu</th>
                <th className="px-5 py-3">Dự án</th>
                <th className="px-5 py-3">Tài sản</th>
                <th className="px-5 py-3">Thời gian dự kiến</th>
                <th className="px-5 py-3">Bước vận hành</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td className="px-5 py-5 text-slate-500" colSpan={5}>Đang tải...</td></tr>
              ) : requestSummaries.length === 0 ? (
                <tr><td className="px-5 py-5 text-slate-500" colSpan={5}>{statusFilter || reminderFilter ? "Không có yêu cầu phù hợp bộ lọc hiện tại." : "Chưa có yêu cầu sử dụng tài sản nào."}</td></tr>
              ) : requestSummaries.map(({ assetSummary, childStepSummary, parentStep, request, requestLines, rowToneClass }) => {
                const isExpanded = Boolean(expandedRequestIds[request.use_request_id]);
                return (
                  <Fragment key={request.use_request_id}>
                    <tr
                      className={`cursor-pointer border-t border-slate-200 transition ${rowToneClass}`}
                      onClick={() => toggleExpandedRequest(request.use_request_id)}
                    >
                      <td className="px-5 py-3 align-middle">
                        <div className="flex items-center gap-3">
                          <button
                            aria-label={isExpanded ? "Thu gọn dòng tài sản" : "Mở rộng dòng tài sản"}
                            className="shrink-0 text-base font-semibold text-slate-500"
                            onClick={(event) => {
                              event.stopPropagation();
                              toggleExpandedRequest(request.use_request_id);
                            }}
                            type="button"
                          >
                            {isExpanded ? "▾" : "▸"}
                          </button>
                          <Link
                            className="font-semibold text-slate-950 hover:text-teal-700"
                            href={`/asset-use/requests/${request.use_request_id}`}
                            onClick={(event) => event.stopPropagation()}
                          >
                            {request.request_code}
                          </Link>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-slate-700">{request.project_ref || "-"}</td>
                      <td className="px-5 py-3 text-slate-700">{assetSummary}</td>
                      <td className="px-5 py-3 text-slate-700">{formatDate(request.planned_start_at)} → {formatDate(request.planned_end_at)}</td>
                      <td className="px-5 py-3 text-slate-700">
                        <p className="font-medium text-slate-900">{parentStep}</p>
                        {childStepSummary ? <p className="mt-1 text-xs text-slate-500">{childStepSummary}</p> : null}
                      </td>
                    </tr>
                    {isExpanded ? (
                      <tr className="border-t border-slate-200 bg-white">
                        <td className="px-5 py-4" colSpan={5}>
                          <div className="overflow-hidden rounded-lg border border-slate-200">
                            <table className="min-w-full text-left text-sm">
                              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                                <tr>
                                  <th className="px-4 py-3">Tài sản</th>
                                  <th className="px-4 py-3">Bắt đầu</th>
                                  <th className="px-4 py-3">Kết thúc</th>
                                  <th className="px-4 py-3">ĐVT</th>
                                  <th className="px-4 py-3">Đơn giá</th>
                                  <th className="px-4 py-3">Bước vận hành</th>
                                </tr>
                              </thead>
                              <tbody>
                                {requestLines.map((line) => {
                                  const severity = reminderSeverityForLine(line);
                                  const childTone = severity === "danger" ? "bg-red-50" : severity === "warning" ? "bg-amber-50" : "bg-white";
                                  return (
                                    <tr className={`border-t border-slate-200 ${childTone}`} key={line.use_request_line_id}>
                                      <td className="px-4 py-3 text-slate-900">{assetLabelById.get(line.asset_id) || line.asset_id}</td>
                                      <td className="px-4 py-3 text-slate-700">{formatDate(line.planned_start_at)}</td>
                                      <td className="px-4 py-3 text-slate-700">{formatDate(line.planned_end_at)}</td>
                                      <td className="px-4 py-3 text-slate-700">{chargeBasisLabel(line.charge_basis)}</td>
                                      <td className="px-4 py-3 text-slate-700">{Number(line.base_rate ?? 0).toLocaleString("vi-VN")}</td>
                                      <td className="px-4 py-3 text-slate-700">
                                        <p className="font-medium text-slate-900">{operationalStepLabel(line, request.status)}</p>
                                        <p className="mt-1 text-xs text-slate-500">{reminderLabelForLine(line)}</p>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          </DataTableShell>

          <div className="divide-y divide-slate-200 md:hidden">
            {isLoading ? <p className="px-5 py-5 text-sm text-slate-500">Đang tải...</p> : null}
            {!isLoading && requestSummaries.length === 0 ? <p className="px-5 py-5 text-sm text-slate-500">Chưa có yêu cầu phù hợp.</p> : null}
            {requestSummaries.map(({ assetSummary, childStepSummary, hasDanger, hasWarning, parentStep, request, requestLines }) => {
              const isExpanded = Boolean(expandedRequestIds[request.use_request_id]);
              const cardClass = hasDanger ? "bg-red-50" : hasWarning ? "bg-amber-50" : "bg-white";
              return (
                <div className={`px-5 py-4 ${cardClass}`} key={request.use_request_id}>
                  <div className="flex items-start justify-between gap-3">
                    <button className="min-w-0 flex-1 text-left" onClick={() => toggleExpandedRequest(request.use_request_id)} type="button">
                      <p className="font-semibold text-slate-950">{request.request_code}</p>
                      <p className="mt-1 text-sm text-slate-600">{request.project_ref || "Chưa có dự án"}</p>
                    </button>
                    <Link className="text-sm font-semibold text-teal-700" href={`/asset-use/requests/${request.use_request_id}`}>Mở phiếu</Link>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <Info label="Tài sản" value={assetSummary} />
                    <Info label="Bước vận hành" value={parentStep} />
                    <Info label="Bắt đầu" value={formatDate(request.planned_start_at)} />
                    <Info label="Kết thúc" value={formatDate(request.planned_end_at)} />
                  </div>
                  {childStepSummary ? <p className="mt-3 text-xs text-slate-500">{childStepSummary}</p> : null}
                  {isExpanded ? (
                    <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
                      {requestLines.map((line) => {
                        const severity = reminderSeverityForLine(line);
                        const childTone = severity === "danger" ? "bg-red-50" : severity === "warning" ? "bg-amber-50" : "bg-white";
                        return (
                          <div className={`space-y-2 border-l-2 border-slate-200 pl-3 ${childTone}`} key={line.use_request_line_id}>
                            <p className="font-medium text-slate-900">{assetLabelById.get(line.asset_id) || line.asset_id}</p>
                            <div className="grid grid-cols-2 gap-3 text-sm">
                              <Info label="Bắt đầu" value={formatDate(line.planned_start_at)} />
                              <Info label="Kết thúc" value={formatDate(line.planned_end_at)} />
                              <Info label="ĐVT" value={chargeBasisLabel(line.charge_basis)} />
                              <Info label="Đơn giá" value={Number(line.base_rate ?? 0).toLocaleString("vi-VN")} />
                              <Info label="Bước vận hành" value={operationalStepLabel(line, request.status)} />
                              <Info label="Theo dõi" value={reminderLabelForLine(line)} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </SectionShell>

      {assets.length === 0 ? (
        <SummaryPanel className="border-amber-200 bg-amber-50 text-sm text-amber-800 shadow-none">
          Tài khoản này chưa có tài sản nào trong phạm vi role/lĩnh vực/kho hiện tại. Hãy kiểm tra lại role `ASSET_MANAGER` hoặc `Thủ kho`, lĩnh vực phụ trách và kho được gán cho user trước khi lập phiếu.
        </SummaryPanel>
      ) : null}

      {isCreateOpen ? (
        <SectionShell className="px-0 py-0">
          <form onSubmit={createRequest}>
            <section className="border-b border-slate-200 px-5 py-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold text-slate-950">Bảng đề xuất sử dụng</h2>
                </div>
                <Button onClick={addDraftLine} type="button" variant="outline">Thêm dòng tài sản</Button>
              </div>

              <div className="grid gap-3 py-4 md:grid-cols-12">
                <div className="md:col-span-3"><Field label="Công trình / dự án"><input className={proposalFieldClass} onChange={(event) => setForm((current) => ({ ...current, project_ref: event.target.value }))} value={form.project_ref} /></Field></div>
                <div className="md:col-span-3"><Field label="Địa điểm sử dụng"><input className={proposalFieldClass} onChange={(event) => setForm((current) => ({ ...current, usage_location: event.target.value }))} value={form.usage_location} /></Field></div>
                <div className="md:col-span-3"><Field label="Mục đích sử dụng"><input className={proposalFieldClass} onChange={(event) => setForm((current) => ({ ...current, purpose: event.target.value }))} required value={form.purpose} /></Field></div>
                <div className="md:col-span-3"><Field label="Ghi chú"><input className={proposalFieldClass} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} value={form.notes} /></Field></div>
              </div>

              <div className="border-t border-slate-200 pt-4">
                <div className="hidden md:block">
                  <table className="min-w-full text-left text-sm">
                    <colgroup>
                      <col className="w-[29%]" />
                      <col className="w-[19%]" />
                      <col className="w-[19%]" />
                      <col className="w-[10%]" />
                      <col className="w-[10%]" />
                      <col className="w-[11%]" />
                      <col className="w-[2%]" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Tài sản</th>
                        <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Bắt đầu</th>
                        <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Kết thúc</th>
                        <th className="px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">ĐVT</th>
                        <th className="px-3 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Đơn giá</th>
                        <th className="px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Ghi chú</th>
                        <th className="px-3 py-3"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {draftLines.map((line, index) => (
                        <tr className="border-t border-slate-200" key={index}>
                          <td className="px-3 py-3"><Select className={proposalTableFieldClass} onChange={(value) => updateDraftLine(index, { asset_id: value })} options={assets} value={line.asset_id} /></td>
                          <td className="px-3 py-3"><input className={proposalTableFieldClass} onChange={(event) => updateDraftLine(index, { planned_start_at: event.target.value })} type="datetime-local" value={line.planned_start_at} /></td>
                          <td className="px-3 py-3"><input className={proposalTableFieldClass} onChange={(event) => updateDraftLine(index, { planned_end_at: event.target.value })} type="datetime-local" value={line.planned_end_at} /></td>
                          <td className="px-3 py-3">
                            <Select className={proposalTableFieldClass} includeBlank={false} onChange={(value) => updateDraftLine(index, { charge_basis: value })} options={chargeBasisOptions} value={line.charge_basis} />
                          </td>
                          <td className="px-3 py-3"><input className={`${proposalTableFieldClass} text-right`} min="0" onChange={(event) => updateDraftLine(index, { base_rate: event.target.value })} type="number" value={line.base_rate} /></td>
                          <td className="px-3 py-3"><input className={proposalTableFieldClass} onChange={(event) => updateDraftLine(index, { notes: event.target.value })} value={line.notes} /></td>
                          <td className="px-3 py-3 text-right">
                            <button
                              aria-label="Xóa dòng tài sản"
                              className="text-2xl leading-none text-slate-300 transition hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                              disabled={draftLines.length === 1}
                              onClick={() => removeDraftLine(index)}
                              type="button"
                            >
                              ×
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y divide-slate-200 md:hidden">
                  {draftLines.map((line, index) => (
                    <div className="space-y-3 p-3" key={index}>
                      <Field label="Tài sản"><Select onChange={(value) => updateDraftLine(index, { asset_id: value })} options={assets} value={line.asset_id} /></Field>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Bắt đầu"><input className={controlClass} onChange={(event) => updateDraftLine(index, { planned_start_at: event.target.value })} type="datetime-local" value={line.planned_start_at} /></Field>
                        <Field label="Kết thúc"><input className={controlClass} onChange={(event) => updateDraftLine(index, { planned_end_at: event.target.value })} type="datetime-local" value={line.planned_end_at} /></Field>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="ĐVT"><Select includeBlank={false} onChange={(value) => updateDraftLine(index, { charge_basis: value })} options={chargeBasisOptions} value={line.charge_basis} /></Field>
                        <Field label="Đơn giá"><input className={controlClass} min="0" onChange={(event) => updateDraftLine(index, { base_rate: event.target.value })} type="number" value={line.base_rate} /></Field>
                      </div>
                      <Field label="Ghi chú"><input className={controlClass} onChange={(event) => updateDraftLine(index, { notes: event.target.value })} value={line.notes} /></Field>
                      <button
                        aria-label="Xóa dòng tài sản"
                        className="self-end text-2xl leading-none text-slate-300 transition hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={draftLines.length === 1}
                        onClick={() => removeDraftLine(index)}
                        type="button"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <div className="flex justify-end px-5 py-4">
              <Button disabled={isSaving || assets.length === 0} type="submit">{isSaving ? "Đang tạo..." : "Tạo phiếu"}</Button>
            </div>
          </form>
        </SectionShell>
      ) : null}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-medium text-slate-950">{value}</p>
    </div>
  );
}
