"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { CheckboxControl, FieldShell, SelectControl, StatusMessage, inputClassName } from "@/components/admin/master-data/form-controls";
import { Button } from "@/components/ui/button";
import { PageHeader, SectionHeader, SummaryPanel } from "@/components/ui/page-header";
import { DataTableShell, SectionShell } from "@/components/ui/section-shell";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type UserProfileRow = {
  department_id: string | null;
  email_login: string;
  full_name: string | null;
  is_active: boolean;
  primary_company_id: string | null;
  user_id: string;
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

type WarehouseRow = {
  department_id: string | null;
  warehouse_code: string;
  warehouse_id: string;
  warehouse_name: string;
};

type RoleRow = {
  role_code: string;
  role_name: string;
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
  repair_team_member_id: string;
  specialty: string | null;
  user_id: string;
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

type AssetRow = {
  asset_code: string;
  asset_id: string;
  asset_name: string;
};

type UserRoleDomainScopeRow = {
  department_id: string | null;
  is_active: boolean;
  is_global_scope: boolean;
  role_code: string;
  scope_id: string;
  user_id: string;
  warehouse_id: string | null;
};

type Props = {
  userId: string;
};

type ProfileFormState = {
  department_id: string;
  full_name: string;
  is_active: boolean;
  primary_company_id: string;
};

type RoleScopeFormState = {
  department_id: string;
  is_global_scope: boolean;
  role_code: string;
  warehouse_ids: string[];
};

const GLOBAL_SCOPE_ROLE_CODES = ["ADMIN", "PURCHASE_STAFF", "PURCHASE_RUNNER", "REPAIR_COORDINATOR", "REPAIR_TECH"];
const DEPRECATED_ROLE_CODE_MAP: Record<string, string> = {
  MANAGER_ASSET: "ASSET_MANAGER",
  PURCHASING: "PURCHASE_STAFF",
  SALES: "SALES_STAFF",
};

function normalizeRoleCode(roleCode: string) {
  return DEPRECATED_ROLE_CODE_MAP[roleCode] ?? roleCode;
}

function inferRepairMemberRole(roleCodes: string[]) {
  if (roleCodes.includes("REPAIR_COORDINATOR")) {
    return "COORDINATOR";
  }

  if (roleCodes.includes("REPAIR_TECH")) {
    return "TECH";
  }

  return null;
}

function labelCompany(companies: CompanyRow[], companyId: string | null) {
  const row = companies.find((item) => item.company_id === companyId);
  return row ? `${row.company_code} - ${row.company_name}` : "-";
}

function labelDepartment(departments: DepartmentRow[], departmentId: string | null) {
  const row = departments.find((item) => item.department_id === departmentId);
  return row ? `${row.department_code} - ${row.department_name}` : "-";
}

function labelWarehouse(warehouses: WarehouseRow[], warehouseId: string | null) {
  const row = warehouses.find((item) => item.warehouse_id === warehouseId);
  return row ? `${row.warehouse_code} - ${row.warehouse_name}` : "-";
}

export function UserProfileDetailPage({ userId }: Props) {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfileRow | null>(null);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [selectedRoleCodes, setSelectedRoleCodes] = useState<string[]>([]);
  const [repairTeams, setRepairTeams] = useState<RepairTeamRow[]>([]);
  const [repairTeamMembers, setRepairTeamMembers] = useState<RepairTeamMemberRow[]>([]);
  const [assetScopes, setAssetScopes] = useState<AssetScopeRow[]>([]);
  const [roleDomainScopes, setRoleDomainScopes] = useState<UserRoleDomainScopeRow[]>([]);
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [form, setForm] = useState<ProfileFormState>({
    department_id: "",
    full_name: "",
    is_active: true,
    primary_company_id: "",
  });
  const [repairTeamForm, setRepairTeamForm] = useState({
    repair_team_id: "",
    specialty: "",
  });
  const [roleScopeForm, setRoleScopeForm] = useState<RoleScopeFormState>({
    department_id: "",
    is_global_scope: false,
    role_code: "",
    warehouse_ids: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingRoles, setIsSavingRoles] = useState(false);
  const [isSavingRepairTeam, setIsSavingRepairTeam] = useState(false);
  const [isSavingRoleScope, setIsSavingRoleScope] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function loadData() {
    setIsLoading(true);
    setErrorMessage(null);

    const [profileResult, companyResult, departmentResult, roleResult, userRoleResult, repairTeamResult, repairTeamMemberResult, assetScopeResult, assetResult, warehouseResult] =
      await Promise.all([
        supabase
          .from("user_profiles")
          .select("user_id, full_name, email_login, primary_company_id, department_id, is_active")
          .eq("user_id", userId)
          .maybeSingle(),
        supabase.from("companies").select("company_id, company_code, company_name").order("company_code"),
        supabase.from("departments").select("department_id, department_code, department_name").order("department_code"),
        supabase.from("roles").select("role_code, role_name").eq("is_active", true).order("role_code"),
        supabase.from("user_profile_roles").select("user_id, role_code").eq("user_id", userId),
        supabase.from("repair_teams").select("repair_team_id, team_code, team_name").eq("is_active", true).order("team_code"),
        supabase
          .from("repair_team_members")
          .select("repair_team_member_id, user_id, repair_team_id, member_role, specialty")
          .eq("user_id", userId)
          .eq("is_active", true),
        supabase
          .from("asset_manager_scopes")
          .select("scope_id, user_id, asset_id, department_id, asset_group_id, scope_type, include_mode, is_active")
          .eq("user_id", userId)
          .eq("is_active", true),
        supabase.from("assets").select("asset_id, asset_code, asset_name").eq("is_active", true).order("asset_code"),
        supabase.from("warehouses").select("*").eq("is_active", true).order("warehouse_code"),
      ]);

    const error =
      profileResult.error ??
      companyResult.error ??
      departmentResult.error ??
      roleResult.error ??
      userRoleResult.error ??
      repairTeamResult.error ??
      repairTeamMemberResult.error ??
      assetScopeResult.error ??
      assetResult.error ??
      warehouseResult.error;

    if (error) {
      setErrorMessage(error.message);
      setIsLoading(false);
      return;
    }

    const loadedProfile = (profileResult.data ?? null) as UserProfileRow | null;
    setProfile(loadedProfile);
    setCompanies((companyResult.data ?? []) as CompanyRow[]);
    setDepartments((departmentResult.data ?? []) as DepartmentRow[]);
    setRoles(
      ((roleResult.data ?? []) as RoleRow[]).filter((row) => !Object.prototype.hasOwnProperty.call(DEPRECATED_ROLE_CODE_MAP, row.role_code)),
    );
    const loadedRoleCodes = Array.from(
      new Set(((userRoleResult.data ?? []) as UserRoleRow[]).map((row) => normalizeRoleCode(row.role_code))),
    );
    const loadedRepairTeams = (repairTeamResult.data ?? []) as RepairTeamRow[];
    const loadedRepairTeamMembers = (repairTeamMemberResult.data ?? []) as RepairTeamMemberRow[];
    const inferredMemberRole = inferRepairMemberRole(loadedRoleCodes);
    const preferredMembership =
      (inferredMemberRole ? loadedRepairTeamMembers.find((member) => member.member_role === inferredMemberRole) : null) ??
      loadedRepairTeamMembers[0] ??
      null;

    setSelectedRoleCodes(loadedRoleCodes);
    setRepairTeams(loadedRepairTeams);
    setRepairTeamMembers(loadedRepairTeamMembers);
    setAssetScopes((assetScopeResult.data ?? []) as AssetScopeRow[]);
    setAssets((assetResult.data ?? []) as AssetRow[]);
    setWarehouses(
      ((warehouseResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        department_id: (row.department_id as string | null | undefined) ?? null,
        warehouse_code: String(row.warehouse_code ?? ""),
        warehouse_id: String(row.warehouse_id ?? ""),
        warehouse_name: String(row.warehouse_name ?? ""),
      })),
    );
    setForm({
      department_id: loadedProfile?.department_id ?? "",
      full_name: loadedProfile?.full_name ?? "",
      is_active: loadedProfile?.is_active ?? true,
      primary_company_id: loadedProfile?.primary_company_id ?? "",
    });
    setRepairTeamForm({
      repair_team_id: preferredMembership?.repair_team_id ?? loadedRepairTeams[0]?.repair_team_id ?? "",
      specialty: preferredMembership?.specialty ?? "",
    });

    const roleScopeResult = await supabase
      .from("user_role_domain_scopes")
      .select("scope_id, user_id, role_code, department_id, warehouse_id, is_global_scope, is_active")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (roleScopeResult.error) {
      if (!roleScopeResult.error.message.includes("user_role_domain_scopes")) {
        setErrorMessage(roleScopeResult.error.message);
      }
      setRoleDomainScopes([]);
    } else {
      setRoleDomainScopes((roleScopeResult.data ?? []) as UserRoleDomainScopeRow[]);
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
  }, [userId]);

  const scopedRoleOptions = roles
    .filter((role) => selectedRoleCodes.includes(role.role_code))
    .map((role) => ({ label: `${role.role_code} - ${role.role_name}`, value: role.role_code }));

  const availableWarehouses = warehouses.filter((warehouse) => {
    if (!roleScopeForm.department_id) {
      return true;
    }

    return warehouse.department_id === roleScopeForm.department_id;
  });

  useEffect(() => {
    if (!scopedRoleOptions.some((option) => option.value === roleScopeForm.role_code)) {
      const fallbackRoleCode = scopedRoleOptions[0]?.value ?? "";
      const fallbackGlobal = fallbackRoleCode ? GLOBAL_SCOPE_ROLE_CODES.includes(fallbackRoleCode) : false;
      queueMicrotask(() =>
        setRoleScopeForm((current) => ({
          ...current,
          department_id: fallbackGlobal ? "" : current.department_id,
          is_global_scope: fallbackGlobal,
          role_code: fallbackRoleCode,
          warehouse_ids: [],
        })),
      );
      return;
    }

    if (!GLOBAL_SCOPE_ROLE_CODES.includes(roleScopeForm.role_code) && roleScopeForm.is_global_scope) {
      queueMicrotask(() =>
        setRoleScopeForm((current) => ({
          ...current,
          is_global_scope: false,
        })),
      );
    }
  }, [roleScopeForm.is_global_scope, roleScopeForm.role_code, scopedRoleOptions]);

  useEffect(() => {
    if (roleScopeForm.warehouse_ids.some((warehouseId) => !availableWarehouses.some((warehouse) => warehouse.warehouse_id === warehouseId))) {
      queueMicrotask(() =>
        setRoleScopeForm((current) => ({
          ...current,
          warehouse_ids: current.warehouse_ids.filter((warehouseId) => availableWarehouses.some((warehouse) => warehouse.warehouse_id === warehouseId)),
        })),
      );
    }
  }, [availableWarehouses, roleScopeForm.warehouse_ids]);

  async function saveProfile() {
    setIsSavingProfile(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const { error } = await supabase
      .from("user_profiles")
      .update({
        department_id: form.department_id || null,
        full_name: form.full_name.trim() || null,
        is_active: form.is_active,
        primary_company_id: form.primary_company_id || null,
      })
      .eq("user_id", userId);

    if (error) {
      setErrorMessage(error.message);
      setIsSavingProfile(false);
      return;
    }

    await loadData();
    setIsSavingProfile(false);
    setSuccessMessage("Đã cập nhật hồ sơ user.");
  }

  async function saveRoles() {
    setIsSavingRoles(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const deleteResult = await supabase.from("user_profile_roles").delete().eq("user_id", userId);
    if (deleteResult.error) {
      setErrorMessage(deleteResult.error.message);
      setIsSavingRoles(false);
      return;
    }

    const normalizedRoleCodes = Array.from(new Set(selectedRoleCodes.map((roleCode) => normalizeRoleCode(roleCode))));

    if (normalizedRoleCodes.length > 0) {
      const insertResult = await supabase.from("user_profile_roles").insert(
        normalizedRoleCodes.map((roleCode) => ({
          role_code: roleCode,
          user_id: userId,
        })),
      );

      if (insertResult.error) {
        setErrorMessage(insertResult.error.message);
        setIsSavingRoles(false);
        return;
      }
    }

    const staleScopeIds = roleDomainScopes.filter((scope) => !normalizedRoleCodes.includes(normalizeRoleCode(scope.role_code))).map((scope) => scope.scope_id);
    if (staleScopeIds.length > 0) {
      const { error: staleScopeError } = await supabase
        .from("user_role_domain_scopes")
        .update({ is_active: false })
        .in("scope_id", staleScopeIds);

      if (staleScopeError && !staleScopeError.message.includes("user_role_domain_scopes")) {
        setErrorMessage(staleScopeError.message);
        setIsSavingRoles(false);
        return;
      }
    }

    await loadData();
    router.refresh();
    setIsSavingRoles(false);
    setSuccessMessage("Đã cập nhật quyền trong phần mềm. Nếu đây là chính account đang đăng nhập, menu sẽ đổi theo role sau khi trang refresh.");
  }

  async function addRoleDomainScope() {
    setIsSavingRoleScope(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!roleScopeForm.role_code) {
      setErrorMessage("Hãy chọn role cần gán phạm vi.");
      setIsSavingRoleScope(false);
      return;
    }

    const canUseGlobalScope = GLOBAL_SCOPE_ROLE_CODES.includes(roleScopeForm.role_code);
    if (roleScopeForm.is_global_scope && !canUseGlobalScope) {
      setErrorMessage("Role này phải được gán theo lĩnh vực/kho, không dùng phạm vi toàn công ty.");
      setIsSavingRoleScope(false);
      return;
    }

    if (!roleScopeForm.is_global_scope && !roleScopeForm.department_id) {
      setErrorMessage("Hãy chọn lĩnh vực trước khi lưu phạm vi role.");
      setIsSavingRoleScope(false);
      return;
    }

    const nextRows = roleScopeForm.is_global_scope
      ? [
          {
            department_id: null,
            is_active: true,
            is_global_scope: true,
            role_code: roleScopeForm.role_code,
            user_id: userId,
            warehouse_id: null,
          },
        ]
      : roleScopeForm.warehouse_ids.length > 0
        ? roleScopeForm.warehouse_ids.map((warehouseId) => ({
            department_id: roleScopeForm.department_id,
            is_active: true,
            is_global_scope: false,
            role_code: roleScopeForm.role_code,
            user_id: userId,
            warehouse_id: warehouseId,
          }))
        : [
            {
              department_id: roleScopeForm.department_id,
              is_active: true,
              is_global_scope: false,
              role_code: roleScopeForm.role_code,
              user_id: userId,
              warehouse_id: null,
            },
          ];

    const dedupedRows = nextRows.filter((row) => {
      return !roleDomainScopes.some(
        (scope) =>
          scope.role_code === row.role_code &&
          scope.is_global_scope === row.is_global_scope &&
          (scope.department_id ?? null) === row.department_id &&
          (scope.warehouse_id ?? null) === row.warehouse_id,
      );
    });

    if (dedupedRows.length === 0) {
      setErrorMessage("Phạm vi role này đã được gán rồi.");
      setIsSavingRoleScope(false);
      return;
    }

    const { error } = await supabase.from("user_role_domain_scopes").insert(dedupedRows);

    if (error) {
      if (error.message.includes("user_role_domain_scopes")) {
        setErrorMessage("DB chưa có bảng phạm vi role/lĩnh vực/kho. Hãy chạy migration 202605020005_role_domain_warehouse_scope.sql.");
      } else {
        setErrorMessage(error.message);
      }
      setIsSavingRoleScope(false);
      return;
    }

    await loadData();
    setRoleScopeForm((current) => ({
      ...current,
      department_id: current.is_global_scope ? "" : current.department_id,
      warehouse_ids: [],
    }));
    setIsSavingRoleScope(false);
    setSuccessMessage(
      dedupedRows.length > 1 ? `Đã gán ${dedupedRows.length} phạm vi kho cho role.` : "Đã gán phạm vi role theo lĩnh vực/kho.",
    );
  }

  function toggleWarehouseSelection(warehouseId: string, checked: boolean) {
    setRoleScopeForm((current) => ({
      ...current,
      warehouse_ids: checked
        ? Array.from(new Set([...current.warehouse_ids, warehouseId]))
        : current.warehouse_ids.filter((value) => value !== warehouseId),
    }));
  }

  async function deactivateRoleDomainScope(scopeId: string) {
    setErrorMessage(null);
    setSuccessMessage(null);

    const { error } = await supabase
      .from("user_role_domain_scopes")
      .update({ is_active: false })
      .eq("scope_id", scopeId);

    if (error) {
      if (error.message.includes("user_role_domain_scopes")) {
        setErrorMessage("DB chưa có bảng phạm vi role/lĩnh vực/kho. Hãy chạy migration 202605020005_role_domain_warehouse_scope.sql.");
      } else {
        setErrorMessage(error.message);
      }
      return;
    }

    await loadData();
    setSuccessMessage("Đã gỡ phạm vi role.");
  }

  async function addRepairTeamMembership() {
    setIsSavingRepairTeam(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const inferredMemberRole = inferRepairMemberRole(selectedRoleCodes);

    if (!inferredMemberRole) {
      setErrorMessage("User này chưa có role REPAIR_COORDINATOR hoặc REPAIR_TECH nên chưa thể gán vào đội sửa chữa.");
      setIsSavingRepairTeam(false);
      return;
    }

    const membershipsToDeactivate = repairTeamMembers
      .filter((member) => member.member_role === inferredMemberRole && member.repair_team_id !== repairTeamForm.repair_team_id)
      .map((member) => member.repair_team_member_id);

    if (membershipsToDeactivate.length > 0) {
      const { error: deactivateError } = await supabase
        .from("repair_team_members")
        .update({ is_active: false })
        .in("repair_team_member_id", membershipsToDeactivate);

      if (deactivateError) {
        setErrorMessage(deactivateError.message);
        setIsSavingRepairTeam(false);
        return;
      }
    }

    const { error } = await supabase.from("repair_team_members").upsert(
      {
        is_active: true,
        member_role: inferredMemberRole,
        repair_team_id: repairTeamForm.repair_team_id,
        specialty: repairTeamForm.specialty.trim() || null,
        user_id: userId,
      },
      { onConflict: "repair_team_id,user_id,member_role" },
    );

    if (error) {
      setErrorMessage(error.message);
      setIsSavingRepairTeam(false);
      return;
    }

    await loadData();
    setIsSavingRepairTeam(false);
    setSuccessMessage("Đã cập nhật đội sửa chữa cho user. Nếu cùng vai trò sửa chữa đã thuộc đội khác, hệ thống đã tự chuyển sang đội mới.");
  }

  async function deactivateRepairTeamMembership(memberId: string) {
    setErrorMessage(null);
    setSuccessMessage(null);

    const { error } = await supabase
      .from("repair_team_members")
      .update({ is_active: false })
      .eq("repair_team_member_id", memberId);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    await loadData();
    setSuccessMessage("Đã gỡ user khỏi đội sửa chữa.");
  }

  const directAssetIds = assetScopes
    .filter((scope) => scope.scope_type === "ASSET" && scope.include_mode && scope.asset_id)
    .map((scope) => scope.asset_id as string);
  const directAssetLabels = directAssetIds
    .map((assetId) => assets.find((asset) => asset.asset_id === assetId))
    .filter(Boolean)
    .map((asset) => `${asset!.asset_code} - ${asset!.asset_name}`);
  const roleScopeSummary = roleDomainScopes.map((scope) => {
    const role = roles.find((item) => item.role_code === scope.role_code);
    return {
      departmentLabel: scope.is_global_scope ? "Toàn bộ lĩnh vực" : labelDepartment(departments, scope.department_id),
      roleLabel: role ? `${role.role_code} - ${role.role_name}` : scope.role_code,
      scope,
      warehouseLabel: scope.is_global_scope
        ? "Tất cả kho"
        : scope.warehouse_id
          ? labelWarehouse(warehouses, scope.warehouse_id)
          : "Tất cả kho trong lĩnh vực",
    };
  });

  return (
    <section className="space-y-6">
      <div className="space-y-4">
        <Link href="/admin/users">
          <Button type="button" variant="outline">Quay lại danh sách user</Button>
        </Link>
        <PageHeader
          description="Quản lý thông tin nhân sự của user, quyền trong phần mềm, đội sửa chữa và phạm vi tài sản."
          eyebrow="Người dùng"
          title={profile?.full_name || profile?.email_login || "Hồ sơ user"}
        />
      </div>

      <StatusMessage message={errorMessage} tone="error" />
      <StatusMessage message={successMessage} tone="success" />

      {isLoading ? (
        <SummaryPanel>
          <p className="text-sm text-slate-500">Đang tải hồ sơ user...</p>
        </SummaryPanel>
      ) : !profile ? (
        <SummaryPanel>
          <p className="text-sm text-slate-500">Không tìm thấy user profile này.</p>
        </SummaryPanel>
      ) : (
        <>
          <SummaryPanel className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <InfoLine label="Email user account" value={profile.email_login} />
            <InfoLine label="Công ty nhân sự" value={labelCompany(companies, profile.primary_company_id)} />
            <InfoLine label="Bộ phận nhân sự gốc" value={labelDepartment(departments, profile.department_id)} />
            <InfoLine label="Trạng thái user" value={profile.is_active ? "Đang hoạt động" : "Ngưng hoạt động"} />
          </SummaryPanel>

          <section className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
            <SectionShell>
              <SectionHeader title="Hồ sơ nhân sự trong app" />
              <div className="space-y-4 pt-5">
                <FieldShell label="Tên hiển thị">
                  <input className={inputClassName} onChange={(event) => setForm((current) => ({ ...current, full_name: event.target.value }))} value={form.full_name} />
                </FieldShell>
                <FieldShell label="Công ty nhân sự">
                  <SelectControl
                    onChange={(value) => setForm((current) => ({ ...current, primary_company_id: value }))}
                    options={companies.map((company) => ({ label: `${company.company_code} - ${company.company_name}`, value: company.company_id }))}
                    value={form.primary_company_id}
                  />
                </FieldShell>
                <FieldShell label="Bộ phận nhân sự gốc">
                  <SelectControl
                    onChange={(value) => setForm((current) => ({ ...current, department_id: value }))}
                    options={departments.map((department) => ({ label: `${department.department_code} - ${department.department_name}`, value: department.department_id }))}
                    value={form.department_id}
                  />
                </FieldShell>
                <p className="-mt-1 text-xs text-slate-500">
                  Đây là bộ phận nhân sự của user trong hồ sơ gốc. Nó không tự quyết định user được thao tác kho/tài sản nào.
                </p>
                <CheckboxControl checked={form.is_active} label="Đang hoạt động" onChange={(checked) => setForm((current) => ({ ...current, is_active: checked }))} />
                <div className="flex justify-end">
                  <Button
                    disabled={isSavingProfile}
                    onClick={() => saveProfile().catch((error: Error) => setErrorMessage(error.message))}
                    type="button"
                  >
                    {isSavingProfile ? "Đang lưu..." : "Lưu hồ sơ user"}
                  </Button>
                </div>
              </div>
            </SectionShell>

            <SectionShell>
              <SectionHeader title="Quyền trong phần mềm" />
              <div className="space-y-4 pt-5">
                <div className="grid gap-3">
                  {roles.map((role) => (
                    <label className="flex items-center gap-3 text-sm text-slate-800" key={role.role_code}>
                      <input
                        checked={selectedRoleCodes.includes(role.role_code)}
                        onChange={(event) =>
                          setSelectedRoleCodes((current) =>
                            event.target.checked ? Array.from(new Set([...current, role.role_code])) : current.filter((value) => value !== role.role_code),
                          )
                        }
                        type="checkbox"
                      />
                      <span>{role.role_code} - {role.role_name}</span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end">
                  <Button
                    disabled={isSavingRoles}
                    onClick={() => saveRoles().catch((error: Error) => setErrorMessage(error.message))}
                    type="button"
                  >
                    {isSavingRoles ? "Đang lưu..." : "Lưu quyền"}
                  </Button>
                </div>
              </div>
            </SectionShell>
          </section>

          <section className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
            <SectionShell>
              <SectionHeader title="Phạm vi lĩnh vực & kho theo role" />
              <div className="space-y-4 pt-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <InfoLine label="Số phạm vi đang gán" value={String(roleDomainScopes.length)} />
                  <InfoLine
                    label="Rule kiêm vai"
                    value={selectedRoleCodes.includes("ASSET_MANAGER") && selectedRoleCodes.includes("WAREHOUSE_KEEPER") ? "Có kiêm QLTS + Thủ kho" : "Theo role được tick"}
                  />
                </div>
                <p className="text-sm text-slate-600">
                  Admin tick role nào thì user có chức năng role đó. Ở đây chỉ gán thêm <span className="font-semibold">vai trò vận hành</span> đó thuộc lĩnh vực nào và nếu cần thì quản lý luôn kho nào.
                  Các role toàn công ty như <span className="font-semibold">ADMIN / KTMH / NV giao hàng / Đội sửa chữa</span> có thể chọn phạm vi toàn bộ lĩnh vực.
                </p>
                <div className="grid gap-4 md:grid-cols-2">
                  <FieldShell label="Role cần gán phạm vi">
                    <SelectControl
                      onChange={(value) =>
                        setRoleScopeForm((current) => ({
                          ...current,
                          is_global_scope: GLOBAL_SCOPE_ROLE_CODES.includes(value) ? current.is_global_scope : false,
                          role_code: value,
                        }))
                      }
                      options={scopedRoleOptions}
                      value={roleScopeForm.role_code}
                    />
                  </FieldShell>
                  <FieldShell label="Kiểu phạm vi">
                    <div className="rounded-[20px] border border-slate-200 bg-slate-50 px-4 py-3">
                      <CheckboxControl
                        checked={roleScopeForm.is_global_scope}
                        disabled={!GLOBAL_SCOPE_ROLE_CODES.includes(roleScopeForm.role_code)}
                        label={
                          GLOBAL_SCOPE_ROLE_CODES.includes(roleScopeForm.role_code)
                            ? "Toàn bộ lĩnh vực / kho"
                            : "Role này phải gán theo lĩnh vực/kho"
                        }
                        onChange={(checked) =>
                          setRoleScopeForm((current) => ({
                            ...current,
                            department_id: checked ? "" : current.department_id,
                            is_global_scope: checked,
                            warehouse_ids: checked ? [] : current.warehouse_ids,
                          }))
                        }
                      />
                    </div>
                  </FieldShell>
                  <FieldShell label="Lĩnh vực vận hành của role">
                    <SelectControl
                      disabled={roleScopeForm.is_global_scope}
                      onChange={(value) =>
                        setRoleScopeForm((current) => ({
                          ...current,
                          department_id: value,
                          warehouse_ids: [],
                        }))
                      }
                      options={departments.map((department) => ({ label: `${department.department_code} - ${department.department_name}`, value: department.department_id }))}
                      value={roleScopeForm.department_id}
                    />
                  </FieldShell>
                  <FieldShell className="md:col-span-2" label="Kho trong lĩnh vực">
                    <div className="space-y-3 rounded-[20px] border border-slate-200 bg-slate-50 px-4 py-4">
                      <p className="text-xs text-slate-500">
                        Có thể tick nhiều kho. Nếu không tick kho nào, hệ thống sẽ hiểu là user được thao tác với <span className="font-semibold">tất cả kho trong lĩnh vực</span> này.
                      </p>
                      {roleScopeForm.is_global_scope ? (
                        <p className="text-sm text-slate-500">Role toàn công ty không cần chọn kho riêng.</p>
                      ) : !roleScopeForm.department_id ? (
                        <p className="text-sm text-slate-500">Hãy chọn lĩnh vực trước để hiện danh sách kho.</p>
                      ) : availableWarehouses.length === 0 ? (
                        <p className="text-sm text-slate-500">Lĩnh vực này chưa có kho nào.</p>
                      ) : (
                        <div className="grid gap-3 md:grid-cols-2">
                          {availableWarehouses.map((warehouse) => (
                            <label
                              className="flex items-start gap-3 rounded-[18px] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800"
                              key={warehouse.warehouse_id}
                            >
                              <input
                                checked={roleScopeForm.warehouse_ids.includes(warehouse.warehouse_id)}
                                className="mt-1 h-4 w-4 rounded border-slate-300 text-[color:var(--primary)] focus:ring-[color:var(--primary)]"
                                onChange={(event) => toggleWarehouseSelection(warehouse.warehouse_id, event.target.checked)}
                                type="checkbox"
                              />
                              <span>
                                <span className="block font-semibold text-slate-900">{warehouse.warehouse_code}</span>
                                <span className="block text-slate-600">{warehouse.warehouse_name}</span>
                              </span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  </FieldShell>
                </div>
                <div className="flex justify-end">
                  <Button
                    disabled={isSavingRoleScope || !roleScopeForm.role_code}
                    onClick={() => addRoleDomainScope().catch((error: Error) => setErrorMessage(error.message))}
                    type="button"
                  >
                    {isSavingRoleScope ? "Đang lưu..." : "Thêm phạm vi role"}
                  </Button>
                </div>
                <DataTableShell>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase tracking-[0.18em] text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Role</th>
                          <th className="px-4 py-3">Lĩnh vực</th>
                          <th className="px-4 py-3">Kho</th>
                          <th className="px-4 py-3">Phạm vi</th>
                          <th className="px-4 py-3 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {roleScopeSummary.length === 0 ? (
                          <tr>
                            <td className="px-4 py-4 text-slate-500" colSpan={5}>Chưa có phạm vi role/lĩnh vực/kho nào cho user này.</td>
                          </tr>
                        ) : (
                          roleScopeSummary.map((row) => (
                            <tr className="border-t border-slate-200" key={row.scope.scope_id}>
                              <td className="px-4 py-3 font-medium text-slate-900">{row.roleLabel}</td>
                              <td className="px-4 py-3 text-slate-700">{row.departmentLabel}</td>
                              <td className="px-4 py-3 text-slate-700">{row.warehouseLabel}</td>
                              <td className="px-4 py-3 text-slate-700">{row.scope.is_global_scope ? "Toàn công ty" : "Theo lĩnh vực / kho"}</td>
                              <td className="px-4 py-3 text-right">
                                <Button
                                  onClick={() => deactivateRoleDomainScope(row.scope.scope_id).catch((error: Error) => setErrorMessage(error.message))}
                                  size="sm"
                                  type="button"
                                  variant="outline"
                                >
                                  Gỡ phạm vi
                                </Button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </DataTableShell>
              </div>
            </SectionShell>

            <SectionShell>
              <SectionHeader title="Phạm vi tài sản cũ" />
              <div className="space-y-4 pt-5">
                <p className="text-sm text-slate-600">
                  Phần này là <span className="font-semibold">cơ chế cũ</span> gán trực tiếp từng tài sản cho user. Với mô hình mới, quyền tài sản nên đi theo
                  <span className="font-semibold"> role + lĩnh vực + kho</span> ở block bên trái.
                </p>
                <div className="rounded-[20px] border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900">
                  Hiện tại không nên cấp mới bằng cơ chế này nữa vì dễ trùng và lệch với scope vận hành. Chỉ dùng để rà dữ liệu legacy nếu tài khoản cũ đã từng
                  được gán tài sản trực tiếp.
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <InfoLine label="Số dòng phạm vi legacy" value={String(assetScopes.length)} />
                  <InfoLine label="Tài sản gán trực tiếp legacy" value={String(directAssetLabels.length)} />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Tài sản gán trực tiếp legacy</p>
                  <p className="mt-2 text-sm text-slate-700">{directAssetLabels.length > 0 ? directAssetLabels.slice(0, 6).join(", ") : "Không có tài sản legacy gán trực tiếp."}</p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Link href={`/admin/asset-scopes?section=asset-scopes&user_id=${userId}`}>
                    <Button type="button" variant="outline">Mở dữ liệu scope legacy</Button>
                  </Link>
                </div>
              </div>
            </SectionShell>
          </section>

          <SectionShell>
            <SectionHeader title="Đội sửa chữa" />
            <div className="space-y-4 pt-5">
              <p className="text-sm text-slate-600">
                Chỉ dùng khi user có role <span className="font-semibold">REPAIR_COORDINATOR</span> hoặc <span className="font-semibold">REPAIR_TECH</span>.
                Mảng sửa xe thường tách rõ QLTS, kỹ thuật và thủ kho; nếu admin tick nhiều role cho cùng user thì user sẽ có đầy đủ chức năng tương ứng.
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                <FieldShell label="Đội sửa chữa">
                  <SelectControl
                    onChange={(value) => setRepairTeamForm((current) => ({ ...current, repair_team_id: value }))}
                    options={repairTeams.map((team) => ({ label: `${team.team_code} - ${team.team_name}`, value: team.repair_team_id }))}
                    value={repairTeamForm.repair_team_id}
                  />
                </FieldShell>
                <FieldShell label="Chuyên môn">
                  <input className={inputClassName} onChange={(event) => setRepairTeamForm((current) => ({ ...current, specialty: event.target.value }))} value={repairTeamForm.specialty} />
                </FieldShell>
              </div>
              <div className="flex justify-end">
                <Button
                  disabled={isSavingRepairTeam}
                  onClick={() => addRepairTeamMembership().catch((error: Error) => setErrorMessage(error.message))}
                  type="button"
                >
                  {isSavingRepairTeam ? "Đang lưu..." : "Gán vào đội"}
                </Button>
              </div>
            </div>
          </SectionShell>

          <SectionShell className="px-0 py-0">
            <div className="px-5 py-5">
              <SectionHeader title="Đội sửa chữa hiện có" />
            </div>
            <DataTableShell className="rounded-none border-0">
            <div className="overflow-x-auto px-5 pb-5">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.18em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Đội sửa chữa</th>
                    <th className="px-4 py-3">Vai trò trong đội</th>
                    <th className="px-4 py-3">Chuyên môn</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {repairTeamMembers.length === 0 ? (
                    <tr>
                      <td className="px-4 py-4 text-slate-500" colSpan={4}>User này chưa thuộc đội sửa chữa nào.</td>
                    </tr>
                  ) : (
                    repairTeamMembers.map((member) => {
                      const team = repairTeams.find((row) => row.repair_team_id === member.repair_team_id);
                      return (
                        <tr className="border-t border-slate-200" key={member.repair_team_member_id}>
                          <td className="px-4 py-3 text-slate-700">{team ? `${team.team_code} - ${team.team_name}` : member.repair_team_id}</td>
                          <td className="px-4 py-3 text-slate-700">{member.member_role === "COORDINATOR" ? "Điều phối đội" : "Kỹ thuật sửa chữa"}</td>
                          <td className="px-4 py-3 text-slate-700">{member.specialty || "-"}</td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              onClick={() => deactivateRepairTeamMembership(member.repair_team_member_id).catch((error: Error) => setErrorMessage(error.message))}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              Gỡ khỏi đội
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            </DataTableShell>
          </SectionShell>
        </>
      )}
    </section>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-2 text-sm font-medium text-slate-900">{value}</p>
    </div>
  );
}
