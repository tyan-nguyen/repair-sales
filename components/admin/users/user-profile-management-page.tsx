"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { SelectControl, StatusMessage, inputClassName } from "@/components/admin/master-data/form-controls";
import { MasterDataHeader } from "@/components/admin/master-data/master-data-header";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type UserProfileRow = {
  user_id: string;
  full_name: string | null;
  email_login: string;
  primary_company_id: string | null;
  department_id: string | null;
  is_active: boolean;
};

type CompanyRow = {
  company_id: string;
  company_code: string;
  company_name: string;
};

type DepartmentRow = {
  department_id: string;
  department_code: string;
  department_name: string;
};

type UserRoleRow = {
  user_id: string;
  role_code: string;
};

type RoleRow = {
  role_code: string;
  role_name: string;
};

type RepairTeamMemberRow = {
  user_id: string;
  repair_team_id: string;
  member_role: string;
};

type RepairTeamRow = {
  repair_team_id: string;
  team_code: string;
  team_name: string;
};

type AssetScopeRow = {
  user_id: string;
  asset_id: string | null;
  scope_type: string;
  include_mode: boolean;
  is_active: boolean;
};

function labelCompany(companies: CompanyRow[], companyId: string | null) {
  const row = companies.find((item) => item.company_id === companyId);
  return row ? `${row.company_code} - ${row.company_name}` : "-";
}

function labelDepartment(departments: DepartmentRow[], departmentId: string | null) {
  const row = departments.find((item) => item.department_id === departmentId);
  return row ? `${row.department_code} - ${row.department_name}` : "-";
}

