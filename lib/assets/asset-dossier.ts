import { createServerSupabaseClient } from "@/lib/supabase/server";

type AssetRow = {
  active: boolean | null;
  actual_manager_name: string | null;
  asset_code: string;
  asset_id: string;
  asset_name: string;
  asset_type: string;
  company_id: string;
  current_location_text: string | null;
  current_location_type: string | null;
  current_location_updated_at: string | null;
  current_status: string;
  default_location_id: string | null;
  deactivated_date: string | null;
  department_id: string | null;
  description: string | null;
  in_service_date: string | null;
  maintenance_department_id: string | null;
  maintenance_vendor_id: string | null;
  managing_department_id: string | null;
  manufacture_year: number | null;
  model: string | null;
  origin_country: string | null;
  owner_user_id: string | null;
  is_active: boolean;
  plate_no: string | null;
  primary_operator_name: string | null;
  purchase_date: string | null;
  serial_no: string | null;
  supplier_vendor_id: string | null;
  latest_usage_end_state: string | null;
  warranty_expiry_date: string | null;
  warranty_period_months: number | null;
};

type CompanyRow = {
  company_code: string;
  company_id: string;
  company_name: string;
};

type DepartmentRow = {
  department_code: string;
  department_id: string;
  department_name: string;
};

type LocationRow = {
  location_code: string;
  location_id: string;
  location_name: string;
};

type VendorRow = {
  vendor_code: string;
  vendor_id: string;
  vendor_name: string;
};

type UserProfileRow = {
  email_login: string;
  full_name: string | null;
  user_id: string;
};

type AssetAssignmentRow = {
  asset_id: string;
  assignment_id: string;
  effective_from: string;
  effective_to: string | null;
  is_current: boolean;
  managing_department_id: string;
};

type AssetGroupMemberRow = {
  asset_group_id: string;
  asset_id: string;
};

type AssetScopeRow = {
  asset_group_id: string | null;
  asset_id: string | null;
  department_id: string | null;
  include_mode: boolean;
  is_active: boolean;
  scope_id: string;
  scope_type: string;
  user_id: string;
};

type UserRoleRow = {
  role_code: string;
  user_id: string;
};

type RepairTeamRow = {
  repair_team_id: string;
  team_code: string;
  team_name: string;
};

type RepairTeamMemberRow = {
  member_role: string;
  repair_team_id: string;
  user_id: string;
};

type AssetDocumentRow = {
  asset_document_id: string;
  asset_id: string;
  document_type: string | null;
  file_name: string;
  file_url: string;
  note: string | null;
  uploaded_at: string;
};

type RepairRow = {
  repair_code: string;
  repair_id: string;
  reported_at: string;
  status: string;
  symptoms: string;
  urgency: string;
};

type IssueRow = {
  issue_seq: number;
  repair_id: string;
  repair_issue_id: string;
  status: string;
  title: string;
};

type DiagnosisRow = {
  fault_group: string | null;
  preliminary_cause: string | null;
  repair_issue_id: string;
};

type PlanRow = {
  execution_mode: string | null;
  plan_type: string | null;
  repair_issue_id: string;
};

type PartRequestRow = {
  item_id: string;
  qty_issued: number;
  repair_id: string;
  repair_issue_id: string | null;
  repair_part_request_id: string;
};

type StockTransactionRow = {
  extended_cost: number;
  item_id: string;
  qty: number;
  ref_doc_id: string;
  txn_datetime: string;
  unit_cost: number;
};

type ItemRow = {
  item_code: string;
  item_id: string;
  item_name: string;
};

type CostRequestRow = {
  amount_estimated: number;
  cost_request_code: string;
  cost_request_id: string;
  cost_type_code: string;
  estimated_amount?: number | null;
  repair_issue_id: string | null;
  source_repair_id: string | null;
  status: string;
};

type ApprovalStepRow = {
  approval_level: number;
  approver_role_code: string;
  cost_request_id: string;
  status: string;
};

type AssetUseLineRow = {
  actual_end_at: string | null;
  actual_start_at: string | null;
  approved_charge: number;
  asset_id: string;
  hold_until: string | null;
  line_seq: number;
  planned_end_at: string;
  planned_start_at: string;
  return_location_text: string | null;
  return_location_type: string | null;
  return_mode: string | null;
  status: string;
  use_request_id: string;
  use_request_line_id: string;
};

