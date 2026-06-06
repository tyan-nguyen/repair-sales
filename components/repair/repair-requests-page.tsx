"use client";

import Link from "next/link";
import { FormEvent, Fragment, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { DataTableShell, SectionShell } from "@/components/ui/section-shell";
import { StatusBadge } from "@/components/ui/status-badge";
import { useRoleOverride, useUserRoles } from "@/components/layout/user-role-context";
import { Field, Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { Option, rowOptions } from "@/lib/vertical-slice/options";

type UserProfile = {
  department_id: string | null;
  email_login: string;
  full_name: string | null;
  primary_company_id: string | null;
};

type UserRoleRow = {
  role_code: string;
};

type RepairTeamMemberScopeRow = {
  repair_team_id: string;
};

type TeamMemberRow = {
  member_role: string;
  repair_team_id: string;
  specialty: string | null;
  user_id: string;
  user_profiles?:
    | {
        email_login: string;
        full_name: string | null;
      }
    | Array<{
        email_login: string;
        full_name: string | null;
      }>
    | null;
};

type AssetRow = {
  asset_code: string;
  asset_id: string;
  asset_name: string | null;
  default_location_id?: string | null;
  default_warehouse_id?: string | null;
  department_id?: string | null;
  is_active: boolean;
};

type WarehouseMetaRow = {
  department_id?: string | null;
  is_active?: boolean;
  warehouse_id: string;
  warehouse_purpose?: "NORMAL_MATERIALS" | "REPAIR_PARTS" | null;
};

type RepairRow = {
  assigned_repair_team_id: string | null;
  asset_id: string | null;
  attachment_note: string | null;
  breakdown_location: string | null;
  can_still_run: boolean;
  company_id: string;
  current_km: number | null;
  department_id: string | null;
  notes: string | null;
  reported_at: string;
  repair_code: string;
  repair_id: string;
  status: string;
  symptoms: string;
  urgency: string;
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

const repairStatusLabels: Record<string, string> = {
  CANCELLED: "Đã hủy",
  COMPLETED: "Hoàn tất",
  DIAGNOSING: "Đang chẩn đoán",
  IN_PROGRESS: "Đang sửa chữa",
  NEW: "Mới tạo",
  READY_FOR_EXECUTION: "Sẵn sàng thực hiện",
  WAITING_ACCEPTANCE: "Chờ tiếp nhận",
  WAITING_MANAGER_CONFIRM: "Chờ quản lý xác nhận",
  WAITING_PARTS: "Chờ vật tư",
  WAITING_PARTS_OR_COST: "Chờ vật tư / chi phí",
  WAITING_PLAN: "Chờ phương án",
};

function labelRepairStatus(status: string) {
  return repairStatusLabels[status] ?? status;
}

const urgencyLabels: Record<string, string> = {
  HIGH: "Cao",
  LOW: "Thấp",
  NORMAL: "Bình thường",
  URGENT: "Khẩn",
};

function labelUrgency(value: string) {
  return urgencyLabels[value] ?? value;
}

const urgencyOptions: Option[] = [
  { label: "Bình thường", value: "NORMAL" },
  { label: "Cao", value: "HIGH" },
  { label: "Khẩn", value: "URGENT" },
  { label: "Thấp", value: "LOW" },
];

function friendlyRepairRequestError(message: string) {
  const normalized = message.toLowerCase();

  if (normalized.includes("permission") || normalized.includes("not allowed")) {
    return "Tài khoản hiện tại chưa có quyền thao tác bước này trên phiếu sửa chữa.";
  }

  if (normalized.includes("duplicate") || normalized.includes("already exists")) {
    return "Dữ liệu đang bị trùng. Vui lòng kiểm tra lại phiếu sửa hoặc hạng mục lỗi đã tạo trước đó.";
  }

  return message;
}

function issueStatusSummary(issues: RepairIssueRow[]) {
  const counts = new Map<string, number>();
  issues.forEach((issue) => {
    const label = labelRepairStatus(issue.status);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  });

  return Array.from(counts.entries())
    .map(([label, count]) => `${count} ${label.toLowerCase()}`)
    .join(" • ");
}

function teamMemberName(member: TeamMemberRow) {
  const profile = Array.isArray(member.user_profiles) ? member.user_profiles[0] : member.user_profiles;
  return profile?.full_name || profile?.email_login || member.user_id;
}

function matchesSearch(repair: RepairRow, issues: RepairIssueRow[], assetCode: string, search: string) {
  const normalized = search.trim().toLowerCase();
  if (!normalized) return true;

  const childText = issues
    .flatMap((issue) => [issue.title, issue.reported_symptom_detail, issue.status, issue.priority, issue.notes])
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return (
    repair.repair_code.toLowerCase().includes(normalized)
    || repair.symptoms.toLowerCase().includes(normalized)
    || repair.status.toLowerCase().includes(normalized)
    || labelRepairStatus(repair.status).toLowerCase().includes(normalized)
    || labelUrgency(repair.urgency).toLowerCase().includes(normalized)
    || assetCode.toLowerCase().includes(normalized)
    || childText.includes(normalized)
  );
}

export function RepairRequestsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const { actualScopeRows } = useRoleOverride();
  const effectiveRoles = useUserRoles();
  const [repairs, setRepairs] = useState<RepairRow[]>([]);
  const [issues, setIssues] = useState<RepairIssueRow[]>([]);
  const [companies, setCompanies] = useState<Option[]>([]);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [assets, setAssets] = useState<Option[]>([]);
  const [assetRows, setAssetRows] = useState<AssetRow[]>([]);
  const [warehouseRows, setWarehouseRows] = useState<WarehouseMetaRow[]>([]);
  const [assetCodeById, setAssetCodeById] = useState<Record<string, string>>({});
  const [repairTeams, setRepairTeams] = useState<Option[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberRow[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [currentUserId, setCurrentUserId] = useState("");
  const [currentUserRoles, setCurrentUserRoles] = useState<string[]>([]);
  const [currentUserRepairTeamIds, setCurrentUserRepairTeamIds] = useState<string[]>([]);
  const [expandedRepairIds, setExpandedRepairIds] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    asset_id: "",
    attachment_note: "",
    breakdown_location: "",
    can_still_run: true,
    company_id: "",
    current_km: "",
    department_id: "",
    notes: "",
    repair_team_id: "",
    symptoms: "",
    urgency: "NORMAL",
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const repairScopedDepartmentIds = useMemo(() => {
    if (effectiveRoles.includes("ADMIN") || effectiveRoles.includes("REPAIR_COORDINATOR") || effectiveRoles.includes("REPAIR_TECH") || effectiveRoles.includes("ASSET_ACCOUNTANT")) {
      return null;
    }
    const scopedRows = actualScopeRows.filter((row) => ["ASSET_MANAGER", "WAREHOUSE_KEEPER"].includes(row.role_code));
    const departmentIds = Array.from(new Set(scopedRows.map((row) => row.department_id).filter(Boolean))) as string[];
    return departmentIds.length > 0 ? departmentIds : [];
  }, [actualScopeRows, effectiveRoles]);
  const repairScopedWarehouseIds = useMemo(() => {
    if (effectiveRoles.includes("ADMIN") || effectiveRoles.includes("REPAIR_COORDINATOR") || effectiveRoles.includes("REPAIR_TECH") || effectiveRoles.includes("ASSET_ACCOUNTANT")) {
      return null;
    }
    const scopedRows = actualScopeRows.filter((row) => row.role_code === "WAREHOUSE_KEEPER");
    const warehouseIds = Array.from(new Set(scopedRows.map((row) => row.warehouse_id).filter(Boolean))) as string[];
    return warehouseIds.length > 0 ? warehouseIds : [];
  }, [actualScopeRows, effectiveRoles]);

  const activeRoleCodes = effectiveRoles.length > 0 ? effectiveRoles : currentUserRoles;
  const canCreateRepair = activeRoleCodes.includes("ADMIN") || activeRoleCodes.includes("ASSET_MANAGER");
  const isAssetAccountant = activeRoleCodes.includes("ASSET_ACCOUNTANT");
  const isRepairCoordinator = activeRoleCodes.includes("REPAIR_COORDINATOR");
  const isRepairTech = activeRoleCodes.includes("REPAIR_TECH");
  const isWarehouseKeeper = activeRoleCodes.includes("WAREHOUSE_KEEPER");
  const isRepairTeamUser = isRepairCoordinator || isRepairTech;
  const hasRepairPartsWarehouseScope = useMemo(() => {
    if (!isWarehouseKeeper) return false;
    const scopedWarehouseIds = new Set(actualScopeRows.map((row) => row.warehouse_id).filter(Boolean));
    return warehouseRows.some((row) => scopedWarehouseIds.has(row.warehouse_id) && row.warehouse_purpose === "REPAIR_PARTS");
  }, [actualScopeRows, isWarehouseKeeper, warehouseRows]);

  const repairSummaries = useMemo(() => {
    const isAdmin = activeRoleCodes.includes("ADMIN");
    const isAssetManager = activeRoleCodes.includes("ASSET_MANAGER");
    const isScopedWarehouseOnly = isWarehouseKeeper && !hasRepairPartsWarehouseScope && !isAdmin && !isAssetManager && !isAssetAccountant && !isRepairTeamUser;
    const isScopedAssetManager = isAssetManager && !isAdmin;

    const visibleIssueByRepairId = new Map<string, RepairIssueRow[]>();

    repairs.forEach((repair) => {
      if (isScopedWarehouseOnly || isScopedAssetManager) {
        const repairAsset = assetRows.find((asset) => asset.asset_id === repair.asset_id);
        const warehouseOk =
          !isScopedWarehouseOnly ||
          !repairScopedWarehouseIds ||
          Boolean(
            repairAsset &&
              repairScopedWarehouseIds.includes(
                String(repairAsset.default_warehouse_id ?? ""),
              ),
          );
        const departmentOk =
          !repairScopedDepartmentIds ||
          Boolean(
            repairAsset &&
              repairAsset.department_id &&
              repairScopedDepartmentIds.includes(String(repairAsset.department_id)),
          );
        if (!warehouseOk || !departmentOk) {
          return;
        }
      }

      const repairIssues = issues.filter((issue) => issue.repair_id === repair.repair_id);
      const visibleIssues = repairIssues.filter((issue) => {
        if (isAdmin || isAssetManager || isAssetAccountant || isWarehouseKeeper) return true;
        if (isRepairCoordinator) {
          const teamId = issue.assigned_repair_team_id || repair.assigned_repair_team_id;
          return Boolean(teamId && currentUserRepairTeamIds.includes(teamId));
        }
        if (isRepairTech) {
          return issue.assigned_technician_id === currentUserId;
        }
        return true;
      });

      if (visibleIssues.length > 0) {
        visibleIssueByRepairId.set(repair.repair_id, visibleIssues);
      }
    });

    return repairs
      .filter((repair) => visibleIssueByRepairId.has(repair.repair_id))
      .filter((repair) => matchesSearch(repair, visibleIssueByRepairId.get(repair.repair_id) ?? [], assetCodeById[repair.asset_id ?? ""] || "", search))
      .map((repair) => {
        const visibleIssues = visibleIssueByRepairId.get(repair.repair_id) ?? [];
        const issueCount = visibleIssues.length;
        const latestParentStep = issueCount === 0 ? labelRepairStatus(repair.status) : labelRepairStatus(visibleIssues[0].status);

        return {
          childIssueSummary: issueStatusSummary(visibleIssues),
          issueCount,
          latestParentStep,
          repair,
          visibleIssues,
        };
      });
  }, [
    assetCodeById,
    assetRows,
    currentUserId,
    currentUserRepairTeamIds,
    activeRoleCodes,
    isAssetAccountant,
    isRepairCoordinator,
    isRepairTech,
    isRepairTeamUser,
    isWarehouseKeeper,
    hasRepairPartsWarehouseScope,
    repairScopedDepartmentIds,
    repairScopedWarehouseIds,
    issues,
    repairs,
    search,
  ]);

  const visibleRepairCount = repairSummaries.length;
  const visibleIssueCount = repairSummaries.reduce((total, summary) => total + summary.issueCount, 0);
  const waitingCount = repairSummaries.reduce(
    (total, summary) =>
      total
      + summary.visibleIssues.filter((issue) => ["NEW", "WAITING_ACCEPTANCE", "WAITING_PLAN", "WAITING_PARTS_OR_COST"].includes(issue.status)).length,
    0,
  );
  const inProgressCount = repairSummaries.reduce(
    (total, summary) =>
      total + summary.visibleIssues.filter((issue) => ["DIAGNOSING", "IN_PROGRESS", "READY_FOR_EXECUTION"].includes(issue.status)).length,
    0,
  );
  const completedCount = repairSummaries.reduce(
    (total, summary) => total + summary.visibleIssues.filter((issue) => issue.status === "COMPLETED").length,
    0,
  );

  async function loadData() {
    setIsLoading(true);
    const authResult = await supabase.auth.getUser();
    const activeUserId = authResult.data.user?.id ?? "";
    setCurrentUserId(activeUserId);

    const [
      repairResult,
      issueResult,
      companyResult,
      departmentResult,
      assetResult,
      warehouseResult,
      profileResult,
      teamResult,
      roleResult,
      teamMemberScopeResult,
      teamMemberResult,
    ] = await Promise.all([
      supabase.from("repair_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("repair_issues").select("*").order("issue_seq"),
      supabase.from("companies").select("*").eq("is_active", true).order("company_code"),
      supabase.from("departments").select("*").eq("is_active", true).order("department_code"),
      supabase.from("assets").select("*").eq("is_active", true).order("asset_code"),
      supabase.from("warehouses").select("warehouse_id, department_id, warehouse_purpose, is_active").eq("is_active", true),
      supabase.rpc("current_user_profile"),
      supabase.from("repair_teams").select("*").eq("is_active", true).order("team_code"),
      supabase.from("user_profile_roles").select("role_code").eq("user_id", activeUserId),
      supabase.from("repair_team_members").select("repair_team_id").eq("user_id", activeUserId).eq("is_active", true),
      supabase
        .from("repair_team_members")
        .select("repair_team_id, user_id, member_role, specialty, user_profiles(email_login, full_name)")
        .eq("is_active", true)
        .order("member_role"),
    ]);

    const error =
      repairResult.error
      ?? issueResult.error
      ?? companyResult.error
      ?? departmentResult.error
      ?? assetResult.error
      ?? warehouseResult.error
      ?? profileResult.error
      ?? teamResult.error
      ?? roleResult.error
      ?? teamMemberScopeResult.error
      ?? teamMemberResult.error;

    if (error) {
      setErrorMessage(friendlyRepairRequestError(error.message));
      setIsLoading(false);
      return;
    }

    const companyOptions = rowOptions(companyResult.data ?? [], "company_id", ["company_code", "company_name"]);
    const departmentOptions = rowOptions(departmentResult.data ?? [], "department_id", ["department_code", "department_name"]);
    const loadedAssetRows = (assetResult.data ?? []) as AssetRow[];
    const loadedWarehouseRows = (warehouseResult.data ?? []) as WarehouseMetaRow[];
    const scopedWarehouseIdsFromRole = new Set(actualScopeRows.map((row) => row.warehouse_id).filter(Boolean));
    const loadedHasRepairPartsWarehouseScope =
      isWarehouseKeeper &&
      loadedWarehouseRows.some(
        (row) => scopedWarehouseIdsFromRole.has(row.warehouse_id) && row.warehouse_purpose === "REPAIR_PARTS",
      );
    const scopedAssetRows = loadedAssetRows.filter((asset) => {
      if (loadedHasRepairPartsWarehouseScope) return true;
      if (!repairScopedDepartmentIds) return true;
      return Boolean(asset.department_id && repairScopedDepartmentIds.includes(String(asset.department_id)));
    });
    const assetOptions = rowOptions(scopedAssetRows as unknown as Record<string, string | null>[], "asset_id", ["asset_code", "asset_name"]);
    const nextAssetCodeById = loadedAssetRows.reduce<Record<string, string>>((map, asset) => {
      map[asset.asset_id] = asset.asset_code;
      return map;
    }, {});
    const teamOptions = rowOptions(teamResult.data ?? [], "repair_team_id", ["team_code", "team_name"]);
    const loadedProfile = ((profileResult.data ?? []) as UserProfile[])[0] ?? null;
    const loadedRoles = ((roleResult.data ?? []) as UserRoleRow[]).map((role) => role.role_code);
    const loadedRepairTeamIds = ((teamMemberScopeResult.data ?? []) as RepairTeamMemberScopeRow[]).map((member) => member.repair_team_id);
    const loadedRepairs = (repairResult.data ?? []) as RepairRow[];
    const loadedIssues = (issueResult.data ?? []) as RepairIssueRow[];
    const loadedTeamMembers = (teamMemberResult.data ?? []) as TeamMemberRow[];

    setRepairs(loadedRepairs);
    setIssues(loadedIssues);
    setCompanies(companyOptions);
    setDepartments(departmentOptions);
    setAssets(assetOptions);
    setAssetRows(loadedAssetRows);
    setWarehouseRows(loadedWarehouseRows);
    setAssetCodeById(nextAssetCodeById);
    setRepairTeams(teamOptions);
    setTeamMembers(loadedTeamMembers);
    setProfile(loadedProfile);
    setCurrentUserRoles(loadedRoles);
    setCurrentUserRepairTeamIds(loadedRepairTeamIds);
    setForm((current) => ({
      ...current,
      asset_id: assetOptions.some((row) => row.value === current.asset_id) ? current.asset_id : assetOptions[0]?.value || "",
      company_id: loadedProfile?.primary_company_id || current.company_id || companyOptions[0]?.value || "",
      department_id: loadedProfile?.department_id || current.department_id || "",
      repair_team_id: current.repair_team_id || teamOptions[0]?.value || "",
    }));
    setIsLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData().catch((error: Error) => {
      setErrorMessage(error.message);
      setIsLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasRepairPartsWarehouseScope]);

  async function createRepair(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!form.company_id || !form.department_id || !form.asset_id) {
      setErrorMessage("Tài khoản cần có công ty chính, bộ phận và tài sản/xe trước khi tạo phiếu sửa.");
      return;
    }
    if (!form.repair_team_id) {
      setErrorMessage("Vui lòng chọn đội sửa chữa phụ trách trước khi tạo phiếu.");
      return;
    }

    setIsSaving(true);

    const { data, error } = await supabase.rpc("create_repair_request", {
      p_asset_id: form.asset_id || null,
      p_attachment_note: form.attachment_note || null,
      p_breakdown_location: form.breakdown_location || null,
      p_can_still_run: form.can_still_run,
      p_company_id: form.company_id,
      p_current_km: form.current_km ? Number(form.current_km) : null,
      p_department_id: form.department_id,
      p_notes: form.notes || null,
      p_assigned_repair_team_id: form.repair_team_id,
      p_symptoms: form.symptoms,
      p_urgency: form.urgency,
    });

    setIsSaving(false);

    if (error) {
      setErrorMessage(friendlyRepairRequestError(error.message));
      return;
    }

    setSuccessMessage("Đã tạo phiếu sửa. Hệ thống đang mở hồ sơ để tiếp nhận, tách lỗi và xử lý tiếp.");
    setForm((current) => ({
      ...current,
      attachment_note: "",
      breakdown_location: "",
      can_still_run: true,
      current_km: "",
      notes: "",
      symptoms: "",
      urgency: "NORMAL",
    }));
    await loadData();
    if (data) router.push(`/repair/requests/${data}`);
  }

  function toggleExpandedRepair(repairId: string) {
    setExpandedRepairIds((current) => ({ ...current, [repairId]: !current[repairId] }));
  }

  return (
    <section className="space-y-6">
      <PageHeader
        description="Danh sách hiển thị theo phiếu cha. Mỗi phiếu có thể bung ra các hạng mục lỗi con để điều phối và kỹ thuật biết chính xác phần việc mình phải mở."
        eyebrow="Sửa chữa"
        title="Phiếu sửa chữa"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <SummaryCard label="Phiếu cha đang hiển thị" value={String(visibleRepairCount)} />
        <SummaryCard label="Hạng mục con đang thấy" value={String(visibleIssueCount)} />
        <SummaryCard label="Chờ xử lý / đang làm / hoàn tất" value={`${waitingCount} / ${inProgressCount} / ${completedCount}`} />
      </div>

      {isRepairTeamUser && currentUserRepairTeamIds.length === 0 ? (
        <Notice message="Tài khoản này có role sửa chữa nhưng chưa được gán vào đội sửa chữa nào." tone="error" />
      ) : null}
      {!canCreateRepair ? (
        <Notice
          message={
            isAssetAccountant
              ? "Tài khoản KTTS có thể mở hồ sơ sửa chữa để theo dõi và nhập các khoản chi phát sinh đúng phiếu/hạng mục."
              : "Tài khoản này chỉ theo dõi hoặc xử lý các phiếu đã được giao. Danh sách bên dưới sẽ bung ra đúng các hạng mục lỗi thuộc quyền nhìn của bạn."
          }
          tone="success"
        />
      ) : null}

      {canCreateRepair ? (
        <SectionShell>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={createRepair}>
          <div className="rounded-md bg-slate-50 p-3 text-sm text-slate-700 md:col-span-2 xl:col-span-3">
            Người lập phiếu: <span className="font-semibold">{profile?.full_name || profile?.email_login || "Chưa có profile"}</span>.
            Công ty và bộ phận được lấy tự động từ hồ sơ đăng nhập:
            <span className="font-semibold"> {companies.find((company) => company.value === form.company_id)?.label || "Chưa có công ty"}</span>
            {" · "}
            <span className="font-semibold">{departments.find((department) => department.value === form.department_id)?.label || "Chưa có bộ phận"}</span>.
          </div>
          <Field label="Tài sản/xe"><Select onChange={(value) => setForm((current) => ({ ...current, asset_id: value }))} options={assets} value={form.asset_id} /></Field>
          <Field label="Đội sửa chữa phụ trách"><Select onChange={(value) => setForm((current) => ({ ...current, repair_team_id: value }))} options={repairTeams} value={form.repair_team_id} /></Field>
          <Field label="Mức độ ưu tiên"><Select includeBlank={false} onChange={(value) => setForm((current) => ({ ...current, urgency: value }))} options={urgencyOptions} value={form.urgency} /></Field>
          <Field label="Số km hiện tại"><input className={controlClass} min="0" onChange={(event) => setForm((current) => ({ ...current, current_km: event.target.value }))} type="number" value={form.current_km} /></Field>
          <Field label="Địa điểm hư"><input className={controlClass} onChange={(event) => setForm((current) => ({ ...current, breakdown_location: event.target.value }))} placeholder="Ví dụ: bãi xe, công trình, trên đường..." value={form.breakdown_location} /></Field>
          <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
            <input checked={form.can_still_run} onChange={(event) => setForm((current) => ({ ...current, can_still_run: event.target.checked }))} type="checkbox" />
            Xe/tài sản còn chạy được không?
          </label>
          <div className="md:col-span-2 xl:col-span-3">
            <Field label="Triệu chứng">
              <textarea className={`${controlClass} min-h-24`} onChange={(event) => setForm((current) => ({ ...current, symptoms: event.target.value }))} required value={form.symptoms} />
            </Field>
          </div>
          <div className="md:col-span-2 xl:col-span-3">
            <Field label="Ảnh/video đính kèm">
              <input className={controlClass} onChange={(event) => setForm((current) => ({ ...current, attachment_note: event.target.value }))} placeholder="Dán link ảnh/video hoặc ghi chú tạm. Chưa upload file ở vòng này." value={form.attachment_note} />
            </Field>
          </div>
          <div className="md:col-span-2 xl:col-span-3">
            <Field label="Ghi chú báo hư">
              <textarea className={`${controlClass} min-h-20`} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} value={form.notes} />
            </Field>
          </div>
          <div>
            <Button disabled={isSaving} type="submit">
              {isSaving ? "Đang tạo..." : "Tạo phiếu sửa"}
            </Button>
          </div>
        </form>
        </SectionShell>
      ) : null}

      <Notice message={errorMessage} tone="error" />
      <Notice message={successMessage} tone="success" />

      <SectionShell className="space-y-4">
        <SectionHeader title="Danh sách phiếu" />
        <div className="border-b border-slate-200 pb-4">
          <input className={controlClass} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm mã phiếu, triệu chứng, trạng thái hoặc tên lỗi..." value={search} />
        </div>
        <DataTableShell className="shadow-none">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Phiếu cha / hạng mục con</th>
                <th className="px-4 py-3">Tài sản</th>
                <th className="px-4 py-3">Tiến độ</th>
                <th className="px-4 py-3">Ưu tiên</th>
                <th className="px-4 py-3">Phụ trách</th>
                <th className="px-4 py-3">Mô tả</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr><td className="px-4 py-6 text-slate-500" colSpan={6}>Đang tải phiếu sửa chữa...</td></tr>
              ) : repairSummaries.length === 0 ? (
                <tr><td className="px-4 py-6 text-slate-500" colSpan={6}>{search.trim() ? "Không có phiếu sửa hoặc hạng mục lỗi phù hợp bộ lọc tìm kiếm." : "Chưa có phiếu sửa nào thuộc phạm vi hiển thị hiện tại."}</td></tr>
              ) : (
                repairSummaries.map(({ childIssueSummary, latestParentStep, repair, visibleIssues }) => {
                  const isExpanded = Boolean(expandedRepairIds[repair.repair_id]);
                  const teamLabel = repairTeams.find((team) => team.value === repair.assigned_repair_team_id)?.label || "Chưa gán đội";
                  const assetLabel = repair.asset_id ? assetCodeById[repair.asset_id] || repair.asset_id : "-";

                  return (
                    <Fragment key={repair.repair_id}>
                      <tr className="cursor-pointer bg-slate-50 transition hover:bg-slate-100" onClick={() => toggleExpandedRepair(repair.repair_id)}>
                        <td className="px-4 py-3 align-top">
                          <div className="flex items-start gap-3">
                            <button
                              aria-label={isExpanded ? "Thu gọn hạng mục lỗi" : "Mở hạng mục lỗi"}
                              className="mt-0.5 shrink-0 text-base font-semibold text-slate-500"
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleExpandedRepair(repair.repair_id);
                              }}
                              type="button"
                            >
                              {isExpanded ? "▾" : "▸"}
                            </button>
                            <div className="min-w-0">
                              <Link
                                className="font-semibold text-slate-950 hover:text-teal-700"
                                href={`/repair/requests/${repair.repair_id}`}
                                onClick={(event) => event.stopPropagation()}
                              >
                                {repair.repair_code}
                              </Link>
                              <p className="mt-1 text-xs font-medium uppercase tracking-wide text-teal-700">Phiếu cha tổng hợp</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{assetLabel}</td>
                        <td className="px-4 py-3 text-slate-700">
                          <StatusBadge tone="primary">{latestParentStep}</StatusBadge>
                          <p className="mt-1 text-xs text-slate-500">{childIssueSummary}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-700"><StatusBadge>{labelUrgency(repair.urgency)}</StatusBadge></td>
                        <td className="px-4 py-3 text-slate-700">{teamLabel}</td>
                        <td className="max-w-xl px-4 py-3 text-slate-700">{repair.symptoms}</td>
                      </tr>
                      {isExpanded ? visibleIssues.map((issue) => {
                        const assignedTechnician = issue.assigned_technician_id
                          ? teamMembers.find((member) => member.user_id === issue.assigned_technician_id && member.repair_team_id === (issue.assigned_repair_team_id || repair.assigned_repair_team_id))
                          : null;
                        const childOwner = assignedTechnician
                          ? `${teamMemberName(assignedTechnician)}${assignedTechnician.specialty ? ` - ${assignedTechnician.specialty}` : ""}`
                          : repairTeams.find((team) => team.value === (issue.assigned_repair_team_id || repair.assigned_repair_team_id))?.label || "Chưa phân công";

                        return (
                          <tr
                            className="cursor-pointer bg-white transition hover:bg-teal-50"
                            key={issue.repair_issue_id}
                            onClick={() => router.push(`/repair/requests/${repair.repair_id}?issue_id=${issue.repair_issue_id}`)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                router.push(`/repair/requests/${repair.repair_id}?issue_id=${issue.repair_issue_id}`);
                              }
                            }}
                            tabIndex={0}
                          >
                            <td className="px-4 py-3 pl-14 align-top">
                              <div className="min-w-0">
                                <p className="font-medium text-slate-950">Hạng mục lỗi #{issue.issue_seq}</p>
                                <p className="mt-1 text-sm text-slate-700">{issue.title}</p>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-slate-700">{assetLabel}</td>
                            <td className="px-4 py-3 text-slate-700"><StatusBadge tone="primary">{labelRepairStatus(issue.status)}</StatusBadge></td>
                            <td className="px-4 py-3 text-slate-700"><StatusBadge>{labelUrgency(issue.priority)}</StatusBadge></td>
                            <td className="px-4 py-3 text-slate-700">{childOwner}</td>
                            <td className="max-w-xl px-4 py-3 text-slate-700">{issue.reported_symptom_detail || issue.notes || "Chưa có mô tả chi tiết."}</td>
                          </tr>
                        );
                      }) : null}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        </DataTableShell>
      </SectionShell>
    </section>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
    </section>
  );
}