export function UserProfileManagementPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [profiles, setProfiles] = useState<UserProfileRow[]>([]);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [userRoles, setUserRoles] = useState<UserRoleRow[]>([]);
  const [repairTeamMembers, setRepairTeamMembers] = useState<RepairTeamMemberRow[]>([]);
  const [repairTeams, setRepairTeams] = useState<RepairTeamRow[]>([]);
  const [assetScopes, setAssetScopes] = useState<AssetScopeRow[]>([]);
  const [search, setSearch] = useState("");
  const [filterActive, setFilterActive] = useState("");
  const [filterCompany, setFilterCompany] = useState("");
  const [filterDepartment, setFilterDepartment] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function loadData() {
    setIsLoading(true);
    setErrorMessage(null);

    const [profileResult, companyResult, departmentResult, roleResult, userRoleResult, repairTeamMemberResult, repairTeamResult, assetScopeResult] =
      await Promise.all([
        supabase.from("user_profiles").select("user_id, full_name, email_login, primary_company_id, department_id, is_active").order("email_login"),
        supabase.from("companies").select("company_id, company_code, company_name").order("company_code"),
        supabase.from("departments").select("department_id, department_code, department_name").order("department_code"),
        supabase.from("roles").select("role_code, role_name").eq("is_active", true).order("role_code"),
        supabase.from("user_profile_roles").select("user_id, role_code"),
        supabase.from("repair_team_members").select("user_id, repair_team_id, member_role").eq("is_active", true),
        supabase.from("repair_teams").select("repair_team_id, team_code, team_name").eq("is_active", true),
        supabase.from("asset_manager_scopes").select("user_id, asset_id, scope_type, include_mode, is_active").eq("is_active", true),
      ]);

    const error =
      profileResult.error ??
      companyResult.error ??
      departmentResult.error ??
      roleResult.error ??
      userRoleResult.error ??
      repairTeamMemberResult.error ??
      repairTeamResult.error ??
      assetScopeResult.error;

    if (error) {
      setErrorMessage(error.message);
      setIsLoading(false);
      return;
    }

    setProfiles((profileResult.data ?? []) as UserProfileRow[]);
    setCompanies((companyResult.data ?? []) as CompanyRow[]);
    setDepartments((departmentResult.data ?? []) as DepartmentRow[]);
    setRoles((roleResult.data ?? []) as RoleRow[]);
    setUserRoles((userRoleResult.data ?? []) as UserRoleRow[]);
    setRepairTeamMembers((repairTeamMemberResult.data ?? []) as RepairTeamMemberRow[]);
    setRepairTeams((repairTeamResult.data ?? []) as RepairTeamRow[]);
    setAssetScopes((assetScopeResult.data ?? []) as AssetScopeRow[]);
    setIsLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData().catch((error: Error) => {
      setErrorMessage(error.message);
      setIsLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visibleProfiles = profiles.filter((profile) => {
    const haystack = [profile.full_name, profile.email_login].filter(Boolean).join(" ").toLowerCase();
    const matchesSearch = !search.trim() || haystack.includes(search.trim().toLowerCase());
    const matchesActive = !filterActive || String(profile.is_active) === filterActive;
    const matchesCompany = !filterCompany || profile.primary_company_id === filterCompany;
    const matchesDepartment = !filterDepartment || profile.department_id === filterDepartment;
    return matchesSearch && matchesActive && matchesCompany && matchesDepartment;
  });

  function roleLabelsForUser(userId: string) {
    return userRoles
      .filter((item) => item.user_id === userId)
      .map((item) => roles.find((role) => role.role_code === item.role_code))
      .filter(Boolean)
      .map((role) => `${role!.role_code} - ${role!.role_name}`);
  }

  function repairTeamsForUser(userId: string) {
    return repairTeamMembers
      .filter((item) => item.user_id === userId)
      .map((item) => {
        const team = repairTeams.find((row) => row.repair_team_id === item.repair_team_id);
        return team ? `${team.team_code} - ${team.team_name}` : item.repair_team_id;
      });
  }

  function hasAssetScope(userId: string) {
    return assetScopes.some((scope) => scope.user_id === userId && scope.include_mode);
  }

  return (
    <section className="space-y-6">
      <MasterDataHeader
        description="Quản lý hồ sơ user trong app: công ty nhân sự, bộ phận nhân sự, role, đội sửa chữa và phạm vi tài sản trong phần mềm."
        title="Người dùng & hồ sơ nhân sự"
      />

      <StatusMessage message={errorMessage} tone="error" />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <input
            className={inputClassName}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm tên hoặc email..."
            value={search}
          />
          <SelectControl
            onChange={setFilterActive}
            options={[
              { label: "Đang hoạt động", value: "true" },
              { label: "Ngưng hoạt động", value: "false" },
            ]}
            value={filterActive}
          />
          <SelectControl
            onChange={setFilterCompany}
            options={companies.map((company) => ({ label: `${company.company_code} - ${company.company_name}`, value: company.company_id }))}
            value={filterCompany}
          />
          <SelectControl
            onChange={setFilterDepartment}
            options={departments.map((department) => ({ label: `${department.department_code} - ${department.department_name}`, value: department.department_id }))}
            value={filterDepartment}
          />
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        {isLoading ? (
          <p className="text-sm text-slate-500">Đang tải hồ sơ người dùng...</p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.18em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Tên</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Công ty nhân sự</th>
                    <th className="px-4 py-3">Bộ phận nhân sự</th>
                    <th className="px-4 py-3">Quyền trong phần mềm</th>
                    <th className="px-4 py-3">Đội sửa chữa</th>
                    <th className="px-4 py-3">Phạm vi tài sản</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleProfiles.length === 0 ? (
                    <tr>
                      <td className="px-4 py-5 text-slate-500" colSpan={9}>Chưa có user profile phù hợp bộ lọc.</td>
                    </tr>
                  ) : (
                    visibleProfiles.map((profile) => {
                      const roleLabels = roleLabelsForUser(profile.user_id);
                      const teamLabels = repairTeamsForUser(profile.user_id);
                      return (
                        <tr className="border-t border-slate-200" key={profile.user_id}>
                          <td className="px-4 py-3 font-semibold text-slate-950">{profile.full_name || "-"}</td>
                          <td className="px-4 py-3 text-slate-700">{profile.email_login}</td>
                          <td className="px-4 py-3 text-slate-700">{profile.is_active ? "Đang hoạt động" : "Ngưng hoạt động"}</td>
                          <td className="px-4 py-3 text-slate-700">{labelCompany(companies, profile.primary_company_id)}</td>
                          <td className="px-4 py-3 text-slate-700">{labelDepartment(departments, profile.department_id)}</td>
                          <td className="px-4 py-3 text-slate-700">{roleLabels.length > 0 ? roleLabels.join(", ") : "-"}</td>
                          <td className="px-4 py-3 text-slate-700">{teamLabels.length > 0 ? teamLabels.join(", ") : "-"}</td>
                          <td className="px-4 py-3 text-slate-700">{hasAssetScope(profile.user_id) ? "Có" : "Không"}</td>
                          <td className="px-4 py-3 text-right">
                            <Link className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700" href={`/admin/users/${profile.user_id}`}>
                              Mở hồ sơ
                            </Link>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="space-y-3 md:hidden">
              {visibleProfiles.length === 0 ? (
                <p className="text-sm text-slate-500">Chưa có user profile phù hợp bộ lọc.</p>
              ) : (
                visibleProfiles.map((profile) => {
                  const roleLabels = roleLabelsForUser(profile.user_id);
                  const teamLabels = repairTeamsForUser(profile.user_id);
                  return (
                    <div className="rounded-xl border border-slate-200 p-4" key={profile.user_id}>
                      <p className="text-base font-semibold text-slate-950">{profile.full_name || "-"}</p>
                      <p className="mt-1 text-sm text-slate-600">{profile.email_login}</p>
                      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                        <MobileMetric label="Trạng thái" value={profile.is_active ? "Đang hoạt động" : "Ngưng hoạt động"} />
                        <MobileMetric label="Công ty nhân sự" value={labelCompany(companies, profile.primary_company_id)} />
                        <MobileMetric label="Bộ phận nhân sự" value={labelDepartment(departments, profile.department_id)} />
                        <MobileMetric label="Phạm vi tài sản" value={hasAssetScope(profile.user_id) ? "Có" : "Không"} />
                      </div>
                      <div className="mt-3">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Quyền trong phần mềm</p>
                        <p className="mt-1 text-sm text-slate-700">{roleLabels.length > 0 ? roleLabels.join(", ") : "-"}</p>
                      </div>
                      <div className="mt-3">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Đội sửa chữa</p>
                        <p className="mt-1 text-sm text-slate-700">{teamLabels.length > 0 ? teamLabels.join(", ") : "-"}</p>
                      </div>
                      <div className="mt-4">
                        <Link className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700" href={`/admin/users/${profile.user_id}`}>
                          Mở hồ sơ
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </section>
    </section>
  );
}

function MobileMetric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-1 text-sm text-slate-900">{value}</p>
    </div>
  );
}
