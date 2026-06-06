"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";

import { useRoleOverride } from "@/components/layout/user-role-context";
import { QrScannerButton } from "@/components/shared/qr-scanner-button";
import { Field, Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { formatQty, Option, rowOptions } from "@/lib/vertical-slice/options";

type WarehouseRow = {
  company_id: string;
  department_id?: string | null;
  warehouse_purpose?: string | null;
  warehouse_code: string;
  warehouse_id: string;
  warehouse_name: string;
};

type LocationRow = {
  location_code: string;
  location_id: string;
  location_name: string;
  qr_code?: string | null;
  warehouse_id: string;
};

type ItemRow = {
  item_code: string;
  item_id: string;
  item_name: string;
  manage_method: "QUANTITY" | "SERIAL" | "SERVICE";
  purchase_nature_default?: string | null;
  requires_holder_tracking?: boolean | null;
  tracking_mode_default?: string | null;
};

type RepairPartRow = {
  item_id: string | null;
  location_id: string | null;
  notes?: string | null;
  qty_issued: number;
  qty_requested: number;
  qty_reserved: number;
  repair_id: string;
  repair_issue_id: string | null;
  repair_part_request_id: string;
  request_note?: string | null;
  status?: string | null;
  warehouse_id: string | null;
};

type RepairRow = {
  asset_id?: string | null;
  company_id: string;
  department_id?: string | null;
  repair_code: string;
  repair_id: string;
};

type SerialUnitRow = {
  item_id: string;
  location_id: string;
  qr_code: string;
  serial_no: string;
  serial_unit_id: string;
  status: string;
  warehouse_id: string;
};

type StockBalanceRow = {
  item_id: string;
  location_id: string;
  qty_available: number;
  qty_on_hand: number;
  stock_balance_id: string;
  warehouse_id: string;
};

type RepairIssueEventRow = {
  issued_at: string;
  issued_by: string | null;
  item_id: string;
  location_id: string;
  notes: string | null;
  qty_issued: number;
  receiver_name: string | null;
  repair_part_issue_event_id: string;
  repair_part_request_id: string;
  warehouse_id: string;
};

type PurchaseRequisitionLineReceiverRow = {
  receiver_label: string | null;
  source_repair_part_request_id: string | null;
};

type LoanRow = {
  borrower_name: string;
  expected_return_at: string | null;
  loaned_at: string;
  notes: string | null;
  purpose: string | null;
  status: string;
  tool_loan_code: string;
  tool_loan_id: string;
  warehouse_id: string;
};

type LoanLineRow = {
  item_id: string;
  qr_code: string;
  returned_at: string | null;
  serial_no: string | null;
  status: string;
  tool_loan_id: string;
  tool_loan_line_id: string;
};

type LoanForm = {
  borrower_name: string;
  expected_return_at: string;
  notes: string;
  purpose: string;
  qr_code: string;
  source_doc_type: string;
  warehouse_id: string;
};

type ReturnForm = {
  location_id: string;
  notes: string;
  qr_code: string;
  warehouse_id: string;
};

type RepairIssueDraftLine = {
  id: string;
  item_id: string;
  location_id: string;
  note: string;
  qty: string;
  repair_part_request_id: string;
  serial_unit_id: string;
  warehouse_id: string;
};

const loanStatuses: Record<string, string> = {
  ACTIVE: "Đang mượn",
  CANCELLED: "Đã hủy",
  COMPLETED: "Đã trả đủ",
  PARTIAL_RETURNED: "Trả một phần",
};

function FloatingNotice({ message, onClose, tone }: { message: string | null; onClose: () => void; tone: "error" | "success" }) {
  if (!message) return null;

  return (
    <div className="fixed inset-x-4 bottom-4 z-[80] mx-auto max-w-xl md:inset-x-auto md:right-6 md:top-6 md:bottom-auto">
      <div
        className={
          tone === "error"
            ? "flex items-start justify-between gap-4 border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 shadow-lg"
            : "flex items-start justify-between gap-4 border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 shadow-lg"
        }
      >
        <span className="leading-6">{message}</span>
        <button className="shrink-0 text-base leading-6 opacity-70 hover:opacity-100" onClick={onClose} type="button">
          Đóng
        </button>
      </div>
    </div>
  );
}

function dateLabel(value: string | null) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function itemName(item?: ItemRow) {
  return item ? item.item_name : "-";
}

function eligibleForLoan(item?: ItemRow) {
  if (!item) return false;
  return (
    item.manage_method !== "SERVICE" &&
    (item.manage_method === "SERIAL" ||
      item.tracking_mode_default === "UNIT_TRACKED" ||
      item.purchase_nature_default === "RECOVERABLE_TOOL" ||
      item.purchase_nature_default === "RETURNABLE_ASSET" ||
      Boolean(item.requires_holder_tracking))
  );
}

export function InventoryIssuePage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const searchParams = useSearchParams();
  const { actualScopeRows, effectiveRoles } = useRoleOverride();
  const [mode, setMode] = useState<"repair" | "loan">("repair");
  const [isCreatingRepairIssue, setIsCreatingRepairIssue] = useState(false);
  const [routePrefillApplied, setRoutePrefillApplied] = useState(false);
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [items, setItems] = useState<ItemRow[]>([]);
  const [repairs, setRepairs] = useState<RepairRow[]>([]);
  const [repairParts, setRepairParts] = useState<RepairPartRow[]>([]);
  const [serialUnits, setSerialUnits] = useState<SerialUnitRow[]>([]);
  const [stockBalances, setStockBalances] = useState<StockBalanceRow[]>([]);
  const [repairIssueEvents, setRepairIssueEvents] = useState<RepairIssueEventRow[]>([]);
  const [purchaseLineReceivers, setPurchaseLineReceivers] = useState<PurchaseRequisitionLineReceiverRow[]>([]);
  const [loans, setLoans] = useState<LoanRow[]>([]);
  const [loanLines, setLoanLines] = useState<LoanLineRow[]>([]);
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [selectedRepairId, setSelectedRepairId] = useState("");
  const [repairIssueLines, setRepairIssueLines] = useState<RepairIssueDraftLine[]>([]);
  const [repairReceiverName, setRepairReceiverName] = useState("");
  const [repairIssueNote, setRepairIssueNote] = useState("");
  const [isRepairConfirmOpen, setIsRepairConfirmOpen] = useState(false);
  const [loanForm, setLoanForm] = useState<LoanForm>({
    borrower_name: "",
    expected_return_at: "",
    notes: "",
    purpose: "",
    qr_code: "",
    source_doc_type: "",
    warehouse_id: "",
  });
  const [returnForm, setReturnForm] = useState<ReturnForm>({
    location_id: "",
    notes: "",
    qr_code: "",
    warehouse_id: "",
  });
  const [pendingQrCodes, setPendingQrCodes] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const scopedDepartmentIds = useMemo(() => {
    if (effectiveRoles.includes("ADMIN")) return null;
    const scopedRows = actualScopeRows.filter((row) => row.role_code === "WAREHOUSE_KEEPER");
    const departmentIds = Array.from(new Set(scopedRows.map((row) => row.department_id).filter(Boolean))) as string[];
    return departmentIds.length > 0 ? departmentIds : [];
  }, [actualScopeRows, effectiveRoles]);

  const scopedWarehouseIds = useMemo(() => {
    if (effectiveRoles.includes("ADMIN")) return null;
    const scopedRows = actualScopeRows.filter((row) => row.role_code === "WAREHOUSE_KEEPER");
    const warehouseIds = Array.from(new Set(scopedRows.map((row) => row.warehouse_id).filter(Boolean))) as string[];
    return warehouseIds.length > 0 ? warehouseIds : [];
  }, [actualScopeRows, effectiveRoles]);

  const visibleWarehouses = warehouses.filter(
    (warehouse) =>
      (!scopedWarehouseIds || scopedWarehouseIds.includes(warehouse.warehouse_id)) &&
      (!scopedDepartmentIds || !warehouse.department_id || scopedDepartmentIds.includes(warehouse.department_id)),
  );
  const warehouseOptions = rowOptions(visibleWarehouses, "warehouse_id", ["warehouse_code", "warehouse_name"]);
  const itemById = new Map(items.map((item) => [item.item_id, item]));
  const repairById = new Map(repairs.map((repair) => [repair.repair_id, repair]));
  const warehouseById = new Map(warehouses.map((warehouse) => [warehouse.warehouse_id, warehouse]));
  const visibleWarehouseIds = new Set(visibleWarehouses.map((warehouse) => warehouse.warehouse_id));
  const hasRepairPartsWarehouseScope = visibleWarehouses.some((warehouse) => warehouse.warehouse_purpose === "REPAIR_PARTS");
  const locationOptions = (warehouseId: string) =>
    rowOptions(locations.filter((location) => location.warehouse_id === warehouseId && visibleWarehouseIds.has(location.warehouse_id)), "location_id", ["location_code", "location_name"]);

  function repairMatchesWarehouseKeeperScope(repair?: RepairRow) {
    if (!repair) return false;
    if (effectiveRoles.includes("ADMIN")) return true;
    if (hasRepairPartsWarehouseScope) return true;
    if (!scopedDepartmentIds) return true;
    return Boolean(repair.department_id && scopedDepartmentIds.includes(String(repair.department_id)));
  }

  const visibleRepairParts = repairParts.filter((part) => {
    const remaining = Number(part.qty_requested || 0) - Number(part.qty_issued || 0);
    const repair = repairById.get(part.repair_id);
    if (remaining <= 0 || !part.item_id || !repair) return false;
    return repairMatchesWarehouseKeeperScope(repair);
  });

  const availableLoanSerials = serialUnits.filter((unit) => {
    const item = itemById.get(unit.item_id);
    return unit.status === "IN_STOCK" && eligibleForLoan(item) && visibleWarehouses.some((warehouse) => warehouse.warehouse_id === unit.warehouse_id);
  });
  const repairOptions = rowOptions(
    repairs.filter((repair) => visibleRepairParts.some((part) => part.repair_id === repair.repair_id)),
    "repair_id",
    ["repair_code"],
  );
  const selectedRepairParts = visibleRepairParts.filter((part) => part.repair_id === selectedRepairId);
  const purchaseReceiverByRepairPartId = new Map(
    purchaseLineReceivers
      .filter((line) => line.source_repair_part_request_id && line.receiver_label)
      .map((line) => [String(line.source_repair_part_request_id), String(line.receiver_label)]),
  );
  const selectedRepairPartOptions: Option[] = selectedRepairParts
    .filter((part) => part.item_id)
    .map((part) => {
      const item = part.item_id ? itemById.get(part.item_id) : undefined;
      const remaining = Number(part.qty_requested || 0) - Number(part.qty_issued || 0);
      return {
        label: `${itemName(item)} · cần ${formatQty(remaining)}`,
        value: part.repair_part_request_id,
      };
    });
  const myRepairIssueEvents = repairIssueEvents.filter((event) => !currentUserId || event.issued_by === currentUserId);

  async function loadData() {
    setIsLoading(true);
    setErrorMessage(null);

    const [userResult, warehouseResult, locationResult, itemResult, repairPartResult, repairResult, serialResult, stockResult, repairIssueEventResult, purchaseLineReceiverResult, loanResult, loanLineResult] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from("warehouses").select("*").eq("is_active", true).order("warehouse_code"),
      supabase.from("locations").select("*").eq("is_active", true).order("location_code"),
      supabase.from("item_master").select("*").eq("is_active", true).order("item_name"),
      supabase.from("repair_part_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("repair_requests").select("repair_id, repair_code, company_id, asset_id, department_id").order("reported_at", { ascending: false }),
      supabase.from("serial_units").select("*").order("created_at", { ascending: false }),
      supabase.from("stock_balances").select("stock_balance_id, item_id, warehouse_id, location_id, qty_on_hand, qty_available").order("created_at", { ascending: false }),
      supabase.from("repair_part_issue_events").select("*").order("issued_at", { ascending: false }).limit(80),
      supabase.from("purchase_requisition_lines").select("source_repair_part_request_id, receiver_label").not("source_repair_part_request_id", "is", null),
      supabase.from("warehouse_tool_loans").select("*").order("loaned_at", { ascending: false }).limit(80),
      supabase.from("warehouse_tool_loan_lines").select("*").order("created_at", { ascending: false }),
    ]);

    const baseError = warehouseResult.error ?? locationResult.error ?? itemResult.error ?? repairPartResult.error ?? repairResult.error ?? serialResult.error ?? stockResult.error ?? repairIssueEventResult.error;
    if (baseError) {
      setErrorMessage(baseError.message);
      setIsLoading(false);
      return;
    }

    const warehouseRows = (warehouseResult.data ?? []) as WarehouseRow[];
    const defaultWarehouse = warehouseRows.find(
      (warehouse) =>
        (!scopedWarehouseIds || scopedWarehouseIds.includes(warehouse.warehouse_id)) &&
        (!scopedDepartmentIds || !warehouse.department_id || scopedDepartmentIds.includes(warehouse.department_id)),
    );

    setWarehouses(warehouseRows);
    setLocations((locationResult.data ?? []) as LocationRow[]);
    setItems((itemResult.data ?? []) as ItemRow[]);
    setRepairParts((repairPartResult.data ?? []) as RepairPartRow[]);
    setRepairs((repairResult.data ?? []) as RepairRow[]);
    setSerialUnits((serialResult.data ?? []) as SerialUnitRow[]);
    setStockBalances((stockResult.data ?? []) as StockBalanceRow[]);
    setRepairIssueEvents((repairIssueEventResult.data ?? []) as RepairIssueEventRow[]);
    if (!purchaseLineReceiverResult.error) {
      setPurchaseLineReceivers((purchaseLineReceiverResult.data ?? []) as PurchaseRequisitionLineReceiverRow[]);
    }
    setCurrentUserId(userResult.data.user?.id ?? null);

    if (!loanResult.error) {
    setLoans((loanResult.data ?? []) as LoanRow[]);
    }
    if (!loanLineResult.error) {
      setLoanLines((loanLineResult.data ?? []) as LoanLineRow[]);
    }
    setLoanForm((current) => ({ ...current, warehouse_id: current.warehouse_id || defaultWarehouse?.warehouse_id || "" }));
    setReturnForm((current) => ({ ...current, warehouse_id: current.warehouse_id || defaultWarehouse?.warehouse_id || "" }));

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

  function repairPartByRequestId(partRequestId: string) {
    return visibleRepairParts.find((part) => part.repair_part_request_id === partRequestId);
  }

  function itemRequiresUnitQr(item?: ItemRow) {
    return Boolean(item && item.manage_method !== "QUANTITY");
  }

  function availableBalancesForItem(itemId: string) {
    return stockBalances.filter(
      (balance) =>
        balance.item_id === itemId &&
        Number(balance.qty_available || 0) > 0 &&
        visibleWarehouses.some((warehouse) => warehouse.warehouse_id === balance.warehouse_id),
    );
  }

  function locationsForLine(itemId: string, warehouseId: string) {
    const locationIds = new Set(
      availableBalancesForItem(itemId)
        .filter((balance) => !warehouseId || balance.warehouse_id === warehouseId)
        .map((balance) => balance.location_id),
    );
    return locations
      .filter((location) => locationIds.has(location.location_id))
      .map((location) => {
        const warehouse = warehouseById.get(location.warehouse_id);
        return { label: `${warehouse?.warehouse_code ?? "KHO"} / ${location.location_code} - ${location.location_name}`, value: location.location_id };
      });
  }

  function balanceForLine(line: RepairIssueDraftLine) {
    return stockBalances.find(
      (balance) => balance.item_id === line.item_id && balance.warehouse_id === line.warehouse_id && balance.location_id === line.location_id,
    );
  }

  function remainingForPart(part?: RepairPartRow) {
    if (!part) return 0;
    return Math.max(Number(part.qty_requested || 0) - Number(part.qty_issued || 0), 0);
  }

  function scannedSerialForLine(line: RepairIssueDraftLine) {
    if (!line.serial_unit_id) return undefined;
    return serialUnits.find((unit) => unit.serial_unit_id === line.serial_unit_id);
  }

  function makeRepairLine(part: RepairPartRow, patch?: Partial<RepairIssueDraftLine>): RepairIssueDraftLine {
    const itemId = part.item_id ?? "";
    const item = itemById.get(itemId);
    const balances = itemId ? availableBalancesForItem(itemId) : [];
    const preferredBalance = balances.length === 1 ? balances[0] : undefined;
    const partWarehouseAllowed = Boolean(part.warehouse_id && visibleWarehouseIds.has(part.warehouse_id));
    const warehouseId = preferredBalance?.warehouse_id ?? (partWarehouseAllowed ? part.warehouse_id ?? "" : "");
    const partLocationAllowed = Boolean(part.location_id && locations.some((location) => location.location_id === part.location_id && location.warehouse_id === warehouseId));
    const locationId = preferredBalance?.location_id ?? (partLocationAllowed ? part.location_id ?? "" : "");
    return {
      id: crypto.randomUUID(),
      item_id: itemId,
      location_id: locationId,
      note: "",
      qty: itemRequiresUnitQr(item) ? "1" : String(Math.min(remainingForPart(part), Number(preferredBalance?.qty_available ?? remainingForPart(part)) || remainingForPart(part))),
      repair_part_request_id: part.repair_part_request_id,
      serial_unit_id: "",
      warehouse_id: warehouseId,
      ...patch,
    };
  }

  useEffect(() => {
    if (routePrefillApplied) return;

    const routeMode = searchParams.get("mode");
    const routeRepairId = searchParams.get("repair_id") ?? "";
    const routePartRequestId = searchParams.get("part_request_id") ?? "";

    if (routeMode === "loan") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMode("loan");
      setRoutePrefillApplied(true);
      return;
    }

    if (routeMode && routeMode !== "repair") return;
    if (!routeRepairId && !routePartRequestId) return;

    const requestedPart = routePartRequestId ? visibleRepairParts.find((part) => part.repair_part_request_id === routePartRequestId) : undefined;
    const nextRepairId = routeRepairId || requestedPart?.repair_id || "";
    if (!nextRepairId) return;

    const nextParts = visibleRepairParts.filter((part) => part.repair_id === nextRepairId);
    if (nextParts.length === 0) return;

    setMode("repair");
    setIsCreatingRepairIssue(true);
    setSelectedRepairId(nextRepairId);
    const receiverLabel = nextParts.map((part) => purchaseReceiverByRepairPartId.get(part.repair_part_request_id)).find(Boolean);
    setRepairReceiverName(receiverLabel ?? "");

    if (requestedPart && requestedPart.repair_id === nextRepairId) {
      setRepairIssueLines([makeRepairLine(requestedPart)]);
    } else {
      setRepairIssueLines([]);
    }

    setRoutePrefillApplied(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routePrefillApplied, searchParams, visibleRepairParts]);

  function addRepairIssueLine(partRequestId?: string) {
    const part = partRequestId ? repairPartByRequestId(partRequestId) : selectedRepairParts[0];
    if (!part) {
      setErrorMessage("Vui lòng chọn phiếu sửa chữa có vật tư cần xuất.");
      return;
    }
    setRepairIssueLines((current) => [...current, makeRepairLine(part)]);
    setErrorMessage(null);
  }

  function updateRepairIssueLine(lineId: string, patch: Partial<RepairIssueDraftLine>) {
    setRepairIssueLines((current) => current.map((line) => (line.id === lineId ? { ...line, ...patch } : line)));
  }

  function removeRepairIssueLine(lineId: string) {
    setRepairIssueLines((current) => current.filter((line) => line.id !== lineId));
  }

  function changeRepairLinePart(lineId: string, partRequestId: string) {
    const part = repairPartByRequestId(partRequestId);
    if (!part) return;
    setRepairIssueLines((current) => current.map((line) => (line.id === lineId ? makeRepairLine(part, { id: line.id, note: line.note }) : line)));
  }

  function scanRepairQr(lineId: string, qrCode: string) {
    const normalizedQr = qrCode.trim();
    if (!normalizedQr) return;

    const currentLine = repairIssueLines.find((line) => line.id === lineId);

    const serial = serialUnits.find((unit) => unit.qr_code === normalizedQr);
    if (serial) {
      const part = selectedRepairParts.find((row) => row.item_id === serial.item_id);
      const item = itemById.get(serial.item_id);
      if (!part) {
        setErrorMessage("QR này không thuộc vật tư của phiếu sửa chữa đang chọn.");
        return;
      }
      if (!itemRequiresUnitQr(item)) {
        setErrorMessage("QR này là tem đơn vị, nhưng mặt hàng đang đi theo luồng số lượng. Hãy chọn vật tư và nhập SL.");
        return;
      }
      if (serial.status !== "IN_STOCK") {
        setErrorMessage("Tem QR này không còn tồn kho hoặc đã được xuất.");
        return;
      }
      if (!visibleWarehouses.some((warehouse) => warehouse.warehouse_id === serial.warehouse_id)) {
        setErrorMessage("Tem QR này không thuộc kho được phép thao tác.");
        return;
      }
      updateRepairIssueLine(lineId, {
        item_id: serial.item_id,
        location_id: serial.location_id,
        qty: "1",
        repair_part_request_id: part.repair_part_request_id,
        serial_unit_id: serial.serial_unit_id,
        warehouse_id: serial.warehouse_id,
      });
      setErrorMessage(null);
      return;
    }

    const scannedLocation = locations.find((location) => location.qr_code === normalizedQr || location.location_code === normalizedQr);
    if (scannedLocation) {
      if (!visibleWarehouses.some((warehouse) => warehouse.warehouse_id === scannedLocation.warehouse_id)) {
        setErrorMessage("Kệ/kho scan không thuộc phạm vi thủ kho được phép thao tác.");
        return;
      }
      if (currentLine?.item_id) {
        const balance = stockBalances.find(
          (row) =>
            row.item_id === currentLine.item_id &&
            row.warehouse_id === scannedLocation.warehouse_id &&
            row.location_id === scannedLocation.location_id &&
            Number(row.qty_available || 0) > 0,
        );
        if (!balance) {
          setErrorMessage("Vật tư đang chọn không còn tồn ở kệ vừa scan.");
          return;
        }
      }
      updateRepairIssueLine(lineId, {
        location_id: scannedLocation.location_id,
        warehouse_id: scannedLocation.warehouse_id,
      });
      setErrorMessage(null);
      return;
    }

    const item = items.find((row) => row.item_code === normalizedQr || row.item_id === normalizedQr);
    if (!item) {
      setErrorMessage("Không tìm thấy QR/mã vật tư trong hệ thống.");
      return;
    }
    const part = selectedRepairParts.find((row) => row.item_id === item.item_id);
    if (!part) {
      setErrorMessage("Vật tư scan không thuộc phiếu sửa chữa đang chọn.");
      return;
    }
    const nextLine = makeRepairLine(part, { id: lineId });
    updateRepairIssueLine(lineId, nextLine);
    setErrorMessage(null);
  }

  function validateRepairIssueLines() {
    if (!selectedRepairId) return "Vui lòng chọn phiếu sửa chữa.";
    if (repairIssueLines.length === 0) return "Vui lòng thêm ít nhất một dòng vật tư.";

    for (const line of repairIssueLines) {
      const part = repairPartByRequestId(line.repair_part_request_id);
      const item = itemById.get(line.item_id);
      if (!part || !item) return "Có dòng vật tư chưa hợp lệ.";
      if (itemRequiresUnitQr(item)) {
        if (!line.serial_unit_id) return `${item.item_name} bắt buộc scan/chọn tem QR.`;
        const serial = serialUnits.find((unit) => unit.serial_unit_id === line.serial_unit_id);
        if (!serial || serial.status !== "IN_STOCK") return `${item.item_name} không còn tồn kho.`;
        if (!visibleWarehouses.some((warehouse) => warehouse.warehouse_id === serial.warehouse_id)) return `${item.item_name} không thuộc kho được phép xuất.`;
      } else {
        const qty = Number(line.qty || 0);
        const balance = balanceForLine(line);
        if (!line.warehouse_id || !line.location_id) return `${item.item_name} cần chọn kho/kệ xuất.`;
        if (!visibleWarehouseIds.has(line.warehouse_id)) return `${item.item_name} không thuộc kho được phép xuất.`;
        if (qty <= 0) return `${item.item_name} cần nhập SL xuất lớn hơn 0.`;
        if (qty > remainingForPart(part)) return `${item.item_name} vượt SL còn cần xuất.`;
        if (!balance || Number(balance.qty_available || 0) <= 0) return `${item.item_name} không còn tồn tại kệ đã chọn.`;
        if (qty > Number(balance.qty_available || 0)) return `${item.item_name} vượt tồn khả dụng tại kệ đã chọn.`;
      }
    }

    return null;
  }

  async function confirmRepairIssue() {
    const validationMessage = validateRepairIssueLines();
    if (validationMessage) {
      setErrorMessage(validationMessage);
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    for (const line of repairIssueLines) {
      const item = itemById.get(line.item_id);
      const result = itemRequiresUnitQr(item)
        ? await supabase.rpc("issue_repair_tracked_unit", {
            p_notes: line.note || repairIssueNote || null,
            p_receiver_name: repairReceiverName || null,
            p_repair_part_request_id: line.repair_part_request_id,
            p_serial_unit_id: line.serial_unit_id,
          })
        : await supabase.rpc("issue_repair_stock_flexible", {
            p_location_id: line.location_id,
            p_notes: line.note || repairIssueNote || null,
            p_qty: Number(line.qty || 0),
            p_receiver_name: repairReceiverName || null,
            p_repair_part_request_id: line.repair_part_request_id,
            p_warehouse_id: line.warehouse_id,
          });
      if (result.error) {
        setIsSaving(false);
        setErrorMessage(result.error.message);
        await loadData();
        return;
      }
    }

    setIsSaving(false);
    setIsRepairConfirmOpen(false);
    setRepairIssueLines([]);
    setRepairReceiverName("");
    setRepairIssueNote("");
    setIsCreatingRepairIssue(false);
    setSuccessMessage("Đã xuất vật tư sửa chữa.");
    await loadData();
  }

  function addPendingQr() {
    const qr = loanForm.qr_code.trim();
    if (!qr) return;
    const unit = availableLoanSerials.find((row) => row.qr_code === qr);
    if (!unit) {
      setErrorMessage("Tem QR không tồn tại, không ở trạng thái trong kho, hoặc không thuộc kho được phép cho mượn.");
      return;
    }
    if (loanForm.warehouse_id && unit.warehouse_id !== loanForm.warehouse_id) {
      setErrorMessage("Tem QR không thuộc kho đang chọn.");
      return;
    }
    setPendingQrCodes((current) => Array.from(new Set([...current, qr])));
    setLoanForm((current) => ({ ...current, qr_code: "" }));
    setErrorMessage(null);
  }

  async function createLoan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!loanForm.warehouse_id || !loanForm.borrower_name.trim()) {
      setErrorMessage("Vui lòng chọn kho và nhập người mượn.");
      return;
    }
    if (pendingQrCodes.length === 0) {
      setErrorMessage("Vui lòng thêm ít nhất một tem QR/serial để xuất mượn.");
      return;
    }

    setIsSaving(true);
    const { data: loanId, error: createError } = await supabase.rpc("create_warehouse_tool_loan", {
      p_borrower_department_id: null,
      p_borrower_name: loanForm.borrower_name.trim(),
      p_borrower_user_id: null,
      p_expected_return_at: loanForm.expected_return_at ? new Date(loanForm.expected_return_at).toISOString() : null,
      p_notes: loanForm.notes || null,
      p_purpose: loanForm.purpose || null,
      p_source_doc_id: null,
      p_source_doc_type: loanForm.source_doc_type || null,
      p_warehouse_id: loanForm.warehouse_id,
    });

    if (createError || !loanId) {
      setIsSaving(false);
      setErrorMessage(createError?.message || "Không tạo được phiếu mượn.");
      return;
    }

    for (const qrCode of pendingQrCodes) {
      const { error } = await supabase.rpc("add_warehouse_tool_loan_line_by_qr", {
        p_notes: loanForm.notes || null,
        p_qr_code: qrCode,
        p_tool_loan_id: loanId,
      });
      if (error) {
        setIsSaving(false);
        setErrorMessage(error.message);
        await loadData();
        return;
      }
    }

    setIsSaving(false);
    setPendingQrCodes([]);
    setLoanForm((current) => ({ ...current, borrower_name: "", expected_return_at: "", notes: "", purpose: "", qr_code: "", source_doc_type: "" }));
    setSuccessMessage("Đã xuất cho mượn.");
    await loadData();
  }

  async function returnLoanByQr(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    if (!returnForm.qr_code.trim()) {
      setErrorMessage("Vui lòng nhập hoặc scan QR cần nhận trả.");
      return;
    }
    setIsSaving(true);
    const { error } = await supabase.rpc("return_warehouse_tool_loan_line_by_qr", {
      p_qr_code: returnForm.qr_code.trim(),
      p_return_condition_note: returnForm.notes || null,
      p_return_location_id: returnForm.location_id || null,
    });
    setIsSaving(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setReturnForm((current) => ({ ...current, notes: "", qr_code: "" }));
    setSuccessMessage("Đã nhận trả công cụ.");
    await loadData();
  }

  return (
    <section className="space-y-6">
      <FloatingNotice
        message={errorMessage ?? successMessage}
        onClose={() => {
          setErrorMessage(null);
          setSuccessMessage(null);
        }}
        tone={errorMessage ? "error" : "success"}
      />

      <div>
        <p className="text-sm font-medium text-teal-700">Kho</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-950">Xuất kho nội bộ</h1>
      </div>

      <Notice message={errorMessage} tone="error" />
      <Notice message={successMessage} tone="success" />

      <div className="flex flex-wrap gap-6 border-b border-slate-200">
        {[
          ["repair", "Xuất sửa chữa"],
          ["loan", "Xuất cho mượn"],
        ].map(([value, label]) => (
          <button
            className={`border-b-2 px-0 pb-3 text-base font-semibold ${mode === value ? "border-[#1f6680] text-[#145f74]" : "border-transparent text-slate-500"}`}
            key={value}
            onClick={() => {
              setMode(value as "repair" | "loan");
              setErrorMessage(null);
            }}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "repair" ? (
        <section className="space-y-5">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <h2 className="text-xl font-bold text-slate-950">{isCreatingRepairIssue ? "Tạo phiếu xuất sửa chữa" : "Phiếu xuất sửa chữa của tôi"}</h2>
            <button
              className="bg-[#1f6680] px-4 py-3 text-sm font-bold text-white"
              onClick={() => {
                setIsCreatingRepairIssue((current) => !current);
                setErrorMessage(null);
              }}
              type="button"
            >
              {isCreatingRepairIssue ? "Danh sách" : "+ Thêm"}
            </button>
          </div>

          {!isCreatingRepairIssue ? (
            isLoading ? (
              <p className="text-slate-500">Đang tải...</p>
            ) : myRepairIssueEvents.length === 0 ? (
              <p className="text-slate-500">Chưa có phiếu xuất sửa chữa do bạn thao tác.</p>
            ) : (
              <div className="divide-y divide-slate-200">
                <div className="hidden bg-slate-50 px-4 py-3 text-xs font-bold uppercase tracking-[0.18em] text-slate-500 md:grid md:grid-cols-[1fr_1.4fr_0.7fr_1fr_1fr]">
                  <span>Ngày xuất</span>
                  <span>Vật tư</span>
                  <span>SL xuất</span>
                  <span>Kho/kệ</span>
                  <span>Người nhận</span>
                </div>
                {myRepairIssueEvents.map((event) => {
                  const item = itemById.get(event.item_id);
                  const warehouse = warehouseById.get(event.warehouse_id);
                  const location = locations.find((row) => row.location_id === event.location_id);
                  return (
                    <article className="px-1 py-4 md:grid md:grid-cols-[1fr_1.4fr_0.7fr_1fr_1fr] md:gap-3 md:px-4" key={event.repair_part_issue_event_id}>
                      <div className="space-y-2 md:hidden">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className="font-bold text-slate-950">{itemName(item)}</p>
                            <p className="mt-1 text-sm text-slate-500">{warehouse?.warehouse_name ?? "-"}{location ? ` / ${location.location_name}` : ""}</p>
                          </div>
                          <p className="text-right text-lg font-bold text-slate-950">{formatQty(event.qty_issued)}</p>
                        </div>
                        <div className="flex items-center justify-between gap-3 text-sm text-slate-500">
                          <span>{dateLabel(event.issued_at)}</span>
                          <span>{event.receiver_name || "-"}</span>
                        </div>
                      </div>
                      <p className="hidden font-semibold text-slate-950 md:block">{dateLabel(event.issued_at)}</p>
                      <p className="hidden text-slate-700 md:block">{itemName(item)}</p>
                      <p className="hidden font-bold text-slate-950 md:block">{formatQty(event.qty_issued)}</p>
                      <p className="hidden text-slate-600 md:block">{warehouse?.warehouse_name ?? "-"}{location ? ` / ${location.location_name}` : ""}</p>
                      <p className="hidden text-slate-600 md:block">{event.receiver_name || "-"}</p>
                    </article>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-6">
              <div className="grid gap-4 border-b border-slate-200 pb-5 md:grid-cols-[1.1fr_1fr_1fr]">
                <Field label="Phiếu sửa chữa">
                  <Select
                    onChange={(value) => {
                      setSelectedRepairId(value);
                      setRepairIssueLines([]);
                      const nextParts = visibleRepairParts.filter((part) => part.repair_id === value);
                      const receiverLabel = nextParts.map((part) => purchaseReceiverByRepairPartId.get(part.repair_part_request_id)).find(Boolean);
                      setRepairReceiverName(receiverLabel ?? "");
                    }}
                    options={repairOptions}
                    value={selectedRepairId}
                  />
                </Field>
                <Field label="Người nhận thực tế">
                  <input className={controlClass} onChange={(event) => setRepairReceiverName(event.target.value)} value={repairReceiverName} />
                </Field>
                <Field label="Ghi chú">
                  <input className={controlClass} onChange={(event) => setRepairIssueNote(event.target.value)} value={repairIssueNote} />
                </Field>
              </div>

              {selectedRepairId ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-lg font-bold text-slate-950">Vật tư xuất</h3>
                    <span className="text-sm font-medium text-slate-500">{repairIssueLines.length} dòng</span>
                  </div>

                  {repairIssueLines.length === 0 ? (
                    <p className="text-slate-500">Chưa có dòng xuất. Bấm thêm dòng hoặc scan/chọn vật tư.</p>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      <div className="hidden bg-slate-50 px-4 py-3 text-xs font-bold uppercase tracking-[0.18em] text-slate-500 md:grid md:grid-cols-[1.4fr_0.5fr_1fr_0.55fr_0.35fr] md:gap-4">
                        <span>Vật tư</span>
                        <span className="text-center">SL xuất</span>
                        <span>Kho/kệ</span>
                        <span className="text-center">Scan</span>
                        <span></span>
                      </div>
                      {repairIssueLines.map((line, index) => {
                        const part = repairPartByRequestId(line.repair_part_request_id);
                        const item = itemById.get(line.item_id);
                        const tracked = itemRequiresUnitQr(item);
                        const balance = balanceForLine(line);
                        const locationList = line.item_id ? locationsForLine(line.item_id, line.warehouse_id) : [];
                        const scannedSerial = scannedSerialForLine(line);
                        return (
                          <div className="space-y-2 border-t border-slate-200 py-3 first:border-t-0 md:grid md:grid-cols-[1.4fr_0.5fr_1fr_0.55fr_0.35fr] md:items-center md:gap-4 md:space-y-0 md:border-t-0 md:px-4 md:py-4" key={line.id}>
                            <div className="space-y-2 md:space-y-2">
                              <div className="flex items-center justify-between gap-3">
                                <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400 md:hidden">Dòng {index + 1}</p>
                                <button className="text-sm font-semibold text-rose-600 md:hidden" onClick={() => removeRepairIssueLine(line.id)} type="button">Xóa</button>
                              </div>
                              <div>
                                <Select onChange={(value) => changeRepairLinePart(line.id, value)} options={selectedRepairPartOptions} value={line.repair_part_request_id} />
                                {scannedSerial ? (
                                  <div className="mt-1.5 text-xs leading-5 text-slate-500 md:pr-2">
                                    <span>Tem </span>
                                    <span className="font-medium text-slate-700">{scannedSerial.qr_code}</span>
                                    {scannedSerial.serial_no ? <span className="text-slate-500"> · Serial {scannedSerial.serial_no}</span> : null}
                                  </div>
                                ) : null}
                              </div>
                            </div>

                            {tracked ? (
                              <div className="grid grid-cols-[1fr_auto] items-center gap-3 md:block">
                                <div className="flex items-baseline gap-2 border-b border-slate-200 py-1.5 md:block md:border-b-0 md:py-0">
                                  <span className="text-sm text-slate-500 md:hidden">SL xuất</span>
                                  <p className="ml-2 text-base font-semibold text-slate-950 md:ml-0 md:min-w-0 md:py-3 md:text-center md:text-base">1</p>
                                </div>
                                <div className="md:hidden">
                                  <QrScannerButton
                                    buttonClassName="flex h-10 w-12 items-center justify-center bg-[#1f6680] text-white"
                                    label={<ScanIcon />}
                                    onScan={(value) => scanRepairQr(line.id, value)}
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="grid grid-cols-[1fr_auto] items-center gap-3 md:block">
                                <div className="flex items-baseline gap-2 border-b border-slate-200 py-1.5 md:block md:border-b-0 md:py-0">
                                  <span className="text-sm text-slate-500 md:hidden">SL xuất</span>
                                  <input
                                    className="ml-2 w-20 border-0 bg-transparent px-0 py-0 text-base font-semibold text-slate-950 outline-none focus:border-teal-700 md:ml-0 md:w-full md:py-3 md:text-center md:text-sm md:font-normal md:text-slate-900"
                                    min="0.0001"
                                    onChange={(event) => updateRepairIssueLine(line.id, { qty: event.target.value })}
                                    step="0.0001"
                                    type="number"
                                    value={line.qty}
                                  />
                                </div>
                                <div className="md:hidden">
                                  <QrScannerButton
                                    buttonClassName="flex h-10 w-12 items-center justify-center bg-[#1f6680] text-white"
                                    label={<ScanIcon />}
                                    onScan={(value) => scanRepairQr(line.id, value)}
                                  />
                                </div>
                              </div>
                            )}

                            <div>
                              {locationList.length > 0 ? (
                                <Select
                                  disabled={tracked}
                                  onChange={(value) => {
                                    const nextLocation = locations.find((row) => row.location_id === value);
                                    updateRepairIssueLine(line.id, { location_id: value, warehouse_id: nextLocation?.warehouse_id ?? line.warehouse_id });
                                  }}
                                  options={locationList}
                                  value={line.location_id}
                                />
                              ) : (
                                <div className="border-b border-slate-200 py-3 text-sm font-medium text-amber-700">Không có tồn trong kho được phép</div>
                              )}
                            </div>

                            <div className="hidden md:block">
                              <QrScannerButton
                                buttonClassName="mx-auto flex h-10 w-12 items-center justify-center bg-[#1f6680] text-white"
                                label={<ScanIcon />}
                                onScan={(value) => scanRepairQr(line.id, value)}
                              />
                            </div>

                            <div className="flex items-center justify-end">
                              <button className="hidden text-sm font-semibold text-rose-600 md:block" onClick={() => removeRepairIssueLine(line.id)} type="button">Xóa</button>
                            </div>

                            {!tracked ? (
                              <div className="text-sm text-slate-500 md:hidden">
                                <span className="md:col-start-3">
                                  Tồn: {formatQty(Number(balance?.qty_available ?? 0))} · Còn cần: {formatQty(remainingForPart(part))}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-between gap-3 border-t border-slate-200 pt-5">
                    <button
                      className="border border-[#1f6680] px-5 py-3 text-sm font-bold text-[#1f6680]"
                      onClick={() => addRepairIssueLine()}
                      type="button"
                    >
                      + Thêm dòng
                    </button>
                    <button
                      className="bg-[#1f6680] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
                      disabled={repairIssueLines.length === 0}
                      onClick={() => {
                        const validationMessage = validateRepairIssueLines();
                        if (validationMessage) {
                          setErrorMessage(validationMessage);
                          return;
                        }
                        setIsRepairConfirmOpen(true);
                      }}
                      type="button"
                    >
                      Xem lại & xác nhận
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-slate-500">Chọn phiếu sửa chữa để bắt đầu xuất vật tư.</p>
              )}
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-8">
          <form className="space-y-5" onSubmit={createLoan}>
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <h2 className="text-xl font-bold text-slate-950">Tạo phiếu mượn</h2>
              <span className="text-sm font-medium text-slate-500">{pendingQrCodes.length} tem đã chọn</span>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Kho xuất">
                <Select onChange={(value) => setLoanForm((current) => ({ ...current, warehouse_id: value }))} options={warehouseOptions} value={loanForm.warehouse_id} />
              </Field>
              <Field label="Người mượn">
                <input className={controlClass} onChange={(event) => setLoanForm((current) => ({ ...current, borrower_name: event.target.value }))} value={loanForm.borrower_name} />
              </Field>
              <Field label="Hẹn trả">
                <input className={controlClass} onChange={(event) => setLoanForm((current) => ({ ...current, expected_return_at: event.target.value }))} type="datetime-local" value={loanForm.expected_return_at} />
              </Field>
              <Field label="Chứng từ liên quan">
                <input className={controlClass} onChange={(event) => setLoanForm((current) => ({ ...current, source_doc_type: event.target.value.toUpperCase() }))} placeholder="VD: ASSET_USE, REPAIR..." value={loanForm.source_doc_type} />
              </Field>
              <div className="md:col-span-2">
                <Field label="Mục đích">
                  <input className={controlClass} onChange={(event) => setLoanForm((current) => ({ ...current, purpose: event.target.value }))} value={loanForm.purpose} />
                </Field>
              </div>
            </div>

            <div className="grid gap-4 border-t border-slate-200 pt-5 md:grid-cols-[1fr_auto_auto]">
              <Field label="Tem QR/serial">
                <input
                  className={controlClass}
                  onChange={(event) => setLoanForm((current) => ({ ...current, qr_code: event.target.value }))}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addPendingQr();
                    }
                  }}
                  placeholder="Scan hoặc nhập mã QR"
                  value={loanForm.qr_code}
                />
              </Field>
              <div className="flex items-end">
                <QrScannerButton buttonClassName="border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700" label="Scan" onScan={(value) => setLoanForm((current) => ({ ...current, qr_code: value }))} />
              </div>
              <div className="flex items-end">
                <button className="border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700" onClick={addPendingQr} type="button">Thêm tem</button>
              </div>
            </div>

            {pendingQrCodes.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {pendingQrCodes.map((qrCode) => {
                  const unit = serialUnits.find((row) => row.qr_code === qrCode);
                  return (
                    <button
                      className="border border-slate-200 px-3 py-2 text-left text-sm font-semibold text-slate-700"
                      key={qrCode}
                      onClick={() => setPendingQrCodes((current) => current.filter((value) => value !== qrCode))}
                      type="button"
                    >
                      {itemName(unit ? itemById.get(unit.item_id) : undefined)} · {qrCode}
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="flex justify-end">
              <button className="bg-[#1f6680] px-5 py-3 text-sm font-bold text-white disabled:opacity-50" disabled={isSaving} type="submit">
                Xuất cho mượn
              </button>
            </div>
          </form>

          <form className="space-y-5 border-t border-slate-200 pt-6" onSubmit={returnLoanByQr}>
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-xl font-bold text-slate-950">Nhận trả</h2>
            </div>
            <div className="grid gap-4 md:grid-cols-[1fr_1fr_auto_auto]">
              <Field label="QR nhận trả">
                <input className={controlClass} onChange={(event) => setReturnForm((current) => ({ ...current, qr_code: event.target.value }))} value={returnForm.qr_code} />
              </Field>
              <Field label="Vị trí trả">
                <Select onChange={(value) => setReturnForm((current) => ({ ...current, location_id: value }))} options={locationOptions(returnForm.warehouse_id || loanForm.warehouse_id)} value={returnForm.location_id} />
              </Field>
              <div className="flex items-end">
                <QrScannerButton buttonClassName="border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700" label="Scan" onScan={(value) => setReturnForm((current) => ({ ...current, qr_code: value }))} />
              </div>
              <div className="flex items-end">
                <button className="bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50" disabled={isSaving} type="submit">
                  Nhận trả
                </button>
              </div>
            </div>
          </form>

          <section className="space-y-4 border-t border-slate-200 pt-6">
            <h2 className="text-xl font-bold text-slate-950">Phiếu mượn gần đây</h2>
            <div className="divide-y divide-slate-200">
              {loans.length === 0 ? (
                <p className="py-4 text-slate-500">Chưa có phiếu mượn.</p>
              ) : (
                loans.map((loan) => {
                  const lines = loanLines.filter((line) => line.tool_loan_id === loan.tool_loan_id);
                  const openCount = lines.filter((line) => line.status === "ON_LOAN").length;
                  const expanded = expandedLoanId === loan.tool_loan_id;
                  return (
                    <article className="py-4" key={loan.tool_loan_id}>
                      <button
                        className="grid w-full gap-3 text-left md:grid-cols-[1fr_1fr_0.6fr_0.6fr_0.6fr]"
                        onClick={() => setExpandedLoanId(expanded ? null : loan.tool_loan_id)}
                        type="button"
                      >
                        <div>
                          <p className="font-bold text-slate-950">{loan.tool_loan_code}</p>
                          <p className="mt-1 text-sm text-slate-500">{loan.borrower_name}</p>
                        </div>
                        <p className="text-slate-700">{warehouseById.get(loan.warehouse_id)?.warehouse_name ?? "-"}</p>
                        <Metric label="Đang mượn" value={String(openCount)} />
                        <Metric label="Tổng tem" value={String(lines.length)} />
                        <Metric label="Trạng thái" value={loanStatuses[loan.status] ?? loan.status} />
                      </button>
                      {expanded ? (
                        <div className="mt-4 border-l border-slate-200 pl-5">
                          <p className="text-sm text-slate-500">Ngày mượn: {dateLabel(loan.loaned_at)} · Hẹn trả: {dateLabel(loan.expected_return_at)}</p>
                          <div className="mt-3 divide-y divide-slate-100">
                            {lines.map((line) => (
                              <div className="grid gap-2 py-3 text-sm md:grid-cols-[1.4fr_1fr_0.6fr]" key={line.tool_loan_line_id}>
                                <p className="font-semibold text-slate-950">{itemName(itemById.get(line.item_id))}</p>
                                <p className="text-slate-600">{line.qr_code}</p>
                                <p className="font-semibold text-slate-700">{line.status === "ON_LOAN" ? "Đang mượn" : "Đã trả"}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </section>
      )}

      {isRepairConfirmOpen ? (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-950/40 p-0 md:items-center md:justify-center md:p-6">
          <div className="flex max-h-[92vh] w-full flex-col bg-white shadow-xl md:max-w-4xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 p-5 md:p-6">
              <div>
                <h2 className="text-xl font-bold text-slate-950 md:text-2xl">Xác nhận xuất sửa chữa</h2>
                <p className="mt-2 text-sm text-slate-500 md:text-base">{repairById.get(selectedRepairId)?.repair_code ?? "-"} · Người nhận: {repairReceiverName || "-"}</p>
              </div>
              <button className="text-sm font-bold text-slate-500" onClick={() => setIsRepairConfirmOpen(false)} type="button">Đóng</button>
            </div>

            <div className="min-h-0 flex-1 overflow-auto px-5 md:px-6">
              <div className="hidden bg-slate-50 px-4 py-3 text-xs font-bold uppercase tracking-[0.18em] text-slate-500 md:grid md:grid-cols-[1.5fr_0.45fr_1fr_1fr] md:gap-4">
                <span>Vật tư</span>
                <span className="text-center">SL xuất</span>
                <span>Kho/kệ</span>
                <span>QR/serial</span>
              </div>
              <div className="divide-y divide-slate-200">
              {repairIssueLines.map((line, index) => {
                const item = itemById.get(line.item_id);
                const location = locations.find((row) => row.location_id === line.location_id);
                const serial = scannedSerialForLine(line);
                const qtyLabel = itemRequiresUnitQr(item) ? "1" : formatQty(Number(line.qty || 0));
                return (
                  <div className="py-4 md:grid md:grid-cols-[1.5fr_0.45fr_1fr_1fr] md:items-start md:gap-4 md:px-4" key={line.id}>
                    <div>
                      <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-slate-400 md:hidden">Dòng {index + 1}</p>
                      <div className="flex items-start justify-between gap-3 md:block">
                        <p className="min-w-0 text-base font-semibold text-slate-950 md:font-bold">{itemName(item)}</p>
                        <span className="shrink-0 text-sm text-slate-700 md:hidden">x {qtyLabel}</span>
                      </div>
                      {line.note ? <p className="mt-1 text-sm text-slate-500">{line.note}</p> : null}
                    </div>
                    <div className="hidden text-sm md:mt-0 md:block md:text-center">
                      <p className="text-slate-700 md:text-base">{qtyLabel}</p>
                    </div>
                    <div className="mt-2 text-sm md:mt-0 md:block">
                      <p className="text-slate-600">{warehouseById.get(line.warehouse_id)?.warehouse_name ?? "-"} / {location?.location_name ?? "-"}</p>
                    </div>
                    <div className="mt-2 text-sm md:mt-0 md:block">
                      <p className="break-all text-slate-600">{serial?.qr_code ?? "-"}</p>
                      {serial?.serial_no ? <p className="text-xs text-slate-500">Serial {serial.serial_no}</p> : null}
                    </div>
                  </div>
                );
              })}
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-200 p-5 md:p-6">
              <button className="border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700 md:px-5" onClick={() => setIsRepairConfirmOpen(false)} type="button">
                Quay lại sửa
              </button>
              <button className="bg-[#1f6680] px-4 py-3 text-sm font-bold text-white disabled:opacity-50 md:px-5" disabled={isSaving} onClick={() => void confirmRepairIssue()} type="button">
                Xác nhận xuất
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function Metric({ label, tone, value }: { label: string; tone?: "warn"; value: string }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">{label}</p>
      <p className={`mt-1 text-base font-bold ${tone === "warn" ? "text-amber-700" : "text-slate-950"}`}>{value}</p>
    </div>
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
