"use client";

import { useState } from "react";
import { DashboardSidebar } from "@/components/layout/dashboard-sidebar";
import { LogoutButton } from "@/components/layout/logout-button";
import { UserRoleProvider, useRoleOverride } from "@/components/layout/user-role-context";

type DashboardShellProps = {
  children: React.ReactNode;
  userEmail?: string;
  userId?: string;
  userRoles?: string[];
};

export function DashboardShell({ children, userEmail, userId, userRoles = [] }: DashboardShellProps) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  return (
    <UserRoleProvider userEmail={userEmail} userId={userId} userRoles={userRoles}>
      <div className="min-h-screen bg-slate-50 md:flex">
        {isSidebarOpen ? <div className="fixed inset-0 z-30 bg-slate-950/30 md:hidden" onClick={() => setIsSidebarOpen(false)} /> : null}
        <DashboardSidebar
          isOpen={isSidebarOpen}
          onToggle={() => setIsSidebarOpen((current) => !current)}
        />
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 border-b border-slate-200 bg-white px-5 py-3 md:px-8 lg:px-10">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <button
                  aria-label={isSidebarOpen ? "Đóng menu" : "Mở menu"}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-lg font-semibold text-slate-700 hover:bg-slate-50"
                  onClick={() => setIsSidebarOpen((current) => !current)}
                  type="button"
                >
                  ≡
                </button>
                <HeaderRolePanel userEmail={userEmail} />
              </div>
              <LogoutButton />
            </div>
          </header>

          <main className="w-full px-5 py-6 md:px-8 lg:px-10">{children}</main>
        </div>
      </div>
    </UserRoleProvider>
  );
}

function HeaderRolePanel({ userEmail }: { userEmail?: string }) {
  const {
    actualRoles,
    availableDepartments,
    availableWarehouses,
    canImpersonate,
    clearScopeOverride,
    roleOverride,
    scopeOverrideDepartmentId,
    scopeOverrideWarehouseId,
    setRoleOverride,
    setScopeOverrideDepartmentId,
    setScopeOverrideWarehouseId,
    userRoles,
  } = useRoleOverride();
  const filteredWarehouses = availableWarehouses.filter((warehouse) => !scopeOverrideDepartmentId || warehouse.department_id === scopeOverrideDepartmentId);

  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-500">Workspace</p>
      <p className="text-sm font-semibold text-slate-950">{userEmail ?? "Supabase user"}</p>
      <p className="mt-1 text-xs text-slate-500">{userRoles.length > 0 ? `Role: ${userRoles.join(", ")}` : "Chưa gán role"}</p>
      {canImpersonate ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none"
            onChange={(event) => {
              const nextRole = event.target.value;
              if (nextRole === "__actual__") {
                setRoleOverride(null);
                clearScopeOverride();
                return;
              }
              setRoleOverride(nextRole);
            }}
            value={roleOverride ?? "__actual__"}
          >
            <option value="__actual__">Role thật ({actualRoles.join(", ") || "Chưa gán"})</option>
            {actualRoles.includes("ADMIN")
              ? [
                  "ASSET_MANAGER",
                  "ASSET_ACCOUNTANT",
                  "REPAIR_COORDINATOR",
                  "REPAIR_TECH",
                  "WAREHOUSE_KEEPER",
                  "PURCHASE_STAFF",
                  "PURCHASE_RUNNER",
                  "ACCOUNTING",
                  "SALES_STAFF",
                  "ADMIN",
                ].map((roleCode) => (
                  <option key={roleCode} value={roleCode}>
                    Giả lập {roleCode}
                  </option>
                ))
              : null}
          </select>
          {roleOverride ? (
            <>
              <select
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none"
                onChange={(event) => setScopeOverrideDepartmentId(event.target.value || null)}
                value={scopeOverrideDepartmentId ?? ""}
              >
                <option value="">Lĩnh vực: tất cả</option>
                {availableDepartments.map((department) => (
                  <option key={department.department_id} value={department.department_id}>
                    {department.department_code} - {department.department_name}
                  </option>
                ))}
              </select>
              <select
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none"
                onChange={(event) => setScopeOverrideWarehouseId(event.target.value || null)}
                value={scopeOverrideWarehouseId ?? ""}
              >
                <option value="">Kho: tất cả</option>
                {filteredWarehouses.map((warehouse) => (
                  <option key={warehouse.warehouse_id} value={warehouse.warehouse_id}>
                    {warehouse.warehouse_code} - {warehouse.warehouse_name}
                  </option>
                ))}
              </select>
            </>
          ) : null}
          {roleOverride ? <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">Đang giả lập {roleOverride}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
