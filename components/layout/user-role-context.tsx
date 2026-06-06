"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

const ALL_ROLE_CODES = [
  "ADMIN",
  "ASSET_MANAGER",
  "ASSET_ACCOUNTANT",
  "REPAIR_COORDINATOR",
  "REPAIR_TECH",
  "WAREHOUSE_KEEPER",
  "PURCHASE_STAFF",
  "PURCHASE_RUNNER",
  "ACCOUNTING",
  "SALES_STAFF",
] as const;

const GLOBAL_SCOPE_ROLE_CODES = ["ADMIN", "PURCHASE_STAFF", "PURCHASE_RUNNER", "REPAIR_COORDINATOR", "REPAIR_TECH"] as const;
const DEPRECATED_ROLE_CODE_MAP: Record<string, string> = {
  MANAGER_ASSET: "ASSET_MANAGER",
  PURCHASING: "PURCHASE_STAFF",
  SALES: "SALES_STAFF",
};

function normalizeRoleCode(roleCode: string) {
  return DEPRECATED_ROLE_CODE_MAP[roleCode] ?? roleCode;
}

type DepartmentScopeRow = {
  department_code: string;
  department_id: string;
  department_name: string;
};

type WarehouseScopeRow = {
  department_id: string | null;
  warehouse_code: string;
  warehouse_id: string;
  warehouse_name: string;
};

type UserRoleDomainScopeRow = {
  department_id: string | null;
  is_active: boolean;
  is_global_scope: boolean;
  role_code: string;
  scope_id: string;
  warehouse_id: string | null;
};

type RoleOverrideContextValue = {
  availableDepartments: DepartmentScopeRow[];
  availableWarehouses: WarehouseScopeRow[];
  actualRoles: string[];
  actualScopeRows: UserRoleDomainScopeRow[];
  canImpersonate: boolean;
  clearRoleOverride: () => void;
  clearScopeOverride: () => void;
  effectiveDepartmentIds: string[] | null;
  effectiveRoles: string[];
  effectiveWarehouseIds: string[] | null;
  scopeOverrideDepartmentId: string | null;
  scopeOverrideWarehouseId: string | null;
  roleOverride: string | null;
  setScopeOverrideDepartmentId: (departmentId: string | null) => void;
  setScopeOverrideWarehouseId: (warehouseId: string | null) => void;
  setRoleOverride: (roleCode: string | null) => void;
  userRoles: string[];
};

const UserRoleContext = createContext<RoleOverrideContextValue>({
  availableDepartments: [],
  availableWarehouses: [],
  actualRoles: [],
  actualScopeRows: [],
  canImpersonate: false,
  clearRoleOverride: () => {},
  clearScopeOverride: () => {},
  effectiveDepartmentIds: null,
  effectiveRoles: [],
  effectiveWarehouseIds: null,
  scopeOverrideDepartmentId: null,
  scopeOverrideWarehouseId: null,
  roleOverride: null,
  setScopeOverrideDepartmentId: () => {},
  setScopeOverrideWarehouseId: () => {},
  setRoleOverride: () => {},
  userRoles: [],
});

function storageKeyForUser(userEmail?: string) {
  return `codex-role-override:${userEmail ?? "anonymous"}`;
}

function departmentStorageKeyForUser(userEmail?: string) {
  return `codex-scope-department-override:${userEmail ?? "anonymous"}`;
}

function warehouseStorageKeyForUser(userEmail?: string) {
  return `codex-scope-warehouse-override:${userEmail ?? "anonymous"}`;
}

