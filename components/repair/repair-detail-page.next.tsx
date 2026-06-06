"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Field, Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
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
  plate_no: string | null;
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
  item_id: string;
  location_id: string | null;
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
  qty_requested: string;
  request_note: string;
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

type IssueTransactionRow = {
  extended_cost: number;
  item_id: string;
  qty: number;
  ref_doc_id: string;
  txn_id: string;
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
};

function createPartDraftRow(itemId = ""): PartDraftRow {
  return {
    draft_id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    item_id: itemId,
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

type RepairStep = "accept" | "issues" | "diagnosis" | "plan" | "materials";

const repairSteps: Array<{ description: string; label: string; value: RepairStep }> = [
  { description: "Điều phối đội", label: "1. Tiếp nhận", value: "accept" },
  { description: "Điều phối + phân công", label: "2. Tách lỗi", value: "issues" },
  { description: "Kỹ thuật phụ trách", label: "3. Chẩn đoán", value: "diagnosis" },
  { description: "Kỹ thuật phụ trách", label: "4. Phương án", value: "plan" },
  { description: "Kỹ thuật + thủ kho", label: "5. Vật tư/chi phí", value: "materials" },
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
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [repair, setRepair] = useState<RepairRow | null>(null);
  const [asset, setAsset] = useState<AssetRow | null>(null);
  const [issues, setIssues] = useState<RepairIssueRow[]>([]);
  const [diagnoses, setDiagnoses] = useState<IssueDiagnosisRow[]>([]);
  const [plans, setPlans] = useState<IssuePlanRow[]>([]);
  const [parts, setParts] = useState<PartRow[]>([]);
  const [costRequests, setCostRequests] = useState<CostRow[]>([]);
  const [issueTransactions, setIssueTransactions] = useState<IssueTransactionRow[]>([]);
  const [items, setItems] = useState<Option[]>([]);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [locations, setLocations] = useState<(Option & { warehouseId: string })[]>([]);
  const [costTypes, setCostTypes] = useState<Option[]>([]);
  const [vendors, setVendors] = useState<Option[]>([]);
  const [repairTeams, setRepairTeams] = useState<Option[]>([]);
  const [teamMembers, setTeamMembers] = useState<RepairTeamMemberRow[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [currentUserRepairTeamIds, setCurrentUserRepairTeamIds] = useState<string[]>([]);
  const [itemLabels, setItemLabels] = useState<Record<string, string>>({});
  const [issueForm, setIssueForm] = useState({ assigned_technician_id: "", notes: "", priority: "NORMAL", reported_symptom_detail: "", title: "" });
  const [issueDrafts, setIssueDrafts] = useState<Record<string, { assigned_technician_id: string; notes: string; priority: string; reported_symptom_detail: string; title: string }>>({});
  const [diagnosisForms, setDiagnosisForms] = useState<Record<string, typeof emptyDiagnosisForm>>({});
  const [planForms, setPlanForms] = useState<Record<string, typeof emptyPlanForm>>({});
  const [partForms, setPartForms] = useState<Record<string, PartDraftRow[]>>({});
  const [sourceDrafts, setSourceDrafts] = useState<Record<string, { location_id: string; warehouse_id: string }>>({});
  const [costForms, setCostForms] = useState<Record<string, { amount_estimated: string; cost_type_code: string; notes: string; vendor_id: string }>>({});
  const [openDiagnosisComposerByIssue, setOpenDiagnosisComposerByIssue] = useState<Record<string, boolean>>({});
  const [openDiagnosisHistoryByIssue, setOpenDiagnosisHistoryByIssue] = useState<Record<string, boolean>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState<RepairStep>("accept");
  const [expandedIssueId, setExpandedIssueId] = useState<string | null>(initialIssueId);
  const [issueActionMenuId, setIssueActionMenuId] = useState<string | null>(null);
  const [showAddIssueForm, setShowAddIssueForm] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const createEmptyPartForm = (preferredItemId = items[0]?.value || "") => [createPartDraftRow(preferredItemId)];
  const createEmptyCostForm = () => ({ amount_estimated: "0", cost_type_code: costTypes[0]?.value || "", notes: "", vendor_id: "" });

  const hasAccepted = Boolean(repair?.accepted_at) || (repair ? !["NEW", "WAITING_ACCEPTANCE"].includes(repair.status) : false);
  const isAdmin = userRoles.includes("ADMIN");
  const isRepairCoordinator = userRoles.includes("REPAIR_COORDINATOR");
  const isRepairTech = userRoles.includes("REPAIR_TECH");
  const isWarehouseKeeper = userRoles.includes("WAREHOUSE_KEEPER");
  const canCoordinateRepair = Boolean(isAdmin || (isRepairCoordinator && repair?.assigned_repair_team_id && currentUserRepairTeamIds.includes(repair.assigned_repair_team_id)));
  const canHandleStock = isAdmin || isWarehouseKeeper;
  const roleMode = isAdmin ? "admin" : canHandleStock ? "warehouse" : canCoordinateRepair ? "coordinator" : isRepairTech ? "tech" : "viewer";
  const stepPanelTitle =
    roleMode === "warehouse"
      ? "Vật tư và khoản chi"
      : roleMode === "tech"
        ? "Phần việc kỹ thuật"
        : roleMode === "coordinator"
          ? "Điều phối và phân công"
          : roleMode === "admin"
            ? "Quy trình xử lý"
            : "Theo dõi hồ sơ";
  const visibleSteps = useMemo(() => {
    if (isAdmin) return repairSteps;
    if (isWarehouseKeeper) return repairSteps.filter((step) => step.value === "materials");
    if (isRepairTech) return repairSteps.filter((step) => ["diagnosis", "plan", "materials"].includes(step.value));
    if (isRepairCoordinator) return repairSteps.filter((step) => ["accept", "issues"].includes(step.value));
    return [] as typeof repairSteps;
  }, [isAdmin, isRepairCoordinator, isRepairTech, isWarehouseKeeper]);
  const visibleIssueCount = issues.filter(canViewIssue).length;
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

  function issuePlans(issueId: string) {
    return plans.filter((row) => row.repair_issue_id === issueId);
  }

  function issueParts(issueId: string) {
    return parts.filter((row) => row.repair_issue_id === issueId);
  }

  function issueCosts(issueId: string) {
    return costRequests.filter((row) => row.repair_issue_id === issueId);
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
    if (isAdmin || canCoordinateRepair || canHandleStock) return true;
    if (!isRepairTech) return false;
    return issue.assigned_technician_id === currentUserId;
  }

  function hasPartPrerequisites(issueId: string) {
    return hasAccepted && issueDiagnoses(issueId).length > 0 && issuePlans(issueId).length > 0;
  }

  function hasCostPrerequisites(issueId: string) {
    return hasAccepted && issuePlans(issueId).length > 0;
  }

  function internalCostForIssue(issueId: string) {
    const partIds = new Set(issueParts(issueId).map((part) => part.repair_part_request_id));
    return issueTransactions
      .filter((txn) => partIds.has(txn.ref_doc_id))
      .reduce((total, txn) => total + Number(txn.extended_cost || 0), 0);
  }

  function updatePartDraft(issueId: string, draftId: string, patch: Partial<PartDraftRow>) {
    setPartForms((current) => ({
      ...current,
      [issueId]: (current[issueId] ?? createEmptyPartForm()).map((row) => (row.draft_id === draftId ? { ...row, ...patch } : row)),
    }));
  }

  function appendPartDraft(issueId: string) {
    setPartForms((current) => ({
      ...current,
      [issueId]: [...(current[issueId] ?? createEmptyPartForm()), createPartDraftRow(items[0]?.value || "")],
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
      supabase.from("item_master").select("*").eq("manage_method", "QUANTITY").eq("is_active", true).order("item_code"),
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
      .select("asset_id, asset_code, asset_name, asset_type, current_status, plate_no")
      .eq("asset_id", repairRow.asset_id)
      .maybeSingle();

    const issueRows = (issueResult.data ?? []) as RepairIssueRow[];
    const partRows = (partResult.data ?? []) as PartRow[];
    const itemRows = itemResult.data ?? [];
    const warehouseRows = warehouseResult.data ?? [];
    const locationRows = (locationResult.data ?? []) as Array<Record<string, string>>;
    const itemOptions = rowOptions(itemRows, "item_id", ["item_code", "item_name"]);
    const costTypeOptions = rowOptions(costTypeResult.data ?? [], "cost_type_code", ["cost_type_code", "cost_type_name"]);
    const teamOptions = rowOptions(teamResult.data ?? [], "repair_team_id", ["team_code", "team_name"]);
    const memberRows = (teamMemberResult.data ?? []) as unknown as RepairTeamMemberRow[];

    setRepair(repairRow);
    setAsset(assetResult.data as AssetRow | null);
    setIssues(issueRows);
    setDiagnoses((diagnosisResult.data ?? []).filter((row) => issueRows.some((issue) => issue.repair_issue_id === row.repair_issue_id)) as IssueDiagnosisRow[]);
    setPlans((planResult.data ?? []).filter((row) => issueRows.some((issue) => issue.repair_issue_id === row.repair_issue_id)) as IssuePlanRow[]);
    setParts(partRows);
    setCostRequests((costResult.data ?? []) as CostRow[]);
    setItems(itemOptions);
    setWarehouses(rowOptions(warehouseRows, "warehouse_id", ["warehouse_code", "warehouse_name"]));
    setLocations(locationRows.map((row) => ({ label: `${row.location_code} - ${row.location_name}`, value: row.location_id, warehouseId: row.warehouse_id })));
    setCostTypes(costTypeOptions);
    setVendors(rowOptions(vendorResult.data ?? [], "vendor_id", ["vendor_code", "vendor_name"]));
    setRepairTeams(teamOptions);
    setTeamMembers(memberRows);
    setCurrentUserId(activeUserId);
    setUserRoles(((roleResult.data ?? []) as UserRoleRow[]).map((role) => role.role_code));
    setCurrentUserRepairTeamIds(memberRows.filter((member) => member.user_id === activeUserId).map((member) => member.repair_team_id));
    setItemLabels(Object.fromEntries(itemRows.map((row) => [row.item_id, `${row.item_code} - ${row.item_name}`])));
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
    setPlanForms(Object.fromEntries(issueRows.map((issue) => [issue.repair_issue_id, emptyPlanForm])));
    setPartForms(Object.fromEntries(issueRows.map((issue) => [issue.repair_issue_id, createEmptyPartForm(itemOptions[0]?.value || "")])));
    setCostForms(Object.fromEntries(issueRows.map((issue) => [issue.repair_issue_id, { amount_estimated: "0", cost_type_code: costTypeOptions[0]?.value || "", notes: "", vendor_id: "" }])));
    setSourceDrafts(Object.fromEntries(partRows.map((part) => [part.repair_part_request_id, { location_id: part.location_id ?? "", warehouse_id: part.warehouse_id ?? "" }])));

    const partIds = partRows.map((part) => part.repair_part_request_id);
    if (partIds.length > 0) {
      const issueTxnResult = await supabase
        .from("stock_transactions")
        .select("txn_id, ref_doc_id, item_id, qty, extended_cost")
        .eq("txn_type", "ISSUE_TO_REPAIR")
        .in("ref_doc_id", partIds);
      if (!issueTxnResult.error) setIssueTransactions((issueTxnResult.data ?? []) as IssueTransactionRow[]);
    } else {
      setIssueTransactions([]);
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
            : activeStep;
  const resolvedActiveStep = visibleSteps.some((step) => step.value === activeStep)
    ? activeStep
    : (preferredStep as RepairStep);

  async function acceptRepair() {
    setIsSaving(true);
    const { error } = await supabase.rpc("accept_repair_request", { p_repair_id: repairId });
    await finishMutation(error?.message, "Đã tiếp nhận hồ sơ sửa chữa.");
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
    setIsSaving(true);
    await supabase.from("repair_issue_plans").update({ is_selected: false }).eq("repair_issue_id", issue.repair_issue_id);
    const { error } = await supabase.from("repair_issue_plans").insert({
      estimated_cost: Number(form.estimated_cost || 0),
      estimated_downtime: form.estimated_downtime || null,
      execution_mode: form.execution_mode,
      is_selected: true,
      need_cost: form.need_cost,
      need_parts: form.need_parts,
      need_service: form.need_service,
      notes: form.notes || null,
      plan_seq: issuePlans(issue.repair_issue_id).length + 1,
      plan_type: form.plan_type,
      repair_issue_id: issue.repair_issue_id,
    });
    if (!error) await supabase.from("repair_issues").update({ status: "WAITING_PARTS_OR_COST" }).eq("repair_issue_id", issue.repair_issue_id);
    await finishMutation(error?.message, "Đã thêm phương án cho hạng mục lỗi.");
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
      .map((row) => ({
        item_id: row.item_id,
        qty_requested: Number(row.qty_requested),
        request_note: row.request_note.trim(),
      }))
      .filter((row) => row.item_id && Number.isFinite(row.qty_requested) && row.qty_requested > 0);

    if (validRows.length === 0) {
      setErrorMessage("Vui lòng nhập ít nhất 1 dòng vật tư hợp lệ.");
      return;
    }

    const selectedPlan = issuePlans(issue.repair_issue_id).find((plan) => plan.is_selected);
    setIsSaving(true);
    const { error } = await supabase.from("repair_part_requests").insert(
      validRows.map((row) => ({
        item_id: row.item_id,
        plan_id: selectedPlan?.plan_id ?? null,
        qty_requested: row.qty_requested,
        repair_id: repairId,
        repair_issue_id: issue.repair_issue_id,
        request_note: row.request_note || null,
        status: "REQUESTED",
      })),
    );
    if (!error) {
      setPartForms((current) => ({ ...current, [issue.repair_issue_id]: createEmptyPartForm(items[0]?.value || "") }));
    }
    await finishMutation(
      error?.message,
      validRows.length === 1
        ? "Đã thêm nhu cầu vật tư cho hạng mục lỗi."
        : `Đã thêm ${validRows.length} dòng nhu cầu vật tư cho hạng mục lỗi.`,
    );
  }

  async function savePartSource(part: PartRow) {
    const draft = sourceDrafts[part.repair_part_request_id] ?? { location_id: "", warehouse_id: "" };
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

  async function reservePart(part: PartRow) {
    if (!part.warehouse_id || !part.location_id) {
      setErrorMessage("Thủ kho cần lưu kho/vị trí trước khi giữ vật tư.");
      return;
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

  async function issuePart(part: PartRow) {
    if (part.qty_reserved <= 0) {
      setErrorMessage("Chưa có lượng giữ vật tư để xuất kho. Hãy giữ vật tư trước khi xuất cho sửa chữa.");
      return;
    }
    setIsSaving(true);
    const { error } = await supabase.rpc("issue_repair_stock", {
      p_qty: part.qty_reserved,
      p_repair_part_request_id: part.repair_part_request_id,
    });
    await finishMutation(error?.message, "Đã xuất vật tư cho hạng mục lỗi.");
  }

  async function createCostRequest(issue: RepairIssueRow) {
    const form = costForms[issue.repair_issue_id] ?? createEmptyCostForm();
    if (!hasCostPrerequisites(issue.repair_issue_id)) {
      setErrorMessage("Hạng mục lỗi cần có phương án trước khi tạo khoản chi mới.");
      return;
    }
    if (issueCosts(issue.repair_issue_id).some((cost) => cost.status !== "DRAFT" && cost.status !== "RETURNED")) {
      setErrorMessage("Hạng mục lỗi này đã có khoản chi đang ở luồng duyệt hoặc đã duyệt. Hãy mở khoản chi hiện có thay vì tạo thêm.");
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
      p_notes: form.notes || null,
      p_repair_id: repairId,
      p_repair_issue_id: issue.repair_issue_id,
      p_vendor_id: form.vendor_id || null,
    });
    if (!error) {
      setCostForms((current) => ({ ...current, [issue.repair_issue_id]: createEmptyCostForm() }));
    }
    await finishMutation(error?.message, "Đã tạo khoản chi mới theo hạng mục lỗi.");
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
  if (!repair) return <Notice message="Không tìm thấy hồ sơ sửa chữa." tone="error" />;

  return (
    <section className="space-y-0">
      <div>
        <Link className="text-sm font-medium text-teal-700" href="/repair/requests">Quay lại danh sách phiếu sửa</Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">Hồ sơ sửa chữa {repair.repair_code}</h1>
      </div>

      <section className={`border-t border-slate-200 pt-6 grid gap-4 ${summaryCards.length >= 4 ? "md:grid-cols-4" : summaryCards.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {summaryCards.map((card) => (
          <SummaryCard key={card.label} label={card.label} value={card.value} />
        ))}
      </section>

      {visibleSteps.length > 0 ? <div className="border-t border-slate-200 pt-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h2 className="text-base font-semibold text-slate-950">{stepPanelTitle}</h2>
          <div className="flex flex-wrap gap-2">
            {visibleSteps.map((step) => (
              <button
                className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                  resolvedActiveStep === step.value
                    ? "border-teal-700 bg-teal-700 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                }`}
                key={step.value}
                onClick={() => setActiveStep(step.value)}
                type="button"
              >
                {step.label}
              </button>
            ))}
          </div>
        </div>
      </div> : null}

      <Notice message={errorMessage} tone="error" />
      <Notice message={successMessage} tone="success" />

      <div className="border-t border-slate-200 pt-6">
        <h2 className="text-base font-semibold text-slate-950">Thông tin báo hư tổng</h2>
        <dl className="mt-4 grid gap-x-8 gap-y-5 text-sm md:grid-cols-3">
          <div>
            <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Tài sản</dt>
            <dd className="mt-2 text-base text-slate-950">{asset ? `${asset.asset_code} - ${asset.asset_name}` : repair.asset_id}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Loại tài sản</dt>
            <dd className="mt-2 text-base text-slate-950">{asset?.asset_type || "Không có"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Trạng thái tài sản hiện tại</dt>
            <dd className="mt-2 text-base text-slate-950">{labelAssetStatus(asset?.current_status)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Biển số</dt>
            <dd className="mt-2 text-base text-slate-950">{asset?.plate_no || "Không có"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Đội sửa chữa phụ trách</dt>
            <dd className="mt-2 text-base text-slate-950">{repairTeams.find((team) => team.value === repair.assigned_repair_team_id)?.label || "Chưa chọn"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Thời điểm báo</dt>
            <dd className="mt-2 text-base text-slate-950">{formatDateTime(repair.reported_at)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Mức độ ưu tiên</dt>
            <dd className="mt-2 text-base text-slate-950">{labelUrgency(repair.urgency)}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Số km hiện tại</dt>
            <dd className="mt-2 text-base text-slate-950">{repair.current_km ?? "Không có"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Địa điểm hư</dt>
            <dd className="mt-2 text-base text-slate-950">{repair.breakdown_location || "Không có"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Còn chạy được</dt>
            <dd className="mt-2 text-base text-slate-950">{repair.can_still_run ? "Có" : "Không"}</dd>
          </div>
          <div className="md:col-span-3">
            <div className="grid gap-x-8 gap-y-5 border-t border-slate-200 pt-5 md:grid-cols-3">
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Ảnh/video đính kèm</dt>
                <dd className="mt-2 text-base text-slate-950">{repair.attachment_note || "Chưa có"}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Triệu chứng tổng quát ban đầu</dt>
                <dd className="mt-2 text-base text-slate-950">{repair.symptoms}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-slate-500">Ghi chú</dt>
                <dd className="mt-2 text-base text-slate-950">{repair.notes || "Không có"}</dd>
              </div>
            </div>
          </div>
        </dl>
      </div>

      {resolvedActiveStep === "accept" ? <div className="border-t border-slate-200 pt-6">
        <h2 className="text-base font-semibold text-slate-950">Tiếp nhận hồ sơ</h2>
        <p className="mt-2 text-sm text-slate-700">Thời điểm tiếp nhận: {formatDateTime(repair.accepted_at)}</p>
        {canCoordinateRepair ? (
          <button className="mt-4 rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={isSaving || hasAccepted} onClick={acceptRepair} type="button">
            {hasAccepted ? "Đã tiếp nhận" : "Tiếp nhận hồ sơ sửa chữa"}
          </button>
        ) : (
          <p className="mt-3 text-sm text-slate-500">Chỉ điều phối của đội phụ trách được tiếp nhận hồ sơ này.</p>
        )}
      </div> : null}

      {resolvedActiveStep === "issues" && canCoordinateRepair && hasAccepted ? (
        <div className="border-t border-slate-200 pt-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-950">Danh sách hạng mục lỗi</h2>
            <button
              className="rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              onClick={() => setShowAddIssueForm((current) => !current)}
              type="button"
            >
              {showAddIssueForm ? "Đóng thêm lỗi" : "+ Thêm lỗi"}
            </button>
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
              <button className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={isSaving} type="submit">Thêm hạng mục lỗi</button>
            </form>
          ) : null}
        </div>
      ) : null}

      {resolvedActiveStep !== "accept" ? <div className="space-y-6">
        {issues.filter(canViewIssue).length === 0 ? <p className="border-t border-slate-200 pt-6 text-sm text-slate-500">Không có hạng mục lỗi nào thuộc quyền thao tác của tài khoản này.</p> : null}
        {issues.filter(canViewIssue).map((issue) => {
          const draft = issueDrafts[issue.repair_issue_id] ?? { assigned_technician_id: "", notes: "", priority: "NORMAL", reported_symptom_detail: "", title: "" };
          const diagForm = diagnosisForms[issue.repair_issue_id] ?? emptyDiagnosisForm;
          const planForm = planForms[issue.repair_issue_id] ?? emptyPlanForm;
          const partFormRows = partForms[issue.repair_issue_id] ?? createEmptyPartForm();
          const costForm = costForms[issue.repair_issue_id] ?? createEmptyCostForm();
          const issuePartRows = issueParts(issue.repair_issue_id);
          const issueInternalCost = internalCostForIssue(issue.repair_issue_id);
          const canWorkCurrentIssue = canWorkIssue(issue);
          const hasDiagnosis = issueDiagnoses(issue.repair_issue_id).length > 0;
          const hasPlan = issuePlans(issue.repair_issue_id).length > 0;
          const canCreatePartForIssue = canWorkCurrentIssue && hasPartPrerequisites(issue.repair_issue_id);
          const canCreateCostForIssue = canWorkCurrentIssue && hasCostPrerequisites(issue.repair_issue_id);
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
                    <p className="text-sm font-medium text-teal-700">Hạng mục lỗi #{issue.issue_seq}</p>
                    <span className="text-lg font-semibold text-slate-950">{issue.title}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">{labelUrgency(issue.priority)}</span>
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
                    <span className="whitespace-nowrap">{issuePartRows.length} vật tư</span>
                    <span className="text-slate-300">•</span>
                    <span className="whitespace-nowrap">{issueCosts(issue.repair_issue_id).length} khoản chi</span>
                  </div>
                </button>
                {resolvedActiveStep === "issues" && canCoordinateRepair ? (
                  <div className="relative">
                    <button
                      className="rounded-md px-2 py-1 text-lg font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                      onClick={() => setIssueActionMenuId((current) => current === issue.repair_issue_id ? null : issue.repair_issue_id)}
                      type="button"
                    >
                      ⋮
                    </button>
                    {issueActionMenuId === issue.repair_issue_id ? (
                      <div className="absolute right-0 z-10 mt-2 min-w-40 rounded-md border border-slate-200 bg-white p-1 shadow-sm">
                        <button
                          className="block w-full rounded px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-50 hover:text-slate-950"
                          onClick={() => {
                            setExpandedIssueId(issue.repair_issue_id);
                            setIssueActionMenuId(null);
                          }}
                          type="button"
                        >
                          Chỉnh sửa
                        </button>
                        <button
                          className="block w-full rounded px-3 py-2 text-left text-sm text-red-600 transition hover:bg-red-50"
                          onClick={() => deleteIssue(issue)}
                          type="button"
                        >
                          Xóa
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {isExpanded ? (
                <>
                  {resolvedActiveStep === "issues" && canCoordinateRepair ? <div className="grid gap-4 md:grid-cols-4">
                    <Field label="Tên lỗi"><input className={controlClass} disabled={!canCoordinateRepair} onChange={(event) => setIssueDrafts((current) => ({ ...current, [issue.repair_issue_id]: { ...draft, title: event.target.value } }))} value={draft.title} /></Field>
                        <Field label="Ưu tiên"><Select disabled={!canCoordinateRepair} includeBlank={false} onChange={(value) => setIssueDrafts((current) => ({ ...current, [issue.repair_issue_id]: { ...draft, priority: value } }))} options={urgencyOptions} value={draft.priority} /></Field>
                    <Field label="Nhân sự phụ trách"><Select disabled={!canCoordinateRepair} onChange={(value) => setIssueDrafts((current) => ({ ...current, [issue.repair_issue_id]: { ...draft, assigned_technician_id: value } }))} options={teamMemberOptions(issue.assigned_repair_team_id || repair.assigned_repair_team_id || "")} value={draft.assigned_technician_id} /></Field>
                    <div className="md:col-span-2"><Field label="Triệu chứng chi tiết"><input className={controlClass} disabled={!canCoordinateRepair} onChange={(event) => setIssueDrafts((current) => ({ ...current, [issue.repair_issue_id]: { ...draft, reported_symptom_detail: event.target.value } }))} value={draft.reported_symptom_detail} /></Field></div>
                    <div className="md:col-span-4"><Field label="Ghi chú lỗi"><textarea className={`${controlClass} min-h-20`} disabled={!canCoordinateRepair} onChange={(event) => setIssueDrafts((current) => ({ ...current, [issue.repair_issue_id]: { ...draft, notes: event.target.value } }))} value={draft.notes} /></Field></div>
                    {canCoordinateRepair ? <button className="rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={isSaving} onClick={() => updateIssue(issue)} type="button">Cập nhật hạng mục lỗi</button> : null}
                  </div> : (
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
                  <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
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
                          <button className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={isSaving || !hasAccepted} onClick={() => addDiagnosis(issue)} type="button">Lưu chẩn đoán mới</button>
                        </div>
                      </>
                    ) : null}
                  </section>
                ) : null}

                <section className="rounded-2xl border border-slate-200 bg-white">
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
                                {diagnosis.is_current ? <span className="rounded-full bg-teal-700 px-2 py-1 text-xs font-semibold text-white">Hiện hành</span> : null}
                              </div>
                              <p className="mt-1 text-sm text-slate-700">{diagnosis.fault_group || "Chưa ghi nhóm lỗi"} • {diagnosis.severity || "Chưa ghi mức độ"}</p>
                            </div>
                            {!diagnosis.is_current && canWorkCurrentIssue ? <button className="font-medium text-teal-700" onClick={() => markDiagnosisCurrent(diagnosis)} type="button">Chọn hiện hành</button> : null}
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
                </section>
                  </div> : null}

                  {resolvedActiveStep === "diagnosis" && hasAccepted && !hasDiagnosis ? (
                    <div className="border-t border-slate-200 pt-4 text-sm text-slate-600">
                      Bước tiếp theo: nhập chẩn đoán cho hạng mục này. Sau khi có chẩn đoán, hệ thống mới mở phần phương án xử lý.
                    </div>
                  ) : null}

                  {resolvedActiveStep === "plan" && hasDiagnosis && (canWorkCurrentIssue || issuePlans(issue.repair_issue_id).length > 0) ? <div className="grid gap-4 border-t border-slate-200 pt-4 md:grid-cols-3">
                <h3 className="md:col-span-3 font-semibold text-slate-950">Phương án / biện pháp xử lý theo hạng mục lỗi</h3>
                {canWorkCurrentIssue ? (
                  <>
                    <Field label="Loại phương án"><Select includeBlank={false} onChange={(value) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, plan_type: value } }))} options={planTypeOptions} value={planForm.plan_type} /></Field>
                    <Field label="Cách thực hiện"><Select includeBlank={false} onChange={(value) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, execution_mode: value } }))} options={executionModeOptions} value={planForm.execution_mode} /></Field>
                    <Field label="Chi phí dự kiến"><input className={controlClass} min="0" onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, estimated_cost: event.target.value } }))} type="number" value={planForm.estimated_cost} /></Field>
                    <Field label="Thời gian dừng dự kiến"><input className={controlClass} onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, estimated_downtime: event.target.value } }))} value={planForm.estimated_downtime} /></Field>
                    <label className="flex items-center gap-2 text-sm font-medium text-slate-800"><input checked={planForm.need_parts} onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, need_parts: event.target.checked } }))} type="checkbox" />Cần vật tư</label>
                    <label className="flex items-center gap-2 text-sm font-medium text-slate-800"><input checked={planForm.need_cost} onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, need_cost: event.target.checked } }))} type="checkbox" />Cần khoản chi mới</label>
                    <div className="md:col-span-3"><Field label="Ghi chú phương án"><textarea className={`${controlClass} min-h-20`} onChange={(event) => setPlanForms((current) => ({ ...current, [issue.repair_issue_id]: { ...planForm, notes: event.target.value } }))} value={planForm.notes} /></Field></div>
                    <button className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={isSaving || issueDiagnoses(issue.repair_issue_id).length === 0} onClick={() => addPlan(issue)} type="button">Thêm phương án</button>
                  </>
                ) : null}
                <div className="md:col-span-3 space-y-2 text-sm text-slate-700">
                  {issuePlans(issue.repair_issue_id).length === 0 ? <p className="text-slate-500">Chưa có phương án.</p> : issuePlans(issue.repair_issue_id).map((plan) => (
                    <p className="rounded-md bg-slate-50 p-2" key={plan.plan_id}>
                      #{plan.plan_seq} {plan.plan_type || "Phương án"} / {plan.execution_mode || "-"} - {formatMoney(plan.estimated_cost)} {plan.is_selected ? "(đang chọn)" : ""}
                      {!plan.is_selected && canWorkCurrentIssue ? <button className="ml-3 font-medium text-teal-700" onClick={() => markPlanSelected(plan)} type="button">Chọn phương án</button> : null}
                    </p>
                  ))}
                </div>
                  </div> : null}

                  {resolvedActiveStep === "plan" && hasDiagnosis && !hasPlan ? (
                    <div className="border-t border-slate-200 pt-4 text-sm text-slate-600">
                      Bước tiếp theo: chọn phương án xử lý. Sau khi có phương án, hệ thống mới mở nhu cầu vật tư và khoản chi mới.
                    </div>
                  ) : null}

                  {resolvedActiveStep === "materials" && hasPlan && (canWorkCurrentIssue || issuePartRows.length > 0) ? <div className="border-t border-slate-200 pt-5">
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-4 md:flex-row md:items-center md:justify-between">
                    <div>
                      <h3 className="text-base font-semibold text-slate-950">Nhu cầu vật tư</h3>
                      <p className="mt-1 text-sm text-slate-500">Liệt kê các vật tư cần dùng rồi lưu một lần để kho xử lý.</p>
                    </div>
                    {issuePartRows.length > 0 ? <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{issuePartRows.length} dòng đã lưu</span> : null}
                  </div>

                  <div className="space-y-4 px-5 py-4">
                    {!hasPartPrerequisites(issue.repair_issue_id) ? <p className="text-sm text-slate-500">Cần có chẩn đoán và phương án trước khi tạo nhu cầu vật tư.</p> : null}
                    {hasPartPrerequisites(issue.repair_issue_id) && !canWorkCurrentIssue ? <p className="text-sm text-slate-500">Chỉ điều phối đội hoặc kỹ thuật phụ trách hạng mục này được tạo nhu cầu vật tư.</p> : null}
                    {canWorkCurrentIssue ? (
                      <>
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="min-w-full divide-y divide-slate-200 text-sm">
                            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                              <tr>
                                <th className="px-3 py-3">Hàng hóa</th>
                                <th className="w-40 px-3 py-3">Số lượng</th>
                                <th className="px-3 py-3">Ghi chú</th>
                                <th className="w-16 px-3 py-3 text-right"> </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white">
                              {partFormRows.map((row) => (
                                <tr key={row.draft_id}>
                                  <td className="min-w-72 px-3 py-3 align-top">
                                    <Select disabled={!canCreatePartForIssue} onChange={(value) => updatePartDraft(issue.repair_issue_id, row.draft_id, { item_id: value })} options={items} value={row.item_id} />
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

                        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                          <button className="inline-flex items-center rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60" disabled={!canCreatePartForIssue} onClick={() => appendPartDraft(issue.repair_issue_id)} type="button">+ Thêm dòng</button>
                          <button className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={isSaving || !canCreatePartForIssue} onClick={() => addParts(issue)} type="button">Lưu nhu cầu vật tư</button>
                        </div>
                      </>
                    ) : null}
                  </div>
                </section>
                  </div> : null}

                  {resolvedActiveStep === "materials" && issuePartRows.length > 0 ? canHandleStock ? <div className="overflow-x-auto border-t border-slate-200 pt-5">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-950">Bảng xử lý kho</h3>
                    <p className="mt-1 text-sm text-slate-500">Khu này dành cho thủ kho chọn nguồn cấp, giữ và xuất vật tư.</p>
                  </div>
                </div>
                <table className="min-w-full divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr><th className="px-3 py-3">Hàng hóa</th><th className="px-3 py-3">Yêu cầu</th><th className="px-3 py-3">Kho</th><th className="px-3 py-3">Vị trí</th><th className="px-3 py-3">Giữ</th><th className="px-3 py-3">Xuất</th><th className="px-3 py-3">Thao tác</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {issuePartRows.length === 0 ? <tr><td className="px-3 py-4 text-slate-500" colSpan={7}>Chưa có vật tư.</td></tr> : issuePartRows.map((part) => {
                      const source = sourceDrafts[part.repair_part_request_id] ?? { location_id: part.location_id ?? "", warehouse_id: part.warehouse_id ?? "" };
                      const rowLocations = locations.filter((location) => !source.warehouse_id || location.warehouseId === source.warehouse_id);
                      return (
                        <tr key={part.repair_part_request_id}>
                          <td className="px-3 py-3 align-top">
                            <div className="font-medium text-slate-900">{itemLabels[part.item_id]}</div>
                            {part.request_note ? <div className="mt-1 text-xs text-slate-500">{part.request_note}</div> : null}
                          </td>
                          <td className="px-3 py-3">{formatQty(part.qty_requested)}</td>
                          <td className="min-w-44 px-3 py-3"><Select disabled={!canHandleStock || part.qty_reserved > 0 || part.qty_issued > 0} onChange={(value) => setSourceDrafts((current) => ({ ...current, [part.repair_part_request_id]: { location_id: "", warehouse_id: value } }))} options={warehouses} value={source.warehouse_id} /></td>
                          <td className="min-w-44 px-3 py-3"><Select disabled={!canHandleStock || part.qty_reserved > 0 || part.qty_issued > 0} onChange={(value) => setSourceDrafts((current) => ({ ...current, [part.repair_part_request_id]: { ...source, location_id: value } }))} options={rowLocations} value={source.location_id} /></td>
                          <td className="px-3 py-3">{formatQty(part.qty_reserved)}</td>
                          <td className="px-3 py-3">{formatQty(part.qty_issued)}</td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <button className="font-medium text-slate-700 disabled:text-slate-400" disabled={isSaving || part.qty_reserved > 0 || part.qty_issued > 0} onClick={() => savePartSource(part)} type="button">Lưu nguồn</button>
                            <button className="ml-3 font-medium text-teal-700 disabled:text-slate-400" disabled={isSaving || !part.warehouse_id || !part.location_id || part.qty_requested - part.qty_reserved - part.qty_issued <= 0} onClick={() => reservePart(part)} type="button">Giữ</button>
                            <button className="ml-3 font-medium text-amber-700 disabled:text-slate-400" disabled={isSaving || part.qty_reserved <= 0} onClick={() => releasePart(part)} type="button">Hủy giữ</button>
                            <button className="ml-3 font-medium text-slate-700 disabled:text-slate-400" disabled={isSaving || part.qty_reserved <= 0} onClick={() => issuePart(part)} type="button">Xuất</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                  </div> : <div className="border-t border-slate-200 pt-5">
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="border-b border-slate-200 px-5 py-4">
                    <h3 className="text-base font-semibold text-slate-950">Trạng thái cấp vật tư</h3>
                    <p className="mt-1 text-sm text-slate-500">Kỹ thuật chỉ cần theo dõi vật tư đã được kho giữ hay xuất đến đâu.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                      <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <tr><th className="px-3 py-3">Hàng hóa</th><th className="px-3 py-3">Yêu cầu</th><th className="px-3 py-3">Đã xuất</th><th className="px-3 py-3">Còn thiếu</th><th className="px-3 py-3">Trạng thái</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {issuePartRows.map((part) => {
                          const remainingQty = Math.max(part.qty_requested - part.qty_issued, 0);
                          return (
                            <tr key={part.repair_part_request_id}>
                              <td className="px-3 py-3 align-top">
                                <div className="font-medium text-slate-900">{itemLabels[part.item_id]}</div>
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
                </div>
                  </div> : null}

                  {resolvedActiveStep === "materials" && issuePartRows.length > 0 ? <div className="border-t border-slate-200 pt-4">
                    <h3 className="font-semibold text-slate-950">Vật tư đã xuất / chi phí nội bộ của hạng mục</h3>
                    <p className="mt-2 text-sm text-slate-600">Tổng giá trị vật tư nội bộ: {formatMoney(issueInternalCost)}</p>
                  </div> : null}

                  {resolvedActiveStep === "materials" && hasPlan && (canWorkCurrentIssue || issueCosts(issue.repair_issue_id).length > 0) ? <div className="grid gap-4 border-t border-slate-200 pt-4 md:grid-cols-4">
                <h3 className="md:col-span-4 font-semibold text-slate-950">Khoản chi mới cần duyệt theo hạng mục lỗi</h3>
                {!hasCostPrerequisites(issue.repair_issue_id) ? <p className="md:col-span-4 text-sm text-slate-500">Cần có phương án trước khi tạo khoản chi mới.</p> : null}
                {hasCostPrerequisites(issue.repair_issue_id) && !canWorkCurrentIssue ? <p className="md:col-span-4 text-sm text-slate-500">Chỉ điều phối đội hoặc kỹ thuật phụ trách hạng mục này được tạo khoản chi mới.</p> : null}
                {canWorkCurrentIssue ? (
                  <>
                    <Field label="Loại chi phí"><Select disabled={!canCreateCostForIssue} onChange={(value) => setCostForms((current) => ({ ...current, [issue.repair_issue_id]: { ...costForm, cost_type_code: value } }))} options={costTypes} value={costForm.cost_type_code} /></Field>
                    <Field label="Nhà cung cấp"><Select disabled={!canCreateCostForIssue} onChange={(value) => setCostForms((current) => ({ ...current, [issue.repair_issue_id]: { ...costForm, vendor_id: value } }))} options={vendors} value={costForm.vendor_id} /></Field>
                    <Field label="Số tiền dự kiến"><input className={controlClass} disabled={!canCreateCostForIssue} min="0" onChange={(event) => setCostForms((current) => ({ ...current, [issue.repair_issue_id]: { ...costForm, amount_estimated: event.target.value } }))} type="number" value={costForm.amount_estimated} /></Field>
                    <Field label="Ghi chú"><input className={controlClass} disabled={!canCreateCostForIssue} onChange={(event) => setCostForms((current) => ({ ...current, [issue.repair_issue_id]: { ...costForm, notes: event.target.value } }))} value={costForm.notes} /></Field>
                    <button className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={isSaving || !canCreateCostForIssue} onClick={() => createCostRequest(issue)} type="button">Tạo khoản chi</button>
                  </>
                ) : null}
                <div className="md:col-span-4 space-y-2 text-sm text-slate-700">
                  {issueCosts(issue.repair_issue_id).length === 0 ? <p className="text-slate-500">Chưa có khoản chi mới.</p> : issueCosts(issue.repair_issue_id).map((cost) => (
                    <p className="rounded-md bg-slate-50 p-2" key={cost.cost_request_id}>
                      {cost.cost_request_code} - {cost.cost_type_code} - {formatMoney(cost.estimated_amount ?? cost.amount_estimated)} - {cost.status}
                      <Link className="ml-3 font-semibold text-teal-700" href={`/cost-approval/${cost.cost_request_id}`}>Mở duyệt chi</Link>
                    </p>
                  ))}
                </div>
                  </div> : null}
                </>
              ) : null}
            </section>
          );
        })}
      </div> : null}
    </section>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <section className="border-l border-slate-200 pl-4 first:border-l-0 first:pl-0">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-2 text-lg font-semibold text-slate-950">{value}</p>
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
