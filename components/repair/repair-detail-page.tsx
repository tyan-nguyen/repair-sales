"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRoleOverride, useUserRoles } from "@/components/layout/user-role-context";
import { AssetComponentInstallPanel } from "@/components/repair/asset-component-install-panel";
import { OldPartRecoveryPanel } from "@/components/repair/old-part-recovery-panel";
import { QrScannerButton } from "@/components/shared/qr-scanner-button";
import { Button } from "@/components/ui/button";
import { PageHeader, SectionHeader, SummaryPanel } from "@/components/ui/page-header";
import { SectionShell, SegmentedTabs } from "@/components/ui/section-shell";
import { StatusBadge } from "@/components/ui/status-badge";
import { Field, MenuAction, MenuFlyout, Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
import { isAssetInScope } from "@/lib/assets/asset-scope";
import { canonicalizeManualItemName, findManualItemSuggestions, isManualItemNameAllowed, normalizeManualItemInput } from "@/lib/items/manual-item-match";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { formatMoney, formatQty, Option, rowOptions } from "@/lib/vertical-slice/options";

type RepairDetailPageProps = {
  repairId: string;
};

type RepairRow = {
  accepted_at: string | null;
  asset_id: string;
  assigned_repair_team_id: string | null;
  attachment_note: string | null;
  breakdown_location: string | null;
  can_still_run: boolean;
  company_id: string;
  current_km: number | null;
  notes: string | null;
  repair_code: string;
  repair_id: string;
  reported_at: string;
  status: string;
  symptoms: string;
  urgency: string;
};

type AssetRow = {
  asset_code: string;
  asset_id: string;
  asset_name: string;
  asset_type: string | null;
  current_status: string;
  default_warehouse_id?: string | null;
  department_id?: string | null;
  plate_no: string | null;
};

type WarehouseMetaRow = {
  company_id?: string | null;
  department_id?: string | null;
  warehouse_purpose?: "NORMAL_MATERIALS" | "REPAIR_PARTS" | null;
  warehouse_code: string;
  warehouse_id: string;
  warehouse_name: string;
};

type RepairIssueRow = {
  assigned_repair_team_id: string | null;
  assigned_technician_id: string | null;
  issue_seq: number;
  notes: string | null;
  priority: string;
  repair_id: string;
  repair_issue_id: string;
  reported_symptom_detail: string | null;
  status: string;
  title: string;
};

type IssueDiagnosisRow = {
  can_run: boolean;
  diagnosed_at: string;
  diagnosis_id: string;
  diagnosis_seq: number;
  estimated_downtime: string | null;
  fault_group: string | null;
  is_current: boolean;
  need_deeper_inspection: boolean;
  need_stop_asset: boolean;
  notes: string | null;
  preliminary_cause: string | null;
  repair_issue_id: string;
  severity: string | null;
};

type IssuePlanRow = {
  estimated_cost: number;
  estimated_downtime: string | null;
  execution_mode: string | null;
  is_selected: boolean;
  need_cost: boolean;
  need_parts: boolean;
  need_service: boolean;
  notes: string | null;
  plan_id: string;
  plan_seq: number;
  plan_type: string | null;
  repair_issue_id: string;
};

type PartRow = {
  item_id: string | null;
  location_id: string | null;
  manual_item_name?: string | null;
  normalized_requested_name?: string | null;
  pending_catalog_match?: boolean | null;
  plan_id: string | null;
  qty_issued: number;
  qty_requested: number;
  qty_reserved: number;
  repair_issue_id: string | null;
  repair_part_request_id: string;
  request_note: string | null;
  status: string;
  warehouse_id: string | null;
};

type PartDraftRow = {
  draft_id: string;
  item_id: string;
  manual_item_name: string;
  qty_requested: string;
  request_note: string;
};

type PartSourceDraft = {
  issue_qty: string;
  location_id: string;
  location_qr: string;
  warehouse_id: string;
};

type CostRow = {
  amount_estimated: number;
  cost_request_code: string;
  cost_request_id: string;
  cost_type_code: string;
  estimated_amount?: number;
  repair_issue_id: string | null;
  status: string;
};

type WorkLogRow = {
  created_at: string;
  event_at: string;
  event_type: "STARTED" | "PAUSED" | "RESUMED" | "COMPLETED";
  notes: string | null;
  plan_id: string;
  repair_issue_id: string;
  work_log_id: string;
};

type TransportEventRow = {
  amount_estimated: number;
  created_at: string;
  event_at: string;
  event_type: "INITIAL_RESCUE" | "MOVE_INTERNAL" | "TRANSFER_OUTSIDE" | "RETURN_FROM_OUTSIDE" | "OTHER";
  notes: string | null;
  plan_id: string;
  repair_issue_id: string;
  status: "PLANNED" | "IN_PROGRESS" | "DONE" | "CANCELLED";
  transport_event_id: string;
  vendor_id: string | null;
};

type IssueTransactionRow = {
  extended_cost: number;
  item_id: string;
  qty: number;
  ref_doc_id: string;
  txn_id: string;
};

type StockBalanceRow = {
  item_id: string;
  location_id: string | null;
  qty_available?: number | null;
  qty_on_hand?: number | null;
  qty_reserved?: number | null;
  warehouse_id: string | null;
};

type ItemCatalogRow = {
  item_code: string;
  item_id: string;
  item_name: string;
  manage_method: "QUANTITY" | "SERIAL" | "SERVICE";
};

type SerialUnitRow = {
  item_id: string;
  location_id: string | null;
  qr_code: string | null;
  serial_no: string | null;
  serial_unit_id: string;
  status: string;
  warehouse_id: string | null;
};

type RepairPartIssueEventRow = {
  company_id: string;
  issued_at: string;
  issued_by: string | null;
  item_id: string;
  location_id: string | null;
  notes: string | null;
  qty_issued: number;
  receiver_name: string | null;
  repair_part_issue_event_id: string;
  repair_part_request_id: string;
  stock_txn_id: string | null;
  warehouse_id: string | null;
};

type RepairPartIssueEventUnitRow = {
  repair_part_issue_event_id: string;
  repair_part_issue_event_unit_id: string;
  serial_unit_id: string;
  stock_txn_id: string | null;
};

type RepairPartUsageEventRow = {
  asset_id: string | null;
  company_id: string;
  confirmed_at: string;
  confirmed_by: string | null;
  item_id: string;
  notes: string | null;
  qty_confirmed: number;
  repair_id: string;
  repair_issue_id: string | null;
  repair_part_issue_event_id: string | null;
  repair_part_request_id: string;
  repair_part_usage_event_id: string;
  usage_status: "CONFIRMED_USED" | "PARTIAL_USED" | "NOT_USED_RETURN" | "REMOVED_FROM_ASSET" | "SCRAPPED";
};

type RepairPartUsageEventUnitRow = {
  qr_code: string | null;
  repair_part_issue_event_unit_id: string | null;
  repair_part_usage_event_id: string;
  repair_part_usage_event_unit_id: string;
  serial_no: string | null;
  serial_unit_id: string;
};

type UsageDraftRow = {
  notes: string;
  qty_confirmed: string;
  scanned_serial_unit_ids: string[];
};

type RepairTeamMemberRow = {
  full_name?: string | null;
  member_role: string;
  repair_team_id: string;
  specialty: string | null;
  user_id: string;
  user_profiles?: {
    email_login: string;
    full_name: string | null;
  } | Array<{
    email_login: string;
    full_name: string | null;
  }> | null;
};

type UserRoleRow = {
  role_code: string;
};

const planTypeOptions: Option[] = [
  { label: "Sửa phục hồi", value: "REPAIR_RESTORE" },
  { label: "Thay mới", value: "REPLACE_NEW" },
  { label: "Sửa phục hồi + thay mới", value: "REPAIR_RESTORE_AND_REPLACE_NEW" },
  { label: "Theo dõi thêm", value: "MONITOR" },
  { label: "Không sửa", value: "NO_REPAIR" },
];

const executionModeOptions: Option[] = [
  { label: "Nội bộ", value: "INTERNAL" },
  { label: "Thuê ngoài", value: "OUTSIDE" },
];

const downtimeUnitOptions: Option[] = [
  { label: "Giờ", value: "giờ" },
  { label: "Ngày", value: "ngày" },
  { label: "Ca", value: "ca" },
  { label: "Tuần", value: "tuần" },
];

const transportEventOptions: Option[] = [
  { label: "Cứu hộ ban đầu", value: "INITIAL_RESCUE" },
  { label: "Chuyển nội bộ", value: "MOVE_INTERNAL" },
  { label: "Chuyển ra ngoài", value: "TRANSFER_OUTSIDE" },
  { label: "Nhận về", value: "RETURN_FROM_OUTSIDE" },
  { label: "Khác", value: "OTHER" },
];

const transportStatusOptions: Option[] = [
  { label: "Kế hoạch", value: "PLANNED" },
  { label: "Đang đi", value: "IN_PROGRESS" },
  { label: "Hoàn tất", value: "DONE" },
  { label: "Đã hủy", value: "CANCELLED" },
];

const emptyDiagnosisForm = {
  can_run: true,
  estimated_downtime_unit: "giờ",
  estimated_downtime_value: "",
  fault_group: "",
  need_deeper_inspection: false,
  need_stop_asset: false,
  notes: "",
  preliminary_cause: "",
  severity: "",
};

const emptyPlanForm = {
  estimated_cost: "0",
  estimated_downtime: "",
  execution_mode: "INTERNAL",
  need_cost: false,
  need_parts: true,
  need_service: false,
  notes: "",
  plan_type: "REPAIR_RESTORE",
  work_detail: "",
  work_title: "",
};

const emptyTransportForm = {
  amount_estimated: "0",
  event_at: "",
  event_type: "INITIAL_RESCUE",
  notes: "",
  status: "PLANNED",
  vendor_id: "",
};

const PLAN_TITLE_SENTINEL = "[[WORK_TITLE]]";
const PLAN_WORK_LOGS_SENTINEL = "[[WORK_LOGS]]";

function parsePlanContent(notes: string | null | undefined) {
  const raw = (notes ?? "").split(PLAN_WORK_LOGS_SENTINEL)[0].trim();
  if (!raw) {
    return { detail: "", title: "" };
  }

  const [firstLine, ...rest] = raw.split("\n");
  if (firstLine.startsWith(`${PLAN_TITLE_SENTINEL} `)) {
    return {
      detail: rest.join("\n").trim(),
      title: firstLine.replace(`${PLAN_TITLE_SENTINEL} `, "").trim(),
    };
  }

  return {
    detail: raw,
    title: "",
  };
}

function serializePlanContent(workTitle: string, workDetail: string) {
  const normalizedTitle = workTitle.trim();
  const normalizedDetail = workDetail.trim();

  if (normalizedTitle && normalizedDetail) {
    return `${PLAN_TITLE_SENTINEL} ${normalizedTitle}\n${normalizedDetail}`;
  }

  if (normalizedTitle) {
    return `${PLAN_TITLE_SENTINEL} ${normalizedTitle}`;
  }

  return normalizedDetail;
}

function createPartDraftRow(itemId = ""): PartDraftRow {
  return {
    draft_id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    item_id: itemId,
    manual_item_name: "",
    qty_requested: "1",
    request_note: "",
  };
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "Chưa có";
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    CANCELLED: "Đã hủy",
    COMPLETED: "Hoàn tất",
    DIAGNOSING: "Đang chẩn đoán",
    IN_PROGRESS: "Đang thực hiện",
    NEW: "Mới tạo",
    READY_FOR_EXECUTION: "Sẵn sàng thực hiện",
    WAITING_ACCEPTANCE: "Chờ tiếp nhận",
    WAITING_FINAL_ACCEPTANCE: "Chờ nghiệm thu",
    WAITING_MANAGER_CONFIRM: "Chờ quản lý xác nhận",
    WAITING_PARTS: "Chờ vật tư",
    WAITING_PARTS_OR_COST: "Chờ vật tư/chi phí",
    WAITING_PLAN: "Chờ phương án",
  };
  return labels[status] ?? status;
}

const urgencyLabels: Record<string, string> = {
  HIGH: "Cao",
  LOW: "Thấp",
  NORMAL: "Bình thường",
  URGENT: "Khẩn",
};

const assetStatusLabels: Record<string, string> = {
  ACTIVE_AGAIN: "Đã hoạt động lại",
  IN_USE: "Đang sử dụng",
  IN_USE_WITH_FAULT: "Đang dùng nhưng có lỗi",
  NORMAL: "Bình thường",
  STANDBY_ON_SITE: "Giữ tại công trình",
  STOPPED: "Ngừng hoạt động",
  STOPPED_DOWN: "Dừng máy",
  UNDER_REPAIR: "Đang sửa chữa",
  WAITING_ACCEPTANCE: "Chờ nghiệm thu",
  WAITING_CHECK: "Chờ kiểm tra",
};

function labelUrgency(value: string) {
  return urgencyLabels[value] ?? value;
}

function labelAssetStatus(value: string | null | undefined) {
  if (!value) return "Chưa có";
  return assetStatusLabels[value] ?? value;
}