type AssetUseRequestRow = {
  project_ref: string | null;
  request_code: string;
  status: string;
  use_request_id: string;
  usage_location: string | null;
};

type DowntimeRow = {
  ended_at: string | null;
  fault_mode: string;
  is_billable_pause: boolean;
  repair_request_id: string | null;
  started_at: string;
  use_request_line_id: string;
};

type AssetMovementRow = {
  asset_id: string;
  from_location_ref: string | null;
  from_location_type: string | null;
  moved_at: string;
  movement_type: string;
  notes: string | null;
  to_location_ref: string | null;
  to_location_type: string | null;
  use_request_line_id: string | null;
};

export type AssetDossierData = {
  asset: AssetRow;
  company: CompanyRow | null;
  costRequests: Array<CostRequestRow & {
    currentApprovalLevel: string | null;
    issue: IssueRow | null;
    repair: RepairRow | null;
  }>;
  department: DepartmentRow | null;
  defaultLocation: LocationRow | null;
  documents: AssetDocumentRow[];
  history: Array<{
    currentDiagnosis: string;
    currentPlan: string;
    issue: IssueRow;
    repair: RepairRow;
  }>;
  issues: Array<IssueRow & {
    currentDiagnosis: string;
    currentPlan: string;
    repair: RepairRow | null;
  }>;
  issuedParts: Array<{
    extendedCost: number;
    issue: IssueRow | null;
    item: ItemRow | null;
    qty: number;
    repair: RepairRow | null;
    txnDatetime: string | null;
    unitCost: number;
  }>;
  repairs: RepairRow[];
  installedComponents: Array<{
    asset_component_id: string;
    position_code: string | null;
    position_label: string | null;
    itemName: string | null;
    serialNo: string | null;
    self_tag_code: string | null;
    spec: string | null;
    installed_at: string | null;
  }>;
  currentAssignment: {
    assignment: AssetAssignmentRow | null;
    department: DepartmentRow | null;
  };
  maintenanceDepartment: DepartmentRow | null;
  maintenanceVendor: VendorRow | null;
  supplierVendor: VendorRow | null;
  systemScopeUsers: Array<{
    emailLogin: string;
    fullName: string | null;
    roleCodes: string[];
    scopeSources: string[];
    teamLabels: string[];
    userId: string;
  }>;
  summary: {
    approvedCostRequestTotal: number;
    costRequestCount: number;
    estimatedCostRequestTotal: number;
    internalPartsCostTotal: number;
    issueCount: number;
    lifecycleCostBasicTotal: number;
    openIssueCount: number;
    repairCount: number;
  };
  currentLocation: {
    sourceLabel: string;
    text: string;
    type: string | null;
    updatedAt: string | null;
  };
  currentStateDriver: {
    label: string;
    repair: RepairRow | null;
    request: AssetUseRequestRow | null;
    usageLine: AssetUseLineRow | null;
  } | null;
  latestMovement: AssetMovementRow | null;
  usageLines: Array<AssetUseLineRow & {
    downtimeCount: number;
    downtimeLogs: DowntimeRow[];
    request: AssetUseRequestRow | null;
  }>;
};

function sum(values: number[]) {
  return values.reduce((total, value) => total + Number(value || 0), 0);
}

function currentDiagnosisText(row: DiagnosisRow | undefined) {
  if (!row) {
    return "-";
  }

  return [row.fault_group, row.preliminary_cause].filter(Boolean).join(" - ") || "-";
}

function currentPlanText(row: PlanRow | undefined) {
  if (!row) {
    return "-";
  }

  return [row.plan_type, row.execution_mode].filter(Boolean).join(" / ") || "-";
}

