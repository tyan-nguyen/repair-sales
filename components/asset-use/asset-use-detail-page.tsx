"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { useRoleOverride, useUserRoles } from "@/components/layout/user-role-context";
import { Button } from "@/components/ui/button";
import { PageHeader, SectionHeader, SummaryPanel } from "@/components/ui/page-header";
import { SectionShell } from "@/components/ui/section-shell";
import { CenterModal, Field, Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
import { isAssetInScope } from "@/lib/assets/asset-scope";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { formatMoney, Option, rowOptions } from "@/lib/vertical-slice/options";

type RequestRow = {
  notes: string | null;
  planned_end_at: string;
  planned_start_at: string;
  project_ref: string | null;
  purpose: string;
  request_code: string;
  status: string;
  updated_at: string;
  use_request_id: string;
  usage_location: string | null;
};

type LineRow = {
  actual_end_at: string | null;
  actual_start_at: string | null;
  approved_charge: number;
  asset_id: string;
  base_rate: number;
  charge_basis: string;
  estimated_charge: number;
  hold_until: string | null;
  line_seq: number;
  notes?: string | null;
  planned_end_at: string;
  planned_start_at: string;
  return_location_text?: string | null;
  return_location_type?: string | null;
  return_mode: string | null;
  status: string;
  use_request_line_id: string;
  use_request_id: string;
};

type DowntimeRow = {
  ended_at: string | null;
  fault_mode: string;
  is_billable_pause: boolean;
  repair_request_id: string | null;
  started_at: string;
  use_request_line_id: string;
};

type RepairRow = {
  repair_code: string;
  repair_id: string;
};

type AssetRow = {
  asset_code: string;
  asset_id: string;
  asset_name: string;
  current_status?: string;
  default_location_id?: string | null;
  default_warehouse_id?: string | null;
  department_id?: string | null;
  group_code?: string | null;
  group_name?: string | null;
  plate_no: string | null;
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
  plate_no: string | null;
};

type LocationMetaRow = {
  location_id: string;
  warehouse_id: string | null;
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

type ConflictDisplayRow = ScheduleConflictRow & {
  blocker_type?: string | null;
};

type LineFormState = {
  asset_id: string;
  base_rate: string;
  charge_basis: string;
  notes: string;
  planned_end_at: string;
  planned_start_at: string;
};

type AddLineConflictReview = {
  conflicts: ConflictDisplayRow[];
  reason: "ASSET_STATUS" | "SCHEDULE";
} | null;

type ApprovalConflictReview = {
  conflicts: Array<ScheduleConflictRow & { asset_code?: string | null; asset_name?: string | null }>;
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

function parseConflictMessage(line: LineFormState, message: string): ScheduleConflictRow[] {
  const parts = message.split("|");
  if (parts.length < 8 || parts[0] !== "ASSET_USE_CONFLICT") {
    return [];
  }

  const [, blockerType, requestCode, lineSeqRaw, requestStatus, lineStatus, projectRef, usageLocation, useRequestId = "", useRequestLineId = ""] = parts;
  return [{
    actual_end_at: null,
    actual_start_at: null,
    asset_id: line.asset_id,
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

type UsageStats = {
  actualHours: number;
  billableHours: number;
  pauseHours: number;
  plannedHours: number;
};

function friendlyAssetUseDetailError(message: string) {
  const normalized = message.toLowerCase();

  if (normalized.includes("must be approved before dispatch")) {
    return "Dòng tài sản phải được duyệt xong thì mới được xuất đi sử dụng.";
  }

  if (normalized.includes("asset_manager role is required to dispatch asset")) {
    return "Chỉ Quản lý tài sản mới được xuất tài sản đi sử dụng ở bước này.";
  }

  if (normalized.includes("asset current status does not allow new rental/use request")) {
    return "Tài sản đang ở trạng thái không thể cho thuê/đi sử dụng tiếp. Hãy xử lý trạng thái thực tế của tài sản trước.";
  }

  if (normalized.includes("overlap") || normalized.includes("schedule") || normalized.includes("chồng")) {
    return "Tài sản đang bị trùng lịch sử dụng hoặc đang có line khác còn hiệu lực.";
  }

  if (normalized.includes("stopped_down")) {
    return "Tài sản đang ở trạng thái dừng máy. Hãy đóng downtime hoặc xử lý sửa chữa trước khi tiếp tục thao tác.";
  }

  if (normalized.includes("hold until")) {
    return "Giữ tại công trình cần nhập thời hạn giữ hợp lệ.";
  }

  if (normalized.includes("next usage line")) {
    return "Bàn giao công trình kế tiếp cần chọn đúng line kế tiếp hợp lệ của chính tài sản này.";
  }

  if (normalized.includes("same asset")) {
    return "Line bàn giao kế tiếp phải thuộc cùng chính tài sản đang dùng.";
  }

  if (normalized.includes("timing is not valid")) {
    return "Thời gian của line kế tiếp chưa hợp lý để bàn giao công trình.";
  }

  if (normalized.includes("không thể duyệt vì tài sản")) {
    return message;
  }

  if (normalized.includes("updated by another user")) {
    return "Phiếu vừa được người khác cập nhật. Vui lòng tải lại trước khi tiếp tục.";
  }

  if (normalized.includes("not allowed") || normalized.includes("permission")) {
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

  return `Asset này hiện đang bị giữ bởi phiếu ${conflict.request_code}${conflict.line_seq > 0 ? ` (line #${conflict.line_seq})` : ""}. Hãy xử lý phiếu đang chặn trước khi thêm hoặc sửa line này.`;
}

const statusLabels: Record<string, string> = {
  APPROVED_WAITING_DISPATCH: "Đã duyệt, chờ điều động",
  CANCELLED: "Đã hủy",
  COMPLETED: "Hoàn tất",
  DRAFT: "Nháp",
  IN_PROGRESS: "Đang sử dụng",
  IN_USE: "Đang sử dụng",
  REJECTED: "Từ chối",
  RETURNED: "Trả về",
  RETURNED_TO_YARD: "Đã về bãi",
  STANDBY_ON_SITE: "Giữ tại công trình",
  STOPPED_DOWN: "Dừng máy",
  UNDER_REPAIR: "Chuyển sửa chữa",
  WAITING_ACCOUNTING_APPROVAL: "Chờ xác nhận",
  WAITING_ASSET_ACCOUNTING_APPROVAL: "Chờ kế toán tài sản duyệt",
};

const chargeBasisOptions = ["HOUR", "DAY", "SHIFT", "TRIP", "MONTH", "FLAT"].map((value) => ({ label: value, value }));
const returnModeOptions = [
  { label: "Về bãi", value: "RETURN_TO_YARD" },
  { label: "Giữ tại công trình", value: "HOLD_ON_SITE" },
  { label: "Chuyển đi sửa chữa", value: "SEND_TO_REPAIR" },
];

function datetimeLocalValue(offsetHours: number) {
  const date = new Date(Date.now() + offsetHours * 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function toDatetimeLocalInput(value: string) {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function newLineFormState(): LineFormState {
  return {
    asset_id: "",
    base_rate: "0",
    charge_basis: "DAY",
    notes: "",
    planned_end_at: datetimeLocalValue(32),
    planned_start_at: datetimeLocalValue(8),
  };
}

function toIso(value: string) {
  return new Date(value).toISOString();
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString("vi-VN") : "-";
}

function durationHours(start: string | null, end: string | null) {
  if (!start || !end) return 0;
  return Math.max((new Date(end).getTime() - new Date(start).getTime()) / 3600000, 0);
}

function statsForLine(line: LineRow, downtimes: DowntimeRow[]): UsageStats {
  const actualEnd = line.actual_end_at ?? new Date().toISOString();
  const actualHours = line.actual_start_at ? durationHours(line.actual_start_at, actualEnd) : 0;
  const pauseHours = downtimes
    .filter((downtime) => downtime.use_request_line_id === line.use_request_line_id && downtime.is_billable_pause)
    .reduce((total, downtime) => total + durationHours(downtime.started_at, downtime.ended_at ?? new Date().toISOString()), 0);
  return {
    actualHours,
    billableHours: Math.max(actualHours - pauseHours, 0),
    pauseHours,
    plannedHours: durationHours(line.planned_start_at, line.planned_end_at),
  };
}

export function AssetUseDetailPage({ useRequestId }: { useRequestId: string }) {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const userRoles = useUserRoles();
  const {
    actualScopeRows,
    canImpersonate,
    roleOverride,
    scopeOverrideDepartmentId,
    scopeOverrideWarehouseId,
  } = useRoleOverride();
  const lineEditorRef = useRef<HTMLDivElement | null>(null);
  const [request, setRequest] = useState<RequestRow | null>(null);
  const [lines, setLines] = useState<LineRow[]>([]);
  const [downtimes, setDowntimes] = useState<DowntimeRow[]>([]);
  const [repairs, setRepairs] = useState<RepairRow[]>([]);
  const [assets, setAssets] = useState<Option[]>([]);
  const [assetRows, setAssetRows] = useState<AssetRow[]>([]);
  const [repairTeams, setRepairTeams] = useState<Option[]>([]);
  const [note, setNote] = useState("");
  const [requestForm, setRequestForm] = useState({ notes: "", project_ref: "", purpose: "", usage_location: "" });
  const [lineForm, setLineForm] = useState<LineFormState>(newLineFormState);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [returnForms, setReturnForms] = useState<Record<string, { hold_until: string; next_handover_line_id: string; notes: string; return_location_text: string; return_mode: string }>>({});
  const [incidentForms, setIncidentForms] = useState<Record<string, { fault_mode: string; notes: string; repair_team_id: string; symptoms: string }>>({});
  const [activeLinePanels, setActiveLinePanels] = useState<Record<string, "end_state" | "incident" | null>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [timelineAnchor, setTimelineAnchor] = useState(() => Date.now());
  const [addLineConflictReview, setAddLineConflictReview] = useState<AddLineConflictReview>(null);
  const [approvalConflictReview, setApprovalConflictReview] = useState<ApprovalConflictReview>(null);

  const assetById = useMemo(() => new Map(assetRows.map((asset) => [asset.asset_id, asset])), [assetRows]);
  const scopedAssetIds = useMemo(() => new Set(assetRows.map((asset) => asset.asset_id)), [assetRows]);
  const managingDepartmentByAssetId = useMemo(
    () => new Map(assetRows.map((asset) => [asset.asset_id, asset.department_id ?? null])),
    [assetRows],
  );
  const assetLabelById = useMemo(
    () => new Map(assetRows.map((asset) => [asset.asset_id, `${asset.asset_code} - ${asset.asset_name}`])),
    [assetRows],
  );
  function isAssetUnavailableForNewRequest(assetId: string) {
    const status = assetRows.find((asset) => asset.asset_id === assetId)?.current_status;
    return status ? ["IN_USE", "IN_USE_WITH_FAULT", "STANDBY_ON_SITE", "STOPPED_DOWN", "UNDER_REPAIR"].includes(status) : false;
  }
  const isAdmin = userRoles.includes("ADMIN");
  const hasAssetManagerRole = userRoles.includes("ASSET_MANAGER");
  const hasAssetAccountantRole = userRoles.includes("ASSET_ACCOUNTANT");
  const hasAccountingRole = userRoles.includes("ACCOUNTING");
  const effectiveRole = hasAssetAccountantRole
    ? "ASSET_ACCOUNTANT"
    : hasAccountingRole
      ? "ACCOUNTING"
      : hasAssetManagerRole
        ? "ASSET_MANAGER"
        : isAdmin
          ? "ADMIN"
          : null;
  const isApprovalMode = effectiveRole === "ASSET_ACCOUNTANT" || effectiveRole === "ACCOUNTING";
  const isManagerMode = effectiveRole === "ASSET_MANAGER";
  const requestIsEditable = isManagerMode && ["DRAFT", "WAITING_ASSET_ACCOUNTING_APPROVAL", "RETURNED"].includes(request?.status ?? "");
  const canSubmit = isManagerMode && ["DRAFT", "RETURNED"].includes(request?.status ?? "");
  const canApprove = isApprovalMode && request?.status === "WAITING_ASSET_ACCOUNTING_APPROVAL";
  const canRevisitApproved = isApprovalMode && request?.status === "APPROVED_WAITING_DISPATCH" && lines.every((line) => !line.actual_start_at);
  const canDeleteRequest = requestIsEditable && lines.every((line) => ["DRAFT", "WAITING_ASSET_ACCOUNTING_APPROVAL"].includes(line.status));
  const dueSoonCount = lines.filter((line) => {
    const endTime = new Date(line.planned_end_at).getTime();
    const now = timelineAnchor;
    return ["IN_USE", "STOPPED_DOWN", "STANDBY_ON_SITE"].includes(line.status) && endTime >= now && endTime - now <= 24 * 60 * 60 * 1000;
  }).length;
  const overdueCount = lines.filter((line) => ["IN_USE", "STOPPED_DOWN", "STANDBY_ON_SITE"].includes(line.status) && new Date(line.planned_end_at).getTime() < timelineAnchor).length;
  const requestIsFullyInScope = isAdmin || lines.every((line) => scopedAssetIds.has(line.asset_id));
  const accountantCanSeeRequest = isAdmin || hasAssetManagerRole || !["DRAFT", "RETURNED"].includes(request?.status ?? "");
  const canActOnApproval = canSubmit || canApprove || canRevisitApproved;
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

  async function loadData() {
    setIsLoading(true);
    setErrorMessage(null);
    setTimelineAnchor(Date.now());
    const [requestResult, lineResult, downtimeResult, assetResult, repairResult, teamResult, locationResult] = await Promise.all([
      supabase.from("asset_use_requests").select("*").eq("use_request_id", useRequestId).single(),
      supabase.from("asset_use_request_lines").select("*").eq("use_request_id", useRequestId).order("line_seq"),
      supabase.from("asset_usage_downtime_logs").select("*"),
      supabase.from("assets").select("asset_id, asset_code, asset_name, current_status, department_id, managing_department_id, default_location_id, default_warehouse_id, plate_no").eq("is_active", true),
      supabase.from("repair_requests").select("repair_id, repair_code, asset_use_request_line_id").eq("repair_origin", "USAGE_INCIDENT"),
      supabase.from("repair_teams").select("*").eq("is_active", true).order("team_code"),
      supabase.from("locations").select("location_id, warehouse_id"),
    ]);
    const error =
      requestResult.error ?? lineResult.error ?? downtimeResult.error ?? assetResult.error ?? repairResult.error ?? teamResult.error ?? locationResult.error;
    if (error) {
      setErrorMessage(friendlyAssetUseDetailError(error.message));
    } else {
      const loadedLines = (lineResult.data ?? []) as LineRow[];
      const locationWarehouseById = new Map(
        ((locationResult.data ?? []) as LocationMetaRow[]).map((row) => [row.location_id, row.warehouse_id ?? null]),
      );
      const loadedAssets = ((assetResult.data ?? []) as AssetMetaRow[]).filter((asset) => {
        const warehouseId = asset.default_warehouse_id ?? (asset.default_location_id ? locationWarehouseById.get(asset.default_location_id) ?? null : null);
        return isAssetInScope({
          assetDepartmentIds: [asset.department_id, asset.managing_department_id],
          assetWarehouseId: warehouseId,
          scopedDepartmentIds: assetScopedDepartmentIds,
          scopedWarehouseIds: assetScopedWarehouseIds,
        });
      });
      setRequest(requestResult.data as RequestRow);
      setRequestForm({
        notes: String(requestResult.data?.notes ?? ""),
        project_ref: String(requestResult.data?.project_ref ?? ""),
        purpose: String(requestResult.data?.purpose ?? ""),
        usage_location: String(requestResult.data?.usage_location ?? ""),
      });
      setLines(loadedLines);
      setDowntimes((downtimeResult.data ?? []) as DowntimeRow[]);
      setRepairs((repairResult.data ?? []) as RepairRow[]);
      const teamOptions = rowOptions(teamResult.data ?? [], "repair_team_id", ["team_code", "team_name"]);
      setRepairTeams(teamOptions);
      setAssetRows(loadedAssets as AssetRow[]);
      setAssets(rowOptions(loadedAssets, "asset_id", ["asset_code", "asset_name", "group_code"]));
      setLineForm((current) => ({
        ...current,
        asset_id: current.asset_id || loadedAssets[0]?.asset_id || "",
      }));
      setEditingLineId(null);
      setReturnForms(Object.fromEntries(loadedLines.map((line) => [line.use_request_line_id, {
        hold_until: datetimeLocalValue(24),
        next_handover_line_id: "",
        notes: "",
        return_location_text: line.status === "STANDBY_ON_SITE" ? line.return_location_text ?? requestResult.data?.usage_location ?? "" : "",
        return_mode: line.return_mode || "RETURN_TO_YARD",
      }])));
      setIncidentForms(Object.fromEntries(loadedLines.map((line) => [line.use_request_line_id, {
        fault_mode: "RUNNING_WITH_FAULT",
        notes: "",
        repair_team_id: teamOptions[0]?.value || "",
        symptoms: "",
      }])));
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
  }, [assetScopedDepartmentIds, assetScopedWarehouseIds, useRequestId]);

  async function runRpc(success: string, call: () => PromiseLike<{ error: { message: string } | null }>) {
    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    const result = await call();
    setIsSaving(false);
    if (result.error) {
      setErrorMessage(friendlyAssetUseDetailError(result.error.message));
      return;
    }
    setSuccessMessage(success);
    setNote("");
    await loadData();
  }

  async function getScheduleConflictsForLine(line: LineFormState) {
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

  async function getScheduleConflictFallbacksForLine(line: LineFormState) {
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

  async function openAddLineConflictReviewFromSaveError(line: LineFormState, message: string) {
    const parsedConflicts = parseConflictMessage(line, message);
    if (parsedConflicts.length > 0) {
      setAddLineConflictReview({
        conflicts: parsedConflicts,
        reason: "SCHEDULE",
      });
      return true;
    }

    if (message.toLowerCase().includes("asset current status does not allow new rental/use request")) {
      const asset = assetRows.find((item) => item.asset_id === line.asset_id);
      setAddLineConflictReview({
        conflicts: [{
          actual_end_at: null,
          actual_start_at: null,
          asset_id: line.asset_id,
          blocker_type: "ASSET_STATUS",
          line_seq: 0,
          line_status: asset?.current_status || "UNAVAILABLE",
          planned_end_at: line.planned_end_at,
          planned_start_at: line.planned_start_at,
          project_ref: null,
          request_code: "Trạng thái hiện tại của tài sản",
          request_status: asset?.current_status || "UNAVAILABLE",
          usage_location: null,
          use_request_id: "",
          use_request_line_id: `status-${line.asset_id}`,
        }],
        reason: "ASSET_STATUS",
      });
      return true;
    }

    if (message.toLowerCase().includes("overlap") || message.toLowerCase().includes("schedule")) {
      const conflicts = await getScheduleConflictsForLine(line);
      const resolvedConflicts = conflicts.length > 0 ? conflicts : await getScheduleConflictFallbacksForLine(line);
      setAddLineConflictReview({
        conflicts: resolvedConflicts.length > 0 ? resolvedConflicts : [{
          actual_end_at: null,
          actual_start_at: null,
          asset_id: line.asset_id,
          blocker_type: "CONFLICT_DETECTED",
          line_seq: 0,
          line_status: "CONFLICT_DETECTED",
          planned_end_at: line.planned_end_at,
          planned_start_at: line.planned_start_at,
          project_ref: null,
          request_code: "Hệ thống phát hiện trùng lịch ở bước lưu",
          request_status: "CONFLICT_DETECTED",
          usage_location: null,
          use_request_id: "",
          use_request_line_id: `schedule-${line.asset_id}`,
        }],
        reason: "SCHEDULE",
      });
      return true;
    }

    return false;
  }

  async function saveRequestHeader() {
    await runRpc("Đã lưu thông tin phiếu sử dụng tài sản.", () =>
      supabase.rpc("update_asset_use_request_header", {
        p_expected_updated_at: request?.updated_at ?? null,
        p_notes: requestForm.notes || null,
        p_project_ref: requestForm.project_ref || null,
        p_purpose: requestForm.purpose || null,
        p_usage_location: requestForm.usage_location || null,
        p_use_request_id: useRequestId,
      }),
    );
  }

  async function addLineAfterReview(line: LineFormState) {
    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    if (editingLineId) {
      const result = await supabase.rpc("update_asset_use_request_line_v2", {
          p_asset_id: line.asset_id,
          p_base_rate: Number(line.base_rate || 0),
          p_charge_basis: line.charge_basis,
          p_expected_updated_at: request?.updated_at ?? null,
          p_notes: line.notes || null,
          p_planned_end_at: toIso(line.planned_end_at),
          p_planned_start_at: toIso(line.planned_start_at),
          p_use_request_line_id: editingLineId,
        });
      if (result.error) {
        setIsSaving(false);
        if (await openAddLineConflictReviewFromSaveError(line, result.error.message)) {
          setErrorMessage(null);
          return;
        }
        setErrorMessage(friendlyAssetUseDetailError(result.error.message));
        return;
      }
      setSuccessMessage("Đã cập nhật line tài sản.");
    } else {
      const result = await supabase.rpc("add_asset_use_request_line_v2", {
          p_allow_schedule_overlap: false,
          p_asset_id: line.asset_id,
          p_base_rate: Number(line.base_rate || 0),
          p_charge_basis: line.charge_basis,
          p_expected_updated_at: request?.updated_at ?? null,
          p_notes: line.notes || null,
          p_overtime_rate: 0,
          p_planned_end_at: toIso(line.planned_end_at),
          p_planned_start_at: toIso(line.planned_start_at),
          p_standby_rate: 0,
          p_use_request_id: useRequestId,
        });
      if (result.error) {
        setIsSaving(false);
        if (await openAddLineConflictReviewFromSaveError(line, result.error.message)) {
          setErrorMessage(null);
          return;
        }
        setErrorMessage(friendlyAssetUseDetailError(result.error.message));
        return;
      }
      setSuccessMessage("Đã thêm tài sản vào phiếu.");
    }
    setEditingLineId(null);
    setLineForm({
      ...newLineFormState(),
      asset_id: assets[0]?.value || "",
    });
    setAddLineConflictReview(null);
    setNote("");
    setIsSaving(false);
    await loadData();
  }

  async function approveRequest() {
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const { data, error } = await supabase.rpc("get_asset_use_request_schedule_conflicts", {
        p_use_request_id: useRequestId,
      });
      if (error) {
        setErrorMessage(friendlyAssetUseDetailError(error.message));
        return;
      }
      const conflicts = ((data ?? []) as Array<ScheduleConflictRow & { asset_code?: string | null; asset_name?: string | null }>);
      if (conflicts.length > 0) {
        setApprovalConflictReview({ conflicts });
        return;
      }
    } catch (error) {
      setErrorMessage(friendlyAssetUseDetailError(errorMessageOf(error, "Không kiểm tra được trùng lịch trước khi duyệt.")));
      return;
    }

    await runRpc("Đã duyệt đề xuất sử dụng tài sản.", () =>
      supabase.rpc("act_on_asset_use_approval_step", {
        p_action: "APPROVE",
        p_expected_updated_at: request?.updated_at ?? null,
        p_note: note || null,
        p_use_request_id: useRequestId,
      }),
    );
  }

  async function addLine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const existingDepartments = Array.from(
      new Set(
        lines
          .filter((line) => line.use_request_line_id !== editingLineId)
          .map((line) => managingDepartmentByAssetId.get(line.asset_id) || "__NONE__"),
      ),
    );
    const nextDepartment = managingDepartmentByAssetId.get(lineForm.asset_id) || "__NONE__";
    if (existingDepartments.length > 0 && (existingDepartments.length > 1 || !existingDepartments.includes(nextDepartment))) {
      setErrorMessage("Phiếu này đang thuộc một đơn vị quản lý tài sản khác. Vui lòng tách phiếu mới nếu cần thêm tài sản khác phạm vi.");
      return;
    }
    try {
      if (isAssetUnavailableForNewRequest(lineForm.asset_id)) {
        const asset = assetRows.find((item) => item.asset_id === lineForm.asset_id);
        setAddLineConflictReview({
          conflicts: [{
            actual_end_at: null,
            actual_start_at: null,
            asset_id: lineForm.asset_id,
            line_seq: 0,
            line_status: asset?.current_status || "UNAVAILABLE",
            planned_end_at: lineForm.planned_end_at,
            planned_start_at: lineForm.planned_start_at,
            project_ref: null,
            request_code: "Trạng thái hiện tại của tài sản",
            request_status: asset?.current_status || "UNAVAILABLE",
            usage_location: null,
            use_request_id: "",
            use_request_line_id: `status-${lineForm.asset_id}`,
          }],
          reason: "ASSET_STATUS",
        });
        return;
      }
      const conflicts = await getScheduleConflictsForLine(lineForm);
      if (conflicts.length > 0) {
        setAddLineConflictReview({ conflicts, reason: "SCHEDULE" });
        return;
      }
    } catch (error) {
      setErrorMessage(friendlyAssetUseDetailError(errorMessageOf(error, "Không kiểm tra được lịch sử dụng của tài sản.")));
      return;
    }

    await addLineAfterReview(lineForm);
  }

  function startEditingLine(line: LineRow) {
    setEditingLineId(line.use_request_line_id);
    setLineForm({
      asset_id: line.asset_id,
      base_rate: String(line.base_rate ?? 0),
      charge_basis: line.charge_basis,
      notes: line.notes ?? "",
      planned_end_at: toDatetimeLocalInput(line.planned_end_at),
      planned_start_at: toDatetimeLocalInput(line.planned_start_at),
    });
    setSuccessMessage(`Đang sửa line #${line.line_seq}. Hãy chỉnh ở form phía trên và bấm "Lưu line".`);
    setTimeout(() => {
      lineEditorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  }

  function cancelLineEditor() {
    setEditingLineId(null);
    setLineForm({
      ...newLineFormState(),
      asset_id: assets[0]?.value || "",
    });
  }

  function locationHintForMode(mode: string, requestLocation: string | null) {
    if (mode === "RETURN_TO_YARD") {
      return "Để trống nếu muốn tự về bãi gốc / vị trí mặc định.";
    }
    if (mode === "HOLD_ON_SITE") {
      return `Giữ tại công trình hiện tại${requestLocation ? ` (${requestLocation})` : ""}. Có thể ghi rõ khu vực/site cụ thể nếu cần.`;
    }
    return "Có thể nhập nơi tiếp nhận sửa chữa nếu muốn hiển thị rõ hơn trên hồ sơ tài sản.";
  }

  if (isLoading) return <p className="text-slate-600">Đang tải yêu cầu sử dụng tài sản...</p>;
  if (!request) return <Notice message="Không tìm thấy yêu cầu sử dụng tài sản." tone="error" />;
  if (!accountantCanSeeRequest) {
    return (
      <div className="space-y-4">
        <Link className="text-sm font-semibold text-teal-700" href="/asset-use/requests">← Danh sách yêu cầu</Link>
        <Notice message="Phiếu nháp hoặc phiếu bị trả về chỉ hiển thị cho QLTS. Kế toán tài sản chỉ thấy phiếu sau khi đã gửi đề xuất." tone="error" />
      </div>
    );
  }
  if (!requestIsFullyInScope) {
    return (
      <div className="space-y-4">
        <Link className="text-sm font-semibold text-teal-700" href="/asset-use/requests">← Danh sách yêu cầu</Link>
        <Notice
          message="Phiếu này có line tài sản nằm ngoài phạm vi được cấp cho tài khoản hiện tại. Theo rule pilot, chỉ phiếu có toàn bộ line cùng thuộc phạm vi của bạn mới được xem và thao tác."
          tone="error"
        />
      </div>
    );
  }

  const singleLineHeaderSource = lines.length === 1 ? lines[0] : null;
  const singleLineHeaderAsset = singleLineHeaderSource ? assetById.get(singleLineHeaderSource.asset_id) : null;
  const singleLineHeaderShowManagerOperations = effectiveRole === "ASSET_MANAGER";
  const singleLineHeaderCanManageActiveLine =
    Boolean(singleLineHeaderSource) &&
    singleLineHeaderShowManagerOperations &&
    ["IN_USE", "STANDBY_ON_SITE", "STOPPED_DOWN"].includes(singleLineHeaderSource?.status ?? "");
  const singleLineHeaderCanReportIncident =
    Boolean(singleLineHeaderSource) &&
    singleLineHeaderShowManagerOperations &&
    ["IN_USE", "STANDBY_ON_SITE"].includes(singleLineHeaderSource?.status ?? "");
  const singleLineHeaderLineId = singleLineHeaderSource?.use_request_line_id ?? "";
  const singleLineHeaderPanel = singleLineHeaderSource
    ? activeLinePanels[singleLineHeaderLineId] ?? null
    : null;

  const flatGhostButtonClass =
    "inline-flex items-center rounded-md px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-950";
  const flatDangerButtonClass =
    "inline-flex items-center rounded-md px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 hover:text-red-700";

  return (
    <div className="space-y-6">
      <CenterModal
        actions={
          <Button onClick={() => setAddLineConflictReview(null)} type="button" variant="outline">
            Đổi tài sản / đóng lại
          </Button>
        }
        isOpen={Boolean(addLineConflictReview)}
        onClose={() => setAddLineConflictReview(null)}
        title={addLineConflictReview?.reason === "ASSET_STATUS" ? "Tài sản chưa đủ điều kiện cho thuê / sử dụng" : "Tài sản đang trùng lịch dự kiến"}
      >
        <p className="text-sm leading-6 text-slate-700">
          {addLineConflictReview?.reason === "ASSET_STATUS"
            ? "Tài sản đang ở trạng thái thực tế không thể cho thuê hoặc xuất đi sử dụng tiếp. Hãy xử lý xong trạng thái hiện tại của tài sản trước, rồi mới thêm line mới."
            : "Tài sản này đang trùng với đề xuất sử dụng khác trong khung thời gian dự kiến. Hệ thống đang ưu tiên trạng thái thực tế của tài sản trước, sau đó mới xét tới thời gian dự kiến. Hãy đổi tài sản khác hoặc xử lý line hiện tại trước."}
        </p>
        <div className="mt-4 space-y-3">
          {addLineConflictReview?.conflicts.map((conflict) => (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4" key={conflict.use_request_line_id}>
              <p className="text-sm font-semibold text-slate-950">{assetLabelById.get(conflict.asset_id) || conflict.asset_id}</p>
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
                  <Link href={`/asset-use/requests/${conflict.use_request_id}`} onClick={() => setAddLineConflictReview(null)}>
                    <Button type="button" variant="outline">Mở phiếu đang chặn</Button>
                  </Link>
                ) : null}
                {conflict.asset_id ? (
                  <Link href={`/admin/master-data/assets/${conflict.asset_id}`} onClick={() => setAddLineConflictReview(null)}>
                    <Button type="button" variant="outline">Mở hồ sơ tài sản</Button>
                  </Link>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </CenterModal>
      <CenterModal
        actions={
          <Button onClick={() => setApprovalConflictReview(null)} type="button" variant="outline">
            Đã hiểu, quay lại xử lý
          </Button>
        }
        isOpen={Boolean(approvalConflictReview)}
        onClose={() => setApprovalConflictReview(null)}
        title="Không thể duyệt vì đang trùng lịch sử dụng"
      >
        <p className="text-sm leading-6 text-slate-700">
          KTTS chưa thể duyệt phiếu này vì đang có line khác chồng lịch với một hoặc nhiều tài sản bên dưới. Hãy dùng <span className="font-semibold">Trả về</span> để QLTS đổi tài sản, đổi thời gian hoặc xử lý bàn giao trước.
        </p>
        <div className="mt-4 space-y-3">
          {approvalConflictReview?.conflicts.map((conflict, index) => (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4" key={`${conflict.use_request_line_id}-${index}`}>
              <p className="text-sm font-semibold text-slate-950">
                {(conflict.asset_code ? `${conflict.asset_code} - ${conflict.asset_name || ""}` : assetLabelById.get(conflict.asset_id)) || conflict.asset_id}
              </p>
              <div className="mt-3 grid gap-3 text-sm md:grid-cols-2">
                <Info label="Đang trùng với phiếu" value={conflict.line_seq > 0 ? `${conflict.request_code} · line #${conflict.line_seq}` : conflict.request_code} />
                <Info label="Trạng thái phiếu / line" value={`${statusLabels[conflict.request_status] ?? conflict.request_status} / ${statusLabels[conflict.line_status] ?? conflict.line_status}`} />
                <Info label="Dự án / công trình" value={conflict.project_ref || "-"} />
                <Info label="Địa điểm sử dụng" value={conflict.usage_location || "-"} />
                <Info label="Bắt đầu dự kiến" value={formatDate(conflict.planned_start_at)} />
                <Info label="Kết thúc dự kiến" value={formatDate(conflict.planned_end_at)} />
                <Info label="Bắt đầu thực tế" value={formatDate(conflict.actual_start_at)} />
                <Info label="Kết thúc thực tế" value={formatDate(conflict.actual_end_at)} />
              </div>
            </div>
          ))}
        </div>
      </CenterModal>
      <div className="space-y-5">
        <Link href="/asset-use/requests">
          <Button type="button" variant="outline">Quay lại danh sách yêu cầu</Button>
        </Link>
        <PageHeader
          actions={
            overdueCount > 0 ? (
              <span className="rounded-full bg-red-50 px-3 py-1.5 text-sm font-medium text-red-700">{overdueCount} line quá hạn / hết hạn giữ</span>
            ) : dueSoonCount > 0 ? (
              <span className="rounded-full bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-700">{dueSoonCount} line sắp đến hạn</span>
            ) : undefined
          }
          description="Theo dõi line sử dụng, duyệt bước vận hành và xử lý end-state / báo hư theo đúng tình trạng thực tế của tài sản."
          eyebrow="Phiếu tiếp nhận"
          title={request.request_code}
        />
        <dl className="grid max-w-4xl gap-6 sm:grid-cols-2 xl:grid-cols-3">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Mục đích</dt>
            <dd className="mt-1 text-sm font-medium text-slate-950">{request.purpose || "-"}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Dự án</dt>
            <dd className="mt-1 text-sm font-medium text-slate-950">{request.project_ref || "-"}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Địa điểm</dt>
            <dd className="mt-1 text-sm font-medium text-slate-950">{request.usage_location || "-"}</dd>
          </div>
        </dl>
        {canActOnApproval ? (
          <SummaryPanel className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-wrap gap-2">
              {isManagerMode ? (
                <Button disabled={isSaving || !canSubmit} onClick={() => runRpc("Đã gửi duyệt usage.", () => supabase.rpc("submit_asset_use_request", { p_expected_updated_at: request?.updated_at ?? null, p_note: note || null, p_use_request_id: useRequestId }))} type="button">Gửi duyệt</Button>
              ) : null}
              {isApprovalMode ? (
                <>
                  <Button disabled={isSaving || !canApprove} onClick={() => { approveRequest().catch((error: Error) => setErrorMessage(friendlyAssetUseDetailError(error.message))); }} type="button">Duyệt</Button>
                  <Button disabled={isSaving || !(canApprove || canRevisitApproved)} onClick={() => runRpc(canApprove ? "Đã trả về." : "Đã trả phiếu đã duyệt về cho QLTS chỉnh lại.", () => supabase.rpc(canApprove ? "act_on_asset_use_approval_step" : "revisit_asset_use_approval", { p_action: "RETURN", p_expected_updated_at: request?.updated_at ?? null, p_note: note || null, p_use_request_id: useRequestId }))} type="button" variant="outline">{canApprove ? "Trả về" : "Trả về sau duyệt"}</Button>
                  <Button disabled={isSaving || !(canApprove || canRevisitApproved)} onClick={() => runRpc(canApprove ? "Đã từ chối." : "Đã bác lại phiếu đã duyệt trước dispatch.", () => supabase.rpc(canApprove ? "act_on_asset_use_approval_step" : "revisit_asset_use_approval", { p_action: "REJECT", p_expected_updated_at: request?.updated_at ?? null, p_note: note || null, p_use_request_id: useRequestId }))} type="button" variant="danger">{canApprove ? "Từ chối" : "Từ chối sau duyệt"}</Button>
                </>
              ) : null}
            </div>
            <div className="w-full lg:max-w-md">
              <Field label="Ghi chú thao tác">
                <textarea className={`${controlClass} min-h-20`} onChange={(event) => setNote(event.target.value)} value={note} />
              </Field>
            </div>
          </SummaryPanel>
        ) : null}
      </div>

      {requestIsEditable ? (
        <SectionShell>
          <SectionHeader title="Chỉnh thông tin phiếu" />
          <div className="pt-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="mt-1 text-sm text-slate-600">QLTS còn được sửa hoặc xóa phiếu khi chưa phát sinh downstream ở bước sau.</p>
            </div>
            {canDeleteRequest ? (
              <Button
                disabled={isSaving}
                onClick={() => {
                  if (!window.confirm("Xóa phiếu sử dụng tài sản này? Thao tác chỉ áp dụng khi phiếu chưa có downstream.")) return;
                  runRpc("Đã xóa phiếu sử dụng tài sản.", () => supabase.rpc("delete_asset_use_request", {
                    p_expected_updated_at: request?.updated_at ?? null,
                    p_note: note || null,
                    p_use_request_id: useRequestId,
                  })).then(() => {
                    window.location.href = "/asset-use/requests";
                  });
                }}
                type="button"
                variant="danger"
              >
                Xóa phiếu
              </Button>
            ) : null}
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Field label="Công trình / dự án">
              <input className={controlClass} onChange={(event) => setRequestForm((current) => ({ ...current, project_ref: event.target.value }))} value={requestForm.project_ref} />
            </Field>
            <Field label="Địa điểm sử dụng">
              <input className={controlClass} onChange={(event) => setRequestForm((current) => ({ ...current, usage_location: event.target.value }))} value={requestForm.usage_location} />
            </Field>
            <Field label="Ghi chú">
              <textarea className={`${controlClass} min-h-24`} onChange={(event) => setRequestForm((current) => ({ ...current, notes: event.target.value }))} value={requestForm.notes} />
            </Field>
            <div className="md:col-span-3">
              <Field label="Mục đích sử dụng">
                <textarea className={`${controlClass} min-h-24`} onChange={(event) => setRequestForm((current) => ({ ...current, purpose: event.target.value }))} value={requestForm.purpose} />
              </Field>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button disabled={isSaving || !requestForm.purpose.trim()} onClick={() => { saveRequestHeader().catch((error: Error) => setErrorMessage(friendlyAssetUseDetailError(error.message))); }} type="button">
              Lưu thông tin phiếu
            </Button>
          </div>
          </div>
        </SectionShell>
      ) : null}

      <Notice message={errorMessage} tone="error" />
      <Notice message={successMessage} tone="success" />

      {requestIsEditable ? (
      <div ref={lineEditorRef}>
      <SectionShell>
        <SectionHeader title={editingLineId ? "Sửa line tài sản" : "Thêm tài sản vào phiếu"} />
        <div className="pt-4">
        <p className="mt-2 text-sm text-slate-600">
          Trong một phiếu chỉ nên thêm các tài sản cùng đơn vị quản lý tài sản. Nếu khác phạm vi, hãy tách phiếu khác.
        </p>
        {editingLineId ? (
          <div className="mt-3 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900">
            Bạn đang sửa line đã chọn ở phía dưới. Chỉnh xong nhớ bấm <span className="font-semibold">Lưu line</span>, không phải <span className="font-semibold">Lưu thông tin phiếu</span>.
          </div>
        ) : null}
        <form className="mt-4 grid gap-4 md:grid-cols-4" onSubmit={addLine}>
          <Field label="Tài sản"><Select disabled={!requestIsEditable} onChange={(value) => setLineForm((current) => ({ ...current, asset_id: value }))} options={assets} value={lineForm.asset_id} /></Field>
          <Field label="Bắt đầu dự kiến"><input className={controlClass} disabled={!requestIsEditable} onChange={(event) => setLineForm((current) => ({ ...current, planned_start_at: event.target.value }))} type="datetime-local" value={lineForm.planned_start_at} /></Field>
          <Field label="Kết thúc dự kiến"><input className={controlClass} disabled={!requestIsEditable} onChange={(event) => setLineForm((current) => ({ ...current, planned_end_at: event.target.value }))} type="datetime-local" value={lineForm.planned_end_at} /></Field>
          <Field label="Cách tính phí"><Select disabled={!requestIsEditable} includeBlank={false} onChange={(value) => setLineForm((current) => ({ ...current, charge_basis: value }))} options={chargeBasisOptions} value={lineForm.charge_basis} /></Field>
          <Field label="Đơn giá cơ bản"><input className={controlClass} disabled={!requestIsEditable} min="0" onChange={(event) => setLineForm((current) => ({ ...current, base_rate: event.target.value }))} type="number" value={lineForm.base_rate} /></Field>
          <div className="md:col-span-2"><Field label="Ghi chú line"><input className={controlClass} disabled={!requestIsEditable} onChange={(event) => setLineForm((current) => ({ ...current, notes: event.target.value }))} value={lineForm.notes} /></Field></div>
          <div className="flex flex-wrap gap-3">
              <Button disabled={isSaving || !requestIsEditable} type="submit">{editingLineId ? "Lưu line" : "Thêm line"}</Button>
            {editingLineId ? (
              <Button onClick={cancelLineEditor} type="button" variant="outline">Hủy sửa</Button>
            ) : null}
          </div>
        </form>
        </div>
      </SectionShell>
      </div>
      ) : null}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-950">Tài sản trong phiếu</h2>
          {singleLineHeaderSource ? (
            <div className="flex flex-wrap items-center gap-1">
              {singleLineHeaderAsset ? (
                <Link className={flatGhostButtonClass} href={`/admin/master-data/assets/${singleLineHeaderAsset.asset_id}`}>
                  Mở hồ sơ tài sản
                </Link>
              ) : null}
              {singleLineHeaderCanManageActiveLine ? (
                <button
                  className={singleLineHeaderPanel === "end_state" ? "inline-flex items-center rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-950" : flatGhostButtonClass}
                  onClick={() =>
                    setActiveLinePanels((current) => ({
                      ...current,
                      [singleLineHeaderLineId]:
                        current[singleLineHeaderLineId] === "end_state" ? null : "end_state",
                    }))
                  }
                  type="button"
                >
                  Kết thúc
                </button>
              ) : null}
              {singleLineHeaderCanReportIncident ? (
                <button
                  className={singleLineHeaderPanel === "incident" ? "inline-flex items-center rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-700" : flatDangerButtonClass}
                  onClick={() =>
                    setActiveLinePanels((current) => ({
                      ...current,
                      [singleLineHeaderLineId]:
                        current[singleLineHeaderLineId] === "incident" ? null : "incident",
                    }))
                  }
                  type="button"
                >
                  Báo hư
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {lines.length === 0 ? <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">Chưa có asset line.</p> : lines.map((line) => {
          const asset = assetById.get(line.asset_id);
          const stat = statsForLine(line, downtimes);
          const returnForm = returnForms[line.use_request_line_id] ?? { hold_until: datetimeLocalValue(24), next_handover_line_id: "", notes: "", return_location_text: "", return_mode: "RETURN_TO_YARD" };
          const incidentForm = incidentForms[line.use_request_line_id] ?? { fault_mode: "RUNNING_WITH_FAULT", notes: "", repair_team_id: repairTeams[0]?.value || "", symptoms: "" };
          const lineDowntimes = downtimes.filter((downtime) => downtime.use_request_line_id === line.use_request_line_id);
          const showManagerOperations = effectiveRole === "ASSET_MANAGER";
          const canDispatchLine = showManagerOperations && line.status === "APPROVED_WAITING_DISPATCH";
          const canManageActiveLine = showManagerOperations && ["IN_USE", "STANDBY_ON_SITE", "STOPPED_DOWN"].includes(line.status);
          const canResumeLine = showManagerOperations && line.status === "STOPPED_DOWN";
          const canReportIncident = showManagerOperations && ["IN_USE", "STANDBY_ON_SITE"].includes(line.status);
          const canEditDraftLine = requestIsEditable && ["DRAFT", "WAITING_ASSET_ACCOUNTING_APPROVAL"].includes(line.status);
          const showOperationalActions = canDispatchLine || canManageActiveLine || canResumeLine || canReportIncident || canEditDraftLine;
          const activeLinePanel = activeLinePanels[line.use_request_line_id] ?? null;
          return (
            <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4" key={line.use_request_line_id}>
              <div className="grid gap-4 md:grid-cols-4">
                <Info label="Line" value={`#${line.line_seq}`} />
                <Info label="Tài sản" value={asset ? `${asset.asset_code} - ${asset.asset_name}` : line.asset_id} />
                <Info label="Trạng thái" value={statusLabels[line.status] ?? line.status} />
                <Info label="Phí ước tính" value={formatMoney(line.estimated_charge)} />
                <Info label="Phí duyệt" value={formatMoney(line.approved_charge)} />
                <Info label="Bắt đầu dự kiến" value={formatDate(line.planned_start_at)} />
                <Info label="Kết thúc dự kiến" value={formatDate(line.planned_end_at)} />
                <Info label="Bắt đầu thực tế" value={formatDate(line.actual_start_at)} />
                <Info label="Kết thúc thực tế" value={formatDate(line.actual_end_at)} />
                <Info label="End-state gần nhất" value={line.return_mode ? (returnModeOptions.find((option) => option.value === line.return_mode)?.label ?? line.return_mode) : "-"} />
                <Info label="Vị trí sau kết thúc" value={line.return_location_text || "-"} />
                <Info label="Thời lượng dự kiến" value={`${stat.plannedHours.toFixed(2)} giờ`} />
                <Info label="Thời lượng thực tế" value={`${stat.actualHours.toFixed(2)} giờ`} />
                <Info label="Thời gian pause tính phí" value={`${stat.pauseHours.toFixed(2)} giờ`} />
                <Info label="Thời gian billable cơ bản" value={`${stat.billableHours.toFixed(2)} giờ`} />
              </div>

              <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-4">
                {canDispatchLine ? (
                  <Button
                    disabled={isSaving}
                    onClick={() => runRpc("Đã xuất tài sản đi sử dụng.", () => supabase.rpc("dispatch_asset_use_line", { p_notes: note || null, p_use_request_line_id: line.use_request_line_id }))}
                    size="sm"
                    type="button"
                  >
                    Xuất tài sản đi sử dụng
                  </Button>
                ) : null}
                {canResumeLine ? (
                  <Button
                    disabled={isSaving}
                    onClick={() => runRpc("Đã đóng downtime và cho tài sản chạy lại.", () => supabase.rpc("resume_asset_use_line", { p_notes: note || null, p_use_request_line_id: line.use_request_line_id }))}
                    size="sm"
                    type="button"
                  >
                    Máy đã chạy lại
                  </Button>
                ) : null}
                {canEditDraftLine ? (
                  <>
                    <Button disabled={isSaving} onClick={() => startEditingLine(line)} size="sm" type="button" variant="outline">Sửa line</Button>
                    <Button
                      disabled={isSaving}
                      onClick={() => {
                        if (!window.confirm(`Xóa line #${line.line_seq} khỏi phiếu này?`)) return;
                        runRpc("Đã xóa line tài sản.", () => supabase.rpc("delete_asset_use_request_line", { p_expected_updated_at: request?.updated_at ?? null, p_note: note || null, p_use_request_line_id: line.use_request_line_id }));
                      }}
                      size="sm"
                      type="button"
                      variant="danger"
                    >
                      Xóa line
                    </Button>
                  </>
                ) : null}
                {!singleLineHeaderSource && asset ? (
                  <Link href={`/admin/master-data/assets/${asset.asset_id}`}>
                    <Button size="sm" type="button" variant="outline">Mở hồ sơ tài sản</Button>
                  </Link>
                ) : null}
                {!showOperationalActions ? <p className="flex items-center text-sm text-slate-500">Role hiện tại chỉ xem line này, không có thao tác vận hành.</p> : null}
              </div>

              {showManagerOperations && (canManageActiveLine || canReportIncident) && !singleLineHeaderSource ? (
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div className="flex flex-wrap items-center justify-end gap-1">
                      {canManageActiveLine ? (
                        <button
                          className={activeLinePanel === "end_state" ? "inline-flex items-center rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-950" : flatGhostButtonClass}
                          onClick={() => setActiveLinePanels((current) => ({ ...current, [line.use_request_line_id]: current[line.use_request_line_id] === "end_state" ? null : "end_state" }))}
                          type="button"
                        >
                          Kết thúc
                        </button>
                      ) : null}
                      {canReportIncident ? (
                        <button
                          className={activeLinePanel === "incident" ? "inline-flex items-center rounded-md bg-red-50 px-3 py-2 text-sm font-medium text-red-700" : flatDangerButtonClass}
                          onClick={() => setActiveLinePanels((current) => ({ ...current, [line.use_request_line_id]: current[line.use_request_line_id] === "incident" ? null : "incident" }))}
                          type="button"
                        >
                          Báo hư
                        </button>
                      ) : null}
                  </div>
                </div>
              ) : null}

              {canManageActiveLine && activeLinePanel === "end_state" ? (
                <div className="space-y-4 border-t border-slate-200 pt-5">
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <h3 className="font-semibold text-slate-950">Kết thúc line sử dụng</h3>
                        <Button
                          className="lg:shrink-0"
                          disabled={isSaving}
                          onClick={() => {
                            if (returnForm.return_mode === "HOLD_ON_SITE" && !returnForm.hold_until) {
                              setErrorMessage("Giữ tại công trình cần nhập thời hạn giữ.");
                              return;
                          }
                          runRpc("Đã cập nhật end-state của line sử dụng.", () => supabase.rpc("complete_asset_use_line", {
                            p_hold_until: returnForm.return_mode === "HOLD_ON_SITE" ? toIso(returnForm.hold_until) : null,
                            p_next_handover_line_id: null,
                            p_notes: returnForm.notes || null,
                            p_return_location_text: returnForm.return_location_text || null,
                            p_return_location_type: returnForm.return_mode === "SEND_TO_REPAIR" ? "REPAIR" : returnForm.return_mode === "HOLD_ON_SITE" ? "SITE" : "YARD",
                            p_return_mode: returnForm.return_mode,
                            p_use_request_line_id: line.use_request_line_id,
                          }));
                          }}
                        size="sm"
                        type="button"
                      >
                        Kết thúc sử dụng
                      </Button>
                    </div>
                    <div className="mt-4 grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_minmax(0,1fr)]">
                      <Field label="Cách kết thúc">
                        <Select includeBlank={false} onChange={(value) => setReturnForms((current) => ({ ...current, [line.use_request_line_id]: { ...returnForm, return_mode: value } }))} options={returnModeOptions} value={returnForm.return_mode} />
                      </Field>
                      {returnForm.return_mode === "HOLD_ON_SITE" ? (
                        <Field label="Giữ đến">
                          <input className={controlClass} onChange={(event) => setReturnForms((current) => ({ ...current, [line.use_request_line_id]: { ...returnForm, hold_until: event.target.value } }))} type="datetime-local" value={returnForm.hold_until} />
                        </Field>
                      ) : (
                        <Field label={returnForm.return_mode === "SEND_TO_REPAIR" ? "Nơi tiếp nhận sửa chữa" : "Vị trí sau kết thúc"}>
                          <input className={controlClass} onChange={(event) => setReturnForms((current) => ({ ...current, [line.use_request_line_id]: { ...returnForm, return_location_text: event.target.value } }))} value={returnForm.return_location_text} />
                        </Field>
                      )}
                      <Field label="Ghi chú">
                        <input className={controlClass} onChange={(event) => setReturnForms((current) => ({ ...current, [line.use_request_line_id]: { ...returnForm, notes: event.target.value } }))} value={returnForm.notes} />
                      </Field>
                      {returnForm.return_mode === "HOLD_ON_SITE" ? (
                        <div className="xl:col-start-2 xl:col-end-4">
                          <Field label="Vị trí sau kết thúc">
                            <input className={controlClass} onChange={(event) => setReturnForms((current) => ({ ...current, [line.use_request_line_id]: { ...returnForm, return_location_text: event.target.value } }))} value={returnForm.return_location_text} />
                            <p className="mt-1 text-xs text-slate-500">{locationHintForMode(returnForm.return_mode, request.usage_location)}</p>
                          </Field>
                        </div>
                      ) : (
                        <div className="px-1 py-1 text-xs text-slate-500 xl:col-start-2 xl:col-end-4">
                          {locationHintForMode(returnForm.return_mode, request.usage_location)}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}

              {canReportIncident && activeLinePanel === "incident" ? (
                <div className="space-y-4 border-t border-slate-200 pt-5">
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <h3 className="font-semibold text-slate-950">Báo hư trong quá trình sử dụng</h3>
                      <Button
                        className="lg:shrink-0"
                        disabled={isSaving || !incidentForm.symptoms || !incidentForm.repair_team_id}
                        onClick={() => runRpc("Đã tạo repair incident từ usage line.", () => supabase.rpc("report_asset_usage_incident", { p_assigned_repair_team_id: incidentForm.repair_team_id, p_fault_mode: incidentForm.fault_mode, p_notes: incidentForm.notes || null, p_symptoms: incidentForm.symptoms, p_use_request_line_id: line.use_request_line_id }))}
                        size="sm"
                        type="button"
                        variant="danger"
                      >
                        Báo hư trong sử dụng
                      </Button>
                    </div>
                    <div className="mt-4 grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_minmax(0,1fr)]">
                      <Field label="Tình trạng">
                        <Select includeBlank={false} onChange={(value) => setIncidentForms((current) => ({ ...current, [line.use_request_line_id]: { ...incidentForm, fault_mode: value } }))} options={[{ label: "Vẫn chạy được", value: "RUNNING_WITH_FAULT" }, { label: "Dừng máy", value: "STOPPED_DOWN" }]} value={incidentForm.fault_mode} />
                      </Field>
                      <Field label="Đội sửa chữa phụ trách">
                        <Select includeBlank={false} onChange={(value) => setIncidentForms((current) => ({ ...current, [line.use_request_line_id]: { ...incidentForm, repair_team_id: value } }))} options={repairTeams} value={incidentForm.repair_team_id} />
                      </Field>
                      <Field label="Triệu chứng">
                        <input className={controlClass} onChange={(event) => setIncidentForms((current) => ({ ...current, [line.use_request_line_id]: { ...incidentForm, symptoms: event.target.value } }))} value={incidentForm.symptoms} />
                      </Field>
                      <Field label="Ghi chú">
                        <input className={controlClass} onChange={(event) => setIncidentForms((current) => ({ ...current, [line.use_request_line_id]: { ...incidentForm, notes: event.target.value } }))} value={incidentForm.notes} />
                      </Field>
                    </div>
                  </div>
                </div>
              ) : null}
              <div className="border-t border-slate-200 pt-4 text-sm text-slate-700">
                <p className="font-semibold text-slate-800">Downtime / sửa chữa liên kết</p>
                {lineDowntimes.length === 0 ? <p className="mt-2 text-slate-500">Chưa có downtime.</p> : lineDowntimes.map((downtime) => {
                  const repair = repairs.find((item) => item.repair_id === downtime.repair_request_id);
                  return (
                    <p className="mt-2" key={`${downtime.use_request_line_id}-${downtime.started_at}`}>
                      {downtime.fault_mode} · pause billable: {downtime.is_billable_pause ? "Có" : "Không"} · {formatDate(downtime.started_at)}
                      {repair ? <Link className="ml-3 font-semibold text-teal-700" href={`/repair/requests/${repair.repair_id}`}>Mở {repair.repair_code}</Link> : null}
                    </p>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-medium text-slate-950">{value}</p>
    </div>
  );
}
