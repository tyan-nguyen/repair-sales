"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";

import { Field, Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { Option, rowOptions } from "@/lib/vertical-slice/options";

type GroupRow = {
  asset_group_id: string;
  asset_type: string | null;
  group_code: string;
  group_name: string;
};

type ScopeRow = {
  asset_group_id: string | null;
  asset_id: string | null;
  department_id: string | null;
  include_mode: boolean;
  scope_id: string;
  scope_type: string;
  user_id: string;
};

type RoleRow = {
  description: string | null;
  is_active: boolean;
  role_code: string;
  role_name: string;
};

type UserRoleRow = {
  role_code: string;
  user_id: string;
};

type UserProfileRow = {
  department_id: string | null;
  email_login: string;
  full_name: string | null;
  primary_company_id: string | null;
  user_id: string;
};

type RepairTeamRow = {
  company_id: string;
  description: string | null;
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

type AssetRow = {
  asset_code: string;
  asset_id: string;
  asset_name: string;
  department_id: string | null;
};

const assetTypes = [
  { label: "Xe", value: "VEHICLE" },
  { label: "Thiết bị", value: "EQUIPMENT" },
  { label: "Công cụ", value: "TOOL" },
  { label: "Khác", value: "OTHER" },
];

const adminSections = [
  { key: "roles", title: "Role người dùng" },
  { key: "repair-teams", title: "Đội sửa chữa" },
  { key: "asset-groups", title: "Nhóm tài sản" },
  { key: "asset-scopes", title: "Phạm vi tài sản" },
  { key: "overview", title: "Danh sách hiện có" },
] as const;

type AdminSectionKey = (typeof adminSections)[number]["key"];

const primaryButtonClass = "rounded-xl bg-[#1f5d7a] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#184a61]";
const secondaryPanelClass = "rounded-2xl border border-slate-200 bg-white shadow-sm";

export function AssetScopePage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const searchParams = useSearchParams();
  const requestedSection = searchParams.get("section");
  const requestedUserId = searchParams.get("user_id") ?? "";
  const initialSection =
    requestedSection && adminSections.some((item) => item.key === requestedSection)
      ? (requestedSection as AdminSectionKey)
      : "roles";
  const [companies, setCompanies] = useState<Option[]>([]);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [profiles, setProfiles] = useState<Option[]>([]);
  const [profileRows, setProfileRows] = useState<UserProfileRow[]>([]);
  const [assets, setAssets] = useState<Option[]>([]);
  const [assetRows, setAssetRows] = useState<AssetRow[]>([]);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [scopes, setScopes] = useState<ScopeRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [userRoles, setUserRoles] = useState<UserRoleRow[]>([]);
  const [repairTeams, setRepairTeams] = useState<RepairTeamRow[]>([]);
  const [repairTeamMembers, setRepairTeamMembers] = useState<RepairTeamMemberRow[]>([]);
  const [groupForm, setGroupForm] = useState({ asset_type: "VEHICLE", company_id: "", group_code: "", group_name: "" });
  const [memberForm, setMemberForm] = useState({ asset_group_id: "", asset_id: "" });
  const [roleAssignForm, setRoleAssignForm] = useState({ role_code: "ASSET_MANAGER", user_id: "" });
  const [repairTeamForm, setRepairTeamForm] = useState({ company_id: "", description: "", team_code: "", team_name: "" });
  const [repairMemberForm, setRepairMemberForm] = useState({ repair_team_id: "", specialty: "", user_id: "" });
  const [assignmentForm, setAssignmentForm] = useState({ filter_department_id: "", user_id: requestedUserId });
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [activeSection, setActiveSection] = useState<AdminSectionKey>(initialSection);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const groupOptions = groups.map((group) => ({
    label: `${group.group_code} - ${group.group_name}`,
    value: group.asset_group_id,
  }));
  const roleOptions = roles
    .map((role) => ({
      label: `${role.role_code} - ${role.role_name}`,
      value: role.role_code,
    }))
    .filter((role) =>
      ["ADMIN", "ASSET_MANAGER", "ASSET_ACCOUNTANT", "REPAIR_COORDINATOR", "REPAIR_TECH", "WAREHOUSE_KEEPER"].includes(role.value),
    );
  const repairTeamOptions = repairTeams.map((team) => ({
    label: `${team.team_code} - ${team.team_name}`,
    value: team.repair_team_id,
  }));

  const filteredAssets = assetRows.filter((asset) =>
    assignmentForm.filter_department_id ? asset.department_id === assignmentForm.filter_department_id : true,
  );
  const selectedProfile = profileRows.find((profile) => profile.user_id === assignmentForm.user_id) ?? null;
  const selectedUserRoleLabels = userRoles
    .filter((role) => role.user_id === assignmentForm.user_id)
    .map((role) => label(roleOptions, role.role_code))
    .filter((value) => value !== "-");

  async function loadData() {
    setErrorMessage(null);
    const [
      companyResult,
      departmentResult,
      profileResult,
      assetResult,
      groupResult,
      scopeResult,
      roleResult,
      userRoleResult,
      repairTeamResult,
      repairTeamMemberResult,
    ] = await Promise.all([
      supabase.from("companies").select("*").eq("is_active", true).order("company_code"),
      supabase.from("departments").select("*").eq("is_active", true).order("department_code"),
      supabase
        .from("user_profiles")
        .select("user_id, email_login, full_name, primary_company_id, department_id")
        .eq("is_active", true)
        .order("email_login"),
      supabase.from("assets").select("asset_id, asset_code, asset_name, department_id").eq("is_active", true).order("asset_code"),
      supabase.from("asset_groups").select("*").order("group_code"),
      supabase.from("asset_manager_scopes").select("*").order("created_at", { ascending: false }),
      supabase.from("roles").select("*").eq("is_active", true).order("role_code"),
      supabase.from("user_profile_roles").select("user_id, role_code"),
      supabase.from("repair_teams").select("*").eq("is_active", true).order("team_code"),
      supabase.from("repair_team_members").select("*").eq("is_active", true).order("created_at", { ascending: false }),
    ]);

    const error =
      companyResult.error ??
      departmentResult.error ??
      profileResult.error ??
      assetResult.error ??
      groupResult.error ??
      scopeResult.error ??
      roleResult.error ??
      userRoleResult.error ??
      repairTeamResult.error ??
      repairTeamMemberResult.error;

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    const loadedProfiles = (profileResult.data ?? []) as UserProfileRow[];
    const loadedAssetRows = (assetResult.data ?? []) as AssetRow[];
    const loadedGroups = (groupResult.data ?? []) as GroupRow[];

    const companyOptions = rowOptions(companyResult.data ?? [], "company_id", ["company_code", "company_name"]);
    const departmentOptions = rowOptions(departmentResult.data ?? [], "department_id", ["department_code", "department_name"]);
    const profileOptions = rowOptions(loadedProfiles, "user_id", ["email_login", "full_name"]);
    const assetOptions = rowOptions(loadedAssetRows, "asset_id", ["asset_code", "asset_name"]);

    setCompanies(companyOptions);
    setDepartments(departmentOptions);
    setProfiles(profileOptions);
    setProfileRows(loadedProfiles);
    setAssets(assetOptions);
    setAssetRows(loadedAssetRows);
    setGroups(loadedGroups);
    setScopes((scopeResult.data ?? []) as ScopeRow[]);
    setRoles((roleResult.data ?? []) as RoleRow[]);
    setUserRoles((userRoleResult.data ?? []) as UserRoleRow[]);
    setRepairTeams((repairTeamResult.data ?? []) as RepairTeamRow[]);
    setRepairTeamMembers((repairTeamMemberResult.data ?? []) as RepairTeamMemberRow[]);
    setGroupForm((current) => ({ ...current, company_id: current.company_id || companyOptions[0]?.value || "" }));
    setMemberForm((current) => ({
      ...current,
      asset_group_id: current.asset_group_id || loadedGroups[0]?.asset_group_id || "",
      asset_id: current.asset_id || assetOptions[0]?.value || "",
    }));
    setRoleAssignForm((current) => ({
      ...current,
      role_code: current.role_code || (roleResult.data ?? [])[0]?.role_code || "",
      user_id: current.user_id || profileOptions[0]?.value || "",
    }));
    setRepairTeamForm((current) => ({ ...current, company_id: current.company_id || companyOptions[0]?.value || "" }));
    setRepairMemberForm((current) => ({
      ...current,
      repair_team_id: current.repair_team_id || (repairTeamResult.data ?? [])[0]?.repair_team_id || "",
      user_id: current.user_id || profileOptions[0]?.value || "",
    }));
    setAssignmentForm((current) => ({
      ...current,
      filter_department_id: current.filter_department_id,
      user_id: current.user_id || profileOptions[0]?.value || "",
    }));
    const activeUserId = assignmentForm.user_id || profileOptions[0]?.value || "";
    if (activeUserId) {
      const included = new Set<string>();
      ((scopeResult.data ?? []) as ScopeRow[]).forEach((scope) => {
        if (scope.user_id !== activeUserId) return;

        if (scope.scope_type === "DEPARTMENT" && scope.include_mode && scope.department_id) {
          loadedAssetRows
            .filter((asset) => asset.department_id === scope.department_id)
            .forEach((asset) => included.add(asset.asset_id));
        }

        if (scope.scope_type === "ASSET" && scope.asset_id) {
          if (scope.include_mode) included.add(scope.asset_id);
          else included.delete(scope.asset_id);
        }
      });
      setSelectedAssetIds(Array.from(included));
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData().catch((error: Error) => setErrorMessage(error.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    const { error } = await supabase.from("asset_groups").insert({
      asset_type: groupForm.asset_type,
      company_id: groupForm.company_id,
      group_code: groupForm.group_code.trim().toUpperCase(),
      group_name: groupForm.group_name,
    });
    if (error) setErrorMessage(error.message);
    else {
      setSuccessMessage("Đã tạo nhóm tài sản.");
      await loadData();
    }
  }

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    const deleteResult = await supabase.from("asset_group_members").delete().eq("asset_id", memberForm.asset_id);
    if (deleteResult.error) {
      setErrorMessage(deleteResult.error.message);
      return;
    }
    const { error } = await supabase.from("asset_group_members").insert(memberForm);
    if (error) setErrorMessage(error.message);
    else {
      setSuccessMessage("Đã thêm tài sản vào nhóm.");
      await loadData();
    }
  }

  function assetIdsForUser(userId: string) {
    const included = new Set<string>();
    const userScopes = scopes.filter((scope) => scope.user_id === userId);

    userScopes.forEach((scope) => {
      if (scope.scope_type === "DEPARTMENT" && scope.include_mode && scope.department_id) {
        assetRows
          .filter((asset) => asset.department_id === scope.department_id)
          .forEach((asset) => included.add(asset.asset_id));
      }

      if (scope.scope_type === "ASSET" && scope.asset_id) {
        if (scope.include_mode) included.add(scope.asset_id);
        else included.delete(scope.asset_id);
      }
    });

    return Array.from(included);
  }

  async function saveAssetAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!assignmentForm.user_id) {
      setErrorMessage("Vui lòng chọn người quản lý.");
      return;
    }

    const selectedCompanyId = selectedProfile?.primary_company_id || companies[0]?.value || null;
    if (!selectedCompanyId) {
      setErrorMessage("Không xác định được công ty của người quản lý.");
      return;
    }

    const deleteScopes = await supabase.from("asset_manager_scopes").delete().eq("user_id", assignmentForm.user_id);
    if (deleteScopes.error) {
      setErrorMessage(deleteScopes.error.message);
      return;
    }

    const rows = selectedAssetIds.map((assetId) => ({
      asset_group_id: null,
      asset_id: assetId,
      company_id: selectedCompanyId,
      department_id: null,
      include_mode: true,
      scope_type: "ASSET",
      user_id: assignmentForm.user_id,
    }));

    if (rows.length === 0) {
      setSuccessMessage("Đã lưu danh sách tài sản trống cho người quản lý này.");
      await loadData();
      return;
    }

    const insertResult = await supabase.from("asset_manager_scopes").insert(rows);
    if (insertResult.error) setErrorMessage(insertResult.error.message);
    else {
      setSuccessMessage("Đã lưu danh sách tài sản người quản lý được phép thao tác.");
      await loadData();
    }
  }

  async function assignRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    const { error } = await supabase.from("user_profile_roles").upsert({
      role_code: roleAssignForm.role_code,
      user_id: roleAssignForm.user_id,
    });
    if (error) setErrorMessage(error.message);
    else {
      setSuccessMessage("Đã gán role cho người dùng.");
      await loadData();
    }
  }

  async function saveRepairTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    const { error } = await supabase.from("repair_teams").upsert(
      {
        company_id: repairTeamForm.company_id,
        description: repairTeamForm.description || null,
        is_active: true,
        team_code: repairTeamForm.team_code.trim().toUpperCase(),
        team_name: repairTeamForm.team_name,
      },
      { onConflict: "company_id,team_code" },
    );
    if (error) setErrorMessage(error.message);
    else {
      setSuccessMessage("Đã tạo/cập nhật đội sửa chữa.");
      await loadData();
    }
  }

  async function assignRepairTeamMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    const selectedUserRoles = userRoles.filter((role) => role.user_id === repairMemberForm.user_id).map((role) => role.role_code);
    const inferredMemberRole = selectedUserRoles.includes("REPAIR_COORDINATOR")
      ? "COORDINATOR"
      : selectedUserRoles.includes("REPAIR_TECH")
        ? "TECH"
        : null;

    if (!inferredMemberRole) {
      setErrorMessage("Người này chưa có role điều phối sửa chữa hoặc kỹ thuật sửa chữa. Hãy gán role trước rồi mới gán vào đội.");
      return;
    }

    const { error } = await supabase.from("repair_team_members").upsert(
      {
        is_active: true,
        member_role: inferredMemberRole,
        repair_team_id: repairMemberForm.repair_team_id,
        specialty: repairMemberForm.specialty || null,
        user_id: repairMemberForm.user_id,
      },
      { onConflict: "repair_team_id,user_id,member_role" },
    );
    if (error) setErrorMessage(error.message);
    else {
      setSuccessMessage("Đã gán nhân sự vào đội sửa chữa.");
      await loadData();
    }
  }

  function changeManagedUser(userId: string) {
    setAssignmentForm((current) => ({ ...current, user_id: userId }));
    setSelectedAssetIds(assetIdsForUser(userId));
  }

  function toggleAsset(assetId: string, checked: boolean) {
    setSelectedAssetIds((current) => (checked ? Array.from(new Set([...current, assetId])) : current.filter((id) => id !== assetId)));
  }

  function toggleSelectAllVisible(checked: boolean) {
    if (checked) {
      setSelectedAssetIds((current) => Array.from(new Set([...current, ...filteredAssets.map((asset) => asset.asset_id)])));
      return;
    }

    const visibleIds = new Set(filteredAssets.map((asset) => asset.asset_id));
    setSelectedAssetIds((current) => current.filter((assetId) => !visibleIds.has(assetId)));
  }

  function label(options: Option[], value: string | null) {
    return options.find((option) => option.value === value)?.label ?? "-";
  }

  const allVisibleSelected = filteredAssets.length > 0 && filteredAssets.every((asset) => selectedAssetIds.includes(asset.asset_id));
  const summaryItems = [
    { label: "Người đã gán role", value: String(new Set(userRoles.map((item) => item.user_id)).size) },
    { label: "Đội sửa chữa", value: String(repairTeams.length) },
    { label: "Nhóm tài sản", value: String(groups.length) },
    { label: "Phạm vi tài sản", value: String(scopes.length) },
  ];

  return (
    <section className="space-y-6">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-8 py-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#1f5d7a]">Quản trị tài sản</p>
          <h1 className="mt-3 text-[30px] font-semibold leading-tight text-slate-950">Gán người quản lý tài sản</h1>
          <div className="mt-5 flex flex-wrap gap-x-10 gap-y-3 text-sm text-slate-600">
            {summaryItems.map((item) => (
              <p key={item.label}>
                <span className="font-semibold text-slate-950">{item.value}</span>{" "}
                <span>{item.label.toLowerCase()}</span>
              </p>
            ))}
          </div>
        </div>

        <div className="px-8 py-4">
          <div className="overflow-x-auto">
            <div className="flex min-w-max gap-10">
              {adminSections.map((section) => {
                const isActive = section.key === activeSection;
                return (
                  <button
                    className={
                      isActive
                        ? "border-b-2 border-[#1f5d7a] pb-4 text-left text-[#1f5d7a]"
                        : "border-b-2 border-transparent pb-4 text-left text-slate-500 hover:border-slate-300 hover:text-slate-700"
                    }
                    key={section.key}
                    onClick={() => setActiveSection(section.key)}
                    type="button"
                  >
                    <span className="whitespace-nowrap text-base font-semibold">{section.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <Notice message={errorMessage} tone="error" />
      <Notice message={successMessage} tone="success" />

      {activeSection === "roles" ? (
        <div className="space-y-5">
          <form className={secondaryPanelClass} onSubmit={assignRole}>
            <PanelHeader title="Gán quyền thao tác cho người dùng" />
            <div className="space-y-5 px-6 py-6">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
                Chọn người dùng trước, sau đó chọn role từ danh sách chuẩn của hệ thống rồi bấm <span className="font-semibold text-slate-900">Gán role</span>. Không cần nhập tay mã role để tránh sai quyền.
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Field label="Người dùng">
                  <Select onChange={(value) => setRoleAssignForm((current) => ({ ...current, user_id: value }))} options={profiles} value={roleAssignForm.user_id} />
                </Field>
                <Field label="Role">
                  <Select includeBlank={false} onChange={(value) => setRoleAssignForm((current) => ({ ...current, role_code: value }))} options={roleOptions} value={roleAssignForm.role_code} />
                </Field>
              </div>

              <div className="border-t border-slate-200 pt-4">
                <button className={primaryButtonClass} type="submit">Gán role</button>
              </div>
            </div>
          </form>

          <section className={secondaryPanelClass}>
            <PanelHeader title="Role chuẩn đang dùng trong hệ thống" />
            <div className="overflow-x-auto px-6 pb-6">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.18em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Mã role</th>
                    <th className="px-4 py-3">Tên role</th>
                    <th className="px-4 py-3">Mô tả</th>
                  </tr>
                </thead>
                <tbody>
                  {roleOptions.length === 0 ? (
                    <tr><td className="px-4 py-4 text-slate-500" colSpan={3}>Chưa có role khả dụng.</td></tr>
                  ) : (
                    roles
                      .filter((role) => roleOptions.some((option) => option.value === role.role_code))
                      .map((role) => (
                        <tr className="border-t border-slate-100" key={role.role_code}>
                          <td className="px-4 py-3 font-semibold text-slate-950">{role.role_code}</td>
                          <td className="px-4 py-3 text-slate-700">{role.role_name}</td>
                          <td className="px-4 py-3 text-slate-700">{role.description || "-"}</td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {activeSection === "repair-teams" ? (
        <div className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
          <form className={secondaryPanelClass} onSubmit={saveRepairTeam}>
            <PanelHeader title="Tạo đội sửa chữa" />
            <div className="space-y-4 px-6 py-6">
              <Field label="Công ty"><Select onChange={(value) => setRepairTeamForm((current) => ({ ...current, company_id: value }))} options={companies} value={repairTeamForm.company_id} /></Field>
              <Field label="Mã đội"><input className={controlClass} onChange={(event) => setRepairTeamForm((current) => ({ ...current, team_code: event.target.value.toUpperCase() }))} placeholder="Ví dụ: DOI_SUA_XE" required value={repairTeamForm.team_code} /></Field>
              <Field label="Tên đội"><input className={controlClass} onChange={(event) => setRepairTeamForm((current) => ({ ...current, team_name: event.target.value }))} placeholder="Ví dụ: Đội sửa xe" required value={repairTeamForm.team_name} /></Field>
              <Field label="Mô tả"><input className={controlClass} onChange={(event) => setRepairTeamForm((current) => ({ ...current, description: event.target.value }))} value={repairTeamForm.description} /></Field>
              <button className={primaryButtonClass} type="submit">Lưu đội sửa chữa</button>
            </div>
          </form>

          <form className={secondaryPanelClass} onSubmit={assignRepairTeamMember}>
            <PanelHeader title="Gán nhân sự vào đội sửa chữa" />
            <div className="space-y-4 px-6 py-6">
              <Field label="Đội sửa chữa"><Select onChange={(value) => setRepairMemberForm((current) => ({ ...current, repair_team_id: value }))} options={repairTeamOptions} value={repairMemberForm.repair_team_id} /></Field>
              <Field label="Nhân sự"><Select onChange={(value) => setRepairMemberForm((current) => ({ ...current, user_id: value }))} options={profiles} value={repairMemberForm.user_id} /></Field>
              <Field label="Chuyên môn"><input className={controlClass} onChange={(event) => setRepairMemberForm((current) => ({ ...current, specialty: event.target.value }))} placeholder="Ví dụ: Cơ, điện, thủy lực" value={repairMemberForm.specialty} /></Field>
              <button className={primaryButtonClass} type="submit">Gán vào đội</button>
            </div>
          </form>
        </div>
      ) : null}

      {activeSection === "asset-groups" ? (
        <div className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
          <form className={secondaryPanelClass} onSubmit={saveGroup}>
            <PanelHeader title="Tạo nhóm tài sản" />
            <div className="space-y-4 px-6 py-6">
              <Field label="Công ty"><Select onChange={(value) => setGroupForm((current) => ({ ...current, company_id: value }))} options={companies} value={groupForm.company_id} /></Field>
              <Field label="Mã nhóm"><input className={controlClass} onChange={(event) => setGroupForm((current) => ({ ...current, group_code: event.target.value.toUpperCase() }))} required value={groupForm.group_code} /></Field>
              <Field label="Tên nhóm"><input className={controlClass} onChange={(event) => setGroupForm((current) => ({ ...current, group_name: event.target.value }))} required value={groupForm.group_name} /></Field>
              <Field label="Loại tài sản"><Select includeBlank={false} onChange={(value) => setGroupForm((current) => ({ ...current, asset_type: value }))} options={assetTypes} value={groupForm.asset_type} /></Field>
              <button className={primaryButtonClass} type="submit">Tạo nhóm</button>
            </div>
          </form>

          <form className={secondaryPanelClass} onSubmit={addMember}>
            <PanelHeader title="Thêm tài sản vào nhóm" />
            <div className="space-y-4 px-6 py-6">
              <Field label="Nhóm"><Select onChange={(value) => setMemberForm((current) => ({ ...current, asset_group_id: value }))} options={groupOptions} value={memberForm.asset_group_id} /></Field>
              <Field label="Tài sản"><Select onChange={(value) => setMemberForm((current) => ({ ...current, asset_id: value }))} options={assets} value={memberForm.asset_id} /></Field>
              <button className={primaryButtonClass} type="submit">Thêm vào nhóm</button>
            </div>
          </form>
        </div>
      ) : null}

      {activeSection === "asset-scopes" ? (
        <div className="space-y-5">
          <section className={secondaryPanelClass}>
            <PanelHeader title="Chọn user có quyền trong phần mềm" />
            <div className="space-y-5 px-6 py-6">
              <Field label="User có quyền trong phần mềm">
                <Select onChange={changeManagedUser} options={profiles} value={assignmentForm.user_id} />
              </Field>

              {selectedProfile ? (
                <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 md:grid-cols-3">
                  <InfoLine label="Công ty nhân sự" value={label(companies, selectedProfile.primary_company_id)} />
                  <InfoLine label="Bộ phận nhân sự" value={label(departments, selectedProfile.department_id)} />
                  <InfoLine label="Role hiện có" value={selectedUserRoleLabels.join(", ") || "-"} />
                </div>
              ) : null}
            </div>
          </section>

          <form className={secondaryPanelClass} onSubmit={saveAssetAssignment}>
            <PanelHeader title="Phạm vi tài sản user được phép thao tác" />
            <div className="space-y-5 px-6 py-6">
              <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_1fr] lg:items-end">
                <Field label="Lọc tài sản theo bộ phận">
                  <Select
                    onChange={(value) => setAssignmentForm((current) => ({ ...current, filter_department_id: value }))}
                    options={departments}
                    value={assignmentForm.filter_department_id}
                  />
                </Field>

                <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                  <label className="inline-flex items-center gap-2 font-medium text-slate-900">
                    <input
                      checked={allVisibleSelected}
                      onChange={(event) => toggleSelectAllVisible(event.target.checked)}
                      type="checkbox"
                    />
                    Chọn tất cả tài sản đang hiện
                  </label>
                  <span>{selectedAssetIds.length} tài sản đã giao</span>
                  <span>{filteredAssets.length} tài sản đang hiện</span>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {filteredAssets.length === 0 ? (
                  <p className="text-sm text-slate-500">Chưa có tài sản theo bộ lọc này.</p>
                ) : (
                  filteredAssets.map((asset) => (
                    <label
                      className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 text-sm transition hover:border-slate-300 hover:bg-white"
                      key={asset.asset_id}
                    >
                      <input
                        checked={selectedAssetIds.includes(asset.asset_id)}
                        className="mt-1"
                        onChange={(event) => toggleAsset(asset.asset_id, event.target.checked)}
                        type="checkbox"
                      />
                      <span className="min-w-0">
                        <span className="block font-semibold text-slate-950">{asset.asset_code}</span>
                        <span className="mt-1 block text-slate-600">{asset.asset_name}</span>
                        <span className="mt-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                          {label(departments, asset.department_id)}
                        </span>
                      </span>
                    </label>
                  ))
                )}
              </div>

              <div className="border-t border-slate-200 pt-4">
                <button className={primaryButtonClass} type="submit">Lưu danh sách tài sản</button>
              </div>
            </div>
          </form>
        </div>
      ) : null}

      {activeSection === "overview" ? (
        <>
          <section className={secondaryPanelClass}>
            <PanelHeader title="Role người dùng hiện có" />
            <div className="overflow-x-auto px-6 pb-6">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.18em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Người dùng</th>
                    <th className="px-4 py-3">Role</th>
                  </tr>
                </thead>
                <tbody>
                  {userRoles.length === 0 ? (
                    <tr><td className="px-4 py-4 text-slate-500" colSpan={2}>Chưa gán role.</td></tr>
                  ) : (
                    userRoles.map((userRole) => (
                      <tr className="border-t border-slate-100" key={`${userRole.user_id}-${userRole.role_code}`}>
                        <td className="px-4 py-3">{label(profiles, userRole.user_id)}</td>
                        <td className="px-4 py-3">{label(roleOptions, userRole.role_code)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className={secondaryPanelClass}>
            <PanelHeader title="Nhân sự đội sửa chữa hiện có" />
            <div className="overflow-x-auto px-6 pb-6">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.18em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Đội sửa chữa</th>
                    <th className="px-4 py-3">Người dùng</th>
                    <th className="px-4 py-3">Vai trò trong đội</th>
                    <th className="px-4 py-3">Chuyên môn</th>
                  </tr>
                </thead>
                <tbody>
                  {repairTeamMembers.length === 0 ? (
                    <tr><td className="px-4 py-4 text-slate-500" colSpan={4}>Chưa gán nhân sự vào đội.</td></tr>
                  ) : (
                    repairTeamMembers.map((member) => (
                      <tr className="border-t border-slate-100" key={member.repair_team_member_id}>
                        <td className="px-4 py-3">{label(repairTeamOptions, member.repair_team_id)}</td>
                        <td className="px-4 py-3">{label(profiles, member.user_id)}</td>
                        <td className="px-4 py-3">{member.member_role === "COORDINATOR" ? "Điều phối đội" : "Kỹ thuật sửa chữa"}</td>
                        <td className="px-4 py-3">{member.specialty || "-"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className={secondaryPanelClass}>
            <PanelHeader title="Phạm vi hiện có" />
            <div className="overflow-x-auto px-6 pb-6">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.18em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Người dùng</th>
                    <th className="px-4 py-3">Phạm vi</th>
                    <th className="px-4 py-3">Đối tượng</th>
                    <th className="px-4 py-3">Kiểu</th>
                  </tr>
                </thead>
                <tbody>
                  {scopes.length === 0 ? (
                    <tr><td className="px-4 py-4 text-slate-500" colSpan={4}>Chưa có phạm vi.</td></tr>
                  ) : (
                    scopes.map((scope) => (
                      <tr className="border-t border-slate-100" key={scope.scope_id}>
                        <td className="px-4 py-3">{label(profiles, scope.user_id)}</td>
                        <td className="px-4 py-3">
                          {scope.scope_type === "DEPARTMENT" ? "Theo bộ phận" : scope.scope_type === "GROUP" ? "Theo nhóm" : "Riêng tài sản"}
                        </td>
                        <td className="px-4 py-3">
                          {scope.scope_type === "DEPARTMENT"
                            ? label(departments, scope.department_id)
                            : scope.scope_type === "GROUP"
                              ? label(groupOptions, scope.asset_group_id)
                              : label(assets, scope.asset_id)}
                        </td>
                        <td className="px-4 py-3">{scope.include_mode ? "Cho phép" : "Loại trừ"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </section>
  );
}

function PanelHeader({ title }: { title: string }) {
  return (
    <div className="border-b border-slate-200 px-5 py-5">
      <h2 className="text-xl font-semibold text-slate-950">{title}</h2>
    </div>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-2 text-sm font-medium text-slate-900">{value}</p>
    </div>
  );
}