export async function getAssetDossier(assetId: string): Promise<AssetDossierData | null> {
  const supabase = await createServerSupabaseClient();

  const { data: asset, error: assetError } = await supabase
    .from("assets")
    .select("*")
    .eq("asset_id", assetId)
    .maybeSingle();

  if (assetError) {
    throw assetError;
  }

  if (!asset) {
    return null;
  }

  const assetRow = asset as AssetRow;

  const [currentAssignmentResult, assetGroupMemberResult] = await Promise.all([
    supabase
      .from("asset_management_assignments")
      .select("assignment_id, asset_id, managing_department_id, effective_from, effective_to, is_current")
      .eq("asset_id", assetId)
      .eq("is_current", true)
      .maybeSingle(),
    supabase
      .from("asset_group_members")
      .select("asset_group_id, asset_id")
      .eq("asset_id", assetId)
      .maybeSingle(),
  ]);

  const prefetchError = currentAssignmentResult.error ?? assetGroupMemberResult.error;
  if (prefetchError) {
    throw prefetchError;
  }

  const currentAssignment = (currentAssignmentResult.data as AssetAssignmentRow | null) ?? null;
  const assetGroupMember = (assetGroupMemberResult.data as AssetGroupMemberRow | null) ?? null;
  const currentManagingDepartmentId = currentAssignment?.managing_department_id ?? assetRow.managing_department_id ?? assetRow.department_id;

  const [companyResult, departmentResult, defaultLocationResult, supplierVendorResult, maintenanceVendorResult, maintenanceDepartmentResult, documentResult, repairResult] = await Promise.all([
    supabase.from("companies").select("company_id, company_code, company_name").eq("company_id", assetRow.company_id).maybeSingle(),
    currentManagingDepartmentId
      ? supabase.from("departments").select("department_id, department_code, department_name").eq("department_id", currentManagingDepartmentId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    assetRow.default_location_id
      ? supabase.from("locations").select("location_id, location_code, location_name").eq("location_id", assetRow.default_location_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    assetRow.supplier_vendor_id
      ? supabase.from("vendors").select("vendor_id, vendor_code, vendor_name").eq("vendor_id", assetRow.supplier_vendor_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    assetRow.maintenance_vendor_id
      ? supabase.from("vendors").select("vendor_id, vendor_code, vendor_name").eq("vendor_id", assetRow.maintenance_vendor_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    assetRow.maintenance_department_id
      ? supabase.from("departments").select("department_id, department_code, department_name").eq("department_id", assetRow.maintenance_department_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("asset_documents")
      .select("asset_document_id, asset_id, file_name, file_url, document_type, note, uploaded_at")
      .eq("asset_id", assetId)
      .order("uploaded_at", { ascending: false }),
    supabase
      .from("repair_requests")
      .select("repair_id, repair_code, reported_at, status, urgency, symptoms")
      .eq("asset_id", assetId)
      .order("reported_at", { ascending: false }),
  ]);

  const firstError =
    companyResult.error ??
    departmentResult.error ??
    defaultLocationResult.error ??
    supplierVendorResult.error ??
    maintenanceVendorResult.error ??
    maintenanceDepartmentResult.error ??
    documentResult.error ??
    repairResult.error;
  if (firstError) {
    throw firstError;
  }

  const repairs = (repairResult.data ?? []) as RepairRow[];
  const repairIds = repairs.map((repair) => repair.repair_id);

  const [issueResult, costResult, partResult, usageLineResult, movementResult] = await Promise.all([
    repairIds.length > 0
      ? supabase.from("repair_issues").select("*").in("repair_id", repairIds).order("issue_seq")
      : Promise.resolve({ data: [], error: null }),
    repairIds.length > 0
      ? supabase.from("cost_requests").select("*").in("source_repair_id", repairIds).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    repairIds.length > 0
      ? supabase.from("repair_part_requests").select("repair_part_request_id, repair_id, repair_issue_id, item_id, qty_issued").in("repair_id", repairIds)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("asset_use_request_lines").select("*").eq("asset_id", assetId).order("created_at", { ascending: false }).limit(20),
    supabase
      .from("asset_movements")
      .select("asset_id, use_request_line_id, movement_type, from_location_type, from_location_ref, to_location_type, to_location_ref, moved_at, notes")
      .eq("asset_id", assetId)
      .order("moved_at", { ascending: false })
      .limit(5),
  ]);

  const secondError = issueResult.error ?? costResult.error ?? partResult.error ?? usageLineResult.error ?? movementResult.error;
  if (secondError) {
    throw secondError;
  }

  const issues = (issueResult.data ?? []) as IssueRow[];
  const costRequests = (costResult.data ?? []) as CostRequestRow[];
  const partRequests = ((partResult.data ?? []) as PartRequestRow[]).filter((part) => Number(part.qty_issued || 0) > 0);
  const usageLines = (usageLineResult.data ?? []) as AssetUseLineRow[];
  const movements = (movementResult.data ?? []) as AssetMovementRow[];
  const issueIds = issues.map((issue) => issue.repair_issue_id);
  const partIds = partRequests.map((part) => part.repair_part_request_id);
  const costRequestIds = costRequests.map((cost) => cost.cost_request_id);
  const itemIds = Array.from(new Set(partRequests.map((part) => part.item_id)));
  const usageRequestIds = Array.from(new Set(usageLines.map((line) => line.use_request_id)));
  const usageLineIds = usageLines.map((line) => line.use_request_line_id);

  const [diagnosisResult, planResult, txnResult, itemResult, stepResult, usageRequestResult, downtimeResult] = await Promise.all([
    issueIds.length > 0
      ? supabase.from("repair_issue_diagnoses").select("repair_issue_id, fault_group, preliminary_cause").in("repair_issue_id", issueIds).eq("is_current", true)
      : Promise.resolve({ data: [], error: null }),
    issueIds.length > 0
      ? supabase.from("repair_issue_plans").select("repair_issue_id, plan_type, execution_mode").in("repair_issue_id", issueIds).eq("is_selected", true)
      : Promise.resolve({ data: [], error: null }),
    partIds.length > 0
      ? supabase
          .from("stock_transactions")
          .select("ref_doc_id, item_id, qty, unit_cost, extended_cost, txn_datetime")
          .in("ref_doc_id", partIds)
          .eq("txn_type", "ISSUE_TO_REPAIR")
          .order("txn_datetime", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    itemIds.length > 0
      ? supabase.from("item_master").select("item_id, item_code, item_name").in("item_id", itemIds)
      : Promise.resolve({ data: [], error: null }),
    costRequestIds.length > 0
      ? supabase.from("cost_approval_steps").select("cost_request_id, approval_level, approver_role_code, status").in("cost_request_id", costRequestIds).eq("status", "CURRENT")
      : Promise.resolve({ data: [], error: null }),
    usageRequestIds.length > 0
      ? supabase.from("asset_use_requests").select("use_request_id, request_code, project_ref, status, usage_location").in("use_request_id", usageRequestIds)
      : Promise.resolve({ data: [], error: null }),
    usageLineIds.length > 0
      ? supabase.from("asset_usage_downtime_logs").select("*").in("use_request_line_id", usageLineIds).order("started_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  const thirdError = diagnosisResult.error ?? planResult.error ?? txnResult.error ?? itemResult.error ?? stepResult.error ?? usageRequestResult.error ?? downtimeResult.error;
  if (thirdError) {
    throw thirdError;
  }

  const [assetScopeResult, departmentScopeResult, groupScopeResult] = await Promise.all([
    supabase
      .from("asset_manager_scopes")
      .select("scope_id, user_id, asset_id, department_id, asset_group_id, scope_type, include_mode, is_active")
      .eq("is_active", true)
      .eq("scope_type", "ASSET")
      .eq("asset_id", assetId),
    currentManagingDepartmentId
      ? supabase
          .from("asset_manager_scopes")
          .select("scope_id, user_id, asset_id, department_id, asset_group_id, scope_type, include_mode, is_active")
          .eq("is_active", true)
          .eq("scope_type", "DEPARTMENT")
          .eq("department_id", currentManagingDepartmentId)
      : Promise.resolve({ data: [], error: null }),
    assetGroupMember?.asset_group_id
      ? supabase
          .from("asset_manager_scopes")
          .select("scope_id, user_id, asset_id, department_id, asset_group_id, scope_type, include_mode, is_active")
          .eq("is_active", true)
          .eq("scope_type", "GROUP")
          .eq("asset_group_id", assetGroupMember.asset_group_id)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const scopeError = assetScopeResult.error ?? departmentScopeResult.error ?? groupScopeResult.error;
  if (scopeError) {
    throw scopeError;
  }

  const diagnoses = (diagnosisResult.data ?? []) as DiagnosisRow[];
  const plans = (planResult.data ?? []) as PlanRow[];
  const transactions = (txnResult.data ?? []) as StockTransactionRow[];
  const items = (itemResult.data ?? []) as ItemRow[];
  const steps = (stepResult.data ?? []) as ApprovalStepRow[];
  const usageRequests = (usageRequestResult.data ?? []) as AssetUseRequestRow[];
  const downtimeLogs = (downtimeResult.data ?? []) as DowntimeRow[];
  const relevantScopes = [
    ...((assetScopeResult.data ?? []) as AssetScopeRow[]),
    ...((departmentScopeResult.data ?? []) as AssetScopeRow[]),
    ...((groupScopeResult.data ?? []) as AssetScopeRow[]),
  ];
  const includedScopeUserIds = Array.from(
    relevantScopes.reduce((userIds, scope) => {
      if (scope.include_mode) {
        userIds.add(scope.user_id);
      } else {
        userIds.delete(scope.user_id);
      }
      return userIds;
    }, new Set<string>()),
  );

  const [scopeProfileResult, scopeRoleResult, scopeTeamMemberResult, scopeTeamResult] = await Promise.all([
    includedScopeUserIds.length > 0
      ? supabase.from("user_profiles").select("user_id, full_name, email_login").in("user_id", includedScopeUserIds)
      : Promise.resolve({ data: [], error: null }),
    includedScopeUserIds.length > 0
      ? supabase.from("user_profile_roles").select("user_id, role_code").in("user_id", includedScopeUserIds)
      : Promise.resolve({ data: [], error: null }),
    includedScopeUserIds.length > 0
      ? supabase.from("repair_team_members").select("user_id, repair_team_id, member_role").eq("is_active", true).in("user_id", includedScopeUserIds)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("repair_teams").select("repair_team_id, team_code, team_name").eq("is_active", true),
  ]);

  const scopeMetaError = scopeProfileResult.error ?? scopeRoleResult.error ?? scopeTeamMemberResult.error ?? scopeTeamResult.error;
  if (scopeMetaError) {
    throw scopeMetaError;
  }

  const repairById = new Map(repairs.map((repair) => [repair.repair_id, repair]));
  const issueById = new Map(issues.map((issue) => [issue.repair_issue_id, issue]));
  const diagnosisByIssueId = new Map(diagnoses.map((diagnosis) => [diagnosis.repair_issue_id, diagnosis]));
  const planByIssueId = new Map(plans.map((plan) => [plan.repair_issue_id, plan]));
  const itemById = new Map(items.map((item) => [item.item_id, item]));
  const partById = new Map(partRequests.map((part) => [part.repair_part_request_id, part]));
  const currentStepByCostId = new Map(steps.map((step) => [step.cost_request_id, step]));
  const usageRequestById = new Map(usageRequests.map((request) => [request.use_request_id, request]));
  const scopeProfileById = new Map(((scopeProfileResult.data ?? []) as UserProfileRow[]).map((profile) => [profile.user_id, profile]));
  const scopeRolesByUserId = new Map<string, string[]>();
  (((scopeRoleResult.data ?? []) as UserRoleRow[])).forEach((row) => {
    const current = scopeRolesByUserId.get(row.user_id) ?? [];
    current.push(row.role_code);
    scopeRolesByUserId.set(row.user_id, current);
  });
  const repairTeamById = new Map(((scopeTeamResult.data ?? []) as RepairTeamRow[]).map((team) => [team.repair_team_id, team]));
  const teamLabelsByUserId = new Map<string, string[]>();
  (((scopeTeamMemberResult.data ?? []) as RepairTeamMemberRow[])).forEach((row) => {
    const team = repairTeamById.get(row.repair_team_id);
    const current = teamLabelsByUserId.get(row.user_id) ?? [];
    current.push(team ? `${team.team_code} - ${team.team_name}` : row.repair_team_id);
    teamLabelsByUserId.set(row.user_id, current);
  });
  const scopeSourcesByUserId = new Map<string, Set<string>>();
  relevantScopes.forEach((scope) => {
    if (!scope.include_mode || !includedScopeUserIds.includes(scope.user_id)) {
      return;
    }
    if (!scopeSourcesByUserId.has(scope.user_id)) {
      scopeSourcesByUserId.set(scope.user_id, new Set<string>());
    }
    scopeSourcesByUserId.get(scope.user_id)?.add(
      scope.scope_type === "ASSET" ? "Riêng tài sản" : scope.scope_type === "DEPARTMENT" ? "Phạm vi tài sản theo đơn vị" : "Phạm vi tài sản theo nhóm",
    );
  });

  const issuedParts = transactions.map((txn) => {
    const part = partById.get(txn.ref_doc_id) ?? null;
    const issue = part?.repair_issue_id ? issueById.get(part.repair_issue_id) ?? null : null;
    return {
      extendedCost: Number(txn.extended_cost || 0),
      issue,
      item: itemById.get(txn.item_id) ?? null,
      qty: Number(txn.qty || 0),
      repair: part ? repairById.get(part.repair_id) ?? null : null,
      txnDatetime: txn.txn_datetime,
      unitCost: Number(txn.unit_cost || 0),
    };
  });

  const transactionPartIds = new Set(transactions.map((txn) => txn.ref_doc_id));
  const fallbackIssuedParts = partRequests
    .filter((part) => !transactionPartIds.has(part.repair_part_request_id))
    .map((part) => ({
      extendedCost: 0,
      issue: part.repair_issue_id ? issueById.get(part.repair_issue_id) ?? null : null,
      item: itemById.get(part.item_id) ?? null,
      qty: Number(part.qty_issued || 0),
      repair: repairById.get(part.repair_id) ?? null,
      txnDatetime: null,
      unitCost: 0,
    }));

  const allIssuedParts = [...issuedParts, ...fallbackIssuedParts];
  const internalPartsCostTotal = sum(allIssuedParts.map((part) => part.extendedCost));
  const estimatedCostRequestTotal = sum(costRequests.map((cost) => Number(cost.estimated_amount ?? cost.amount_estimated ?? 0)));
  const approvedCostRequestTotal = sum(
    costRequests
      .filter((cost) => cost.status === "APPROVED")
      .map((cost) => Number(cost.estimated_amount ?? cost.amount_estimated ?? 0)),
  );
  const latestMovement = movements[0] ?? null;
  const currentUsageLine =
    usageLines.find((line) => ["IN_USE", "STANDBY_ON_SITE", "STOPPED_DOWN", "UNDER_REPAIR"].includes(line.status)) ?? null;
  const openRepair = repairs.find((repair) => !["COMPLETED", "CANCELLED"].includes(repair.status)) ?? null;
  const defaultLocationLabel = defaultLocationResult.data
    ? `${(defaultLocationResult.data as LocationRow).location_code} - ${(defaultLocationResult.data as LocationRow).location_name}`
    : "Chưa cấu hình bãi gốc / vị trí mặc định";
  const currentLocationSource =
    currentUsageLine
      ? `Dòng sử dụng #${currentUsageLine.line_seq}`
      : openRepair
        ? `Phiếu sửa chữa ${openRepair.repair_code}`
        : latestMovement
          ? `Movement ${latestMovement.movement_type}`
          : "Snapshot trên hồ sơ tài sản";
  const currentStateDriver = currentUsageLine
    ? {
        label: `Dòng sử dụng #${currentUsageLine.line_seq} - ${usageRequestById.get(currentUsageLine.use_request_id)?.request_code ?? currentUsageLine.use_request_id}`,
        repair: null,
        request: usageRequestById.get(currentUsageLine.use_request_id) ?? null,
        usageLine: currentUsageLine,
      }
    : openRepair
      ? {
          label: `Phiếu sửa chữa ${openRepair.repair_code}`,
          repair: openRepair,
          request: null,
          usageLine: null,
        }
      : null;

  const componentResult = await supabase
    .from("asset_components")
    .select("asset_component_id, position_code, position_label, item_id, serial_unit_id, self_tag_code, spec, installed_at")
    .eq("asset_id", assetId)
    .eq("status", "INSTALLED")
    .order("position_code", { ascending: true });
  const componentRows = (componentResult.data ?? []) as Array<{
    asset_component_id: string;
    position_code: string | null;
    position_label: string | null;
    item_id: string | null;
    serial_unit_id: string | null;
    self_tag_code: string | null;
    spec: string | null;
    installed_at: string | null;
  }>;
  const componentItemIds = Array.from(new Set(componentRows.map((row) => row.item_id).filter(Boolean))) as string[];
  const componentSerialIds = Array.from(new Set(componentRows.map((row) => row.serial_unit_id).filter(Boolean))) as string[];
  const [componentItemResult, componentSerialResult] = await Promise.all([
    componentItemIds.length > 0
      ? supabase.from("item_master").select("item_id, item_code, item_name").in("item_id", componentItemIds)
      : Promise.resolve({ data: [], error: null }),
    componentSerialIds.length > 0
      ? supabase.from("serial_units").select("serial_unit_id, serial_no").in("serial_unit_id", componentSerialIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const componentItemName = new Map(
    ((componentItemResult.data ?? []) as Array<{ item_id: string; item_code: string; item_name: string }>).map((row) => [row.item_id, `${row.item_code} - ${row.item_name}`]),
  );
  const componentSerialNo = new Map(
    ((componentSerialResult.data ?? []) as Array<{ serial_unit_id: string; serial_no: string }>).map((row) => [row.serial_unit_id, row.serial_no]),
  );
  const installedComponents = componentRows.map((row) => ({
    asset_component_id: row.asset_component_id,
    installed_at: row.installed_at,
    itemName: row.item_id ? componentItemName.get(row.item_id) ?? null : null,
    position_code: row.position_code,
    position_label: row.position_label,
    self_tag_code: row.self_tag_code,
    serialNo: row.serial_unit_id ? componentSerialNo.get(row.serial_unit_id) ?? null : null,
    spec: row.spec,
  }));

  return {
    asset: assetRow,
    company: companyResult.data as CompanyRow | null,
    costRequests: costRequests.map((cost) => {
      const step = currentStepByCostId.get(cost.cost_request_id);
      const issue = cost.repair_issue_id ? issueById.get(cost.repair_issue_id) ?? null : null;
      return {
        ...cost,
        currentApprovalLevel: step ? `L${step.approval_level} - ${step.approver_role_code}` : null,
        issue,
        repair: cost.source_repair_id ? repairById.get(cost.source_repair_id) ?? null : null,
      };
    }),
    defaultLocation: defaultLocationResult.data as LocationRow | null,
    department: departmentResult.data as DepartmentRow | null,
    documents: (documentResult.data ?? []) as AssetDocumentRow[],
    history: issues
      .map((issue) => ({
        currentDiagnosis: currentDiagnosisText(diagnosisByIssueId.get(issue.repair_issue_id)),
        currentPlan: currentPlanText(planByIssueId.get(issue.repair_issue_id)),
        issue,
        repair: repairById.get(issue.repair_id),
      }))
      .filter((row): row is AssetDossierData["history"][number] => Boolean(row.repair))
      .sort((a, b) => new Date(b.repair.reported_at).getTime() - new Date(a.repair.reported_at).getTime()),
    issues: issues.map((issue) => ({
      ...issue,
      currentDiagnosis: currentDiagnosisText(diagnosisByIssueId.get(issue.repair_issue_id)),
      currentPlan: currentPlanText(planByIssueId.get(issue.repair_issue_id)),
      repair: repairById.get(issue.repair_id) ?? null,
    })),
    installedComponents,
    issuedParts: allIssuedParts,
    currentAssignment: {
      assignment: currentAssignment,
      department: departmentResult.data as DepartmentRow | null,
    },
    maintenanceDepartment: maintenanceDepartmentResult.data as DepartmentRow | null,
    maintenanceVendor: maintenanceVendorResult.data as VendorRow | null,
    repairs,
    supplierVendor: supplierVendorResult.data as VendorRow | null,
    systemScopeUsers: includedScopeUserIds.map((userId) => {
      const profile = scopeProfileById.get(userId);
      return {
        emailLogin: profile?.email_login ?? userId,
        fullName: profile?.full_name ?? null,
        roleCodes: scopeRolesByUserId.get(userId) ?? [],
        scopeSources: Array.from(scopeSourcesByUserId.get(userId) ?? []),
        teamLabels: teamLabelsByUserId.get(userId) ?? [],
        userId,
      };
    }),
    currentLocation: {
      sourceLabel: currentLocationSource,
      text: assetRow.current_location_text || defaultLocationLabel,
      type: assetRow.current_location_type,
      updatedAt: assetRow.current_location_updated_at,
    },
    currentStateDriver,
    latestMovement,
    summary: {
      approvedCostRequestTotal,
      costRequestCount: costRequests.length,
      estimatedCostRequestTotal,
      internalPartsCostTotal,
      issueCount: issues.length,
      lifecycleCostBasicTotal: internalPartsCostTotal + approvedCostRequestTotal,
      openIssueCount: issues.filter((issue) => !["COMPLETED", "CANCELLED"].includes(issue.status)).length,
      repairCount: repairs.length,
    },
    usageLines: usageLines.map((line) => {
      const lineDowntimes = downtimeLogs.filter((downtime) => downtime.use_request_line_id === line.use_request_line_id);
      return {
        ...line,
        downtimeCount: lineDowntimes.length,
        downtimeLogs: lineDowntimes,
        request: usageRequestById.get(line.use_request_id) ?? null,
      };
    }),
  };
}