export function UserRoleProvider({
  children,
  userId,
  userEmail,
  userRoles,
}: Readonly<{
  children: React.ReactNode;
  userId?: string;
  userEmail?: string;
  userRoles: string[];
}>) {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const actualRoles = useMemo(() => Array.from(new Set(userRoles.filter(Boolean).map((roleCode) => normalizeRoleCode(roleCode)))), [userRoles]);
  const canImpersonate = actualRoles.includes("ADMIN");
  const [roleOverride, setRoleOverrideState] = useState<string | null>(null);
  const [scopeOverrideDepartmentId, setScopeOverrideDepartmentIdState] = useState<string | null>(null);
  const [scopeOverrideWarehouseId, setScopeOverrideWarehouseIdState] = useState<string | null>(null);
  const [availableDepartments, setAvailableDepartments] = useState<DepartmentScopeRow[]>([]);
  const [availableWarehouses, setAvailableWarehouses] = useState<WarehouseScopeRow[]>([]);
  const [actualScopeRows, setActualScopeRows] = useState<UserRoleDomainScopeRow[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    queueMicrotask(() => {
      const storedValue = window.localStorage.getItem(storageKeyForUser(userEmail));
      const storedDepartmentId = window.localStorage.getItem(departmentStorageKeyForUser(userEmail));
      const storedWarehouseId = window.localStorage.getItem(warehouseStorageKeyForUser(userEmail));
      setRoleOverrideState(ALL_ROLE_CODES.includes(storedValue as (typeof ALL_ROLE_CODES)[number]) ? storedValue : null);
      setScopeOverrideDepartmentIdState(storedDepartmentId || null);
      setScopeOverrideWarehouseIdState(storedWarehouseId || null);
    });
  }, [userEmail]);

  useEffect(() => {
    if (!userId) return;

    let isCancelled = false;

    async function loadScopeRuntime() {
      const [departmentResult, warehouseResult, scopeResult] = await Promise.all([
        supabase.from("departments").select("department_id, department_code, department_name").eq("is_active", true).order("department_code"),
        supabase.from("warehouses").select("warehouse_id, warehouse_code, warehouse_name, department_id").eq("is_active", true).order("warehouse_code"),
        supabase
          .from("user_role_domain_scopes")
          .select("scope_id, role_code, department_id, warehouse_id, is_global_scope, is_active")
          .eq("user_id", userId)
          .eq("is_active", true),
      ]);

      if (isCancelled) return;

      if (!departmentResult.error) {
        setAvailableDepartments((departmentResult.data ?? []) as DepartmentScopeRow[]);
      }

      if (!warehouseResult.error) {
        setAvailableWarehouses((warehouseResult.data ?? []) as WarehouseScopeRow[]);
      }

      if (!scopeResult.error) {
        setActualScopeRows(
          ((scopeResult.data ?? []) as UserRoleDomainScopeRow[]).map((row) => ({
            ...row,
            role_code: normalizeRoleCode(row.role_code),
          })),
        );
      } else if (!scopeResult.error?.message?.includes("user_role_domain_scopes")) {
        setActualScopeRows([]);
      }
    }

    loadScopeRuntime().catch(() => {
      if (!isCancelled) {
        setActualScopeRows([]);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [supabase, userId]);

  const setRoleOverride = useCallback((roleCode: string | null) => {
    const nextValue = canImpersonate && roleCode && ALL_ROLE_CODES.includes(roleCode as (typeof ALL_ROLE_CODES)[number]) ? roleCode : null;
    setRoleOverrideState(nextValue);
    if (typeof window !== "undefined") {
      const storageKey = storageKeyForUser(userEmail);
      if (nextValue) window.localStorage.setItem(storageKey, nextValue);
      else window.localStorage.removeItem(storageKey);
    }
  }, [canImpersonate, userEmail]);

  const setScopeOverrideDepartmentId = useCallback((departmentId: string | null) => {
    const nextValue = departmentId || null;
    setScopeOverrideDepartmentIdState(nextValue);
    setScopeOverrideWarehouseIdState(null);
    if (typeof window !== "undefined") {
      const storageKey = departmentStorageKeyForUser(userEmail);
      const warehouseStorageKey = warehouseStorageKeyForUser(userEmail);
      if (nextValue) window.localStorage.setItem(storageKey, nextValue);
      else window.localStorage.removeItem(storageKey);
      window.localStorage.removeItem(warehouseStorageKey);
    }
  }, [userEmail]);

  const setScopeOverrideWarehouseId = useCallback((warehouseId: string | null) => {
    const nextValue = warehouseId || null;
    setScopeOverrideWarehouseIdState(nextValue);
    if (typeof window !== "undefined") {
      const storageKey = warehouseStorageKeyForUser(userEmail);
      if (nextValue) window.localStorage.setItem(storageKey, nextValue);
      else window.localStorage.removeItem(storageKey);
    }
  }, [userEmail]);

  const effectiveRoles = useMemo(() => {
    if (!canImpersonate || !roleOverride) return actualRoles;
    return [roleOverride];
  }, [actualRoles, canImpersonate, roleOverride]);

  useEffect(() => {
    if (!canImpersonate || !roleOverride) return;
    if ((GLOBAL_SCOPE_ROLE_CODES as readonly string[]).includes(roleOverride)) return;
    if (scopeOverrideDepartmentId) return;
    if (availableDepartments.length === 0) return;

    queueMicrotask(() => {
      setScopeOverrideDepartmentId(availableDepartments[0]?.department_id ?? null);
    });
  }, [availableDepartments, canImpersonate, roleOverride, scopeOverrideDepartmentId, setScopeOverrideDepartmentId]);

  useEffect(() => {
    if (!scopeOverrideWarehouseId) return;
    const pickedWarehouse = availableWarehouses.find((warehouse) => warehouse.warehouse_id === scopeOverrideWarehouseId);
    if (!pickedWarehouse) {
      queueMicrotask(() => {
        setScopeOverrideWarehouseId(null);
      });
      return;
    }
    if (scopeOverrideDepartmentId && pickedWarehouse.department_id !== scopeOverrideDepartmentId) {
      queueMicrotask(() => {
        setScopeOverrideWarehouseId(null);
      });
    }
  }, [availableWarehouses, scopeOverrideDepartmentId, scopeOverrideWarehouseId, setScopeOverrideWarehouseId]);

  const effectiveDepartmentIds = useMemo(() => {
    if (canImpersonate && roleOverride) {
      if (scopeOverrideWarehouseId) {
        const pickedWarehouse = availableWarehouses.find((warehouse) => warehouse.warehouse_id === scopeOverrideWarehouseId);
        const departmentId = pickedWarehouse?.department_id ?? scopeOverrideDepartmentId;
        return departmentId ? [departmentId] : null;
      }
      if (scopeOverrideDepartmentId) {
        return [scopeOverrideDepartmentId];
      }
      return null;
    }

    if (effectiveRoles.some((roleCode) => (GLOBAL_SCOPE_ROLE_CODES as readonly string[]).includes(roleCode))) {
      return null;
    }

    const scopedRows = actualScopeRows.filter((row) => effectiveRoles.includes(row.role_code));
    if (scopedRows.some((row) => row.is_global_scope)) {
      return null;
    }

    const departmentIds = Array.from(new Set(scopedRows.map((row) => row.department_id).filter(Boolean))) as string[];
    return departmentIds.length > 0 ? departmentIds : null;
  }, [actualScopeRows, availableWarehouses, canImpersonate, effectiveRoles, roleOverride, scopeOverrideDepartmentId, scopeOverrideWarehouseId]);

  const effectiveWarehouseIds = useMemo(() => {
    if (canImpersonate && roleOverride) {
      if (scopeOverrideWarehouseId) {
        return [scopeOverrideWarehouseId];
      }
      return null;
    }

    if (effectiveRoles.some((roleCode) => (GLOBAL_SCOPE_ROLE_CODES as readonly string[]).includes(roleCode))) {
      return null;
    }

    const scopedRows = actualScopeRows.filter((row) => effectiveRoles.includes(row.role_code));
    if (scopedRows.some((row) => row.is_global_scope)) {
      return null;
    }

    const warehouseIds = Array.from(new Set(scopedRows.map((row) => row.warehouse_id).filter(Boolean))) as string[];
    return warehouseIds.length > 0 ? warehouseIds : null;
  }, [actualScopeRows, canImpersonate, effectiveRoles, roleOverride, scopeOverrideWarehouseId]);

  const value = useMemo<RoleOverrideContextValue>(
    () => ({
      availableDepartments,
      availableWarehouses,
      actualRoles,
      actualScopeRows,
      canImpersonate,
      clearRoleOverride: () => setRoleOverride(null),
      clearScopeOverride: () => {
        setScopeOverrideDepartmentId(null);
        setScopeOverrideWarehouseId(null);
      },
      effectiveDepartmentIds,
      effectiveRoles,
      effectiveWarehouseIds,
      scopeOverrideDepartmentId,
      scopeOverrideWarehouseId,
      roleOverride,
      setScopeOverrideDepartmentId,
      setScopeOverrideWarehouseId,
      setRoleOverride,
      userRoles: effectiveRoles,
    }),
    [
      actualRoles,
      actualScopeRows,
      availableDepartments,
      availableWarehouses,
      canImpersonate,
      effectiveDepartmentIds,
      effectiveRoles,
      effectiveWarehouseIds,
      roleOverride,
      scopeOverrideDepartmentId,
      scopeOverrideWarehouseId,
      setRoleOverride,
      setScopeOverrideDepartmentId,
      setScopeOverrideWarehouseId,
    ],
  );

  return <UserRoleContext.Provider value={value}>{children}</UserRoleContext.Provider>;
}

export function useUserRoles() {
  return useContext(UserRoleContext).userRoles;
}

export function useRoleOverride() {
  return useContext(UserRoleContext);
}