function RepairPartLookup({
  disabled,
  onChange,
  options,
  value,
}: {
  disabled?: boolean;
  onChange: (patch: Partial<PartDraftRow>) => void;
  options: Option[];
  value: PartDraftRow;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedOption = useMemo(
    () => options.find((option) => option.value === value.item_id) ?? null,
    [options, value.item_id],
  );
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const optionRows = useMemo(
    () => options.map((option) => ({ itemId: option.value, label: option.label })),
    [options],
  );
  const suggestions = useMemo(
    () => findManualItemSuggestions(query || value.manual_item_name || selectedOption?.label || "", optionRows),
    [optionRows, query, selectedOption?.label, value.manual_item_name],
  );
  const normalizedQuery = normalizeManualItemInput(query);
  const exactMatch = suggestions.find((suggestion) => suggestion.normalizedLabel === normalizedQuery) ?? null;
  const canCreateManual = isManualItemNameAllowed(query) && !exactMatch;

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  const displayValue = selectedOption?.label ?? value.manual_item_name;

  return (
    <div className="relative" ref={containerRef}>
      <input
        className={controlClass}
        disabled={disabled}
        onChange={(event) => {
          const nextValue = event.target.value;
          setQuery(nextValue);
          setIsOpen(true);
          onChange({
            item_id: "",
            manual_item_name: nextValue,
          });
        }}
        onFocus={() => {
          setQuery(displayValue ?? "");
          setIsOpen(true);
        }}
        placeholder="Tìm vật tư hoặc nhập tên mới"
        value={isOpen ? query : displayValue}
      />
      {isOpen ? (
        <div className="absolute left-0 top-full z-30 mt-2 w-full rounded-2xl border border-slate-200 bg-white py-2 shadow-[var(--shadow-card)]">
          {suggestions.length > 0 ? (
            <>
              {suggestions.map((suggestion) => (
                <button
                  className={`block w-full px-3 py-2 text-left text-sm transition hover:bg-slate-50 ${
                    suggestion.itemId === value.item_id ? "bg-slate-50 font-semibold text-slate-950" : "text-slate-700"
                  }`}
                  key={suggestion.itemId}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    const nextOption = options.find((option) => option.value === suggestion.itemId) ?? null;
                    onChange({
                      item_id: suggestion.itemId,
                      manual_item_name: "",
                    });
                    setQuery(nextOption?.label ?? "");
                    setIsOpen(false);
                  }}
                  type="button"
                >
                  {suggestion.label}
                </button>
              ))}
              {query.trim() && !exactMatch ? (
                <div className="border-t border-slate-100 px-3 py-2">
                  <p className="text-xs text-amber-700">Có vật tư gần giống. Ưu tiên chọn lại trước khi tạo dòng mới.</p>
                </div>
              ) : null}
            </>
          ) : null}
          {query.trim() ? (
            <div className="border-t border-slate-100 px-3 py-2">
              {canCreateManual ? (
                <button
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-left text-sm font-medium text-slate-900 transition hover:bg-slate-50"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    const canonicalName = canonicalizeManualItemName(query);
                    onChange({
                      item_id: "",
                      manual_item_name: canonicalName,
                    });
                    setQuery(canonicalName);
                    setIsOpen(false);
                  }}
                  type="button"
                >
                  Tạo dòng mới: “{canonicalizeManualItemName(query)}”
                </button>
              ) : (
                <p className="text-xs text-slate-500">Tên mới phải có ít nhất 3 ký tự, có chữ cái và không trùng gần đúng với vật tư đã có.</p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function labelPlanType(value: string | null | undefined) {
  if (!value) return "Phương án";
  return planTypeOptions.find((option) => option.value === value)?.label ?? value;
}

function labelExecutionMode(value: string | null | undefined) {
  if (!value) return "Chưa chọn";
  return executionModeOptions.find((option) => option.value === value)?.label ?? value;
}

function labelRepairPartRow(part: PartRow, itemLabels: Record<string, string>) {
  if (part.item_id) return itemLabels[part.item_id] ?? "Vật tư danh mục";
  return part.manual_item_name?.trim() || "Dòng tay chờ KTMH chuẩn hóa";
}

function composeDowntimeText(value: string, unit: string) {
  const normalizedValue = value.trim();
  const normalizedUnit = unit.trim();
  if (!normalizedValue) return null;
  return normalizedUnit ? `${normalizedValue} ${normalizedUnit}` : normalizedValue;
}

const urgencyOptions: Option[] = [
  { label: "Bình thường", value: "NORMAL" },
  { label: "Cao", value: "HIGH" },
  { label: "Khẩn", value: "URGENT" },
  { label: "Thấp", value: "LOW" },
];

type RepairStep = "accept" | "issues" | "diagnosis" | "plan" | "materials" | "execute";

const repairSteps: Array<{ description: string; label: string; value: RepairStep }> = [
  { description: "Điều phối đội", label: "1. Tiếp nhận", value: "accept" },
  { description: "Điều phối + phân công", label: "2. Tách lỗi", value: "issues" },
  { description: "Kỹ thuật phụ trách", label: "3. Chẩn đoán", value: "diagnosis" },
  { description: "Kỹ thuật phụ trách", label: "4. Phương án", value: "plan" },
  { description: "Kỹ thuật + thủ kho", label: "5. Vật tư/chi phí", value: "materials" },
  { description: "Kỹ thuật + điều phối", label: "6. Thực hiện", value: "execute" },
];

function friendlyRepairError(message: string) {
  const normalized = message.toLowerCase();

  if (normalized.includes("insufficient") || normalized.includes("not enough") || normalized.includes("available")) {
    return "Số lượng giữ vượt quá tồn khả dụng hiện tại. Vui lòng kiểm tra lại kho, vị trí hoặc số lượng cần giữ.";
  }

  if (normalized.includes("reservation") && normalized.includes("not found")) {
    return "Chưa có lượng giữ vật tư hợp lệ để xuất. Hãy giữ vật tư trước khi xuất kho cho sửa chữa.";
  }

  if (normalized.includes("permission") || normalized.includes("not allowed")) {
    return "Tài khoản hiện tại chưa có quyền thực hiện thao tác này trên phiếu sửa chữa.";
  }

  return message;
}

export function RepairDetailPage({ repairId }: RepairDetailPageProps) {
  const searchParams = useSearchParams();
  const initialIssueId = searchParams.get("issue_id");
  const initialStepParam = searchParams.get("step");
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const { actualScopeRows } = useRoleOverride();
  const effectiveRoles = useUserRoles();
  const [repair, setRepair] = useState<RepairRow | null>(null);
  const [asset, setAsset] = useState<AssetRow | null>(null);
  const [issues, setIssues] = useState<RepairIssueRow[]>([]);
  const [diagnoses, setDiagnoses] = useState<IssueDiagnosisRow[]>([]);
  const [plans, setPlans] = useState<IssuePlanRow[]>([]);
  const [parts, setParts] = useState<PartRow[]>([]);
  const [costRequests, setCostRequests] = useState<CostRow[]>([]);
  const [workLogs, setWorkLogs] = useState<WorkLogRow[]>([]);
  const [transportEvents, setTransportEvents] = useState<TransportEventRow[]>([]);
  const [issueTransactions, setIssueTransactions] = useState<IssueTransactionRow[]>([]);
  const [stockBalances, setStockBalances] = useState<StockBalanceRow[]>([]);
  const [items, setItems] = useState<Option[]>([]);
  const [itemCatalog, setItemCatalog] = useState<ItemCatalogRow[]>([]);
  const [serialUnits, setSerialUnits] = useState<SerialUnitRow[]>([]);
  const [partIssueEvents, setPartIssueEvents] = useState<RepairPartIssueEventRow[]>([]);
  const [partIssueEventUnits, setPartIssueEventUnits] = useState<RepairPartIssueEventUnitRow[]>([]);
  const [partUsageEvents, setPartUsageEvents] = useState<RepairPartUsageEventRow[]>([]);
  const [partUsageEventUnits, setPartUsageEventUnits] = useState<RepairPartUsageEventUnitRow[]>([]);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [warehouseCatalog, setWarehouseCatalog] = useState<WarehouseMetaRow[]>([]);
  const [locations, setLocations] = useState<(Option & { qrCode: string; warehouseId: string })[]>([]);
  const [costTypes, setCostTypes] = useState<Option[]>([]);
  const [vendors, setVendors] = useState<Option[]>([]);
  const [repairTeams, setRepairTeams] = useState<Option[]>([]);
  const [teamMembers, setTeamMembers] = useState<RepairTeamMemberRow[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const repairScopedDepartmentIds = useMemo(() => {
    if (effectiveRoles.includes("ADMIN") || effectiveRoles.includes("REPAIR_COORDINATOR") || effectiveRoles.includes("REPAIR_TECH")) {
      return null;
    }
    const scopedRows = actualScopeRows.filter((row) => ["ASSET_MANAGER", "WAREHOUSE_KEEPER"].includes(row.role_code));
    const departmentIds = Array.from(new Set(scopedRows.map((row) => row.department_id).filter(Boolean))) as string[];
    return departmentIds.length > 0 ? departmentIds : [];
  }, [actualScopeRows, effectiveRoles]);
  const repairScopedWarehouseIds = useMemo(() => {
    if (effectiveRoles.includes("ADMIN") || effectiveRoles.includes("REPAIR_COORDINATOR") || effectiveRoles.includes("REPAIR_TECH")) {
      return null;
    }
    const scopedRows = actualScopeRows.filter((row) => row.role_code === "WAREHOUSE_KEEPER");
    const warehouseIds = Array.from(new Set(scopedRows.map((row) => row.warehouse_id).filter(Boolean))) as string[];
    return warehouseIds.length > 0 ? warehouseIds : [];
  }, [actualScopeRows, effectiveRoles]);
  const repairPartsWarehouseByCompany = useMemo(() => {
    const map = new Map<string, WarehouseMetaRow>();
    warehouseCatalog.forEach((row) => {
      const companyId = String(row.company_id ?? "");
      if (row.warehouse_purpose === "REPAIR_PARTS" && companyId && !map.has(companyId)) {
        map.set(companyId, row);
      }
    });
    return map;
  }, [warehouseCatalog]);
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [acceptForm, setAcceptForm] = useState({ condition: "NORMAL", notes: "", rating: "5" });
  const [currentUserRepairTeamIds, setCurrentUserRepairTeamIds] = useState<string[]>([]);
  const [itemLabels, setItemLabels] = useState<Record<string, string>>({});
  const [issueForm, setIssueForm] = useState({ assigned_technician_id: "", notes: "", priority: "NORMAL", reported_symptom_detail: "", title: "" });
  const [issueDrafts, setIssueDrafts] = useState<Record<string, { assigned_technician_id: string; notes: string; priority: string; reported_symptom_detail: string; title: string }>>({});
  const [diagnosisForms, setDiagnosisForms] = useState<Record<string, typeof emptyDiagnosisForm>>({});
  const [planForms, setPlanForms] = useState<Record<string, typeof emptyPlanForm>>({});
  const [partForms, setPartForms] = useState<Record<string, PartDraftRow[]>>({});
  const [sourceDrafts, setSourceDrafts] = useState<Record<string, PartSourceDraft>>({});
  const [costForms, setCostForms] = useState<Record<string, { amount_estimated: string; cost_type_code: string; notes: string; vendor_id: string }>>({});
  const [transportForms, setTransportForms] = useState<Record<string, typeof emptyTransportForm>>({});
  const [usageDrafts, setUsageDrafts] = useState<Record<string, UsageDraftRow>>({});
  const [openDiagnosisComposerByIssue, setOpenDiagnosisComposerByIssue] = useState<Record<string, boolean>>({});
  const [openDiagnosisHistoryByIssue, setOpenDiagnosisHistoryByIssue] = useState<Record<string, boolean>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState<RepairStep>(() => {
    if (initialStepParam && repairSteps.some((step) => step.value === initialStepParam)) {
      return initialStepParam as RepairStep;
    }
    return "accept";
  });
  const [isProblemOverviewOpen, setIsProblemOverviewOpen] = useState(true);
  const [expandedIssueId, setExpandedIssueId] = useState<string | null>(initialIssueId);
  const [issueActionMenuId, setIssueActionMenuId] = useState<string | null>(null);
  const [openWarehouseActionId, setOpenWarehouseActionId] = useState<string | null>(null);
  const [showAddIssueForm, setShowAddIssueForm] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const createEmptyPartForm = (preferredItemId = "") => [createPartDraftRow(preferredItemId)];
  const createEmptyCostForm = () => ({ amount_estimated: "0", cost_type_code: costTypes[0]?.value || "", notes: "", vendor_id: "" });

  const activeRoleCodes = effectiveRoles.length > 0 ? effectiveRoles : userRoles;
  const hasAccepted = Boolean(repair?.accepted_at) || (repair ? !["NEW", "WAITING_ACCEPTANCE"].includes(repair.status) : false);
  const isAdmin = activeRoleCodes.includes("ADMIN");
  const isAssetAccountant = activeRoleCodes.includes("ASSET_ACCOUNTANT");
  const isRepairCoordinator = activeRoleCodes.includes("REPAIR_COORDINATOR");
  const isRepairManager = activeRoleCodes.includes("REPAIR_MANAGER");
  const isRepairTech = activeRoleCodes.includes("REPAIR_TECH");
  const isWarehouseKeeper = activeRoleCodes.includes("WAREHOUSE_KEEPER");
  const canCoordinateRepair = Boolean(isAdmin || isRepairManager || (isRepairCoordinator && repair?.assigned_repair_team_id && currentUserRepairTeamIds.includes(repair.assigned_repair_team_id)));
  const canHandleStock = isAdmin || isWarehouseKeeper;
  const canManageRepairCosts = isAdmin || canCoordinateRepair || isAssetAccountant;
  const roleMode = isAdmin ? "admin" : canHandleStock ? "warehouse" : canCoordinateRepair ? "coordinator" : isAssetAccountant ? "accountant" : isRepairTech ? "tech" : "viewer";
  const isWarehouseOnly = roleMode === "warehouse";
  const isTechOnly = roleMode === "tech";
  const stepPanelTitle =
    roleMode === "warehouse"
      ? "Vật tư và khoản chi"
      : roleMode === "tech"
        ? "Phần việc kỹ thuật"
        : roleMode === "coordinator" || roleMode === "accountant"
          ? "Điều phối và phân công"
          : roleMode === "admin"
            ? "Quy trình xử lý"
            : "Theo dõi hồ sơ";
  const visibleSteps = useMemo(() => {
    if (isAdmin) return repairSteps;
    if (isWarehouseKeeper) return repairSteps.filter((step) => step.value === "materials");
    if (isRepairTech) return repairSteps.filter((step) => ["diagnosis", "plan", "materials", "execute"].includes(step.value));
    if (canCoordinateRepair) return repairSteps.filter((step) => ["accept", "issues", "materials", "execute"].includes(step.value));
    if (isAssetAccountant) return repairSteps.filter((step) => ["materials", "execute"].includes(step.value));
    return [] as typeof repairSteps;
  }, [canCoordinateRepair, isAdmin, isAssetAccountant, isRepairTech, isWarehouseKeeper]);
  const visibleIssues = issues.filter(canViewIssue);
  const visibleIssueCount = visibleIssues.length;
  const completedIssueCount = issues.filter((issue) => issue.status === "COMPLETED").length;
  const openIssueCount = Math.max(issues.length - completedIssueCount, 0);
  const allIssuesCompleted = issues.length > 0 && openIssueCount === 0;
  const isRepairCompleted = repair?.status === "COMPLETED";
  const canCloseRepairRequest = canCoordinateRepair;
  const isAssetManager = activeRoleCodes.includes("ASSET_MANAGER");
  const isWaitingFinalAcceptance = repair?.status === "WAITING_FINAL_ACCEPTANCE";
  const repairReportedBy = repair ? String((repair as Record<string, unknown>).reported_by ?? "") : "";
  const canAcceptHandover = Boolean(isAdmin || isAssetManager || (currentUserId && repairReportedBy === currentUserId));
  const showLaborLog = false;
  const waitingDiagnosisCount = issues.filter((issue) => canViewIssue(issue) && issueDiagnoses(issue.repair_issue_id).length === 0).length;
  const waitingPlanCount = issues.filter((issue) => canViewIssue(issue) && issueDiagnoses(issue.repair_issue_id).length > 0 && issuePlans(issue.repair_issue_id).length === 0).length;
  const totalPartRequests = issues.filter(canViewIssue).reduce((total, issue) => total + issueParts(issue.repair_issue_id).length, 0);
  const totalCostRequests = issues.filter(canViewIssue).reduce((total, issue) => total + issueCosts(issue.repair_issue_id).length, 0);
  const summaryCards =
    roleMode === "warehouse"
      ? [
          { label: "Trạng thái phiếu sửa", value: statusLabel(repair?.status || "") },
          { label: "Nhu cầu vật tư", value: String(totalPartRequests) },
          { label: "Khoản chi mới", value: String(totalCostRequests) },
        ]
      : roleMode === "tech"
        ? [
            { label: "Hạng mục được giao", value: String(visibleIssueCount) },
            { label: "Chờ chẩn đoán", value: String(waitingDiagnosisCount) },
            { label: "Chờ phương án", value: String(waitingPlanCount) },
          ]
        : roleMode === "coordinator"
          ? [
              { label: "Trạng thái phiếu sửa", value: statusLabel(repair?.status || "") },
              { label: "Hạng mục lỗi nhìn thấy", value: String(visibleIssueCount) },
              { label: "Chờ tiếp nhận / tách lỗi", value: hasAccepted ? "Đã tiếp nhận" : "Chờ tiếp nhận" },
            ]
          : [
              { label: "Trạng thái phiếu sửa", value: statusLabel(repair?.status || "") },
              { label: "Hạng mục lỗi nhìn thấy", value: String(visibleIssueCount) },
              { label: "Đang chờ chẩn đoán", value: String(waitingDiagnosisCount) },
              { label: "Đang chờ phương án", value: String(waitingPlanCount) },
            ];

  function issueDiagnoses(issueId: string) {
    return diagnoses.filter((row) => row.repair_issue_id === issueId);
  }

  function currentDiagnosisForIssue(issueId: string) {
    const rows = issueDiagnoses(issueId);
    return rows.find((row) => row.is_current) ?? rows[0] ?? null;
  }

  function diagnosisHeadline(diagnosis: IssueDiagnosisRow | null) {
    if (!diagnosis) return "Chưa có chẩn đoán";
    return diagnosis.preliminary_cause || diagnosis.fault_group || diagnosis.notes || `Chẩn đoán #${diagnosis.diagnosis_seq}`;
  }

  function diagnosisCompactSummary(issueId: string) {
    const diagnosisRows = issueDiagnoses(issueId);
    const diagnosis = currentDiagnosisForIssue(issueId);
    if (!diagnosis) return "Chưa có";
    const flags = [
      diagnosis.can_run ? "Còn chạy" : "Không chạy",
      diagnosis.need_stop_asset ? "Dừng xe" : null,
      diagnosis.estimated_downtime ? diagnosis.estimated_downtime : null,
    ].filter(Boolean);
    return `${diagnosisHeadline(diagnosis)}${flags.length > 0 ? ` · ${flags.join(" · ")}` : ""}${diagnosisRows.length > 1 ? ` · ${diagnosisRows.length} chẩn đoán` : ""}`;
  }

  function planCompactSummary(issueId: string) {
    const selectedPlan = selectedPlanForIssue(issueId);
    if (!selectedPlan) return "Chưa có";
    return planTitle(selectedPlan);
  }

  function materialCompactSummary(issueId: string) {
    const rows = issueParts(issueId);
    if (rows.length === 0) return "Chưa có vật tư";
    const requestedQty = rows.reduce((total, row) => total + Number(row.qty_requested || 0), 0);
    const issuedQty = rows.reduce((total, row) => total + Number(row.qty_issued || 0), 0);
    const costCount = issueCosts(issueId).length;
    return `${rows.length} vật tư · xuất ${formatQty(issuedQty)}/${formatQty(requestedQty)}${costCount > 0 ? ` · ${costCount} khoản chi` : ""}`;
  }

  function executionCompactSummary(issue: RepairIssueRow) {
    if (issue.status === "COMPLETED") return "Hoàn tất";
    const rows = issueParts(issue.repair_issue_id);
    const requestedQty = rows.reduce((total, row) => total + Number(row.qty_requested || 0), 0);
    const issuedQty = rows.reduce((total, row) => total + Number(row.qty_issued || 0), 0);
    const pendingUsageQty = rows.flatMap((part) => issueEventsForPart(part.repair_part_request_id))
      .reduce((total, event) => total + remainingUsageQty(event), 0);
    if (pendingUsageQty > 0) return `Chờ nhận/lắp ${formatQty(pendingUsageQty)}`;
    if (rows.length > 0 && issuedQty < requestedQty) return `Chờ vật tư ${formatQty(issuedQty)}/${formatQty(requestedQty)}`;
    if (issuePlans(issue.repair_issue_id).length > 0) return "Có thể hoàn tất";
    return "Chưa thực hiện";
  }

  function progressCellClass(step: RepairStep) {
    return resolvedActiveStep === step ? "bg-[color:var(--primary)]/5 text-slate-950" : "text-slate-600";
  }

  function issueAssigneeLabel(issue: RepairIssueRow) {
    const teamId = issue.assigned_repair_team_id || repair?.assigned_repair_team_id || "";
    return teamMemberOptions(teamId).find((member) => member.value === issue.assigned_technician_id)?.label || "Chưa phân công";
  }

  function issuePlans(issueId: string) {
    return plans.filter((row) => row.repair_issue_id === issueId);
  }

  function selectedPlanForIssue(issueId: string) {
    const rows = issuePlans(issueId);
    return rows.find((row) => row.is_selected) ?? rows[0] ?? null;
  }

  function planTitle(plan: IssuePlanRow | null | undefined) {
    if (!plan) return "Chưa chọn công việc";
    const parsed = parsePlanContent(plan.notes);
    if (parsed.title) return parsed.title;
    return `${labelPlanType(plan.plan_type)} · ${labelExecutionMode(plan.execution_mode)}`;
  }

  function issueParts(issueId: string, planId?: string | null) {
    return parts.filter((row) => row.repair_issue_id === issueId && (!planId || row.plan_id === planId));
  }

  function issueCosts(issueId: string) {
    return costRequests.filter((row) => row.repair_issue_id === issueId);
  }

  function planWorkLogs(planId: string | null | undefined) {
    if (!planId) return [];
    return workLogs
      .filter((row) => row.plan_id === planId)
      .sort((left, right) => new Date(left.event_at).getTime() - new Date(right.event_at).getTime());
  }

  function planTransportEvents(planId: string | null | undefined) {
    if (!planId) return [];
    return transportEvents
      .filter((row) => row.plan_id === planId)
      .sort((left, right) => new Date(right.event_at).getTime() - new Date(left.event_at).getTime());
  }

  function latestWorkLog(planId: string | null | undefined) {
    const logs = planWorkLogs(planId);
    return logs[logs.length - 1] ?? null;
  }

  function totalWorkMinutes(planId: string | null | undefined) {
    const logs = planWorkLogs(planId);
    let startAt: number | null = null;
    let totalMinutes = 0;
    for (const log of logs) {
      const timestamp = new Date(log.event_at).getTime();
      if (Number.isNaN(timestamp)) continue;
      if (log.event_type === "STARTED" || log.event_type === "RESUMED") {
        startAt = timestamp;
      } else if ((log.event_type === "PAUSED" || log.event_type === "COMPLETED") && startAt) {
        totalMinutes += Math.max(Math.round((timestamp - startAt) / 60000), 0);
        startAt = null;
      }
    }
    return totalMinutes;
  }

  function transportEventLabel(value: TransportEventRow["event_type"]) {
    const labels: Record<TransportEventRow["event_type"], string> = {
      INITIAL_RESCUE: "Cứu hộ ban đầu",
      MOVE_INTERNAL: "Chuyển nội bộ",
      TRANSFER_OUTSIDE: "Chuyển ra ngoài",
      RETURN_FROM_OUTSIDE: "Nhận về",
      OTHER: "Khác",
    };
    return labels[value];
  }

  function transportStatusLabel(value: TransportEventRow["status"]) {
    const labels: Record<TransportEventRow["status"], string> = {
      PLANNED: "Kế hoạch",
      IN_PROGRESS: "Đang đi",
      DONE: "Hoàn tất",
      CANCELLED: "Đã hủy",
    };
    return labels[value];
  }

  function teamMemberOptions(teamId: string) {
    return teamMembers
      .filter((member) => member.repair_team_id === teamId && member.member_role === "TECH")
      .map((member) => ({
        label: `${teamMemberName(member)}${member.specialty ? ` - ${member.specialty}` : ""}`,
        value: member.user_id,
      }));
  }

  function teamMemberName(member: RepairTeamMemberRow) {
    const profile = Array.isArray(member.user_profiles) ? member.user_profiles[0] : member.user_profiles;
    return profile?.full_name || profile?.email_login || member.user_id;
  }

  function canWorkIssue(issue: RepairIssueRow) {
    if (isAdmin) return true;
    if (!isRepairTech) return false;
    if (issue.assigned_technician_id) return issue.assigned_technician_id === currentUserId;
    return Boolean(issue.assigned_repair_team_id && currentUserRepairTeamIds.includes(issue.assigned_repair_team_id));
  }

  function canViewIssue(issue: RepairIssueRow) {
    if (isAdmin || canCoordinateRepair || canHandleStock || isAssetAccountant) return true;
    if (!isRepairTech) return false;
    return issue.assigned_technician_id === currentUserId;
  }

  function canLogExecution(issue: RepairIssueRow) {
    return isAdmin || canCoordinateRepair || canWorkIssue(issue);
  }

  function canManageTransport() {
    return isAdmin || canCoordinateRepair || isAssetAccountant;
  }

  function hasPartPrerequisites(issueId: string) {
    return hasAccepted && issueDiagnoses(issueId).length > 0 && issuePlans(issueId).length > 0;
  }

  function hasCostPrerequisites(issueId: string) {
    return hasAccepted && issuePlans(issueId).length > 0;
  }

  function internalCostForIssue(issueId: string, planId?: string | null) {
    const partIds = new Set(issueParts(issueId, planId).map((part) => part.repair_part_request_id));
    return issueTransactions
      .filter((txn) => partIds.has(txn.ref_doc_id))
      .reduce((total, txn) => total + Number(txn.extended_cost || 0), 0);
  }

  function itemCatalogRow(itemId: string | null | undefined) {
    if (!itemId) return null;
    return itemCatalog.find((item) => item.item_id === itemId) ?? null;
  }

  function itemRequiresUsageScan(itemId: string | null | undefined) {
    const item = itemCatalogRow(itemId);
    return item ? item.manage_method !== "QUANTITY" : false;
  }

  function issueEventsForPart(partId: string) {
    return partIssueEvents
      .filter((event) => event.repair_part_request_id === partId)
      .sort((left, right) => new Date(left.issued_at).getTime() - new Date(right.issued_at).getTime());
  }

  function issueEventUnits(eventId: string) {
    return partIssueEventUnits.filter((unit) => unit.repair_part_issue_event_id === eventId);
  }

  function usageEventsForIssueEvent(eventId: string) {
    return partUsageEvents.filter((event) => event.repair_part_issue_event_id === eventId);
  }

  function usageUnitSerialIdsForIssueEvent(eventId: string) {
    const usageIds = new Set(usageEventsForIssueEvent(eventId).map((event) => event.repair_part_usage_event_id));
    return new Set(partUsageEventUnits.filter((unit) => usageIds.has(unit.repair_part_usage_event_id)).map((unit) => unit.serial_unit_id));
  }

  function confirmedUsageQty(eventId: string) {
    return usageEventsForIssueEvent(eventId).reduce((total, event) => total + Number(event.qty_confirmed || 0), 0);
  }

  function remainingUsageQty(event: RepairPartIssueEventRow) {
    return Math.max(Number(event.qty_issued || 0) - confirmedUsageQty(event.repair_part_issue_event_id), 0);
  }

  function usageDraftForEvent(eventId: string) {
    return usageDrafts[eventId] ?? { notes: "", qty_confirmed: "", scanned_serial_unit_ids: [] };
  }

  function updateUsageDraft(eventId: string, patch: Partial<UsageDraftRow>) {
    setUsageDrafts((current) => ({
      ...current,
      [eventId]: {
        ...(current[eventId] ?? { notes: "", qty_confirmed: "", scanned_serial_unit_ids: [] }),
        ...patch,
      },
    }));
  }

  function serialUnitById(serialUnitId: string) {
    return serialUnits.find((unit) => unit.serial_unit_id === serialUnitId) ?? null;
  }

  function serialUnitLabel(unit: SerialUnitRow | null | undefined) {
    if (!unit) return "Tem không rõ";
    return `${unit.qr_code || unit.serial_unit_id}${unit.serial_no ? ` · Serial ${unit.serial_no}` : ""}`;
  }

  function issuedLocationLabel(event: RepairPartIssueEventRow) {
    const warehouseLabel = warehouses.find((warehouse) => warehouse.value === event.warehouse_id)?.label;
    const locationLabel = locations.find((location) => location.value === event.location_id)?.label;
    if (warehouseLabel && locationLabel) return `${warehouseLabel} / ${locationLabel}`;
    return warehouseLabel || locationLabel || "Chưa rõ kho/kệ";
  }

  function usageProgressText(event: RepairPartIssueEventRow) {
    return `${formatQty(confirmedUsageQty(event.repair_part_issue_event_id))}/${formatQty(event.qty_issued)}`;
  }

  function canConfirmUsage(issue: RepairIssueRow, event: RepairPartIssueEventRow) {
    if (!canLogExecution(issue)) return false;
    if (remainingUsageQty(event) <= 0) return false;
    const draft = usageDraftForEvent(event.repair_part_issue_event_id);
    if (itemRequiresUsageScan(event.item_id)) {
      return draft.scanned_serial_unit_ids.length === remainingUsageQty(event);
    }
    const qty = Number(draft.qty_confirmed || remainingUsageQty(event));
    return Number.isFinite(qty) && qty > 0 && qty <= remainingUsageQty(event);
  }

  function updatePartDraft(issueId: string, draftId: string, patch: Partial<PartDraftRow>) {
    setPartForms((current) => ({
      ...current,
      [issueId]: (current[issueId] ?? createEmptyPartForm()).map((row) => {
        if (row.draft_id !== draftId) return row;
        const next = { ...row, ...patch };
        if (patch.item_id) next.manual_item_name = "";
        if (typeof patch.manual_item_name === "string" && patch.manual_item_name.trim()) next.item_id = "";
        return next;
      }),
    }));
  }

  function appendPartDraft(issueId: string) {
    setPartForms((current) => ({
      ...current,
      [issueId]: [...(current[issueId] ?? createEmptyPartForm()), createPartDraftRow("")],
    }));
  }

  function removePartDraft(issueId: string, draftId: string) {
    setPartForms((current) => {
      const remaining = (current[issueId] ?? []).filter((row) => row.draft_id !== draftId);
      return {
        ...current,
        [issueId]: remaining.length > 0 ? remaining : createEmptyPartForm(),
      };
    });
  }

  function partStatusLabel(part: PartRow) {
    if (part.qty_issued >= part.qty_requested) return "Đã xuất đủ";
    if (part.qty_issued > 0) return "Đã xuất một phần";
    if (part.qty_reserved > 0) return "Kho đã giữ";
    return "Chờ kho xử lý";
  }

  function availableStockQty(balance: StockBalanceRow) {
    if (Number.isFinite(balance.qty_available)) return Number(balance.qty_available ?? 0);
    return Math.max(Number(balance.qty_on_hand ?? 0) - Number(balance.qty_reserved ?? 0), 0);
  }

  function availableSourceBalances(part: PartRow) {
    return stockBalances.filter((balance) => {
      if (balance.item_id !== part.item_id) return false;
      if (!balance.warehouse_id || !balance.location_id) return false;
      const availableQty = availableStockQty(balance);
      const isCurrentSource = part.warehouse_id === balance.warehouse_id && part.location_id === balance.location_id;
      return availableQty > 0 || isCurrentSource;
    });
  }

  function warehouseOptionsForPart(part: PartRow) {
    const availableWarehouses = new Set(availableSourceBalances(part).map((balance) => balance.warehouse_id).filter(Boolean));
    return warehouses.filter((warehouse) => availableWarehouses.has(warehouse.value) || warehouse.value === part.warehouse_id);
  }

  function locationOptionsForPart(part: PartRow, selectedWarehouseId: string) {
    const availableLocations = new Set(
      availableSourceBalances(part)
        .filter((balance) => !selectedWarehouseId || balance.warehouse_id === selectedWarehouseId)
        .map((balance) => balance.location_id)
        .filter(Boolean),
    );
    return locations.filter(
      (location) =>
        (!selectedWarehouseId || location.warehouseId === selectedWarehouseId) &&
        (availableLocations.has(location.value) || location.value === part.location_id),
    );
  }

  function findLocationMeta(locationId: string | null | undefined) {
    if (!locationId) return null;
    return locations.find((location) => location.value === locationId) ?? null;
  }

  function availableLocationByQr(part: PartRow, qrInput: string) {
    const normalized = qrInput.trim().toUpperCase();
    if (!normalized) return null;
    const availableLocationIds = new Set(availableSourceBalances(part).map((balance) => balance.location_id).filter(Boolean));
    return (
      locations.find((location) => {
        if (!availableLocationIds.has(location.value)) return false;
        return location.qrCode.toUpperCase() === normalized;
      }) ?? null
    );
  }

  function remainingPartQty(part: PartRow) {
    return Math.max(Number(part.qty_requested ?? 0) - Number(part.qty_issued ?? 0), 0);
  }

  function defaultIssueQty(part: PartRow) {
    const reservedQty = Math.max(Number(part.qty_reserved ?? 0), 0);
    return String(reservedQty > 0 ? reservedQty : remainingPartQty(part));
  }

  function selectedSourceBalance(part: PartRow, draft: PartSourceDraft) {
    return (
      availableSourceBalances(part).find(
        (balance) => balance.warehouse_id === draft.warehouse_id && balance.location_id === draft.location_id,
      ) ?? null
    );
  }

  function sourceBalanceLabel(balance: StockBalanceRow) {
    const warehouseLabel =
      warehouses.find((warehouse) => warehouse.value === balance.warehouse_id)?.label ?? String(balance.warehouse_id ?? "");
    const locationLabel =
      locations.find((location) => location.value === balance.location_id)?.label ?? String(balance.location_id ?? "");
    return `${warehouseLabel} / ${locationLabel}`;
  }

  function sourceDraftForPart(part: PartRow) {
    return sourceDrafts[part.repair_part_request_id] ?? {
      issue_qty: defaultIssueQty(part),
      location_id: part.location_id ?? "",
      location_qr: findLocationMeta(part.location_id)?.qrCode ?? "",
      warehouse_id: part.warehouse_id ?? "",
    };
  }

  function partHasSelectedSource(part: PartRow) {
    const source = sourceDraftForPart(part);
    return Boolean(source.warehouse_id && source.location_id);
  }

  async function loadData() {
    setIsLoading(true);
    setErrorMessage(null);
    const authResult = await supabase.auth.getUser();
    const activeUserId = authResult.data.user?.id ?? "";
    const [
      repairResult,
      issueResult,
      diagnosisResult,
      planResult,
      partResult,
      costResult,
      itemResult,
      stockBalanceResult,
      warehouseResult,
      locationResult,
      costTypeResult,
      vendorResult,
      teamResult,
      teamMemberResult,
      roleResult,
    ] = await Promise.all([
      supabase.from("repair_requests").select("*").eq("repair_id", repairId).single(),
      supabase.from("repair_issues").select("*").eq("repair_id", repairId).order("issue_seq"),
      supabase.from("repair_issue_diagnoses").select("*").order("diagnosis_seq"),
      supabase.from("repair_issue_plans").select("*").order("plan_seq"),
      supabase.from("repair_part_requests").select("*").eq("repair_id", repairId).order("created_at", { ascending: false }),
      supabase.from("cost_requests").select("*").eq("source_repair_id", repairId).order("created_at", { ascending: false }),
      supabase.from("item_master").select("*").neq("manage_method", "SERVICE").eq("is_active", true).order("item_code"),
      supabase.from("stock_balances").select("*"),
      supabase.from("warehouses").select("*").eq("is_active", true).order("warehouse_code"),
      supabase.from("locations").select("*").eq("is_active", true).order("location_code"),
      supabase.from("cost_types").select("*").eq("is_active", true).order("cost_type_code"),
      supabase.from("vendors").select("*").eq("is_active", true).order("vendor_code"),
      supabase.from("repair_teams").select("*").eq("is_active", true).order("team_code"),
      supabase.from("repair_team_members").select("repair_team_id, user_id, member_role, specialty, user_profiles(email_login, full_name)").eq("is_active", true).order("member_role"),
      activeUserId ? supabase.from("user_profile_roles").select("role_code").eq("user_id", activeUserId) : Promise.resolve({ data: [], error: null }),
    ]);

    const error =
      repairResult.error ??
      issueResult.error ??
      diagnosisResult.error ??
      planResult.error ??
      partResult.error ??
      costResult.error ??
      itemResult.error ??
      stockBalanceResult.error ??
      warehouseResult.error ??
      locationResult.error ??
      costTypeResult.error ??
      vendorResult.error ??
      teamResult.error ??
      teamMemberResult.error ??
      roleResult.error;

    if (error) {
      setErrorMessage(friendlyRepairError(error.message));
      setIsLoading(false);
      return;
    }

    const repairRow = repairResult.data as RepairRow;
    const assetResult = await supabase
      .from("assets")
      .select("asset_id, asset_code, asset_name, asset_type, current_status, plate_no, department_id, managing_department_id, default_warehouse_id")
      .eq("asset_id", repairRow.asset_id)
      .maybeSingle();

    const allWarehouseRows = (warehouseResult.data ?? []) as WarehouseMetaRow[];
    const scopedWarehouseIdsFromRole = new Set(actualScopeRows.map((row) => row.warehouse_id).filter(Boolean));
    const loadedHasRepairPartsWarehouseScope =
      isWarehouseKeeper &&
      allWarehouseRows.some(
        (row) => scopedWarehouseIdsFromRole.has(row.warehouse_id) && row.warehouse_purpose === "REPAIR_PARTS",
      );

    const scopedAsset = assetResult.data as AssetRow | null;
    const assetDepartmentId = scopedAsset?.department_id ? String(scopedAsset.department_id) : "";
    const assetManagingDepartmentId = scopedAsset ? String((scopedAsset as Record<string, unknown>).managing_department_id ?? "") : "";
    const assetWarehouseId = scopedAsset?.default_warehouse_id ? String(scopedAsset.default_warehouse_id) : "";
    // Khớp lĩnh vực HOẶC kho là đủ (xét cả managing_department_id) — nhất quán với màn sử dụng,
    // tránh chặn QLTS xem phiếu sửa của tài sản di động không cố định trong kho.
    const assetInScope =
      loadedHasRepairPartsWarehouseScope ||
      isAssetInScope({
        assetDepartmentIds: [assetDepartmentId, assetManagingDepartmentId],
        assetWarehouseId,
        scopedDepartmentIds: repairScopedDepartmentIds,
        scopedWarehouseIds: repairScopedWarehouseIds,
      });

    if (!assetInScope) {
      setErrorMessage("Tài khoản hiện tại không nằm trong phạm vi lĩnh vực/kho của tài sản này.");
      setIsLoading(false);
      return;
    }

    const issueRows = (issueResult.data ?? []) as RepairIssueRow[];
    const partRows = (partResult.data ?? []) as PartRow[];
    const itemRows = (itemResult.data ?? []) as ItemCatalogRow[];
    const stockBalanceRows = (stockBalanceResult.data ?? []) as StockBalanceRow[];
    const warehouseRows = ((warehouseResult.data ?? []) as WarehouseMetaRow[]).filter(
      (row: WarehouseMetaRow) =>
        (loadedHasRepairPartsWarehouseScope || !repairScopedWarehouseIds || repairScopedWarehouseIds.includes(String(row.warehouse_id))) &&
        (loadedHasRepairPartsWarehouseScope || !repairScopedDepartmentIds || !row.department_id || repairScopedDepartmentIds.includes(String(row.department_id))),
    );
    const scopedWarehouseIds = new Set(warehouseRows.map((row: WarehouseMetaRow) => String(row.warehouse_id)));
    const locationRows = (locationResult.data ?? []) as Array<Record<string, string | null>>;
    const itemOptions = rowOptions(itemRows, "item_id", ["item_code", "item_name"]);
    const costTypeOptions = rowOptions(costTypeResult.data ?? [], "cost_type_code", ["cost_type_code", "cost_type_name"]);
    const teamOptions = rowOptions(teamResult.data ?? [], "repair_team_id", ["team_code", "team_name"]);
    const memberRows = (teamMemberResult.data ?? []) as unknown as RepairTeamMemberRow[];

    setRepair(repairRow);
    setAsset(scopedAsset);
    setIssues(issueRows);
    setDiagnoses(((diagnosisResult.data ?? []) as IssueDiagnosisRow[]).filter((row: IssueDiagnosisRow) => issueRows.some((issue) => issue.repair_issue_id === row.repair_issue_id)));
    setPlans(((planResult.data ?? []) as IssuePlanRow[]).filter((row: IssuePlanRow) => issueRows.some((issue) => issue.repair_issue_id === row.repair_issue_id)));
    setParts(partRows);
    setCostRequests((costResult.data ?? []) as CostRow[]);
    setStockBalances(stockBalanceRows.filter((row) => row.warehouse_id ? scopedWarehouseIds.has(String(row.warehouse_id)) : false));
    setItems(itemOptions);
    setItemCatalog(itemRows);
    setWarehouseCatalog(allWarehouseRows);
    setWarehouses(rowOptions(warehouseRows, "warehouse_id", ["warehouse_code", "warehouse_name"]));
    setLocations(
      locationRows.filter((row: Record<string, string | null>) => scopedWarehouseIds.has(String(row.warehouse_id))).map((row: Record<string, string | null>) => ({
        label: `${row.location_code} - ${row.location_name}`,
        qrCode: String(row.qr_code ?? ""),
        value: String(row.location_id),
        warehouseId: String(row.warehouse_id),
      })),
    );
    setCostTypes(costTypeOptions);
    setVendors(rowOptions(vendorResult.data ?? [], "vendor_id", ["vendor_code", "vendor_name"]));
    setRepairTeams(teamOptions);
    setTeamMembers(memberRows);
    setCurrentUserId(activeUserId);
    setUserRoles(((roleResult.data ?? []) as UserRoleRow[]).map((role) => role.role_code));
    setCurrentUserRepairTeamIds(memberRows.filter((member) => member.user_id === activeUserId).map((member) => member.repair_team_id));
    setItemLabels(Object.fromEntries(itemRows.map((row: Record<string, unknown>) => [String(row.item_id), `${String(row.item_code)} - ${String(row.item_name)}`])));
    setIssueDrafts(Object.fromEntries(issueRows.map((issue) => [issue.repair_issue_id, {
      assigned_technician_id: issue.assigned_technician_id ?? "",
      notes: issue.notes ?? "",
      priority: issue.priority,
      reported_symptom_detail: issue.reported_symptom_detail ?? "",
      title: issue.title,
    }])));
    setDiagnosisForms(Object.fromEntries(issueRows.map((issue) => [issue.repair_issue_id, emptyDiagnosisForm])));
    setOpenDiagnosisComposerByIssue(Object.fromEntries(issueRows.map((issue) => [issue.repair_issue_id, false])));
    setOpenDiagnosisHistoryByIssue(Object.fromEntries(issueRows.map((issue) => [issue.repair_issue_id, false])));
    setPlanForms(
      Object.fromEntries(
        issueRows.map((issue) => [
          issue.repair_issue_id,
          {
            ...emptyPlanForm,
            estimated_cost: "0",
            work_detail: "",
            work_title: "",
          },
        ]),
      ),
    );
    setPartForms(Object.fromEntries(issueRows.map((issue) => [issue.repair_issue_id, createEmptyPartForm(itemOptions[0]?.value || "")])));
    setCostForms(Object.fromEntries(issueRows.map((issue) => [issue.repair_issue_id, { amount_estimated: "0", cost_type_code: costTypeOptions[0]?.value || "", notes: "", vendor_id: "" }])));
    setTransportForms(
      Object.fromEntries(
        issueRows.map((issue) => [
          issue.repair_issue_id,
          {
            ...emptyTransportForm,
            event_at: new Date().toISOString().slice(0, 16),
          },
        ]),
      ),
    );
    const locationMetaById = new Map(
      locationRows.map((row) => [String(row.location_id), { qrCode: String(row.qr_code ?? ""), warehouseId: String(row.warehouse_id) }]),
    );
    const initialSourceDrafts = Object.fromEntries(
      partRows.map((part) => {
        const explicitLocationMeta = part.location_id ? locationMetaById.get(part.location_id) : null;
        if (part.warehouse_id && part.location_id) {
        return [
          part.repair_part_request_id,
          {
            issue_qty: defaultIssueQty(part),
            location_id: part.location_id,
            location_qr: explicitLocationMeta?.qrCode ?? "",
            warehouse_id: part.warehouse_id,
          },
        ];
        }

        const singleAvailableSource = stockBalanceRows.filter((balance) => {
          if (balance.item_id !== part.item_id) return false;
          if (!balance.warehouse_id || !balance.location_id) return false;
          return availableStockQty(balance) > 0;
        });

        if (singleAvailableSource.length === 1) {
          const onlySource = singleAvailableSource[0];
          const onlyLocationMeta = locationMetaById.get(String(onlySource.location_id));
          return [
          part.repair_part_request_id,
          {
            issue_qty: defaultIssueQty(part),
            location_id: String(onlySource.location_id ?? ""),
            location_qr: onlyLocationMeta?.qrCode ?? "",
            warehouse_id: String(onlySource.warehouse_id ?? onlyLocationMeta?.warehouseId ?? ""),
          },
        ];
        }

        return [part.repair_part_request_id, { issue_qty: defaultIssueQty(part), location_id: "", location_qr: "", warehouse_id: "" }];
      }),
    );
    setSourceDrafts(initialSourceDrafts);

    const partIds = partRows.map((part) => part.repair_part_request_id);
    if (partIds.length > 0) {
      const issueTxnResult = await supabase
        .from("stock_transactions")
        .select("txn_id, ref_doc_id, item_id, qty, extended_cost")
        .eq("txn_type", "ISSUE_TO_REPAIR")
        .in("ref_doc_id", partIds);
      if (!issueTxnResult.error) setIssueTransactions((issueTxnResult.data ?? []) as IssueTransactionRow[]);

      const issueEventResult = await supabase
        .from("repair_part_issue_events")
        .select("*")
        .in("repair_part_request_id", partIds)
        .order("issued_at", { ascending: true });
      const issueEventRows = issueEventResult.error ? [] : ((issueEventResult.data ?? []) as RepairPartIssueEventRow[]);
      setPartIssueEvents(issueEventRows);

      const issueEventIds = issueEventRows.map((event) => event.repair_part_issue_event_id);
      const issueEventUnitResult = issueEventIds.length > 0
        ? await supabase.from("repair_part_issue_event_units").select("*").in("repair_part_issue_event_id", issueEventIds)
        : { data: [], error: null };
      const issueEventUnitRows = issueEventUnitResult.error ? [] : ((issueEventUnitResult.data ?? []) as RepairPartIssueEventUnitRow[]);
      setPartIssueEventUnits(issueEventUnitRows);

      const serialUnitIds = Array.from(new Set(issueEventUnitRows.map((unit) => unit.serial_unit_id)));
      const serialUnitResult = serialUnitIds.length > 0
        ? await supabase
            .from("serial_units")
            .select("serial_unit_id,item_id,qr_code,serial_no,status,warehouse_id,location_id")
            .in("serial_unit_id", serialUnitIds)
        : { data: [], error: null };
      setSerialUnits(serialUnitResult.error ? [] : ((serialUnitResult.data ?? []) as SerialUnitRow[]));

      const usageEventResult = await supabase
        .from("repair_part_usage_events")
        .select("*")
        .in("repair_part_request_id", partIds)
        .order("confirmed_at", { ascending: true });
      const usageEventRows = usageEventResult.error ? [] : ((usageEventResult.data ?? []) as RepairPartUsageEventRow[]);
      setPartUsageEvents(usageEventRows);

      const usageEventIds = usageEventRows.map((event) => event.repair_part_usage_event_id);
      const usageEventUnitResult = usageEventIds.length > 0
        ? await supabase.from("repair_part_usage_event_units").select("*").in("repair_part_usage_event_id", usageEventIds)
        : { data: [], error: null };
      setPartUsageEventUnits(usageEventUnitResult.error ? [] : ((usageEventUnitResult.data ?? []) as RepairPartUsageEventUnitRow[]));

      const confirmedQtyByEvent = new Map<string, number>();
      usageEventRows.forEach((event) => {
        if (!event.repair_part_issue_event_id) return;
        confirmedQtyByEvent.set(event.repair_part_issue_event_id, (confirmedQtyByEvent.get(event.repair_part_issue_event_id) ?? 0) + Number(event.qty_confirmed || 0));
      });
      setUsageDrafts((current) => {
        const next = { ...current };
        issueEventRows.forEach((event) => {
          if (next[event.repair_part_issue_event_id]) return;
          const remainingQty = Math.max(Number(event.qty_issued || 0) - (confirmedQtyByEvent.get(event.repair_part_issue_event_id) ?? 0), 0);
          next[event.repair_part_issue_event_id] = {
            notes: "",
            qty_confirmed: remainingQty > 0 ? String(remainingQty) : "",
            scanned_serial_unit_ids: [],
          };
        });
        return next;
      });
    } else {
      setIssueTransactions([]);
      setPartIssueEvents([]);
      setPartIssueEventUnits([]);
      setSerialUnits([]);
      setPartUsageEvents([]);
      setPartUsageEventUnits([]);
    }

    const [workLogResult, transportEventResult] = await Promise.all([
      supabase.from("repair_plan_work_logs").select("*").order("event_at"),
      supabase.from("repair_plan_transport_events").select("*").order("event_at", { ascending: false }),
    ]);
    if (!workLogResult.error || workLogResult.error.code === "42P01") {
      setWorkLogs(((workLogResult.data ?? []) as WorkLogRow[]).filter((row) => issueRows.some((issue) => issue.repair_issue_id === row.repair_issue_id)));
    } else {
      setWorkLogs([]);
    }
    if (!transportEventResult.error || transportEventResult.error.code === "42P01") {
      setTransportEvents(((transportEventResult.data ?? []) as TransportEventRow[]).filter((row) => issueRows.some((issue) => issue.repair_issue_id === row.repair_issue_id)));
    } else {
      setTransportEvents([]);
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
  }, [repairId]);

  const preferredStep =
    visibleSteps.length === 0
      ? activeStep
      : roleMode === "warehouse"
        ? "materials"
        : roleMode === "tech"
          ? waitingDiagnosisCount > 0
            ? "diagnosis"
            : waitingPlanCount > 0
              ? "plan"
              : "materials"
          : roleMode === "coordinator"
            ? hasAccepted
              ? "issues"
              : "accept"
            : roleMode === "accountant"
              ? "materials"
            : activeStep;
  const resolvedActiveStep = visibleSteps.some((step) => step.value === activeStep)
    ? activeStep
    : (preferredStep as RepairStep);

  async function acceptRepair() {
    setIsSaving(true);
    const { error } = await supabase.rpc("accept_repair_request", { p_repair_id: repairId });
    await finishMutation(error?.message, "Đã tiếp nhận hồ sơ sửa chữa.");
  }

  async function completeRepairRequest() {
    if (!canCloseRepairRequest) {
      setErrorMessage("Bạn không có quyền hoàn tất phiếu sửa chữa này.");
      return;
    }
    if (isRepairCompleted) {
      setSuccessMessage("Phiếu sửa chữa đã hoàn tất.");
      return;
    }
    if (!allIssuesCompleted) {
      setErrorMessage(`Còn ${openIssueCount} hạng mục lỗi chưa hoàn tất.`);
      return;
    }

    setIsSaving(true);
    const { error } = await supabase.rpc("submit_repair_for_acceptance", { p_repair_id: repairId });
    await finishMutation(error?.message, "Đã hoàn tất sửa, tài sản về vận hành; phiếu chờ người đề xuất nghiệm thu.");
  }

  async function confirmAcceptance(result: "PASS" | "FAIL") {
    if (!canAcceptHandover) {
      setErrorMessage("Chỉ người đề xuất phiếu hoặc QLTS/Admin mới được nghiệm thu.");
      return;
    }
    setIsSaving(true);
    const { error } = await supabase.rpc("confirm_repair_acceptance", {
      p_condition: acceptForm.condition,
      p_notes: acceptForm.notes || null,
      p_rating: Number(acceptForm.rating) || null,
      p_repair_id: repairId,
      p_result: result,
    });
    await finishMutation(
      error?.message,
      result === "PASS" ? "Đã nghiệm thu đạt và đóng phiếu." : "Đã trả phiếu lại đội sửa; tài sản về trạng thái đang sửa.",
    );
  }

  async function completeRepairIssue(issue: RepairIssueRow) {
    if (!canLogExecution(issue)) {
      setErrorMessage("Bạn chưa có quyền hoàn tất hạng mục lỗi này.");
      return;
    }
    if (issue.status === "COMPLETED") {
      setSuccessMessage("Hạng mục lỗi đã hoàn tất.");
      return;
    }

    const pendingUsageQty = issueParts(issue.repair_issue_id)
      .flatMap((part) => issueEventsForPart(part.repair_part_request_id))
      .reduce((total, event) => total + remainingUsageQty(event), 0);
    if (pendingUsageQty > 0) {
      setErrorMessage("Còn vật tư đã xuất nhưng kỹ thuật chưa xác nhận nhận/lắp đủ.");
      return;
    }

    setIsSaving(true);
    const { error } = await supabase
      .from("repair_issues")
      .update({ status: "COMPLETED" })
      .eq("repair_issue_id", issue.repair_issue_id);
    await finishMutation(error?.message, "Đã hoàn tất hạng mục lỗi.");
  }

  async function addIssue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!issueForm.title.trim()) {
      setErrorMessage("Vui lòng nhập tên hạng mục lỗi.");
      return;
    }
    setIsSaving(true);
    const nextSeq = Math.max(0, ...issues.map((issue) => issue.issue_seq)) + 1;
    const { error } = await supabase.from("repair_issues").insert({
      assigned_repair_team_id: repair?.assigned_repair_team_id || null,
      assigned_technician_id: issueForm.assigned_technician_id || null,
      issue_seq: nextSeq,
      notes: issueForm.notes || null,
      priority: issueForm.priority || "NORMAL",
      repair_id: repairId,
      reported_symptom_detail: issueForm.reported_symptom_detail || null,
      status: "NEW",
      title: issueForm.title,
    });
    setIssueForm((current) => ({ ...current, assigned_technician_id: "", notes: "", priority: "NORMAL", reported_symptom_detail: "", title: "" }));
    setShowAddIssueForm(false);
    await finishMutation(error?.message, "Đã thêm hạng mục lỗi.");
  }

  async function updateIssue(issue: RepairIssueRow) {
    const draft = issueDrafts[issue.repair_issue_id];
    if (!draft?.title.trim()) {
      setErrorMessage("Tên hạng mục lỗi không được trống.");
      return;
    }
    setIsSaving(true);
    const { error } = await supabase
      .from("repair_issues")
      .update({
        assigned_repair_team_id: issue.assigned_repair_team_id || repair?.assigned_repair_team_id || null,
        assigned_technician_id: draft.assigned_technician_id || null,
        notes: draft.notes || null,
        priority: draft.priority || "NORMAL",
        reported_symptom_detail: draft.reported_symptom_detail || null,
        title: draft.title,
      })
      .eq("repair_issue_id", issue.repair_issue_id);
    await finishMutation(error?.message, "Đã cập nhật hạng mục lỗi.");
  }

  async function deleteIssue(issue: RepairIssueRow) {
    if (!window.confirm(`Xóa hạng mục lỗi #${issue.issue_seq} - ${issue.title}?`)) return;
    setIsSaving(true);
    const { error } = await supabase.from("repair_issues").delete().eq("repair_issue_id", issue.repair_issue_id);
    if (!error && expandedIssueId === issue.repair_issue_id) {
      setExpandedIssueId(null);
    }
    setIssueActionMenuId(null);
    await finishMutation(error?.message, "Đã xóa hạng mục lỗi.");
  }

  async function addDiagnosis(issue: RepairIssueRow) {
    const form = diagnosisForms[issue.repair_issue_id] ?? emptyDiagnosisForm;
    setIsSaving(true);
    await supabase.from("repair_issue_diagnoses").update({ is_current: false }).eq("repair_issue_id", issue.repair_issue_id);
    const { error } = await supabase.from("repair_issue_diagnoses").insert({
      can_run: form.can_run,
      diagnosis_seq: issueDiagnoses(issue.repair_issue_id).length + 1,
      estimated_downtime: composeDowntimeText(form.estimated_downtime_value, form.estimated_downtime_unit),
      fault_group: form.fault_group || null,
      is_current: true,
      need_deeper_inspection: form.need_deeper_inspection,
      need_stop_asset: form.need_stop_asset,
      notes: form.notes || null,
      preliminary_cause: form.preliminary_cause || null,
      repair_issue_id: issue.repair_issue_id,
      severity: form.severity || null,
    });
    if (!error) {
      await supabase.from("repair_issues").update({ status: "WAITING_PLAN" }).eq("repair_issue_id", issue.repair_issue_id);
      setDiagnosisForms((current) => ({ ...current, [issue.repair_issue_id]: emptyDiagnosisForm }));
      setOpenDiagnosisComposerByIssue((current) => ({ ...current, [issue.repair_issue_id]: false }));
    }
    await finishMutation(error?.message, "Đã thêm chẩn đoán cho hạng mục lỗi.");
  }

  async function markDiagnosisCurrent(diagnosis: IssueDiagnosisRow) {
    setIsSaving(true);
    await supabase.from("repair_issue_diagnoses").update({ is_current: false }).eq("repair_issue_id", diagnosis.repair_issue_id);
    const { error } = await supabase.from("repair_issue_diagnoses").update({ is_current: true }).eq("diagnosis_id", diagnosis.diagnosis_id);
    await finishMutation(error?.message, "Đã chọn chẩn đoán hiện hành.");
  }

  async function addPlan(issue: RepairIssueRow) {
    const form = planForms[issue.repair_issue_id] ?? emptyPlanForm;
    if (issueDiagnoses(issue.repair_issue_id).length === 0) {
      setErrorMessage("Cần có chẩn đoán trước khi thêm phương án.");
      return;
    }
    if (!form.work_title.trim()) {
      setErrorMessage("Vui lòng nhập tên vấn đề / công việc xử lý.");
      return;
    }
    setIsSaving(true);
    await supabase.from("repair_issue_plans").update({ is_selected: false }).eq("repair_issue_id", issue.repair_issue_id);
    const { error } = await supabase.from("repair_issue_plans").insert({
      estimated_cost: canManageRepairCosts ? Number(form.estimated_cost || 0) : 0,
      estimated_downtime: form.estimated_downtime || null,
      execution_mode: form.execution_mode,
      is_selected: true,
      need_cost: canManageRepairCosts ? form.need_cost : false,
      need_parts: form.need_parts,
      need_service: form.need_service,
      notes: serializePlanContent(form.work_title, form.work_detail),
      plan_seq: issuePlans(issue.repair_issue_id).length + 1,
      plan_type: form.plan_type,
      repair_issue_id: issue.repair_issue_id,
    });
    if (!error) {
      await supabase.from("repair_issues").update({ status: "WAITING_PARTS_OR_COST" }).eq("repair_issue_id", issue.repair_issue_id);
      setPlanForms((current) => ({
        ...current,
        [issue.repair_issue_id]: {
          ...emptyPlanForm,
          estimated_cost: canManageRepairCosts ? "0" : current[issue.repair_issue_id]?.estimated_cost ?? "0",
          work_detail: "",
          work_title: "",
        },
      }));
    }
    await finishMutation(error?.message, "Đã thêm công việc xử lý cho hạng mục lỗi.");
  }

  async function markPlanSelected(plan: IssuePlanRow) {
    setIsSaving(true);
    await supabase.from("repair_issue_plans").update({ is_selected: false }).eq("repair_issue_id", plan.repair_issue_id);
    const { error } = await supabase.from("repair_issue_plans").update({ is_selected: true }).eq("plan_id", plan.plan_id);
    await finishMutation(error?.message, "Đã chọn phương án hiện hành.");
  }

  async function addParts(issue: RepairIssueRow) {
    const formRows = partForms[issue.repair_issue_id] ?? createEmptyPartForm();
    if (!hasPartPrerequisites(issue.repair_issue_id)) {
      setErrorMessage("Hạng mục lỗi cần có chẩn đoán và phương án trước khi tạo nhu cầu vật tư.");
      return;
    }

    const validRows = formRows
      .map((row) => {
        const manualName = canonicalizeManualItemName(row.manual_item_name);
        return {
          item_id: row.item_id || null,
          manual_item_name: manualName,
          normalized_requested_name: manualName ? normalizeManualItemInput(manualName) : null,
          pending_catalog_match: !row.item_id && Boolean(manualName),
          qty_requested: Number(row.qty_requested),
          request_note: row.request_note.trim(),
        };
      })
      .filter(
        (row) =>
          (row.item_id || row.manual_item_name) &&
          Number.isFinite(row.qty_requested) &&
          row.qty_requested > 0,
      );

    if (validRows.length === 0) {
      setErrorMessage("Vui lòng nhập ít nhất 1 dòng vật tư hợp lệ.");
      return;
    }

    const selectedPlan = issuePlans(issue.repair_issue_id).find((plan) => plan.is_selected);
    const repairPartsWarehouse = repair?.company_id ? repairPartsWarehouseByCompany.get(repair.company_id) ?? null : null;
    setIsSaving(true);
    const { error } = await supabase.from("repair_part_requests").insert(
      validRows.map((row) => ({
        item_id: row.item_id,
        location_id: null,
        manual_item_name: row.manual_item_name || null,
        normalized_requested_name: row.normalized_requested_name,
        pending_catalog_match: row.pending_catalog_match,
        plan_id: selectedPlan?.plan_id ?? null,
        qty_requested: row.qty_requested,
        repair_id: repairId,
        repair_issue_id: issue.repair_issue_id,
        request_note: row.request_note || null,
        status: "REQUESTED",
        warehouse_id: repairPartsWarehouse?.warehouse_id ?? null,
      })),
    );
    if (!error) {
      setPartForms((current) => ({ ...current, [issue.repair_issue_id]: createEmptyPartForm() }));
    }
    await finishMutation(
      error?.message,
      validRows.length === 1
        ? "Đã thêm nhu cầu vật tư cho hạng mục lỗi."
        : `Đã thêm ${validRows.length} dòng nhu cầu vật tư cho hạng mục lỗi.`,
    );
  }

  async function savePartSource(part: PartRow) {
    const draft = sourceDraftForPart(part);
    if (!draft.warehouse_id || !draft.location_id) {
      setErrorMessage("Thủ kho cần chọn kho và vị trí trước khi lưu nguồn cấp.");
      return;
    }
    setIsSaving(true);
    const { error } = await supabase
      .from("repair_part_requests")
      .update({ location_id: draft.location_id, warehouse_id: draft.warehouse_id })
      .eq("repair_part_request_id", part.repair_part_request_id);
    await finishMutation(error?.message, "Đã lưu kho/vị trí cấp phát.");
  }

  async function ensurePartSourceSaved(part: PartRow) {
    const draft = sourceDraftForPart(part);
    if (!draft.warehouse_id || !draft.location_id) {
      return "Thủ kho cần chọn kho và vị trí trước khi xuất vật tư.";
    }
    if (part.warehouse_id === draft.warehouse_id && part.location_id === draft.location_id) {
      return null;
    }
    const { error } = await supabase
      .from("repair_part_requests")
      .update({ location_id: draft.location_id, warehouse_id: draft.warehouse_id })
      .eq("repair_part_request_id", part.repair_part_request_id);
    return error?.message ?? null;
  }

  async function reservePart(part: PartRow) {
    if (!part.warehouse_id || !part.location_id) {
      const draft = sourceDraftForPart(part);
      if (!draft.warehouse_id || !draft.location_id) {
        setErrorMessage("Thủ kho cần lưu kho/vị trí trước khi giữ vật tư.");
        return;
      }
      setIsSaving(true);
      const { error: sourceError } = await supabase
        .from("repair_part_requests")
        .update({ location_id: draft.location_id, warehouse_id: draft.warehouse_id })
        .eq("repair_part_request_id", part.repair_part_request_id);
      if (sourceError) {
        setIsSaving(false);
        setErrorMessage(friendlyRepairError(sourceError.message));
        setSuccessMessage(null);
        return;
      }
      await loadData();
    }
    const qty = part.qty_requested - part.qty_reserved - part.qty_issued;
    if (qty <= 0) {
      setErrorMessage("Nhu cầu vật tư này không còn lượng nào cần giữ thêm.");
      return;
    }
    setIsSaving(true);
    const { error } = await supabase.rpc("reserve_repair_stock", {
      p_expires_at: null,
      p_qty: qty,
      p_repair_part_request_id: part.repair_part_request_id,
    });
    await finishMutation(error?.message, "Đã giữ vật tư cho hạng mục lỗi.");
  }

  async function releasePart(part: PartRow) {
    setIsSaving(true);
    const { error } = await supabase.rpc("release_repair_reservation", {
      p_reason: "USER_RELEASED",
      p_repair_part_request_id: part.repair_part_request_id,
    });
    await finishMutation(error?.message, "Đã hủy giữ vật tư.");
  }

  async function directIssuePart(part: PartRow) {
    const draft = sourceDraftForPart(part);
    const qty = Number(draft.issue_qty);
    const remainingQty = remainingPartQty(part);

    if (!draft.warehouse_id || !draft.location_id) {
      setErrorMessage("Thủ kho cần chọn kho và vị trí trước khi xuất vật tư.");
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setErrorMessage("Vui lòng nhập số lượng thực xuất hợp lệ.");
      return;
    }
    if (qty > remainingQty) {
      setErrorMessage(`Số lượng thực xuất không được vượt quá lượng còn cần cấp (${formatQty(remainingQty)}).`);
      return;
    }

    const pickedSource = selectedSourceBalance(part, draft);
    if (!pickedSource) {
      setErrorMessage("Nguồn kho/kệ đã chọn không còn tồn khả dụng cho mặt hàng này.");
      return;
    }
    if (qty > availableStockQty(pickedSource)) {
      setErrorMessage(`Nguồn đã chọn chỉ còn ${formatQty(availableStockQty(pickedSource))} để xuất.`);
      return;
    }

    setIsSaving(true);
    const sourceErrorMessage = await ensurePartSourceSaved(part);
    if (sourceErrorMessage) {
      setIsSaving(false);
      setErrorMessage(friendlyRepairError(sourceErrorMessage));
      setSuccessMessage(null);
      return;
    }

    if (part.qty_reserved < qty) {
      const { error: reserveError } = await supabase.rpc("reserve_repair_stock", {
        p_expires_at: null,
        p_qty: qty - part.qty_reserved,
        p_repair_part_request_id: part.repair_part_request_id,
      });
      if (reserveError) {
        setIsSaving(false);
        setErrorMessage(friendlyRepairError(reserveError.message));
        setSuccessMessage(null);
        return;
      }
    }

    const { error } = await supabase.rpc("issue_repair_stock", {
      p_qty: qty,
      p_repair_part_request_id: part.repair_part_request_id,
    });
    await finishMutation(error?.message, "Đã xuất vật tư cho hạng mục lỗi.");
  }

  async function createCostRequest(issue: RepairIssueRow) {
    const form = costForms[issue.repair_issue_id] ?? createEmptyCostForm();
    const selectedPlan = selectedPlanForIssue(issue.repair_issue_id);
    if (!hasCostPrerequisites(issue.repair_issue_id)) {
      setErrorMessage("Hạng mục lỗi cần có phương án trước khi tạo khoản chi mới.");
      return;
    }
    if (!canManageRepairCosts) {
      setErrorMessage("Chỉ điều phối/KTTS mới được nhập khoản chi cho phiếu sửa chữa.");
      return;
    }
    if (!selectedPlan) {
      setErrorMessage("Vui lòng chọn công việc xử lý trước khi lập khoản chi.");
      return;
    }
    if (!form.cost_type_code) {
      setErrorMessage("Vui lòng chọn loại chi phí.");
      return;
    }
    setIsSaving(true);
    const { error } = await supabase.rpc("create_cost_request_from_repair", {
      p_amount_estimated: Number(form.amount_estimated || 0),
      p_cost_type_code: form.cost_type_code,
      p_notes: selectedPlan ? `[Công việc: ${planTitle(selectedPlan)}]${form.notes?.trim() ? ` ${form.notes.trim()}` : ""}` : form.notes || null,
      p_repair_id: repairId,
      p_repair_issue_id: issue.repair_issue_id,
      p_vendor_id: form.vendor_id || null,
    });
    if (!error) {
      setCostForms((current) => ({ ...current, [issue.repair_issue_id]: createEmptyCostForm() }));
    }
    await finishMutation(error?.message, "Đã tạo khoản chi mới theo hạng mục lỗi.");
  }

  async function addWorkLog(issue: RepairIssueRow, eventType: WorkLogRow["event_type"]) {
    const selectedPlan = selectedPlanForIssue(issue.repair_issue_id);
    if (!selectedPlan) {
      setErrorMessage("Vui lòng chọn công việc xử lý trước khi ghi nhận thực hiện.");
      return;
    }
    if (!canLogExecution(issue)) {
      setErrorMessage("Bạn chưa có quyền cập nhật tiến độ thực hiện cho công việc này.");
      return;
    }
    setIsSaving(true);
    const { error } = await supabase.from("repair_plan_work_logs").insert({
      event_type: eventType,
      plan_id: selectedPlan.plan_id,
      repair_issue_id: issue.repair_issue_id,
    });
    if (!error) {
      const nextIssueStatus = eventType === "COMPLETED" ? "COMPLETED" : "IN_PROGRESS";
      await supabase.from("repair_issues").update({ status: nextIssueStatus }).eq("repair_issue_id", issue.repair_issue_id);
    }
    await finishMutation(
      error?.message,
      eventType === "STARTED"
        ? "Đã bắt đầu công việc."
        : eventType === "PAUSED"
          ? "Đã tạm dừng công việc."
          : eventType === "RESUMED"
            ? "Đã tiếp tục công việc."
            : "Đã hoàn tất công việc.",
    );
  }

  async function saveTransportEvent(issue: RepairIssueRow) {
    const selectedPlan = selectedPlanForIssue(issue.repair_issue_id);
    const form = transportForms[issue.repair_issue_id] ?? emptyTransportForm;
    if (!selectedPlan) {
      setErrorMessage("Vui lòng chọn công việc xử lý trước khi ghi nhận vận chuyển.");
      return;
    }
    if (!canManageTransport()) {
      setErrorMessage("Chỉ admin / điều phối / KTTS mới được cập nhật vận chuyển.");
      return;
    }
    setIsSaving(true);
    const { error } = await supabase.from("repair_plan_transport_events").insert({
      amount_estimated: Number(form.amount_estimated || 0),
      event_at: form.event_at ? new Date(form.event_at).toISOString() : new Date().toISOString(),
      event_type: form.event_type,
      notes: form.notes.trim() || null,
      plan_id: selectedPlan.plan_id,
      repair_issue_id: issue.repair_issue_id,
      status: form.status,
      vendor_id: form.vendor_id || null,
    });
    if (!error) {
      setTransportForms((current) => ({
        ...current,
        [issue.repair_issue_id]: {
          ...emptyTransportForm,
          event_at: new Date().toISOString().slice(0, 16),
        },
      }));
    }
    await finishMutation(error?.message, "Đã lưu sự kiện vận chuyển.");
  }

  function scanRepairUsageQr(issue: RepairIssueRow, event: RepairPartIssueEventRow, value: string) {
    if (!canLogExecution(issue)) {
      setErrorMessage("Bạn chưa có quyền xác nhận vật tư cho hạng mục này.");
      setSuccessMessage(null);
      return;
    }

    const normalizedValue = value.trim();
    const serialUnit = serialUnits.find((unit) => unit.qr_code === normalizedValue || unit.serial_no === normalizedValue);
    if (!serialUnit) {
      setErrorMessage("Không tìm thấy tem QR/serial này trong dữ liệu xuất sửa chữa.");
      setSuccessMessage(null);
      return;
    }
    if (serialUnit.item_id !== event.item_id) {
      setErrorMessage("Tem vừa scan không đúng mặt hàng của dòng vật tư này.");
      setSuccessMessage(null);
      return;
    }

    const issueUnit = issueEventUnits(event.repair_part_issue_event_id).find((unit) => unit.serial_unit_id === serialUnit.serial_unit_id);
    if (!issueUnit) {
      setErrorMessage("Tem này không thuộc phiếu xuất mà thủ kho đã cấp cho hạng mục lỗi này.");
      setSuccessMessage(null);
      return;
    }

    const persistedSerialIds = usageUnitSerialIdsForIssueEvent(event.repair_part_issue_event_id);
    const draft = usageDraftForEvent(event.repair_part_issue_event_id);
    if (persistedSerialIds.has(serialUnit.serial_unit_id) || draft.scanned_serial_unit_ids.includes(serialUnit.serial_unit_id)) {
      setErrorMessage("Tem này đã được scan/xác nhận cho dòng vật tư này.");
      setSuccessMessage(null);
      return;
    }

    const remainingQty = remainingUsageQty(event);
    if (draft.scanned_serial_unit_ids.length >= remainingQty) {
      setErrorMessage("Dòng vật tư này đã scan đủ số lượng cần xác nhận.");
      setSuccessMessage(null);
      return;
    }

    updateUsageDraft(event.repair_part_issue_event_id, {
      scanned_serial_unit_ids: [...draft.scanned_serial_unit_ids, serialUnit.serial_unit_id],
    });
    setErrorMessage(null);
    setSuccessMessage(`Đã scan ${serialUnitLabel(serialUnit)}.`);
  }

  async function confirmRepairPartUsage(issue: RepairIssueRow, part: PartRow, event: RepairPartIssueEventRow) {
    if (!canLogExecution(issue)) {
      setErrorMessage("Bạn chưa có quyền xác nhận vật tư cho hạng mục này.");
      return;
    }
    if (!repair) {
      setErrorMessage("Không tìm thấy phiếu sửa chữa.");
      return;
    }

    const remainingQty = remainingUsageQty(event);
    if (remainingQty <= 0) {
      setErrorMessage("Dòng vật tư này đã được xác nhận đủ.");
      return;
    }

    const draft = usageDraftForEvent(event.repair_part_issue_event_id);
    const requiresScan = itemRequiresUsageScan(event.item_id);
    const qtyConfirmed = requiresScan ? draft.scanned_serial_unit_ids.length : Number(draft.qty_confirmed || remainingQty);

    if (!Number.isFinite(qtyConfirmed) || qtyConfirmed <= 0) {
      setErrorMessage("Vui lòng nhập số lượng xác nhận hợp lệ.");
      return;
    }
    if (qtyConfirmed > remainingQty) {
      setErrorMessage(`Số lượng xác nhận không được vượt quá lượng còn chờ nhận (${formatQty(remainingQty)}).`);
      return;
    }
    if (requiresScan && qtyConfirmed !== remainingQty) {
      setErrorMessage(`Cần scan đủ ${formatQty(remainingQty)} tem trước khi xác nhận.`);
      return;
    }

    setIsSaving(true);
    const { data: usageEvent, error } = await supabase
      .from("repair_part_usage_events")
      .insert({
        asset_id: repair.asset_id || null,
        company_id: repair.company_id,
        confirmed_by: currentUserId || null,
        item_id: event.item_id,
        notes: draft.notes.trim() || null,
        qty_confirmed: qtyConfirmed,
        repair_id: repair.repair_id,
        repair_issue_id: issue.repair_issue_id,
        repair_part_issue_event_id: event.repair_part_issue_event_id,
        repair_part_request_id: part.repair_part_request_id,
        usage_status: qtyConfirmed === Number(event.qty_issued || 0) ? "CONFIRMED_USED" : "PARTIAL_USED",
      })
      .select("repair_part_usage_event_id")
      .single();

    if (error || !usageEvent) {
      await finishMutation(error?.message ?? "Không lưu được xác nhận vật tư.", "");
      return;
    }

    if (requiresScan) {
      const issueUnits = issueEventUnits(event.repair_part_issue_event_id);
      const unitRows = draft.scanned_serial_unit_ids.map((serialUnitId) => {
        const serialUnit = serialUnitById(serialUnitId);
        return {
          qr_code: serialUnit?.qr_code ?? null,
          repair_part_issue_event_unit_id: issueUnits.find((unit) => unit.serial_unit_id === serialUnitId)?.repair_part_issue_event_unit_id ?? null,
          repair_part_usage_event_id: usageEvent.repair_part_usage_event_id,
          serial_no: serialUnit?.serial_no ?? null,
          serial_unit_id: serialUnitId,
        };
      });
      const { error: unitError } = await supabase.from("repair_part_usage_event_units").insert(unitRows);
      if (unitError) {
        await finishMutation(unitError.message, "");
        return;
      }
    }

    setUsageDrafts((current) => ({
      ...current,
      [event.repair_part_issue_event_id]: { notes: "", qty_confirmed: "", scanned_serial_unit_ids: [] },
    }));
    await finishMutation(undefined, "Đã xác nhận vật tư kỹ thuật nhận/lắp.");
  }

  async function finishMutation(error: string | undefined, success: string) {
    setIsSaving(false);
    if (error) {
      setErrorMessage(friendlyRepairError(error));
      setSuccessMessage(null);
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(success);
    await loadData();
  }

  if (isLoading) return <p className="text-sm text-slate-500">Đang tải hồ sơ sửa chữa...</p>;
  if (!repair) return <Notice message={errorMessage ?? "Không tìm thấy hồ sơ sửa chữa."} tone="error" />;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={<Link className="inline-flex h-11 items-center justify-center rounded-[var(--radius-button)] border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50" href="/repair/requests">Quay lại danh sách</Link>}
        description="Theo dõi từng hạng mục lỗi, chẩn đoán, phương án, vật tư, chi phí và thực hiện trong một chuỗi thao tác rõ vai trò."
        eyebrow="Sửa chữa"
        title={`Hồ sơ sửa chữa ${repair.repair_code}`}
      />

      <SummaryPanel className={`grid gap-4 ${summaryCards.length >= 4 ? "md:grid-cols-4" : summaryCards.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {summaryCards.map((card) => (
          <SummaryCard key={card.label} label={card.label} value={card.value} />
        ))}
      </SummaryPanel>

      {visibleSteps.length > 0 ? <SectionShell className="space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h2 className="text-base font-semibold text-slate-950">{stepPanelTitle}</h2>
          <StatusBadge tone="primary">{visibleSteps.length} bước khả dụng</StatusBadge>
        </div>
        <SegmentedTabs
          active={resolvedActiveStep}
          items={visibleSteps.map((step) => ({ label: step.label, value: step.value }))}
          onChange={setActiveStep}
        />
      </SectionShell> : null}

      <Notice message={errorMessage} tone="error" />
      <Notice message={successMessage} tone="success" />

      {repair?.asset_id && (isAdmin || isRepairTech || canCoordinateRepair) ? (
        <AssetComponentInstallPanel assetId={repair.asset_id} onChanged={() => void loadData()} repairId={repairId} />
      ) : null}

      {repair?.asset_id && canHandleStock ? (
        <OldPartRecoveryPanel onChanged={() => void loadData()} repairId={repairId} scopedWarehouseIds={repairScopedWarehouseIds} />
      ) : null}

      {isWaitingFinalAcceptance && canAcceptHandover ? (
        <SectionShell className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-950">Nghiệm thu sau sửa chữa</h2>
            <p className="mt-1 text-sm text-slate-600">Tài sản đã về vận hành từ lúc đội sửa hoàn tất. Người đề xuất xác nhận và đánh giá: Đạt thì đóng phiếu, Không đạt thì trả lại đội sửa.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Đánh giá đội sửa (chất lượng, đúng hẹn)">
              <Select
                includeBlank={false}
                onChange={(value) => setAcceptForm((current) => ({ ...current, rating: value }))}
                options={[
                  { label: "★★★★★ Rất tốt (5)", value: "5" },
                  { label: "★★★★ Tốt (4)", value: "4" },
                  { label: "★★★ Trung bình (3)", value: "3" },
                  { label: "★★ Kém (2)", value: "2" },
                  { label: "★ Rất kém (1)", value: "1" },
                ]}
                value={acceptForm.rating}
              />
            </Field>
            <Field label="Tình trạng tài sản sau sửa">
              <Select
                includeBlank={false}
                onChange={(value) => setAcceptForm((current) => ({ ...current, condition: value }))}
                options={[
                  { label: "Hoạt động bình thường", value: "NORMAL" },
                  { label: "Còn lỗi nhỏ, cần theo dõi", value: "MINOR_FAULT" },
                ]}
                value={acceptForm.condition}
              />
            </Field>
          </div>
          <Field label="Nhận xét nghiệm thu (tùy chọn)">
            <textarea
              className={`${controlClass} min-h-20`}
              onChange={(event) => setAcceptForm((current) => ({ ...current, notes: event.target.value }))}
              placeholder="Ghi nhận xét, vấn đề còn lại nếu có..."
              value={acceptForm.notes}
            />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button disabled={isSaving} onClick={() => confirmAcceptance("PASS")} type="button">
              Nghiệm thu đạt &amp; đóng phiếu
            </Button>
            <Button disabled={isSaving} onClick={() => confirmAcceptance("FAIL")} type="button" variant="danger">
              Không đạt — trả lại đội sửa
            </Button>
          </div>
        </SectionShell>
      ) : null}

      <SectionShell className="space-y-4">
        <button
          aria-expanded={isProblemOverviewOpen}
          className="flex w-full items-center justify-between gap-4 border-b border-slate-200 pb-4 text-left"
          onClick={() => setIsProblemOverviewOpen((current) => !current)}
          type="button"
        >
          <span className="text-base font-semibold text-slate-950">Tổng quan vấn đề</span>
          <span className="text-xl font-semibold leading-none text-slate-500" aria-hidden="true">
            {isProblemOverviewOpen ? "-" : "+"}
          </span>
        </button>
        {isProblemOverviewOpen ? (
          <dl className="grid gap-x-8 gap-y-5 text-sm md:grid-cols-2 xl:grid-cols-4">
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Tài sản</dt>
              <dd className="mt-2 text-sm text-slate-950">{asset ? `${asset.asset_code} - ${asset.asset_name}` : repair.asset_id}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Loại tài sản</dt>
              <dd className="mt-2 text-sm text-slate-950">{asset?.asset_type || "Không có"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Trạng thái tài sản hiện tại</dt>
              <dd className="mt-2 text-sm text-slate-950">{labelAssetStatus(asset?.current_status)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Biển số</dt>
              <dd className="mt-2 text-sm text-slate-950">{asset?.plate_no || "Không có"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Đội sửa chữa phụ trách</dt>
              <dd className="mt-2 text-sm text-slate-950">{repairTeams.find((team) => team.value === repair.assigned_repair_team_id)?.label || "Chưa chọn"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Thời điểm báo</dt>
              <dd className="mt-2 text-sm text-slate-950">{formatDateTime(repair.reported_at)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Mức độ ưu tiên</dt>
              <dd className="mt-2 text-sm text-slate-950">{labelUrgency(repair.urgency)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Số km hiện tại</dt>
              <dd className="mt-2 text-sm text-slate-950">{repair.current_km ?? "Không có"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Địa điểm hư</dt>
              <dd className="mt-2 text-sm text-slate-950">{repair.breakdown_location || "Không có"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Còn chạy được</dt>
              <dd className="mt-2 text-sm text-slate-950">{repair.can_still_run ? "Có" : "Không"}</dd>
            </div>
            <div className="md:col-span-2 xl:col-span-4">
              <div className="grid gap-x-8 gap-y-5 border-t border-slate-200 pt-5 md:grid-cols-3">
                <div>
                  <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Ảnh/video đính kèm</dt>
                  <dd className="mt-2 text-sm text-slate-950">{repair.attachment_note || "Chưa có"}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Triệu chứng tổng quát ban đầu</dt>
                  <dd className="mt-2 text-sm text-slate-950">{repair.symptoms}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Ghi chú</dt>
                  <dd className="mt-2 text-sm text-slate-950">{repair.notes || "Không có"}</dd>
                </div>
              </div>
            </div>
          </dl>
        ) : null}
        <div className="border-t border-slate-200 pt-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Tiến trình xử lý</p>
              <h3 className="mt-1 text-base font-semibold text-slate-950">Theo từng hạng mục lỗi</h3>
            </div>
            <span className="text-sm text-slate-600">{completedIssueCount}/{issues.length} hoàn tất</span>
          </div>

          <div className="mt-4 hidden overflow-x-auto md:block">
            <table className="min-w-full table-fixed border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-xs uppercase tracking-[0.18em] text-slate-500">
                  <th className="w-[20%] px-4 py-3">Bước 2 · Lỗi</th>
                  <th className={`w-[18%] px-4 py-3 ${progressCellClass("diagnosis")}`}>Bước 3 · Chẩn đoán</th>
                  <th className={`w-[18%] px-4 py-3 ${progressCellClass("plan")}`}>Bước 4 · Phương án</th>
                  <th className={`w-[18%] px-4 py-3 ${progressCellClass("materials")}`}>Bước 5 · Vật tư/chi phí</th>
                  <th className={`w-[16%] px-4 py-3 ${progressCellClass("execute")}`}>Bước 6 · Thực hiện</th>
                  <th className="w-[10%] px-4 py-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleIssues.length === 0 ? (
                  <tr>
                    <td className="px-4 py-5 text-slate-500" colSpan={6}>Chưa có hạng mục lỗi thuộc quyền xem.</td>
                  </tr>
                ) : visibleIssues.map((issue) => (
                  <tr
                    className="cursor-pointer align-top hover:bg-slate-50"
                    key={`progress-row-${issue.repair_issue_id}`}
                    onClick={() => setExpandedIssueId(issue.repair_issue_id)}
                  >
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <span className="text-[color:var(--primary)]">#{issue.issue_seq}</span>
                        <span className="font-semibold text-slate-950">{issue.title}</span>
                      </div>
                      <p className="mt-1 text-slate-500">{issue.reported_symptom_detail || issue.notes || "Chưa ghi triệu chứng"} · {issueAssigneeLabel(issue)}</p>
                    </td>
                    <td className={`px-4 py-4 ${progressCellClass("diagnosis")}`}>{diagnosisCompactSummary(issue.repair_issue_id)}</td>
                    <td className={`px-4 py-4 ${progressCellClass("plan")}`}>{planCompactSummary(issue.repair_issue_id)}</td>
                    <td className={`px-4 py-4 ${progressCellClass("materials")}`}>{materialCompactSummary(issue.repair_issue_id)}</td>
                    <td className={`px-4 py-4 ${progressCellClass("execute")}`}>{executionCompactSummary(issue)}</td>
                    <td className="px-4 py-4">
                      <StatusBadge>{statusLabel(issue.status)}</StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-3 divide-y divide-slate-200 md:hidden">
            {visibleIssues.length === 0 ? (
              <p className="py-4 text-sm text-slate-500">Chưa có hạng mục lỗi thuộc quyền xem.</p>
            ) : visibleIssues.map((issue) => (
              <button
                className="w-full py-4 text-left"
                key={`progress-mobile-${issue.repair_issue_id}`}
                onClick={() => setExpandedIssueId(issue.repair_issue_id)}
                type="button"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm text-[color:var(--primary)]">#{issue.issue_seq}</p>
                    <p className="mt-1 font-semibold text-slate-950">{issue.title}</p>
                  </div>
                  <StatusBadge>{statusLabel(issue.status)}</StatusBadge>
                </div>
                <div className="mt-3 space-y-2 text-sm text-slate-600">
                  <p><span className="text-xs uppercase tracking-[0.16em] text-slate-500">Chẩn đoán</span><br />{diagnosisCompactSummary(issue.repair_issue_id)}</p>
                  <p><span className="text-xs uppercase tracking-[0.16em] text-slate-500">Phương án</span><br />{planCompactSummary(issue.repair_issue_id)}</p>
                  <p><span className="text-xs uppercase tracking-[0.16em] text-slate-500">Vật tư</span><br />{materialCompactSummary(issue.repair_issue_id)}</p>
                  <p><span className="text-xs uppercase tracking-[0.16em] text-slate-500">Thực hiện</span><br />{executionCompactSummary(issue)}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </SectionShell>

      {resolvedActiveStep === "accept" ? <SectionShell className="space-y-3">
        <h2 className="text-base font-semibold text-slate-950">Tiếp nhận hồ sơ</h2>
        <p className="mt-2 text-sm text-slate-700">Thời điểm tiếp nhận: {formatDateTime(repair.accepted_at)}</p>
        {canCoordinateRepair ? (
          <Button className="mt-2" disabled={isSaving || hasAccepted} onClick={acceptRepair} type="button">
            {hasAccepted ? "Đã tiếp nhận" : "Tiếp nhận hồ sơ sửa chữa"}
          </Button>
        ) : (
          <p className="mt-3 text-sm text-slate-500">Chỉ điều phối của đội phụ trách được tiếp nhận hồ sơ này.</p>
        )}
      </SectionShell> : null}

      {resolvedActiveStep === "issues" && canCoordinateRepair && hasAccepted ? (
        <SectionShell className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-950">Danh sách hạng mục lỗi</h2>
            <Button
              onClick={() => setShowAddIssueForm((current) => !current)}
              type="button"
              variant="outline"
            >
              {showAddIssueForm ? "Đóng thêm lỗi" : "+ Thêm lỗi"}
            </Button>
          </div>
          {showAddIssueForm ? (
            <form className="mt-4 grid gap-4 border-t border-slate-200 pt-4 md:grid-cols-4" onSubmit={addIssue}>
              <Field label="Tên lỗi"><input className={controlClass} onChange={(event) => setIssueForm((current) => ({ ...current, title: event.target.value }))} placeholder="Ví dụ: Lỗi máy, lỗi điện, lỗi phanh" value={issueForm.title} /></Field>
              <Field label="Ưu tiên">
                <Select
                  includeBlank={false}
                  onChange={(value) => setIssueForm((current) => ({ ...current, priority: value }))}
                  options={urgencyOptions}
                  value={issueForm.priority}
                />
              </Field>
              <Field label="Nhân sự phụ trách"><Select onChange={(value) => setIssueForm((current) => ({ ...current, assigned_technician_id: value }))} options={teamMemberOptions(repair.assigned_repair_team_id || "")} value={issueForm.assigned_technician_id} /></Field>
              <div className="md:col-span-2"><Field label="Triệu chứng chi tiết"><input className={controlClass} onChange={(event) => setIssueForm((current) => ({ ...current, reported_symptom_detail: event.target.value }))} value={issueForm.reported_symptom_detail} /></Field></div>
              <div className="md:col-span-4"><Field label="Ghi chú lỗi"><textarea className={`${controlClass} min-h-20`} onChange={(event) => setIssueForm((current) => ({ ...current, notes: event.target.value }))} value={issueForm.notes} /></Field></div>
              <Button disabled={isSaving} type="submit">Thêm hạng mục lỗi</Button>
            </form>
          ) : null}
        </SectionShell>
      ) : null}

      {resolvedActiveStep !== "accept" ? <div className="space-y-6">
        {issues.filter(canViewIssue).length === 0 ? <p className="border-t border-slate-200 pt-6 text-sm text-slate-500">Không có hạng mục lỗi nào thuộc quyền thao tác của tài khoản này.</p> : null}
        {issues.filter(canViewIssue).map((issue) => {
          const draft = issueDrafts[issue.repair_issue_id] ?? { assigned_technician_id: "", notes: "", priority: "NORMAL", reported_symptom_detail: "", title: "" };
          const diagForm = diagnosisForms[issue.repair_issue_id] ?? emptyDiagnosisForm;
          const planForm = planForms[issue.repair_issue_id] ?? emptyPlanForm;
          const partFormRows = partForms[issue.repair_issue_id] ?? createEmptyPartForm();
          const costForm = costForms[issue.repair_issue_id] ?? createEmptyCostForm();
          const transportForm = transportForms[issue.repair_issue_id] ?? { ...emptyTransportForm, event_at: new Date().toISOString().slice(0, 16) };
          const selectedPlan = selectedPlanForIssue(issue.repair_issue_id);
          const issuePartRows = issueParts(issue.repair_issue_id, selectedPlan?.plan_id);
          const issuedPartRows = issuePartRows.flatMap((part) => issueEventsForPart(part.repair_part_request_id).map((event) => ({ event, part })));
          const allIssuePartRows = issueParts(issue.repair_issue_id);
          const pendingIssueUsageQty = allIssuePartRows
            .flatMap((part) => issueEventsForPart(part.repair_part_request_id))
            .reduce((total, event) => total + remainingUsageQty(event), 0);
          const issueInternalCost = internalCostForIssue(issue.repair_issue_id, selectedPlan?.plan_id);
          const selectedPlanWorkLogs = planWorkLogs(selectedPlan?.plan_id);
          const selectedPlanTransportEvents = planTransportEvents(selectedPlan?.plan_id);
          const canWorkCurrentIssue = canWorkIssue(issue);
          const hasDiagnosis = issueDiagnoses(issue.repair_issue_id).length > 0;
          const hasPlan = issuePlans(issue.repair_issue_id).length > 0;
          const canCreatePartForIssue = canWorkCurrentIssue && hasPartPrerequisites(issue.repair_issue_id);
          const canCreateCostForIssue = canManageRepairCosts && hasCostPrerequisites(issue.repair_issue_id);
          const canCreateExecutionForIssue = canLogExecution(issue) && hasPlan;
          const canCreateTransportForIssue = canManageTransport() && hasPlan;
          const isExpanded = expandedIssueId === issue.repair_issue_id;
          const assignedTechnician = teamMemberOptions(issue.assigned_repair_team_id || repair.assigned_repair_team_id || "").find((member) => member.value === draft.assigned_technician_id)?.label || "Chưa phân công";
          const currentDiagnosisLabel = hasDiagnosis ? "Đã có chẩn đoán" : "Chưa chẩn đoán";
          const currentPlanLabel = hasPlan ? "Đã có phương án" : "Chưa có phương án";

          return (
            <section className="space-y-4 border-t border-slate-200 pt-6" key={issue.repair_issue_id}>
              <div className="flex items-start justify-between gap-4">
                <button
                  className="flex-1 text-left"
                  onClick={() => setExpandedIssueId((current) => (current === issue.repair_issue_id ? null : issue.repair_issue_id))}
                  type="button"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <p className="text-sm font-medium text-[color:var(--primary)]">Hạng mục lỗi #{issue.issue_seq}</p>
                    <span className="text-lg font-semibold text-slate-950">{issue.title}</span>
                    <StatusBadge>{labelUrgency(issue.priority)}</StatusBadge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                    <span className="whitespace-nowrap">{draft.reported_symptom_detail || "Chưa có triệu chứng chi tiết"}</span>
                    <span className="text-slate-300">•</span>
                    <span className="whitespace-nowrap">{assignedTechnician}</span>
                    <span className="text-slate-300">•</span>
                    <span className="whitespace-nowrap">{currentDiagnosisLabel}</span>
                    <span className="text-slate-300">•</span>
                    <span className="whitespace-nowrap">{currentPlanLabel}</span>
                    <span className="text-slate-300">•</span>
                    <span className="whitespace-nowrap">{allIssuePartRows.length} vật tư</span>
                    <span className="text-slate-300">•</span>
                    <span className="whitespace-nowrap">{issueCosts(issue.repair_issue_id).length} khoản chi</span>
                  </div>
                </button>
                {resolvedActiveStep === "issues" && canCoordinateRepair ? (
                  <div className="relative">
                    <Button
                      aria-label="Mở menu hạng mục lỗi"
                      className="h-10 w-10 text-lg text-slate-500"
                      onClick={() => setIssueActionMenuId((current) => current === issue.repair_issue_id ? null : issue.repair_issue_id)}
                      type="button"
                      variant="ghost"
                    >
                      ⋮
                    </Button>
                    {issueActionMenuId === issue.repair_issue_id ? (
                      <MenuFlyout className="z-10">
                        <Button
                          className="w-full justify-start"
                          onClick={() => {
                            setExpandedIssueId(issue.repair_issue_id);
                            setIssueActionMenuId(null);
                          }}
                          size="sm"
                          type="button"
                          variant="ghost"
                        >
                          Chỉnh sửa
                        </Button>
                        <Button
                          className="mt-1 w-full justify-start"
                          onClick={() => deleteIssue(issue)}
                          size="sm"
                          type="button"
                          variant="danger"
                        >
                          Xóa
                        </Button>
                      </MenuFlyout>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {isExpanded ? (
                <>
                  {resolvedActiveStep === "issues" && canCoordinateRepair ? <SummaryPanel className="grid gap-4 md:grid-cols-4">
                    <Field label="Tên lỗi"><input className={controlClass} disabled={!canCoordinateRepair} onChange={(event) => setIssueDrafts((current) => ({ ...current, [issue.repair_issue_id]: { ...draft, title: event.target.value } }))} value={draft.title} /></Field>
                        <Field label="Ưu tiên"><Select disabled={!canCoordinateRepair} includeBlank={false} onChange={(value) => setIssueDrafts((current) => ({ ...current, [issue.repair_issue_id]: { ...draft, priority: value } }))} options={urgencyOptions} value={draft.priority} /></Field>
                    <Field label="Nhân sự phụ trách"><Select disabled={!canCoordinateRepair} onChange={(value) => setIssueDrafts((current) => ({ ...current, [issue.repair_issue_id]: { ...draft, assigned_technician_id: value } }))} options={teamMemberOptions(issue.assigned_repair_team_id || repair.assigned_repair_team_id || "")} value={draft.assigned_technician_id} /></Field>
                    <div className="md:col-span-2"><Field label="Triệu chứng chi tiết"><input className={controlClass} disabled={!canCoordinateRepair} onChange={(event) => setIssueDrafts((current) => ({ ...current, [issue.repair_issue_id]: { ...draft, reported_symptom_detail: event.target.value } }))} value={draft.reported_symptom_detail} /></Field></div>
                    <div className="md:col-span-4"><Field label="Ghi chú lỗi"><textarea className={`${controlClass} min-h-20`} disabled={!canCoordinateRepair} onChange={(event) => setIssueDrafts((current) => ({ ...current, [issue.repair_issue_id]: { ...draft, notes: event.target.value } }))} value={draft.notes} /></Field></div>
                    {canCoordinateRepair ? <div className="md:col-span-4 flex justify-end"><Button disabled={isSaving} onClick={() => updateIssue(issue)} type="button">Cập nhật hạng mục lỗi</Button></div> : null}
                  </SummaryPanel> : (
                    <div className="border-b border-slate-200 pb-4 text-sm text-slate-700">
                      {issue.notes ? <p><span className="font-semibold">Ghi chú lỗi:</span> {issue.notes}</p> : null}
                    </div>
                  )}

                  {!hasAccepted ? (
                    <div className="border-b border-slate-200 pb-4 text-sm text-slate-600">
                      Hạng mục này sẽ được xử lý sau khi điều phối đội tiếp nhận hồ sơ.
                    </div>
                  ) : null}

                  {resolvedActiveStep === "diagnosis" && hasAccepted && (canWorkCurrentIssue || issueDiagnoses(issue.repair_issue_id).length > 0) ? <div className="space-y-5 border-t border-slate-200 pt-5">
                {canWorkCurrentIssue ? (
                  <SectionShell className="space-y-0 px-0 py-0">
                    <button
                      className="flex w-full items-center justify-between px-5 py-4 text-left"
                      onClick={() => setOpenDiagnosisComposerByIssue((current) => ({ ...current, [issue.repair_issue_id]: !current[issue.repair_issue_id] }))}
                      type="button"
                    >
                      <span className="font-semibold text-slate-950">Tạo chẩn đoán</span>
                      <span className="text-lg font-semibold text-slate-500">{openDiagnosisComposerByIssue[issue.repair_issue_id] ? "▾" : "▸"}</span>
                    </button>

                    {openDiagnosisComposerByIssue[issue.repair_issue_id] ? (
                      <>
                        <div className="grid gap-4 border-t border-slate-200 px-5 py-5 md:grid-cols-2">
                          <Field label="Nhóm lỗi">
                            <input className={controlClass} onChange={(event) => setDiagnosisForms((current) => ({ ...current, [issue.repair_issue_id]: { ...diagForm, fault_group: event.target.value } }))} placeholder="Ví dụ: động cơ, điện, thủy lực..." value={diagForm.fault_group} />
                          </Field>
                          <Field label="Mức độ">
                            <input className={controlClass} onChange={(event) => setDiagnosisForms((current) => ({ ...current, [issue.repair_issue_id]: { ...diagForm, severity: event.target.value } }))} placeholder="Ví dụ: nhẹ, nặng, khẩn..." value={diagForm.severity} />
                          </Field>
                          <Field label="Nguyên nhân sơ bộ">
                            <textarea className={`${controlClass} min-h-28`} onChange={(event) => setDiagnosisForms((current) => ({ ...current, [issue.repair_issue_id]: { ...diagForm, preliminary_cause: event.target.value } }))} placeholder="Mô tả nguyên nhân kỹ thuật sơ bộ..." value={diagForm.preliminary_cause} />
                          </Field>
                          <div>
                            <Field label="Thời gian dừng dự kiến">
                              <div className="grid grid-cols-[minmax(0,1fr)_180px] gap-3">
                                <input className={controlClass} min="0" onChange={(event) => setDiagnosisForms((current) => ({ ...current, [issue.repair_issue_id]: { ...diagForm, estimated_downtime_value: event.target.value } }))} placeholder="Nhập số" type="number" value={diagForm.estimated_downtime_value} />
                                <Select includeBlank={false} onChange={(value) => setDiagnosisForms((current) => ({ ...current, [issue.repair_issue_id]: { ...diagForm, estimated_downtime_unit: value } }))} options={downtimeUnitOptions} value={diagForm.estimated_downtime_unit} />
                              </div>
                            </Field>
                          </div>
                        </div>

                        <div className="border-t border-slate-200 px-5 py-5">
                          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Quyết định vận hành</p>
                          <div className="mt-3 grid gap-3 md:grid-cols-3">
                            <DiagnosisDecisionCard checked={diagForm.can_run} label="Xe còn chạy được" onChange={(checked) => setDiagnosisForms((current) => ({ ...current, [issue.repair_issue_id]: { ...diagForm, can_run: checked } }))} />
                            <DiagnosisDecisionCard checked={diagForm.need_stop_asset} label="Cần dừng xe/tài sản" onChange={(checked) => setDiagnosisForms((current) => ({ ...current, [issue.repair_issue_id]: { ...diagForm, need_stop_asset: checked } }))} />
                            <DiagnosisDecisionCard checked={diagForm.need_deeper_inspection} label="Cần kiểm tra sâu" onChange={(checked) => setDiagnosisForms((current) => ({ ...current, [issue.repair_issue_id]: { ...diagForm, need_deeper_inspection: checked } }))} />
                          </div>
                        </div>

                        <div className="border-t border-slate-200 px-5 py-5">
                          <Field label="Ghi chú chẩn đoán">
                            <textarea className={`${controlClass} min-h-24`} onChange={(event) => setDiagnosisForms((current) => ({ ...current, [issue.repair_issue_id]: { ...diagForm, notes: event.target.value } }))} placeholder="Lưu ý kỹ thuật, khuyến cáo an toàn, điều kiện vận hành tạm..." value={diagForm.notes} />
                          </Field>
                        </div>

                        <div className="flex justify-end border-t border-slate-200 px-5 py-4">
                          <Button disabled={isSaving || !hasAccepted} onClick={() => addDiagnosis(issue)} type="button">Lưu chẩn đoán mới</Button>
                        </div>
                      </>
                    ) : null}
                  </SectionShell>
                ) : null}

                <SectionShell className="space-y-0 px-0 py-0">
                  <button
                    className="flex w-full items-center justify-between px-5 py-4 text-left"
                    onClick={() => setOpenDiagnosisHistoryByIssue((current) => ({ ...current, [issue.repair_issue_id]: !current[issue.repair_issue_id] }))}
                    type="button"
                  >
                    <span className="font-semibold text-slate-950">Lịch sử chẩn đoán</span>
                    <span className="text-lg font-semibold text-slate-500">{openDiagnosisHistoryByIssue[issue.repair_issue_id] ? "▾" : "▸"}</span>
                  </button>
                  {openDiagnosisHistoryByIssue[issue.repair_issue_id] ? (
                    <div className="space-y-3 border-t border-slate-200 px-5 py-4">
                      {issueDiagnoses(issue.repair_issue_id).length === 0 ? <p className="text-sm text-slate-500">Chưa có chẩn đoán.</p> : issueDiagnoses(issue.repair_issue_id).map((diagnosis) => (
                        <div className={`rounded-xl border p-4 ${diagnosis.is_current ? "border-teal-200 bg-teal-50" : "border-slate-200 bg-slate-50"}`} key={diagnosis.diagnosis_id}>
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-semibold text-slate-950">Lần #{diagnosis.diagnosis_seq}</p>
                                {diagnosis.is_current ? <StatusBadge tone="primary">Hiện hành</StatusBadge> : null}
                              </div>
                              <p className="mt-1 text-sm text-slate-700">{diagnosis.fault_group || "Chưa ghi nhóm lỗi"} • {diagnosis.severity || "Chưa ghi mức độ"}</p>
                            </div>
                            {!diagnosis.is_current && canWorkCurrentIssue ? <Button onClick={() => markDiagnosisCurrent(diagnosis)} size="sm" type="button" variant="outline">Chọn hiện hành</Button> : null}
                          </div>
                          <div className="mt-3 grid gap-3 text-sm md:grid-cols-2">
                            <InfoMini label="Nguyên nhân sơ bộ" value={diagnosis.preliminary_cause || "Chưa ghi"} />
                            <InfoMini label="Thời gian dừng dự kiến" value={diagnosis.estimated_downtime || "Chưa ghi"} />
                            <InfoMini label="Cờ vận hành" value={[diagnosis.can_run ? "Còn chạy được" : "Không chạy được", diagnosis.need_stop_asset ? "Cần dừng xe" : null, diagnosis.need_deeper_inspection ? "Cần kiểm tra sâu" : null].filter(Boolean).join(" • ")} />
                            <InfoMini label="Ghi chú" value={diagnosis.notes || "Chưa ghi"} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </SectionShell>
                  </div> : null}

                  {resolvedActiveStep === "plan" && hasDiagnosis && (canWorkCurrentIssue || issuePlans(issue.repair_issue_id).length > 0) ? <div className="space-y-4 border-t border-slate-200 pt-4">
                <SectionHeader title="Công việc và phương án xử lý" />
                {canWorkCurrentIssue ? (
                  <SummaryPanel className="grid gap-4 md:grid-cols-3">
                    <Field label="Tên vấn đề / công việc"><input className={controlClass} onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, work_title: event.target.value } }))} placeholder="Ví dụ: Lọc nhớt, động cơ, gia công bề mặt..." value={planForm.work_title} /></Field>
                    <Field label="Loại phương án"><Select includeBlank={false} onChange={(value) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, plan_type: value } }))} options={planTypeOptions} value={planForm.plan_type} /></Field>
                    <Field label="Cách thực hiện"><Select includeBlank={false} onChange={(value) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, execution_mode: value } }))} options={executionModeOptions} value={planForm.execution_mode} /></Field>
                    <Field label="Thời gian dừng dự kiến"><input className={controlClass} onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, estimated_downtime: event.target.value } }))} value={planForm.estimated_downtime} /></Field>
                    {canManageRepairCosts ? <Field label="Chi phí dự kiến"><input className={controlClass} min="0" onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, estimated_cost: event.target.value } }))} type="number" value={planForm.estimated_cost} /></Field> : null}
                    <div className="flex flex-wrap items-center gap-4 text-sm font-medium text-slate-800 md:col-span-3">
                      <label className="flex items-center gap-2"><input checked={planForm.need_parts} onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, need_parts: event.target.checked } }))} type="checkbox" />Cần vật tư</label>
                      <label className="flex items-center gap-2"><input checked={planForm.need_service} onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, need_service: event.target.checked } }))} type="checkbox" />Có dịch vụ/gia công ngoài</label>
                      {canManageRepairCosts ? <label className="flex items-center gap-2"><input checked={planForm.need_cost} onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, need_cost: event.target.checked } }))} type="checkbox" />Cần lập khoản chi</label> : null}
                    </div>
                    <div className="md:col-span-3"><Field label="Mô tả cách xử lý"><textarea className={`${controlClass} min-h-24`} onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, work_detail: event.target.value } }))} placeholder="Mô tả rõ công việc xử lý, phần nội bộ làm gì, phần nào cần gửi ngoài/gia công..." value={planForm.work_detail} /></Field></div>
                    <div className="md:col-span-3 flex justify-end">
                      <Button disabled={isSaving || issueDiagnoses(issue.repair_issue_id).length === 0} onClick={() => addPlan(issue)} type="button">Thêm công việc xử lý</Button>
                    </div>
                  </SummaryPanel>
                ) : null}
                <div className="space-y-2 text-sm text-slate-700">
                  {issuePlans(issue.repair_issue_id).length === 0 ? <p className="text-slate-500">Chưa có công việc xử lý.</p> : issuePlans(issue.repair_issue_id).map((plan) => (
                    <SummaryPanel className={`${plan.is_selected ? "border-teal-300 bg-teal-50/40" : ""}`} key={plan.plan_id}>
                      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                        <div className="space-y-1">
                          <p className="font-medium text-slate-950">#{plan.plan_seq} {planTitle(plan)}</p>
                          <div className="flex flex-wrap gap-2 text-xs font-medium text-slate-600">
                            <StatusBadge>{labelPlanType(plan.plan_type)}</StatusBadge>
                            <StatusBadge>{labelExecutionMode(plan.execution_mode)}</StatusBadge>
                            {plan.need_parts ? <StatusBadge>Có vật tư</StatusBadge> : null}
                            {plan.need_service ? <StatusBadge>Có dịch vụ ngoài</StatusBadge> : null}
                            {canManageRepairCosts && plan.need_cost ? <StatusBadge>Có khoản chi</StatusBadge> : null}
                          </div>
                          {parsePlanContent(plan.notes).detail ? <p className="text-sm text-slate-600">{parsePlanContent(plan.notes).detail}</p> : null}
                        </div>
                        <div className="flex flex-col items-start gap-2 md:items-end">
                          {canManageRepairCosts ? <p className="text-sm text-slate-600">{formatMoney(plan.estimated_cost)}</p> : null}
                          {plan.is_selected ? <StatusBadge tone="primary">Đang thao tác</StatusBadge> : null}
                          {!plan.is_selected && (canWorkCurrentIssue || canManageRepairCosts) ? <Button onClick={() => markPlanSelected(plan)} size="sm" type="button" variant="outline">Chọn công việc này</Button> : null}
                        </div>
                      </div>
                    </SummaryPanel>
                  ))}
                </div>
                  </div> : null}

                  {resolvedActiveStep === "materials" && hasPlan && (canWorkCurrentIssue || issuePartRows.length > 0) ? <div className="space-y-4 border-t border-slate-200 pt-5">
                <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
                  <div>
                    <h3 className="font-semibold text-slate-950">Nhu cầu vật tư</h3>
                  </div>
                  {issuePartRows.length > 0 ? <span className="text-sm font-medium text-slate-500">{issuePartRows.length} dòng đã lưu</span> : null}
                </div>

                {!hasPartPrerequisites(issue.repair_issue_id) ? <p className="text-sm text-slate-500">Chưa mở tạo vật tư.</p> : null}
                {canWorkCurrentIssue ? (
                  <>
                    <div className="relative z-20 hidden overflow-visible md:block">
                      <table className="min-w-full divide-y divide-slate-200 text-sm">
                        <thead className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                          <tr>
                            <th className="px-3 py-3">Hàng hóa</th>
                            <th className="w-40 px-3 py-3">Số lượng</th>
                            <th className="px-3 py-3">Ghi chú</th>
                            <th className="w-16 px-3 py-3 text-right"> </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {partFormRows.map((row) => (
                            <tr key={row.draft_id}>
                              <td className="relative z-20 min-w-72 px-3 py-3 align-top">
                                <RepairPartLookup
                                  disabled={!canCreatePartForIssue}
                                  onChange={(patch) => updatePartDraft(issue.repair_issue_id, row.draft_id, patch)}
                                  options={items}
                                  value={row}
                                />
                              </td>
                              <td className="px-3 py-3 align-top">
                                <input className={controlClass} disabled={!canCreatePartForIssue} min="0.0001" onChange={(event) => updatePartDraft(issue.repair_issue_id, row.draft_id, { qty_requested: event.target.value })} step="0.0001" type="number" value={row.qty_requested} />
                              </td>
                              <td className="px-3 py-3 align-top">
                                <input className={controlClass} disabled={!canCreatePartForIssue} onChange={(event) => updatePartDraft(issue.repair_issue_id, row.draft_id, { request_note: event.target.value })} placeholder="Ví dụ: gấp, ưu tiên trước, thay đồng bộ..." value={row.request_note} />
                              </td>
                              <td className="px-3 py-3 text-right align-top">
                                <button className="text-sm font-semibold text-slate-400 hover:text-rose-600 disabled:opacity-40" disabled={!canCreatePartForIssue || partFormRows.length === 1} onClick={() => removePartDraft(issue.repair_issue_id, row.draft_id)} type="button">×</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="space-y-3 md:hidden">
                      {partFormRows.map((row, index) => (
                        <div className="space-y-3 border-b border-slate-200 pb-4 last:border-b-0" key={row.draft_id}>
                          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Dòng {index + 1}</div>
                          <RepairPartLookup
                            disabled={!canCreatePartForIssue}
                            onChange={(patch) => updatePartDraft(issue.repair_issue_id, row.draft_id, patch)}
                            options={items}
                            value={row}
                          />
                          <div className="grid grid-cols-1 gap-3">
                            <input className={`${controlClass} h-12 text-base`} disabled={!canCreatePartForIssue} min="0.0001" onChange={(event) => updatePartDraft(issue.repair_issue_id, row.draft_id, { qty_requested: event.target.value })} placeholder="Số lượng" step="0.0001" type="number" value={row.qty_requested} />
                            <input className={`${controlClass} h-12 text-base`} disabled={!canCreatePartForIssue} onChange={(event) => updatePartDraft(issue.repair_issue_id, row.draft_id, { request_note: event.target.value })} placeholder="Ghi chú" value={row.request_note} />
                          </div>
                          <div className="flex justify-end">
                            <button className="rounded-full px-3 py-2 text-sm font-semibold text-slate-400 disabled:opacity-40" disabled={!canCreatePartForIssue || partFormRows.length === 1} onClick={() => removePartDraft(issue.repair_issue_id, row.draft_id)} type="button">Xóa dòng</button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <Button disabled={!canCreatePartForIssue} onClick={() => appendPartDraft(issue.repair_issue_id)} type="button" variant="outline">Thêm dòng</Button>
                      <Button disabled={isSaving || !canCreatePartForIssue} onClick={() => addParts(issue)} type="button">Lưu nhu cầu vật tư</Button>
                    </div>
                  </>
                ) : null}
                  </div> : null}

                  {resolvedActiveStep === "materials" && issuePartRows.length > 0 ? canHandleStock ? (isWarehouseOnly || canHandleStock) ? <div className="space-y-4 border-t border-slate-200 pt-5">
                <SectionHeader
                  actions={<Link href={`/inventory/issue?mode=repair&repair_id=${repairId}`} rel="noreferrer" target="_blank"><Button type="button">Mở tab xuất kho</Button></Link>}
                  title="Đề xuất chờ xuất kho"
                />
                <div className="space-y-3">
                  {issuePartRows.map((part) => {
                    const remainingQty = remainingPartQty(part);
                    return (
                      <SummaryPanel className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between" key={part.repair_part_request_id}>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[color:var(--primary)]">{repair?.repair_code} · lỗi #{issue.issue_seq}</p>
                          <h4 className="mt-1 text-base font-semibold text-slate-950">{labelRepairPartRow(part, itemLabels)}</h4>
                          {part.request_note ? <p className="mt-1 text-sm text-slate-500">{part.request_note}</p> : null}
                          {part.pending_catalog_match || !part.item_id ? <p className="mt-1 text-sm text-amber-700">Dòng tay đang chờ KTMH chuẩn hóa về danh mục trước khi xuất kho.</p> : null}
                          <div className="mt-2 flex flex-wrap gap-2 text-sm text-slate-600">
                            <span>Yêu cầu <span className="font-semibold text-slate-950">{formatQty(part.qty_requested)}</span></span>
                            <span>Đã xuất <span className="font-semibold text-slate-950">{formatQty(part.qty_issued)}</span></span>
                            <span>Còn cấp <span className="font-semibold text-slate-950">{formatQty(remainingQty)}</span></span>
                          </div>
                        </div>
                        {part.item_id ? <Link href={`/inventory/issue?mode=repair&repair_id=${repairId}&part_request_id=${part.repair_part_request_id}`} rel="noreferrer" target="_blank"><Button type="button" variant="outline">Xuất hàng</Button></Link> : <Button disabled type="button" variant="outline">Chờ KTMH</Button>}
                      </SummaryPanel>
                    );
                  })}
                </div>
                  </div> : <div className="space-y-3 border-t border-slate-200 pt-5">
                <SectionHeader title="Bảng xử lý kho" />
                <div className="space-y-4 md:hidden">
                  {issuePartRows.length === 0 ? <p className="text-sm text-slate-500">Chưa có vật tư.</p> : issuePartRows.map((part) => {
                    if (!part.item_id) {
                      const remainingQty = remainingPartQty(part);
                      return (
                        <div className="space-y-3 border-b border-slate-200 pb-4 last:border-b-0" key={part.repair_part_request_id}>
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-semibold text-slate-950">{labelRepairPartRow(part, itemLabels)}</div>
                              <div className="mt-1 text-sm text-slate-500">Yêu cầu {formatQty(part.qty_requested)} • Đã xuất {formatQty(part.qty_issued)} • Còn cấp {formatQty(remainingQty)}</div>
                              <div className="mt-1 text-sm text-amber-700">Dòng tay đang chờ KTMH chuẩn hóa, chưa thể giữ/xuất từ kho.</div>
                            </div>
                          </div>
                        </div>
                      );
                    }
                    const source = sourceDraftForPart(part);
                    const rowWarehouses = warehouseOptionsForPart(part);
                    const rowLocations = locationOptionsForPart(part, source.warehouse_id);
                    const sourceLocked = !canHandleStock || part.qty_reserved > 0 || part.qty_issued > 0;
                    const balances = availableSourceBalances(part);
                    const remainingQty = remainingPartQty(part);
                    return (
                      <div className="space-y-3 border-b border-slate-200 pb-4 last:border-b-0" key={part.repair_part_request_id}>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="font-semibold text-slate-950">{labelRepairPartRow(part, itemLabels)}</div>
                            <div className="mt-1 text-sm text-slate-500">Yêu cầu {formatQty(part.qty_requested)} • Đã xuất {formatQty(part.qty_issued)} • Còn cấp {formatQty(remainingQty)}</div>
                          </div>
                          <div className="relative">
                            <button
                              aria-label="Mở thao tác kho"
                              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-xl font-semibold leading-none text-slate-500"
                              onClick={() => setOpenWarehouseActionId((current) => current === part.repair_part_request_id ? null : part.repair_part_request_id)}
                              type="button"
                            >
                              ⋮
                            </button>
                            {openWarehouseActionId === part.repair_part_request_id ? (
                              <MenuFlyout className="top-12 z-20">
                                <MenuAction disabled={isSaving || part.qty_reserved > 0 || part.qty_issued > 0} onClick={() => { setOpenWarehouseActionId(null); void savePartSource(part); }}>
                                  Lưu nguồn
                                </MenuAction>
                                <MenuAction disabled={isSaving || !partHasSelectedSource(part) || part.qty_requested - part.qty_reserved - part.qty_issued <= 0} onClick={() => { setOpenWarehouseActionId(null); void reservePart(part); }} tone="primary">
                                  Giữ
                                </MenuAction>
                                <MenuAction disabled={isSaving || part.qty_reserved <= 0} onClick={() => { setOpenWarehouseActionId(null); void releasePart(part); }} tone="warning">
                                  Hủy giữ
                                </MenuAction>
                              </MenuFlyout>
                            ) : null}
                          </div>
                        </div>
                        {balances.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {balances.map((balance) => {
                              const active = balance.warehouse_id === source.warehouse_id && balance.location_id === source.location_id;
                              const locationMeta = findLocationMeta(balance.location_id);
                              return (
                                <button
                                  className={`rounded-full border px-3 py-2 text-left text-xs font-semibold ${active ? "border-teal-700 bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}
                                  disabled={sourceLocked}
                                  key={`${balance.warehouse_id}-${balance.location_id}`}
                                  onClick={() => setSourceDrafts((current) => ({
                                    ...current,
                                    [part.repair_part_request_id]: {
                                      ...source,
                                      location_id: String(balance.location_id ?? ""),
                                      location_qr: locationMeta?.qrCode ?? "",
                                      warehouse_id: String(balance.warehouse_id ?? locationMeta?.warehouseId ?? ""),
                                    },
                                  }))}
                                  type="button"
                                >
                                  {sourceBalanceLabel(balance)} · {formatQty(availableStockQty(balance))}
                                </button>
                              );
                            })}
                          </div>
                        ) : <p className="text-sm text-rose-600">Mặt hàng này chưa có tồn khả dụng ở kho/kệ nào.</p>}
                        <div className="grid grid-cols-1 gap-3">
                          <div className="flex flex-col gap-2">
                            <label className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Quét kệ</label>
                            <div className="flex gap-2">
                              <input
                                className={`${controlClass} h-12 text-base`}
                                disabled={sourceLocked}
                                onChange={(event) => {
                                  const qrValue = event.target.value;
                                  const matchedLocation = availableLocationByQr(part, qrValue);
                                  setSourceDrafts((current) => ({
                                    ...current,
                                    [part.repair_part_request_id]: {
                                      ...source,
                                      location_id: matchedLocation?.value ?? source.location_id,
                                      location_qr: qrValue,
                                      warehouse_id: matchedLocation?.warehouseId ?? source.warehouse_id,
                                    },
                                  }));
                                }}
                                placeholder="Quét QR kệ"
                                value={source.location_qr}
                              />
                              {!sourceLocked ? (
                                <QrScannerButton
                                  buttonClassName="inline-flex h-12 min-w-28 items-center justify-center rounded-full bg-teal-700 px-4 text-sm font-semibold text-white"
                                  onScan={(value) => {
                                    const matchedLocation = availableLocationByQr(part, value);
                                    setSourceDrafts((current) => ({
                                      ...current,
                                      [part.repair_part_request_id]: {
                                        ...source,
                                        location_id: matchedLocation?.value ?? source.location_id,
                                        location_qr: value.toUpperCase(),
                                        warehouse_id: matchedLocation?.warehouseId ?? source.warehouse_id,
                                      },
                                    }));
                                  }}
                                />
                              ) : null}
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div className="flex flex-col gap-2">
                              <label className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Kho</label>
                              <Select disabled={sourceLocked} onChange={(value) => setSourceDrafts((current) => ({ ...current, [part.repair_part_request_id]: { ...source, location_id: "", location_qr: "", warehouse_id: value } }))} options={rowWarehouses} value={source.warehouse_id} />
                            </div>
                            <div className="flex flex-col gap-2">
                              <label className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Kệ / vị trí</label>
                              <Select
                                disabled={sourceLocked}
                                onChange={(value) => {
                                  const locationMeta = rowLocations.find((location) => location.value === value);
                                  setSourceDrafts((current) => ({
                                    ...current,
                                    [part.repair_part_request_id]: {
                                      ...source,
                                      location_id: value,
                                      location_qr: locationMeta?.qrCode ?? "",
                                      warehouse_id: locationMeta?.warehouseId ?? source.warehouse_id,
                                    },
                                  }));
                                }}
                                options={rowLocations}
                                value={source.location_id}
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-[1fr_auto] gap-3">
                            <div className="flex flex-col gap-2">
                              <label className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">SL thực xuất</label>
                              <input
                                className={`${controlClass} h-12 text-base`}
                                disabled={isSaving}
                                min="0"
                                onChange={(event) => setSourceDrafts((current) => ({ ...current, [part.repair_part_request_id]: { ...source, issue_qty: event.target.value } }))}
                                step="0.0001"
                                type="number"
                                value={source.issue_qty}
                              />
                            </div>
                            <Button className="self-end" disabled={isSaving || !partHasSelectedSource(part) || remainingQty <= 0} onClick={() => void directIssuePart(part)} type="button">Xuất</Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden overflow-x-auto md:block">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr><th className="px-3 py-3">Hàng hóa</th><th className="px-3 py-3">Tồn theo kệ</th><th className="px-3 py-3">Kho</th><th className="px-3 py-3">Vị trí</th><th className="px-3 py-3">SL thực xuất</th><th className="px-3 py-3">Đã xuất</th><th className="w-14 px-3 py-3 text-right"> </th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {issuePartRows.length === 0 ? <tr><td className="px-3 py-4 text-slate-500" colSpan={7}>Chưa có vật tư.</td></tr> : issuePartRows.map((part) => {
                      if (!part.item_id) {
                        const remainingQty = remainingPartQty(part);
                        return (
                          <tr key={part.repair_part_request_id}>
                            <td className="px-3 py-3 align-top">
                              <div className="font-medium text-slate-900">{labelRepairPartRow(part, itemLabels)}</div>
                              <div className="mt-1 text-xs text-amber-700">Chờ KTMH chuẩn hóa về danh mục</div>
                              {part.request_note ? <div className="mt-1 text-xs text-slate-500">{part.request_note}</div> : null}
                            </td>
                            <td className="px-3 py-3 text-slate-500" colSpan={5}>
                              Chưa thể chọn nguồn kho cho đến khi dòng tay được KTMH gán vào vật tư danh mục.
                            </td>
                            <td className="px-3 py-3 text-right text-slate-500">
                              {formatQty(remainingQty)}
                            </td>
                          </tr>
                        );
                      }
                      const source = sourceDraftForPart(part);
                      const rowWarehouses = warehouseOptionsForPart(part);
                      const rowLocations = locationOptionsForPart(part, source.warehouse_id);
                      const balances = availableSourceBalances(part);
                      const selectedLocation = rowLocations.find((location) => location.value === source.location_id);
                      const selectedLocationQr = selectedLocation?.qrCode ?? "";
                      const hasSourceDraft = partHasSelectedSource(part);
                      const remainingQty = remainingPartQty(part);
                      return (
                        <tr key={part.repair_part_request_id}>
                          <td className="px-3 py-3 align-top">
                            <div className="font-medium text-slate-900">{labelRepairPartRow(part, itemLabels)}</div>
                            <div className="mt-1 text-xs text-slate-500">Yêu cầu {formatQty(part.qty_requested)} • Còn cấp {formatQty(remainingQty)}</div>
                            {part.request_note ? <div className="mt-1 text-xs text-slate-500">{part.request_note}</div> : null}
                          </td>
                          <td className="min-w-72 px-3 py-3 align-top">
                            {balances.length === 0 ? <span className="text-sm text-rose-600">Chưa có tồn khả dụng</span> : (
                              <div className="flex flex-wrap gap-2">
                                {balances.map((balance) => {
                                  const active = balance.warehouse_id === source.warehouse_id && balance.location_id === source.location_id;
                                  const locationMeta = findLocationMeta(balance.location_id);
                                  return (
                                    <button
                                      className={`rounded-full border px-3 py-1.5 text-left text-xs font-semibold ${active ? "border-teal-700 bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}
                                      disabled={!canHandleStock || part.qty_reserved > 0 || part.qty_issued > 0}
                                      key={`${balance.warehouse_id}-${balance.location_id}`}
                                      onClick={() => setSourceDrafts((current) => ({
                                        ...current,
                                        [part.repair_part_request_id]: {
                                          ...source,
                                          location_id: String(balance.location_id ?? ""),
                                          location_qr: locationMeta?.qrCode ?? "",
                                          warehouse_id: String(balance.warehouse_id ?? locationMeta?.warehouseId ?? ""),
                                        },
                                      }))}
                                      type="button"
                                    >
                                      {sourceBalanceLabel(balance)} · {formatQty(availableStockQty(balance))}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                          <td className="min-w-44 px-3 py-3"><Select disabled={!canHandleStock || part.qty_reserved > 0 || part.qty_issued > 0} onChange={(value) => setSourceDrafts((current) => ({ ...current, [part.repair_part_request_id]: { ...source, location_id: "", location_qr: "", warehouse_id: value } }))} options={rowWarehouses} value={source.warehouse_id} /></td>
                          <td className="min-w-56 px-3 py-3">
                            <div className="space-y-2">
                              <Select
                                disabled={!canHandleStock || part.qty_reserved > 0 || part.qty_issued > 0}
                                onChange={(value) => {
                                  const locationMeta = rowLocations.find((location) => location.value === value);
                                  setSourceDrafts((current) => ({
                                    ...current,
                                    [part.repair_part_request_id]: {
                                      ...source,
                                      location_id: value,
                                      location_qr: locationMeta?.qrCode ?? "",
                                      warehouse_id: locationMeta?.warehouseId ?? source.warehouse_id,
                                    },
                                  }));
                                }}
                                options={rowLocations}
                                value={source.location_id}
                              />
                              <div className="flex flex-col gap-2 sm:flex-row">
                                <input
                                  className={controlClass}
                                  disabled={!canHandleStock || part.qty_reserved > 0 || part.qty_issued > 0}
                                onChange={(event) => {
                                  const qrValue = event.target.value;
                                  const matchedLocation = availableLocationByQr(part, qrValue);
                                  setSourceDrafts((current) => ({
                                    ...current,
                                    [part.repair_part_request_id]: {
                                      ...source,
                                      location_id: matchedLocation?.value ?? source.location_id,
                                      location_qr: qrValue,
                                      warehouse_id: matchedLocation?.warehouseId ?? source.warehouse_id,
                                      },
                                    }));
                                  }}
                                  placeholder="Scan QR kệ"
                                  value={source.location_qr}
                                />
                                {!(!canHandleStock || part.qty_reserved > 0 || part.qty_issued > 0) ? (
                                  <QrScannerButton
                                    buttonClassName="rounded-full border border-teal-200 px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50"
                                    onScan={(value) => {
                                      const matchedLocation = availableLocationByQr(part, value);
                                      setSourceDrafts((current) => ({
                                        ...current,
                                        [part.repair_part_request_id]: {
                                          ...source,
                                          location_id: matchedLocation?.value ?? source.location_id,
                                          location_qr: value.toUpperCase(),
                                          warehouse_id: matchedLocation?.warehouseId ?? source.warehouse_id,
                                        },
                                      }));
                                    }}
                                  />
                                ) : null}
                              </div>
                              {selectedLocationQr ? <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">{selectedLocationQr}</div> : null}
                            </div>
                          </td>
                          <td className="min-w-36 px-3 py-3">
                            <div className="flex items-center gap-2">
                              <input
                                className={controlClass}
                                disabled={isSaving}
                                min="0"
                                onChange={(event) => setSourceDrafts((current) => ({ ...current, [part.repair_part_request_id]: { ...source, issue_qty: event.target.value } }))}
                                step="0.0001"
                                type="number"
                                value={source.issue_qty}
                              />
                              <button className="inline-flex h-10 items-center justify-center rounded-full bg-teal-700 px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={isSaving || !hasSourceDraft || remainingQty <= 0} onClick={() => void directIssuePart(part)} type="button">Xuất</button>
                            </div>
                          </td>
                          <td className="px-3 py-3">{formatQty(part.qty_issued)}</td>
                          <td className="px-3 py-3 text-right">
                            <div className="relative inline-flex justify-end">
                              <button
                                aria-label="Mở thao tác kho"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-lg font-semibold leading-none text-slate-500 transition hover:border-slate-300 hover:text-slate-900"
                                onClick={() => setOpenWarehouseActionId((current) => current === part.repair_part_request_id ? null : part.repair_part_request_id)}
                                type="button"
                              >
                                ⋮
                              </button>
                              {openWarehouseActionId === part.repair_part_request_id ? (
                                <MenuFlyout className="top-11 z-20 min-w-40">
                                  <MenuAction disabled={isSaving || part.qty_reserved > 0 || part.qty_issued > 0 || !hasSourceDraft} onClick={() => { setOpenWarehouseActionId(null); void savePartSource(part); }}>
                                    Lưu nguồn
                                  </MenuAction>
                                  <MenuAction disabled={isSaving || !hasSourceDraft || part.qty_requested - part.qty_reserved - part.qty_issued <= 0} onClick={() => { setOpenWarehouseActionId(null); void reservePart(part); }} tone="primary">
                                    Giữ
                                  </MenuAction>
                                  <MenuAction disabled={isSaving || part.qty_reserved <= 0} onClick={() => { setOpenWarehouseActionId(null); void releasePart(part); }} tone="warning">
                                    Hủy giữ
                                  </MenuAction>
                                </MenuFlyout>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
                  </div> : <div className="space-y-3 border-t border-slate-200 pt-5">
                <SectionHeader title="Trạng thái cấp vật tư" />
                <div className="space-y-3 md:hidden">
                  {issuePartRows.map((part) => {
                    const remainingQty = Math.max(part.qty_requested - part.qty_issued, 0);
                    return (
                      <div className="space-y-2 border-b border-slate-200 pb-3 last:border-b-0" key={part.repair_part_request_id}>
                        <div className="font-semibold text-slate-950">{labelRepairPartRow(part, itemLabels)}</div>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div>Yêu cầu: <span className="font-medium text-slate-950">{formatQty(part.qty_requested)}</span></div>
                          <div>Đã xuất: <span className="font-medium text-slate-950">{formatQty(part.qty_issued)}</span></div>
                          <div>Còn thiếu: <span className="font-medium text-slate-950">{formatQty(remainingQty)}</span></div>
                          <div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{partStatusLabel(part)}</span></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden overflow-x-auto md:block">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <tr><th className="px-3 py-3">Hàng hóa</th><th className="px-3 py-3">Yêu cầu</th><th className="px-3 py-3">Đã xuất</th><th className="px-3 py-3">Còn thiếu</th><th className="px-3 py-3">Trạng thái</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {issuePartRows.map((part) => {
                        const remainingQty = Math.max(part.qty_requested - part.qty_issued, 0);
                        return (
                          <tr key={part.repair_part_request_id}>
                            <td className="px-3 py-3 align-top">
                              <div className="font-medium text-slate-900">{labelRepairPartRow(part, itemLabels)}</div>
                              {part.request_note ? <div className="mt-1 text-xs text-slate-500">{part.request_note}</div> : null}
                            </td>
                            <td className="px-3 py-3">{formatQty(part.qty_requested)}</td>
                            <td className="px-3 py-3">{formatQty(part.qty_issued)}</td>
                            <td className="px-3 py-3">{formatQty(remainingQty)}</td>
                            <td className="px-3 py-3"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">{partStatusLabel(part)}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                  </div> : null}

                  {resolvedActiveStep === "materials" && issuePartRows.length > 0 && !isWarehouseOnly && !isTechOnly ? <div className="border-t border-slate-200 pt-4">
                    <SectionHeader title="Vật tư đã xuất và chi phí nội bộ" />
                    <p className="mt-4 text-sm text-slate-600">Tổng giá trị vật tư nội bộ: <span className="font-medium text-slate-950">{formatMoney(issueInternalCost)}</span></p>
                  </div> : null}

                  {resolvedActiveStep === "materials" && hasPlan && (canManageRepairCosts || issueCosts(issue.repair_issue_id).length > 0) ? <div className="space-y-4 border-t border-slate-200 pt-5">
                <SectionHeader title="Khoản chi cần ghi nhận" />
                {!hasCostPrerequisites(issue.repair_issue_id) ? <p className="text-sm text-slate-500">Chưa mở tạo chi phí.</p> : null}
                {canManageRepairCosts ? (
                  <SummaryPanel className="grid gap-4 md:grid-cols-4">
                    <Field label="Loại chi phí"><Select disabled={!canCreateCostForIssue} onChange={(value) => setCostForms((current) => ({ ...current, [issue.repair_issue_id]: { ...costForm, cost_type_code: value } }))} options={costTypes} value={costForm.cost_type_code} /></Field>
                    <Field label="Nhà cung cấp"><Select disabled={!canCreateCostForIssue} onChange={(value) => setCostForms((current) => ({ ...current, [issue.repair_issue_id]: { ...costForm, vendor_id: value } }))} options={vendors} value={costForm.vendor_id} /></Field>
                    <Field label="Số tiền dự kiến"><input className={controlClass} disabled={!canCreateCostForIssue} min="0" onChange={(event) => setCostForms((current) => ({ ...current, [issue.repair_issue_id]: { ...costForm, amount_estimated: event.target.value } }))} type="number" value={costForm.amount_estimated} /></Field>
                    <Field label="Ghi chú"><input className={controlClass} disabled={!canCreateCostForIssue} onChange={(event) => setCostForms((current) => ({ ...current, [issue.repair_issue_id]: { ...costForm, notes: event.target.value } }))} value={costForm.notes} /></Field>
                    <div className="md:col-span-4 flex justify-end">
                      <Button disabled={isSaving || !canCreateCostForIssue} onClick={() => createCostRequest(issue)} type="button">Tạo khoản chi</Button>
                    </div>
                  </SummaryPanel>
                ) : null}
                <div className="space-y-2 text-sm text-slate-700">
                  {issueCosts(issue.repair_issue_id).length === 0 ? <p className="text-slate-500">Chưa có khoản chi mới.</p> : issueCosts(issue.repair_issue_id).map((cost) => (
                    <div className="flex flex-col gap-2 border-b border-slate-100 py-2 last:border-b-0 md:flex-row md:items-center md:justify-between" key={cost.cost_request_id}>
                      <p className="text-sm text-slate-700">
                        <span className="font-medium text-slate-950">{cost.cost_request_code}</span>
                        {" - "}
                        {costTypes.find((option) => option.value === cost.cost_type_code)?.label || cost.cost_type_code}
                        {" - "}
                        {formatMoney(cost.estimated_amount ?? cost.amount_estimated)}
                        {" - "}
                        {cost.status}
                      </p>
                      <Link href={`/cost-approval/${cost.cost_request_id}`}><Button size="sm" type="button" variant="outline">Mở duyệt chi</Button></Link>
                    </div>
                  ))}
                </div>
                  </div> : null}

                  {resolvedActiveStep === "execute" && hasPlan ? <div className="space-y-5 border-t border-slate-200 pt-5">

                    {issuedPartRows.length > 0 ? (
                      <div className="space-y-4">
                        <SectionHeader
                          actions={<StatusBadge>{issuedPartRows.length} dòng xuất</StatusBadge>}
                          title="Nhận/lắp vật tư"
                        />

                        <div className="space-y-3 md:hidden">
                          {issuedPartRows.map(({ event, part }, index) => {
                            const itemName = itemCatalogRow(event.item_id)?.item_name || labelRepairPartRow(part, itemLabels);
                            const requiresScan = itemRequiresUsageScan(event.item_id);
                            const draft = usageDraftForEvent(event.repair_part_issue_event_id);
                            const persistedSerialIds = usageUnitSerialIdsForIssueEvent(event.repair_part_issue_event_id);
                            const persistedSerialUnits = issueEventUnits(event.repair_part_issue_event_id)
                              .filter((unit) => persistedSerialIds.has(unit.serial_unit_id))
                              .map((unit) => serialUnitById(unit.serial_unit_id))
                              .filter(Boolean) as SerialUnitRow[];
                            const draftSerialUnits = draft.scanned_serial_unit_ids.map(serialUnitById).filter(Boolean) as SerialUnitRow[];
                            const confirmedQty = confirmedUsageQty(event.repair_part_issue_event_id);
                            const remainingQty = remainingUsageQty(event);
                            const done = remainingQty <= 0;
                            const visibleUnits = draftSerialUnits.length > 0 ? draftSerialUnits : persistedSerialUnits;
                            return (
                              <div className="border-b border-slate-200 pb-3 last:border-b-0" key={event.repair_part_issue_event_id}>
                                <div className="flex items-center justify-between gap-3">
                                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">Dòng {index + 1}</p>
                                  <span className={`whitespace-nowrap text-sm ${done ? "text-emerald-700" : "text-slate-600"}`}>
                                    {done ? "Đã nhận đủ" : `${formatQty(confirmedQty)} / ${formatQty(event.qty_issued)}`}
                                  </span>
                                </div>
                                <div className="mt-2 flex items-baseline justify-between gap-3">
                                  <div className="min-w-0 text-base font-semibold text-slate-950">
                                    <span>{itemName}</span>
                                    <span className="font-normal text-slate-500"> x {formatQty(event.qty_issued)}</span>
                                  </div>
                                  {!requiresScan && !done ? (
                                    <label className="flex shrink-0 items-baseline gap-2">
                                      <span className="text-sm text-slate-500">Nhận</span>
                                      <input
                                        className="w-16 border-0 border-b border-slate-200 bg-transparent px-0 py-1 text-right text-base font-semibold text-slate-950 outline-none focus:border-[#1f6680]"
                                        min="0.0001"
                                        onChange={(inputEvent) => updateUsageDraft(event.repair_part_issue_event_id, { qty_confirmed: inputEvent.target.value })}
                                        step="0.0001"
                                        type="number"
                                        value={draft.qty_confirmed || String(remainingQty)}
                                      />
                                    </label>
                                  ) : null}
                                </div>
                                <div className="mt-1 truncate text-sm text-slate-600">{issuedLocationLabel(event)}</div>
                                {requiresScan ? (
                                  <div className="mt-3 flex items-start gap-3">
                                    <div className="min-w-0 flex-1">
                                      {visibleUnits.length > 0 ? (
                                        <div className="space-y-1 text-sm text-slate-600">
                                          {visibleUnits.map((unit) => (
                                            <div className="truncate" key={unit.serial_unit_id}>{serialUnitLabel(unit)}</div>
                                          ))}
                                        </div>
                                      ) : (
                                        <span className="text-sm text-slate-400">Chờ scan tem</span>
                                      )}
                                    </div>
                                    {!done ? (
                                      <QrScannerButton
                                        buttonClassName="flex h-10 w-11 shrink-0 items-center justify-center bg-[#1f6680] text-white"
                                        label={<ScanIcon />}
                                        onScan={(value) => scanRepairUsageQr(issue, event, value)}
                                      />
                                    ) : null}
                                  </div>
                                ) : null}
                                {!done ? (
                                  <div className="mt-3 flex justify-end">
                                    <Button
                                      className="min-w-36 bg-[#1f6680]"
                                      disabled={isSaving || !canConfirmUsage(issue, event)}
                                      onClick={() => confirmRepairPartUsage(issue, part, event)}
                                      type="button"
                                    >
                                      {requiresScan ? "Xác nhận tem" : "Xác nhận"}
                                    </Button>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>

                        <div className="hidden overflow-x-auto md:block">
                          <table className="min-w-full divide-y divide-slate-200 text-sm">
                            <thead className="text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                              <tr>
                                <th className="px-3 py-3">Vật tư</th>
                                <th className="px-3 py-3 text-center">Xuất</th>
                                <th className="px-3 py-3">Kho/kệ</th>
                                <th className="px-3 py-3">Tem/serial</th>
                                <th className="px-3 py-3 text-center">Đã nhận</th>
                                <th className="px-3 py-3 text-right">Thao tác</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {issuedPartRows.map(({ event, part }) => {
                                const itemName = itemCatalogRow(event.item_id)?.item_name || labelRepairPartRow(part, itemLabels);
                                const requiresScan = itemRequiresUsageScan(event.item_id);
                                const draft = usageDraftForEvent(event.repair_part_issue_event_id);
                                const draftSerialUnits = draft.scanned_serial_unit_ids.map(serialUnitById).filter(Boolean) as SerialUnitRow[];
                                const persistedSerialIds = usageUnitSerialIdsForIssueEvent(event.repair_part_issue_event_id);
                                const persistedSerialUnits = issueEventUnits(event.repair_part_issue_event_id)
                                  .filter((unit) => persistedSerialIds.has(unit.serial_unit_id))
                                  .map((unit) => serialUnitById(unit.serial_unit_id))
                                  .filter(Boolean) as SerialUnitRow[];
                                const visibleUnits = draftSerialUnits.length > 0 ? draftSerialUnits : persistedSerialUnits;
                                const remainingQty = remainingUsageQty(event);
                                const done = remainingQty <= 0;
                                return (
                                  <tr key={event.repair_part_issue_event_id}>
                                    <td className="px-3 py-3 align-top">
                                      <div className="font-medium text-slate-950">{itemName}</div>
                                      <div className="mt-1 text-xs text-slate-500">{formatDateTime(event.issued_at)}</div>
                                    </td>
                                    <td className="px-3 py-3 text-center align-top font-medium text-slate-950">{formatQty(event.qty_issued)}</td>
                                    <td className="px-3 py-3 align-top text-slate-600">{issuedLocationLabel(event)}</td>
                                    <td className="px-3 py-3 align-top text-slate-600">
                                      {requiresScan ? (
                                        visibleUnits.length > 0 ? (
                                          <div className="space-y-1">
                                            {visibleUnits.map((unit) => (
                                              <div key={unit.serial_unit_id}>{serialUnitLabel(unit)}</div>
                                            ))}
                                          </div>
                                        ) : (
                                          <span className="text-slate-400">Chưa scan</span>
                                        )
                                      ) : (
                                        <span className="text-slate-400">Theo số lượng</span>
                                      )}
                                    </td>
                                    <td className="px-3 py-3 text-center align-top font-medium text-slate-950">{usageProgressText(event)}</td>
                                    <td className="px-3 py-3 align-top">
                                      <div className="flex items-center justify-end gap-2">
                                        {requiresScan && !done ? (
                                          <QrScannerButton
                                            buttonClassName="flex h-10 w-11 items-center justify-center bg-[#1f6680] text-white"
                                            label={<ScanIcon />}
                                            onScan={(value) => scanRepairUsageQr(issue, event, value)}
                                          />
                                        ) : null}
                                        {!requiresScan && !done ? (
                                          <input
                                            className="h-10 w-24 border border-slate-200 bg-white px-3 text-right outline-none focus:border-[#1f6680]"
                                            min="0.0001"
                                            onChange={(inputEvent) => updateUsageDraft(event.repair_part_issue_event_id, { qty_confirmed: inputEvent.target.value })}
                                            step="0.0001"
                                            type="number"
                                            value={draft.qty_confirmed || String(remainingQty)}
                                          />
                                        ) : null}
                                        <Button
                                          disabled={isSaving || done || !canConfirmUsage(issue, event)}
                                          onClick={() => confirmRepairPartUsage(issue, part, event)}
                                          size="sm"
                                          type="button"
                                          variant={done ? "outline" : undefined}
                                        >
                                          {done ? "Đã nhận" : "Xác nhận"}
                                        </Button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : null}

                    {(canCreateExecutionForIssue || issue.status === "COMPLETED") ? (
                      <div className="border-t border-slate-200 pt-5">
                        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                          <div>
                            <h3 className="font-semibold text-slate-950">Hoàn tất hạng mục lỗi</h3>
                            <p className="mt-1 text-sm text-slate-500">
                              {issue.status === "COMPLETED"
                                ? "Hạng mục lỗi này đã hoàn tất."
                                : pendingIssueUsageQty > 0
                                  ? "Còn vật tư đã xuất chưa được kỹ thuật xác nhận đủ."
                                  : "Kỹ thuật xác nhận hạng mục lỗi đã sửa xong."}
                            </p>
                          </div>
                          {issue.status === "COMPLETED" ? (
                            <StatusBadge tone="success">Đã hoàn tất</StatusBadge>
                          ) : (
                            <Button
                              className="bg-[#1f6680]"
                              disabled={isSaving || pendingIssueUsageQty > 0}
                              onClick={() => completeRepairIssue(issue)}
                              type="button"
                            >
                              Hoàn tất hạng mục lỗi
                            </Button>
                          )}
                        </div>
                      </div>
                    ) : null}

                    {showLaborLog && (canCreateExecutionForIssue || selectedPlanWorkLogs.length > 0) ? (
                      <div className="space-y-4">
                        <SectionHeader actions={<StatusBadge>{totalWorkMinutes(selectedPlan?.plan_id)} phút</StatusBadge>} title="Nhật ký công" />
                        {canCreateExecutionForIssue ? (
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap">
                            {(!latestWorkLog(selectedPlan?.plan_id) || latestWorkLog(selectedPlan?.plan_id)?.event_type === "PAUSED") ? (
                              <Button disabled={isSaving} onClick={() => addWorkLog(issue, latestWorkLog(selectedPlan?.plan_id) ? "RESUMED" : "STARTED")} type="button">
                                {latestWorkLog(selectedPlan?.plan_id) ? "Tiếp tục" : "Bắt đầu"}
                              </Button>
                            ) : null}
                            {latestWorkLog(selectedPlan?.plan_id) && !["PAUSED", "COMPLETED"].includes(latestWorkLog(selectedPlan?.plan_id)?.event_type) ? (
                              <Button disabled={isSaving} onClick={() => addWorkLog(issue, "PAUSED")} type="button" variant="outline">Tạm dừng</Button>
                            ) : null}
                            {latestWorkLog(selectedPlan?.plan_id)?.event_type !== "COMPLETED" ? (
                              <Button disabled={isSaving || !latestWorkLog(selectedPlan?.plan_id)} onClick={() => addWorkLog(issue, "COMPLETED")} type="button" variant="outline">Hoàn tất</Button>
                            ) : null}
                          </div>
                        ) : null}
                        {selectedPlanWorkLogs.length === 0 ? <p className="text-sm text-slate-500">Chưa có mốc thời gian.</p> : (
                          <div className="space-y-2">
                            {selectedPlanWorkLogs.map((log) => (
                              <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-sm last:border-b-0" key={log.work_log_id}>
                                <div className="font-medium text-slate-950">
                                  {log.event_type === "STARTED" ? "Bắt đầu" : log.event_type === "PAUSED" ? "Tạm dừng" : log.event_type === "RESUMED" ? "Tiếp tục" : "Hoàn tất"}
                                </div>
                                <div className="text-slate-500">{formatDateTime(log.event_at)}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}

                    {(canCreateTransportForIssue || selectedPlanTransportEvents.length > 0) ? (
                      <div className="space-y-4 border-t border-slate-200 pt-5">
                        <SectionHeader title="Vận chuyển" />
                        {canCreateTransportForIssue ? (
                          <SummaryPanel className="grid gap-3 md:grid-cols-2">
                            <Field label="Loại"><Select includeBlank={false} onChange={(value) => setTransportForms((current) => ({ ...current, [issue.repair_issue_id]: { ...transportForm, event_type: value as typeof emptyTransportForm.event_type } }))} options={transportEventOptions} value={transportForm.event_type} /></Field>
                            <Field label="Thời điểm"><input className={`${controlClass} h-12`} onChange={(event) => setTransportForms((current) => ({ ...current, [issue.repair_issue_id]: { ...transportForm, event_at: event.target.value } }))} type="datetime-local" value={transportForm.event_at} /></Field>
                            <Field label="Nhà cung cấp"><Select onChange={(value) => setTransportForms((current) => ({ ...current, [issue.repair_issue_id]: { ...transportForm, vendor_id: value } }))} options={vendors} value={transportForm.vendor_id} /></Field>
                            <Field label="Trạng thái"><Select includeBlank={false} onChange={(value) => setTransportForms((current) => ({ ...current, [issue.repair_issue_id]: { ...transportForm, status: value as typeof emptyTransportForm.status } }))} options={transportStatusOptions} value={transportForm.status} /></Field>
                            <Field label="Số tiền"><input className={`${controlClass} h-12`} min="0" onChange={(event) => setTransportForms((current) => ({ ...current, [issue.repair_issue_id]: { ...transportForm, amount_estimated: event.target.value } }))} type="number" value={transportForm.amount_estimated} /></Field>
                            <div className="md:col-span-2"><Field label="Ghi chú"><input className={`${controlClass} h-12`} onChange={(event) => setTransportForms((current) => ({ ...current, [issue.repair_issue_id]: { ...transportForm, notes: event.target.value } }))} value={transportForm.notes} /></Field></div>
                            <div className="md:col-span-2 flex justify-end">
                              <Button disabled={isSaving} onClick={() => saveTransportEvent(issue)} type="button">Lưu sự kiện</Button>
                            </div>
                          </SummaryPanel>
                        ) : null}
                        {selectedPlanTransportEvents.length === 0 ? null : (
                          <div className="space-y-2">
                            {selectedPlanTransportEvents.map((event) => (
                              <div className="space-y-1 border-b border-slate-200 pb-3 text-sm last:border-b-0" key={event.transport_event_id}>
                                <div className="flex items-center justify-between gap-3">
                                  <span className="font-semibold text-slate-950">{transportEventLabel(event.event_type)}</span>
                                  <StatusBadge>{transportStatusLabel(event.status)}</StatusBadge>
                                </div>
                                <div className="text-slate-500">{formatDateTime(event.event_at)}</div>
                                {event.vendor_id ? <div className="text-slate-600">{vendors.find((vendor) => vendor.value === event.vendor_id)?.label || event.vendor_id}</div> : null}
                                {event.amount_estimated > 0 ? <div className="font-medium text-slate-950">{formatMoney(event.amount_estimated)}</div> : null}
                                {event.notes ? <div className="text-slate-600">{event.notes}</div> : null}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div> : null}
                </>
              ) : null}
            </section>
          );
        })}
      </div> : null}

      {resolvedActiveStep === "execute" ? (
        <section className="border-t border-slate-200 pt-6">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0 space-y-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-950">Kết thúc phiếu sửa</h2>
                <p className="mt-2 text-sm text-slate-500">
                  {isRepairCompleted
                    ? "Phiếu sửa chữa đã hoàn tất."
                    : allIssuesCompleted
                      ? "Tất cả hạng mục lỗi đã hoàn tất, có thể đóng phiếu và sẵn sàng bàn giao."
                      : `Còn ${openIssueCount} hạng mục lỗi chưa hoàn tất.`}
                </p>
              </div>
              <div className="grid max-w-2xl grid-cols-3 gap-4 border-t border-slate-200 pt-4">
                <SummaryCard label="Hạng mục" value={String(issues.length)} />
                <SummaryCard label="Hoàn tất" value={String(completedIssueCount)} />
                <SummaryCard label="Còn mở" value={String(openIssueCount)} />
              </div>
            </div>
            {canCloseRepairRequest ? (
              <Button
                disabled={isSaving || isRepairCompleted || isWaitingFinalAcceptance || !allIssuesCompleted}
                onClick={completeRepairRequest}
                type="button"
              >
                {isRepairCompleted ? "Đã hoàn tất" : isWaitingFinalAcceptance ? "Đã gửi nghiệm thu" : "Hoàn tất sửa & gửi nghiệm thu"}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}
    </section>
  );
}

function ScanIcon() {
  return (
    <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24">
      <path
        d="M4 7V5h2M18 5h2v2M20 17v2h-2M6 19H4v-2M8 12h8M8 9h8M8 15h4"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <section className="border-l border-slate-200 pl-4 first:border-l-0 first:pl-0">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-2 text-sm font-medium text-slate-950">{value}</p>
    </section>
  );
}

function DiagnosisDecisionCard({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${checked ? "border-teal-300 bg-teal-50" : "border-slate-200 bg-white hover:border-slate-300"}`}>
      <input checked={checked} className="mt-1" onChange={(event) => onChange(event.target.checked)} type="checkbox" />
      <span className="min-w-0">
        <span className="block font-medium text-slate-950">{label}</span>
      </span>
    </label>
  );
}

function InfoMini({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-1 font-medium text-slate-950">{value}</p>
    </div>
  );
}
