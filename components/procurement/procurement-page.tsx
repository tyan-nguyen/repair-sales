"use client";

import Image from "next/image";
import Link from "next/link";
import { ChangeEvent, FormEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";

import { useRoleOverride } from "@/components/layout/user-role-context";
import { QrScannerButton } from "@/components/shared/qr-scanner-button";
import { Button } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/page-header";
import { DataTableShell, SectionShell } from "@/components/ui/section-shell";
import { StatusBadge } from "@/components/ui/status-badge";
import { Field, MenuAction, MenuFlyout, Notice, Select, controlClass } from "@/components/vertical-slice/basic-controls";
import { canonicalizeManualItemName, findManualItemSuggestions, isManualItemNameAllowed, normalizeManualItemInput } from "@/lib/items/manual-item-match";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { formatMoney, formatQty, Option } from "@/lib/vertical-slice/options";

type UserRoleRow = { role_code: string; user_id?: string };

type CompanyRow = {
  company_code: string;
  company_id: string;
  company_name: string;
};

type DepartmentRow = {
  company_id: string;
  department_code: string;
  department_id: string;
  department_name: string;
  is_active: boolean;
};

type ItemRow = {
  allow_qr_print: boolean;
  allow_identity_pool?: boolean;
  accounting_treatment_default?: AccountingTreatment | null;
  can_use_for_repair: boolean;
  identity_mode_default?: "QR" | "SERIAL" | "QR_AND_SERIAL" | null;
  is_active: boolean;
  item_code: string;
  item_id: string;
  item_name: string;
  manage_method: "QUANTITY" | "SERIAL" | "SERVICE";
  min_stock_qty: number;
  primary_uom_id?: string | null;
  purchase_nature_default?: PurchaseNature | null;
  reorder_qty: number;
  requires_holder_tracking?: boolean;
  requires_receiver_binding?: boolean;
  tracking_mode_default?: TrackingMode | null;
};

type UomRow = {
  uom_code: string;
  uom_id: string;
  uom_name: string;
};

const fallbackUoms: UomRow[] = [
  { uom_code: "CON", uom_id: "__fallback_con__", uom_name: "Con" },
  { uom_code: "CAI", uom_id: "__fallback_cai__", uom_name: "Cái" },
  { uom_code: "BO", uom_id: "__fallback_bo__", uom_name: "Bộ" },
  { uom_code: "CHIEC", uom_id: "__fallback_chiec__", uom_name: "Chiếc" },
  { uom_code: "KG", uom_id: "__fallback_kg__", uom_name: "Kg" },
  { uom_code: "TAN", uom_id: "__fallback_tan__", uom_name: "Tấn" },
  { uom_code: "MET", uom_id: "__fallback_met__", uom_name: "Mét" },
  { uom_code: "MET_VUONG", uom_id: "__fallback_m2__", uom_name: "Mét vuông" },
  { uom_code: "MET_KHOI", uom_id: "__fallback_m3__", uom_name: "Mét khối" },
  { uom_code: "LIT", uom_id: "__fallback_lit__", uom_name: "Lít" },
  { uom_code: "CHAI", uom_id: "__fallback_chai__", uom_name: "Chai" },
  { uom_code: "THUNG", uom_id: "__fallback_thung__", uom_name: "Thùng" },
  { uom_code: "BAO", uom_id: "__fallback_bao__", uom_name: "Bao" },
  { uom_code: "CUON", uom_id: "__fallback_cuon__", uom_name: "Cuộn" },
  { uom_code: "CAP", uom_id: "__fallback_cap__", uom_name: "Cặp" },
  { uom_code: "DOI", uom_id: "__fallback_doi__", uom_name: "Đôi" },
  { uom_code: "GIO", uom_id: "__fallback_gio__", uom_name: "Giờ" },
  { uom_code: "NGAY", uom_id: "__fallback_ngay__", uom_name: "Ngày" },
];

const preferredUomOrder = ["Con", "Cái", "Bộ", "Kg", "Mét", "Lít"];

type VendorRow = {
  is_active: boolean;
  vendor_code: string;
  vendor_id: string;
  vendor_name: string;
};

type WarehouseRow = {
  company_id: string;
  department_id?: string | null;
  is_active: boolean;
  warehouse_purpose?: "NORMAL_MATERIALS" | "REPAIR_PARTS" | null;
  warehouse_code: string;
  warehouse_id: string;
  warehouse_name: string;
};

type LocationRow = {
  is_active: boolean;
  location_code: string;
  location_id: string;
  location_name: string;
  qr_code: string | null;
  warehouse_id: string;
};

type StockBalanceRow = {
  item_id: string;
  location_id: string;
  qty_available: number;
  qty_on_hand: number;
  warehouse_id: string;
};

type RepairPartRequestRow = {
  item_id: string | null;
  manual_item_name?: string | null;
  normalized_requested_name?: string | null;
  notes: string | null;
  pending_catalog_match?: boolean | null;
  qty_issued: number;
  qty_requested: number;
  repair_issue_id: string | null;
  repair_part_request_id: string;
  repair_id: string;
};

type RepairRequestRow = {
  asset: RepairAssetRow[] | null;
  asset_id: string | null;
  company_id: string;
  repair_code: string;
  repair_id: string;
  reported_at: string;
  symptoms: string;
};

type RepairAssetRow = {
  asset_code: string;
  asset_id: string;
  asset_name: string;
  department_id?: string | null;
  plate_no: string | null;
};

type RepairIssueRow = {
  issue_seq: number;
  repair_issue_id: string;
  title: string;
};

type PurchaseRequisitionRow = {
  company_id: string;
  created_by?: string | null;
  created_at: string;
  notes: string | null;
  purchase_requisition_id: string;
  requisition_code: string;
  assigned_purchase_staff_user_id?: string | null;
  requested_department_id?: string | null;
  source_type: "MANUAL" | "MIN_STOCK" | "REPAIR_DEMAND";
  status: "DRAFT" | "SUBMITTED" | "ORDERING" | "PARTIAL_RECEIVED" | "COMPLETED" | "CANCELLED";
  submitted_at?: string | null;
  submitted_by?: string | null;
  target_warehouse_id?: string | null;
};

type PurchaseRequisitionLineRow = {
  accounting_treatment_final?: AccountingTreatment | null;
  accounting_treatment_suggested?: AccountingTreatment | null;
  delivery_mode_final?: DeliveryMode | null;
  delivery_mode_requested?: DeliveryMode | null;
  item_id: string | null;
  manual_item_description?: string | null;
  manual_item_name?: string | null;
  normalization_note?: string | null;
  normalization_status?: NormalizationStatus | null;
  normalized_at?: string | null;
  normalized_by?: string | null;
  normalized_item_id?: string | null;
  notes: string | null;
  ordered_qty: number;
  finalised_at?: string | null;
  finalised_by_purchase_staff?: string | null;
  preferred_vendor_id: string | null;
  purchase_nature_final?: PurchaseNature | null;
  purchase_nature_suggested?: PurchaseNature | null;
  purchase_requisition_id: string;
  purchase_requisition_line_id: string;
  received_qty: number;
  receiver_label?: string | null;
  receiver_ref_id?: string | null;
  receiver_ref_type?: string | null;
  requested_by_role_code?: string | null;
  requested_by_user_id?: string | null;
  requested_for_department_id?: string | null;
  requested_qty: number;
  requires_identity_binding?: boolean | null;
  requires_return?: boolean | null;
  source_repair_part_request_id: string | null;
  source_type: "MANUAL" | "MIN_STOCK" | "REPAIR_DEMAND";
  tracking_mode_final?: TrackingMode | null;
  tracking_mode_suggested?: TrackingMode | null;
};

type PurchaseNature = "CONSUMABLE" | "SPARE_PART" | "RECOVERABLE_TOOL" | "RETURNABLE_ASSET";
type TrackingMode = "QTY" | "UNIT_TRACKED";
type IdentityMode = "QR" | "SERIAL" | "QR_AND_SERIAL";
type DeliveryMode = "TO_WAREHOUSE" | "DIRECT_TO_SITE" | "HANDOVER_DIRECT";
type DirectDeliveryAfterUse = "USE_NOW" | "LOAN_HANDOVER";
type DirectDeliveryStatus = "PENDING" | "DELIVERED_USE" | "ON_LOAN" | "HANDED_OVER" | "RETURNED";
type AccountingTreatment = "EXPENSE_NOW" | "SPARE_PART_INVENTORY" | "RECOVERABLE_TOOL" | "FIXED_ASSET";
type NormalizationStatus = "UNMAPPED" | "MAPPED_TO_EXISTING" | "CREATED_AS_NEW_ITEM";

type DeliveryReceiptRow = {
  company_id: string;
  created_at: string;
  created_by: string | null;
  delivered_at: string | null;
  delivery_mode: DeliveryMode;
  delivery_receipt_code: string;
  notes: string | null;
  purchase_order_id?: string | null;
  purchase_delivery_receipt_id: string;
  purchase_requisition_id: string;
  receiver_confirmation_note: string | null;
  receiver_confirmed_by_name: string | null;
  receiver_label: string | null;
  receiver_ref_id: string | null;
  receiver_ref_type: string | null;
  received_at: string | null;
  received_by: string | null;
  reconciled_at: string | null;
  reconciled_by: string | null;
  runner_user_id: string | null;
  status: "DRAFT" | "IN_TRANSIT" | "DELIVERED" | "RECEIVED" | "RECONCILED" | "CANCELLED";
  vendor_id: string | null;
};

type DeliveryReceiptLineRow = {
  after_delivery_action?: DirectDeliveryAfterUse | null;
  delivery_mode?: DeliveryMode | null;
  direct_delivery_status?: DirectDeliveryStatus | null;
  expected_return_at?: string | null;
  item_id: string;
  note: string | null;
  location_id: string | null;
  purchase_delivery_receipt_id: string;
  purchase_delivery_receipt_line_id: string;
  purchase_requisition_line_id: string;
  qty_received: number;
  qty_sent: number;
  receiver_department_id?: string | null;
  receiver_name?: string | null;
  unit_cost: number;
  warehouse_id: string | null;
};

type DeliveryReceiptDocumentRow = {
  created_at: string;
  document_type: string;
  file_name: string;
  file_url: string;
  purchase_delivery_receipt_document_id: string;
  purchase_delivery_receipt_id: string;
  uploaded_by: string | null;
};

type UserProfileRow = {
  email_login: string | null;
  full_name: string | null;
  user_id: string;
};

type LineFlowDraft = {
  accounting: AccountingTreatment;
  delivery: DeliveryMode;
  nature: PurchaseNature;
  receiverLabel: string;
  tracking: TrackingMode;
};

type DeliveryRunnerLineDraft = {
  afterDeliveryAction: DirectDeliveryAfterUse;
  activationRows: Array<{
    direct_delivery_qr_pool_id: string | null;
    id: string;
    qr_code: string;
    serial_no: string;
  }>;
  directQty: string;
  expectedReturnAt: string;
  include: boolean;
  note: string;
  receiverDepartmentId: string;
  receiverName: string;
  qtySent: string;
};

type OrderQtyDraft = {
  qtyToOrder: string;
};

type PurchaseOrderRow = {
  company_id: string;
  completed_at: string | null;
  created_at?: string | null;
  notes: string | null;
  purchase_order_code: string;
  purchase_order_id: string;
  purchase_requisition_id: string | null;
  status: "DRAFT" | "ORDERED" | "PARTIAL_RECEIVED" | "RECEIVING_DONE" | "COMPLETED" | "CANCELLED";
  vendor_id: string | null;
};

type PurchaseOrderLineRow = {
  actual_unit_price: number;
  estimated_unit_price: number;
  item_id: string;
  notes: string | null;
  purchase_order_id: string;
  purchase_order_line_id: string;
  purchase_requisition_line_id: string | null;
  qty_ordered: number;
  qty_received: number;
};

type PurchaseReceiptSource = "DIRECT_SUPPLIER" | "RUNNER_DELIVERY";

type PurchaseReceiptRow = {
  notes?: string | null;
  purchase_order_id: string;
  purchase_receipt_code: string;
  purchase_receipt_id: string;
  receipt_source_type?: PurchaseReceiptSource | null;
  receipt_batch_no: number;
  received_at?: string | null;
  received_by?: string | null;
  reconciled_at?: string | null;
  reconciled_by?: string | null;
  status: "OPEN" | "COMPLETED" | "CANCELLED";
  vendor_invoice_no?: string | null;
};

type PurchaseReceiptLineRow = {
  created_at?: string;
  item_id: string;
  location_id: string;
  note?: string | null;
  purchase_order_line_id: string;
  purchase_receipt_id: string;
  purchase_receipt_line_id: string;
  qty_received: number;
  qr_print_requested: boolean;
  unit_cost: number;
  warehouse_id: string;
};

type SerialUnitRow = {
  item_id: string;
  location_id: string;
  purchase_receipt_line_id: string | null;
  qr_code: string;
  serial_no: string | null;
  serial_unit_id: string;
  status: "IN_STOCK" | "RESERVED_REPAIR" | "ISSUED_REPAIR" | "SOLD" | "INSTALLED" | "SCRAPPED";
  warehouse_id: string;
};

type DirectDeliveryQrPoolRow = {
  company_id: string;
  direct_delivery_qr_pool_id: string;
  item_id: string | null;
  print_count?: number | null;
  printed_at?: string | null;
  printed_by?: string | null;
  qr_code: string;
  status: "AVAILABLE" | "ACTIVATED" | "USED" | "CANCELLED";
};

type DirectDeliveryActivationRow = {
  direct_delivery_activation_id: string;
  direct_delivery_qr_pool_id: string | null;
  item_id: string;
  purchase_delivery_receipt_line_id: string;
  qr_code: string;
  serial_no: string | null;
};

type DirectDeliveryConfirmationRow = {
  after_delivery_action: DirectDeliveryAfterUse;
  confirmed_at: string;
  confirmed_by: string | null;
  confirmed_qty: number;
  direct_delivery_status: DirectDeliveryStatus;
  expected_return_at: string | null;
  item_id: string;
  notes: string | null;
  purchase_delivery_direct_confirmation_id: string;
  purchase_delivery_receipt_line_id: string;
  purchase_requisition_line_id: string;
  qr_code: string | null;
  receiver_department_id: string | null;
  receiver_name: string | null;
  serial_no: string | null;
};

type PurchaseDeliveryDirectConfirmationRow = DirectDeliveryConfirmationRow;

type PurchaseReceiptDocumentRow = {
  created_at: string;
  document_type: string;
  file_name: string;
  file_url: string;
  purchase_receipt_document_id: string;
  purchase_receipt_id: string;
  uploaded_by: string | null;
};

type PurchaseOrderVendorReconcileEntry = {
  billQty?: number;
  discrepancyNote?: string;
  discrepancyReason?: ReconcileDiscrepancyReason | "";
  lineAmount?: number;
  unitPrice?: number;
};

function buildVendorItemReconcileKey(groupKey: string, itemId: string) {
  return `${groupKey}::${itemId}`;
}

type PurchaseVendorReconciliationPeriodLockRow = {
  closed_at: string | null;
  closed_by: string | null;
  company_id: string;
  created_at: string;
  notes: string | null;
  period_from: string;
  period_to: string;
  purchase_vendor_reconciliation_period_lock_id: string;
  status: "SAVED" | "CLOSED" | "CANCELLED";
  updated_at: string;
  vendor_id: string;
};

type RunnerDocumentDraft = {
  file: File;
  file_name: string;
  id: string;
  is_image: boolean;
  preview_url: string;
};

type DocumentPreviewItem = {
  id: string;
  isImage: boolean;
  name: string;
  url: string;
};

type RunnerImageEditDraft = {
  cropBottom: number;
  cropLeft: number;
  cropRight: number;
  cropTop: number;
  enhanceDocument: boolean;
  file: File;
  previewUrl: string;
};

type ExistingReceiptDocumentTarget = {
  documentId: string | null;
  receiptId: string;
};

type DeliveryAggregateMember = {
  deliveredQty: number;
  item: ItemRow | null;
  line: PurchaseRequisitionLineRow;
  order: PurchaseOrderRow;
  outstandingQty: number;
  requesterName: string;
  requestedQty: number;
  requisition: PurchaseRequisitionRow | null;
};

type DeliveryAggregateGroup = {
  item: ItemRow | null;
  item_id: string;
  key: string;
  members: DeliveryAggregateMember[];
  purchaseNature: PurchaseNature;
  receiverDepartmentId: string;
  receiverName: string;
  requestCount: number;
  requesterName: string;
  requesterUserId: string;
  totalDeliveredQty: number;
  totalOutstandingQty: number;
  totalRequestedQty: number;
  trackingMode: TrackingMode;
};

type VendorDeliveryOrderLine = {
  deliveredQty: number;
  item: ItemRow | null;
  line: PurchaseRequisitionLineRow;
  order: PurchaseOrderRow;
  orderLine: PurchaseOrderLineRow;
  outstandingQty: number;
  requisition: PurchaseRequisitionRow | null;
  requestedQty: number;
};

type VendorNeededItemGroup = {
  item: ItemRow | null;
  itemKey: string;
  itemName: string;
  key: string;
  lines: VendorDeliveryOrderLine[];
  orderCount: number;
  totalDeliveredQty: number;
  totalOutstandingQty: number;
  totalRequestedQty: number;
  vendorId: string;
  vendorName: string;
};

type RequisitionDraftLine = {
  id: string;
  item_id: string;
  manual_item_name: string;
  manual_uom_id: string;
  notes: string;
  repair_demand_links: Array<{
    context: string;
    requested_for_department_id: string | null;
    qty: number;
    repair_part_request_id: string;
  }>;
  requested_qty: string;
  source_repair_part_request_id: string;
  source_type: "MANUAL" | "MIN_STOCK" | "REPAIR_DEMAND";
  use_manual_entry: boolean;
};

type RequisitionNormalizationDraft = {
  item_id: string;
  note: string;
};

type PutawayAllocationRow = {
  id: string;
  location_id: string;
  location_qr: string;
  qty: string;
  warehouse_id: string;
};

type IdentityPutawayRow = {
  id: string;
  location_id: string;
  location_qr: string;
  qr_code: string;
  serial_no: string;
  warehouse_id: string;
};

type ReceiveLineForm = {
  allocations: PutawayAllocationRow[];
  identity_rows: IdentityPutawayRow[];
  location_id: string;
  location_qr: string;
  notes: string;
  print_qr: boolean;
  qty: string;
  serials: string;
  showPutawayStep: boolean;
  unit_cost: string;
  warehouse_id: string;
};

type DeliveryReceiveForm = {
  allocations: PutawayAllocationRow[];
  afterDeliveryAction: DirectDeliveryAfterUse;
  confirmNote: string;
  expectedReturnAt: string;
  identity_rows: IdentityPutawayRow[];
  location_id: string;
  location_qr: string;
  print_qr: boolean;
  qtyReceived: string;
  receiverDepartmentId: string;
  receiverName: string;
  serials: string;
  showPutawayStep: boolean;
  warehouse_id: string;
};

type LowStockSuggestion = {
  availableQty: number;
  item: ItemRow;
  suggestedQty: number;
};

type RepairDemandSuggestion = {
  assetLabel: string;
  issueLabel: string;
  item: ItemRow | null;
  issueId: string | null;
  manualLabel: string | null;
  mergeKey: string;
  plateNo: string | null;
  remainingQty: number;
  repairCode: string;
  repairId: string;
  repairPartRequest: RepairPartRequestRow;
  sourceDepartmentId: string | null;
  symptoms: string;
};

type ProcurementView = "REQUISITIONS" | "ORDERS" | "DELIVERY" | "RECEIVING" | "RECONCILE" | "VENDOR_RECONCILE" | "LABELS";
type ReconcileDiscrepancyReason =
  | "SUPPLIER_ACCEPTED_SHORTAGE"
  | "RUNNER_RESPONSIBILITY"
  | "WAREHOUSE_RESPONSIBILITY"
  | "DIRECT_RECEIVER_RESPONSIBILITY"
  | "COMPANY_RESPONSIBILITY"
  | "WAITING_SUPPLIER_TOPUP"
  | "WAITING_INVOICE_ADJUSTMENT"
  | "OVER_RECEIPT_ACCEPTED";

type PrintableLabel = {
  caption: string;
  code: string;
  description: string;
  qrValue: string;
  topLabel: string;
};

const procurementSourceLabels: Record<PurchaseRequisitionRow["source_type"], string> = {
  MANUAL: "Tự tạo",
  MIN_STOCK: "Min tồn",
  REPAIR_DEMAND: "Nguồn sửa chữa",
};

const requisitionStatusLabels: Record<PurchaseRequisitionRow["status"], string> = {
  DRAFT: "Nháp",
  SUBMITTED: "Đã tạo",
  ORDERING: "Đang đặt",
  PARTIAL_RECEIVED: "Nhận một phần",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Hủy",
};

const purchaseOrderStatusLabels: Record<PurchaseOrderRow["status"], string> = {
  DRAFT: "Nháp",
  ORDERED: "Đã đặt",
  PARTIAL_RECEIVED: "Đang nhận",
  RECEIVING_DONE: "Đã xong nhập",
  COMPLETED: "Chốt đơn",
  CANCELLED: "Hủy",
};

const receivingStatusFilterOptions: Array<{ label: string; status: PurchaseOrderRow["status"] }> = [
  { label: "Đã đặt", status: "ORDERED" },
  { label: "Đang nhận", status: "PARTIAL_RECEIVED" },
  { label: "Đã xong nhập", status: "RECEIVING_DONE" },
  { label: "Chốt đơn", status: "COMPLETED" },
  { label: "Hủy", status: "CANCELLED" },
];

const poolPrintStatusOptions: Array<{ label: string; value: "ALL" | "UNPRINTED" | "PRINTED" }> = [
  { label: "Chưa in", value: "UNPRINTED" },
  { label: "Đã in", value: "PRINTED" },
  { label: "Tất cả", value: "ALL" },
];

const directPoolStatusLabels: Record<DirectDeliveryQrPoolRow["status"], string> = {
  AVAILABLE: "Chưa kích hoạt",
  ACTIVATED: "Đã kích hoạt",
  USED: "Đã dùng",
  CANCELLED: "Đã hủy",
};

const receiptStatusLabels: Record<PurchaseReceiptRow["status"], string> = {
  OPEN: "Đang nhập",
  COMPLETED: "Đã kết thúc",
  CANCELLED: "Hủy",
};

const receiptSourceLabels: Record<PurchaseReceiptSource, string> = {
  DIRECT_SUPPLIER: "Nhận trực tiếp từ NCC",
  RUNNER_DELIVERY: "Nhận qua NV giao hàng",
};

const purchaseNatureLabels: Record<PurchaseNature, string> = {
  CONSUMABLE: "Tiêu hao",
  SPARE_PART: "Phụ tùng",
  RECOVERABLE_TOOL: "Công cụ thu hồi",
  RETURNABLE_ASSET: "Tài sản thu hồi",
};

const trackingModeLabels: Record<TrackingMode, string> = {
  QTY: "Quản lý số lượng",
  UNIT_TRACKED: "Quản lý từng đơn vị",
};

const reconcileDiscrepancyReasonLabels: Record<ReconcileDiscrepancyReason, string> = {
  SUPPLIER_ACCEPTED_SHORTAGE: "NCC chịu phần thiếu",
  RUNNER_RESPONSIBILITY: "Trách nhiệm NV giao hàng",
  WAREHOUSE_RESPONSIBILITY: "Trách nhiệm thủ kho",
  DIRECT_RECEIVER_RESPONSIBILITY: "Trách nhiệm người nhận trực tiếp",
  COMPANY_RESPONSIBILITY: "Công ty chịu",
  WAITING_SUPPLIER_TOPUP: "Chờ NCC giao bù",
  WAITING_INVOICE_ADJUSTMENT: "Chờ NCC điều chỉnh bill",
  OVER_RECEIPT_ACCEPTED: "Chấp nhận phần nhận vượt",
};

const deliveryModeLabels: Record<DeliveryMode, string> = {
  TO_WAREHOUSE: "Nhập kho",
  DIRECT_TO_SITE: "Giao thẳng dùng ngay",
  HANDOVER_DIRECT: "Giao thẳng bàn giao",
};

const directDeliveryAfterUseLabels: Record<DirectDeliveryAfterUse, string> = {
  USE_NOW: "Dùng luôn",
  LOAN_HANDOVER: "Cho mượn / bàn giao",
};

const directDeliveryStatusLabels: Record<DirectDeliveryStatus, string> = {
  PENDING: "Chờ xác nhận",
  DELIVERED_USE: "Đã cấp dùng",
  ON_LOAN: "Đang cho mượn",
  HANDED_OVER: "Đang bàn giao sử dụng",
  RETURNED: "Đã thu hồi",
};

const deliveryReceiptStatusLabels: Record<DeliveryReceiptRow["status"], string> = {
  DRAFT: "Nháp",
  IN_TRANSIT: "Đang đi mua",
  DELIVERED: "Đã giao",
  RECEIVED: "Đã nhận",
  RECONCILED: "Đã chốt bill",
  CANCELLED: "Hủy",
};

const flatControlClass =
  "w-full rounded-none border-0 border-b border-slate-200 bg-transparent px-0 py-2 text-sm text-slate-900 outline-none transition focus:border-teal-700 focus:ring-0 disabled:bg-transparent";
const flatSectionTableClass = "overflow-x-auto border-y border-slate-200";
const flatTableHeadClass = "text-[11px] uppercase tracking-[0.12em] text-slate-500";
const purchaseDocumentBucket = "purchase-documents";

const normalizationStatusLabels: Record<NormalizationStatus, string> = {
  UNMAPPED: "Chưa chuẩn hóa",
  MAPPED_TO_EXISTING: "Đã ghép vào danh mục",
  CREATED_AS_NEW_ITEM: "Đã tạo vật tư mới",
};

const purchaseOrderStatusRank: Record<PurchaseOrderRow["status"], number> = {
  DRAFT: 0,
  ORDERED: 1,
  PARTIAL_RECEIVED: 2,
  RECEIVING_DONE: 3,
  COMPLETED: 4,
  CANCELLED: 5,
};

function buildTempId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function sanitizeUploadFileName(fileName: string) {
  return fileName
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

function parsePurchaseDocumentStoragePath(fileUrl: string) {
  const marker = `/object/public/${purchaseDocumentBucket}/`;
  const markerIndex = fileUrl.indexOf(marker);
  if (markerIndex === -1) return null;
  return decodeURIComponent(fileUrl.slice(markerIndex + marker.length));
}

function isImageDocumentUrl(fileName: string, fileUrl?: string | null) {
  const source = `${fileName} ${fileUrl ?? ""}`.toLowerCase();
  return /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(source);
}

function buildRunnerDocumentDraft(file: File): RunnerDocumentDraft {
  return {
    file,
    file_name: file.name,
    id: buildTempId(),
    is_image: file.type.startsWith("image/") || isImageDocumentUrl(file.name),
    preview_url: URL.createObjectURL(file),
  };
}

function buildPreviewItemsFromRunnerDrafts(drafts: RunnerDocumentDraft[]): DocumentPreviewItem[] {
  return drafts.map((draft) => ({
    id: draft.id,
    isImage: draft.is_image,
    name: draft.file_name,
    url: draft.preview_url,
  }));
}

function buildPreviewItemsFromDeliveryDocuments(documents: DeliveryReceiptDocumentRow[]): DocumentPreviewItem[] {
  return documents.map((document) => ({
    id: document.purchase_delivery_receipt_document_id,
    isImage: isImageDocumentUrl(document.file_name, document.file_url),
    name: document.file_name,
    url: document.file_url,
  }));
}

function buildRunnerImageEditDraft(file: File): RunnerImageEditDraft {
  return {
    cropBottom: 0,
    cropLeft: 0,
    cropRight: 0,
    cropTop: 0,
    enhanceDocument: true,
    file,
    previewUrl: URL.createObjectURL(file),
  };
}

function clampCropPercent(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function emptyDraftLine(): RequisitionDraftLine {
  return {
    id: buildTempId(),
    item_id: "",
    manual_item_name: "",
    manual_uom_id: "",
    notes: "",
    repair_demand_links: [],
    requested_qty: "1",
    source_repair_part_request_id: "",
    source_type: "MANUAL",
    use_manual_entry: false,
  };
}

function isDraftLineEmpty(line: RequisitionDraftLine) {
  return !line.item_id && !line.manual_item_name.trim() && !line.manual_uom_id && !line.notes.trim() && Number(line.requested_qty || 0) <= 1 && !line.source_repair_part_request_id && line.repair_demand_links.length === 0;
}

function buildManualUomNote(uom?: UomRow | null) {
  if (!uom) return "";
  return `[ĐVT:${uom.uom_name}]`;
}

function extractManualUomValue(...sources: Array<string | null | undefined>) {
  const text = sources.find((value) => value && /\[ĐVT:[^\]]+\]/i.test(value)) ?? "";
  const match = text.match(/\[ĐVT:([^\]]+)\]/i);
  return match?.[1]?.trim() ?? "";
}

function stripManualUomNote(notes?: string | null) {
  return (notes ?? "").replace(/\[ĐVT:[^\]]+\]/gi, "").trim();
}

function extractTaggedValue(tag: string, notes?: string | null) {
  if (!notes) return "";
  const match = notes.match(new RegExp(`\\[${tag}:([^\\]]+)\\]`, "i"));
  return match?.[1]?.trim() ?? "";
}

function stripTaggedValue(tag: string, notes?: string | null) {
  return (notes ?? "").replace(new RegExp(`\\[${tag}:[^\\]]+\\]`, "gi"), "").trim();
}

function parseOrderLineBillQty(line: PurchaseOrderLineRow) {
  const tagged = extractTaggedValue("BILL_QTY", line.notes);
  if (!tagged) return Number(line.qty_received ?? 0);
  const value = Number(tagged);
  return Number.isFinite(value) ? value : Number(line.qty_received ?? 0);
}

function parseOrderLineDiscrepancyReason(line: PurchaseOrderLineRow) {
  const tagged = extractTaggedValue("DISC_REASON", line.notes);
  if (
    tagged === "SUPPLIER_ACCEPTED_SHORTAGE" ||
    tagged === "RUNNER_RESPONSIBILITY" ||
    tagged === "WAREHOUSE_RESPONSIBILITY" ||
    tagged === "DIRECT_RECEIVER_RESPONSIBILITY" ||
    tagged === "COMPANY_RESPONSIBILITY" ||
    tagged === "WAITING_SUPPLIER_TOPUP" ||
    tagged === "WAITING_INVOICE_ADJUSTMENT" ||
    tagged === "OVER_RECEIPT_ACCEPTED"
  ) {
    return tagged as ReconcileDiscrepancyReason;
  }
  if (tagged === "SUPPLIER_SHORTAGE") return "SUPPLIER_ACCEPTED_SHORTAGE";
  if (tagged === "INTERNAL_LOSS") return "COMPANY_RESPONSIBILITY";
  return "";
}

function parseOrderLineDiscrepancyNote(line: PurchaseOrderLineRow) {
  return extractTaggedValue("DISC_NOTE", line.notes);
}

function buildOrderLineNotes(
  existingNotes: string | null | undefined,
  meta: {
    billQty: number;
    discrepancyNote: string;
    discrepancyReason: ReconcileDiscrepancyReason | "";
  },
) {
  const cleanBase = stripTaggedValue(
    "DISC_NOTE",
    stripTaggedValue("DISC_REASON", stripTaggedValue("BILL_QTY", existingNotes)),
  );
  const tags = [
    `[BILL_QTY:${meta.billQty}]`,
    meta.discrepancyReason ? `[DISC_REASON:${meta.discrepancyReason}]` : "",
    meta.discrepancyNote.trim() ? `[DISC_NOTE:${meta.discrepancyNote.trim()}]` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return [cleanBase, tags].filter(Boolean).join(" ").trim() || null;
}

function parsePurchaseOrderVendorReconcileMap(notes?: string | null) {
  const tagged = extractTaggedValue("VENDOR_RECON", notes);
  if (!tagged) return {} as Record<string, PurchaseOrderVendorReconcileEntry>;
  try {
    const decoded = decodeURIComponent(tagged);
    const parsed = JSON.parse(decoded) as Record<string, PurchaseOrderVendorReconcileEntry>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function buildPurchaseOrderVendorReconcileNotes(
  existingNotes: string | null | undefined,
  map: Record<string, PurchaseOrderVendorReconcileEntry>,
) {
  const cleanBase = stripTaggedValue("VENDOR_RECON", existingNotes);
  const normalizedEntries = Object.entries(map).reduce<Record<string, PurchaseOrderVendorReconcileEntry>>((acc, [key, value]) => {
    const nextValue: PurchaseOrderVendorReconcileEntry = {};
    if (value.billQty !== undefined && Number.isFinite(Number(value.billQty))) {
      nextValue.billQty = Number(value.billQty);
    }
    if (value.unitPrice !== undefined && Number.isFinite(Number(value.unitPrice))) {
      nextValue.unitPrice = Number(value.unitPrice);
    }
    if (value.lineAmount !== undefined && Number.isFinite(Number(value.lineAmount))) {
      nextValue.lineAmount = Number(value.lineAmount);
    }
    if (value.discrepancyReason) {
      nextValue.discrepancyReason = value.discrepancyReason;
    }
    if (value.discrepancyNote?.trim()) {
      nextValue.discrepancyNote = value.discrepancyNote.trim();
    }
    if (Object.keys(nextValue).length > 0) {
      acc[key] = nextValue;
    }
    return acc;
  }, {});
  const encoded =
    Object.keys(normalizedEntries).length > 0
      ? `[VENDOR_RECON:${encodeURIComponent(JSON.stringify(normalizedEntries))}]`
      : "";
  return [cleanBase, encoded].filter(Boolean).join(" ").trim() || null;
}

function buildItemCreateHref(line: PurchaseRequisitionLineRow, uomById: Map<string, UomRow>) {
  const params = new URLSearchParams({
    source: "procurement",
  });
  const name = line.manual_item_name?.trim();
  const note = stripManualUomNote(line.notes) || stripManualUomNote(line.manual_item_description);
  const uom = labelRequisitionLineUom(line, null, uomById);

  if (name) params.set("prefill_name", name);
  if (note) params.set("prefill_note", note);
  if (uom && uom !== "-") params.set("prefill_uom", uom);

  return `/admin/master-data/items?${params.toString()}`;
}

function isQtyEqual(left: number, right: number) {
  return Math.abs(left - right) < 0.0001;
}

function resolveReconcileReason(
  reason: ReconcileDiscrepancyReason | "",
  sentQty: number,
  receivedQty: number,
  billQty: number,
) {
  if (!reason) return { isResolved: false, message: "Chưa chọn cách xử lý chênh lệch." };
  const sameBillReceived = isQtyEqual(billQty, receivedQty);
  const sameBillSent = isQtyEqual(billQty, sentQty);
  const receivedMoreThanSent = receivedQty - sentQty > 0.0001;

  switch (reason) {
    case "SUPPLIER_ACCEPTED_SHORTAGE":
      return sameBillReceived
        ? { isResolved: true, message: "" }
        : { isResolved: false, message: "NCC chịu phần thiếu thì SL bill phải bằng đúng SL thực nhận." };
    case "RUNNER_RESPONSIBILITY":
    case "WAREHOUSE_RESPONSIBILITY":
    case "DIRECT_RECEIVER_RESPONSIBILITY":
      return sameBillSent
        ? { isResolved: true, message: "" }
        : { isResolved: false, message: "Nếu chênh lệch thuộc nội bộ thì SL bill phải bám theo SL giao thực tế." };
    case "COMPANY_RESPONSIBILITY":
      return { isResolved: true, message: "" };
    case "WAITING_SUPPLIER_TOPUP":
      return { isResolved: false, message: "Đang chờ NCC giao bù, chưa thể chốt đơn mua." };
    case "WAITING_INVOICE_ADJUSTMENT":
      return { isResolved: false, message: "Đang chờ NCC điều chỉnh/chốt bill, chưa thể chốt đơn mua." };
    case "OVER_RECEIPT_ACCEPTED":
      return receivedMoreThanSent && sameBillReceived
        ? { isResolved: true, message: "" }
        : { isResolved: false, message: "Nhận vượt chỉ hợp lệ khi SL nhận > SL giao và SL bill = SL nhận." };
    default:
      return { isResolved: false, message: "Chưa xác định được cách xử lý chênh lệch." };
  }
}

function resolveComparableSentQty(sentQty: number, receivedQty: number) {
  return sentQty > 0 ? sentQty : receivedQty;
}

function hasEnteredQty(value: string) {
  return value.trim() !== "" && Number.isFinite(Number(value));
}

function parseEnteredQty(value: string) {
  return hasEnteredQty(value) ? Number(value) : Number.NaN;
}

const ZERO_RECEIVE_TAG = "[ZERO_RECEIVE_CONFIRMED]";

function hasZeroReceiveConfirmation(note?: string | null) {
  return (note ?? "").includes(ZERO_RECEIVE_TAG);
}

function stripZeroReceiveMeta(note?: string | null) {
  return (note ?? "")
    .replace(ZERO_RECEIVE_TAG, "")
    .replace(/(?:^|\s*[·-]\s*)Đã xác nhận không nhận hàng\.\s*/gi, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s*[·-]\s*$/g, "")
    .trim();
}

function buildZeroReceiveNote(note?: string | null) {
  const cleanNote = stripZeroReceiveMeta(note);
  return `${cleanNote ? `${cleanNote} · ` : ""}Đã xác nhận không nhận hàng. ${ZERO_RECEIVE_TAG}`.trim();
}

function formatDeliveryReceiptLineNote(note?: string | null) {
  const cleanNote = stripZeroReceiveMeta(note);
  if (hasZeroReceiveConfirmation(note)) {
    return cleanNote ? `${cleanNote} · Đã xác nhận không nhận hàng.` : "Đã xác nhận không nhận hàng.";
  }
  return cleanNote || "-";
}

function isDeliveryReceiptLineHandled(line: Pick<DeliveryReceiptLineRow, "qty_received" | "qty_sent" | "note">) {
  return hasZeroReceiveConfirmation(line.note) || Number(line.qty_received ?? 0) >= Number(line.qty_sent ?? 0);
}

function getDeliveryReceiptLineOutstandingQty(line: Pick<DeliveryReceiptLineRow, "qty_received" | "qty_sent" | "note">) {
  if (hasZeroReceiveConfirmation(line.note)) return 0;
  return Math.max(Number(line.qty_sent ?? 0) - Number(line.qty_received ?? 0), 0);
}

function getDeliveryReceiptLineReceivedQty(
  line: Pick<DeliveryReceiptLineRow, "purchase_delivery_receipt_line_id" | "delivery_mode" | "qty_received">,
  directConfirmationRowsByDeliveryLineId: Map<string, PurchaseDeliveryDirectConfirmationRow[]>,
) {
  if (line.delivery_mode === "TO_WAREHOUSE") return Number(line.qty_received ?? 0);
  const confirmations = directConfirmationRowsByDeliveryLineId.get(line.purchase_delivery_receipt_line_id) ?? [];
  return confirmations.reduce((total, row) => total + Number(row.confirmed_qty ?? 0), 0);
}

function emptyReceiveForm(item?: ItemRow | null): ReceiveLineForm {
  return {
    allocations: [emptyPutawayAllocation()],
    identity_rows: [],
    location_id: "",
    location_qr: "",
    notes: "",
    print_qr: Boolean(item?.allow_qr_print || item?.manage_method === "SERIAL"),
    qty: "1",
    serials: "",
    showPutawayStep: false,
    unit_cost: "0",
    warehouse_id: "",
  };
}

function emptyDeliveryReceiveForm(): DeliveryReceiveForm {
  return {
    allocations: [emptyPutawayAllocation()],
    afterDeliveryAction: "USE_NOW",
    confirmNote: "",
    expectedReturnAt: "",
    identity_rows: [],
    location_id: "",
    location_qr: "",
    print_qr: false,
    qtyReceived: "",
    receiverDepartmentId: "",
    receiverName: "",
    serials: "",
    showPutawayStep: false,
    warehouse_id: "",
  };
}

function labelItem(item?: ItemRow | null) {
  if (!item) return "Không rõ hàng hóa";
  return `${item.item_code} - ${item.item_name}`;
}

function labelItemName(item?: ItemRow | null) {
  if (!item) return "Không rõ hàng hóa";
  return item.item_name;
}

function getRequisitionLineItemKey(line: PurchaseRequisitionLineRow) {
  return line.item_id ?? `manual:${normalizeManualItemInput(line.manual_item_name ?? "") || line.purchase_requisition_line_id}`;
}

function labelRequisitionLineItemName(line: PurchaseRequisitionLineRow, item?: ItemRow | null) {
  if (item) return labelItemName(item);
  if (line.manual_item_name?.trim()) return line.manual_item_name.trim();
  return "Dòng tay chưa chuẩn hóa";
}

function emptyPutawayAllocation(): PutawayAllocationRow {
  return {
    id: buildTempId(),
    location_id: "",
    location_qr: "",
    qty: "",
    warehouse_id: "",
  };
}

function emptyIdentityPutawayRow(qrCode = ""): IdentityPutawayRow {
  return {
    id: buildTempId(),
    location_id: "",
    location_qr: "",
    qr_code: qrCode,
    serial_no: "",
    warehouse_id: "",
  };
}

function parsePositiveQty(value: string | number | null | undefined) {
  const nextValue = Number(value ?? 0);
  return Number.isFinite(nextValue) && nextValue > 0 ? nextValue : 0;
}

function sumPutawayAllocations(rows: PutawayAllocationRow[]) {
  return rows.reduce((total, row) => total + parsePositiveQty(row.qty), 0);
}

function hasCompleteIdentityRows(rows: IdentityPutawayRow[], qty: number, identityMode: IdentityMode) {
  const expected = Math.max(0, Math.trunc(qty));
  if (rows.length !== expected) return false;
  return rows.every((row) => {
    if (!row.location_id || !row.warehouse_id) return false;
    if (identityMode === "QR") return Boolean(row.qr_code.trim());
    if (identityMode === "SERIAL") return Boolean(row.serial_no.trim());
    return Boolean(row.qr_code.trim() && row.serial_no.trim());
  });
}

function hasCompleteDirectIdentityRows(rows: IdentityPutawayRow[], qty: number, identityMode: IdentityMode) {
  const expected = Math.max(0, Math.trunc(qty));
  if (rows.length !== expected) return false;
  return rows.every((row) => {
    if (identityMode === "QR") return Boolean(row.qr_code.trim());
    if (identityMode === "SERIAL") return Boolean(row.serial_no.trim());
    return Boolean(row.qr_code.trim() && row.serial_no.trim());
  });
}

function buildIdentityScanPatch(
  normalizedValue: string,
  identityMode: IdentityMode,
  locationByQrCode: Map<string, LocationRow>,
) {
  const matchedLocation = locationByQrCode.get(normalizedValue);
  if (matchedLocation) {
    return {
      location_id: "",
      location_qr: normalizedValue,
      warehouse_id: "",
    } satisfies Partial<IdentityPutawayRow>;
  }

  if (identityMode === "SERIAL") {
    return {
      serial_no: normalizedValue,
    } satisfies Partial<IdentityPutawayRow>;
  }

  return {
    qr_code: normalizedValue,
  } satisfies Partial<IdentityPutawayRow>;
}

function ScanIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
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

function FileIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      <path
        d="M7 3.75h6.25L17 7.5v12.75H7V3.75Z"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
      <path d="M13.25 3.75V7.5H17M9.5 12h5M9.5 15h5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  );
}

function labelRequisitionLineItem(line: PurchaseRequisitionLineRow, item?: ItemRow | null) {
  if (item) return labelItem(item);
  if (line.manual_item_name?.trim()) return line.manual_item_name.trim();
  return "Dòng tay chưa chuẩn hóa";
}

function labelItemUom(item: ItemRow | null | undefined, uomById: Map<string, UomRow>) {
  if (!item?.primary_uom_id) return "-";
  const uom = uomById.get(item.primary_uom_id);
  if (!uom) return "-";
  return uom.uom_name;
}

function labelRequisitionLineUom(line: PurchaseRequisitionLineRow, item: ItemRow | null | undefined, uomById: Map<string, UomRow>) {
  if (item) return labelItemUom(item, uomById);
  const manualUomValue = extractManualUomValue(line.manual_item_description, line.notes);
  if (!manualUomValue) return "-";
  const matchedByCode = Array.from(uomById.values()).find((uom) => uom.uom_code === manualUomValue);
  return matchedByCode?.uom_name ?? manualUomValue;
}

function resolveLineNature(line: PurchaseRequisitionLineRow, item: ItemRow | null | undefined) {
  return line.purchase_nature_final ?? line.purchase_nature_suggested ?? deriveDefaultNature(item);
}

function resolveLineTracking(line: PurchaseRequisitionLineRow, item: ItemRow | null | undefined) {
  return line.tracking_mode_final ?? line.tracking_mode_suggested ?? deriveDefaultTracking(item);
}

function deriveDefaultNature(item?: ItemRow | null): PurchaseNature {
  if (item?.purchase_nature_default) return item.purchase_nature_default;
  return item?.can_use_for_repair ? "SPARE_PART" : "CONSUMABLE";
}

function deriveDefaultTracking(item?: ItemRow | null): TrackingMode {
  if (item?.tracking_mode_default) return item.tracking_mode_default;
  return item?.manage_method === "SERIAL" || item?.allow_qr_print ? "UNIT_TRACKED" : "QTY";
}

function requiresIdentityTracking(trackingMode: TrackingMode | null | undefined, item?: ItemRow | null) {
  if (trackingMode) return trackingMode === "UNIT_TRACKED";
  return deriveDefaultTracking(item) === "UNIT_TRACKED";
}

function resolveIdentityMode(trackingMode: TrackingMode | null | undefined, item?: ItemRow | null): IdentityMode | null {
  if (!requiresIdentityTracking(trackingMode, item)) return null;
  if (item?.identity_mode_default === "QR" || item?.identity_mode_default === "SERIAL" || item?.identity_mode_default === "QR_AND_SERIAL") {
    return item.identity_mode_default;
  }
  return item?.allow_qr_print ? "QR_AND_SERIAL" : "SERIAL";
}

function identityHelpText(trackingMode: TrackingMode | null | undefined, item?: ItemRow | null) {
  const identityMode = resolveIdentityMode(trackingMode, item);
  if (identityMode === "QR") return "Bấm tạo/in mã trước, rồi dán lên từng món trước khi hoàn tất nhập kho.";
  if (identityMode === "QR_AND_SERIAL") return "Tạo/in mã QR trước, sau đó điền serial và chọn kệ cho từng món.";
  if (identityMode === "SERIAL") return "Nhập serial của từng món, mỗi dòng một serial.";
  return "";
}

function buildInternalIdentityCodes(item: ItemRow | null | undefined, qty: number) {
  const prefix = item?.item_code?.trim() || "ITEM";
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    String(now.getHours()).padStart(2, "0"),
  ].join("");
  return Array.from({ length: qty }, (_, index) => `${prefix}-QR-${stamp}-${String(index + 1).padStart(3, "0")}`);
}

function normalizeDirectDeliveryQrCode(value: string) {
  const compact = value.replace(/\s+/g, "").trim().toUpperCase();
  const tokenMatch = compact.match(/POOL-QR-[A-Z0-9-]+/);
  return tokenMatch?.[0] ?? compact;
}

function buildDirectIdentityRowsFromActivations(
  rows: DirectDeliveryActivationRow[],
  identityMode: IdentityMode,
) {
  return rows.map((row) => ({
    ...emptyIdentityPutawayRow(identityMode === "QR" || identityMode === "QR_AND_SERIAL" ? row.qr_code : ""),
    serial_no: row.serial_no ?? "",
  }));
}

function syncIdentityRows(
  rows: IdentityPutawayRow[],
  qty: number,
  identityMode: IdentityMode,
  item: ItemRow | null | undefined,
) {
  const nextQty = Math.max(0, Math.trunc(qty));
  const nextRows = rows.slice(0, nextQty).map((row) => ({ ...row }));
  if (nextRows.length < nextQty) {
    const missingCount = nextQty - nextRows.length;
    const generatedCodes =
      identityMode === "QR" || identityMode === "QR_AND_SERIAL"
        ? buildInternalIdentityCodes(item, nextQty).slice(nextRows.length)
        : [];
    for (let index = 0; index < missingCount; index += 1) {
      nextRows.push(emptyIdentityPutawayRow(generatedCodes[index] ?? ""));
    }
  }
  if (identityMode === "QR" || identityMode === "QR_AND_SERIAL") {
    const missingQrIndexes = nextRows
      .map((row, index) => ({ index, hasQr: Boolean(row.qr_code.trim()) }))
      .filter((row) => !row.hasQr)
      .map((row) => row.index);
    if (missingQrIndexes.length > 0) {
      const regenerated = buildInternalIdentityCodes(item, nextQty);
      missingQrIndexes.forEach((rowIndex) => {
        nextRows[rowIndex] = {
          ...nextRows[rowIndex],
          qr_code: regenerated[rowIndex] ?? nextRows[rowIndex]?.qr_code ?? "",
        };
      });
    }
  }
  return nextRows;
}

function deriveDefaultAccounting(nature: PurchaseNature, item?: ItemRow | null): AccountingTreatment {
  if (item?.accounting_treatment_default) return item.accounting_treatment_default;
  if (nature === "SPARE_PART") return "SPARE_PART_INVENTORY";
  if (nature === "RECOVERABLE_TOOL") return "RECOVERABLE_TOOL";
  if (nature === "RETURNABLE_ASSET") return "FIXED_ASSET";
  return "EXPENSE_NOW";
}

function deriveDefaultDelivery(nature: PurchaseNature): DeliveryMode {
  if (nature === "RECOVERABLE_TOOL" || nature === "RETURNABLE_ASSET") return "DIRECT_TO_SITE";
  return "TO_WAREHOUSE";
}

function deriveDefaultAfterDeliveryAction(nature: PurchaseNature): DirectDeliveryAfterUse {
  if (nature === "RECOVERABLE_TOOL" || nature === "RETURNABLE_ASSET") return "LOAN_HANDOVER";
  return "USE_NOW";
}

function deriveDefaultDirectDeliveryStatus(action: DirectDeliveryAfterUse, nature: PurchaseNature): DirectDeliveryStatus {
  if (action === "USE_NOW") return "DELIVERED_USE";
  return nature === "RETURNABLE_ASSET" ? "HANDED_OVER" : "ON_LOAN";
}

function sortByNewest<T extends { created_at?: string }>(rows: T[]) {
  return [...rows].sort((left, right) => String(right.created_at ?? "").localeCompare(String(left.created_at ?? "")));
}

function formatOperationDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function toDateInputValue(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function monthStartInputValue(value = new Date()) {
  return toDateInputValue(new Date(value.getFullYear(), value.getMonth(), 1));
}

function isWithinDateInputRange(value: string | null | undefined, from: string, to: string) {
  if (!value) return false;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return false;
  if (from) {
    const fromTime = new Date(`${from}T00:00:00`).getTime();
    if (Number.isFinite(fromTime) && time < fromTime) return false;
  }
  if (to) {
    const toTime = new Date(`${to}T23:59:59.999`).getTime();
    if (Number.isFinite(toTime) && time > toTime) return false;
  }
  return true;
}

function dateInputKey(value: string | null | undefined) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return toDateInputValue(date);
}

function dateRangesOverlap(leftFrom: string, leftTo: string, rightFrom: string, rightTo: string) {
  if (!leftFrom || !leftTo || !rightFrom || !rightTo) return false;
  return leftFrom <= rightTo && rightFrom <= leftTo;
}

function DraftItemLookup({
  line,
  onChange,
  options,
}: {
  line: RequisitionDraftLine;
  onChange: (patch: Partial<RequisitionDraftLine>) => void;
  options: Option[];
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedOption = useMemo(
    () => options.find((option) => option.value === line.item_id) ?? null,
    [line.item_id, options],
  );
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const optionRows = useMemo(
    () => options.map((option) => ({ itemId: option.value, label: option.label })),
    [options],
  );
  const suggestions = useMemo(
    () => findManualItemSuggestions(query || line.manual_item_name || selectedOption?.label || "", optionRows),
    [line.manual_item_name, optionRows, query, selectedOption?.label],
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

  const displayValue = selectedOption?.label ?? line.manual_item_name;

  return (
    <div className="relative" ref={containerRef}>
      <input
        className="w-full border-0 bg-transparent px-0 py-2 text-sm font-medium text-slate-950 outline-none placeholder:text-slate-400"
        onChange={(event) => {
          const nextValue = event.target.value;
          setQuery(nextValue);
          setIsOpen(true);
          onChange({
            item_id: "",
            manual_item_name: nextValue,
            use_manual_entry: true,
          });
        }}
        onFocus={() => {
          setQuery(displayValue ?? "");
          setIsOpen(true);
        }}
        placeholder="Nhập để tìm hoặc gõ tay tên vật tư"
        value={isOpen ? query : displayValue}
      />
      {isOpen ? (
        <div className="absolute left-0 top-full z-30 mt-2 w-full rounded-2xl border border-slate-200 bg-white py-2 shadow-[var(--shadow-card)]">
          {suggestions.length > 0 ? (
            <>
              {suggestions.map((suggestion) => (
              <button
                className={`block w-full px-3 py-2 text-left text-sm transition hover:bg-slate-50 ${
                  suggestion.itemId === line.item_id ? "bg-slate-50 font-semibold text-slate-950" : "text-slate-700"
                }`}
                key={suggestion.itemId}
                onMouseDown={(event) => {
                  event.preventDefault();
                  const nextOption = options.find((row) => row.value === suggestion.itemId) ?? null;
                  onChange({
                    item_id: suggestion.itemId,
                    manual_item_name: "",
                    use_manual_entry: false,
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
                      use_manual_entry: true,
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

function PlainModal({
  children,
  onClose,
  title,
}: {
  children: React.ReactNode;
  onClose: () => void;
  title: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 px-4 py-6">
      <div className="max-h-[90vh] w-full max-w-6xl overflow-visible rounded-[24px] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
          <button
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>
        <div className="max-h-[calc(90vh-68px)] overflow-x-visible overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function ProcurementPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const { actualScopeRows, effectiveDepartmentIds, effectiveRoles: contextRoles, effectiveWarehouseIds, roleOverride } = useRoleOverride();

  const [roles, setRoles] = useState<string[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [items, setItems] = useState<ItemRow[]>([]);
  const [uoms, setUoms] = useState<UomRow[]>([]);
  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [stockBalances, setStockBalances] = useState<StockBalanceRow[]>([]);
  const [repairPartRequests, setRepairPartRequests] = useState<RepairPartRequestRow[]>([]);
  const [repairRequests, setRepairRequests] = useState<RepairRequestRow[]>([]);
  const [repairAssets, setRepairAssets] = useState<RepairAssetRow[]>([]);
  const [repairIssues, setRepairIssues] = useState<RepairIssueRow[]>([]);
  const [requisitions, setRequisitions] = useState<PurchaseRequisitionRow[]>([]);
  const [requisitionLines, setRequisitionLines] = useState<PurchaseRequisitionLineRow[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderRow[]>([]);
  const [purchaseOrderLines, setPurchaseOrderLines] = useState<PurchaseOrderLineRow[]>([]);
  const [receipts, setReceipts] = useState<PurchaseReceiptRow[]>([]);
  const [receiptLines, setReceiptLines] = useState<PurchaseReceiptLineRow[]>([]);
  const [receiptDocuments, setReceiptDocuments] = useState<PurchaseReceiptDocumentRow[]>([]);
  const [serialUnits, setSerialUnits] = useState<SerialUnitRow[]>([]);
  const [directDeliveryQrPool, setDirectDeliveryQrPool] = useState<DirectDeliveryQrPoolRow[]>([]);
  const [directDeliveryActivations, setDirectDeliveryActivations] = useState<DirectDeliveryActivationRow[]>([]);
  const [directDeliveryConfirmations, setDirectDeliveryConfirmations] = useState<DirectDeliveryConfirmationRow[]>([]);
  const [deliveryReceipts, setDeliveryReceipts] = useState<DeliveryReceiptRow[]>([]);
  const [deliveryReceiptLines, setDeliveryReceiptLines] = useState<DeliveryReceiptLineRow[]>([]);
  const [deliveryReceiptDocuments, setDeliveryReceiptDocuments] = useState<DeliveryReceiptDocumentRow[]>([]);
  const [vendorReconciliationPeriodLocks, setVendorReconciliationPeriodLocks] = useState<PurchaseVendorReconciliationPeriodLockRow[]>([]);
  const [userProfiles, setUserProfiles] = useState<UserProfileRow[]>([]);
  const [userRoleAssignments, setUserRoleAssignments] = useState<UserRoleRow[]>([]);

  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [selectedRequestDepartmentId, setSelectedRequestDepartmentId] = useState("");
  const [selectedRequestWarehouseId, setSelectedRequestWarehouseId] = useState("");
  const [assignedPurchaseStaffUserId, setAssignedPurchaseStaffUserId] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [draftLines, setDraftLines] = useState<RequisitionDraftLine[]>([emptyDraftLine()]);
  const [selectedRequisitionId, setSelectedRequisitionId] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [selectedReceiptId, setSelectedReceiptId] = useState("");
  const [orderVendorId, setOrderVendorId] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [completionVendorId] = useState("");
  const [completionNotes, setCompletionNotes] = useState("");
  const [reconcileUnitCostDrafts, setReconcileUnitCostDrafts] = useState<Record<string, string>>({});
  const [reconcileBillQtyDrafts, setReconcileBillQtyDrafts] = useState<Record<string, string>>({});
  const [reconcileReasonDrafts, setReconcileReasonDrafts] = useState<Record<string, ReconcileDiscrepancyReason | "">>({});
  const [reconcileReasonNoteDrafts, setReconcileReasonNoteDrafts] = useState<Record<string, string>>({});
  const [reconcileVendorBillQtyDrafts, setReconcileVendorBillQtyDrafts] = useState<Record<string, string>>({});
  const [reconcileVendorUnitPriceDrafts, setReconcileVendorUnitPriceDrafts] = useState<Record<string, string>>({});
  const [reconcileVendorReasonDrafts, setReconcileVendorReasonDrafts] = useState<Record<string, ReconcileDiscrepancyReason | "">>({});
  const [reconcileVendorReasonNoteDrafts] = useState<Record<string, string>>({});
  const [vendorDebtVendorId, setVendorDebtVendorId] = useState("");
  const [vendorDebtDateFrom, setVendorDebtDateFrom] = useState(() => monthStartInputValue());
  const [vendorDebtDateTo, setVendorDebtDateTo] = useState(() => toDateInputValue(new Date()));
  const [activeVendorDebtReceiptId, setActiveVendorDebtReceiptId] = useState("");
  const [activeVendorDebtOrderId, setActiveVendorDebtOrderId] = useState("");
  const [vendorDebtUnlockReason, setVendorDebtUnlockReason] = useState("");
  const [expandedReconcileVendorGroupKey, setExpandedReconcileVendorGroupKey] = useState("");
  const [expandedReconcileDirectReceiptId, setExpandedReconcileDirectReceiptId] = useState("");
  const [expandedReconcileDeliveryReceiptId, setExpandedReconcileDeliveryReceiptId] = useState("");
  const [expandedReconcileOrderLineId, setExpandedReconcileOrderLineId] = useState("");
  const [activeView, setActiveView] = useState<ProcurementView>("REQUISITIONS");
  const [requisitionPanels, setRequisitionPanels] = useState({
    suggestions: true,
    draft: false,
    recent: false,
  });
  const [requisitionSuggestionPanels, setRequisitionSuggestionPanels] = useState<{
    repair: boolean | null;
    stock: boolean | null;
  }>({
    repair: null,
    stock: null,
  });
  const [expandedRecentRequisitionId, setExpandedRecentRequisitionId] = useState("");
  const [receiveForms, setReceiveForms] = useState<Record<string, ReceiveLineForm>>({});
  const [deliveryReceiveForms, setDeliveryReceiveForms] = useState<Record<string, DeliveryReceiveForm>>({});
  const [lineFlowDrafts] = useState<Record<string, LineFlowDraft>>({});
  const [orderQtyDrafts, setOrderQtyDrafts] = useState<Record<string, OrderQtyDraft>>({});
  const [normalizationDrafts, setNormalizationDrafts] = useState<Record<string, RequisitionNormalizationDraft>>({});
  const [runnerLineDrafts, setRunnerLineDrafts] = useState<Record<string, DeliveryRunnerLineDraft>>({});
  const [selectedDeliveryReceiptId, setSelectedDeliveryReceiptId] = useState("");
  const [selectedReceivingDeliveryReceiptId, setSelectedReceivingDeliveryReceiptId] = useState("");
  const [activeDeliveryConfirmLineId, setActiveDeliveryConfirmLineId] = useState("");
  const [activeDirectReceiptLineId, setActiveDirectReceiptLineId] = useState("");
  const [editingDeliveryConfirmLineId, setEditingDeliveryConfirmLineId] = useState("");
  const [editingDirectReceiptLineId, setEditingDirectReceiptLineId] = useState("");
  const [openReceivingOrderMenuId, setOpenReceivingOrderMenuId] = useState("");
  const [receivingStatusFilters, setReceivingStatusFilters] = useState<PurchaseOrderRow["status"][]>([
    "ORDERED",
    "PARTIAL_RECEIVED",
  ]);
  const [isReceivingStatusFilterOpen, setIsReceivingStatusFilterOpen] = useState(false);
  const [isDirectReceiptModalOpen, setIsDirectReceiptModalOpen] = useState(false);
  const [isDeliveryConfirmModalOpen, setIsDeliveryConfirmModalOpen] = useState(false);
  const [directReceiptVendorId, setDirectReceiptVendorId] = useState("");
  const [directReceiptInvoiceNo, setDirectReceiptInvoiceNo] = useState("");
  const [directReceiptNotes, setDirectReceiptNotes] = useState("");
  const [directReceiptDocumentName, setDirectReceiptDocumentName] = useState("");
  const [directReceiptDocumentUrl, setDirectReceiptDocumentUrl] = useState("");
  const [runnerVendorId, setRunnerVendorId] = useState("");
  const [runnerNotes, setRunnerNotes] = useState("");
  const [runnerDocumentDrafts, setRunnerDocumentDrafts] = useState<RunnerDocumentDraft[]>([]);
  const [runnerDocumentReplaceTargetId, setRunnerDocumentReplaceTargetId] = useState("");
  const [existingReceiptDocumentTarget, setExistingReceiptDocumentTarget] = useState<ExistingReceiptDocumentTarget | null>(null);
  const [existingReceiptSelectedDocumentIds, setExistingReceiptSelectedDocumentIds] = useState<string[]>([]);
  const [showExistingReceiptAddActions, setShowExistingReceiptAddActions] = useState(false);
  const [runnerImageEditQueue, setRunnerImageEditQueue] = useState<File[]>([]);
  const [activeRunnerImageEdit, setActiveRunnerImageEdit] = useState<RunnerImageEditDraft | null>(null);
  const [isRunnerCameraOpen, setIsRunnerCameraOpen] = useState(false);
  const [runnerCameraError, setRunnerCameraError] = useState<string | null>(null);
  const [documentPreviewItems, setDocumentPreviewItems] = useState<DocumentPreviewItem[]>([]);
  const [activeDocumentPreviewId, setActiveDocumentPreviewId] = useState("");
  const [documentPreviewTitle, setDocumentPreviewTitle] = useState("");
  const [brokenDocumentPreviewIds, setBrokenDocumentPreviewIds] = useState<string[]>([]);
  const [isDeliveryComposerOpen, setIsDeliveryComposerOpen] = useState(false);
  const [deliveryListMode, setDeliveryListMode] = useState<"AGGREGATED_ITEMS" | "ORDERS" | "VENDOR_RECEIPT">("VENDOR_RECEIPT");
  const [selectedVendorDeliveryOrderIds, setSelectedVendorDeliveryOrderIds] = useState<string[]>([]);
  const [expandedVendorDeliveryCandidateOrderId, setExpandedVendorDeliveryCandidateOrderId] = useState("");
  const [selectedVendorNeededItemKeys, setSelectedVendorNeededItemKeys] = useState<string[]>([]);
  const [isVendorDeliveryConfirmOpen, setIsVendorDeliveryConfirmOpen] = useState(false);
  const [selectedDeliveryAggregateKey, setSelectedDeliveryAggregateKey] = useState("");
  const [expandedRunnerComposerLineId, setExpandedRunnerComposerLineId] = useState("");
  const [fourAxisRuntimeReady, setFourAxisRuntimeReady] = useState(false);
  const [fourAxisRuntimeMessage, setFourAxisRuntimeMessage] = useState<string | null>(null);
  const [selectedLabelWarehouseId, setSelectedLabelWarehouseId] = useState("");
  const [selectedLocationLabelIds, setSelectedLocationLabelIds] = useState<string[] | null>(null);
  const [selectedSerialLabelIds, setSelectedSerialLabelIds] = useState<string[] | null>(null);
  const [poolLabelQty, setPoolLabelQty] = useState("10");
  const [poolPrintStatusFilter, setPoolPrintStatusFilter] = useState<"ALL" | "UNPRINTED" | "PRINTED">("UNPRINTED");
  const [selectedPoolLabelIds, setSelectedPoolLabelIds] = useState<string[] | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const activeReceiptDetailRef = useRef<HTMLDivElement | null>(null);
  const orderingDetailRef = useRef<HTMLDivElement | null>(null);
  const deliveryDetailRef = useRef<HTMLDivElement | null>(null);
  const runnerScanInputRef = useRef<HTMLInputElement | null>(null);
  const runnerUploadInputRef = useRef<HTMLInputElement | null>(null);
  const existingReceiptScanInputRef = useRef<HTMLInputElement | null>(null);
  const existingReceiptUploadInputRef = useRef<HTMLInputElement | null>(null);
  const runnerDocumentDraftsRef = useRef<RunnerDocumentDraft[]>([]);
  const runnerCameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const runnerCameraStreamRef = useRef<MediaStream | null>(null);
  const runnerImagePreviewRef = useRef<HTMLImageElement | null>(null);
  const runnerCropDragRef = useRef<"top" | "bottom" | "left" | "right" | null>(null);

  const effectiveRoles = contextRoles.length > 0 ? contextRoles : roles;
  const isAdmin = effectiveRoles.includes("ADMIN");
  const isWarehouseKeeper = effectiveRoles.includes("WAREHOUSE_KEEPER");
  const isPurchaseStaff = effectiveRoles.includes("PURCHASE_STAFF");
  const isPurchaseRunner = effectiveRoles.includes("PURCHASE_RUNNER");
  const warehouseFloorMode = isWarehouseKeeper && !isPurchaseStaff && !isAdmin;
  const canCreateRequisition = isAdmin || isWarehouseKeeper;

  useEffect(() => {
    runnerDocumentDraftsRef.current = runnerDocumentDrafts;
  }, [runnerDocumentDrafts]);

  useEffect(
    () => () => {
      revokeRunnerDocumentDrafts(runnerDocumentDraftsRef.current);
    },
    [],
  );
  const canPlaceOrder = isAdmin || isPurchaseStaff;
  const canReceive = isAdmin || isWarehouseKeeper;
  const canPrintLabels = isAdmin || isPurchaseStaff;
  const canRunDelivery = isAdmin || isPurchaseRunner;
  const hasWarehouseScopeRows = useMemo(
    () => actualScopeRows.some((row) => row.role_code === "WAREHOUSE_KEEPER"),
    [actualScopeRows],
  );

  const companyOptions = useMemo<Option[]>(
    () =>
      companies.map((row) => ({
        label: `${row.company_code} - ${row.company_name}`,
        value: row.company_id,
      })),
    [companies],
  );

  const scopedDepartments = useMemo(
    () =>
      departments.filter(
        (row) =>
          row.is_active &&
          (!selectedCompanyId || row.company_id === selectedCompanyId) &&
          (!effectiveDepartmentIds || effectiveDepartmentIds.includes(row.department_id)),
      ),
    [departments, effectiveDepartmentIds, selectedCompanyId],
  );

  const departmentOptions = useMemo<Option[]>(
    () =>
      scopedDepartments.map((row) => ({
        label: `${row.department_code} - ${row.department_name}`,
        value: row.department_id,
      })),
    [scopedDepartments],
  );

  const scopedWarehouses = useMemo(
    () =>
      warehouses.filter(
        (row) =>
          row.is_active &&
          (!selectedCompanyId || row.company_id === selectedCompanyId) &&
          (!effectiveDepartmentIds || !row.department_id || effectiveDepartmentIds.includes(row.department_id)) &&
          (!effectiveWarehouseIds || effectiveWarehouseIds.includes(row.warehouse_id)),
      ),
    [effectiveDepartmentIds, effectiveWarehouseIds, selectedCompanyId, warehouses],
  );
  const repairPartsWarehouses = useMemo(
    () => warehouses.filter((row) => row.is_active && row.warehouse_purpose === "REPAIR_PARTS"),
    [warehouses],
  );
  const repairPartsWarehouseByCompany = useMemo(() => {
    const map = new Map<string, WarehouseRow>();
    repairPartsWarehouses.forEach((row) => {
      if (!map.has(row.company_id)) {
        map.set(row.company_id, row);
      }
    });
    return map;
  }, [repairPartsWarehouses]);
  const scopedRepairPartsWarehouseIds = useMemo(
    () => new Set(scopedWarehouses.filter((row) => row.warehouse_purpose === "REPAIR_PARTS").map((row) => row.warehouse_id)),
    [scopedWarehouses],
  );
  const canManageRepairPartsFlow = isAdmin || (isWarehouseKeeper && scopedRepairPartsWarehouseIds.size > 0);

  const itemOptions = useMemo<Option[]>(
    () =>
      items
        .filter((row) => row.is_active && row.manage_method !== "SERVICE")
        .map((row) => ({
          label: `${row.item_code} - ${row.item_name}`,
          value: row.item_id,
        })),
    [items],
  );
  const effectiveUoms = useMemo(() => {
    const byName = new Map<string, UomRow>();
    [...fallbackUoms, ...uoms].forEach((row) => {
      const key = row.uom_name.trim().toLowerCase();
      if (!byName.has(key)) {
        byName.set(key, row);
      } else if (String(byName.get(key)?.uom_id ?? "").startsWith("__fallback_")) {
        byName.set(key, row);
      }
    });
    return Array.from(byName.values()).sort((left, right) => {
      const leftPreferredIndex = preferredUomOrder.indexOf(left.uom_name);
      const rightPreferredIndex = preferredUomOrder.indexOf(right.uom_name);
      if (leftPreferredIndex !== -1 || rightPreferredIndex !== -1) {
        const normalizedLeft = leftPreferredIndex === -1 ? Number.MAX_SAFE_INTEGER : leftPreferredIndex;
        const normalizedRight = rightPreferredIndex === -1 ? Number.MAX_SAFE_INTEGER : rightPreferredIndex;
        if (normalizedLeft !== normalizedRight) return normalizedLeft - normalizedRight;
      }
      return left.uom_name.localeCompare(right.uom_name);
    });
  }, [uoms]);
  const uomById = useMemo(() => new Map(effectiveUoms.map((row) => [row.uom_id, row])), [effectiveUoms]);
  const uomOptions = useMemo<Option[]>(
    () =>
      effectiveUoms
        .map((row) => ({
          label: row.uom_name,
          value: row.uom_id,
        }))
        .sort((left, right) => left.label.localeCompare(right.label)),
    [effectiveUoms],
  );

  const vendorOptions = useMemo<Option[]>(
    () =>
      vendors
        .filter((row) => row.is_active)
        .map((row) => ({
          label: `${row.vendor_code} - ${row.vendor_name}`,
          value: row.vendor_id,
        })),
    [vendors],
  );

  const warehouseOptions = useMemo<Option[]>(
    () =>
      scopedWarehouses
        .filter((row) => !selectedRequestDepartmentId || row.department_id === selectedRequestDepartmentId)
        .map((row) => ({
          label: `${row.warehouse_code} - ${row.warehouse_name}`,
          value: row.warehouse_id,
        })),
    [scopedWarehouses, selectedRequestDepartmentId],
  );

  const labelWarehouseOptions = useMemo<Option[]>(
    () =>
      scopedWarehouses
        .map((row) => ({
          label: `${row.warehouse_code} - ${row.warehouse_name}`,
          value: row.warehouse_id,
        })),
    [scopedWarehouses],
  );

  const itemById = useMemo(() => new Map(items.map((row) => [row.item_id, row])), [items]);
  const vendorById = useMemo(() => new Map(vendors.map((row) => [row.vendor_id, row])), [vendors]);
  const userProfileById = useMemo(() => new Map(userProfiles.map((row) => [row.user_id, row])), [userProfiles]);
  const getUserDisplayName = useMemo(
    () => (userId?: string | null) => {
      if (!userId) return "";
      const profile = userProfileById.get(String(userId));
      return profile?.full_name?.trim() || profile?.email_login || String(userId);
    },
    [userProfileById],
  );
  const purchaseStaffUserIds = useMemo(
    () =>
      new Set(
        userRoleAssignments
          .filter((row) => ["PURCHASE_STAFF", "PURCHASING"].includes(row.role_code) && row.user_id)
          .map((row) => String(row.user_id)),
      ),
    [userRoleAssignments],
  );
  const purchaseStaffOptions = useMemo<Option[]>(
    () =>
      userProfiles
        .filter((row) => purchaseStaffUserIds.has(row.user_id))
        .map((row) => ({
          label: row.full_name?.trim() || row.email_login || row.user_id,
          value: row.user_id,
        }))
        .sort((left, right) => left.label.localeCompare(right.label)),
    [purchaseStaffUserIds, userProfiles],
  );
  const warehouseById = useMemo(() => new Map(scopedWarehouses.map((row) => [row.warehouse_id, row])), [scopedWarehouses]);
  const scopedLocations = useMemo(
    () =>
      locations.filter(
        (row) =>
          (!effectiveWarehouseIds || effectiveWarehouseIds.includes(row.warehouse_id)) &&
          (!effectiveDepartmentIds || !warehouseById.get(row.warehouse_id)?.department_id || effectiveDepartmentIds.includes(String(warehouseById.get(row.warehouse_id)?.department_id))),
      ),
    [effectiveDepartmentIds, effectiveWarehouseIds, locations, warehouseById],
  );
  const allLocationOptions = useMemo<Option[]>(
    () =>
      scopedLocations
        .filter((row) => row.is_active)
        .map((row) => ({
          label: row.qr_code ? `${row.location_code} - ${row.qr_code}` : `${row.location_code} - ${row.location_name}`,
          value: row.location_id,
        })),
    [scopedLocations],
  );
  const locationById = useMemo(() => new Map(scopedLocations.map((row) => [row.location_id, row])), [scopedLocations]);
  const locationByQrCode = useMemo(
    () => new Map(scopedLocations.filter((row) => row.qr_code).map((row) => [String(row.qr_code).toUpperCase(), row])),
    [scopedLocations],
  );
  const scopedStockBalances = useMemo(
    () =>
      stockBalances.filter(
        (row) =>
          (!effectiveWarehouseIds || effectiveWarehouseIds.includes(row.warehouse_id)) &&
          (!effectiveDepartmentIds || !warehouseById.get(row.warehouse_id)?.department_id || effectiveDepartmentIds.includes(String(warehouseById.get(row.warehouse_id)?.department_id))),
      ),
    [effectiveDepartmentIds, effectiveWarehouseIds, stockBalances, warehouseById],
  );
  const serialUnitsByReceiptLine = useMemo(() => {
    const map = new Map<string, SerialUnitRow[]>();
    serialUnits.forEach((row) => {
      if (!row.purchase_receipt_line_id) return;
      const current = map.get(row.purchase_receipt_line_id) ?? [];
      current.push(row);
      map.set(row.purchase_receipt_line_id, current);
    });
    return map;
  }, [serialUnits]);
  const directActivationRowsByDeliveryLineId = useMemo(() => {
    const map = new Map<string, DirectDeliveryActivationRow[]>();
    directDeliveryActivations.forEach((row) => {
      const current = map.get(row.purchase_delivery_receipt_line_id) ?? [];
      current.push(row);
      map.set(row.purchase_delivery_receipt_line_id, current);
    });
    return map;
  }, [directDeliveryActivations]);
  const directConfirmationRowsByDeliveryLineId = useMemo(() => {
    const map = new Map<string, DirectDeliveryConfirmationRow[]>();
    directDeliveryConfirmations.forEach((row) => {
      const current = map.get(row.purchase_delivery_receipt_line_id) ?? [];
      current.push(row);
      map.set(row.purchase_delivery_receipt_line_id, current);
    });
    return map;
  }, [directDeliveryConfirmations]);
  const printableLocations = useMemo(
    () =>
      scopedLocations.filter(
        (row) =>
          row.is_active &&
          row.qr_code &&
          (!selectedCompanyId || warehouseById.get(row.warehouse_id)?.company_id === selectedCompanyId) &&
          (!selectedLabelWarehouseId || row.warehouse_id === selectedLabelWarehouseId),
      ),
    [scopedLocations, selectedCompanyId, selectedLabelWarehouseId, warehouseById],
  );
  const repairRequestById = useMemo(() => new Map(repairRequests.map((row) => [row.repair_id, row])), [repairRequests]);
  const repairIssueById = useMemo(() => new Map(repairIssues.map((row) => [row.repair_issue_id, row])), [repairIssues]);
  const repairAssetById = useMemo(() => new Map(repairAssets.map((row) => [row.asset_id, row])), [repairAssets]);
  const printableDirectPoolRows = useMemo(
    () =>
      directDeliveryQrPool.filter(
        (row) => {
          if (selectedCompanyId && row.company_id !== selectedCompanyId) return false;
          if (poolPrintStatusFilter === "PRINTED") return Boolean(row.printed_at);
          if (poolPrintStatusFilter === "UNPRINTED") return !row.printed_at;
          return true;
        },
      ),
    [directDeliveryQrPool, poolPrintStatusFilter, selectedCompanyId],
  );
  const stockAvailableByItem = useMemo(() => {
    const warehouseCompanyById = new Map(scopedWarehouses.map((row) => [row.warehouse_id, row.company_id]));
    const totals = new Map<string, number>();
    scopedStockBalances.forEach((row) => {
      if (selectedCompanyId && warehouseCompanyById.get(row.warehouse_id) !== selectedCompanyId) return;
      totals.set(row.item_id, Number(totals.get(row.item_id) ?? 0) + Number(row.qty_available ?? 0));
    });
    return totals;
  }, [scopedStockBalances, scopedWarehouses, selectedCompanyId]);

  const requisitionLinesByRequisitionId = useMemo(() => {
    const map = new Map<string, PurchaseRequisitionLineRow[]>();
    requisitionLines.forEach((line) => {
      const current = map.get(line.purchase_requisition_id) ?? [];
      current.push(line);
      map.set(line.purchase_requisition_id, current);
    });
    return map;
  }, [requisitionLines]);
  const requisitionById = useMemo(() => new Map(requisitions.map((row) => [row.purchase_requisition_id, row])), [requisitions]);

  const matchesRequisitionScope = useMemo(
    () => (row: PurchaseRequisitionRow) => {
      const lineRows = requisitionLinesByRequisitionId.get(row.purchase_requisition_id) ?? [];
      const isRepairDemand = row.source_type === "REPAIR_DEMAND" || lineRows.some((line) => line.source_type === "REPAIR_DEMAND");
      const matchesDepartment =
        !effectiveDepartmentIds ||
        (isRepairDemand && row.target_warehouse_id ? (!effectiveWarehouseIds || effectiveWarehouseIds.includes(row.target_warehouse_id)) : false) ||
        (row.requested_department_id ? effectiveDepartmentIds.includes(row.requested_department_id) : false) ||
        lineRows.some((line) => line.requested_for_department_id && effectiveDepartmentIds.includes(line.requested_for_department_id));
      const matchesWarehouse = !effectiveWarehouseIds || (row.target_warehouse_id ? effectiveWarehouseIds.includes(row.target_warehouse_id) : false);
      return matchesDepartment && matchesWarehouse;
    },
    [effectiveDepartmentIds, effectiveWarehouseIds, requisitionLinesByRequisitionId],
  );

  const requestVisibleRequisitions = useMemo(() => {
    if (isAdmin) return requisitions;
    if (isWarehouseKeeper) {
      return requisitions.filter((row) => row.created_by === currentUserId || row.submitted_by === currentUserId);
    }
    if (isPurchaseStaff) {
      if (roleOverride) {
        return requisitions.filter(matchesRequisitionScope);
      }
      const hasAssignmentData = requisitions.some((row) => "assigned_purchase_staff_user_id" in row);
      if (!hasAssignmentData) return requisitions;
      return requisitions.filter((row) => row.assigned_purchase_staff_user_id === currentUserId);
    }
    return requisitions.filter((row) => row.created_by === currentUserId || row.submitted_by === currentUserId);
  }, [
    currentUserId,
    isAdmin,
    isPurchaseStaff,
    isWarehouseKeeper,
    matchesRequisitionScope,
    requisitions,
    roleOverride,
  ]);
  const orderVisibleRequisitions = useMemo(() => {
    if (isAdmin) return requisitions;
    if (isPurchaseStaff) {
      if (roleOverride) {
        return requisitions.filter(matchesRequisitionScope);
      }
      const hasAssignmentData = requisitions.some((row) => "assigned_purchase_staff_user_id" in row);
      if (!hasAssignmentData) return requisitions;
      return requisitions.filter((row) => row.assigned_purchase_staff_user_id === currentUserId);
    }
    return [];
  }, [
    currentUserId,
    isAdmin,
    isPurchaseStaff,
    matchesRequisitionScope,
    requisitions,
    roleOverride,
  ]);
  const deliveryVisibleRequisitions = useMemo(() => {
    if (isAdmin) return requisitions;
    if (isPurchaseRunner) {
      return requisitions;
    }
    return [];
  }, [
    isAdmin,
    isPurchaseRunner,
    requisitions,
  ]);
  const warehouseWorkflowRequisitions = useMemo(() => {
    if (isAdmin) return requisitions;
    if (isWarehouseKeeper) {
      if (!hasWarehouseScopeRows) return [];
      return requisitions.filter(matchesRequisitionScope);
    }
    return [];
  }, [hasWarehouseScopeRows, isAdmin, isWarehouseKeeper, matchesRequisitionScope, requisitions]);
  const procurementViewOptions: Array<{ key: ProcurementView; label: string }> = useMemo(() => {
    const options: Array<{ key: ProcurementView; label: string }> = [];
    if (canCreateRequisition || canPlaceOrder) options.push({ key: "REQUISITIONS", label: "Đề xuất" });
    if (canPlaceOrder) options.push({ key: "ORDERS", label: "Đặt hàng" });
    if (canRunDelivery) options.push({ key: "DELIVERY", label: "Giao NCC" });
    if (canReceive) options.push({ key: "RECEIVING", label: "Nhận hàng" });
    if (canPlaceOrder) options.push({ key: "RECONCILE", label: "Đối chiếu bill" });
    if (canPlaceOrder) options.push({ key: "VENDOR_RECONCILE", label: "Đối chiếu NCC" });
    if (canPrintLabels) options.push({ key: "LABELS", label: "Tem QR" });
    return options;
  }, [canCreateRequisition, canPlaceOrder, canPrintLabels, canReceive, canRunDelivery]);

  const resolvedActiveView =
    procurementViewOptions.find((option) => option.key === activeView)?.key ??
    procurementViewOptions[0]?.key ??
    "REQUISITIONS";
  const visibleActiveView = warehouseFloorMode && resolvedActiveView === "ORDERS" ? "RECEIVING" : resolvedActiveView;
  const workflowVisibleRequisitions = useMemo(() => {
    if (resolvedActiveView === "ORDERS") return orderVisibleRequisitions;
    if (resolvedActiveView === "RECONCILE") return orderVisibleRequisitions;
    if (resolvedActiveView === "VENDOR_RECONCILE") return orderVisibleRequisitions;
    if (resolvedActiveView === "DELIVERY") return deliveryVisibleRequisitions;
    if (resolvedActiveView === "RECEIVING" || resolvedActiveView === "LABELS") return warehouseWorkflowRequisitions;
    return requestVisibleRequisitions;
  }, [
    deliveryVisibleRequisitions,
    orderVisibleRequisitions,
    requestVisibleRequisitions,
    resolvedActiveView,
    warehouseWorkflowRequisitions,
  ]);
  const visibleRequisitions = useMemo(
    () => (resolvedActiveView === "REQUISITIONS" ? requestVisibleRequisitions : workflowVisibleRequisitions),
    [requestVisibleRequisitions, resolvedActiveView, workflowVisibleRequisitions],
  );
  const visibleRequisitionIds = useMemo(
    () => new Set(workflowVisibleRequisitions.map((row) => row.purchase_requisition_id)),
    [workflowVisibleRequisitions],
  );
  const visibleRequisitionLines = useMemo(
    () => requisitionLines.filter((row) => visibleRequisitionIds.has(row.purchase_requisition_id)),
    [requisitionLines, visibleRequisitionIds],
  );
  const visiblePurchaseOrders = useMemo(() => {
    if (resolvedActiveView === "DELIVERY" && isPurchaseRunner) {
      return purchaseOrders.filter((row) => Boolean(row.purchase_requisition_id));
    }
    return purchaseOrders.filter((row) => row.purchase_requisition_id && visibleRequisitionIds.has(row.purchase_requisition_id));
  }, [isPurchaseRunner, purchaseOrders, resolvedActiveView, visibleRequisitionIds]);
  const visiblePurchaseOrderIds = useMemo(
    () => new Set(visiblePurchaseOrders.map((row) => row.purchase_order_id)),
    [visiblePurchaseOrders],
  );
  const visiblePurchaseOrderLines = useMemo(
    () => purchaseOrderLines.filter((row) => visiblePurchaseOrderIds.has(row.purchase_order_id)),
    [purchaseOrderLines, visiblePurchaseOrderIds],
  );
  const visibleReceipts = useMemo(
    () => receipts.filter((row) => visiblePurchaseOrderIds.has(row.purchase_order_id)),
    [receipts, visiblePurchaseOrderIds],
  );
  const visibleReceiptIds = useMemo(() => new Set(visibleReceipts.map((row) => row.purchase_receipt_id)), [visibleReceipts]);
  const visibleReceiptLines = useMemo(
    () => receiptLines.filter((row) => visibleReceiptIds.has(row.purchase_receipt_id)),
    [receiptLines, visibleReceiptIds],
  );
  const visiblePurchaseRequisitionLineIds = useMemo(
    () => new Set(visiblePurchaseOrderLines.map((row) => row.purchase_requisition_line_id).filter(Boolean)),
    [visiblePurchaseOrderLines],
  );
  const deliveryReceiptHasVisibleOrderLine = useCallback(
    (receiptId: string) =>
      deliveryReceiptLines.some(
        (line) =>
          line.purchase_delivery_receipt_id === receiptId &&
          visiblePurchaseRequisitionLineIds.has(line.purchase_requisition_line_id),
      ),
    [deliveryReceiptLines, visiblePurchaseRequisitionLineIds],
  );
  const visibleDeliveryReceipts = useMemo(
    () =>
      deliveryReceipts.filter(
        (row) => visibleRequisitionIds.has(row.purchase_requisition_id) || deliveryReceiptHasVisibleOrderLine(row.purchase_delivery_receipt_id),
      ),
    [deliveryReceiptHasVisibleOrderLine, deliveryReceipts, visibleRequisitionIds],
  );
  const visibleDeliveryReceiptIds = useMemo(
    () => new Set(visibleDeliveryReceipts.map((row) => row.purchase_delivery_receipt_id)),
    [visibleDeliveryReceipts],
  );
  const visibleDeliveryReceiptLines = useMemo(
    () => deliveryReceiptLines.filter((row) => visibleDeliveryReceiptIds.has(row.purchase_delivery_receipt_id)),
    [deliveryReceiptLines, visibleDeliveryReceiptIds],
  );
  const visibleDeliveryReceiptDocuments = useMemo(
    () => deliveryReceiptDocuments.filter((row) => visibleDeliveryReceiptIds.has(row.purchase_delivery_receipt_id)),
    [deliveryReceiptDocuments, visibleDeliveryReceiptIds],
  );
  const requisitionCoverageByRepairPartRequest = useMemo(() => {
    const totals = new Map<string, number>();
    requisitionLines.forEach((line) => {
      if (!line.source_repair_part_request_id) return;
      totals.set(
        line.source_repair_part_request_id,
        Number(totals.get(line.source_repair_part_request_id) ?? 0) + Number(line.ordered_qty ?? 0),
      );
    });
    return totals;
  }, [requisitionLines]);

  const lowStockSuggestions = useMemo<LowStockSuggestion[]>(() => {
    return items
      .filter((item) => item.is_active && item.manage_method !== "SERVICE" && Number(item.min_stock_qty ?? 0) > 0)
      .map((item) => {
        const availableQty = Number(stockAvailableByItem.get(item.item_id) ?? 0);
        const minQty = Number(item.min_stock_qty ?? 0);
        const reorderQty = Number(item.reorder_qty ?? 0);
        return {
          availableQty,
          item,
          suggestedQty: reorderQty > 0 ? reorderQty : Math.max(minQty - availableQty, 0),
        };
      })
      .filter((row) => row.availableQty < Number(row.item.min_stock_qty ?? 0) && row.suggestedQty > 0)
      .sort((left, right) => left.item.item_code.localeCompare(right.item.item_code));
  }, [items, stockAvailableByItem]);

  const repairDemandSuggestions = useMemo<RepairDemandSuggestion[]>(() => {
    return repairPartRequests
      .map((request) => {
        const repair = repairRequestById.get(request.repair_id);
        const asset = repair?.asset?.[0] ?? (repair?.asset_id ? repairAssetById.get(repair.asset_id) ?? null : null);
        const issue = request.repair_issue_id ? repairIssueById.get(request.repair_issue_id) : null;
        const coveredQty = Number(requisitionCoverageByRepairPartRequest.get(request.repair_part_request_id) ?? 0);
        const remainingQty = Math.max(Number(request.qty_requested ?? 0) - Number(request.qty_issued ?? 0) - coveredQty, 0);
        const manualLabel = canonicalizeManualItemName(request.manual_item_name ?? "");
        const mergeKey = request.item_id ? `item:${request.item_id}` : `manual:${request.normalized_requested_name || normalizeManualItemInput(manualLabel)}`;
        return {
          assetLabel: asset
            ? `${asset.asset_code} - ${asset.asset_name}`
            : repair?.asset_id
              ? `Tài sản ${repair.asset_id.slice(0, 8)}`
              : "Tài sản chưa khai báo",
          issueLabel: issue ? `#${issue.issue_seq} ${issue.title}` : "Không rõ hạng mục",
          item: request.item_id ? itemById.get(request.item_id) ?? null : null,
          issueId: issue?.repair_issue_id ?? null,
          manualLabel: manualLabel || null,
          mergeKey,
          plateNo: asset?.plate_no ?? null,
          remainingQty,
          repairCode: repair?.repair_code ?? "-",
          repairId: request.repair_id,
          repairPartRequest: request,
          sourceDepartmentId: asset?.department_id ? String(asset.department_id) : null,
          symptoms: repair?.symptoms ?? "",
        };
      })
      .filter((row) => (row.item || row.manualLabel) && row.remainingQty > 0 && (!selectedCompanyId || repairRequestById.get(row.repairPartRequest.repair_id)?.company_id === selectedCompanyId))
      .sort((left, right) => String(right.repairCode).localeCompare(String(left.repairCode)));
  }, [itemById, repairAssetById, repairIssueById, repairPartRequests, repairRequestById, requisitionCoverageByRepairPartRequest, selectedCompanyId]);
  const visibleRepairDemandSuggestions = useMemo(
    () => (canManageRepairPartsFlow ? repairDemandSuggestions : []),
    [canManageRepairPartsFlow, repairDemandSuggestions],
  );
  const isRepairSuggestionPanelOpen = requisitionSuggestionPanels.repair ?? visibleRepairDemandSuggestions.length > 0;
  const isStockSuggestionPanelOpen = requisitionSuggestionPanels.stock ?? lowStockSuggestions.length > 0;

  const repairDemandTotalsByItem = useMemo(() => {
    const totals = new Map<string, number>();
    visibleRepairDemandSuggestions.forEach((suggestion) => {
      totals.set(
        suggestion.mergeKey,
        Number(totals.get(suggestion.mergeKey) ?? 0) + Number(suggestion.remainingQty ?? 0),
      );
    });
    return totals;
  }, [visibleRepairDemandSuggestions]);

  const sortedRequisitions = useMemo(() => sortByNewest(visibleRequisitions), [visibleRequisitions]);
  const selectedRequisition = useMemo(
    () => visibleRequisitions.find((row) => row.purchase_requisition_id === selectedRequisitionId) ?? null,
    [selectedRequisitionId, visibleRequisitions],
  );

  const selectedRequisitionLines = useMemo(
    () =>
      visibleRequisitionLines.filter((row) => row.purchase_requisition_id === selectedRequisitionId),
    [selectedRequisitionId, visibleRequisitionLines],
  );
  const requisitionLinesById = useMemo(() => {
    const map = new Map<string, PurchaseRequisitionLineRow[]>();
    visibleRequisitionLines.forEach((line) => {
      const current = map.get(line.purchase_requisition_id) ?? [];
      current.push(line);
      map.set(line.purchase_requisition_id, current);
    });
    return map;
  }, [visibleRequisitionLines]);
  const requisitionLineById = useMemo(
    () => new Map(visibleRequisitionLines.map((line) => [line.purchase_requisition_line_id, line])),
    [visibleRequisitionLines],
  );

  const selectedDeliveryOrder = useMemo(
    () => visiblePurchaseOrders.find((row) => row.purchase_order_id === selectedOrderId) ?? null,
    [selectedOrderId, visiblePurchaseOrders],
  );
  const visibleOrderById = useMemo(
    () => new Map(visiblePurchaseOrders.map((row) => [row.purchase_order_id, row])),
    [visiblePurchaseOrders],
  );
  const deliveryRequisitionId = selectedDeliveryOrder?.purchase_requisition_id ?? selectedRequisitionId;
  const selectedDeliveryRequisition = useMemo(
    () => visibleRequisitions.find((row) => row.purchase_requisition_id === deliveryRequisitionId) ?? null,
    [deliveryRequisitionId, visibleRequisitions],
  );
  const selectedDeliveryRequisitionLines = useMemo(
    () => visibleRequisitionLines.filter((row) => row.purchase_requisition_id === deliveryRequisitionId),
    [deliveryRequisitionId, visibleRequisitionLines],
  );
  const selectedDeliveryReceiptsForOrder = useMemo(
    () => visibleDeliveryReceipts.filter((row) => row.purchase_requisition_id === deliveryRequisitionId),
    [deliveryRequisitionId, visibleDeliveryReceipts],
  );
  const deliveryReceiptLinesByReceiptId = useMemo(() => {
    const map = new Map<string, DeliveryReceiptLineRow[]>();
    visibleDeliveryReceiptLines.forEach((line) => {
      const current = map.get(line.purchase_delivery_receipt_id) ?? [];
      current.push(line);
      map.set(line.purchase_delivery_receipt_id, current);
    });
    return map;
  }, [visibleDeliveryReceiptLines]);
  const deliveryReceiptDocumentsByReceiptId = useMemo(() => {
    const map = new Map<string, DeliveryReceiptDocumentRow[]>();
    visibleDeliveryReceiptDocuments.forEach((row) => {
      const current = map.get(row.purchase_delivery_receipt_id) ?? [];
      current.push(row);
      map.set(row.purchase_delivery_receipt_id, current);
    });
    return map;
  }, [visibleDeliveryReceiptDocuments]);
  const activeDocumentPreview = useMemo(
    () => documentPreviewItems.find((item) => item.id === activeDocumentPreviewId) ?? documentPreviewItems[0] ?? null,
    [activeDocumentPreviewId, documentPreviewItems],
  );
  const isActiveDocumentPreviewBroken = activeDocumentPreview ? brokenDocumentPreviewIds.includes(activeDocumentPreview.id) : false;
  const receiptDocumentsByReceiptId = useMemo(() => {
    const map = new Map<string, PurchaseReceiptDocumentRow[]>();
    receiptDocuments.forEach((row) => {
      const current = map.get(row.purchase_receipt_id) ?? [];
      current.push(row);
      map.set(row.purchase_receipt_id, current);
    });
    return map;
  }, [receiptDocuments]);
  const resolvedLineFlowDrafts = useMemo(() => {
    const next: Record<string, LineFlowDraft> = {};
    selectedRequisitionLines.forEach((line) => {
      const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
      const nature = lineFlowDrafts[line.purchase_requisition_line_id]?.nature ?? line.purchase_nature_final ?? line.purchase_nature_suggested ?? deriveDefaultNature(item);
      next[line.purchase_requisition_line_id] = {
        accounting:
          lineFlowDrafts[line.purchase_requisition_line_id]?.accounting ??
          line.accounting_treatment_final ??
          line.accounting_treatment_suggested ??
          deriveDefaultAccounting(nature, item),
        delivery:
          lineFlowDrafts[line.purchase_requisition_line_id]?.delivery ??
          line.delivery_mode_final ??
          line.delivery_mode_requested ??
          deriveDefaultDelivery(nature),
        nature,
        receiverLabel: lineFlowDrafts[line.purchase_requisition_line_id]?.receiverLabel ?? line.receiver_label ?? "",
        tracking:
          lineFlowDrafts[line.purchase_requisition_line_id]?.tracking ??
          line.tracking_mode_final ??
          line.tracking_mode_suggested ??
          deriveDefaultTracking(item),
      };
    });
    return next;
  }, [itemById, lineFlowDrafts, selectedRequisitionLines]);
  const deliverySentByRequisitionLineId = useMemo(() => {
    const totals = new Map<string, number>();
    deliveryReceiptLines.forEach((line) => {
      totals.set(
        line.purchase_requisition_line_id,
        Number(totals.get(line.purchase_requisition_line_id) ?? 0) + Number(line.qty_sent ?? 0),
      );
    });
    return totals;
  }, [deliveryReceiptLines]);
  const vendorDeliveryCandidateOrders = useMemo(
    () =>
      visiblePurchaseOrders.filter((order) => {
        if (order.status === "COMPLETED" || order.status === "CANCELLED") return false;
        if (runnerVendorId && order.vendor_id && order.vendor_id !== runnerVendorId) return false;
        const orderLines = visiblePurchaseOrderLines.filter((line) => line.purchase_order_id === order.purchase_order_id);
        return orderLines.some((orderLine) => {
          if (!orderLine.purchase_requisition_line_id) return false;
          const deliveredQty = Number(deliverySentByRequisitionLineId.get(orderLine.purchase_requisition_line_id) ?? 0);
          return Math.max(Number(orderLine.qty_ordered ?? 0) - deliveredQty, 0) > 0;
        });
      }),
    [deliverySentByRequisitionLineId, runnerVendorId, visiblePurchaseOrders, visiblePurchaseOrderLines],
  );
  const vendorDeliveryCandidateOrderLinesByOrderId = useMemo(() => {
    const grouped = new Map<string, VendorDeliveryOrderLine[]>();
    vendorDeliveryCandidateOrders.forEach((order) => {
      const rows = visiblePurchaseOrderLines
        .filter((orderLine) => orderLine.purchase_order_id === order.purchase_order_id)
        .map((orderLine) => {
          const line = orderLine.purchase_requisition_line_id ? requisitionLineById.get(orderLine.purchase_requisition_line_id) ?? null : null;
          if (!line) return null;
          const deliveredQty = Number(deliverySentByRequisitionLineId.get(line.purchase_requisition_line_id) ?? 0);
          const requestedQty = Number(orderLine.qty_ordered ?? line.requested_qty ?? 0);
          const outstandingQty = Math.max(requestedQty - deliveredQty, 0);
          if (outstandingQty <= 0) return null;
          return {
            deliveredQty,
            item: line.item_id ? itemById.get(line.item_id) ?? null : null,
            line,
            order,
            orderLine,
            outstandingQty,
            requisition: requisitionById.get(line.purchase_requisition_id) ?? null,
            requestedQty,
          };
        })
        .filter((row): row is VendorDeliveryOrderLine => Boolean(row));
      grouped.set(order.purchase_order_id, rows);
    });
    return grouped;
  }, [
    deliverySentByRequisitionLineId,
    itemById,
    requisitionById,
    requisitionLineById,
    vendorDeliveryCandidateOrders,
    visiblePurchaseOrderLines,
  ]);
  const vendorNeededItemGroups = useMemo<VendorNeededItemGroup[]>(() => {
    const groups = new Map<string, VendorNeededItemGroup>();
    vendorDeliveryCandidateOrders.forEach((order) => {
      const vendorId = order.vendor_id ?? "__no_vendor__";
      const vendorName = vendorById.get(order.vendor_id ?? "")?.vendor_name ?? "Chưa chốt NCC";
      const lines = vendorDeliveryCandidateOrderLinesByOrderId.get(order.purchase_order_id) ?? [];
      lines.forEach((lineRow) => {
        const itemKey = getRequisitionLineItemKey(lineRow.line);
        const key = `${vendorId}__${itemKey}`;
        const current = groups.get(key);
        if (!current) {
          groups.set(key, {
            item: lineRow.item,
            itemKey,
            itemName: labelRequisitionLineItemName(lineRow.line, lineRow.item),
            key,
            lines: [lineRow],
            orderCount: 1,
            totalDeliveredQty: lineRow.deliveredQty,
            totalOutstandingQty: lineRow.outstandingQty,
            totalRequestedQty: lineRow.requestedQty,
            vendorId,
            vendorName,
          });
          return;
        }
        current.lines.push(lineRow);
        current.totalDeliveredQty += lineRow.deliveredQty;
        current.totalOutstandingQty += lineRow.outstandingQty;
        current.totalRequestedQty += lineRow.requestedQty;
        current.orderCount = new Set(current.lines.map((row) => row.order.purchase_order_id)).size;
      });
    });
    return Array.from(groups.values()).sort((left, right) => {
      const vendorCompare = left.vendorName.localeCompare(right.vendorName, "vi");
      if (vendorCompare !== 0) return vendorCompare;
      return left.itemName.localeCompare(right.itemName, "vi");
    });
  }, [vendorById, vendorDeliveryCandidateOrderLinesByOrderId, vendorDeliveryCandidateOrders]);
  const selectedVendorNeededItemKeySet = useMemo(
    () => new Set(selectedVendorNeededItemKeys),
    [selectedVendorNeededItemKeys],
  );
  const visibleVendorDeliveryCandidateOrders = useMemo(() => {
    if (selectedVendorNeededItemKeys.length === 0) return vendorDeliveryCandidateOrders;
    return vendorDeliveryCandidateOrders.filter((order) =>
      (vendorDeliveryCandidateOrderLinesByOrderId.get(order.purchase_order_id) ?? []).some((row) =>
        selectedVendorNeededItemKeySet.has(`${order.vendor_id ?? "__no_vendor__"}__${getRequisitionLineItemKey(row.line)}`),
      ),
    );
  }, [
    selectedVendorNeededItemKeySet,
    selectedVendorNeededItemKeys.length,
    vendorDeliveryCandidateOrderLinesByOrderId,
    vendorDeliveryCandidateOrders,
  ]);
  const selectedVendorDeliveryOrderIdSet = useMemo(
    () => new Set(selectedVendorDeliveryOrderIds),
    [selectedVendorDeliveryOrderIds],
  );
  const selectedVendorDeliveryOrders = useMemo(
    () => vendorDeliveryCandidateOrders.filter((order) => selectedVendorDeliveryOrderIdSet.has(order.purchase_order_id)),
    [selectedVendorDeliveryOrderIdSet, vendorDeliveryCandidateOrders],
  );
  const vendorDeliveryOrderLines = useMemo<VendorDeliveryOrderLine[]>(() => {
    return selectedVendorDeliveryOrders.flatMap((order) =>
      visiblePurchaseOrderLines
        .filter((orderLine) => orderLine.purchase_order_id === order.purchase_order_id)
        .map((orderLine) => {
          const line = orderLine.purchase_requisition_line_id ? requisitionLineById.get(orderLine.purchase_requisition_line_id) ?? null : null;
          if (!line) return null;
          const deliveredQty = Number(deliverySentByRequisitionLineId.get(line.purchase_requisition_line_id) ?? 0);
          const requestedQty = Number(orderLine.qty_ordered ?? line.requested_qty ?? 0);
          const outstandingQty = Math.max(requestedQty - deliveredQty, 0);
          if (outstandingQty <= 0) return null;
          return {
            deliveredQty,
            item: line.item_id ? itemById.get(line.item_id) ?? null : null,
            line,
            order,
            orderLine,
            outstandingQty,
            requisition: requisitionById.get(line.purchase_requisition_id) ?? null,
            requestedQty,
          };
        })
        .filter((row): row is VendorDeliveryOrderLine => Boolean(row)),
    );
  }, [
    deliverySentByRequisitionLineId,
    itemById,
    requisitionById,
    requisitionLineById,
    selectedVendorDeliveryOrders,
    visiblePurchaseOrderLines,
  ]);
  const resolvedOrderQtyDrafts = useMemo(() => {
    const next: Record<string, OrderQtyDraft> = {};
    selectedRequisitionLines.forEach((line) => {
      next[line.purchase_requisition_line_id] = {
        qtyToOrder: orderQtyDrafts[line.purchase_requisition_line_id]?.qtyToOrder ?? String(Number(line.requested_qty ?? 0)),
      };
    });
    return next;
  }, [orderQtyDrafts, selectedRequisitionLines]);
  const resolvedRunnerLineDrafts = useMemo(() => {
    const next: Record<string, DeliveryRunnerLineDraft> = {};
    selectedDeliveryRequisitionLines.forEach((line) => {
      const outstandingQty = Math.max(Number(line.requested_qty ?? 0) - Number(deliverySentByRequisitionLineId.get(line.purchase_requisition_line_id) ?? 0), 0);
      const lineItem = line.item_id ? itemById.get(line.item_id) ?? null : null;
      const lineNature =
        resolvedLineFlowDrafts[line.purchase_requisition_line_id]?.nature ??
        line.purchase_nature_final ??
        line.purchase_nature_suggested ??
        deriveDefaultNature(lineItem);
      const defaultDelivery = deriveDefaultDelivery(lineNature);
      next[line.purchase_requisition_line_id] = {
        afterDeliveryAction:
          runnerLineDrafts[line.purchase_requisition_line_id]?.afterDeliveryAction ?? deriveDefaultAfterDeliveryAction(lineNature),
        activationRows: (runnerLineDrafts[line.purchase_requisition_line_id]?.activationRows ?? []).slice(
          0,
          Math.max(Number(runnerLineDrafts[line.purchase_requisition_line_id]?.directQty ?? 0), 0),
        ),
        directQty:
          runnerLineDrafts[line.purchase_requisition_line_id]?.directQty ??
          (defaultDelivery !== "TO_WAREHOUSE" && outstandingQty > 0 ? String(outstandingQty) : "0"),
        expectedReturnAt: runnerLineDrafts[line.purchase_requisition_line_id]?.expectedReturnAt ?? "",
        include: runnerLineDrafts[line.purchase_requisition_line_id]?.include ?? outstandingQty > 0,
        note: runnerLineDrafts[line.purchase_requisition_line_id]?.note ?? "",
        receiverDepartmentId:
          runnerLineDrafts[line.purchase_requisition_line_id]?.receiverDepartmentId ?? line.requested_for_department_id ?? "",
        receiverName: runnerLineDrafts[line.purchase_requisition_line_id]?.receiverName ?? line.receiver_label ?? "",
        qtySent: runnerLineDrafts[line.purchase_requisition_line_id]?.qtySent ?? (outstandingQty > 0 ? String(outstandingQty) : "0"),
      };
    });
    return next;
  }, [deliverySentByRequisitionLineId, itemById, resolvedLineFlowDrafts, runnerLineDrafts, selectedDeliveryRequisitionLines]);
  const deliveryAggregateGroups = useMemo(() => {
    const grouped = new Map<string, DeliveryAggregateGroup>();
    visiblePurchaseOrderLines.forEach((orderLine) => {
      const order = visibleOrderById.get(orderLine.purchase_order_id) ?? null;
      if (!order || order.status === "COMPLETED" || order.status === "CANCELLED") return;
      const line = requisitionLineById.get(orderLine.purchase_requisition_line_id ?? "") ?? null;
      if (!line?.item_id) return;
      const outstandingQty = Math.max(Number(line.requested_qty ?? 0) - Number(deliverySentByRequisitionLineId.get(line.purchase_requisition_line_id) ?? 0), 0);
      if (outstandingQty <= 0) return;
      const requisition = requisitions.find((row) => row.purchase_requisition_id === line.purchase_requisition_id) ?? null;
      const requesterUserId = requisition?.created_by || requisition?.submitted_by || line.requested_by_user_id || "";
      const requesterName = getUserDisplayName(requesterUserId) || "Chưa rõ người đề xuất";
      const item = itemById.get(line.item_id) ?? null;
      const purchaseNature = line.purchase_nature_final ?? line.purchase_nature_suggested ?? deriveDefaultNature(item);
      const trackingMode = line.tracking_mode_final ?? line.tracking_mode_suggested ?? deriveDefaultTracking(item);
      const key = [
        line.item_id,
        requesterUserId || requesterName,
        purchaseNature,
        trackingMode,
        order.company_id,
      ].join("__");
      const current = grouped.get(key);
      const member: DeliveryAggregateMember = {
        deliveredQty: Number(deliverySentByRequisitionLineId.get(line.purchase_requisition_line_id) ?? 0),
        item,
        line,
        order,
        outstandingQty,
        requesterName,
        requestedQty: Number(line.requested_qty ?? 0),
        requisition,
      };
      if (!current) {
        grouped.set(key, {
          item,
          item_id: line.item_id,
          key,
          members: [member],
          purchaseNature,
          receiverDepartmentId: line.requested_for_department_id ?? "",
          receiverName: line.receiver_label ?? "",
          requestCount: 1,
          requesterName,
          requesterUserId,
          totalDeliveredQty: member.deliveredQty,
          totalOutstandingQty: member.outstandingQty,
          totalRequestedQty: member.requestedQty,
          trackingMode,
        });
        return;
      }
      current.members.push(member);
      current.totalDeliveredQty += member.deliveredQty;
      current.totalOutstandingQty += member.outstandingQty;
      current.totalRequestedQty += member.requestedQty;
      current.requestCount += 1;
      if (!current.receiverName && line.receiver_label) current.receiverName = line.receiver_label;
      if (!current.receiverDepartmentId && line.requested_for_department_id) current.receiverDepartmentId = line.requested_for_department_id;
    });
    return Array.from(grouped.values())
      .map((group) => ({
        ...group,
        members: [...group.members].sort((left, right) => {
          const leftStamp = left.requisition?.created_at ?? left.order.created_at ?? "";
          const rightStamp = right.requisition?.created_at ?? right.order.created_at ?? "";
          const stampCompare = String(leftStamp).localeCompare(String(rightStamp));
          if (stampCompare !== 0) return stampCompare;
          return String(left.line.purchase_requisition_line_id).localeCompare(String(right.line.purchase_requisition_line_id));
        }),
      }))
      .sort((left, right) => {
        const requesterCompare = left.requesterName.localeCompare(right.requesterName, "vi");
        if (requesterCompare !== 0) return requesterCompare;
        return labelItem(left.item).localeCompare(labelItem(right.item), "vi");
      });
  }, [deliverySentByRequisitionLineId, getUserDisplayName, itemById, requisitionLineById, requisitions, visibleOrderById, visiblePurchaseOrderLines]);
  const selectedDeliveryAggregate = useMemo(
    () => deliveryAggregateGroups.find((group) => group.key === selectedDeliveryAggregateKey) ?? null,
    [deliveryAggregateGroups, selectedDeliveryAggregateKey],
  );
  const selectedDeliveryReceiptsForAggregate = useMemo(() => {
    if (!selectedDeliveryAggregate) return [] as DeliveryReceiptRow[];
    const aggregateLineIds = new Set(
      selectedDeliveryAggregate.members.map((member) => member.line.purchase_requisition_line_id),
    );
    return visibleDeliveryReceipts.filter((receipt) =>
      (deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? []).some((line) =>
        aggregateLineIds.has(line.purchase_requisition_line_id),
      ),
    );
  }, [deliveryReceiptLinesByReceiptId, selectedDeliveryAggregate, visibleDeliveryReceipts]);
  const resolvedAggregateRunnerDrafts = useMemo(() => {
    const next: Record<string, DeliveryRunnerLineDraft> = {};
    deliveryAggregateGroups.forEach((group) => {
      const defaultDelivery = deriveDefaultDelivery(group.purchaseNature);
      next[group.key] = {
        afterDeliveryAction:
          runnerLineDrafts[group.key]?.afterDeliveryAction ?? deriveDefaultAfterDeliveryAction(group.purchaseNature),
        activationRows: (runnerLineDrafts[group.key]?.activationRows ?? []).slice(
          0,
          Math.max(Number(runnerLineDrafts[group.key]?.directQty ?? 0), 0),
        ),
        directQty:
          runnerLineDrafts[group.key]?.directQty ??
          (defaultDelivery !== "TO_WAREHOUSE" && group.totalOutstandingQty > 0 ? String(group.totalOutstandingQty) : "0"),
        expectedReturnAt: runnerLineDrafts[group.key]?.expectedReturnAt ?? "",
        include: runnerLineDrafts[group.key]?.include ?? group.totalOutstandingQty > 0,
        note: runnerLineDrafts[group.key]?.note ?? "",
        receiverDepartmentId:
          runnerLineDrafts[group.key]?.receiverDepartmentId ?? group.receiverDepartmentId,
        receiverName: runnerLineDrafts[group.key]?.receiverName ?? group.receiverName,
        qtySent:
          runnerLineDrafts[group.key]?.qtySent ?? (group.totalOutstandingQty > 0 ? String(group.totalOutstandingQty) : "0"),
      };
    });
    return next;
  }, [deliveryAggregateGroups, runnerLineDrafts]);
  const resolvedVendorRunnerLineDrafts = useMemo(() => {
    const next: Record<string, DeliveryRunnerLineDraft> = {};
    const selectedNeededKeys = new Set(selectedVendorNeededItemKeys);
    vendorDeliveryOrderLines.forEach(({ line, outstandingQty, item, order }) => {
      const lineNature = line.purchase_nature_final ?? line.purchase_nature_suggested ?? deriveDefaultNature(item);
      const defaultDelivery = deriveDefaultDelivery(lineNature);
      const vendorId = order.vendor_id ?? "__no_vendor__";
      const shouldAutoFill = selectedNeededKeys.has(`${vendorId}__${getRequisitionLineItemKey(line)}`);
      next[line.purchase_requisition_line_id] = {
        afterDeliveryAction:
          runnerLineDrafts[line.purchase_requisition_line_id]?.afterDeliveryAction ?? deriveDefaultAfterDeliveryAction(lineNature),
        activationRows: (runnerLineDrafts[line.purchase_requisition_line_id]?.activationRows ?? []).slice(
          0,
          Math.max(Number(runnerLineDrafts[line.purchase_requisition_line_id]?.directQty ?? 0), 0),
        ),
        directQty:
          runnerLineDrafts[line.purchase_requisition_line_id]?.directQty ??
          (defaultDelivery !== "TO_WAREHOUSE" && outstandingQty > 0 ? String(outstandingQty) : "0"),
        expectedReturnAt: runnerLineDrafts[line.purchase_requisition_line_id]?.expectedReturnAt ?? "",
        include: runnerLineDrafts[line.purchase_requisition_line_id]?.include ?? outstandingQty > 0,
        note: runnerLineDrafts[line.purchase_requisition_line_id]?.note ?? "",
        receiverDepartmentId:
          runnerLineDrafts[line.purchase_requisition_line_id]?.receiverDepartmentId ?? line.requested_for_department_id ?? "",
        receiverName: runnerLineDrafts[line.purchase_requisition_line_id]?.receiverName ?? line.receiver_label ?? "",
        qtySent:
          runnerLineDrafts[line.purchase_requisition_line_id]?.qtySent ??
          (shouldAutoFill && outstandingQty > 0 ? String(outstandingQty) : "0"),
      };
    });
    return next;
  }, [runnerLineDrafts, selectedVendorNeededItemKeys, vendorDeliveryOrderLines]);
  const resolvedRunnerDraftDefaults = useMemo(
    () => ({
      ...resolvedRunnerLineDrafts,
      ...resolvedAggregateRunnerDrafts,
      ...resolvedVendorRunnerLineDrafts,
    }),
    [resolvedAggregateRunnerDrafts, resolvedRunnerLineDrafts, resolvedVendorRunnerLineDrafts],
  );
  const vendorDeliveryIncludedRows = useMemo(
    () =>
      vendorDeliveryOrderLines
        .map((row) => {
          const draft = resolvedVendorRunnerLineDrafts[row.line.purchase_requisition_line_id];
          const qtySent = Number(draft?.qtySent ?? 0);
          const directQty = Number(draft?.directQty ?? 0);
          return { ...row, directQty, draft, qtySent };
        })
        .filter((row) => row.qtySent > 0),
    [resolvedVendorRunnerLineDrafts, vendorDeliveryOrderLines],
  );
  const vendorDeliveryConfirmationRows = useMemo(() => {
    const grouped = new Map<string, { itemName: string; qty: number }>();
    vendorDeliveryIncludedRows.forEach((row) => {
      const key = getRequisitionLineItemKey(row.line);
      const current = grouped.get(key);
      if (!current) {
        grouped.set(key, {
          itemName: labelRequisitionLineItemName(row.line, row.item),
          qty: row.qtySent,
        });
        return;
      }
      current.qty += row.qtySent;
    });
    return Array.from(grouped.values()).sort((left, right) => left.itemName.localeCompare(right.itemName, "vi"));
  }, [vendorDeliveryIncludedRows]);
  const activatedRunnerPoolCodes = useMemo(() => {
    const codes = new Set<string>();
    Object.values(resolvedRunnerDraftDefaults).forEach((draft) => {
      (draft.activationRows ?? []).forEach((row) => {
        const normalized = normalizeDirectDeliveryQrCode(row.qr_code);
        if (normalized) codes.add(normalized);
      });
    });
    return codes;
  }, [resolvedRunnerDraftDefaults]);

  const sortedDeliveryAggregateGroups = useMemo(
    () =>
      [...deliveryAggregateGroups].sort((left, right) => {
        const requesterDiff = left.requesterName.localeCompare(right.requesterName, "vi");
        if (requesterDiff !== 0) return requesterDiff;
        return labelItem(left.item).localeCompare(labelItem(right.item), "vi");
      }),
    [deliveryAggregateGroups],
  );

  const sortedOrders = useMemo(
    () =>
      [...visiblePurchaseOrders].sort((left, right) => {
        const rankDiff = purchaseOrderStatusRank[left.status] - purchaseOrderStatusRank[right.status];
        if (rankDiff !== 0) return rankDiff;
        return String(right.completed_at ?? "").localeCompare(String(left.completed_at ?? ""));
      }),
    [visiblePurchaseOrders],
  );
  const receivingOrders = useMemo(
    () => sortedOrders.filter((row) => receivingStatusFilters.includes(row.status)),
    [receivingStatusFilters, sortedOrders],
  );
  const receivingStatusFilterSummary = useMemo(() => {
    if (receivingStatusFilters.length === receivingStatusFilterOptions.length) return "Tất cả trạng thái";
    const labels = receivingStatusFilterOptions
      .filter((option) => receivingStatusFilters.includes(option.status))
      .map((option) => option.label);
    return labels.length > 0 ? labels.join(", ") : "Chưa chọn trạng thái";
  }, [receivingStatusFilters]);
  const reconcileOrderRows = useMemo(
    () =>
      sortedOrders.map((row) => {
        const sourceRequisition = row.purchase_requisition_id ? requisitionById.get(row.purchase_requisition_id) ?? null : null;
        const requesterName =
          getUserDisplayName(sourceRequisition?.created_by) || getUserDisplayName(sourceRequisition?.submitted_by) || "-";
        const requestDate = formatOperationDate(sourceRequisition?.created_at ?? sourceRequisition?.submitted_at ?? null) || "-";
        const deliveryCount = visibleDeliveryReceipts.filter(
          (receipt) => receipt.purchase_requisition_id === (row.purchase_requisition_id ?? ""),
        ).length;
        return {
          deliveryCount,
          purchase_order_code: row.purchase_order_code,
          purchase_order_id: row.purchase_order_id,
          requestDate,
          requesterName,
        };
      }),
    [getUserDisplayName, requisitionById, sortedOrders, visibleDeliveryReceipts],
  );
  const visibleDeliveryOrders = useMemo(
    () => sortedOrders.filter((row) => row.status !== "COMPLETED" && row.status !== "CANCELLED"),
    [sortedOrders],
  );
  const vendorDeliveryRecentReceipts = useMemo(() => {
    const relevantPurchaseOrderIds = new Set(visibleDeliveryOrders.map((order) => order.purchase_order_id));
    const relevantRequisitionIds = new Set(
      visibleDeliveryOrders
        .map((order) => order.purchase_requisition_id)
        .filter((id): id is string => Boolean(id)),
    );

    return visibleDeliveryReceipts
      .filter((receipt) => {
        if (runnerVendorId && receipt.vendor_id !== runnerVendorId) return false;
        if (!isAdmin && currentUserId && receipt.runner_user_id && receipt.runner_user_id !== currentUserId) return false;
        if (!isAdmin && currentUserId && !receipt.runner_user_id && receipt.created_by && receipt.created_by !== currentUserId) return false;
        if (receipt.purchase_requisition_id && relevantRequisitionIds.has(receipt.purchase_requisition_id)) return true;
        const lines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
        return lines.some((line) => {
          const requisitionLine = requisitionLineById.get(line.purchase_requisition_line_id);
          if (requisitionLine?.purchase_requisition_id && relevantRequisitionIds.has(requisitionLine.purchase_requisition_id)) return true;
          const relatedOrderLine = visiblePurchaseOrderLines.find(
            (orderLine) => orderLine.purchase_requisition_line_id === line.purchase_requisition_line_id,
          );
          return Boolean(relatedOrderLine && relevantPurchaseOrderIds.has(relatedOrderLine.purchase_order_id));
        });
      })
      .sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)))
      .slice(0, 20);
  }, [
    currentUserId,
    deliveryReceiptLinesByReceiptId,
    isAdmin,
    requisitionLineById,
    runnerVendorId,
    visibleDeliveryOrders,
    visibleDeliveryReceipts,
    visiblePurchaseOrderLines,
  ]);
  const selectedDeliveryReceiptsForCurrentView = useMemo(
    () => {
      if (deliveryListMode === "VENDOR_RECEIPT") return vendorDeliveryRecentReceipts;
      return deliveryListMode === "AGGREGATED_ITEMS"
        ? selectedDeliveryReceiptsForAggregate
        : selectedDeliveryReceiptsForOrder;
    },
    [deliveryListMode, selectedDeliveryReceiptsForAggregate, selectedDeliveryReceiptsForOrder, vendorDeliveryRecentReceipts],
  );
  const effectiveSelectedDeliveryReceiptIdForCurrentView =
    deliveryListMode === "VENDOR_RECEIPT"
      ? selectedDeliveryReceiptId
      : selectedDeliveryReceiptId || selectedDeliveryReceiptsForCurrentView[0]?.purchase_delivery_receipt_id || "";
  const selectedDeliveryReceiptForCurrentView = useMemo(
    () =>
      selectedDeliveryReceiptsForCurrentView.find(
        (row) => row.purchase_delivery_receipt_id === effectiveSelectedDeliveryReceiptIdForCurrentView,
      ) ?? null,
    [effectiveSelectedDeliveryReceiptIdForCurrentView, selectedDeliveryReceiptsForCurrentView],
  );
  const selectedDeliveryReceiptLinesForCurrentView = useMemo(
    () => deliveryReceiptLinesByReceiptId.get(effectiveSelectedDeliveryReceiptIdForCurrentView) ?? [],
    [deliveryReceiptLinesByReceiptId, effectiveSelectedDeliveryReceiptIdForCurrentView],
  );
  const selectedDeliveryReceiptDocumentsForCurrentView = useMemo(
    () => deliveryReceiptDocumentsByReceiptId.get(effectiveSelectedDeliveryReceiptIdForCurrentView) ?? [],
    [deliveryReceiptDocumentsByReceiptId, effectiveSelectedDeliveryReceiptIdForCurrentView],
  );
  const effectiveExistingReceiptSelectedDocumentIds = useMemo(() => {
    const currentIds = new Set(
      selectedDeliveryReceiptDocumentsForCurrentView.map((document) => document.purchase_delivery_receipt_document_id),
    );
    return existingReceiptSelectedDocumentIds.filter((id) => currentIds.has(id));
  }, [existingReceiptSelectedDocumentIds, selectedDeliveryReceiptDocumentsForCurrentView]);

  const selectedOrder = useMemo(
    () => visiblePurchaseOrders.find((row) => row.purchase_order_id === selectedOrderId) ?? null,
    [selectedOrderId, visiblePurchaseOrders],
  );
  const selectedReceivingDeliveryReceipts = useMemo(
    () =>
      selectedOrder
        ? visibleDeliveryReceipts.filter((row) => row.purchase_requisition_id === (selectedOrder.purchase_requisition_id ?? ""))
        : [],
    [selectedOrder, visibleDeliveryReceipts],
  );
  const effectiveSelectedReceivingDeliveryReceiptId =
    selectedReceivingDeliveryReceiptId || selectedReceivingDeliveryReceipts[0]?.purchase_delivery_receipt_id || "";
  const selectedReceivingDeliveryReceipt = useMemo(
    () =>
      selectedReceivingDeliveryReceipts.find((row) => row.purchase_delivery_receipt_id === effectiveSelectedReceivingDeliveryReceiptId) ?? null,
    [effectiveSelectedReceivingDeliveryReceiptId, selectedReceivingDeliveryReceipts],
  );
  const selectedReceivingDeliveryReceiptLines = useMemo(
    () => deliveryReceiptLinesByReceiptId.get(effectiveSelectedReceivingDeliveryReceiptId) ?? [],
    [deliveryReceiptLinesByReceiptId, effectiveSelectedReceivingDeliveryReceiptId],
  );
  const activeReceivingDeliveryLine = useMemo(
    () =>
      selectedReceivingDeliveryReceiptLines.find((row) => row.purchase_delivery_receipt_line_id === activeDeliveryConfirmLineId) ?? null,
    [activeDeliveryConfirmLineId, selectedReceivingDeliveryReceiptLines],
  );
  const editingReceivingDeliveryLine = useMemo(
    () =>
      selectedReceivingDeliveryReceiptLines.find((row) => row.purchase_delivery_receipt_line_id === editingDeliveryConfirmLineId) ?? null,
    [editingDeliveryConfirmLineId, selectedReceivingDeliveryReceiptLines],
  );
  const selectedOrderLines = useMemo(
    () => visiblePurchaseOrderLines.filter((row) => row.purchase_order_id === selectedOrderId),
    [selectedOrderId, visiblePurchaseOrderLines],
  );
  const activeDirectOrderLine = useMemo(
    () => selectedOrderLines.find((row) => row.purchase_order_line_id === activeDirectReceiptLineId) ?? null,
    [activeDirectReceiptLineId, selectedOrderLines],
  );
  const editingDirectOrderLine = useMemo(
    () => selectedOrderLines.find((row) => row.purchase_order_line_id === editingDirectReceiptLineId) ?? null,
    [editingDirectReceiptLineId, selectedOrderLines],
  );
  const selectedOrderReceipts = useMemo(
    () => visibleReceipts.filter((row) => row.purchase_order_id === selectedOrderId),
    [selectedOrderId, visibleReceipts],
  );
  const selectedDirectOrderReceipts = useMemo(
    () => selectedOrderReceipts.filter((row) => (row.receipt_source_type ?? "DIRECT_SUPPLIER") === "DIRECT_SUPPLIER"),
    [selectedOrderReceipts],
  );
  const selectedOrderVendorReconcileMap = useMemo(
    () => parsePurchaseOrderVendorReconcileMap(selectedOrder?.notes),
    [selectedOrder?.notes],
  );
  const purchaseOrderLineByRequisitionLineId = useMemo(() => {
    const map = new Map<string, PurchaseOrderLineRow>();
    visiblePurchaseOrderLines.forEach((line) => {
      if (line.purchase_requisition_line_id) {
        map.set(line.purchase_requisition_line_id, line);
      }
    });
    return map;
  }, [visiblePurchaseOrderLines]);
  const purchaseOrderVendorReconcileMapByOrderId = useMemo(() => {
    const map = new Map<string, Record<string, PurchaseOrderVendorReconcileEntry>>();
    visiblePurchaseOrders.forEach((order) => {
      map.set(order.purchase_order_id, parsePurchaseOrderVendorReconcileMap(order.notes));
    });
    return map;
  }, [visiblePurchaseOrders]);
  const closedVendorPeriodLocks = useMemo(
    () => vendorReconciliationPeriodLocks.filter((row) => row.status === "CLOSED"),
    [vendorReconciliationPeriodLocks],
  );
  const findClosedVendorPeriodLockForDate = useCallback(
    (vendorId: string | null | undefined, value: string | null | undefined) => {
      const dateKey = dateInputKey(value);
      if (!vendorId || !dateKey) return null;
      return closedVendorPeriodLocks.find((lock) => lock.vendor_id === vendorId && lock.period_from <= dateKey && dateKey <= lock.period_to) ?? null;
    },
    [closedVendorPeriodLocks],
  );
  const deliveryReconcileVendorGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        documentPreviewItems: Array<DocumentPreviewItem & { receiptCode: string }>;
        items: Array<{
          itemId: string;
          itemLabel: string;
          key: string;
          receivedQty: number;
          sentQty: number;
        }>;
        receipts: Array<{
          documents: DeliveryReceiptDocumentRow[];
          receipt: DeliveryReceiptRow;
          receivedQty: number;
          runnerLabel: string;
          sentQty: number;
        }>;
        totalReceivedQty: number;
        totalSentQty: number;
        vendorId: string | null;
        vendorName: string;
      }
    >();
    selectedDeliveryReceiptsForOrder.forEach((receipt) => {
      const key = receipt.vendor_id || "__vendor_unassigned__";
      const vendorName = vendorById.get(receipt.vendor_id ?? "")?.vendor_name ?? "Chưa rõ NCC";
      const lines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
      const documents = deliveryReceiptDocumentsByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
      const sentQty = lines.reduce((total, line) => total + Number(line.qty_sent ?? 0), 0);
      const receivedQty = lines.reduce(
        (total, line) =>
          total +
          Number(getDeliveryReceiptLineReceivedQty(line, directConfirmationRowsByDeliveryLineId) ?? 0),
        0,
      );
      const runner = receipt.runner_user_id ? userProfileById.get(receipt.runner_user_id) : null;
      const current = groups.get(key) ?? {
        documentPreviewItems: [],
        items: [],
        receipts: [],
        totalReceivedQty: 0,
        totalSentQty: 0,
        vendorId: receipt.vendor_id,
        vendorName,
      };
      current.receipts.push({
        documents,
        receipt,
        receivedQty,
        runnerLabel: runner?.full_name || runner?.email_login || "Chưa rõ NV giao hàng",
        sentQty,
      });
      current.documentPreviewItems.push(
        ...documents.map((document) => ({
          id: document.purchase_delivery_receipt_document_id,
          isImage: isImageDocumentUrl(document.file_name, document.file_url),
          name: document.file_name,
          receiptCode: receipt.delivery_receipt_code,
          url: document.file_url,
        })),
      );
      const itemMap = new Map(current.items.map((item) => [item.itemId, item]));
      lines.forEach((line) => {
        const itemId = line.item_id;
        if (!itemId) return;
        const itemCurrent = itemMap.get(itemId) ?? {
          itemId,
          itemLabel: labelItem(itemById.get(itemId) ?? null),
          key: buildVendorItemReconcileKey(key, itemId),
          receivedQty: 0,
          sentQty: 0,
        };
        itemCurrent.sentQty += Number(line.qty_sent ?? 0);
        itemCurrent.receivedQty += Number(getDeliveryReceiptLineReceivedQty(line, directConfirmationRowsByDeliveryLineId) ?? 0);
        itemMap.set(itemId, itemCurrent);
      });
      current.items = Array.from(itemMap.values()).sort((left, right) => left.itemLabel.localeCompare(right.itemLabel, "vi"));
      current.totalReceivedQty += receivedQty;
      current.totalSentQty += sentQty;
      groups.set(key, current);
    });
    return Array.from(groups.entries())
      .map(([key, group]) => ({ key, ...group, receipts: [...group.receipts].sort((left, right) => String(left.receipt.created_at ?? "").localeCompare(String(right.receipt.created_at ?? "")) ) }))
      .sort((left, right) => left.vendorName.localeCompare(right.vendorName, "vi"));
  }, [
    deliveryReceiptDocumentsByReceiptId,
    deliveryReceiptLinesByReceiptId,
    directConfirmationRowsByDeliveryLineId,
    itemById,
    selectedDeliveryReceiptsForOrder,
    userProfileById,
    vendorById,
  ]);
  const openDirectReceipt = useMemo(
    () => selectedDirectOrderReceipts.find((row) => row.status === "OPEN") ?? null,
    [selectedDirectOrderReceipts],
  );
  const openReceipt = useMemo(
    () => selectedOrderReceipts.find((row) => row.status === "OPEN") ?? null,
    [selectedOrderReceipts],
  );
  const selectedReceipt = useMemo(
    () => visibleReceipts.find((row) => row.purchase_receipt_id === selectedReceiptId) ?? openReceipt ?? null,
    [openReceipt, selectedReceiptId, visibleReceipts],
  );
  const selectedReceiptLines = useMemo(
    () => visibleReceiptLines.filter((row) => row.purchase_receipt_id === selectedReceipt?.purchase_receipt_id),
    [selectedReceipt?.purchase_receipt_id, visibleReceiptLines],
  );
  const receiptLinesByReceiptId = useMemo(() => {
    const next = new Map<string, PurchaseReceiptLineRow[]>();
    visibleReceiptLines.forEach((row) => {
      const current = next.get(row.purchase_receipt_id) ?? [];
      current.push(row);
      next.set(row.purchase_receipt_id, current);
    });
    return next;
  }, [visibleReceiptLines]);
  const receiptById = useMemo(
    () => new Map(visibleReceipts.map((row) => [row.purchase_receipt_id, row])),
    [visibleReceipts],
  );
  const printableSerialUnits = useMemo(
    () =>
      selectedReceiptLines.flatMap((row) => serialUnitsByReceiptLine.get(row.purchase_receipt_line_id) ?? []),
    [selectedReceiptLines, serialUnitsByReceiptLine],
  );
  const allDirectOrderReceiptsReconciled = useMemo(
    () => selectedDirectOrderReceipts.every((row) => Boolean(row.reconciled_at)),
    [selectedDirectOrderReceipts],
  );
  const allDeliveryReceiptsReconciled = useMemo(
    () =>
      selectedDeliveryReceiptsForOrder.every(
        (row) => row.status === "RECONCILED" || Boolean(row.reconciled_at),
      ),
    [selectedDeliveryReceiptsForOrder],
  );
  const isDeliveryReceiptReadyForReconcile = useCallback(
    (receipt: DeliveryReceiptRow) => {
      if (receipt.received_at) return true;
      const lines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
      if (lines.length === 0) return false;
      const hasWarehouseLine = lines.some((line) => line.delivery_mode === "TO_WAREHOUSE");
      if (hasWarehouseLine) return false;
      return lines.every((line) => {
        const confirmations = directConfirmationRowsByDeliveryLineId.get(line.purchase_delivery_receipt_line_id) ?? [];
        return confirmations.length > 0;
      });
    },
    [deliveryReceiptLinesByReceiptId, directConfirmationRowsByDeliveryLineId],
  );
  const allOrderReceiptsReconciled = useMemo(
    () => allDirectOrderReceiptsReconciled && allDeliveryReceiptsReconciled,
    [allDeliveryReceiptsReconciled, allDirectOrderReceiptsReconciled],
  );
  const selectedOrderQtySummary = useMemo(
    () =>
      selectedOrderLines.reduce(
        (summary, line) => {
          const ordered = Number(line.qty_ordered ?? 0);
          const received = Number(line.qty_received ?? 0);
          summary.ordered += ordered;
          summary.received += received;
          summary.remaining += Math.max(ordered - received, 0);
          summary.estimatedValue += ordered * Number(line.estimated_unit_price ?? 0);
          summary.actualValue += received * Number(line.actual_unit_price ?? 0);
          return summary;
        },
        {
          actualValue: 0,
          estimatedValue: 0,
          ordered: 0,
          received: 0,
          remaining: 0,
        },
      ),
    [selectedOrderLines],
  );
  const deliveryReceiptQtyByRequisitionLineId = useMemo(() => {
    const next = new Map<string, { received: number; sent: number }>();
    visibleDeliveryReceiptLines.forEach((row) => {
      const current = next.get(row.purchase_requisition_line_id) ?? { received: 0, sent: 0 };
      current.sent += Number(row.qty_sent ?? 0);
      current.received += Number(row.qty_received ?? 0);
      next.set(row.purchase_requisition_line_id, current);
    });
    return next;
  }, [visibleDeliveryReceiptLines]);
  const unreconciledReceiptMessages = useMemo(() => {
    const messages: string[] = [];
    selectedDirectOrderReceipts.forEach((receipt) => {
      if (!receipt.reconciled_at) {
        messages.push(`Phiếu nhận trực tiếp ${receipt.purchase_receipt_code} chưa đối chiếu bill.`);
      }
    });
    selectedDeliveryReceiptsForOrder.forEach((receipt) => {
      if (!(receipt.status === "RECONCILED" || receipt.reconciled_at)) {
        messages.push(`Phiếu giao NCC ${receipt.delivery_receipt_code} chưa đối chiếu bill.`);
      }
    });
    selectedOrderLines.forEach((line) => {
      const receivedQty = Number(line.qty_received ?? 0);
      const sentQty = resolveComparableSentQty(
      Number(deliveryReceiptQtyByRequisitionLineId.get(line.purchase_requisition_line_id ?? "")?.sent ?? 0),
        receivedQty,
      );
      const billQty = Number(reconcileBillQtyDrafts[line.purchase_order_line_id] ?? parseOrderLineBillQty(line));
      const reason = reconcileReasonDrafts[line.purchase_order_line_id] || parseOrderLineDiscrepancyReason(line);
      if (!isQtyEqual(sentQty, receivedQty) || !isQtyEqual(billQty, receivedQty)) {
        const resolution = resolveReconcileReason(reason, sentQty, receivedQty, billQty);
        if (!resolution.isResolved) {
          messages.push(`Dòng ${labelItem(itemById.get(line.item_id) ?? null)}: ${resolution.message}`);
        }
      }
    });
    return messages;
  }, [deliveryReceiptQtyByRequisitionLineId, itemById, reconcileBillQtyDrafts, reconcileReasonDrafts, selectedDeliveryReceiptsForOrder, selectedDirectOrderReceipts, selectedOrderLines]);
  const vendorReconcileStates = useMemo(
    () =>
      deliveryReconcileVendorGroups.map((group) => {
        const itemStates = group.items.map((item) => {
          const savedMeta = selectedOrderVendorReconcileMap[item.key] ?? null;
          const savedBillQty = Number(savedMeta?.billQty ?? item.receivedQty);
          const savedReason = savedMeta?.discrepancyReason ?? "";
          const sentQty = Number(item.sentQty ?? 0);
          const receivedQty = Number(item.receivedQty ?? 0);
          const needsReason = !isQtyEqual(sentQty, receivedQty) || !isQtyEqual(savedBillQty, receivedQty);
          const resolution = needsReason
            ? resolveReconcileReason(savedReason, sentQty, receivedQty, savedBillQty)
            : { isResolved: true, message: "" };
          const hasSavedMeta = Boolean(
            savedMeta &&
              savedMeta.billQty !== undefined &&
              Number.isFinite(Number(savedMeta.billQty)) &&
              (!needsReason || Boolean(savedMeta.discrepancyReason)),
          );
          return {
            ...item,
            hasSavedMeta,
            needsReason,
            resolution,
            savedBillQty,
            savedReason,
            savedNote: savedMeta?.discrepancyNote ?? "",
          };
        });
        const hasSavedMeta = itemStates.length > 0 && itemStates.every((item) => item.hasSavedMeta);
        const isResolved = itemStates.every((item) => item.resolution.isResolved);
        return {
          ...group,
          hasSavedMeta,
          itemStates,
          resolution: { isResolved, message: "" },
        };
      }),
    [deliveryReconcileVendorGroups, selectedOrderVendorReconcileMap],
  );
  const vendorDebtReconcileRows = useMemo(() => {
    return visibleDeliveryReceipts.flatMap((receipt) => {
      const vendorId = receipt.vendor_id;
      if (!vendorId) return [];
      const receiptDate = receipt.delivered_at ?? receipt.received_at ?? receipt.created_at;
      const lines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
      return lines.flatMap((line) => {
        const orderLine = purchaseOrderLineByRequisitionLineId.get(line.purchase_requisition_line_id);
        if (!orderLine) return [];
        const order = visibleOrderById.get(orderLine.purchase_order_id);
        if (!order) return [];
        const item = itemById.get(line.item_id) ?? null;
        const vendorKey = vendorId;
        const itemKey = buildVendorItemReconcileKey(vendorKey, line.item_id);
        const savedMeta = purchaseOrderVendorReconcileMapByOrderId.get(order.purchase_order_id)?.[itemKey] ?? null;
        const receivedQty = Number(getDeliveryReceiptLineReceivedQty(line, directConfirmationRowsByDeliveryLineId) ?? 0);
        const sentQty = Number(line.qty_sent ?? 0);
        return [
          {
            date: receiptDate,
            item,
            itemId: line.item_id,
            itemKey,
            itemLabel: labelItem(item),
            line,
            order,
            orderLine,
            receipt,
            receivedQty,
            rowKey: line.purchase_delivery_receipt_line_id,
            savedMeta,
            sentQty,
            vendorId,
            vendorName: vendorById.get(vendorId)?.vendor_name ?? "Chưa rõ NCC",
          },
        ];
      });
    }).sort((left, right) => {
      const dateDiff = String(left.date ?? "").localeCompare(String(right.date ?? ""));
      if (dateDiff !== 0) return dateDiff;
      const receiptDiff = left.receipt.delivery_receipt_code.localeCompare(right.receipt.delivery_receipt_code);
      if (receiptDiff !== 0) return receiptDiff;
      return left.itemLabel.localeCompare(right.itemLabel, "vi");
    });
  }, [
    deliveryReceiptLinesByReceiptId,
    directConfirmationRowsByDeliveryLineId,
    itemById,
    purchaseOrderLineByRequisitionLineId,
    purchaseOrderVendorReconcileMapByOrderId,
    vendorById,
    visibleDeliveryReceipts,
    visibleOrderById,
  ]);
  const vendorDebtVendorOptions = useMemo(() => {
    const vendorIds = new Set(vendorDebtReconcileRows.map((row) => row.vendorId));
    return vendorOptions.filter((option) => vendorIds.has(option.value));
  }, [vendorDebtReconcileRows, vendorOptions]);
  const vendorDebtFilteredRows = useMemo(
    () =>
      vendorDebtReconcileRows.filter((row) => {
        if (vendorDebtVendorId && row.vendorId !== vendorDebtVendorId) return false;
        return isWithinDateInputRange(row.date, vendorDebtDateFrom, vendorDebtDateTo);
      }),
    [vendorDebtDateFrom, vendorDebtDateTo, vendorDebtReconcileRows, vendorDebtVendorId],
  );
  const vendorDebtTotals = useMemo(
    () =>
      vendorDebtFilteredRows.reduce(
        (summary, row) => {
          const billQty = Number(row.savedMeta?.billQty ?? 0);
          const unitPrice = Number(row.savedMeta?.unitPrice ?? 0);
          summary.sentQty += Number(row.sentQty ?? 0);
          summary.receivedQty += Number(row.receivedQty ?? 0);
          summary.billQty += Number.isFinite(billQty) ? billQty : 0;
          summary.amount += (Number.isFinite(billQty) ? billQty : 0) * (Number.isFinite(unitPrice) ? unitPrice : 0);
          return summary;
        },
        {
          amount: 0,
          billQty: 0,
          receivedQty: 0,
          sentQty: 0,
        },
      ),
    [vendorDebtFilteredRows],
  );
  const vendorDebtMissingSavedCount = useMemo(
    () => vendorDebtFilteredRows.filter((row) => row.savedMeta?.billQty === undefined || row.savedMeta?.unitPrice === undefined).length,
    [vendorDebtFilteredRows],
  );
  const vendorDebtOverlappingPeriodLocks = useMemo(
    () =>
      closedVendorPeriodLocks.filter(
        (lock) =>
          (!vendorDebtVendorId || lock.vendor_id === vendorDebtVendorId) &&
          dateRangesOverlap(vendorDebtDateFrom, vendorDebtDateTo, lock.period_from, lock.period_to),
      ),
    [closedVendorPeriodLocks, vendorDebtDateFrom, vendorDebtDateTo, vendorDebtVendorId],
  );
  const vendorDebtClosedPeriodLockIds = useMemo(
    () => vendorDebtOverlappingPeriodLocks.map((lock) => lock.purchase_vendor_reconciliation_period_lock_id),
    [vendorDebtOverlappingPeriodLocks],
  );
  const vendorDebtHasClosedRows = vendorDebtOverlappingPeriodLocks.length > 0;
  const activeVendorDebtReceipt = useMemo(
    () => visibleDeliveryReceipts.find((row) => row.purchase_delivery_receipt_id === activeVendorDebtReceiptId) ?? null,
    [activeVendorDebtReceiptId, visibleDeliveryReceipts],
  );
  const activeVendorDebtReceiptLines = useMemo(
    () => (activeVendorDebtReceipt ? deliveryReceiptLinesByReceiptId.get(activeVendorDebtReceipt.purchase_delivery_receipt_id) ?? [] : []),
    [activeVendorDebtReceipt, deliveryReceiptLinesByReceiptId],
  );
  const activeVendorDebtOrder = useMemo(
    () => visibleOrderById.get(activeVendorDebtOrderId) ?? null,
    [activeVendorDebtOrderId, visibleOrderById],
  );
  const activeVendorDebtOrderLines = useMemo(
    () => visiblePurchaseOrderLines.filter((line) => line.purchase_order_id === activeVendorDebtOrderId),
    [activeVendorDebtOrderId, visiblePurchaseOrderLines],
  );
  const allVendorGroupsResolvedForClose = useMemo(
    () =>
      vendorReconcileStates.every((group) => {
        if (!group.hasSavedMeta) return false;
        return group.resolution.isResolved;
      }),
    [vendorReconcileStates],
  );
  const unresolvedVendorMessages = useMemo(() => {
    const messages: string[] = [];
    vendorReconcileStates.forEach((group) => {
      group.itemStates.forEach((item) => {
        if (!item.hasSavedMeta) {
          messages.push(`NCC ${group.vendorName} · ${item.itemLabel} chưa lưu SL tính tiền / trách nhiệm chênh lệch.`);
          return;
        }
        if (!item.resolution.isResolved) {
          messages.push(`NCC ${group.vendorName} · ${item.itemLabel}: ${item.resolution.message}`);
        }
      });
    });
    return messages;
  }, [vendorReconcileStates]);
  async function loadData() {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        setErrorMessage(userError?.message ?? "Không xác định được người dùng hiện tại.");
        setIsLoading(false);
        setIsSaving(false);
        return;
      }
      setCurrentUserId(user.id);

      const [
      roleResult,
      allRoleAssignmentsResult,
      companyResult,
      departmentResult,
      itemResult,
      uomResult,
      vendorResult,
      warehouseResult,
      locationResult,
      stockResult,
      repairPartResult,
      repairResult,
      repairAssetResult,
      issueResult,
      requisitionResult,
      requisitionLineResult,
      purchaseOrderResult,
      purchaseOrderLineResult,
      receiptResult,
      receiptLineResult,
      serialUnitResult,
      profileResult,
      ] = await Promise.all([
        supabase.from("user_profile_roles").select("role_code").eq("user_id", user.id),
        supabase.from("user_profile_roles").select("user_id, role_code"),
        supabase.from("companies").select("company_id, company_code, company_name").eq("is_active", true).order("company_code"),
        supabase.from("departments").select("department_id, department_code, department_name, company_id, is_active").eq("is_active", true).order("department_code"),
        supabase
          .from("item_master")
          .select("item_id, item_code, item_name, manage_method, min_stock_qty, reorder_qty, allow_qr_print, can_use_for_repair, identity_mode_default, is_active, primary_uom_id")
          .order("item_code"),
        supabase.from("uoms").select("uom_id, uom_code, uom_name").eq("is_active", true).order("uom_code"),
        supabase.from("vendors").select("vendor_id, vendor_code, vendor_name, is_active").order("vendor_code"),
        supabase.from("warehouses").select("warehouse_id, warehouse_code, warehouse_name, company_id, department_id, warehouse_purpose, is_active").order("warehouse_code"),
        supabase.from("locations").select("location_id, location_code, location_name, qr_code, warehouse_id, is_active").order("location_code"),
        supabase.from("stock_balances").select("stock_balance_id, item_id, warehouse_id, location_id, qty_on_hand, qty_available").order("item_id"),
        supabase.from("repair_part_requests").select("repair_part_request_id, repair_id, repair_issue_id, item_id, manual_item_name, normalized_requested_name, pending_catalog_match, qty_requested, qty_issued, notes").order("created_at"),
        supabase
          .from("repair_requests")
          .select("repair_id, repair_code, company_id, asset_id, symptoms, reported_at, asset:assets(asset_id, asset_code, asset_name, plate_no, department_id)")
          .order("reported_at", { ascending: false }),
        supabase.from("assets").select("asset_id, asset_code, asset_name, plate_no, department_id").order("asset_code"),
        supabase.from("repair_issues").select("repair_issue_id, issue_seq, title").order("issue_seq"),
        supabase.from("purchase_requisitions").select("purchase_requisition_id, requisition_code, company_id, requested_department_id, target_warehouse_id, source_type, status, notes, created_at, created_by, submitted_by").order("created_at", { ascending: false }),
        supabase.from("purchase_requisition_lines").select("purchase_requisition_line_id, purchase_requisition_id, item_id, source_type, source_repair_part_request_id, requested_qty, ordered_qty, received_qty, preferred_vendor_id, notes").order("created_at"),
        supabase.from("purchase_orders").select("purchase_order_id, purchase_order_code, company_id, purchase_requisition_id, vendor_id, status, notes, completed_at").order("created_at", { ascending: false }),
        supabase.from("purchase_order_lines").select("purchase_order_line_id, purchase_order_id, purchase_requisition_line_id, item_id, qty_ordered, qty_received, estimated_unit_price, actual_unit_price, notes").order("created_at"),
        supabase.from("purchase_receipts").select("purchase_receipt_id, purchase_receipt_code, purchase_order_id, receipt_batch_no, status, notes, received_by, received_at").order("created_at", { ascending: false }),
        supabase.from("purchase_receipt_lines").select("purchase_receipt_line_id, purchase_receipt_id, purchase_order_line_id, item_id, warehouse_id, location_id, qty_received, unit_cost, qr_print_requested, created_at").order("created_at"),
        supabase.from("serial_units").select("serial_unit_id, item_id, purchase_receipt_line_id, warehouse_id, location_id, serial_no, qr_code, status").order("created_at", { ascending: false }),
        supabase.from("user_profiles").select("user_id, full_name, email_login").order("email_login"),
      ]);

      const error =
      roleResult.error ??
      allRoleAssignmentsResult.error ??
      companyResult.error ??
      departmentResult.error ??
      itemResult.error ??
      uomResult.error ??
      vendorResult.error ??
      warehouseResult.error ??
      locationResult.error ??
      stockResult.error ??
      repairPartResult.error ??
      repairResult.error ??
      repairAssetResult.error ??
      issueResult.error ??
      requisitionResult.error ??
      requisitionLineResult.error ??
      purchaseOrderResult.error ??
      purchaseOrderLineResult.error ??
      receiptResult.error ??
      receiptLineResult.error ??
      serialUnitResult.error ??
      profileResult.error;

      if (error) {
        setErrorMessage(error.message);
        setIsLoading(false);
        setIsSaving(false);
        return;
      }

      const loadedRoles = ((roleResult.data ?? []) as UserRoleRow[]).map((row) => row.role_code);
      const loadedCompanies = (companyResult.data ?? []) as CompanyRow[];
      const loadedDepartments = (departmentResult.data ?? []) as DepartmentRow[];
      const loadedWarehouses = (warehouseResult.data ?? []) as WarehouseRow[];

      setRoles(loadedRoles);
      setUserRoleAssignments((allRoleAssignmentsResult.data ?? []) as UserRoleRow[]);
      setCompanies(loadedCompanies);
      setDepartments(loadedDepartments);
      setItems((itemResult.data ?? []) as ItemRow[]);
      setUoms((uomResult.data ?? []) as UomRow[]);
      setVendors((vendorResult.data ?? []) as VendorRow[]);
      setWarehouses(loadedWarehouses);
      setLocations((locationResult.data ?? []) as LocationRow[]);
      setStockBalances((stockResult.data ?? []) as StockBalanceRow[]);
      setRepairPartRequests((repairPartResult.data ?? []) as RepairPartRequestRow[]);
      setRepairRequests((repairResult.data ?? []) as RepairRequestRow[]);
      setRepairAssets((repairAssetResult.data ?? []) as RepairAssetRow[]);
      setRepairIssues((issueResult.data ?? []) as RepairIssueRow[]);
      setRequisitions((requisitionResult.data ?? []) as PurchaseRequisitionRow[]);
      setRequisitionLines((requisitionLineResult.data ?? []) as PurchaseRequisitionLineRow[]);
      setPurchaseOrders((purchaseOrderResult.data ?? []) as PurchaseOrderRow[]);
      setPurchaseOrderLines((purchaseOrderLineResult.data ?? []) as PurchaseOrderLineRow[]);
      setReceipts((receiptResult.data ?? []) as PurchaseReceiptRow[]);
      setReceiptLines((receiptLineResult.data ?? []) as PurchaseReceiptLineRow[]);
      setSerialUnits((serialUnitResult.data ?? []) as SerialUnitRow[]);
      setUserProfiles((profileResult.data ?? []) as UserProfileRow[]);

      const scopedDepartmentDefaults = loadedDepartments.filter(
      (row) =>
        (!effectiveDepartmentIds || effectiveDepartmentIds.includes(row.department_id)) &&
        (!selectedCompanyId || row.company_id === selectedCompanyId),
    );
      const scopedWarehouseDefaults = loadedWarehouses.filter(
      (row) =>
        (!effectiveDepartmentIds || !row.department_id || effectiveDepartmentIds.includes(row.department_id)) &&
        (!effectiveWarehouseIds || effectiveWarehouseIds.includes(row.warehouse_id)),
    );

      setSelectedCompanyId((current) => current || loadedCompanies[0]?.company_id || scopedWarehouseDefaults[0]?.company_id || "");
      setSelectedRequestDepartmentId((current) => current || scopedDepartmentDefaults[0]?.department_id || "");
      setSelectedRequestWarehouseId((current) => current || scopedWarehouseDefaults[0]?.warehouse_id || "");
      setSelectedLabelWarehouseId((current) => current || scopedWarehouseDefaults[0]?.warehouse_id || "");
      setSelectedRequisitionId((current) => current || "");
      setSelectedOrderId((current) => current || "");
      setSelectedReceiptId((current) => current || (receiptResult.data?.[0] as PurchaseReceiptRow | undefined)?.purchase_receipt_id || "");

      const [directPoolResult, directActivationResult, directConfirmationResult] = await Promise.all([
        supabase
          .from("direct_delivery_qr_pool")
          .select("direct_delivery_qr_pool_id, company_id, item_id, qr_code, status, printed_at, printed_by, print_count")
          .order("created_at", { ascending: false }),
        supabase
          .from("purchase_delivery_direct_activations")
          .select("direct_delivery_activation_id, purchase_delivery_receipt_line_id, direct_delivery_qr_pool_id, item_id, qr_code, serial_no")
          .order("created_at", { ascending: false }),
        supabase
          .from("purchase_delivery_direct_confirmations")
          .select("purchase_delivery_direct_confirmation_id, purchase_delivery_receipt_line_id, purchase_requisition_line_id, item_id, confirmed_qty, after_delivery_action, direct_delivery_status, receiver_name, receiver_department_id, expected_return_at, qr_code, serial_no, notes, confirmed_by, confirmed_at")
          .order("confirmed_at", { ascending: false }),
      ]);

      setDirectDeliveryQrPool(directPoolResult.error ? [] : (directPoolResult.data ?? []) as DirectDeliveryQrPoolRow[]);
      setDirectDeliveryActivations(
        directActivationResult.error ? [] : (directActivationResult.data ?? []) as DirectDeliveryActivationRow[],
      );
      setDirectDeliveryConfirmations(
        directConfirmationResult.error ? [] : (directConfirmationResult.data ?? []) as DirectDeliveryConfirmationRow[],
      );

      const itemSemanticsResult = await supabase
      .from("item_master")
      .select("item_id, purchase_nature_default, tracking_mode_default, accounting_treatment_default, allow_identity_pool, requires_receiver_binding, requires_holder_tracking");
      const requisitionLineSemanticsResult = await supabase
      .from("purchase_requisition_lines")
      .select("purchase_requisition_line_id, purchase_nature_suggested, tracking_mode_suggested, delivery_mode_requested, accounting_treatment_suggested, purchase_nature_final, tracking_mode_final, delivery_mode_final, accounting_treatment_final, finalised_by_purchase_staff, finalised_at, requested_by_user_id, requested_by_role_code, requested_for_department_id, receiver_label, receiver_ref_type, receiver_ref_id, requires_return, requires_identity_binding, manual_item_name, manual_item_description, normalization_status, normalized_item_id, normalized_by, normalized_at, normalization_note");
      const requisitionAssignmentResult = await supabase
      .from("purchase_requisitions")
      .select("purchase_requisition_id, assigned_purchase_staff_user_id");
      const deliveryReceiptResult = await supabase
      .from("purchase_delivery_receipts")
      .select("purchase_delivery_receipt_id, purchase_requisition_id, company_id, vendor_id, delivery_receipt_code, status, delivery_mode, created_by, runner_user_id, delivered_at, received_at, received_by, reconciled_at, reconciled_by, receiver_label, receiver_ref_type, receiver_ref_id, receiver_confirmed_by_name, receiver_confirmation_note, notes, created_at");
      const deliveryReceiptLineResult = await supabase
      .from("purchase_delivery_receipt_lines")
      .select("purchase_delivery_receipt_line_id, purchase_delivery_receipt_id, purchase_requisition_line_id, item_id, qty_sent, qty_received, unit_cost, delivery_mode, note, after_delivery_action, direct_delivery_status, expected_return_at, receiver_department_id, receiver_name");
      const deliveryReceiptDocumentResult = await supabase
      .from("purchase_delivery_receipt_documents")
      .select("purchase_delivery_receipt_document_id, purchase_delivery_receipt_id, document_type, file_name, file_url, uploaded_by, created_at");
      const receiptMetaResult = await supabase
      .from("purchase_receipts")
      .select("purchase_receipt_id, receipt_source_type, vendor_invoice_no, reconciled_at, reconciled_by");
      const purchaseReceiptDocumentResult = await supabase
      .from("purchase_receipt_documents")
      .select("purchase_receipt_document_id, purchase_receipt_id, document_type, file_name, file_url, uploaded_by, created_at");
      const vendorReconciliationPeriodLockResult = await supabase
      .from("purchase_vendor_reconciliation_period_locks")
      .select("purchase_vendor_reconciliation_period_lock_id, company_id, vendor_id, period_from, period_to, status, closed_by, closed_at, notes, created_at, updated_at")
      .order("period_from", { ascending: false });

      const optionalErrors = [
      itemSemanticsResult.error,
      requisitionLineSemanticsResult.error,
      requisitionAssignmentResult.error,
      deliveryReceiptResult.error,
      deliveryReceiptLineResult.error,
      deliveryReceiptDocumentResult.error,
    ].filter(Boolean);

      if (optionalErrors.length > 0) {
        setFourAxisRuntimeReady(false);
        setFourAxisRuntimeMessage("Muốn lưu 4 trục và phiếu giao NCC vào dữ liệu thật, cần apply migration 202605020001_procurement_4axis_runtime.sql.");
      } else {
        const itemSemanticById = new Map(
        ((itemSemanticsResult.data ?? []) as Array<Partial<ItemRow> & { item_id: string }>).map((row) => [row.item_id, row]),
      );
      const mergedItems = ((itemResult.data ?? []) as ItemRow[]).map((row) => ({
        ...row,
        ...(itemSemanticById.get(row.item_id) ?? {}),
      }));
      const receiptMetaById = new Map(
        receiptMetaResult.error
          ? []
          : ((receiptMetaResult.data ?? []) as Array<Partial<PurchaseReceiptRow> & { purchase_receipt_id: string }>).map((row) => [row.purchase_receipt_id, row]),
      );
      const lineSemanticById = new Map(
        ((requisitionLineSemanticsResult.data ?? []) as Array<Partial<PurchaseRequisitionLineRow> & { purchase_requisition_line_id: string }>).map((row) => [
          row.purchase_requisition_line_id,
          row,
        ]),
      );
      const requisitionAssignmentById = new Map(
        ((requisitionAssignmentResult.data ?? []) as Array<Partial<PurchaseRequisitionRow> & { purchase_requisition_id: string }>).map((row) => [
          row.purchase_requisition_id,
          row,
        ]),
      );
      const mergedRequisitions = ((requisitionResult.data ?? []) as PurchaseRequisitionRow[]).map((row) => ({
        ...row,
        ...(requisitionAssignmentById.get(row.purchase_requisition_id) ?? {}),
      }));
      const mergedLines = ((requisitionLineResult.data ?? []) as PurchaseRequisitionLineRow[]).map((row) => ({
        ...row,
        ...(lineSemanticById.get(row.purchase_requisition_line_id) ?? {}),
      }));
      const mergedReceipts = ((receiptResult.data ?? []) as PurchaseReceiptRow[]).map((row) => ({
        ...row,
        ...(receiptMetaById.get(row.purchase_receipt_id) ?? {}),
      }));
        setItems(mergedItems);
        setRequisitions(mergedRequisitions);
        setRequisitionLines(mergedLines);
        setReceipts(mergedReceipts);
        setDeliveryReceipts((deliveryReceiptResult.data ?? []) as DeliveryReceiptRow[]);
        setDeliveryReceiptLines((deliveryReceiptLineResult.data ?? []) as DeliveryReceiptLineRow[]);
        setDeliveryReceiptDocuments((deliveryReceiptDocumentResult.data ?? []) as DeliveryReceiptDocumentRow[]);
        setReceiptDocuments(purchaseReceiptDocumentResult.error ? [] : ((purchaseReceiptDocumentResult.data ?? []) as PurchaseReceiptDocumentRow[]));
        setVendorReconciliationPeriodLocks(
          vendorReconciliationPeriodLockResult.error
            ? []
            : ((vendorReconciliationPeriodLockResult.data ?? []) as PurchaseVendorReconciliationPeriodLockRow[]),
        );
        setFourAxisRuntimeReady(true);
        setFourAxisRuntimeMessage(null);
      }

      setIsLoading(false);
      setIsSaving(false);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Không tải được dữ liệu mua hàng. Vui lòng thử lại.");
      setIsLoading(false);
      setIsSaving(false);
    }
  }

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedOrderId) return;
    const nextOpenReceipt = visibleReceipts.find((row) => row.purchase_order_id === selectedOrderId && row.status === "OPEN");
    if (nextOpenReceipt && nextOpenReceipt.purchase_receipt_id !== selectedReceiptId) {
      queueMicrotask(() => {
        setSelectedReceiptId(nextOpenReceipt.purchase_receipt_id);
      });
    }
  }, [selectedOrderId, selectedReceiptId, visibleReceipts]);

  useEffect(() => {
    if (assignedPurchaseStaffUserId) return;
    if (isPurchaseStaff && currentUserId && purchaseStaffUserIds.has(currentUserId)) {
      queueMicrotask(() => {
        setAssignedPurchaseStaffUserId(currentUserId);
      });
      return;
    }
    if (purchaseStaffOptions[0]?.value) {
      queueMicrotask(() => {
        setAssignedPurchaseStaffUserId(purchaseStaffOptions[0].value);
      });
    }
  }, [assignedPurchaseStaffUserId, currentUserId, isPurchaseStaff, purchaseStaffOptions, purchaseStaffUserIds]);

  useEffect(() => {
    if (!selectedReceiptId) return;
    const selectedReceiptRow = visibleReceipts.find((row) => row.purchase_receipt_id === selectedReceiptId);
    if (!selectedReceiptRow) return;
    if ((selectedReceiptRow.receipt_source_type ?? "DIRECT_SUPPLIER") !== "DIRECT_SUPPLIER") return;
    queueMicrotask(() => {
      activeReceiptDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [selectedReceiptId, visibleReceipts]);

  useEffect(() => {
    if (selectedRequestDepartmentId && departmentOptions.some((row) => row.value === selectedRequestDepartmentId)) return;
    queueMicrotask(() => {
      setSelectedRequestDepartmentId(departmentOptions[0]?.value ?? "");
    });
  }, [departmentOptions, selectedRequestDepartmentId]);

  useEffect(() => {
    if (selectedRequestWarehouseId && warehouseOptions.some((row) => row.value === selectedRequestWarehouseId)) return;
    queueMicrotask(() => {
      setSelectedRequestWarehouseId(warehouseOptions[0]?.value ?? "");
    });
  }, [selectedRequestWarehouseId, warehouseOptions]);

  useEffect(() => {
    if (!selectedRequisitionId) return;
    if (visibleRequisitions.some((row) => row.purchase_requisition_id === selectedRequisitionId)) return;
    queueMicrotask(() => {
      setSelectedRequisitionId("");
    });
  }, [selectedRequisitionId, visibleRequisitions]);

  useEffect(() => {
    if (resolvedActiveView === "DELIVERY") {
      if (!selectedOrderId) return;
      if (visiblePurchaseOrders.some((row) => row.purchase_order_id === selectedOrderId)) return;
      queueMicrotask(() => {
        setSelectedOrderId("");
      });
      return;
    }
    if (resolvedActiveView === "RECEIVING") {
      if (!selectedOrderId) return;
      if (visiblePurchaseOrders.some((row) => row.purchase_order_id === selectedOrderId)) return;
      queueMicrotask(() => {
        setSelectedOrderId("");
      });
      return;
    }
    if (resolvedActiveView === "RECONCILE") {
      if (!selectedOrderId) return;
      if (visiblePurchaseOrders.some((row) => row.purchase_order_id === selectedOrderId)) return;
      queueMicrotask(() => {
        setSelectedOrderId("");
      });
      return;
    }
    if (!selectedOrderId || visiblePurchaseOrders.some((row) => row.purchase_order_id === selectedOrderId)) return;
    queueMicrotask(() => {
      setSelectedOrderId(visiblePurchaseOrders[0]?.purchase_order_id ?? "");
    });
  }, [resolvedActiveView, selectedOrderId, visiblePurchaseOrders]);

  function updateDraftLine(lineId: string, patch: Partial<RequisitionDraftLine>) {
    setDraftLines((current) =>
      current.map((row) => {
        if (row.id !== lineId) return row;
        const next = { ...row, ...patch };
        if (patch.use_manual_entry === true) {
          next.item_id = "";
          if (!next.manual_uom_id) {
            next.manual_uom_id = fallbackUoms[0]?.uom_id ?? "";
          }
        }
        if (patch.use_manual_entry === false) {
          next.manual_item_name = "";
          next.manual_uom_id = "";
        }
        if (patch.item_id) next.use_manual_entry = false;
        return next;
      }),
    );
  }

  function updateNormalizationDraft(lineId: string, patch: Partial<RequisitionNormalizationDraft>) {
    setNormalizationDrafts((current) => ({
      ...current,
      [lineId]: {
        item_id: current[lineId]?.item_id ?? "",
        note: current[lineId]?.note ?? "",
        ...patch,
      },
    }));
  }

  function appendDraftLine(line?: Partial<RequisitionDraftLine>) {
    setDraftLines((current) => {
      const nextLine = {
        ...emptyDraftLine(),
        ...line,
      };

      if (current.length === 1 && isDraftLineEmpty(current[0])) {
        return [nextLine];
      }

      return [...current, nextLine];
    });
  }

  function addLowStockSuggestion(suggestion: LowStockSuggestion) {
    setDraftLines((current) => {
      const existingLine = current.find(
        (row) => row.source_type === "MIN_STOCK" && row.item_id === suggestion.item.item_id,
      );

      if (existingLine) {
        return current.map((row) =>
          row.id === existingLine.id
            ? {
                ...row,
                notes: "Min tồn",
                requested_qty: String(suggestion.suggestedQty),
              }
            : row,
        );
      }

      const nextLine = {
        ...emptyDraftLine(),
        item_id: suggestion.item.item_id,
        notes: "Min tồn",
        requested_qty: String(suggestion.suggestedQty),
        source_type: "MIN_STOCK" as const,
      };

      if (current.length === 1 && isDraftLineEmpty(current[0])) {
        return [nextLine];
      }

      return [...current, nextLine];
    });
  }

  function addRepairSuggestion(suggestion: RepairDemandSuggestion) {
    const suggestionContext = [suggestion.repairCode, suggestion.assetLabel, suggestion.issueLabel].filter(Boolean).join(" · ");
    const repairPartsWarehouse = selectedCompanyId ? repairPartsWarehouseByCompany.get(selectedCompanyId) ?? null : null;
    if (repairPartsWarehouse) {
      setSelectedRequestDepartmentId(String(repairPartsWarehouse.department_id ?? ""));
      setSelectedRequestWarehouseId(repairPartsWarehouse.warehouse_id);
    }
    setDraftLines((current) => {
      const existingLine = current.find((row) => {
        if (row.source_type !== "REPAIR_DEMAND") return false;
        if (suggestion.repairPartRequest.item_id) return row.item_id === suggestion.repairPartRequest.item_id;
        return normalizeManualItemInput(row.manual_item_name) === normalizeManualItemInput(suggestion.manualLabel ?? "");
      });

      if (existingLine) {
        const nextLinks = existingLine.repair_demand_links.some((link) => link.repair_part_request_id === suggestion.repairPartRequest.repair_part_request_id)
          ? existingLine.repair_demand_links.map((link) =>
              link.repair_part_request_id === suggestion.repairPartRequest.repair_part_request_id
                ? { ...link, context: suggestionContext, qty: suggestion.remainingQty }
                : link,
            )
          : [
              ...existingLine.repair_demand_links,
              {
                context: suggestionContext,
                requested_for_department_id: suggestion.sourceDepartmentId,
                qty: suggestion.remainingQty,
                repair_part_request_id: suggestion.repairPartRequest.repair_part_request_id,
              },
            ];

        const totalQty = nextLinks.reduce((sum, link) => sum + Number(link.qty ?? 0), 0);
        const noteSummary = nextLinks.map((link) => link.context).join(" | ");
        return current.map((row) =>
          row.id === existingLine.id
            ? {
                ...row,
                item_id: suggestion.repairPartRequest.item_id ?? "",
                manual_item_name: suggestion.repairPartRequest.item_id ? "" : suggestion.manualLabel ?? "",
                notes: noteSummary,
                repair_demand_links: nextLinks,
                requested_qty: String(totalQty),
                source_repair_part_request_id: nextLinks[0]?.repair_part_request_id ?? "",
                source_type: "REPAIR_DEMAND",
                use_manual_entry: !suggestion.repairPartRequest.item_id,
              }
            : row,
        );
      }

      const nextLine = {
        ...emptyDraftLine(),
        item_id: suggestion.repairPartRequest.item_id ?? "",
        manual_item_name: suggestion.repairPartRequest.item_id ? "" : suggestion.manualLabel ?? "",
        notes: suggestionContext,
        repair_demand_links: [
          {
            context: suggestionContext,
            requested_for_department_id: suggestion.sourceDepartmentId,
            qty: suggestion.remainingQty,
            repair_part_request_id: suggestion.repairPartRequest.repair_part_request_id,
          },
        ],
        requested_qty: String(suggestion.remainingQty),
        source_repair_part_request_id: suggestion.repairPartRequest.repair_part_request_id,
        source_type: "REPAIR_DEMAND" as const,
        use_manual_entry: !suggestion.repairPartRequest.item_id,
      };

      if (current.length === 1 && isDraftLineEmpty(current[0])) {
        return [nextLine];
      }

      return [...current, nextLine];
    });
  }

  function deriveRequisitionSourceType(lines: RequisitionDraftLine[]): PurchaseRequisitionRow["source_type"] {
    const sourceTypes = [...new Set(lines.map((line) => line.source_type))];
    if (sourceTypes.length === 1) return sourceTypes[0];
    return "MANUAL";
  }

  function updateReceiveForm(lineId: string, item: ItemRow | null, patch: Partial<ReceiveLineForm>) {
    setReceiveForms((current) => {
      const next = {
        ...(current[lineId] ?? emptyReceiveForm(item)),
        ...patch,
      };

      const qrCode = next.location_qr.trim().toUpperCase();
      if (qrCode) {
        const matchedLocation = locationByQrCode.get(qrCode);
        if (matchedLocation) {
          next.location_qr = "";
          next.location_id = matchedLocation.location_id;
          next.warehouse_id = matchedLocation.warehouse_id;
        }
      }

      return {
        ...current,
        [lineId]: next,
      };
    });
  }

  function updateReceiveAllocation(lineId: string, item: ItemRow | null, allocationId: string, patch: Partial<PutawayAllocationRow>) {
    setReceiveForms((current) => {
      const base = current[lineId] ?? emptyReceiveForm(item);
      const allocations = base.allocations.map((row) => {
        if (row.id !== allocationId) return row;
        const nextRow = {
          ...row,
          ...patch,
        };
        if (nextRow.location_id) {
          const matchedLocationById = locations.find((entry) => entry.location_id === nextRow.location_id);
          if (matchedLocationById) {
            nextRow.warehouse_id = matchedLocationById.warehouse_id;
          }
        }
        const qrCode = nextRow.location_qr.trim().toUpperCase();
        if (qrCode) {
          const matchedLocation = locationByQrCode.get(qrCode);
          if (matchedLocation) {
            nextRow.location_qr = "";
            nextRow.location_id = matchedLocation.location_id;
            nextRow.warehouse_id = matchedLocation.warehouse_id;
          }
        }
        return nextRow;
      });

      return {
        ...current,
        [lineId]: {
          ...base,
          allocations,
        },
      };
    });
  }

  function updateReceiveIdentityRow(
    lineId: string,
    item: ItemRow | null,
    trackingMode: TrackingMode | null | undefined,
    rowId: string,
    patch: Partial<IdentityPutawayRow>,
  ) {
    setReceiveForms((current) => {
      const base = current[lineId] ?? emptyReceiveForm(item);
      const identity_rows = base.identity_rows.map((row) => {
        if (row.id !== rowId) return row;
        const nextRow = { ...row, ...patch };
        if (nextRow.location_id) {
          const matchedLocationById = locations.find((entry) => entry.location_id === nextRow.location_id);
          if (matchedLocationById) {
            nextRow.warehouse_id = matchedLocationById.warehouse_id;
          }
        }
        const qrCode = nextRow.location_qr.trim().toUpperCase();
        if (qrCode) {
          const matchedLocation = locationByQrCode.get(qrCode);
          if (matchedLocation) {
            nextRow.location_qr = "";
            nextRow.location_id = matchedLocation.location_id;
            nextRow.warehouse_id = matchedLocation.warehouse_id;
          }
        }
        return nextRow;
      });
      return {
        ...current,
        [lineId]: {
          ...base,
          identity_rows,
        },
      };
    });
  }

  function addReceiveAllocation(lineId: string, item: ItemRow | null) {
    setReceiveForms((current) => {
      const base = current[lineId] ?? emptyReceiveForm(item);
      return {
        ...current,
        [lineId]: {
          ...base,
          allocations: [...base.allocations, emptyPutawayAllocation()],
        },
      };
    });
  }

  function removeReceiveAllocation(lineId: string, item: ItemRow | null, allocationId: string) {
    setReceiveForms((current) => {
      const base = current[lineId] ?? emptyReceiveForm(item);
      const nextAllocations = base.allocations.filter((row) => row.id !== allocationId);
      return {
        ...current,
        [lineId]: {
          ...base,
          allocations: nextAllocations.length > 0 ? nextAllocations : [emptyPutawayAllocation()],
        },
      };
    });
  }

  function prepareReceiveIdentityRows(lineId: string, item: ItemRow | null, trackingMode: TrackingMode | null | undefined, qty: number) {
    setReceiveForms((current) => {
      const base = current[lineId] ?? emptyReceiveForm(item);
      const identityMode = resolveIdentityMode(trackingMode, item);
      if (!identityMode) return current;
      return {
        ...current,
        [lineId]: {
          ...base,
          identity_rows: syncIdentityRows(base.identity_rows, qty, identityMode, item),
          print_qr: identityMode === "QR" || identityMode === "QR_AND_SERIAL",
          showPutawayStep: true,
        },
      };
    });
  }

  function startDirectReceiptCreate(lineId: string, item: ItemRow | null) {
    setEditingDirectReceiptLineId(lineId);
    setReceiveForms((current) => {
      const base = current[lineId] ?? emptyReceiveForm(item);
      return {
        ...current,
        [lineId]: {
          ...base,
          showPutawayStep: false,
        },
      };
    });
  }

  function updateDeliveryReceiveForm(lineId: string, patch: Partial<DeliveryReceiveForm>) {
    setDeliveryReceiveForms((current) => {
      const next = {
        ...(current[lineId] ?? emptyDeliveryReceiveForm()),
        ...patch,
      };

      const qrCode = next.location_qr.trim().toUpperCase();
      if (qrCode) {
        const matchedLocation = locationByQrCode.get(qrCode);
        if (matchedLocation) {
          next.location_qr = "";
          next.location_id = matchedLocation.location_id;
          next.warehouse_id = matchedLocation.warehouse_id;
        }
      }

      return {
        ...current,
        [lineId]: next,
      };
    });
  }

  function updateDeliveryIdentityRow(
    lineId: string,
    item: ItemRow | null,
    trackingMode: TrackingMode | null | undefined,
    rowId: string,
    patch: Partial<IdentityPutawayRow>,
  ) {
    setDeliveryReceiveForms((current) => {
      const base = current[lineId] ?? emptyDeliveryReceiveForm();
      const identity_rows = base.identity_rows.map((row) => {
        if (row.id !== rowId) return row;
        const nextRow = { ...row, ...patch };
        if (nextRow.location_id) {
          const matchedLocationById = locations.find((entry) => entry.location_id === nextRow.location_id);
          if (matchedLocationById) {
            nextRow.warehouse_id = matchedLocationById.warehouse_id;
          }
        }
        const qrCode = nextRow.location_qr.trim().toUpperCase();
        if (qrCode) {
          const matchedLocation = locationByQrCode.get(qrCode);
          if (matchedLocation) {
            nextRow.location_qr = "";
            nextRow.location_id = matchedLocation.location_id;
            nextRow.warehouse_id = matchedLocation.warehouse_id;
          }
        }
        return nextRow;
      });
      return {
        ...current,
        [lineId]: {
          ...base,
          identity_rows,
        },
      };
    });
  }

  function updateDeliveryAllocation(lineId: string, allocationId: string, patch: Partial<PutawayAllocationRow>) {
    setDeliveryReceiveForms((current) => {
      const base = current[lineId] ?? emptyDeliveryReceiveForm();
      const allocations = base.allocations.map((row) => {
        if (row.id !== allocationId) return row;
        const nextRow = {
          ...row,
          ...patch,
        };
        if (nextRow.location_id) {
          const matchedLocationById = locations.find((entry) => entry.location_id === nextRow.location_id);
          if (matchedLocationById) {
            nextRow.warehouse_id = matchedLocationById.warehouse_id;
          }
        }
        const qrCode = nextRow.location_qr.trim().toUpperCase();
        if (qrCode) {
          const matchedLocation = locationByQrCode.get(qrCode);
          if (matchedLocation) {
            nextRow.location_qr = "";
            nextRow.location_id = matchedLocation.location_id;
            nextRow.warehouse_id = matchedLocation.warehouse_id;
          }
        }
        return nextRow;
      });

      return {
        ...current,
        [lineId]: {
          ...base,
          allocations,
        },
      };
    });
  }

  function addDeliveryAllocation(lineId: string) {
    setDeliveryReceiveForms((current) => {
      const base = current[lineId] ?? emptyDeliveryReceiveForm();
      return {
        ...current,
        [lineId]: {
          ...base,
          allocations: [...base.allocations, emptyPutawayAllocation()],
        },
      };
    });
  }

  function removeDeliveryAllocation(lineId: string, allocationId: string) {
    setDeliveryReceiveForms((current) => {
      const base = current[lineId] ?? emptyDeliveryReceiveForm();
      const nextAllocations = base.allocations.filter((row) => row.id !== allocationId);
      return {
        ...current,
        [lineId]: {
          ...base,
          allocations: nextAllocations.length > 0 ? nextAllocations : [emptyPutawayAllocation()],
        },
      };
    });
  }

  function prepareDeliveryIdentityRows(lineId: string, item: ItemRow | null, trackingMode: TrackingMode | null | undefined, qty: number) {
    setDeliveryReceiveForms((current) => {
      const base = current[lineId] ?? emptyDeliveryReceiveForm();
      const identityMode = resolveIdentityMode(trackingMode, item);
      if (!identityMode) return current;
      return {
        ...current,
        [lineId]: {
          ...base,
          identity_rows: syncIdentityRows(base.identity_rows, qty, identityMode, item),
          print_qr: identityMode === "QR" || identityMode === "QR_AND_SERIAL",
          showPutawayStep: true,
        },
      };
    });
  }

  function startDeliveryReceiptCreate(lineId: string) {
    setEditingDeliveryConfirmLineId(lineId);
    setDeliveryReceiveForms((current) => {
      const base = current[lineId] ?? emptyDeliveryReceiveForm();
      const sourceLine = deliveryReceiptLines.find((row) => row.purchase_delivery_receipt_line_id === lineId) ?? null;
      const sourceItem = sourceLine?.item_id ? itemById.get(sourceLine.item_id) ?? null : null;
      const sourceReqLine = sourceLine ? requisitionLineById.get(sourceLine.purchase_requisition_line_id) ?? null : null;
      const tracking =
        sourceReqLine
          ? resolveLineTracking(sourceReqLine, sourceItem)
          : deriveDefaultTracking(sourceItem);
      const identityMode = resolveIdentityMode(tracking, sourceItem);
      const sourceNature =
        sourceReqLine?.purchase_nature_final ??
        sourceReqLine?.purchase_nature_suggested ??
        deriveDefaultNature(sourceItem);
      const remainingQty = sourceLine ? getDeliveryReceiptLineOutstandingQty(sourceLine) : 0;
      const activationRows = directActivationRowsByDeliveryLineId.get(lineId) ?? [];
      return {
        ...current,
        [lineId]: {
          ...base,
          afterDeliveryAction: base.afterDeliveryAction || deriveDefaultAfterDeliveryAction(sourceNature),
          expectedReturnAt: base.expectedReturnAt || sourceLine?.expected_return_at || "",
          identity_rows:
            activationRows.length > 0 && identityMode
              ? buildDirectIdentityRowsFromActivations(activationRows, identityMode)
              : base.identity_rows,
          qtyReceived: base.qtyReceived !== "" ? base.qtyReceived : remainingQty > 0 ? String(remainingQty) : "",
          receiverDepartmentId: base.receiverDepartmentId || sourceLine?.receiver_department_id || sourceReqLine?.requested_for_department_id || "",
          receiverName: base.receiverName || sourceLine?.receiver_name || "",
          showPutawayStep: false,
        },
      };
    });
  }

async function prepareReceiveIdentityCodes(lineId: string, item: ItemRow | null, qty: number) {
  const identityMode = resolveIdentityMode(null, item);
    if (!item || qty <= 0) {
      setErrorMessage("Cần xác nhận số lượng trước khi in mã.");
      return;
    }
  if (identityMode !== "QR" && identityMode !== "QR_AND_SERIAL") return;
  const codes = buildInternalIdentityCodes(item, qty);
    setReceiveForms((current) => {
      const base = current[lineId] ?? emptyReceiveForm(item);
      return {
        ...current,
        [lineId]: {
          ...base,
          identity_rows: syncIdentityRows(base.identity_rows, qty, identityMode, item).map((row, index) => ({
            ...row,
            qr_code: codes[index] ?? row.qr_code,
          })),
          print_qr: true,
        },
      };
    });
    await printIdentityCodes(`Tem ${item.item_code}`, item, codes);
  }

async function prepareDeliveryIdentityCodes(lineId: string, item: ItemRow | null, qty: number) {
  const identityMode = resolveIdentityMode(null, item);
    if (!item || qty <= 0) {
      setErrorMessage("Cần xác nhận số lượng trước khi in mã.");
      return;
    }
  if (identityMode !== "QR" && identityMode !== "QR_AND_SERIAL") return;
  const codes = buildInternalIdentityCodes(item, qty);
    setDeliveryReceiveForms((current) => {
      const base = current[lineId] ?? emptyDeliveryReceiveForm();
      return {
        ...current,
        [lineId]: {
          ...base,
          identity_rows: syncIdentityRows(base.identity_rows, qty, identityMode, item).map((row, index) => ({
            ...row,
            qr_code: codes[index] ?? row.qr_code,
          })),
          print_qr: true,
        },
      };
    });
    await printIdentityCodes(`Tem ${item.item_code}`, item, codes);
  }

  async function buildQrSvgMarkup(value: string) {
    return QRCode.toString(value, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 1,
      width: 220,
      color: {
        dark: "#0f5c79",
        light: "#ffffff",
      },
    });
  }

  function resolveSelectedIds<T extends { id: string }>(rows: T[], selectedIds: string[] | null) {
    if (selectedIds === null) return rows.map((row) => row.id);
    return selectedIds;
  }

  function toggleSelection(current: string[] | null, allIds: string[], id: string) {
    if (current === null) {
      return allIds.filter((currentId) => currentId !== id);
    }
    return current.includes(id) ? current.filter((currentId) => currentId !== id) : [...current, id];
  }

  async function printLabelsDirect(title: string, labels: PrintableLabel[]) {
    if (labels.length === 0) {
      setErrorMessage("Chưa có tem để in.");
      return;
    }

    const labelHtml = (
      await Promise.all(
        labels.map(async (label) => {
          const qrSvg = await buildQrSvgMarkup(label.qrValue);
          return `
            <article class="label-shell">
              <div class="top">${label.topLabel}</div>
              <div class="qr-image">${qrSvg}</div>
              <div class="code">${label.code}</div>
              <div class="name">${label.description}</div>
            </article>
          `;
        }),
      )
    ).join("");
    const html = `
      <html>
        <head>
          <title>${title}</title>
          <style>
            :root { color-scheme: light; }
            * { box-sizing: border-box; }
            body { margin: 0; font-family: Arial, sans-serif; color: #0f172a; background: #fff; }
            .page { padding: 4mm; }
            .grid { display: grid; grid-template-columns: repeat(auto-fill, 5cm); gap: 0.2cm; justify-content: start; }
            .label-shell {
              width: 5cm; height: 5cm; border: 2px solid #0f5f78; border-radius: 0.28cm; padding: 0.16cm;
              display: grid; grid-template-rows: auto 1fr auto auto; align-items: center; justify-items: center; background: #fff;
            }
            .top {
              width: 100%; text-align: center; font-size: 7px; font-weight: 700; letter-spacing: 0.16em;
              color: #0f5f78; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
            }
            .qr-image { display: flex; align-items: center; justify-content: center; width: 3cm; height: 3cm; }
            .qr-image svg { display: block; width: 3cm; height: 3cm; }
            .code {
              width: 100%; text-align: center; font-size: 15px; font-weight: 900; line-height: 1;
              letter-spacing: 0.02em; word-break: break-word;
            }
            .name {
              width: 100%; text-align: center; font-size: 8px; font-weight: 700; line-height: 1.1;
              color: #334155; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
            }
            @page { size: auto; margin: 4mm; }
          </style>
        </head>
        <body>
          <main class="page">
            <section class="grid">${labelHtml}</section>
          </main>
        </body>
      </html>
    `;

    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    frame.setAttribute("aria-hidden", "true");
    document.body.appendChild(frame);
    const cleanup = () => {
      window.setTimeout(() => {
        frame.remove();
      }, 300);
    };
    frame.onload = () => {
      const frameWindow = frame.contentWindow;
      if (!frameWindow) {
        cleanup();
        return;
      }
      frameWindow.focus();
      frameWindow.print();
      cleanup();
    };
    frame.srcdoc = html;
  }

  async function printIdentityCodes(title: string, item: ItemRow | null | undefined, codes: string[]) {
    const cleanCodes = codes.map((row) => row.trim()).filter(Boolean);
    if (cleanCodes.length === 0) {
      setErrorMessage("Chưa có mã để in.");
      return;
    }
    await printLabelsDirect(
      title,
      cleanCodes.map((code) => ({
        caption: item?.item_code ?? "ITEM",
        code,
        description: item?.item_name ?? "Mặt hàng nhận diện",
        qrValue: code,
        topLabel: item?.item_code ?? "ITEM",
      })),
    );
  }

  async function markDirectPoolRowsPrinted(rows: DirectDeliveryQrPoolRow[]) {
    if (rows.length === 0) return;
    const printedAt = new Date().toISOString();
    const updates = await Promise.all(
      rows.map((row) =>
        supabase
          .from("direct_delivery_qr_pool")
          .update({
            printed_at: printedAt,
            printed_by: currentUserId || null,
            print_count: Number(row.print_count ?? 0) + 1,
          })
          .eq("direct_delivery_qr_pool_id", row.direct_delivery_qr_pool_id),
      ),
    );
    const failedUpdate = updates.find((result) => result.error);
    if (failedUpdate?.error) {
      setErrorMessage(failedUpdate.error.message);
      return;
    }
    const updatedIds = new Set(rows.map((row) => row.direct_delivery_qr_pool_id));
    setDirectDeliveryQrPool((current) =>
      current.map((row) =>
        updatedIds.has(row.direct_delivery_qr_pool_id)
          ? {
              ...row,
              printed_at: printedAt,
              printed_by: currentUserId || null,
              print_count: Number(row.print_count ?? 0) + 1,
            }
          : row,
      ),
    );
  }

  async function submitRequisition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const validLines = draftLines.filter((line) => (line.item_id || line.manual_item_name.trim()) && Number(line.requested_qty) > 0);
    const requisitionSourceType = deriveRequisitionSourceType(validLines);
    const repairPartsWarehouse = requisitionSourceType === "REPAIR_DEMAND" ? repairPartsWarehouseByCompany.get(selectedCompanyId) ?? null : null;
    const resolvedRequestDepartmentId = requisitionSourceType === "REPAIR_DEMAND" ? String(repairPartsWarehouse?.department_id ?? "") : selectedRequestDepartmentId;
    const resolvedTargetWarehouseId = requisitionSourceType === "REPAIR_DEMAND" ? String(repairPartsWarehouse?.warehouse_id ?? "") : selectedRequestWarehouseId;

    if (!selectedCompanyId || !resolvedRequestDepartmentId || !resolvedTargetWarehouseId || !assignedPurchaseStaffUserId || validLines.length === 0) {
      setErrorMessage(
        requisitionSourceType === "REPAIR_DEMAND"
          ? "Cần cấu hình kho phụ tùng sửa chữa (REPAIR_PARTS) cho công ty này trước khi tạo đề xuất mua từ sửa chữa."
          : "Cần có công ty, lĩnh vực, kho nhập đích, KTMH phụ trách và ít nhất một dòng hợp lệ.",
      );
      return;
    }

    if (validLines.some((line) => line.use_manual_entry && !fourAxisRuntimeReady)) {
      setErrorMessage("Muốn dùng dòng tay chưa chuẩn hóa danh mục, cần apply migration procurement runtime mới.");
      return;
    }

    setIsSaving(true);

    const { data: nextCode, error: codeError } = await supabase.rpc("next_document_code", {
      p_company_id: selectedCompanyId,
      p_doc_prefix: "PRQ",
    });

    if (codeError || !nextCode) {
      setIsSaving(false);
      setErrorMessage(codeError?.message ?? "Không tạo được mã đề xuất mua.");
      return;
    }

    const requisitionPayload = {
      assigned_purchase_staff_user_id: assignedPurchaseStaffUserId || null,
      company_id: selectedCompanyId,
      created_by: currentUserId || null,
      notes: draftNotes || null,
      requisition_code: String(nextCode),
      requested_department_id: resolvedRequestDepartmentId,
      source_type: requisitionSourceType,
      status: "SUBMITTED" as const,
      submitted_at: new Date().toISOString(),
      submitted_by: currentUserId || null,
      target_warehouse_id: resolvedTargetWarehouseId,
    };

    const requisitionResult = await supabase
      .from("purchase_requisitions")
      .insert(requisitionPayload)
      .select("purchase_requisition_id")
      .single();

    if (requisitionResult.error || !requisitionResult.data) {
      setIsSaving(false);
      setErrorMessage(
        requisitionResult.error?.message?.includes("assigned_purchase_staff_user_id")
          ? "Cần apply migration 202605020004_procurement_assignment_manual_normalization.sql để gán KTMH phụ trách và dòng tay."
          : (requisitionResult.error?.message ?? "Không tạo được phiếu đề xuất mua."),
      );
      return;
    }

    const requisitionId = requisitionResult.data.purchase_requisition_id as string;
    const linePayload: Array<Record<string, unknown>> = [];
    validLines.forEach((line) => {
      if (line.source_type === "REPAIR_DEMAND" && line.repair_demand_links.length > 0) {
        line.repair_demand_links.forEach((link) => {
          linePayload.push({
            item_id: line.item_id || null,
            manual_item_description: line.item_id ? null : line.notes.trim() || null,
            manual_item_name: line.item_id ? null : line.manual_item_name.trim(),
            normalization_status: line.item_id ? "MAPPED_TO_EXISTING" : "UNMAPPED",
            notes: link.context || line.notes || null,
            purchase_requisition_id: requisitionId,
            requested_for_department_id: link.requested_for_department_id ?? null,
            requested_qty: Number(link.qty),
            source_repair_part_request_id: link.repair_part_request_id,
            source_type: line.source_type,
          });
        });
        return;
      }

      linePayload.push({
        item_id: line.item_id || null,
        manual_item_description: line.use_manual_entry
          ? [
              buildManualUomNote(uomById.get(line.manual_uom_id) ?? null),
              line.notes.trim(),
            ]
              .filter(Boolean)
              .join(" ")
              .trim() || null
          : null,
        manual_item_name: line.use_manual_entry ? line.manual_item_name.trim() : null,
        normalization_status: line.use_manual_entry ? "UNMAPPED" : "MAPPED_TO_EXISTING",
        notes: line.notes.trim() || null,
        purchase_requisition_id: requisitionId,
        requested_for_department_id: resolvedRequestDepartmentId,
        requested_qty: Number(line.requested_qty),
        source_repair_part_request_id: line.source_repair_part_request_id || null,
        source_type: line.source_type,
      });
    });

    const lineResult = await supabase.from("purchase_requisition_lines").insert(linePayload);
    if (lineResult.error) {
      setIsSaving(false);
      setErrorMessage(
        lineResult.error.message.includes("manual_item_name") || lineResult.error.message.includes("normalization_status")
          ? "Cần apply migration 202605020004_procurement_assignment_manual_normalization.sql để lưu dòng tay chưa chuẩn hóa."
          : lineResult.error.message,
      );
      return;
    }

    setSuccessMessage("Đã tạo phiếu đề xuất mua.");
    setDraftNotes("");
    setDraftLines([emptyDraftLine()]);
    setAssignedPurchaseStaffUserId((current) => current || assignedPurchaseStaffUserId);
    setSelectedRequisitionId(requisitionId);
    setIsSaving(false);
    await loadData();
  }

  async function createOrderFromRequisition() {
    if (!selectedRequisition) return;
    const unmappedLines = selectedRequisitionLines.filter((line) => !line.item_id || line.normalization_status === "UNMAPPED");
    if (unmappedLines.length > 0) {
      setErrorMessage("Cần chuẩn hóa tất cả dòng tay về vật tư danh mục trước khi đặt hàng.");
      return;
    }
    const lineOrders = selectedRequisitionLines
      .map((line) => ({
        purchase_requisition_line_id: line.purchase_requisition_line_id,
        qty_to_order: Number(resolvedOrderQtyDrafts[line.purchase_requisition_line_id]?.qtyToOrder ?? 0),
      }))
      .filter((row) => row.qty_to_order > 0);

    if (lineOrders.length === 0) {
      setErrorMessage("Cần nhập ít nhất một dòng có SL đặt lớn hơn 0.");
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);

    const lineFinalPayload = selectedRequisitionLines
      .filter((line) => lineOrders.some((row) => row.purchase_requisition_line_id === line.purchase_requisition_line_id))
      .map((line) => {
        const draft = resolvedLineFlowDrafts[line.purchase_requisition_line_id];
        return {
          accounting_treatment_final: draft?.accounting ?? line.accounting_treatment_final ?? null,
          delivery_mode_final: draft?.delivery ?? line.delivery_mode_final ?? line.delivery_mode_requested ?? null,
          finalised_at: new Date().toISOString(),
          finalised_by_purchase_staff: currentUserId || null,
          purchase_nature_final: draft?.nature ?? line.purchase_nature_final ?? line.purchase_nature_suggested ?? null,
          purchase_requisition_line_id: line.purchase_requisition_line_id,
          receiver_label: draft?.receiverLabel?.trim() || line.receiver_label || null,
          tracking_mode_final: draft?.tracking ?? line.tracking_mode_final ?? line.tracking_mode_suggested ?? null,
        };
      });

    if (lineFinalPayload.length > 0) {
      const lineFinaliseResults = await Promise.all(
        lineFinalPayload.map((payload) => {
          const { purchase_requisition_line_id: lineId, ...patch } = payload;
          return supabase
            .from("purchase_requisition_lines")
            .update(patch)
            .eq("purchase_requisition_line_id", lineId);
        }),
      );
      const lineFinaliseError = lineFinaliseResults.find((result) => result.error)?.error;

      if (lineFinaliseError) {
        setIsSaving(false);
        setErrorMessage(lineFinaliseError.message);
        return;
      }
    }

    const { data, error } = await supabase.rpc("create_purchase_order_from_requisition_v2", {
      p_line_orders: lineOrders,
      p_notes: orderNotes || null,
      p_purchase_requisition_id: selectedRequisition.purchase_requisition_id,
      p_vendor_id: orderVendorId || null,
    });

    setIsSaving(false);
    if (error || !data) {
      setErrorMessage(
        error?.message?.includes("create_purchase_order_from_requisition_v2")
          ? "Cần apply migration 202605020002_procurement_order_qty_runtime.sql để KTMH đặt SL theo từng dòng."
          : (error?.message ?? "Không tạo được đơn đặt hàng."),
      );
      return;
    }

    setOrderVendorId("");
    setOrderNotes("");
    setOrderQtyDrafts({});
    setSelectedOrderId(String(data));
    setSuccessMessage("Đã tạo đơn đặt hàng.");
    await loadData();
  }

  async function normalizeRequisitionLine(line: PurchaseRequisitionLineRow) {
    const draft = normalizationDrafts[line.purchase_requisition_line_id];
    if (!draft?.item_id) {
      setErrorMessage("Cần chọn vật tư danh mục để chuẩn hóa dòng tay.");
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);

    const { error } = await supabase
      .from("purchase_requisition_lines")
      .update({
        item_id: draft.item_id,
        normalized_at: new Date().toISOString(),
        normalized_by: currentUserId || null,
        normalized_item_id: draft.item_id,
        normalization_note: draft.note || null,
        normalization_status: "MAPPED_TO_EXISTING",
      })
      .eq("purchase_requisition_line_id", line.purchase_requisition_line_id);

    if (error) {
      setIsSaving(false);
      setErrorMessage(
        error.message.includes("normalization_status") || error.message.includes("normalized_item_id")
          ? "Cần apply migration 202605020004_procurement_assignment_manual_normalization.sql để chuẩn hóa dòng tay."
          : error.message,
      );
      return;
    }

    if (line.source_repair_part_request_id) {
      const { error: repairPartError } = await supabase
        .from("repair_part_requests")
        .update({
          item_id: draft.item_id,
          manual_item_name: null,
          normalized_requested_name: null,
          pending_catalog_match: false,
        })
        .eq("repair_part_request_id", line.source_repair_part_request_id);

      if (repairPartError) {
        setIsSaving(false);
        setErrorMessage(`Đã chuẩn hóa dòng mua nhưng chưa đồng bộ về yêu cầu sửa chữa: ${repairPartError.message}`);
        return;
      }
    }

    setIsSaving(false);

    setNormalizationDrafts((current) => {
      const next = { ...current };
      delete next[line.purchase_requisition_line_id];
      return next;
    });
    setSuccessMessage("Đã chuẩn hóa dòng tay về vật tư danh mục.");
    await loadData();
  }

  async function receiveOrderLine(line: PurchaseOrderLineRow, receiptIdOverride?: string | null) {
    if (!selectedOrder) return;
    const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
    const requisitionLine = line.purchase_requisition_line_id ? requisitionLineById.get(line.purchase_requisition_line_id) ?? null : null;
    const lineTracking = requisitionLine ? resolveLineTracking(requisitionLine, item) : deriveDefaultTracking(item);
    const identityMode = resolveIdentityMode(lineTracking, item);
    const form = receiveForms[line.purchase_order_line_id] ?? emptyReceiveForm(item);
    const targetReceiptId = receiptIdOverride || selectedReceipt?.purchase_receipt_id || openDirectReceipt?.purchase_receipt_id || null;

    if (!targetReceiptId) {
      setErrorMessage("Cần mở đợt nhận trực tiếp trước khi nhập hàng.");
      return;
    }

    const requiresIdentity = requiresIdentityTracking(lineTracking, item);
    const confirmedQty = Number(form.qty || 0);

    if (confirmedQty <= 0) {
      setErrorMessage("Cần xác nhận số lượng thực nhận trước.");
      return;
    }

    let allocations = form.allocations;

    if (!requiresIdentity) {
      allocations = form.allocations.map((row) => {
        let warehouseId = row.warehouse_id;
        let locationId = row.location_id;
        const qrCode = row.location_qr.trim().toUpperCase();
        if (qrCode) {
          const matchedLocation = locationByQrCode.get(qrCode);
          if (matchedLocation) {
            warehouseId = matchedLocation.warehouse_id;
            locationId = matchedLocation.location_id;
          }
        }
        return {
          ...row,
          location_id: locationId,
          location_qr: qrCode,
          warehouse_id: warehouseId,
        };
      });

      const allocationTotal = sumPutawayAllocations(allocations);
      if (Math.abs(allocationTotal - confirmedQty) > 0.0001) {
        setErrorMessage("Tổng SL nhập kho theo các dòng phân bổ phải đúng bằng SL xác nhận.");
        return;
      }

      const hasInvalidAllocation = allocations.some((row) => !row.warehouse_id || !row.location_id || parsePositiveQty(row.qty) <= 0);
      if (hasInvalidAllocation) {
        setErrorMessage("Mỗi dòng nhập kho cần có SL, kho và kệ hợp lệ.");
        return;
      }
    } else {
      if (!identityMode) {
        setErrorMessage("Thiếu cấu hình hình thức nhận diện của mặt hàng.");
        return;
      }
      if (!hasCompleteIdentityRows(form.identity_rows, confirmedQty, identityMode)) {
        setErrorMessage("Mỗi dòng nhận diện phải có mã, kho và kệ đầy đủ trước khi hoàn tất nhập kho.");
        return;
      }
      allocations = [];
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);

    if (requiresIdentity) {
      for (const identityRow of form.identity_rows) {
        const { error } = await supabase.rpc("receive_purchase_order_line", {
          p_identity_qr_code: identityMode === "QR" || identityMode === "QR_AND_SERIAL" ? identityRow.qr_code.trim() : null,
          p_identity_serial_no: identityMode === "SERIAL" || identityMode === "QR_AND_SERIAL" ? identityRow.serial_no.trim() : null,
          p_location_id: identityRow.location_id,
          p_notes: form.notes || null,
          p_print_qr: identityMode === "QR" || identityMode === "QR_AND_SERIAL",
          p_purchase_order_line_id: line.purchase_order_line_id,
          p_purchase_receipt_id: targetReceiptId,
          p_qty: 1,
          p_serial_nos: null,
          p_unit_cost: Number(form.unit_cost || 0),
          p_warehouse_id: identityRow.warehouse_id,
        });

        if (error) {
          setIsSaving(false);
          setErrorMessage(error.message);
          return;
        }
      }
    } else {
      for (const allocation of allocations) {
        const { error } = await supabase.rpc("receive_purchase_order_line", {
          p_identity_qr_code: null,
          p_identity_serial_no: null,
          p_location_id: allocation.location_id,
          p_notes: form.notes || null,
          p_print_qr: false,
          p_purchase_order_line_id: line.purchase_order_line_id,
          p_purchase_receipt_id: targetReceiptId,
          p_qty: parsePositiveQty(allocation.qty),
          p_serial_nos: null,
          p_unit_cost: Number(form.unit_cost || 0),
          p_warehouse_id: allocation.warehouse_id,
        });

        if (error) {
          setIsSaving(false);
          setErrorMessage(error.message);
          return;
        }
      }
    }

    setIsSaving(false);

    setReceiveForms((current) => ({
      ...current,
      [line.purchase_order_line_id]: emptyReceiveForm(item),
    }));
    setActiveDirectReceiptLineId(line.purchase_order_line_id);
    setEditingDirectReceiptLineId("");
    setSelectedReceiptId(targetReceiptId);
    setSuccessMessage("Đã nhận hàng vào kho.");
    await loadData();
  }

  async function receiveDeliveryLine(line: DeliveryReceiptLineRow) {
    if (!selectedOrder || !selectedReceivingDeliveryReceipt) return;
    const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
    const requisitionLine = requisitionLineById.get(line.purchase_requisition_line_id) ?? null;
    const lineTracking = requisitionLine ? resolveLineTracking(requisitionLine, item) : deriveDefaultTracking(item);
    const identityMode = resolveIdentityMode(lineTracking, item);
    const form = deliveryReceiveForms[line.purchase_delivery_receipt_line_id] ?? emptyDeliveryReceiveForm();
    const outstandingQty = getDeliveryReceiptLineOutstandingQty(line);
    const hasQtyValue = hasEnteredQty(form.qtyReceived);
    const qtyToReceive = parseEnteredQty(form.qtyReceived);
    let confirmedDirectAction: DirectDeliveryAfterUse | null = null;

    if (!hasQtyValue || Number.isNaN(qtyToReceive) || qtyToReceive < 0 || qtyToReceive > outstandingQty) {
      setErrorMessage("SL xác nhận phải từ 0 đến không vượt quá SL còn lại của phiếu giao.");
      return;
    }

    const matchingOrderLine =
      purchaseOrderLines.find((row) => row.purchase_requisition_line_id === line.purchase_requisition_line_id && row.purchase_order_id === selectedOrder.purchase_order_id) ??
      null;

    if (!matchingOrderLine) {
      setErrorMessage("Không tìm thấy dòng đặt hàng tương ứng để cập nhật nhận hàng.");
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);

    if (qtyToReceive === 0) {
      const zeroNote = buildZeroReceiveNote(form.confirmNote.trim() || line.note);
      const zeroReceiptLineUpdate = await supabase
        .from("purchase_delivery_receipt_lines")
        .update({
          qty_received: 0,
          note: zeroNote,
        })
        .eq("purchase_delivery_receipt_line_id", line.purchase_delivery_receipt_line_id);

      if (zeroReceiptLineUpdate.error) {
        setIsSaving(false);
        setErrorMessage(zeroReceiptLineUpdate.error.message);
        return;
      }

      const nextLineTotals = selectedReceivingDeliveryReceiptLines.map((row) =>
        row.purchase_delivery_receipt_line_id === line.purchase_delivery_receipt_line_id
          ? { ...row, note: zeroNote, qty_received: 0 }
          : row,
      );
      const receiptFullyReceived = nextLineTotals.every((row) => isDeliveryReceiptLineHandled(row));

      if (receiptFullyReceived) {
        const receiptStatusUpdate = await supabase
          .from("purchase_delivery_receipts")
          .update({
            received_at: new Date().toISOString(),
            received_by: currentUserId || null,
            status: "RECEIVED",
          })
          .eq("purchase_delivery_receipt_id", selectedReceivingDeliveryReceipt.purchase_delivery_receipt_id);

        if (receiptStatusUpdate.error) {
          setIsSaving(false);
          setErrorMessage(receiptStatusUpdate.error.message);
          return;
        }
      }

      setDeliveryReceiveForms((current) => ({
        ...current,
        [line.purchase_delivery_receipt_line_id]: emptyDeliveryReceiveForm(),
      }));
      setActiveDeliveryConfirmLineId(line.purchase_delivery_receipt_line_id);
      setEditingDeliveryConfirmLineId("");
      setSuccessMessage("Đã xác nhận không nhận hàng cho dòng này.");
      setIsSaving(false);
      await loadData();
      return;
    }

    if ((line.delivery_mode ?? selectedReceivingDeliveryReceipt.delivery_mode) === "TO_WAREHOUSE") {
      const requiresIdentity = requiresIdentityTracking(lineTracking, item);
      let allocations = form.allocations;
      if (!requiresIdentity) {
        allocations = form.allocations.map((row) => {
          let warehouseId = row.warehouse_id;
          let locationId = row.location_id;
          const qrCode = row.location_qr.trim().toUpperCase();
          if (qrCode) {
            const matchedLocation = locationByQrCode.get(qrCode);
            if (matchedLocation) {
              warehouseId = matchedLocation.warehouse_id;
              locationId = matchedLocation.location_id;
            }
          }
          return {
            ...row,
            location_id: locationId,
            location_qr: qrCode,
            warehouse_id: warehouseId,
          };
        });

        const allocationTotal = sumPutawayAllocations(allocations);
        if (Math.abs(allocationTotal - qtyToReceive) > 0.0001) {
          setIsSaving(false);
          setErrorMessage("Tổng SL nhập kho theo các dòng phân bổ phải đúng bằng SL xác nhận.");
          return;
        }

        const hasInvalidAllocation = allocations.some((row) => !row.warehouse_id || !row.location_id || parsePositiveQty(row.qty) <= 0);
        if (hasInvalidAllocation) {
          setIsSaving(false);
          setErrorMessage("Mỗi dòng nhập kho cần có SL, kho và kệ hợp lệ.");
          return;
        }
      } else {
        if (!identityMode) {
          setIsSaving(false);
          setErrorMessage("Thiếu cấu hình hình thức nhận diện của mặt hàng.");
          return;
        }
        if (!hasCompleteIdentityRows(form.identity_rows, qtyToReceive, identityMode)) {
          setIsSaving(false);
          setErrorMessage("Mỗi dòng nhận diện phải có mã, kho và kệ đầy đủ trước khi hoàn tất nhập kho.");
          return;
        }
        allocations = [];
      }

      let activeReceiptId = openReceipt?.purchase_receipt_id ?? "";
      if (!activeReceiptId) {
        const createdBatch = await supabase.rpc("create_purchase_receipt_batch", {
          p_notes: null,
          p_purchase_order_id: selectedOrder.purchase_order_id,
        });
        if (createdBatch.error || !createdBatch.data) {
          setIsSaving(false);
          setErrorMessage(createdBatch.error?.message ?? "Không mở được đợt nhận kho.");
          return;
        }
        activeReceiptId = String(createdBatch.data);
        setSelectedReceiptId(activeReceiptId);
      }

      const receiptMetaUpdate = await supabase
        .from("purchase_receipts")
        .update({
          receipt_source_type: "RUNNER_DELIVERY",
        })
        .eq("purchase_receipt_id", activeReceiptId);

      if (receiptMetaUpdate.error && !receiptMetaUpdate.error.message.includes("receipt_source_type")) {
        setIsSaving(false);
        setErrorMessage(receiptMetaUpdate.error.message);
        return;
      }

      if (requiresIdentity) {
        for (const identityRow of form.identity_rows) {
          const receiptResult = await supabase.rpc("receive_purchase_order_line", {
            p_identity_qr_code: identityMode === "QR" || identityMode === "QR_AND_SERIAL" ? identityRow.qr_code.trim() : null,
            p_identity_serial_no: identityMode === "SERIAL" || identityMode === "QR_AND_SERIAL" ? identityRow.serial_no.trim() : null,
            p_location_id: identityRow.location_id,
            p_notes: form.confirmNote || null,
            p_print_qr: identityMode === "QR" || identityMode === "QR_AND_SERIAL",
            p_purchase_order_line_id: matchingOrderLine.purchase_order_line_id,
            p_purchase_receipt_id: activeReceiptId,
            p_qty: 1,
            p_serial_nos: null,
            p_unit_cost: 0,
            p_warehouse_id: identityRow.warehouse_id,
          });

          if (receiptResult.error) {
            setIsSaving(false);
            setErrorMessage(receiptResult.error.message);
            return;
          }
        }
      } else {
        for (const allocation of allocations) {
          const receiptResult = await supabase.rpc("receive_purchase_order_line", {
            p_identity_qr_code: null,
            p_identity_serial_no: null,
            p_location_id: allocation.location_id,
            p_notes: form.confirmNote || null,
            p_print_qr: false,
            p_purchase_order_line_id: matchingOrderLine.purchase_order_line_id,
            p_purchase_receipt_id: activeReceiptId,
            p_qty: parsePositiveQty(allocation.qty),
            p_serial_nos: null,
            p_unit_cost: 0,
            p_warehouse_id: allocation.warehouse_id,
          });

          if (receiptResult.error) {
            setIsSaving(false);
            setErrorMessage(receiptResult.error.message);
            return;
          }
        }
      }

      const updateDeliveryLine = await supabase
        .from("purchase_delivery_receipt_lines")
        .update({
          location_id: allocations[allocations.length - 1]?.location_id || null,
          note: form.confirmNote.trim() || line.note,
          qty_received: Number(line.qty_received ?? 0) + qtyToReceive,
          warehouse_id: allocations[allocations.length - 1]?.warehouse_id || null,
        })
        .eq("purchase_delivery_receipt_line_id", line.purchase_delivery_receipt_line_id);

      if (updateDeliveryLine.error) {
        setIsSaving(false);
        setErrorMessage(updateDeliveryLine.error.message);
        return;
      }
    } else {
      const receiverName = form.receiverName.trim() || selectedReceivingDeliveryReceipt.receiver_confirmed_by_name || "";
      if (!receiverName) {
        setIsSaving(false);
        setErrorMessage("Cần nhập người nhận thực tế cho dòng giao trực tiếp.");
        return;
      }
      const directAction = form.afterDeliveryAction || line.after_delivery_action || deriveDefaultAfterDeliveryAction(
        requisitionLine?.purchase_nature_final ??
          requisitionLine?.purchase_nature_suggested ??
          deriveDefaultNature(item),
      );
      confirmedDirectAction = directAction;
      const directStatus = deriveDefaultDirectDeliveryStatus(
        directAction,
        requisitionLine?.purchase_nature_final ??
          requisitionLine?.purchase_nature_suggested ??
          deriveDefaultNature(item),
      );
      const receiverDepartmentId = form.receiverDepartmentId || line.receiver_department_id || requisitionLine?.requested_for_department_id || "";
      if (directAction === "LOAN_HANDOVER" && !receiverDepartmentId) {
        setIsSaving(false);
        setErrorMessage("Dòng cho mượn / bàn giao cần có lĩnh vực nhận.");
        return;
      }
      if (directAction === "LOAN_HANDOVER" && !form.expectedReturnAt) {
        setIsSaving(false);
        setErrorMessage("Dòng cho mượn / bàn giao cần có ngày dự kiến thu hồi.");
        return;
      }
      const requiresIdentity = requiresIdentityTracking(lineTracking, item);
      if (requiresIdentity) {
        if (!identityMode) {
          setIsSaving(false);
          setErrorMessage("Thiếu cấu hình hình thức nhận diện của mặt hàng.");
          return;
        }
        if (!hasCompleteDirectIdentityRows(form.identity_rows, qtyToReceive, identityMode)) {
          setIsSaving(false);
          setErrorMessage("Dòng giao trực tiếp cần QR/serial đầy đủ trước khi xác nhận.");
          return;
        }
      }

      const nextReceivedQty = Number(line.qty_received ?? 0) + qtyToReceive;
      const nextOrderReceived = Number(matchingOrderLine.qty_received ?? 0) + qtyToReceive;

      const directConfirmationPayload = requiresIdentity
        ? form.identity_rows.map((row) => ({
            after_delivery_action: directAction,
            company_id: selectedCompanyId,
            confirmed_at: new Date().toISOString(),
            confirmed_by: currentUserId || null,
            confirmed_qty: 1,
            direct_delivery_status: directStatus,
            expected_return_at: directAction === "LOAN_HANDOVER" ? `${form.expectedReturnAt}T00:00:00` : null,
            item_id: line.item_id,
            notes: form.confirmNote.trim() || null,
            purchase_delivery_receipt_line_id: line.purchase_delivery_receipt_line_id,
            purchase_requisition_line_id: line.purchase_requisition_line_id,
            qr_code: identityMode === "QR" || identityMode === "QR_AND_SERIAL" ? row.qr_code.trim() : null,
            receiver_department_id: receiverDepartmentId || null,
            receiver_name: receiverName,
            serial_no: identityMode === "SERIAL" || identityMode === "QR_AND_SERIAL" ? row.serial_no.trim() : null,
          }))
        : [
            {
              after_delivery_action: directAction,
              company_id: selectedCompanyId,
              confirmed_at: new Date().toISOString(),
              confirmed_by: currentUserId || null,
              confirmed_qty: qtyToReceive,
              direct_delivery_status: directStatus,
              expected_return_at: directAction === "LOAN_HANDOVER" ? `${form.expectedReturnAt}T00:00:00` : null,
              item_id: line.item_id,
              notes: form.confirmNote.trim() || null,
              purchase_delivery_receipt_line_id: line.purchase_delivery_receipt_line_id,
              purchase_requisition_line_id: line.purchase_requisition_line_id,
              qr_code: null,
              receiver_department_id: receiverDepartmentId || null,
              receiver_name: receiverName,
              serial_no: null,
            },
          ];

      const [deliveryLineUpdate, orderLineUpdate, requisitionLineUpdate, directConfirmationInsert] = await Promise.all([
        supabase
          .from("purchase_delivery_receipt_lines")
          .update({
            after_delivery_action: directAction,
            direct_delivery_status: directStatus,
            expected_return_at: directAction === "LOAN_HANDOVER" ? `${form.expectedReturnAt}T00:00:00` : null,
            note: form.confirmNote.trim() || line.note,
            qty_received: nextReceivedQty,
            receiver_department_id: receiverDepartmentId || null,
            receiver_name: receiverName,
          })
          .eq("purchase_delivery_receipt_line_id", line.purchase_delivery_receipt_line_id),
        supabase
          .from("purchase_order_lines")
          .update({
            qty_received: nextOrderReceived,
          })
          .eq("purchase_order_line_id", matchingOrderLine.purchase_order_line_id),
        requisitionLine
          ? supabase
              .from("purchase_requisition_lines")
              .update({
                received_qty: Number(requisitionLine.received_qty ?? 0) + qtyToReceive,
              })
              .eq("purchase_requisition_line_id", requisitionLine.purchase_requisition_line_id)
          : Promise.resolve({ error: null }),
        supabase.from("purchase_delivery_direct_confirmations").insert(directConfirmationPayload),
      ]);

      const directUpdateError = deliveryLineUpdate.error || orderLineUpdate.error || requisitionLineUpdate.error || directConfirmationInsert.error;
      if (directUpdateError) {
        setIsSaving(false);
        setErrorMessage(directUpdateError.message);
        return;
      }

      if (requiresIdentity && (identityMode === "QR_AND_SERIAL" || identityMode === "SERIAL")) {
        for (const row of form.identity_rows) {
          if (!row.serial_no.trim() || !row.qr_code.trim()) continue;
          const activationUpdate = await supabase
            .from("purchase_delivery_direct_activations")
            .update({
              serial_no: row.serial_no.trim(),
            })
            .eq("purchase_delivery_receipt_line_id", line.purchase_delivery_receipt_line_id)
            .eq("qr_code", row.qr_code.trim());
          if (activationUpdate.error) {
            setIsSaving(false);
            setErrorMessage(activationUpdate.error.message);
            return;
          }
        }
      }

      const confirmedQrCodes = requiresIdentity
        ? form.identity_rows
            .map((row) => row.qr_code.trim())
            .filter(Boolean)
        : [];
      if (confirmedQrCodes.length > 0) {
        const poolUseUpdate = await supabase
          .from("direct_delivery_qr_pool")
          .update({
            status: "USED",
            used_at: new Date().toISOString(),
          })
          .in("qr_code", confirmedQrCodes);
        if (poolUseUpdate.error) {
          setIsSaving(false);
          setErrorMessage(poolUseUpdate.error.message);
          return;
        }
      }

      const receiptHeaderUpdate = await supabase
        .from("purchase_delivery_receipts")
        .update({
          receiver_confirmation_note: form.confirmNote.trim() || selectedReceivingDeliveryReceipt.receiver_confirmation_note,
          receiver_confirmed_by_name: receiverName,
          received_at: new Date().toISOString(),
          received_by: currentUserId || null,
        })
        .eq("purchase_delivery_receipt_id", selectedReceivingDeliveryReceipt.purchase_delivery_receipt_id);

      if (receiptHeaderUpdate.error) {
        setIsSaving(false);
        setErrorMessage(receiptHeaderUpdate.error.message);
        return;
      }
    }

    const nextLineTotals = selectedReceivingDeliveryReceiptLines.map((row) =>
      row.purchase_delivery_receipt_line_id === line.purchase_delivery_receipt_line_id
        ? { ...row, qty_received: Number(row.qty_received ?? 0) + qtyToReceive }
        : row,
    );
    const receiptFullyReceived = nextLineTotals.every((row) => isDeliveryReceiptLineHandled(row));

    if (receiptFullyReceived) {
      const receiptStatusUpdate = await supabase
        .from("purchase_delivery_receipts")
        .update({
          received_at: new Date().toISOString(),
          received_by: currentUserId || null,
          status: "RECEIVED",
        })
        .eq("purchase_delivery_receipt_id", selectedReceivingDeliveryReceipt.purchase_delivery_receipt_id);

      if (receiptStatusUpdate.error) {
        setIsSaving(false);
        setErrorMessage(receiptStatusUpdate.error.message);
        return;
      }
    }

    setDeliveryReceiveForms((current) => ({
      ...current,
      [line.purchase_delivery_receipt_line_id]: emptyDeliveryReceiveForm(),
    }));
    setActiveDeliveryConfirmLineId(line.purchase_delivery_receipt_line_id);
    setEditingDeliveryConfirmLineId("");
    setSuccessMessage(
      (line.delivery_mode ?? selectedReceivingDeliveryReceipt.delivery_mode) === "TO_WAREHOUSE"
        ? "Đã xác nhận nhận kho theo phiếu giao NCC."
        : confirmedDirectAction === "LOAN_HANDOVER"
          ? "Đã xác nhận giao trực tiếp theo nhánh cho mượn / bàn giao."
          : "Đã xác nhận giao trực tiếp dùng ngay.",
    );
    setIsSaving(false);
    await loadData();
  }

  async function completeReceiptBatch() {
    if (!selectedReceipt) return;
    if ((selectedReceipt.receipt_source_type ?? "DIRECT_SUPPLIER") === "DIRECT_SUPPLIER") {
      const hasReceivedLines = selectedReceiptLines.some((line) => Number(line.qty_received ?? 0) > 0);
      if (!hasReceivedLines) {
        setErrorMessage("Phiếu nhận trực tiếp chưa có số lượng nhận. Hãy nhập ít nhất một dòng trước khi kết thúc đợt.");
        return;
      }
    }
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);
    const { error } = await supabase.rpc("complete_purchase_receipt_batch", {
      p_purchase_receipt_id: selectedReceipt.purchase_receipt_id,
    });
    setIsSaving(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setSuccessMessage("Đã kết thúc đợt nhận.");
    await loadData();
  }

  async function closeReceivingForOrder() {
    if (!selectedOrder) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);
    const { error } = await supabase.rpc("close_purchase_order_receiving", {
      p_purchase_order_id: selectedOrder.purchase_order_id,
    });
    setIsSaving(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setSuccessMessage("Đã kết thúc nhập hàng cho đơn này.");
    await loadData();
  }

  async function completeOrder() {
    if (!selectedOrder) return;
    if (!allVendorGroupsResolvedForClose) {
      setErrorMessage("Đơn mua còn NCC chưa chốt xong SL tính tiền / trách nhiệm chênh lệch, chưa thể chốt đơn.");
      return;
    }
    if (!allOrderReceiptsReconciled) {
      setErrorMessage("Còn phiếu giao / phiếu nhận chưa đối chiếu bill, chưa thể chốt đơn.");
      return;
    }
    if (unreconciledReceiptMessages.length > 0) {
      setErrorMessage("Còn dòng vật tư hoặc phiếu giao chưa đủ điều kiện chốt đơn.");
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);
    const { error } = await supabase.rpc("complete_purchase_order", {
      p_notes: completionNotes || null,
      p_purchase_order_id: selectedOrder.purchase_order_id,
      p_vendor_id: completionVendorId || selectedOrder.vendor_id || null,
    });
    setIsSaving(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setSuccessMessage("Đã chốt đơn mua.");
    await loadData();
  }

  function updateRunnerLineDraft(lineId: string, patch: Partial<DeliveryRunnerLineDraft>) {
    setRunnerLineDrafts((current) => ({
      ...current,
      [lineId]: {
        afterDeliveryAction: current[lineId]?.afterDeliveryAction ?? resolvedRunnerDraftDefaults[lineId]?.afterDeliveryAction ?? "USE_NOW",
        activationRows: current[lineId]?.activationRows ?? resolvedRunnerDraftDefaults[lineId]?.activationRows ?? [],
        directQty: current[lineId]?.directQty ?? resolvedRunnerDraftDefaults[lineId]?.directQty ?? "0",
        expectedReturnAt: current[lineId]?.expectedReturnAt ?? resolvedRunnerDraftDefaults[lineId]?.expectedReturnAt ?? "",
        include: current[lineId]?.include ?? resolvedRunnerDraftDefaults[lineId]?.include ?? true,
        note: current[lineId]?.note ?? resolvedRunnerDraftDefaults[lineId]?.note ?? "",
        receiverDepartmentId:
          current[lineId]?.receiverDepartmentId ?? resolvedRunnerDraftDefaults[lineId]?.receiverDepartmentId ?? "",
        receiverName: current[lineId]?.receiverName ?? resolvedRunnerDraftDefaults[lineId]?.receiverName ?? "",
        qtySent: current[lineId]?.qtySent ?? resolvedRunnerDraftDefaults[lineId]?.qtySent ?? "0",
        ...patch,
      },
    }));
  }

  function updateOrderQtyDraft(lineId: string, patch: Partial<OrderQtyDraft>) {
    setOrderQtyDrafts((current) => ({
      ...current,
      [lineId]: {
        qtyToOrder: current[lineId]?.qtyToOrder ?? "0",
        ...patch,
      },
    }));
  }

  function revokeRunnerDocumentDrafts(drafts: RunnerDocumentDraft[]) {
    drafts.forEach((draft) => URL.revokeObjectURL(draft.preview_url));
  }

  function appendRunnerDocumentFileArray(files: File[]) {
    if (files.length === 0) return;
    const acceptedFiles = files.filter((file) => {
      if (file.type === "application/pdf") return true;
      if (file.type.startsWith("image/")) return true;
      return isImageDocumentUrl(file.name);
    });
    if (acceptedFiles.length === 0) {
      setErrorMessage("Chỉ hỗ trợ ảnh hoặc file PDF cho chứng từ mua hàng.");
      return;
    }
    setErrorMessage(null);
    if (existingReceiptDocumentTarget) {
      const [firstFile] = acceptedFiles;
      if (!firstFile) return;
      if (firstFile.type.startsWith("image/") || isImageDocumentUrl(firstFile.name)) {
        if (activeRunnerImageEdit) {
          setRunnerImageEditQueue((current) => [firstFile, ...current]);
        } else {
          setActiveRunnerImageEdit(buildRunnerImageEditDraft(firstFile));
        }
      } else {
        void upsertExistingReceiptDocument(firstFile, existingReceiptDocumentTarget);
      }
      return;
    }
    if (runnerDocumentReplaceTargetId) {
      const [replacementFile, ...remainingFiles] = acceptedFiles;
      if (replacementFile) {
        if (replacementFile.type.startsWith("image/") || isImageDocumentUrl(replacementFile.name)) {
          const remainingImageFiles = remainingFiles.filter((file) => file.type.startsWith("image/") || isImageDocumentUrl(file.name));
          const remainingOtherFiles = remainingFiles.filter((file) => !(file.type.startsWith("image/") || isImageDocumentUrl(file.name)));
          if (remainingOtherFiles.length > 0) {
            setRunnerDocumentDrafts((current) => [...current, ...remainingOtherFiles.map((file) => buildRunnerDocumentDraft(file))]);
          }
          if (activeRunnerImageEdit) {
            setRunnerImageEditQueue((current) => [replacementFile, ...current, ...remainingImageFiles]);
          } else {
            setActiveRunnerImageEdit(buildRunnerImageEditDraft(replacementFile));
            if (remainingImageFiles.length > 0) {
              setRunnerImageEditQueue((current) => [...current, ...remainingImageFiles]);
            }
          }
        } else {
          const replacementDraft = buildRunnerDocumentDraft(replacementFile);
          setRunnerDocumentDrafts((current) =>
            current.map((draft) => {
              if (draft.id !== runnerDocumentReplaceTargetId) return draft;
              URL.revokeObjectURL(draft.preview_url);
              return replacementDraft;
            }),
          );
          setRunnerDocumentReplaceTargetId("");
          if (remainingFiles.length > 0) {
            setRunnerDocumentDrafts((current) => [...current, ...remainingFiles.map((file) => buildRunnerDocumentDraft(file))]);
          }
        }
      }
      return;
    }
    const imageFiles = acceptedFiles.filter((file) => file.type.startsWith("image/") || isImageDocumentUrl(file.name));
    const otherFiles = acceptedFiles.filter((file) => !(file.type.startsWith("image/") || isImageDocumentUrl(file.name)));
    if (otherFiles.length > 0) {
      setRunnerDocumentDrafts((current) => [...current, ...otherFiles.map((file) => buildRunnerDocumentDraft(file))]);
    }
    if (imageFiles.length > 0) {
      if (activeRunnerImageEdit) {
        setRunnerImageEditQueue((current) => [...current, ...imageFiles]);
      } else {
        const [firstFile, ...restFiles] = imageFiles;
        setActiveRunnerImageEdit(buildRunnerImageEditDraft(firstFile));
        if (restFiles.length > 0) {
          setRunnerImageEditQueue((current) => [...current, ...restFiles]);
        }
      }
    }
  }

  function appendRunnerDocumentFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    appendRunnerDocumentFileArray(Array.from(fileList));
  }

  function removeRunnerDocumentDraft(draftId: string) {
    setRunnerDocumentDrafts((current) => {
      const next = current.filter((draft) => draft.id !== draftId);
      const removed = current.find((draft) => draft.id === draftId);
      if (removed) URL.revokeObjectURL(removed.preview_url);
      return next;
    });
    if (runnerDocumentReplaceTargetId === draftId) {
      setRunnerDocumentReplaceTargetId("");
    }
  }

  function handleRunnerScanInputChange(event: ChangeEvent<HTMLInputElement>) {
    appendRunnerDocumentFiles(event.target.files);
    event.target.value = "";
  }

  function handleRunnerUploadInputChange(event: ChangeEvent<HTMLInputElement>) {
    appendRunnerDocumentFiles(event.target.files);
    event.target.value = "";
  }

  function stopRunnerCamera() {
    runnerCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    runnerCameraStreamRef.current = null;
    setIsRunnerCameraOpen(false);
    setRunnerCameraError(null);
  }

  async function openRunnerCameraCapture() {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      if (existingReceiptDocumentTarget) {
        existingReceiptScanInputRef.current?.click();
      } else {
        runnerScanInputRef.current?.click();
      }
      return;
    }

    try {
      runnerCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
        },
        audio: false,
      });
      runnerCameraStreamRef.current = stream;
      setRunnerCameraError(null);
      setIsRunnerCameraOpen(true);
    } catch (error) {
      console.error("runner camera open failed", error);
      setRunnerCameraError("Không mở được camera trên thiết bị này. Bạn có thể chọn ảnh từ máy.");
      if (existingReceiptDocumentTarget) {
        existingReceiptScanInputRef.current?.click();
      } else {
        runnerScanInputRef.current?.click();
      }
    }
  }

  async function retakeRunnerDocumentDraft(draftId: string) {
    setRunnerDocumentReplaceTargetId(draftId);
    await openRunnerCameraCapture();
  }

  async function captureRunnerCameraFrame() {
    const video = runnerCameraVideoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setRunnerCameraError("Camera chưa sẵn sàng để chụp.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setRunnerCameraError("Thiết bị không hỗ trợ chụp ảnh từ camera.");
      return;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.95));
    if (!blob) {
      setRunnerCameraError("Không tạo được ảnh từ camera.");
      return;
    }

    const file = new File([blob], `purchase-document-${Date.now()}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
    stopRunnerCamera();
    appendRunnerDocumentFileArray([file]);
  }

  function openDocumentPreview(title: string, items: DocumentPreviewItem[], preferredId?: string) {
    if (items.length === 0) return;
    setDocumentPreviewTitle(title);
    setDocumentPreviewItems(items);
    setActiveDocumentPreviewId(preferredId && items.some((item) => item.id === preferredId) ? preferredId : items[0]?.id ?? "");
    setBrokenDocumentPreviewIds([]);
  }

  function closeDocumentPreview() {
    setDocumentPreviewTitle("");
    setDocumentPreviewItems([]);
    setActiveDocumentPreviewId("");
    setBrokenDocumentPreviewIds([]);
  }

  const markDocumentPreviewBroken = useCallback((id: string) => {
    setBrokenDocumentPreviewIds((current) => (current.includes(id) ? current : [...current, id]));
  }, []);

  const clearDocumentPreviewBroken = useCallback((id: string) => {
    setBrokenDocumentPreviewIds((current) => current.filter((itemId) => itemId !== id));
  }, []);

  function cancelRunnerImageEdit() {
    if (activeRunnerImageEdit) {
      URL.revokeObjectURL(activeRunnerImageEdit.previewUrl);
    }
    setRunnerDocumentReplaceTargetId("");
    setExistingReceiptDocumentTarget(null);
    if (runnerImageEditQueue.length > 0) {
      const [nextFile, ...rest] = runnerImageEditQueue;
      setRunnerImageEditQueue(rest);
      setActiveRunnerImageEdit(buildRunnerImageEditDraft(nextFile));
    } else {
      setActiveRunnerImageEdit(null);
    }
  }

  async function retakeRunnerImageEdit() {
    if (activeRunnerImageEdit) {
      URL.revokeObjectURL(activeRunnerImageEdit.previewUrl);
    }
    setActiveRunnerImageEdit(null);
    await openRunnerCameraCapture();
  }

  function updateRunnerImageEdit(patch: Partial<Omit<RunnerImageEditDraft, "file" | "previewUrl">>) {
    setActiveRunnerImageEdit((current) => (current ? { ...current, ...patch } : current));
  }

  function startRunnerCropDrag(
    edge: "top" | "bottom" | "left" | "right",
    event?: React.PointerEvent<HTMLButtonElement>,
  ) {
    event?.preventDefault();
    event?.stopPropagation();
    event?.currentTarget.setPointerCapture?.(event.pointerId);
    document.body.style.userSelect = "none";
    runnerCropDragRef.current = edge;
  }

  async function commitRunnerImageEdit(useCrop: boolean) {
    if (!activeRunnerImageEdit) return;

    const originalFile = activeRunnerImageEdit.file;
    let nextFile = originalFile;

    if (useCrop || activeRunnerImageEdit.enhanceDocument) {
      const imageUrl = URL.createObjectURL(originalFile);
      let image: HTMLImageElement;
      try {
        image = await new Promise<HTMLImageElement>((resolve, reject) => {
          const element = new window.Image();
          element.onload = () => resolve(element);
          element.onerror = () => reject(new Error("Không mở được ảnh chứng từ để crop."));
          element.src = imageUrl;
        });
      } finally {
        URL.revokeObjectURL(imageUrl);
      }

      const width = image.naturalWidth;
      const height = image.naturalHeight;
      const leftPx = Math.round((activeRunnerImageEdit.cropLeft / 100) * width);
      const rightPx = Math.round((activeRunnerImageEdit.cropRight / 100) * width);
      const topPx = Math.round((activeRunnerImageEdit.cropTop / 100) * height);
      const bottomPx = Math.round((activeRunnerImageEdit.cropBottom / 100) * height);
      const cropWidth = Math.max(width - leftPx - rightPx, 100);
      const cropHeight = Math.max(height - topPx - bottomPx, 100);

      const canvas = document.createElement("canvas");
      canvas.width = cropWidth;
      canvas.height = cropHeight;
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("Trình duyệt không hỗ trợ xử lý ảnh chứng từ.");
      }

      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, cropWidth, cropHeight);
      context.filter = activeRunnerImageEdit.enhanceDocument ? "contrast(1.18) brightness(1.06) saturate(0.88)" : "none";
      context.drawImage(image, leftPx, topPx, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, originalFile.type || "image/jpeg", 0.95);
      });

      if (!blob) {
        throw new Error("Không tạo được file ảnh sau khi crop.");
      }

      const derivedName = originalFile.name.replace(/(\.[a-z0-9]+)$/i, "-scan$1");
      nextFile = new File([blob], derivedName, {
        type: blob.type || originalFile.type || "image/jpeg",
        lastModified: Date.now(),
      });
    }

    if (existingReceiptDocumentTarget) {
      URL.revokeObjectURL(activeRunnerImageEdit.previewUrl);
      setActiveRunnerImageEdit(null);
      const target = existingReceiptDocumentTarget;
      setExistingReceiptDocumentTarget(null);
      if (runnerImageEditQueue.length > 0) {
        const [queuedFile, ...rest] = runnerImageEditQueue;
        setRunnerImageEditQueue(rest);
        setActiveRunnerImageEdit(buildRunnerImageEditDraft(queuedFile));
      }
      await upsertExistingReceiptDocument(nextFile, target);
      return;
    }

    const nextDraft = buildRunnerDocumentDraft(nextFile);
    if (runnerDocumentReplaceTargetId) {
      setRunnerDocumentDrafts((current) =>
        current.map((draft) => {
          if (draft.id !== runnerDocumentReplaceTargetId) return draft;
          URL.revokeObjectURL(draft.preview_url);
          return nextDraft;
        }),
      );
      setRunnerDocumentReplaceTargetId("");
    } else {
      setRunnerDocumentDrafts((current) => [...current, nextDraft]);
    }
    URL.revokeObjectURL(activeRunnerImageEdit.previewUrl);
    if (runnerImageEditQueue.length > 0) {
      const [queuedFile, ...rest] = runnerImageEditQueue;
      setRunnerImageEditQueue(rest);
      setActiveRunnerImageEdit(buildRunnerImageEditDraft(queuedFile));
    } else {
      setActiveRunnerImageEdit(null);
    }
  }

  function resetDeliveryComposer() {
    revokeRunnerDocumentDrafts(runnerDocumentDrafts);
    if (activeRunnerImageEdit) {
      URL.revokeObjectURL(activeRunnerImageEdit.previewUrl);
    }
    stopRunnerCamera();
    setIsDeliveryComposerOpen(false);
    setRunnerVendorId("");
    setRunnerNotes("");
    setRunnerDocumentDrafts([]);
    setRunnerDocumentReplaceTargetId("");
    setExistingReceiptDocumentTarget(null);
    setRunnerImageEditQueue([]);
    setActiveRunnerImageEdit(null);
    setRunnerLineDrafts({});
    setExpandedRunnerComposerLineId("");
    setSelectedVendorNeededItemKeys([]);
    setIsVendorDeliveryConfirmOpen(false);
  }

  function toggleVendorDeliveryOrder(orderId: string) {
    const isAdding = !selectedVendorDeliveryOrderIds.includes(orderId);
    setSelectedVendorDeliveryOrderIds((current) => (current.includes(orderId) ? current.filter((id) => id !== orderId) : [...current, orderId]));
    if (isAdding) {
      const selectedNeededKeys = new Set(selectedVendorNeededItemKeys);
      const candidateLines = vendorDeliveryCandidateOrderLinesByOrderId.get(orderId) ?? [];
      setRunnerLineDrafts((current) => {
        const next = { ...current };
        candidateLines.forEach(({ item, line, order, outstandingQty }) => {
          const groupKey = `${order.vendor_id ?? "__no_vendor__"}__${getRequisitionLineItemKey(line)}`;
          const shouldFill = selectedNeededKeys.has(groupKey);
          const previous = next[line.purchase_requisition_line_id];
          const lineNature = line.purchase_nature_final ?? line.purchase_nature_suggested ?? deriveDefaultNature(item);
          next[line.purchase_requisition_line_id] = {
            afterDeliveryAction: previous?.afterDeliveryAction ?? deriveDefaultAfterDeliveryAction(lineNature),
            activationRows: previous?.activationRows ?? [],
            directQty: previous?.directQty ?? "0",
            expectedReturnAt: previous?.expectedReturnAt ?? "",
            include: previous?.include ?? shouldFill,
            note: previous?.note ?? "",
            receiverDepartmentId: previous?.receiverDepartmentId ?? line.requested_for_department_id ?? "",
            receiverName: previous?.receiverName ?? line.receiver_label ?? "",
            qtySent:
              shouldFill && (!previous || Number(previous.qtySent ?? 0) === 0)
                ? String(outstandingQty)
                : previous?.qtySent ?? "0",
          };
        });
        return next;
      });
    }
    setSelectedDeliveryReceiptId("");
    setSelectedReceivingDeliveryReceiptId("");
    requestAnimationFrame(() => {
      deliveryDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function toggleVendorNeededItemGroup(group: VendorNeededItemGroup) {
    const isSelecting = !selectedVendorNeededItemKeys.includes(group.key);
    if (group.vendorId !== "__no_vendor__" && runnerVendorId !== group.vendorId) {
      setRunnerVendorId(group.vendorId);
    }
    setSelectedVendorNeededItemKeys((current) =>
      current.includes(group.key) ? current.filter((key) => key !== group.key) : [...current, group.key],
    );
    const relatedOrderIds = Array.from(new Set(group.lines.map((row) => row.order.purchase_order_id)));
    setSelectedVendorDeliveryOrderIds((current) => {
      if (isSelecting) return Array.from(new Set([...current, ...relatedOrderIds]));
      const remainingNeededKeys = selectedVendorNeededItemKeys.filter((key) => key !== group.key);
      const remainingAutoOrderIds = new Set(
        vendorNeededItemGroups
          .filter((itemGroup) => remainingNeededKeys.includes(itemGroup.key))
          .flatMap((itemGroup) => itemGroup.lines.map((row) => row.order.purchase_order_id)),
      );
      return current.filter((orderId) => !relatedOrderIds.includes(orderId) || remainingAutoOrderIds.has(orderId));
    });
    setRunnerLineDrafts((current) => {
      const next = { ...current };
      group.lines.forEach(({ item, line, outstandingQty }) => {
        const previous = next[line.purchase_requisition_line_id];
        const lineNature = line.purchase_nature_final ?? line.purchase_nature_suggested ?? deriveDefaultNature(item);
        next[line.purchase_requisition_line_id] = {
          afterDeliveryAction: previous?.afterDeliveryAction ?? deriveDefaultAfterDeliveryAction(lineNature),
          activationRows: previous?.activationRows ?? [],
          directQty: previous?.directQty ?? "0",
          expectedReturnAt: previous?.expectedReturnAt ?? "",
          include: isSelecting,
          note: previous?.note ?? "",
          receiverDepartmentId: previous?.receiverDepartmentId ?? line.requested_for_department_id ?? "",
          receiverName: previous?.receiverName ?? line.receiver_label ?? "",
          qtySent: isSelecting
            ? !previous || Number(previous.qtySent ?? 0) === 0
              ? String(outstandingQty)
              : previous.qtySent
            : "0",
        };
      });
      return next;
    });
    setSelectedDeliveryReceiptId("");
    setSelectedReceivingDeliveryReceiptId("");
  }

  function openDeliveryComposerForOrder(order: PurchaseOrderRow) {
    setSelectedOrderId(order.purchase_order_id);
    setSelectedRequisitionId(order.purchase_requisition_id ?? "");
    setSelectedDeliveryAggregateKey("");
    setSelectedVendorDeliveryOrderIds([]);
    setSelectedDeliveryReceiptId("");
    setSelectedReceivingDeliveryReceiptId("");
    setExpandedRunnerComposerLineId("");
    setIsDeliveryComposerOpen(true);
  }

  function openDeliveryComposerForAggregate(group: DeliveryAggregateGroup) {
    setSelectedDeliveryAggregateKey(group.key);
    setSelectedOrderId("");
    setSelectedRequisitionId("");
    setSelectedVendorDeliveryOrderIds([]);
    setSelectedDeliveryReceiptId("");
    setSelectedReceivingDeliveryReceiptId("");
    setExpandedRunnerComposerLineId("");
    setIsDeliveryComposerOpen(true);
  }

  useEffect(() => {
    return () => {
      if (activeRunnerImageEdit) {
        URL.revokeObjectURL(activeRunnerImageEdit.previewUrl);
      }
    };
  }, [activeRunnerImageEdit]);

  useEffect(() => {
    return () => {
      runnerCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (!isRunnerCameraOpen) return;
    const stream = runnerCameraStreamRef.current;
    const video = runnerCameraVideoRef.current;
    if (!stream || !video) return;
    video.srcObject = stream;
    void video.play().catch((error) => {
      console.error("runner camera play failed", error);
      setRunnerCameraError("Camera đã mở nhưng không phát được hình xem trước. Bạn có thể chọn ảnh từ máy.");
    });
  }, [isRunnerCameraOpen]);

  useEffect(() => {
    if (!activeRunnerImageEdit) return;

    const handlePointerMove = (event: PointerEvent) => {
      const activeEdge = runnerCropDragRef.current;
      const image = runnerImagePreviewRef.current;
      if (!activeEdge || !image) return;
      event.preventDefault();

      const rect = image.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      setActiveRunnerImageEdit((current) => {
        if (!current) return current;
        const minVisible = 5;
        if (activeEdge === "top") {
          const nextValue = clampCropPercent(((event.clientY - rect.top) / rect.height) * 100, 0, 100 - current.cropBottom - minVisible);
          return { ...current, cropTop: nextValue };
        }
        if (activeEdge === "bottom") {
          const nextValue = clampCropPercent(((rect.bottom - event.clientY) / rect.height) * 100, 0, 100 - current.cropTop - minVisible);
          return { ...current, cropBottom: nextValue };
        }
        if (activeEdge === "left") {
          const nextValue = clampCropPercent(((event.clientX - rect.left) / rect.width) * 100, 0, 100 - current.cropRight - minVisible);
          return { ...current, cropLeft: nextValue };
        }
        const nextValue = clampCropPercent(((rect.right - event.clientX) / rect.width) * 100, 0, 100 - current.cropLeft - minVisible);
        return { ...current, cropRight: nextValue };
      });
    };

    const stopDrag = () => {
      document.body.style.userSelect = "";
      runnerCropDragRef.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopDrag);
    window.addEventListener("pointercancel", stopDrag);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopDrag);
      window.removeEventListener("pointercancel", stopDrag);
      document.body.style.userSelect = "";
      runnerCropDragRef.current = null;
    };
  }, [activeRunnerImageEdit]);

  async function createDirectDeliveryQrPoolLabels() {
    if (!selectedCompanyId) {
      setErrorMessage("Cần chọn công ty để tạo pool tem giao trực tiếp.");
      return;
    }
    const qty = Math.max(Math.trunc(Number(poolLabelQty || 0)), 0);
    if (qty <= 0) {
      setErrorMessage("Số tem pool cần tạo phải lớn hơn 0.");
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);

    const now = new Date();
    const stamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
      String(now.getHours()).padStart(2, "0"),
    ].join("");
    const existingPoolCount = directDeliveryQrPool.length;
    const codes = Array.from({ length: qty }, (_, index) => `POOL-QR-${stamp}-${String(existingPoolCount + index + 1).padStart(4, "0")}`);
    const insertResult = await supabase
      .from("direct_delivery_qr_pool")
      .insert(
        codes.map((code) => ({
          activated_at: null,
          activated_by: null,
          company_id: selectedCompanyId,
          created_by: currentUserId || null,
          item_id: null,
          qr_code: code,
          print_count: 0,
          printed_at: null,
          printed_by: null,
          status: "AVAILABLE",
          used_at: null,
        })),
      )
      .select("direct_delivery_qr_pool_id, company_id, item_id, qr_code, status, printed_at, printed_by, print_count");

    setIsSaving(false);
    if (insertResult.error) {
      setErrorMessage(insertResult.error.message);
      return;
    }

    const insertedRows = (insertResult.data ?? []) as DirectDeliveryQrPoolRow[];
    setDirectDeliveryQrPool((current) => [...insertedRows, ...current]);
    setSuccessMessage(`Đã tạo ${qty} tem pool giao trực tiếp.`);
    await printLabelsDirect(
      "Pool tem giao trực tiếp",
      insertedRows.map((row) => ({
        caption: row.qr_code,
        code: row.qr_code,
        description: "Tem trắng giao trực tiếp",
        qrValue: row.qr_code,
        topLabel: "POOL",
      })),
    );
    await markDirectPoolRowsPrinted(insertedRows);
  }

  function activateRunnerDirectPoolQr(line: PurchaseRequisitionLineRow, scannedValue: string) {
    const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
    const draft = resolvedRunnerDraftDefaults[line.purchase_requisition_line_id];
    const directQty = Math.max(Math.trunc(Number(draft?.directQty ?? 0)), 0);
    if (!item || !draft || directQty <= 0) {
      setErrorMessage("Cần nhập SL giao trực tiếp trước khi kích hoạt tem QR.");
      return;
    }
    const identityMode = resolveIdentityMode(
      resolvedLineFlowDrafts[line.purchase_requisition_line_id]?.tracking ??
        line.tracking_mode_final ??
        line.tracking_mode_suggested ??
        deriveDefaultTracking(item),
      item,
    );
    if (identityMode !== "QR" && identityMode !== "QR_AND_SERIAL") {
      setErrorMessage("Dòng này không cần kích hoạt QR giao trực tiếp.");
      return;
    }
    if ((draft.activationRows?.length ?? 0) >= directQty) {
      setErrorMessage("Đã kích hoạt đủ số tem QR cho phần giao trực tiếp.");
      return;
    }

    const normalized = normalizeDirectDeliveryQrCode(scannedValue);
    if ((draft.activationRows ?? []).some((row) => normalizeDirectDeliveryQrCode(row.qr_code) === normalized)) {
      setErrorMessage("Tem QR này đã được kích hoạt trong dòng giao trực tiếp này.");
      return;
    }
    if (activatedRunnerPoolCodes.has(normalized)) {
      setErrorMessage("Tem pool này đã được gán cho dòng giao trực tiếp khác trong cùng phiếu.");
      return;
    }
    const poolRow = directDeliveryQrPool.find((row) => row.status === "AVAILABLE" && normalizeDirectDeliveryQrCode(row.qr_code) === normalized);
    if (!poolRow && !normalized.startsWith("POOL-QR-")) {
      setErrorMessage("Không tìm thấy tem pool còn hiệu lực cho dòng giao trực tiếp này.");
      return;
    }

    updateRunnerLineDraft(line.purchase_requisition_line_id, {
      activationRows: [
        ...(draft.activationRows ?? []),
        {
          direct_delivery_qr_pool_id: poolRow?.direct_delivery_qr_pool_id ?? null,
          id: buildTempId(),
          qr_code: poolRow?.qr_code ?? normalized,
          serial_no: "",
        },
      ],
    });
    setSuccessMessage(`Đã kích hoạt tem ${(poolRow?.qr_code ?? normalized)}.`);
  }

  function activateRunnerDirectPoolQrForAggregate(group: DeliveryAggregateGroup, scannedValue: string) {
    const draft = resolvedAggregateRunnerDrafts[group.key];
    const directQty = Math.max(Math.trunc(Number(draft?.directQty ?? 0)), 0);
    if (!group.item || !draft || directQty <= 0) {
      setErrorMessage("Cần nhập SL giao trực tiếp trước khi kích hoạt tem QR.");
      return;
    }
    const identityMode = resolveIdentityMode(group.trackingMode, group.item);
    if (identityMode !== "QR" && identityMode !== "QR_AND_SERIAL") {
      setErrorMessage("Dòng tổng hợp này không cần kích hoạt QR giao trực tiếp.");
      return;
    }
    if ((draft.activationRows?.length ?? 0) >= directQty) {
      setErrorMessage("Đã kích hoạt đủ số tem QR cho phần giao trực tiếp.");
      return;
    }

    const normalized = normalizeDirectDeliveryQrCode(scannedValue);
    if ((draft.activationRows ?? []).some((row) => normalizeDirectDeliveryQrCode(row.qr_code) === normalized)) {
      setErrorMessage("Tem QR này đã được kích hoạt trong dòng giao trực tiếp này.");
      return;
    }
    if (activatedRunnerPoolCodes.has(normalized)) {
      setErrorMessage("Tem pool này đã được gán cho dòng giao trực tiếp khác trong cùng phiếu.");
      return;
    }
    const poolRow = directDeliveryQrPool.find((row) => row.status === "AVAILABLE" && normalizeDirectDeliveryQrCode(row.qr_code) === normalized);
    if (!poolRow && !normalized.startsWith("POOL-QR-")) {
      setErrorMessage("Không tìm thấy tem pool còn hiệu lực cho dòng giao trực tiếp này.");
      return;
    }

    updateRunnerLineDraft(group.key, {
      activationRows: [
        ...(draft.activationRows ?? []),
        {
          direct_delivery_qr_pool_id: poolRow?.direct_delivery_qr_pool_id ?? null,
          id: buildTempId(),
          qr_code: poolRow?.qr_code ?? normalized,
          serial_no: "",
        },
      ],
    });
    setSuccessMessage(`Đã kích hoạt tem ${(poolRow?.qr_code ?? normalized)}.`);
  }

  function removeRunnerActivationRow(lineId: string, activationRowId: string) {
    const draft = runnerLineDrafts[lineId];
    if (!draft) return;
    updateRunnerLineDraft(lineId, {
      activationRows: (draft.activationRows ?? []).filter((row) => row.id !== activationRowId),
    });
  }

  async function ensureDirectReceiptBatch() {
    if (!selectedOrder) return;

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);

    let receiptId = openDirectReceipt?.purchase_receipt_id ?? "";
    if (!receiptId) {
      const createdBatch = await supabase.rpc("create_purchase_receipt_batch", {
        p_notes: directReceiptNotes.trim() || null,
        p_purchase_order_id: selectedOrder.purchase_order_id,
      });

      if (createdBatch.error || !createdBatch.data) {
        setIsSaving(false);
        setErrorMessage(createdBatch.error?.message ?? "Không tạo được phiếu nhận trực tiếp từ NCC.");
        return null;
      }

      receiptId = String(createdBatch.data);
    }

    const updateReceiptResult = await supabase
      .from("purchase_receipts")
      .update({
        notes: directReceiptNotes.trim() || null,
        receipt_source_type: "DIRECT_SUPPLIER",
        vendor_invoice_no: directReceiptInvoiceNo.trim() || null,
      })
      .eq("purchase_receipt_id", receiptId);

    if (updateReceiptResult.error) {
      setIsSaving(false);
      setErrorMessage(
        updateReceiptResult.error.message.includes("receipt_source_type") || updateReceiptResult.error.message.includes("vendor_invoice_no")
          ? "Cần apply migration 202605030002_procurement_direct_receipt_reconcile.sql để dùng phiếu nhận trực tiếp từ NCC."
          : updateReceiptResult.error.message,
      );
      return null;
    }

    if (directReceiptVendorId && !selectedOrder.vendor_id) {
      const poVendorUpdate = await supabase
        .from("purchase_orders")
        .update({ vendor_id: directReceiptVendorId })
        .eq("purchase_order_id", selectedOrder.purchase_order_id);
      if (poVendorUpdate.error) {
        setIsSaving(false);
        setErrorMessage(poVendorUpdate.error.message);
        return null;
      }
    }

    if (directReceiptDocumentUrl.trim()) {
      const documentInsert = await supabase.from("purchase_receipt_documents").insert({
        document_type: "BILL_SCAN",
        file_name: directReceiptDocumentName.trim() || "Chứng từ NCC trực tiếp",
        file_url: directReceiptDocumentUrl.trim(),
        purchase_receipt_id: receiptId,
        uploaded_by: currentUserId || null,
      });
      if (documentInsert.error) {
        setIsSaving(false);
        setErrorMessage(
          documentInsert.error.message.includes("purchase_receipt_documents")
            ? "Cần apply migration 202605030002_procurement_direct_receipt_reconcile.sql để lưu chứng từ nhận trực tiếp."
            : documentInsert.error.message,
        );
        return null;
      }
    }

    setIsSaving(false);
    setSelectedReceiptId(receiptId);
    return receiptId;
  }

  async function uploadRunnerDocumentsForReceiptIds(receiptIds: string[]) {
    if (runnerDocumentDrafts.length === 0 || receiptIds.length === 0) return null;

    const uploadedDocuments: Array<{ file_name: string; file_url: string; storage_path: string }> = [];
    for (const draft of runnerDocumentDrafts) {
      const storagePath = `delivery-receipts/shared/${Date.now()}-${draft.id}-${sanitizeUploadFileName(draft.file_name || draft.file.name)}`;
      let uploadResult;
      try {
        uploadResult = await supabase.storage
          .from(purchaseDocumentBucket)
          .upload(storagePath, draft.file, {
            cacheControl: "3600",
            contentType: draft.file.type || undefined,
            upsert: false,
          });
      } catch (error) {
        if (uploadedDocuments.length > 0) {
          await supabase.storage
            .from(purchaseDocumentBucket)
            .remove(uploadedDocuments.map((document) => document.storage_path));
        }
        return error instanceof Error ? `Không upload được chứng từ mua hàng: ${error.message}` : "Không upload được chứng từ mua hàng.";
      }

      if (uploadResult.error) {
        if (uploadedDocuments.length > 0) {
          await supabase.storage
            .from(purchaseDocumentBucket)
            .remove(uploadedDocuments.map((document) => document.storage_path));
        }
        return uploadResult.error.message;
      }

      const { data: publicUrlData } = supabase.storage.from(purchaseDocumentBucket).getPublicUrl(storagePath);
      uploadedDocuments.push({
        file_name: draft.file_name || draft.file.name,
        file_url: publicUrlData.publicUrl,
        storage_path: storagePath,
      });
    }

    const rows = receiptIds.flatMap((receiptId) =>
      uploadedDocuments.map((document) => ({
        document_type: "BILL_SCAN",
        file_name: document.file_name,
        file_url: document.file_url,
        purchase_delivery_receipt_id: receiptId,
        uploaded_by: currentUserId || null,
      })),
    );

    const { error: documentError } = await supabase.from("purchase_delivery_receipt_documents").insert(rows);
    if (documentError) {
      await supabase.storage
        .from(purchaseDocumentBucket)
        .remove(uploadedDocuments.map((document) => document.storage_path));
      return documentError.message;
    }

    return null;
  }

  async function createVendorDeliveryReceipts(skipConfirm = false) {
    if (!runnerVendorId) {
      setErrorMessage("Cần chọn NCC trước khi tạo phiếu giao.");
      return;
    }

    const includedRows = vendorDeliveryIncludedRows;

    if (selectedVendorDeliveryOrders.length === 0 || includedRows.length === 0) {
      setErrorMessage("Cần chọn ít nhất một phiếu đặt và nhập SL giao lớn hơn 0.");
      return;
    }

    for (const row of includedRows) {
      if (!row.order.purchase_requisition_id || !row.requisition) {
        setErrorMessage(`Phiếu ${row.order.purchase_order_code} chưa gắn phiếu đề xuất gốc, không thể tạo PDR.`);
        return;
      }
      const item = row.line.item_id ? itemById.get(row.line.item_id) ?? null : null;
      const tracking = row.line.tracking_mode_final ?? row.line.tracking_mode_suggested ?? deriveDefaultTracking(item);
      const identityMode = resolveIdentityMode(tracking, item);
      if (row.qtySent > row.outstandingQty) {
        setErrorMessage(`${row.order.purchase_order_code} - ${labelRequisitionLineItem(row.line, item)} đang giao vượt SL còn lại.`);
        return;
      }
      if (row.directQty < 0 || row.directQty > row.qtySent) {
        setErrorMessage("SL giao trực tiếp phải từ 0 tới đúng SL giao của từng dòng.");
        return;
      }
      if (row.directQty > 0) {
        if (!row.draft?.receiverName.trim()) {
          setErrorMessage(`${row.order.purchase_order_code} - ${labelRequisitionLineItem(row.line, item)} cần nhập người nhận trực tiếp.`);
          return;
        }
        if ((identityMode === "QR" || identityMode === "QR_AND_SERIAL") && (row.draft?.activationRows?.length ?? 0) !== Math.trunc(row.directQty)) {
          setErrorMessage(`${row.order.purchase_order_code} - ${labelRequisitionLineItem(row.line, item)} cần kích hoạt đủ ${Math.trunc(row.directQty)} tem QR trước khi tạo phiếu giao.`);
          return;
        }
      }
    }

    if (!skipConfirm) {
      setErrorMessage(null);
      setIsVendorDeliveryConfirmOpen(true);
      return;
    }

    const rowsByRequisition = new Map<string, typeof includedRows>();
    includedRows.forEach((row) => {
      const requisitionId = row.order.purchase_requisition_id;
      if (!requisitionId) return;
      const current = rowsByRequisition.get(requisitionId) ?? [];
      current.push(row);
      rowsByRequisition.set(requisitionId, current);
    });

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);

    const createdReceiptIds: string[] = [];
    const usedPoolAssignments = new Map<string, string>();
    const cleanupCreatedReceipts = async () => {
      if (createdReceiptIds.length === 0) return;
      await supabase.from("purchase_delivery_receipt_lines").delete().in("purchase_delivery_receipt_id", createdReceiptIds);
      await supabase.from("purchase_delivery_receipts").delete().in("purchase_delivery_receipt_id", createdReceiptIds);
    };

    try {
      for (const [requisitionId, rows] of rowsByRequisition.entries()) {
        const hasWarehouseQty = rows.some((row) => row.qtySent - row.directQty > 0);
        const hasDirectQty = rows.some((row) => row.directQty > 0);
        const directModes = new Set<DeliveryMode>(
          rows
            .filter((row) => row.directQty > 0)
            .map((row) => (row.draft.afterDeliveryAction === "LOAN_HANDOVER" ? "HANDOVER_DIRECT" : "DIRECT_TO_SITE")),
        );
        const headerDeliveryMode: DeliveryMode = hasWarehouseQty
          ? "TO_WAREHOUSE"
          : directModes.has("HANDOVER_DIRECT")
            ? "HANDOVER_DIRECT"
            : "DIRECT_TO_SITE";

        const { data: nextCode, error: codeError } = await supabase.rpc("next_document_code", {
          p_company_id: selectedCompanyId,
          p_doc_prefix: "PDR",
        });
        if (codeError || !nextCode) {
          await cleanupCreatedReceipts();
          setErrorMessage(codeError?.message ?? "Không tạo được mã phiếu giao NCC.");
          return;
        }

        const receiptInsert = await supabase
          .from("purchase_delivery_receipts")
          .insert({
            company_id: selectedCompanyId,
            created_by: currentUserId || null,
            delivered_at: new Date().toISOString(),
            delivery_mode: headerDeliveryMode,
            delivery_receipt_code: String(nextCode),
            notes: runnerNotes.trim() || null,
            purchase_requisition_id: requisitionId,
            receiver_label: hasDirectQty && !hasWarehouseQty && rows.length === 1 ? rows[0]?.draft.receiverName.trim() || null : null,
            runner_user_id: currentUserId || null,
            status: "DELIVERED",
            vendor_id: runnerVendorId,
          })
          .select("purchase_delivery_receipt_id")
          .single();

        if (receiptInsert.error || !receiptInsert.data) {
          await cleanupCreatedReceipts();
          setErrorMessage(receiptInsert.error?.message ?? "Không tạo được phiếu giao NCC.");
          return;
        }

        const receiptId = receiptInsert.data.purchase_delivery_receipt_id as string;
        createdReceiptIds.push(receiptId);

        for (const row of rows) {
          const warehouseQty = Math.max(row.qtySent - row.directQty, 0);
          if (warehouseQty > 0) {
            const warehouseInsert = await supabase.from("purchase_delivery_receipt_lines").insert({
              after_delivery_action: null,
              delivery_mode: "TO_WAREHOUSE",
              direct_delivery_status: null,
              expected_return_at: null,
              item_id: row.line.item_id,
              note: row.draft?.note?.trim() || null,
              purchase_delivery_receipt_id: receiptId,
              purchase_requisition_line_id: row.line.purchase_requisition_line_id,
              qty_received: 0,
              qty_sent: warehouseQty,
              receiver_department_id: null,
              receiver_name: null,
              unit_cost: 0,
            });
            if (warehouseInsert.error) {
              await cleanupCreatedReceipts();
              setErrorMessage(warehouseInsert.error.message);
              return;
            }
          }

          if (row.directQty > 0) {
            const directInsert = await supabase
              .from("purchase_delivery_receipt_lines")
              .insert({
                after_delivery_action: null,
                delivery_mode: "DIRECT_TO_SITE",
                direct_delivery_status: "PENDING",
                expected_return_at: null,
                item_id: row.line.item_id,
                note: row.draft?.note?.trim() || null,
                purchase_delivery_receipt_id: receiptId,
                purchase_requisition_line_id: row.line.purchase_requisition_line_id,
                qty_received: 0,
                qty_sent: row.directQty,
                receiver_department_id: null,
                receiver_name: row.draft.receiverName.trim() || row.line.receiver_label || null,
                unit_cost: 0,
              })
              .select("purchase_delivery_receipt_line_id")
              .single();
            if (directInsert.error || !directInsert.data) {
              await cleanupCreatedReceipts();
              setErrorMessage(directInsert.error?.message ?? "Không tạo được dòng giao trực tiếp.");
              return;
            }

            const item = row.line.item_id ? itemById.get(row.line.item_id) ?? null : null;
            const tracking = row.line.tracking_mode_final ?? row.line.tracking_mode_suggested ?? deriveDefaultTracking(item);
            const identityMode = resolveIdentityMode(tracking, item);
            if ((identityMode === "QR" || identityMode === "QR_AND_SERIAL") && (row.draft?.activationRows?.length ?? 0) > 0) {
              const unresolvedActivationRows = (row.draft.activationRows ?? []).filter((activationRow) => !activationRow.direct_delivery_qr_pool_id);
              let resolvedPoolRowsByCode = new Map<string, DirectDeliveryQrPoolRow>();
              if (unresolvedActivationRows.length > 0) {
                const unresolvedCodes = Array.from(
                  new Set(unresolvedActivationRows.map((activationRow) => normalizeDirectDeliveryQrCode(activationRow.qr_code)).filter(Boolean)),
                );
                const poolLookup = await supabase
                  .from("direct_delivery_qr_pool")
                  .select("direct_delivery_qr_pool_id, company_id, item_id, qr_code, status")
                  .in("qr_code", unresolvedCodes);
                if (poolLookup.error) {
                  await cleanupCreatedReceipts();
                  setErrorMessage(poolLookup.error.message);
                  return;
                }
                resolvedPoolRowsByCode = new Map(
                  ((poolLookup.data ?? []) as DirectDeliveryQrPoolRow[]).map((poolRow) => [
                    normalizeDirectDeliveryQrCode(poolRow.qr_code),
                    poolRow,
                  ]),
                );
              }

              const resolvedActivationRows = (row.draft.activationRows ?? []).map((activationRow) => {
                if (activationRow.direct_delivery_qr_pool_id) return activationRow;
                const matchedPoolRow = resolvedPoolRowsByCode.get(normalizeDirectDeliveryQrCode(activationRow.qr_code));
                return {
                  ...activationRow,
                  direct_delivery_qr_pool_id: matchedPoolRow?.direct_delivery_qr_pool_id ?? null,
                  qr_code: matchedPoolRow?.qr_code ?? activationRow.qr_code,
                };
              });
              const missingPoolRow = resolvedActivationRows.find((activationRow) => !activationRow.direct_delivery_qr_pool_id);
              if (missingPoolRow) {
                await cleanupCreatedReceipts();
                setErrorMessage(`Không tìm thấy tem pool hợp lệ cho mã ${missingPoolRow.qr_code}.`);
                return;
              }

              const activationInsert = await supabase.from("purchase_delivery_direct_activations").insert(
                resolvedActivationRows.map((activationRow) => ({
                  direct_delivery_qr_pool_id: activationRow.direct_delivery_qr_pool_id,
                  item_id: row.line.item_id,
                  purchase_delivery_receipt_line_id: directInsert.data.purchase_delivery_receipt_line_id,
                  qr_code: activationRow.qr_code,
                  serial_no: activationRow.serial_no || null,
                })),
              );
              if (activationInsert.error) {
                await cleanupCreatedReceipts();
                setErrorMessage(activationInsert.error.message);
                return;
              }
              resolvedActivationRows.forEach((activationRow) => {
                if (activationRow.direct_delivery_qr_pool_id) {
                  usedPoolAssignments.set(activationRow.direct_delivery_qr_pool_id, row.line.item_id ?? "");
                }
              });
            }
          }
        }
      }

      if (usedPoolAssignments.size > 0) {
        for (const [poolId, itemId] of usedPoolAssignments.entries()) {
          const poolUpdate = await supabase
            .from("direct_delivery_qr_pool")
            .update({
              activated_at: new Date().toISOString(),
              activated_by: currentUserId || null,
              item_id: itemId,
              status: "ACTIVATED",
            })
            .eq("direct_delivery_qr_pool_id", poolId);
          if (poolUpdate.error) {
            await cleanupCreatedReceipts();
            setErrorMessage(poolUpdate.error.message);
            return;
          }
        }
      }

      const documentUploadError = await uploadRunnerDocumentsForReceiptIds(createdReceiptIds);
      if (documentUploadError) {
        await cleanupCreatedReceipts();
        setErrorMessage(documentUploadError);
        return;
      }

      resetDeliveryComposer();
      setSelectedVendorDeliveryOrderIds([]);
      setSuccessMessage(
        createdReceiptIds.length > 1
          ? `Đã tạo ${createdReceiptIds.length} phiếu giao NCC từ chứng từ chung.`
          : "Đã tạo phiếu giao NCC từ chứng từ chung.",
      );
      await loadData();
    } catch (error) {
      await cleanupCreatedReceipts();
      console.error("createVendorDeliveryReceipts failed", error);
      setErrorMessage(error instanceof Error ? error.message : "Không tạo được phiếu giao NCC.");
    } finally {
      setIsSaving(false);
    }
  }

  async function upsertExistingReceiptDocument(file: File, target: ExistingReceiptDocumentTarget) {
    const receipt = deliveryReceipts.find((row) => row.purchase_delivery_receipt_id === target.receiptId);
    if (!receipt) {
      setErrorMessage("Không tìm thấy phiếu giao để cập nhật chứng từ.");
      return false;
    }
    const existingDocument = target.documentId
      ? deliveryReceiptDocuments.find((row) => row.purchase_delivery_receipt_document_id === target.documentId)
      : null;

    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const storagePath = `delivery-receipts/${target.receiptId}/${Date.now()}-${buildTempId()}-${sanitizeUploadFileName(file.name)}`;
    try {
      const uploadResult = await supabase.storage.from(purchaseDocumentBucket).upload(storagePath, file, {
        cacheControl: "3600",
        contentType: file.type || undefined,
        upsert: false,
      });
      if (uploadResult.error) {
        setErrorMessage(uploadResult.error.message);
        setIsSaving(false);
        return false;
      }

      const { data: publicUrlData } = supabase.storage.from(purchaseDocumentBucket).getPublicUrl(storagePath);
      if (existingDocument) {
        const updateResult = await supabase
          .from("purchase_delivery_receipt_documents")
          .update({
            file_name: file.name,
            file_url: publicUrlData.publicUrl,
            uploaded_by: currentUserId || null,
          })
          .eq("purchase_delivery_receipt_document_id", existingDocument.purchase_delivery_receipt_document_id);
        if (updateResult.error) {
          await supabase.storage.from(purchaseDocumentBucket).remove([storagePath]);
          setErrorMessage(updateResult.error.message);
          setIsSaving(false);
          return false;
        }
        const oldStoragePath = parsePurchaseDocumentStoragePath(existingDocument.file_url);
        if (oldStoragePath) {
          await supabase.storage.from(purchaseDocumentBucket).remove([oldStoragePath]);
        }
        setSuccessMessage("Đã thay chứng từ mua hàng.");
      } else {
        const insertResult = await supabase.from("purchase_delivery_receipt_documents").insert({
          document_type: "BILL_SCAN",
          file_name: file.name,
          file_url: publicUrlData.publicUrl,
          purchase_delivery_receipt_id: target.receiptId,
          uploaded_by: currentUserId || null,
        });
        if (insertResult.error) {
          await supabase.storage.from(purchaseDocumentBucket).remove([storagePath]);
          setErrorMessage(insertResult.error.message);
          setIsSaving(false);
          return false;
        }
        setSuccessMessage("Đã thêm chứng từ mua hàng.");
      }

      setExistingReceiptDocumentTarget(null);
      setIsSaving(false);
      await loadData();
      setSelectedDeliveryReceiptId(receipt.purchase_delivery_receipt_id);
      return true;
    } catch (error) {
      await supabase.storage.from(purchaseDocumentBucket).remove([storagePath]);
      setErrorMessage(error instanceof Error ? `Không upload được chứng từ mua hàng: ${error.message}` : "Không upload được chứng từ mua hàng.");
      setIsSaving(false);
      return false;
    }
  }

  async function deleteSelectedExistingReceiptDocuments(documents: DeliveryReceiptDocumentRow[]) {
    if (documents.length === 0) return;
    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    const documentIds = documents.map((document) => document.purchase_delivery_receipt_document_id);
    const deleteResult = await supabase
      .from("purchase_delivery_receipt_documents")
      .delete()
      .in("purchase_delivery_receipt_document_id", documentIds);
    if (deleteResult.error) {
      setErrorMessage(deleteResult.error.message);
      setIsSaving(false);
      return;
    }
    const storagePaths = documents
      .map((document) => parsePurchaseDocumentStoragePath(document.file_url))
      .filter((path): path is string => Boolean(path));
    if (storagePaths.length > 0) {
      await supabase.storage.from(purchaseDocumentBucket).remove(storagePaths);
    }
    setExistingReceiptSelectedDocumentIds([]);
    setIsSaving(false);
    setSuccessMessage(documents.length === 1 ? "Đã xóa chứng từ mua hàng." : `Đã xóa ${documents.length} chứng từ mua hàng.`);
    await loadData();
    setSelectedDeliveryReceiptId(documents[0]?.purchase_delivery_receipt_id ?? "");
  }

  async function createDeliveryReceipt() {
    if (!selectedCompanyId) return;
    if (!fourAxisRuntimeReady) {
      setErrorMessage(fourAxisRuntimeMessage ?? "Chưa bật runtime phiếu giao NCC.");
      return;
    }
    if (deliveryListMode === "AGGREGATED_ITEMS" && selectedDeliveryAggregate) {
      if (!runnerVendorId) {
        setErrorMessage("Cần chọn NCC trước khi tạo phiếu giao NCC.");
        return;
      }

      const aggregateDraft = resolvedAggregateRunnerDrafts[selectedDeliveryAggregate.key];
      const qtySent = Number(aggregateDraft?.qtySent ?? 0);
      const directQty = Number(aggregateDraft?.directQty ?? 0);
      if (qtySent <= 0) {
        setErrorMessage("Cần nhập SL giao lớn hơn 0.");
        return;
      }
      if (qtySent > selectedDeliveryAggregate.totalOutstandingQty) {
        setErrorMessage("SL giao đang vượt tổng SL còn lại của dòng tổng hợp.");
        return;
      }
      if (directQty < 0 || directQty > qtySent) {
        setErrorMessage("SL giao trực tiếp phải từ 0 tới đúng SL giao.");
        return;
      }
      const aggregateIdentityMode = resolveIdentityMode(selectedDeliveryAggregate.trackingMode, selectedDeliveryAggregate.item);
      if (directQty > 0) {
        if (!aggregateDraft?.receiverName.trim()) {
          setErrorMessage("Dòng giao trực tiếp cần có người nhận thực tế.");
          return;
        }
        if (
          (aggregateIdentityMode === "QR" || aggregateIdentityMode === "QR_AND_SERIAL") &&
          (aggregateDraft?.activationRows?.length ?? 0) !== Math.trunc(directQty)
        ) {
          setErrorMessage(`Dòng ${labelItem(selectedDeliveryAggregate.item)} cần kích hoạt đủ ${Math.trunc(directQty)} tem QR trước khi tạo phiếu giao.`);
          return;
        }
      }

      const remainingBySource = selectedDeliveryAggregate.members.map((member) => ({
        ...member,
        allocDirectQty: 0,
        allocQtySent: 0,
        activationRows: [] as DeliveryRunnerLineDraft["activationRows"],
      }));
      let remainingQtyToAllocate = qtySent;
      let remainingDirectQty = directQty;
      let activationCursor = 0;
      for (const member of remainingBySource) {
        if (remainingQtyToAllocate <= 0) break;
        const nextQty = Math.min(member.outstandingQty, remainingQtyToAllocate);
        if (nextQty <= 0) continue;
        const nextDirectQty = Math.min(nextQty, remainingDirectQty);
        member.allocQtySent = nextQty;
        member.allocDirectQty = nextDirectQty;
        if (nextDirectQty > 0) {
          member.activationRows = (aggregateDraft?.activationRows ?? []).slice(activationCursor, activationCursor + nextDirectQty);
          activationCursor += nextDirectQty;
        }
        remainingQtyToAllocate -= nextQty;
        remainingDirectQty -= nextDirectQty;
      }
      const allocatedRows = remainingBySource.filter((member) => member.allocQtySent > 0);
      if (allocatedRows.length === 0) {
        setErrorMessage("Không tìm thấy dòng đề xuất con phù hợp để phân bổ SL giao.");
        return;
      }

      const allocationsByRequisition = new Map<
        string,
        Array<
          DeliveryAggregateMember & {
            activationRows: DeliveryRunnerLineDraft["activationRows"];
            allocDirectQty: number;
            allocQtySent: number;
          }
        >
      >();
      allocatedRows.forEach((member) => {
        const current = allocationsByRequisition.get(member.line.purchase_requisition_id) ?? [];
        current.push(member);
        allocationsByRequisition.set(member.line.purchase_requisition_id, current);
      });

      setErrorMessage(null);
      setSuccessMessage(null);
      setIsSaving(true);
      const createdReceiptIds: string[] = [];
      const usedPoolAssignments = new Map<string, string>();
      try {
        for (const [requisitionId, members] of allocationsByRequisition.entries()) {
          const requisition = visibleRequisitions.find((row) => row.purchase_requisition_id === requisitionId) ?? null;
          if (!requisition) {
            setErrorMessage("Không tìm thấy phiếu đề xuất gốc để tạo phiếu giao.");
            return;
          }
          const hasWarehouseQty = members.some((member) => member.allocQtySent - member.allocDirectQty > 0);
          const hasDirectQty = members.some((member) => member.allocDirectQty > 0);
          const directModes = new Set<DeliveryMode>(
            members
              .filter((member) => member.allocDirectQty > 0)
              .map(() => (aggregateDraft.afterDeliveryAction === "LOAN_HANDOVER" ? "HANDOVER_DIRECT" : "DIRECT_TO_SITE")),
          );
          const headerDeliveryMode: DeliveryMode = hasWarehouseQty
            ? "TO_WAREHOUSE"
            : directModes.has("HANDOVER_DIRECT")
              ? "HANDOVER_DIRECT"
              : "DIRECT_TO_SITE";

          const { data: nextCode, error: codeError } = await supabase.rpc("next_document_code", {
            p_company_id: selectedCompanyId,
            p_doc_prefix: "PDR",
          });
          if (codeError || !nextCode) {
            setErrorMessage(codeError?.message ?? "Không tạo được mã phiếu giao NCC.");
            return;
          }

          const receiptInsert = await supabase
            .from("purchase_delivery_receipts")
            .insert({
              company_id: selectedCompanyId,
              created_by: currentUserId || null,
              delivered_at: new Date().toISOString(),
              delivery_mode: headerDeliveryMode,
              delivery_receipt_code: String(nextCode),
              notes: runnerNotes.trim() || null,
              purchase_requisition_id: requisition.purchase_requisition_id,
              receiver_label:
                hasDirectQty && !hasWarehouseQty && members.length === 1 ? aggregateDraft.receiverName.trim() || null : null,
              runner_user_id: currentUserId || null,
              status: "DELIVERED",
              vendor_id: runnerVendorId,
            })
            .select("purchase_delivery_receipt_id")
            .single();

          if (receiptInsert.error || !receiptInsert.data) {
            setErrorMessage(receiptInsert.error?.message ?? "Không tạo được phiếu giao NCC.");
            return;
          }

          const receiptId = receiptInsert.data.purchase_delivery_receipt_id as string;
          createdReceiptIds.push(receiptId);

          for (const member of members) {
            const warehouseQty = Math.max(member.allocQtySent - member.allocDirectQty, 0);
            if (warehouseQty > 0) {
              const warehouseInsert = await supabase.from("purchase_delivery_receipt_lines").insert({
                after_delivery_action: null,
                delivery_mode: "TO_WAREHOUSE",
                direct_delivery_status: null,
                expected_return_at: null,
                item_id: member.line.item_id,
                note: aggregateDraft?.note?.trim() || null,
                purchase_delivery_receipt_id: receiptId,
                purchase_requisition_line_id: member.line.purchase_requisition_line_id,
                qty_received: 0,
                qty_sent: warehouseQty,
                receiver_department_id: null,
                receiver_name: null,
                unit_cost: 0,
              });
              if (warehouseInsert.error) {
                setErrorMessage(warehouseInsert.error.message);
                return;
              }
            }

            if (member.allocDirectQty > 0) {
              const directInsert = await supabase
                .from("purchase_delivery_receipt_lines")
                .insert({
                  after_delivery_action: null,
                  delivery_mode: "DIRECT_TO_SITE",
                  direct_delivery_status: "PENDING",
                  expected_return_at: null,
                  item_id: member.line.item_id,
                  note: aggregateDraft?.note?.trim() || null,
                  purchase_delivery_receipt_id: receiptId,
                  purchase_requisition_line_id: member.line.purchase_requisition_line_id,
                  qty_received: 0,
                  qty_sent: member.allocDirectQty,
                  receiver_department_id: null,
                  receiver_name: aggregateDraft.receiverName.trim() || member.line.receiver_label || null,
                  unit_cost: 0,
                })
                .select("purchase_delivery_receipt_line_id")
                .single();
              if (directInsert.error || !directInsert.data) {
                setErrorMessage(directInsert.error?.message ?? "Không tạo được dòng giao trực tiếp.");
                return;
              }

              if ((aggregateIdentityMode === "QR" || aggregateIdentityMode === "QR_AND_SERIAL") && (member.activationRows?.length ?? 0) > 0) {
                const unresolvedActivationRows = (member.activationRows ?? []).filter((row) => !row.direct_delivery_qr_pool_id);
                let resolvedPoolRowsByCode = new Map<string, DirectDeliveryQrPoolRow>();
                if (unresolvedActivationRows.length > 0) {
                  const unresolvedCodes = Array.from(
                    new Set(unresolvedActivationRows.map((row) => normalizeDirectDeliveryQrCode(row.qr_code)).filter(Boolean)),
                  );
                  const poolLookup = await supabase
                    .from("direct_delivery_qr_pool")
                    .select("direct_delivery_qr_pool_id, company_id, item_id, qr_code, status")
                    .in("qr_code", unresolvedCodes);
                  if (poolLookup.error) {
                    setErrorMessage(poolLookup.error.message);
                    return;
                  }
                  resolvedPoolRowsByCode = new Map(
                    ((poolLookup.data ?? []) as DirectDeliveryQrPoolRow[]).map((row) => [
                      normalizeDirectDeliveryQrCode(row.qr_code),
                      row,
                    ]),
                  );
                }

                const resolvedActivationRows = (member.activationRows ?? []).map((row) => {
                  if (row.direct_delivery_qr_pool_id) return row;
                  const matchedPoolRow = resolvedPoolRowsByCode.get(normalizeDirectDeliveryQrCode(row.qr_code));
                  return {
                    ...row,
                    direct_delivery_qr_pool_id: matchedPoolRow?.direct_delivery_qr_pool_id ?? null,
                    qr_code: matchedPoolRow?.qr_code ?? row.qr_code,
                  };
                });

                const missingPoolRow = resolvedActivationRows.find((row) => !row.direct_delivery_qr_pool_id);
                if (missingPoolRow) {
                  setErrorMessage(`Không tìm thấy tem pool hợp lệ cho mã ${missingPoolRow.qr_code}.`);
                  return;
                }

                const activationInsert = await supabase.from("purchase_delivery_direct_activations").insert(
                  resolvedActivationRows.map((row) => ({
                    direct_delivery_qr_pool_id: row.direct_delivery_qr_pool_id,
                    item_id: member.line.item_id,
                    purchase_delivery_receipt_line_id: directInsert.data.purchase_delivery_receipt_line_id,
                    qr_code: row.qr_code,
                    serial_no: row.serial_no || null,
                  })),
                );
                if (activationInsert.error) {
                  setErrorMessage(activationInsert.error.message);
                  return;
                }
                resolvedActivationRows.forEach((row) => {
                  if (row.direct_delivery_qr_pool_id) {
                    usedPoolAssignments.set(row.direct_delivery_qr_pool_id, member.line.item_id ?? selectedDeliveryAggregate.item_id);
                  }
                });
              }
            }
          }
        }

        if (usedPoolAssignments.size > 0) {
          for (const [poolId, itemId] of usedPoolAssignments.entries()) {
            const poolUpdate = await supabase
              .from("direct_delivery_qr_pool")
              .update({
                activated_at: new Date().toISOString(),
                activated_by: currentUserId || null,
                item_id: itemId,
                status: "ACTIVATED",
              })
              .eq("direct_delivery_qr_pool_id", poolId);
            if (poolUpdate.error) {
              setErrorMessage(poolUpdate.error.message);
              return;
            }
          }
        }

        const documentUploadError = await uploadRunnerDocumentsForReceiptIds(createdReceiptIds);
        if (documentUploadError) {
          setErrorMessage(documentUploadError);
          return;
        }

        resetDeliveryComposer();
        setSelectedDeliveryAggregateKey(selectedDeliveryAggregate.key);
        setSuccessMessage(
          createdReceiptIds.length > 1 ? `Đã tạo ${createdReceiptIds.length} phiếu giao NCC.` : "Đã tạo phiếu giao NCC.",
        );
        await loadData();
        return;
      } catch (error) {
        console.error("createDeliveryReceipt aggregate failed", error);
        setErrorMessage(error instanceof Error ? error.message : "Không tạo được phiếu giao NCC.");
        return;
      } finally {
        if (createdReceiptIds.length === 0 || errorMessage) {
          if (createdReceiptIds.length > 0) {
            await supabase.from("purchase_delivery_receipt_lines").delete().in("purchase_delivery_receipt_id", createdReceiptIds);
            await supabase.from("purchase_delivery_receipts").delete().in("purchase_delivery_receipt_id", createdReceiptIds);
          }
        }
        setIsSaving(false);
      }
    }
    if (!selectedDeliveryRequisition) return;
    const includedLines = selectedDeliveryRequisitionLines
      .map((line) => {
        const draft = resolvedRunnerLineDrafts[line.purchase_requisition_line_id];
        const qtySent = Number(draft?.qtySent ?? 0);
        const directQty = Number(draft?.directQty ?? 0);
        return {
          draft,
          directQty,
          line,
          qtySent,
        };
      })
      .filter((row) => row.qtySent > 0);

    if (!runnerVendorId || includedLines.length === 0) {
      setErrorMessage("Cần chọn NCC và ít nhất một dòng có SL giao lớn hơn 0.");
      return;
    }

    for (const { draft, directQty, line, qtySent } of includedLines) {
      const outstandingQty = Math.max(Number(line.requested_qty ?? 0) - Number(deliverySentByRequisitionLineId.get(line.purchase_requisition_line_id) ?? 0), 0);
      const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
      const tracking =
        resolvedLineFlowDrafts[line.purchase_requisition_line_id]?.tracking ??
        line.tracking_mode_final ??
        line.tracking_mode_suggested ??
        deriveDefaultTracking(item);
      const identityMode = resolveIdentityMode(tracking, item);
      if (qtySent > outstandingQty) {
        setErrorMessage(`SL giao của ${labelRequisitionLineItem(line, line.item_id ? itemById.get(line.item_id) ?? null : null)} đang vượt SL còn lại.`);
        return;
      }
      if (directQty < 0 || directQty > qtySent) {
        setErrorMessage("SL giao trực tiếp phải từ 0 tới đúng SL giao của từng dòng.");
        return;
      }
      if (directQty > 0) {
        if (!draft?.receiverName.trim()) {
          setErrorMessage("Các dòng giao trực tiếp cần có người nhận thực tế.");
          return;
        }
        if ((identityMode === "QR" || identityMode === "QR_AND_SERIAL") && (draft?.activationRows?.length ?? 0) !== Math.trunc(directQty)) {
          setErrorMessage(`Dòng ${labelRequisitionLineItem(line, item)} cần kích hoạt đủ ${Math.trunc(directQty)} tem QR trước khi tạo phiếu giao.`);
          return;
        }
      }
    }

    const hasWarehouseQty = includedLines.some((row) => row.qtySent - row.directQty > 0);
    const hasDirectQty = includedLines.some((row) => row.directQty > 0);
    const directModes = new Set<DeliveryMode>(
      includedLines
        .filter((row) => row.directQty > 0)
        .map((row) => (row.draft.afterDeliveryAction === "LOAN_HANDOVER" ? "HANDOVER_DIRECT" : "DIRECT_TO_SITE")),
    );
    const headerDeliveryMode: DeliveryMode = hasWarehouseQty
      ? "TO_WAREHOUSE"
      : directModes.has("HANDOVER_DIRECT")
        ? "HANDOVER_DIRECT"
        : "DIRECT_TO_SITE";

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);
    try {
      const { data: nextCode, error: codeError } = await supabase.rpc("next_document_code", {
        p_company_id: selectedCompanyId,
        p_doc_prefix: "PDR",
      });
      if (codeError || !nextCode) {
        setErrorMessage(codeError?.message ?? "Không tạo được mã phiếu giao NCC.");
        return;
      }

      const receiptInsert = await supabase
        .from("purchase_delivery_receipts")
        .insert({
          company_id: selectedCompanyId,
          created_by: currentUserId || null,
          delivered_at: new Date().toISOString(),
          delivery_mode: headerDeliveryMode,
          delivery_receipt_code: String(nextCode),
          notes: runnerNotes.trim() || null,
          purchase_requisition_id: selectedDeliveryRequisition.purchase_requisition_id,
          receiver_label:
            hasDirectQty && !hasWarehouseQty && includedLines.length === 1 ? includedLines[0]?.draft.receiverName.trim() || null : null,
          runner_user_id: currentUserId || null,
          status: "DELIVERED",
          vendor_id: runnerVendorId,
        })
        .select("purchase_delivery_receipt_id")
        .single();

      if (receiptInsert.error || !receiptInsert.data) {
        setErrorMessage(receiptInsert.error?.message ?? "Không tạo được phiếu giao NCC.");
        return;
      }

      const receiptId = receiptInsert.data.purchase_delivery_receipt_id as string;
      const usedPoolAssignments = new Map<string, string>();
      for (const { draft, directQty, line, qtySent } of includedLines) {
        const warehouseQty = Math.max(qtySent - directQty, 0);

        if (warehouseQty > 0) {
          const warehouseInsert = await supabase.from("purchase_delivery_receipt_lines").insert({
            after_delivery_action: null,
            delivery_mode: "TO_WAREHOUSE",
            direct_delivery_status: null,
            expected_return_at: null,
            item_id: line.item_id,
            note: draft?.note?.trim() || null,
            purchase_delivery_receipt_id: receiptId,
            purchase_requisition_line_id: line.purchase_requisition_line_id,
            qty_received: 0,
            qty_sent: warehouseQty,
            receiver_department_id: null,
            receiver_name: null,
            unit_cost: 0,
          });
          if (warehouseInsert.error) {
            await supabase.from("purchase_delivery_receipts").delete().eq("purchase_delivery_receipt_id", receiptId);
            setErrorMessage(warehouseInsert.error.message);
            return;
          }
        }

        if (directQty > 0) {
          const directInsert = await supabase
            .from("purchase_delivery_receipt_lines")
            .insert({
              after_delivery_action: null,
              delivery_mode: "DIRECT_TO_SITE",
              direct_delivery_status: "PENDING",
              expected_return_at: null,
              item_id: line.item_id,
              note: draft?.note?.trim() || null,
              purchase_delivery_receipt_id: receiptId,
              purchase_requisition_line_id: line.purchase_requisition_line_id,
              qty_received: 0,
              qty_sent: directQty,
              receiver_department_id: null,
              receiver_name: draft.receiverName.trim() || line.receiver_label || null,
              unit_cost: 0,
            })
            .select("purchase_delivery_receipt_line_id")
            .single();
          if (directInsert.error || !directInsert.data) {
            await supabase.from("purchase_delivery_receipts").delete().eq("purchase_delivery_receipt_id", receiptId);
            setErrorMessage(directInsert.error?.message ?? "Không tạo được dòng giao trực tiếp.");
            return;
          }

          const lineItem = line.item_id ? itemById.get(line.item_id) ?? null : null;
          const tracking =
            resolvedLineFlowDrafts[line.purchase_requisition_line_id]?.tracking ??
            line.tracking_mode_final ??
            line.tracking_mode_suggested ??
            deriveDefaultTracking(lineItem);
          const identityMode = resolveIdentityMode(tracking, lineItem);

          if ((identityMode === "QR" || identityMode === "QR_AND_SERIAL") && (draft?.activationRows?.length ?? 0) > 0) {
            const unresolvedActivationRows = (draft.activationRows ?? []).filter((row) => !row.direct_delivery_qr_pool_id);
            let resolvedPoolRowsByCode = new Map<string, DirectDeliveryQrPoolRow>();
            if (unresolvedActivationRows.length > 0) {
              const unresolvedCodes = Array.from(
                new Set(unresolvedActivationRows.map((row) => normalizeDirectDeliveryQrCode(row.qr_code)).filter(Boolean)),
              );
              const poolLookup = await supabase
                .from("direct_delivery_qr_pool")
                .select("direct_delivery_qr_pool_id, company_id, item_id, qr_code, status")
                .in("qr_code", unresolvedCodes);
              if (poolLookup.error) {
                await supabase.from("purchase_delivery_receipts").delete().eq("purchase_delivery_receipt_id", receiptId);
                setErrorMessage(poolLookup.error.message);
                return;
              }
              resolvedPoolRowsByCode = new Map(
                ((poolLookup.data ?? []) as DirectDeliveryQrPoolRow[]).map((row) => [
                  normalizeDirectDeliveryQrCode(row.qr_code),
                  row,
                ]),
              );
            }

            const resolvedActivationRows = (draft.activationRows ?? []).map((row) => {
              if (row.direct_delivery_qr_pool_id) return row;
              const matchedPoolRow = resolvedPoolRowsByCode.get(normalizeDirectDeliveryQrCode(row.qr_code));
              return {
                ...row,
                direct_delivery_qr_pool_id: matchedPoolRow?.direct_delivery_qr_pool_id ?? null,
                qr_code: matchedPoolRow?.qr_code ?? row.qr_code,
              };
            });

            const missingPoolRow = resolvedActivationRows.find((row) => !row.direct_delivery_qr_pool_id);
            if (missingPoolRow) {
              await supabase.from("purchase_delivery_receipts").delete().eq("purchase_delivery_receipt_id", receiptId);
              setErrorMessage(`Không tìm thấy tem pool hợp lệ cho mã ${missingPoolRow.qr_code}.`);
              return;
            }

            const activationInsert = await supabase.from("purchase_delivery_direct_activations").insert(
              resolvedActivationRows.map((row) => ({
                direct_delivery_qr_pool_id: row.direct_delivery_qr_pool_id,
                item_id: line.item_id,
                purchase_delivery_receipt_line_id: directInsert.data.purchase_delivery_receipt_line_id,
                qr_code: row.qr_code,
                serial_no: row.serial_no || null,
              })),
            );
            if (activationInsert.error) {
              await supabase.from("purchase_delivery_receipts").delete().eq("purchase_delivery_receipt_id", receiptId);
              setErrorMessage(activationInsert.error.message);
              return;
            }
            resolvedActivationRows.forEach((row) => {
              if (row.direct_delivery_qr_pool_id) {
                usedPoolAssignments.set(row.direct_delivery_qr_pool_id, line.item_id ?? "");
              }
            });
          }
        }
      }

      if (usedPoolAssignments.size > 0) {
        for (const [poolId, itemId] of usedPoolAssignments.entries()) {
          const poolUpdate = await supabase
            .from("direct_delivery_qr_pool")
            .update({
              activated_at: new Date().toISOString(),
              activated_by: currentUserId || null,
              item_id: itemId,
              status: "ACTIVATED",
            })
            .eq("direct_delivery_qr_pool_id", poolId);
          if (poolUpdate.error) {
            await supabase.from("purchase_delivery_receipts").delete().eq("purchase_delivery_receipt_id", receiptId);
            setErrorMessage(poolUpdate.error.message);
            return;
          }
        }
      }

      if (runnerDocumentDrafts.length > 0) {
        const uploadedDocuments: Array<{ file_name: string; file_url: string; storage_path: string }> = [];
        for (const draft of runnerDocumentDrafts) {
          const storagePath = `delivery-receipts/${receiptId}/${Date.now()}-${draft.id}-${sanitizeUploadFileName(draft.file_name || draft.file.name)}`;
          let uploadResult;
          try {
            uploadResult = await supabase.storage
              .from(purchaseDocumentBucket)
              .upload(storagePath, draft.file, {
                cacheControl: "3600",
                contentType: draft.file.type || undefined,
                upsert: false,
              });
          } catch (error) {
            if (uploadedDocuments.length > 0) {
              await supabase.storage
                .from(purchaseDocumentBucket)
                .remove(uploadedDocuments.map((document) => document.storage_path));
            }
            await supabase.from("purchase_delivery_receipt_lines").delete().eq("purchase_delivery_receipt_id", receiptId);
            await supabase.from("purchase_delivery_receipts").delete().eq("purchase_delivery_receipt_id", receiptId);
            setErrorMessage(
              error instanceof Error
                ? `Không upload được chứng từ mua hàng: ${error.message}`
                : "Không upload được chứng từ mua hàng.",
            );
            return;
          }

          if (uploadResult.error) {
            if (uploadedDocuments.length > 0) {
              await supabase.storage
                .from(purchaseDocumentBucket)
                .remove(uploadedDocuments.map((document) => document.storage_path));
            }
            await supabase.from("purchase_delivery_receipt_lines").delete().eq("purchase_delivery_receipt_id", receiptId);
            await supabase.from("purchase_delivery_receipts").delete().eq("purchase_delivery_receipt_id", receiptId);
            setErrorMessage(uploadResult.error.message);
            return;
          }

          const { data: publicUrlData } = supabase.storage.from(purchaseDocumentBucket).getPublicUrl(storagePath);
          uploadedDocuments.push({
            file_name: draft.file_name || draft.file.name,
            file_url: publicUrlData.publicUrl,
            storage_path: storagePath,
          });
        }

        const { error: documentError } = await supabase.from("purchase_delivery_receipt_documents").insert(
          uploadedDocuments.map((document) => ({
            document_type: "BILL_SCAN",
            file_name: document.file_name,
            file_url: document.file_url,
            purchase_delivery_receipt_id: receiptId,
            uploaded_by: currentUserId || null,
          })),
        );
        if (documentError) {
          await supabase.storage
            .from(purchaseDocumentBucket)
            .remove(uploadedDocuments.map((document) => document.storage_path));
          await supabase.from("purchase_delivery_receipt_lines").delete().eq("purchase_delivery_receipt_id", receiptId);
          await supabase.from("purchase_delivery_receipts").delete().eq("purchase_delivery_receipt_id", receiptId);
          setErrorMessage(documentError.message);
          return;
        }
      }

      resetDeliveryComposer();
      setSelectedDeliveryReceiptId(receiptId);
      setSuccessMessage("Đã tạo phiếu giao NCC.");
      await loadData();
    } catch (error) {
      console.error("createDeliveryReceipt failed", error);
      setErrorMessage(error instanceof Error ? error.message : "Không tạo được phiếu giao NCC.");
    } finally {
      setIsSaving(false);
    }
  }

  async function saveReconcileUnitPrice(line: PurchaseOrderLineRow) {
    const nextValue = Number(reconcileUnitCostDrafts[line.purchase_order_line_id] ?? line.actual_unit_price ?? 0);
    const nextBillQty = Number(reconcileBillQtyDrafts[line.purchase_order_line_id] ?? parseOrderLineBillQty(line));
    const discrepancyReason = reconcileReasonDrafts[line.purchase_order_line_id] || parseOrderLineDiscrepancyReason(line);
    const discrepancyNote = reconcileReasonNoteDrafts[line.purchase_order_line_id] ?? parseOrderLineDiscrepancyNote(line);
    const orderedQty = Number(line.qty_ordered ?? 0);
    const receivedQty = Number(line.qty_received ?? 0);
    const sentQty = resolveComparableSentQty(
      Number(deliveryReceiptQtyByRequisitionLineId.get(line.purchase_requisition_line_id ?? "")?.sent ?? 0),
      receivedQty,
    );
    if (Number.isNaN(nextValue) || nextValue < 0) {
      setErrorMessage("Đơn giá chốt phải lớn hơn hoặc bằng 0.");
      return;
    }
    if (Number.isNaN(nextBillQty) || nextBillQty < 0) {
      setErrorMessage("SL bill phải lớn hơn hoặc bằng 0.");
      return;
    }
    if (nextBillQty > Math.max(orderedQty, sentQty, receivedQty) && !discrepancyReason) {
      setErrorMessage("SL bill đang vượt số đã đặt/giao/nhận. Hãy chọn cách xử lý chênh lệch trước khi lưu.");
      return;
    }
    const needsReason = !isQtyEqual(sentQty, receivedQty) || !isQtyEqual(nextBillQty, receivedQty);
    if (needsReason && !discrepancyReason) {
      setErrorMessage("Có chênh lệch giao / nhập / bill, vui lòng chọn cách xử lý chênh lệch.");
      return;
    }
    if (needsReason) {
      const resolution = resolveReconcileReason(discrepancyReason, sentQty, receivedQty, nextBillQty);
      if (!resolution.isResolved) {
        setErrorMessage(resolution.message);
        return;
      }
    }

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);
    const { error } = await supabase
      .from("purchase_order_lines")
      .update({
        actual_unit_price: nextValue,
        notes: buildOrderLineNotes(line.notes, {
          billQty: nextBillQty,
          discrepancyNote,
          discrepancyReason,
        }),
      })
      .eq("purchase_order_line_id", line.purchase_order_line_id);
    setIsSaving(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setSuccessMessage("Đã lưu chốt bill của dòng mua.");
    await loadData();
  }

  async function saveVendorReconcile(groupKey: string, vendorId: string | null) {
    if (!selectedOrder) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    const targetGroup = deliveryReconcileVendorGroups.find((group) => group.key === groupKey) ?? null;
    if (!targetGroup) {
      setErrorMessage("Không tìm thấy nhóm NCC để lưu đối chiếu.");
      return;
    }
    if (!vendorId) {
      setErrorMessage("Cần có NCC để lưu đối chiếu phục vụ công nợ.");
      return;
    }
    const lockedPeriod = targetGroup.receipts
      .map(({ receipt }) => findClosedVendorPeriodLockForDate(vendorId, receipt.delivered_at ?? receipt.received_at ?? receipt.created_at))
      .find(Boolean);
    if (lockedPeriod) {
      setErrorMessage(`NCC này đã chốt kỳ ${lockedPeriod.period_from} đến ${lockedPeriod.period_to}. Chỉ ADMIN mở khóa ở tab Đối chiếu NCC rồi mới sửa được.`);
      return;
    }
    const waitingReceiptCount = targetGroup.receipts.filter(({ receipt }) => !isDeliveryReceiptReadyForReconcile(receipt)).length;
    if (waitingReceiptCount > 0) {
      setErrorMessage(`Còn ${waitingReceiptCount} phiếu giao đã tạo nhưng thủ kho/người nhận chưa xác nhận. Chưa thể lưu NCC.`);
      return;
    }
    const nextMap = {
      ...selectedOrderVendorReconcileMap,
    } as Record<string, PurchaseOrderVendorReconcileEntry>;
    const lineDrafts: Array<{
      billQty: number;
      discrepancyNote: string;
      discrepancyReason: ReconcileDiscrepancyReason | "";
      item: (typeof targetGroup.items)[number];
      lineAmount: number;
      orderedQty: number;
      unitPrice: number;
    }> = [];
    for (const item of targetGroup.items) {
      const billKey = item.key;
      const billQtyValue = Number(reconcileVendorBillQtyDrafts[billKey] ?? selectedOrderVendorReconcileMap[billKey]?.billQty ?? item.receivedQty);
      const unitPriceValue = Number(reconcileVendorUnitPriceDrafts[billKey] ?? selectedOrderVendorReconcileMap[billKey]?.unitPrice ?? 0);
      const discrepancyReason =
        reconcileVendorReasonDrafts[billKey] ??
        selectedOrderVendorReconcileMap[billKey]?.discrepancyReason ??
        "";
      const discrepancyNote =
        reconcileVendorReasonNoteDrafts[billKey] ??
        selectedOrderVendorReconcileMap[billKey]?.discrepancyNote ??
        "";
      if (Number.isNaN(billQtyValue) || billQtyValue < 0) {
        setErrorMessage(`SL tính tiền của ${item.itemLabel} phải lớn hơn hoặc bằng 0.`);
        return;
      }
      if (!Number.isFinite(unitPriceValue) || unitPriceValue < 0) {
        setErrorMessage(`Đơn giá của ${item.itemLabel} phải lớn hơn hoặc bằng 0.`);
        return;
      }
      if (billQtyValue > 0 && unitPriceValue <= 0) {
        setErrorMessage(`Vật tư ${item.itemLabel} có SL tính tiền, vui lòng nhập đơn giá trước khi lưu NCC.`);
        return;
      }
      const sentQty = Number(item.sentQty ?? 0);
      const receivedQty = Number(item.receivedQty ?? 0);
      const needsReason = !isQtyEqual(sentQty, receivedQty) || !isQtyEqual(billQtyValue, receivedQty);
      if (needsReason && !discrepancyReason) {
        setErrorMessage(`Vật tư ${item.itemLabel} đang có chênh lệch, vui lòng chọn trách nhiệm trước khi lưu.`);
        return;
      }
      if (needsReason) {
        const resolution = resolveReconcileReason(discrepancyReason, sentQty, receivedQty, billQtyValue);
        if (!resolution.isResolved) {
          setErrorMessage(`${item.itemLabel}: ${resolution.message}`);
          return;
        }
      }
      const orderedQty = selectedOrderLines
        .filter((line) => line.item_id === item.itemId)
        .reduce((total, line) => total + Number(line.qty_ordered ?? 0), 0);
      const lineAmount = billQtyValue * unitPriceValue;
      nextMap[billKey] = {
        billQty: Number.isFinite(billQtyValue) ? billQtyValue : 0,
        discrepancyNote: discrepancyNote.trim(),
        discrepancyReason,
        lineAmount: Number.isFinite(lineAmount) ? lineAmount : 0,
        unitPrice: Number.isFinite(unitPriceValue) ? unitPriceValue : 0,
      };
      lineDrafts.push({
        billQty: Number.isFinite(billQtyValue) ? billQtyValue : 0,
        discrepancyNote: discrepancyNote.trim(),
        discrepancyReason,
        item,
        lineAmount: Number.isFinite(lineAmount) ? lineAmount : 0,
        orderedQty,
        unitPrice: Number.isFinite(unitPriceValue) ? unitPriceValue : 0,
      });
    }
    setIsSaving(true);
    const totalBillQty = lineDrafts.reduce((total, line) => total + line.billQty, 0);
    const totalAmount = lineDrafts.reduce((total, line) => total + line.lineAmount, 0);
    const { data: reconciliationHeader, error: reconciliationHeaderError } = await supabase
      .from("purchase_vendor_reconciliations")
      .upsert(
        {
          company_id: selectedOrder.company_id,
          notes: null,
          purchase_order_id: selectedOrder.purchase_order_id,
          reconciled_at: new Date().toISOString(),
          reconciled_by: currentUserId || null,
          status: "SAVED",
          total_amount: totalAmount,
          total_bill_qty: totalBillQty,
          vendor_id: vendorId,
        },
        { onConflict: "purchase_order_id,vendor_id" },
      )
      .select("purchase_vendor_reconciliation_id")
      .single();
    if (reconciliationHeaderError) {
      setIsSaving(false);
      setErrorMessage(
        reconciliationHeaderError.message.includes("purchase_vendor_reconciliations")
          ? "Cần apply migration 202605300002_purchase_vendor_reconciliation.sql để lưu đối chiếu NCC/công nợ."
          : reconciliationHeaderError.message,
      );
      return;
    }
    const reconciliationId = String(reconciliationHeader?.purchase_vendor_reconciliation_id ?? "");
    const { error: deleteLinesError } = await supabase
      .from("purchase_vendor_reconciliation_lines")
      .delete()
      .eq("purchase_vendor_reconciliation_id", reconciliationId);
    if (deleteLinesError) {
      setIsSaving(false);
      setErrorMessage(deleteLinesError.message);
      return;
    }
    const { data: insertedLines, error: insertLinesError } = await supabase
      .from("purchase_vendor_reconciliation_lines")
      .insert(
        lineDrafts.map((line) => ({
          bill_qty: line.billQty,
          discrepancy_note: line.discrepancyNote || null,
          discrepancy_reason: line.discrepancyReason || null,
          item_id: line.item.itemId,
          purchase_order_id: selectedOrder.purchase_order_id,
          purchase_vendor_reconciliation_id: reconciliationId,
          qty_delivered: Number(line.item.sentQty ?? 0),
          qty_ordered: line.orderedQty,
          qty_received: Number(line.item.receivedQty ?? 0),
          unit_price: line.unitPrice,
          vendor_id: vendorId,
        })),
      )
      .select("purchase_vendor_reconciliation_line_id,item_id");
    if (insertLinesError) {
      setIsSaving(false);
      setErrorMessage(insertLinesError.message);
      return;
    }
    const lineIdByItemId = new Map(
      (insertedLines ?? []).map((line) => [
        String(line.item_id ?? ""),
        String(line.purchase_vendor_reconciliation_line_id ?? ""),
      ]),
    );
    const receiptLinePayloads = targetGroup.receipts.flatMap(({ receipt }) => {
      const lines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
      return lines.flatMap((line) => {
        const reconciliationLineId = lineIdByItemId.get(line.item_id ?? "");
        if (!reconciliationLineId) return [];
        return [
          {
            purchase_delivery_receipt_id: receipt.purchase_delivery_receipt_id,
            purchase_delivery_receipt_line_id: line.purchase_delivery_receipt_line_id,
            purchase_vendor_reconciliation_id: reconciliationId,
            purchase_vendor_reconciliation_line_id: reconciliationLineId,
            qty_received: Number(getDeliveryReceiptLineReceivedQty(line, directConfirmationRowsByDeliveryLineId) ?? 0),
            qty_sent: Number(line.qty_sent ?? 0),
          },
        ];
      });
    });
    if (receiptLinePayloads.length > 0) {
      const { error: insertReceiptLinesError } = await supabase
        .from("purchase_vendor_reconciliation_receipt_lines")
        .insert(receiptLinePayloads);
      if (insertReceiptLinesError) {
        setIsSaving(false);
        setErrorMessage(insertReceiptLinesError.message);
        return;
      }
    }
    const { error } = await supabase
      .from("purchase_orders")
      .update({
        notes: buildPurchaseOrderVendorReconcileNotes(selectedOrder.notes, nextMap),
        vendor_id: vendorId,
      })
      .eq("purchase_order_id", selectedOrder.purchase_order_id);
    setIsSaving(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setSuccessMessage("Đã lưu SL tính tiền, đơn giá và dữ liệu đối chiếu NCC cho công nợ.");
    await loadData();
  }

  async function closeVendorDebtReconciliation() {
    setErrorMessage(null);
    setSuccessMessage(null);
    if (!vendorDebtVendorId) {
      setErrorMessage("Chọn NCC trước khi chốt đối chiếu NCC.");
      return;
    }
    if (vendorDebtFilteredRows.length === 0) {
      setErrorMessage("Không có dòng đối chiếu NCC trong kỳ đang chọn.");
      return;
    }
    if (vendorDebtMissingSavedCount > 0) {
      setErrorMessage("Còn dòng chưa lưu NCC ở Đối chiếu bill. Hãy lưu đủ SL tính tiền và đơn giá trước khi chốt.");
      return;
    }
    if (!vendorDebtDateFrom || !vendorDebtDateTo || vendorDebtDateFrom > vendorDebtDateTo) {
      setErrorMessage("Kỳ đối chiếu không hợp lệ.");
      return;
    }
    if (vendorDebtOverlappingPeriodLocks.length > 0) {
      const lockedRanges = vendorDebtOverlappingPeriodLocks.map((lock) => `${lock.period_from} đến ${lock.period_to}`).join(", ");
      setErrorMessage(`Kỳ đang chọn bị trùng với kỳ đã khóa: ${lockedRanges}. Không thể chốt kỳ giao nhau.`);
      return;
    }
    const companyId = vendorDebtFilteredRows[0]?.order.company_id;
    if (!companyId) {
      setErrorMessage("Không xác định được công ty cho kỳ đối chiếu.");
      return;
    }

    setIsSaving(true);
    const { error } = await supabase
      .from("purchase_vendor_reconciliation_period_locks")
      .upsert(
        {
          closed_at: new Date().toISOString(),
          closed_by: currentUserId || null,
          company_id: companyId,
          notes: `Chốt đối chiếu NCC kỳ ${vendorDebtDateFrom} đến ${vendorDebtDateTo}`,
          period_from: vendorDebtDateFrom,
          period_to: vendorDebtDateTo,
          status: "CLOSED",
          vendor_id: vendorDebtVendorId,
        },
        { onConflict: "vendor_id,period_from,period_to" },
      );
    setIsSaving(false);
    if (error) {
      setErrorMessage(
        error.message.includes("purchase_vendor_reconciliation_period_locks")
          ? "Cần apply migration 202605300002_purchase_vendor_reconciliation.sql bản khóa kỳ để chốt đối chiếu NCC."
          : error.message,
      );
      return;
    }
    setSuccessMessage("Đã chốt đối chiếu NCC. Các dòng Đối chiếu bill liên quan đã bị khóa.");
    await loadData();
  }

  async function unlockVendorDebtReconciliation() {
    setErrorMessage(null);
    setSuccessMessage(null);
    if (!isAdmin) {
      setErrorMessage("Chỉ ADMIN được mở khóa đối chiếu NCC.");
      return;
    }
    const reason = vendorDebtUnlockReason.trim();
    if (!reason) {
      setErrorMessage("Nhập lý do mở khóa trước khi thực hiện.");
      return;
    }
    if (vendorDebtClosedPeriodLockIds.length === 0) {
      setErrorMessage("Không có đối chiếu NCC đã chốt trong kỳ đang chọn.");
      return;
    }

    setIsSaving(true);
    const { error: logError } = await supabase
      .from("purchase_vendor_reconciliation_period_unlock_logs")
      .insert(
        vendorDebtClosedPeriodLockIds.map((periodLockId) => ({
          purchase_vendor_reconciliation_period_lock_id: periodLockId,
          reason,
          unlocked_by: currentUserId || null,
        })),
      );
    if (logError) {
      setIsSaving(false);
      setErrorMessage(
        logError.message.includes("purchase_vendor_reconciliation_period_unlock_logs")
          ? "Cần apply migration 202605300002_purchase_vendor_reconciliation.sql bản có bảng unlock log kỳ để mở khóa."
          : logError.message,
      );
      return;
    }
    const { error } = await supabase
      .from("purchase_vendor_reconciliation_period_locks")
      .update({
        notes: `Mở khóa: ${reason}`,
        status: "CANCELLED",
      })
      .in("purchase_vendor_reconciliation_period_lock_id", vendorDebtClosedPeriodLockIds);
    setIsSaving(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setVendorDebtUnlockReason("");
    setSuccessMessage("Đã mở khóa đối chiếu NCC. KTMH có thể sửa lại Đối chiếu bill liên quan.");
    await loadData();
  }

  async function markDeliveryReceiptReconciled(receipt: DeliveryReceiptRow) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);
    const { error } = await supabase
      .from("purchase_delivery_receipts")
      .update({
        reconciled_at: new Date().toISOString(),
        reconciled_by: currentUserId || null,
        status: "RECONCILED",
      })
      .eq("purchase_delivery_receipt_id", receipt.purchase_delivery_receipt_id);
    setIsSaving(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    setSuccessMessage("Đã đánh dấu phiếu giao NCC là đã đối chiếu bill.");
    await loadData();
  }

  async function markDirectReceiptReconciled(receipt: PurchaseReceiptRow) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);
    const { error } = await supabase
      .from("purchase_receipts")
      .update({
        reconciled_at: new Date().toISOString(),
        reconciled_by: currentUserId || null,
      })
      .eq("purchase_receipt_id", receipt.purchase_receipt_id);
    setIsSaving(false);
    if (error) {
      setErrorMessage(
        error.message.includes("reconciled_at")
          ? "Cần apply migration 202605030002_procurement_direct_receipt_reconcile.sql để lưu trạng thái đối chiếu bill."
          : error.message,
      );
      return;
    }
    setSuccessMessage("Đã đánh dấu phiếu nhận trực tiếp là đã đối chiếu.");
    await loadData();
  }

  const selectedLocationLabels = useMemo(() => {
    const selectedIds = resolveSelectedIds(
      printableLocations.map((location) => ({ id: location.location_id })),
      selectedLocationLabelIds,
    );
    return printableLocations.filter((location) => selectedIds.includes(location.location_id));
  }, [printableLocations, selectedLocationLabelIds]);
  const selectedSerialLabels = useMemo(() => {
    const selectedIds = resolveSelectedIds(
      printableSerialUnits.map((serial) => ({ id: serial.serial_unit_id })),
      selectedSerialLabelIds,
    );
    return printableSerialUnits.filter((serial) => selectedIds.includes(serial.serial_unit_id));
  }, [printableSerialUnits, selectedSerialLabelIds]);
  const selectedPoolLabels = useMemo(() => {
    const selectedIds = resolveSelectedIds(
      printableDirectPoolRows.map((row) => ({ id: row.direct_delivery_qr_pool_id })),
      selectedPoolLabelIds,
    );
    return printableDirectPoolRows.filter((row) => selectedIds.includes(row.direct_delivery_qr_pool_id));
  }, [printableDirectPoolRows, selectedPoolLabelIds]);

  return (
    <section className="overflow-hidden rounded-[32px] border border-slate-200 bg-white shadow-[var(--shadow-card)]">
      <div className="space-y-6 px-6 py-6 md:px-8">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold text-slate-950">Mua hàng</h1>
        </div>

        <div className="-mb-px flex flex-wrap gap-6 border-b border-slate-200">
          {procurementViewOptions.map((option) => {
            if (option.key === "DELIVERY") {
              return (
                <Fragment key={option.key}>
                  <button
                    className={`border-b-2 pb-3 text-sm font-semibold transition ${
                      visibleActiveView === "DELIVERY" && deliveryListMode === "VENDOR_RECEIPT"
                        ? "border-teal-700 text-teal-700"
                        : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
                    }`}
                    onClick={() => {
                      setActiveView("DELIVERY");
                      resetDeliveryComposer();
                      setDeliveryListMode("VENDOR_RECEIPT");
                      setSelectedOrderId("");
                      setSelectedRequisitionId("");
                      setSelectedDeliveryAggregateKey("");
                    }}
                    type="button"
                  >
                    Giao NCC
                  </button>
                  <button
                    className={`border-b-2 pb-3 text-sm font-semibold transition ${
                      visibleActiveView === "DELIVERY" && deliveryListMode === "AGGREGATED_ITEMS"
                        ? "border-teal-700 text-teal-700"
                        : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
                    }`}
                    onClick={() => {
                      setActiveView("DELIVERY");
                      resetDeliveryComposer();
                      setDeliveryListMode("AGGREGATED_ITEMS");
                      setSelectedOrderId("");
                      setSelectedRequisitionId("");
                    }}
                    type="button"
                  >
                    Tổng hợp đặt hàng
                  </button>
                </Fragment>
              );
            }
            const isActive = visibleActiveView === option.key;
            return (
              <button
                className={`border-b-2 pb-3 text-sm font-semibold transition ${
                  isActive
                    ? "border-teal-700 text-teal-700"
                    : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
                }`}
                key={option.key}
                onClick={() => setActiveView(option.key)}
                type="button"
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <Notice message={errorMessage} tone="error" />
        <Notice message={successMessage} tone="success" />
        {isLoading ? <p className="text-sm text-slate-500">Đang tải dữ liệu...</p> : null}

      {visibleActiveView === "REQUISITIONS" ? (
        <section className="space-y-6">
          {companyOptions.length > 1 ? (
            <div className="flex justify-end border-b border-slate-200 pb-4">
              <div className="min-w-[240px]">
                <Field label="Công ty">
                  <Select className={flatControlClass} includeBlank={false} onChange={setSelectedCompanyId} options={companyOptions} value={selectedCompanyId} />
                </Field>
              </div>
            </div>
          ) : null}

          <div className="space-y-5 lg:hidden">
            <section className="space-y-4">
              <button
                className="flex w-full items-center justify-between gap-4 border-b border-slate-200 py-3 text-left"
                onClick={() =>
                  setRequisitionPanels((current) => ({
                    ...current,
                    suggestions: !current.suggestions,
                  }))
                }
                type="button"
              >
                <div>
                  <p className="text-xl font-semibold tracking-tight text-slate-950">Tạo đề xuất</p>
                </div>
                <div className="flex items-center gap-3 text-sm font-medium text-slate-500">
                  <span>{visibleRepairDemandSuggestions.length + lowStockSuggestions.length} dòng</span>
                  <span className="text-lg">{requisitionPanels.suggestions ? "▾" : "▸"}</span>
                </div>
              </button>

              {requisitionPanels.suggestions ? (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <button
                      className="flex w-full items-center justify-between border-b border-slate-200 py-2 text-left"
                      onClick={() =>
                        setRequisitionSuggestionPanels((current) => ({
                          ...current,
                          repair: !current.repair,
                        }))
                      }
                      type="button"
                    >
                      <h3 className="text-base font-semibold text-slate-950">Sửa chữa</h3>
                      <span className="flex items-center gap-2 text-sm font-medium text-slate-500">
                        {visibleRepairDemandSuggestions.length} dòng
                        <span>{isRepairSuggestionPanelOpen ? "▾" : "▸"}</span>
                      </span>
                    </button>
                    {visibleRepairDemandSuggestions.length === 0 && isRepairSuggestionPanelOpen ? (
                      <div className="py-3 text-sm text-slate-500">Không có gợi ý.</div>
                    ) : null}
                    {visibleRepairDemandSuggestions.length > 0 && isRepairSuggestionPanelOpen ? (
                      <div className="max-h-[420px] divide-y divide-slate-200 overflow-y-auto">
                        {visibleRepairDemandSuggestions.map((suggestion) => (
                          <div className="flex items-start gap-3 py-3" key={suggestion.repairPartRequest.repair_part_request_id}>
                            <div className="min-w-0 flex-1 space-y-2">
                              <p className="text-base font-semibold text-slate-950">{suggestion.item ? labelItem(suggestion.item) : suggestion.manualLabel || "Dòng tay chờ chuẩn hóa"}</p>
                              <div className="space-y-1 text-sm text-slate-600">
                                <p>{suggestion.assetLabel}</p>
                                <p className="line-clamp-2">{suggestion.symptoms || "Chưa có triệu chứng tổng quát."}</p>
                                <Link className="font-medium text-[color:var(--primary)]" href={`/repair/requests/${suggestion.repairId}?issue_id=${suggestion.issueId ?? ""}&step=materials`}>
                                  {suggestion.repairCode} · {suggestion.issueLabel}
                                </Link>
                              </div>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-3">
                              <div className="text-right">
                                <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400">Cần mua</p>
                                <p className="text-lg font-semibold text-slate-950">{formatQty(suggestion.remainingQty)}</p>
                              </div>
                              {canCreateRequisition ? (
                                <button
                                  className="inline-flex h-9 items-center justify-center border border-slate-200 px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                                  onClick={() => addRepairSuggestion(suggestion)}
                                  type="button"
                                >
                                  Thêm
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <button
                      className="flex w-full items-center justify-between border-b border-slate-200 py-2 text-left"
                      onClick={() =>
                        setRequisitionSuggestionPanels((current) => ({
                          ...current,
                          stock: !current.stock,
                        }))
                      }
                      type="button"
                    >
                      <h3 className="text-base font-semibold text-slate-950">Min tồn</h3>
                      <span className="flex items-center gap-2 text-sm font-medium text-slate-500">
                        {lowStockSuggestions.length} dòng
                        <span>{isStockSuggestionPanelOpen ? "▾" : "▸"}</span>
                      </span>
                    </button>
                    {lowStockSuggestions.length === 0 && isStockSuggestionPanelOpen ? (
                      <div className="py-3 text-sm text-slate-500">Không có gợi ý.</div>
                    ) : null}
                    {lowStockSuggestions.length > 0 && isStockSuggestionPanelOpen ? (
                      <div className="max-h-[420px] divide-y divide-slate-200 overflow-y-auto">
                        {lowStockSuggestions.map((suggestion) => (
                          <div className="space-y-3 py-3" key={suggestion.item.item_id}>
                            <div className="min-w-0">
                              <p className="text-base font-semibold text-slate-950">{labelItem(suggestion.item)}</p>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <div className="grid flex-1 grid-cols-3 gap-3 text-sm">
                                <div>
                                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Tồn</p>
                                  <p className="mt-1 text-slate-700">{formatQty(suggestion.availableQty)}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Min</p>
                                  <p className="mt-1 text-slate-700">{formatQty(suggestion.item.min_stock_qty)}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Gợi ý</p>
                                  <p className="mt-1 font-semibold text-slate-950">{formatQty(suggestion.suggestedQty)}</p>
                                </div>
                              </div>
                              {canCreateRequisition ? (
                                <button
                                  className="inline-flex h-9 items-center justify-center border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                                  onClick={() => addLowStockSuggestion(suggestion)}
                                  type="button"
                                >
                                  Thêm
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </section>

            <section className="space-y-4">
              {requisitionPanels.suggestions ? (
                canCreateRequisition ? (
                  <form className="space-y-4 border-t border-slate-200 pt-5" id="purchase-requisition-form-mobile" onSubmit={submitRequisition}>
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                      <h3 className="text-base font-semibold text-slate-950">Bảng đề xuất</h3>
                      <span className="text-sm text-slate-500">{draftLines.length} dòng</span>
                    </div>
                    <div className="space-y-2">
                      <Field label="Kho nhập đích">
                        <Select className={flatControlClass} includeBlank={false} onChange={setSelectedRequestWarehouseId} options={warehouseOptions} value={selectedRequestWarehouseId} />
                      </Field>
                      <Field label="KTMH phụ trách">
                        <Select className={flatControlClass} includeBlank={false} onChange={setAssignedPurchaseStaffUserId} options={purchaseStaffOptions} value={assignedPurchaseStaffUserId} />
                      </Field>
                      <Field label="Ghi chú">
                        <input className={flatControlClass} onChange={(event) => setDraftNotes(event.target.value)} value={draftNotes} />
                      </Field>
                    </div>

                    <div className="divide-y divide-slate-200 border-y border-slate-200">
                      {draftLines.map((line, index) => (
                        <article className="space-y-3 py-3" key={line.id}>
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400">Dòng {index + 1}</p>
                            </div>
                            <button
                              className="text-sm font-semibold text-rose-500 transition hover:text-rose-700"
                              onClick={() => setDraftLines((current) => current.filter((row) => row.id !== line.id))}
                              type="button"
                            >
                              Xóa
                            </button>
                          </div>

                          <Field label="Vật tư">
                            <DraftItemLookup
                              line={line}
                              onChange={(patch) =>
                                updateDraftLine(line.id, {
                                  ...patch,
                                  manual_uom_id:
                                    patch.use_manual_entry === true
                                      ? line.manual_uom_id || fallbackUoms[0]?.uom_id || ""
                                      : line.manual_uom_id,
                                })
                              }
                              options={itemOptions}
                            />
                          </Field>

                          <div className="grid grid-cols-2 gap-4">
                            <Field label="ĐVT">
                              {line.item_id ? (
                                <div className="border-b border-slate-200 py-2 text-sm font-medium text-slate-700">
                                  {labelItemUom(itemById.get(line.item_id) ?? null, uomById)}
                                </div>
                              ) : (
                                <Select className={flatControlClass} onChange={(value) => updateDraftLine(line.id, { manual_uom_id: value, use_manual_entry: true })} options={uomOptions} value={line.manual_uom_id} />
                              )}
                            </Field>
                            <Field label="SL">
                              <input
                                className={`${flatControlClass} text-right font-semibold`}
                                min="0"
                                onChange={(event) => updateDraftLine(line.id, { requested_qty: event.target.value })}
                                step="0.0001"
                                type="number"
                                value={line.requested_qty}
                              />
                            </Field>
                          </div>

                          <Field label="Ghi chú">
                            <input
                              className={`${flatControlClass} placeholder:text-slate-400`}
                              onChange={(event) => updateDraftLine(line.id, { notes: event.target.value })}
                              placeholder="Ghi chú thêm nếu cần"
                              value={line.notes}
                            />
                          </Field>
                        </article>
                      ))}
                    </div>

                    <div className="sticky bottom-0 -mx-1 bg-white/90 px-1 pb-1 pt-2 backdrop-blur">
                      <div className="flex gap-3">
                        <button
                          className="inline-flex h-11 flex-1 items-center justify-center border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                          onClick={() => appendDraftLine()}
                          type="button"
                        >
                          Thêm dòng
                        </button>
                        <Button className="flex-1 justify-center" disabled={isSaving} form="purchase-requisition-form-mobile" type="submit">
                          Gửi đề xuất
                        </Button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <p className="text-sm text-slate-500">Role hiện tại không tạo phiếu đề xuất mua.</p>
                )
              ) : null}
            </section>

            <section className="space-y-4">
              <button
                className="flex w-full items-center justify-between gap-4 border-b border-slate-200 py-3 text-left"
                onClick={() =>
                  setRequisitionPanels((current) => ({
                    ...current,
                    recent: !current.recent,
                  }))
                }
                type="button"
              >
                <div>
                  <p className="text-xl font-semibold tracking-tight text-slate-950">Phiếu gần đây</p>
                </div>
                <div className="flex items-center gap-3 text-sm font-medium text-slate-500">
                  <span>{sortedRequisitions.length} phiếu</span>
                  <span className="text-lg">{requisitionPanels.recent ? "▾" : "▸"}</span>
                </div>
              </button>

              {requisitionPanels.recent ? (
                sortedRequisitions.length === 0 ? (
                  <div className="py-4 text-base text-slate-500">Chưa có phiếu đề xuất.</div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {sortedRequisitions.map((row) => {
                      const lineRows = requisitionLinesById.get(row.purchase_requisition_id) ?? [];
                      const lineCount = lineRows.length;
                      const isExpanded = expandedRecentRequisitionId === row.purchase_requisition_id;
                      return (
                        <article className="py-4" key={row.purchase_requisition_id}>
                          <button
                            className="flex w-full items-start justify-between gap-4 text-left"
                            onClick={() => {
                              setSelectedRequisitionId(row.purchase_requisition_id);
                              setExpandedRecentRequisitionId((current) => current === row.purchase_requisition_id ? "" : row.purchase_requisition_id);
                              const nextOrder = sortedOrders.find((order) => order.purchase_requisition_id === row.purchase_requisition_id);
                              setSelectedOrderId(nextOrder?.purchase_order_id ?? "");
                              setSelectedReceiptId("");
                            }}
                            type="button"
                          >
                            <div className="min-w-0 flex-1 space-y-3 border-b border-slate-200 py-3">
                              <div className="flex items-center gap-2">
                                <span className="text-base text-slate-500">{isExpanded ? "▾" : "▸"}</span>
                                <p className="text-base font-semibold tracking-tight text-slate-950">{row.requisition_code}</p>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500">
                                <span>{lineCount} dòng</span>
                                <StatusBadge tone="primary">{requisitionStatusLabels[row.status]}</StatusBadge>
                              </div>
                              <p className="text-sm text-slate-500">{row.notes?.trim() || "-"}</p>
                            </div>
                          </button>

                          {isExpanded ? (
                            <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
                              {lineRows.map((line) => (
                                <div className="space-y-3 rounded-2xl bg-white px-3 py-3" key={line.purchase_requisition_line_id}>
                                  <div className="space-y-1">
                                    <p className="text-base font-medium text-slate-950">{labelRequisitionLineItem(line, line.item_id ? itemById.get(line.item_id) ?? null : null)}</p>
                                    <p className="text-sm leading-6 text-slate-500">{stripManualUomNote(line.notes) || stripManualUomNote(line.manual_item_description) || "-"}</p>
                                  </div>
                                  <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 px-3 py-3 text-center">
                                    <div>
                                      <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400">SL</p>
                                      <p className="text-sm font-semibold text-slate-950">{formatQty(line.requested_qty)}</p>
                                    </div>
                                    <div>
                                      <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400">Đặt</p>
                                      <p className="text-sm text-slate-700">{formatQty(line.ordered_qty)}</p>
                                    </div>
                                    <div>
                                      <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400">Nhận</p>
                                      <p className="text-sm text-slate-700">{formatQty(line.received_qty)}</p>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                )
              ) : null}
            </section>
          </div>

          <div className="hidden divide-y divide-slate-200 lg:block">
            <section className="space-y-3 py-4">
              <button
                className="flex w-full items-center justify-between gap-4 border-b border-slate-200 pb-3 text-left"
                onClick={() =>
                  setRequisitionPanels((current) => ({
                    ...current,
                    suggestions: !current.suggestions,
                  }))
                }
                type="button"
              >
                <div>
                  <p className="text-lg font-semibold text-slate-950">Nhóm đề xuất</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-slate-500">{visibleRepairDemandSuggestions.length + lowStockSuggestions.length} dòng</span>
                  <span className="text-lg font-semibold text-slate-500">{requisitionPanels.suggestions ? "▾" : "▸"}</span>
                </div>
              </button>

              {requisitionPanels.suggestions ? (
                <div className="space-y-5">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-semibold text-slate-900">Sửa chữa</h3>
                      <span className="text-sm text-slate-500">{visibleRepairDemandSuggestions.length} dòng</span>
                    </div>
                    <div className={flatSectionTableClass}>
                        <table className="min-w-full table-fixed text-left text-sm">
                          <thead className={flatTableHeadClass}>
                            <tr>
                              <th className="w-[24%] px-4 py-3">Vật tư</th>
                              <th className="w-[18%] px-4 py-3">Tài sản</th>
                              <th className="w-[18%] px-4 py-3">Triệu chứng</th>
                              <th className="w-[22%] px-4 py-3">Phiếu / lỗi</th>
                              <th className="w-[120px] px-4 py-3 text-right whitespace-nowrap">Tổng SL</th>
                              <th className="w-[120px] px-4 py-3 text-right whitespace-nowrap">Cần mua</th>
                              <th className="w-[56px] px-4 py-3 text-right">+</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleRepairDemandSuggestions.length === 0 ? (
                              <tr>
                                <td className="px-4 py-5 text-slate-500" colSpan={7}>Không có gợi ý.</td>
                              </tr>
                            ) : (
                              visibleRepairDemandSuggestions.map((suggestion) => (
                                <tr className="border-t border-slate-200" key={suggestion.repairPartRequest.repair_part_request_id}>
                                  <td className="px-4 py-3 font-medium text-slate-950">
                                    <div className="break-words">{suggestion.item ? labelItem(suggestion.item) : suggestion.manualLabel || "Dòng tay chờ chuẩn hóa"}</div>
                                  </td>
                                  <td className="px-4 py-3 text-slate-700">
                                    <div className="break-words">{suggestion.assetLabel}</div>
                                    {suggestion.plateNo ? <div className="text-xs text-slate-500">{suggestion.plateNo}</div> : null}
                                  </td>
                                  <td className="px-4 py-3 text-slate-600">
                                    <div className="line-clamp-2 break-words">{suggestion.symptoms || "Chưa có triệu chứng tổng quát."}</div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <Link className="font-semibold text-[color:var(--primary)] hover:underline" href={`/repair/requests/${suggestion.repairId}?issue_id=${suggestion.issueId ?? ""}&step=materials`}>
                                      {suggestion.repairCode} · {suggestion.issueLabel}
                                    </Link>
                                  </td>
                                  <td className="px-4 py-3 text-right font-medium text-slate-700">{formatQty(repairDemandTotalsByItem.get(suggestion.mergeKey) ?? suggestion.remainingQty)}</td>
                                  <td className="px-4 py-3 text-right font-semibold text-slate-950">{formatQty(suggestion.remainingQty)}</td>
                                  <td className="px-4 py-3 text-right">
                                    {canCreateRequisition ? (
                                      <button
                                        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-xl font-semibold text-[color:var(--primary)] transition hover:bg-[color:var(--primary)]/8"
                                        onClick={() => addRepairSuggestion(suggestion)}
                                        type="button"
                                      >
                                        +
                                      </button>
                                    ) : null}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-semibold text-slate-900">Min tồn</h3>
                      <span className="text-sm text-slate-500">{lowStockSuggestions.length} dòng</span>
                    </div>
                    <div className={flatSectionTableClass}>
                        <table className="min-w-full table-fixed text-left text-sm">
                          <thead className={flatTableHeadClass}>
                            <tr>
                              <th className="w-[68%] px-4 py-3">Vật tư</th>
                              <th className="w-[112px] px-4 py-3 text-right whitespace-nowrap">Tồn</th>
                              <th className="w-[112px] px-4 py-3 text-right whitespace-nowrap">Min</th>
                              <th className="w-[136px] px-4 py-3 text-right whitespace-nowrap">Gợi ý đặt</th>
                              <th className="w-[56px] px-4 py-3 text-right">+</th>
                            </tr>
                          </thead>
                          <tbody>
                            {lowStockSuggestions.length === 0 ? (
                              <tr>
                                <td className="px-4 py-5 text-slate-500" colSpan={5}>Không có gợi ý.</td>
                              </tr>
                            ) : (
                              lowStockSuggestions.map((suggestion) => (
                                <tr className="border-t border-slate-200" key={suggestion.item.item_id}>
                                  <td className="px-4 py-3 font-medium text-slate-950">{labelItem(suggestion.item)}</td>
                                  <td className="px-4 py-3 text-right text-slate-700">{formatQty(suggestion.availableQty)}</td>
                                  <td className="px-4 py-3 text-right text-slate-700">{formatQty(suggestion.item.min_stock_qty)}</td>
                                  <td className="px-4 py-3 text-right font-semibold text-slate-950">{formatQty(suggestion.suggestedQty)}</td>
                                  <td className="px-4 py-3 text-right">
                                    {canCreateRequisition ? (
                                      <button
                                        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-xl font-semibold text-[color:var(--primary)] transition hover:bg-[color:var(--primary)]/8"
                                        onClick={() => addLowStockSuggestion(suggestion)}
                                        type="button"
                                      >
                                        +
                                      </button>
                                    ) : null}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                    </div>
                  </div>
                </div>
              ) : null}
            </section>

            <section className="space-y-4 py-5">
              <div className="flex items-center justify-between gap-4">
                <button
                  className="flex flex-1 items-center justify-between gap-4 text-left"
                  onClick={() =>
                    setRequisitionPanels((current) => ({
                      ...current,
                      draft: !current.draft,
                    }))
                  }
                  type="button"
                >
                  <div>
                    <p className="text-lg font-semibold text-slate-950">Bảng đề xuất</p>
                  </div>
                  <span className="text-lg font-semibold text-slate-500">{requisitionPanels.draft ? "▾" : "▸"}</span>
                </button>
              </div>

              {requisitionPanels.draft ? (
                canCreateRequisition ? (
                  <form className="space-y-5" id="purchase-requisition-form" onSubmit={submitRequisition}>
                    <div className="grid gap-x-8 gap-y-4 border-b border-slate-200 pb-6 md:grid-cols-2 xl:grid-cols-3">
                      <Field label="Kho nhập đích">
                        <Select className={flatControlClass} includeBlank={false} onChange={setSelectedRequestWarehouseId} options={warehouseOptions} value={selectedRequestWarehouseId} />
                      </Field>
                      <Field label="KTMH phụ trách">
                        <Select className={flatControlClass} includeBlank={false} onChange={setAssignedPurchaseStaffUserId} options={purchaseStaffOptions} value={assignedPurchaseStaffUserId} />
                      </Field>
                      <Field label="Ghi chú">
                        <input className={flatControlClass} onChange={(event) => setDraftNotes(event.target.value)} value={draftNotes} />
                      </Field>
                    </div>

                    <div className="overflow-x-auto border-y border-slate-200">
                      <table className="min-w-full table-fixed text-left text-sm">
                        <thead className={flatTableHeadClass}>
                          <tr>
                            <th className="w-[72px] px-4 py-4">Dòng</th>
                            <th className="w-[42%] px-4 py-4">Vật tư</th>
                            <th className="w-[120px] px-4 py-4">ĐVT</th>
                            <th className="w-[112px] px-4 py-4 text-right whitespace-nowrap">SL</th>
                            <th className="px-4 py-4">Ghi chú</th>
                            <th className="w-[72px] px-4 py-4 text-right">Xóa</th>
                          </tr>
                        </thead>
                        <tbody>
                          {draftLines.map((line, index) => (
                            <tr className="border-t border-slate-200" key={line.id}>
                              <td className="px-4 py-5 font-medium text-slate-500">{index + 1}</td>
                              <td className="px-4 py-5">
                                <DraftItemLookup
                                  line={line}
                                  onChange={(patch) =>
                                    updateDraftLine(line.id, {
                                      ...patch,
                                      manual_uom_id:
                                        patch.use_manual_entry === true
                                          ? line.manual_uom_id || fallbackUoms[0]?.uom_id || ""
                                          : line.manual_uom_id,
                                    })
                                  }
                                  options={itemOptions}
                                />
                              </td>
                              <td className="px-4 py-5">
                                {line.item_id ? (
                                  <span className="text-sm font-medium text-slate-700">{labelItemUom(itemById.get(line.item_id) ?? null, uomById)}</span>
                                ) : (
                                  <Select className={flatControlClass} onChange={(value) => updateDraftLine(line.id, { manual_uom_id: value, use_manual_entry: true })} options={uomOptions} value={line.manual_uom_id} />
                                )}
                              </td>
                              <td className="px-4 py-5">
                                <input
                                  className={`${flatControlClass} text-right font-semibold`}
                                  min="0"
                                  onChange={(event) => updateDraftLine(line.id, { requested_qty: event.target.value })}
                                  step="0.0001"
                                  type="number"
                                  value={line.requested_qty}
                                />
                              </td>
                              <td className="px-4 py-5">
                                <input
                                  className={`${flatControlClass} placeholder:text-slate-400`}
                                  onChange={(event) => updateDraftLine(line.id, { notes: event.target.value })}
                                  placeholder="Ghi chú thêm nếu cần"
                                  value={line.notes}
                                />
                              </td>
                              <td className="px-4 py-5 text-right">
                                <button
                                  className="text-sm font-semibold text-rose-500 transition hover:text-rose-700"
                                  onClick={() => setDraftLines((current) => current.filter((row) => row.id !== line.id))}
                                  type="button"
                                >
                                  Xóa
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <button
                        className="inline-flex h-10 items-center justify-center rounded-full border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                        onClick={() => appendDraftLine()}
                        type="button"
                      >
                        Thêm dòng
                      </button>
                      <Button disabled={isSaving} form="purchase-requisition-form" type="submit">
                        Gửi đề xuất
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="text-sm text-slate-500">Role hiện tại không tạo phiếu đề xuất mua.</p>
                )
              ) : null}
            </section>

            <section className="space-y-4 py-5">
              <button
                className="flex w-full items-center justify-between gap-4 text-left"
                onClick={() =>
                  setRequisitionPanels((current) => ({
                    ...current,
                    recent: !current.recent,
                  }))
                }
                type="button"
              >
                <div>
                  <p className="text-lg font-semibold text-slate-950">Phiếu gần đây</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-slate-500">{sortedRequisitions.length} phiếu</span>
                  <span className="text-lg font-semibold text-slate-500">{requisitionPanels.recent ? "▾" : "▸"}</span>
                </div>
              </button>

              {requisitionPanels.recent ? (
                <div className="overflow-x-auto">
                    <table className="min-w-[980px] table-fixed text-left text-sm">
                      <thead className={`${flatTableHeadClass} bg-slate-50`}>
                        <tr>
                          <th className="w-[42%] px-3 py-2.5">Phiếu đề xuất</th>
                          <th className="w-[92px] px-3 py-2.5 text-right whitespace-nowrap">Dòng</th>
                          <th className="w-[160px] px-3 py-2.5 whitespace-nowrap">Trạng thái</th>
                          <th className="px-3 py-2.5">Ghi chú</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedRequisitions.length === 0 ? (
                          <tr>
                            <td className="px-4 py-5 text-slate-500" colSpan={4}>Chưa có phiếu đề xuất.</td>
                          </tr>
                        ) : (
                          sortedRequisitions.map((row) => {
                            const lineRows = requisitionLinesById.get(row.purchase_requisition_id) ?? [];
                            const lineCount = lineRows.length;
                            const isExpanded = expandedRecentRequisitionId === row.purchase_requisition_id;
                            return (
                              <Fragment key={row.purchase_requisition_id}>
                                <tr
                                  className={`cursor-pointer border-t border-slate-200 transition hover:bg-slate-50 ${row.purchase_requisition_id === selectedRequisitionId ? "bg-[color:var(--primary)]/4" : ""}`}
                                  onClick={() => {
                                    setSelectedRequisitionId(row.purchase_requisition_id);
                                    setExpandedRecentRequisitionId((current) => current === row.purchase_requisition_id ? "" : row.purchase_requisition_id);
                                    const nextOrder = sortedOrders.find((order) => order.purchase_requisition_id === row.purchase_requisition_id);
                                    setSelectedOrderId(nextOrder?.purchase_order_id ?? "");
                                    setSelectedReceiptId("");
                                  }}
                                >
                                  <td className="px-3 py-2.5 font-semibold text-slate-950">
                                    <div className="flex items-center gap-2">
                                      <span className="text-base text-slate-500">{isExpanded ? "▾" : "▸"}</span>
                                      <span>{row.requisition_code}</span>
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-medium text-slate-700">{lineCount}</td>
                                  <td className="px-3 py-2.5">
                                    <StatusBadge tone="primary">{requisitionStatusLabels[row.status]}</StatusBadge>
                                  </td>
                                  <td className="px-3 py-2.5 text-slate-600">
                                    <div className="line-clamp-2 break-words">{row.notes?.trim() || "-"}</div>
                                  </td>
                                </tr>
                                {isExpanded ? (
                                  <tr>
                                    <td className="px-3 pb-3 pt-0" colSpan={4}>
                                      <div className="ml-6 max-h-[320px] max-w-[1180px] overflow-auto border-l-2 border-slate-200 pl-4">
                                        <table className="min-w-[860px] table-fixed text-left text-sm">
                                          <thead className={`${flatTableHeadClass} bg-white`}>
                                            <tr className="border-b border-slate-200">
                                              <th className="w-[38%] px-2 py-2">Vật tư</th>
                                              <th className="w-[90px] px-2 py-2">ĐVT</th>
                                              <th className="w-[76px] px-2 py-2 text-right whitespace-nowrap">SL</th>
                                              <th className="w-[76px] px-2 py-2 text-right whitespace-nowrap">Đặt</th>
                                              <th className="w-[76px] px-2 py-2 text-right whitespace-nowrap">Nhận</th>
                                              <th className="px-2 py-2">Ghi chú</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {lineRows.length === 0 ? (
                                              <tr>
                                                <td className="px-2 py-3 text-slate-500" colSpan={6}>Phiếu này chưa có dòng vật tư.</td>
                                              </tr>
                                            ) : (
                                              lineRows.map((line) => (
                                                <tr className="border-b border-slate-100 last:border-b-0" key={line.purchase_requisition_line_id}>
                                                  <td className="px-2 py-2 font-medium text-slate-950">
                                                    <div className="break-words">{labelRequisitionLineItem(line, line.item_id ? itemById.get(line.item_id) ?? null : null)}</div>
                                                  </td>
                                                  <td className="px-2 py-2 font-medium text-slate-700">{labelRequisitionLineUom(line, line.item_id ? itemById.get(line.item_id) ?? null : null, uomById)}</td>
                                                  <td className="px-2 py-2 text-right font-semibold text-slate-950">{formatQty(line.requested_qty)}</td>
                                                  <td className="px-2 py-2 text-right text-slate-700">{formatQty(line.ordered_qty)}</td>
                                                  <td className="px-2 py-2 text-right text-slate-700">{formatQty(line.received_qty)}</td>
                                                  <td className="px-2 py-2 text-slate-600">
                                                    <div className="line-clamp-2 break-words">{stripManualUomNote(line.notes) || stripManualUomNote(line.manual_item_description) || "-"}</div>
                                                  </td>
                                                </tr>
                                              ))
                                            )}
                                          </tbody>
                                        </table>
                                      </div>
                                    </td>
                                  </tr>
                                ) : null}
                              </Fragment>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                </div>
              ) : null}
            </section>
          </div>
        </section>
        ) : null}

      {visibleActiveView === "ORDERS" ? <SectionShell>
        {!warehouseFloorMode ? <section className="space-y-4">
            <SectionHeader title="Đặt hàng" />
            {!fourAxisRuntimeReady ? <Notice message={fourAxisRuntimeMessage} tone="error" /> : null}
            {sortedRequisitions.length === 0 ? (
              <p className="text-sm text-slate-500">Chưa có phiếu đề xuất nào để chốt đặt hàng.</p>
            ) : (
              <>
                <div className={flatSectionTableClass}>
                  <table className="min-w-full table-fixed text-left text-sm">
                    <thead className={flatTableHeadClass}>
                      <tr>
                        <th className="w-[30%] px-4 py-3">Phiếu đề xuất</th>
                        <th className="w-[20%] px-4 py-3">Người đề xuất</th>
                        <th className="w-[120px] px-4 py-3 text-right whitespace-nowrap">Số dòng</th>
                        <th className="w-[220px] px-4 py-3 whitespace-nowrap">Trạng thái</th>
                        <th className="w-[18%] px-4 py-3">Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedRequisitions.map((row) => {
                        const lineRows = requisitionLinesById.get(row.purchase_requisition_id) ?? [];
                        const isSelected = row.purchase_requisition_id === selectedRequisitionId;
                        const proposerName = getUserDisplayName(row.created_by) || getUserDisplayName(row.submitted_by) || "-";
                        return (
                          <tr
                            className={`cursor-pointer border-t border-slate-200 transition ${isSelected ? "bg-teal-50/50" : "hover:bg-slate-50/60"}`}
                            key={row.purchase_requisition_id}
                            onClick={() => {
                              const nextSelectedId = isSelected ? "" : row.purchase_requisition_id;
                              setSelectedRequisitionId(nextSelectedId);
                              setSelectedOrderId("");
                              setSelectedReceiptId("");
                              if (!isSelected) {
                                queueMicrotask(() => {
                                  orderingDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                                });
                              }
                            }}
                          >
                            <td className="px-4 py-3 font-semibold text-slate-950">{row.requisition_code}</td>
                            <td className="px-4 py-3 text-slate-600">{proposerName}</td>
                            <td className="px-4 py-3 text-right font-medium text-slate-700">{lineRows.length}</td>
                            <td className="px-4 py-3">
                              <StatusBadge tone="primary">{requisitionStatusLabels[row.status]}</StatusBadge>
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              <div className="break-words">{row.notes?.trim() || "-"}</div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {selectedRequisition ? (
                  <div className="space-y-5 border-t border-slate-200 pt-5" ref={orderingDetailRef}>
                    {canPlaceOrder ? (
                      <div className="grid gap-4 md:grid-cols-2">
                        <Field label="NCC chung (nếu có)">
                          <Select className={flatControlClass} onChange={setOrderVendorId} options={vendorOptions} value={orderVendorId} />
                        </Field>
                        <Field label="Ghi chú">
                          <input className={flatControlClass} onChange={(event) => setOrderNotes(event.target.value)} value={orderNotes} />
                        </Field>
                      </div>
                    ) : null}

                    {canPlaceOrder && selectedRequisitionLines.some((line) => !line.item_id || line.normalization_status === "UNMAPPED") ? (
                      <section className="space-y-4 border-y border-amber-200 bg-amber-50/35 py-5">
                        <SectionHeader
                          title="Chuẩn hóa dòng tay"
                          description="Chỉ KTMH phụ trách phiếu này mới chuẩn hóa các dòng chưa có vật tư danh mục trước khi đặt hàng."
                        />
                        <div className="space-y-3">
                          {selectedRequisitionLines
                            .filter((line) => !line.item_id || line.normalization_status === "UNMAPPED")
                            .map((line) => {
                              const draft = normalizationDrafts[line.purchase_requisition_line_id];
                              return (
                                <div className="grid gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] md:items-end" key={line.purchase_requisition_line_id}>
                                  <div>
                                    <p className="font-semibold text-slate-950">{line.manual_item_name?.trim() || "Dòng tay chưa chuẩn hóa"}</p>
                                    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                                      <span>{stripManualUomNote(line.notes) || stripManualUomNote(line.manual_item_description) || "Chưa có mô tả thêm."}</span>
                                      <StatusBadge>{labelRequisitionLineUom(line, null, uomById)}</StatusBadge>
                                    </div>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                      <StatusBadge tone="warning">{normalizationStatusLabels.UNMAPPED}</StatusBadge>
                                      <StatusBadge>{procurementSourceLabels[line.source_type]}</StatusBadge>
                                    </div>
                                    <p className="mt-3 text-xs text-slate-500">
                                      Nếu không có vật tư tương tự để ghép, hãy tạo mới trong danh mục vật tư rồi quay lại chọn ở đây. Tính chất và cách quản lý sẽ lấy theo danh mục đã tạo.
                                    </p>
                                  </div>
                                  <div className="grid gap-3">
                                    <Field label="Ghép vào vật tư danh mục">
                                      <Select onChange={(value) => updateNormalizationDraft(line.purchase_requisition_line_id, { item_id: value })} options={itemOptions} value={draft?.item_id ?? ""} />
                                    </Field>
                                    {draft?.item_id ? (
                                      <div className="flex flex-wrap gap-2">
                                        <StatusBadge>{purchaseNatureLabels[deriveDefaultNature(itemById.get(draft.item_id) ?? null)]}</StatusBadge>
                                        <StatusBadge>{trackingModeLabels[deriveDefaultTracking(itemById.get(draft.item_id) ?? null)]}</StatusBadge>
                                      </div>
                                    ) : null}
                                    <Field label="Ghi chú chuẩn hóa">
                                      <input className={controlClass} onChange={(event) => updateNormalizationDraft(line.purchase_requisition_line_id, { note: event.target.value })} value={draft?.note ?? ""} />
                                    </Field>
                                  </div>
                                  <div className="flex flex-col items-end gap-2">
                                    <Link
                                      className="text-sm font-medium text-[color:var(--primary)] underline-offset-4 hover:underline"
                                      href={buildItemCreateHref(line, uomById)}
                                      target="_blank"
                                    >
                                      Tạo mới trong danh mục
                                    </Link>
                                    <Button disabled={isSaving || !draft?.item_id} onClick={() => void normalizeRequisitionLine(line)} type="button">
                                      Chuẩn hóa
                                    </Button>
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      </section>
                    ) : null}

                    <div className={flatSectionTableClass}>
                      <div className="overflow-x-auto">
                        <table className="min-w-[980px] table-fixed text-left text-sm">
                          <thead className={`${flatTableHeadClass} bg-slate-50`}>
                            <tr>
                              <th className="w-[30%] px-4 py-3">Vật tư</th>
                              <th className="w-[90px] px-4 py-3">ĐVT</th>
                              <th className="w-[18%] px-4 py-3">Tính chất</th>
                              <th className="w-[18%] px-4 py-3">Quản lý</th>
                              <th className="w-[88px] px-4 py-3 text-right">Đề xuất</th>
                              <th className="w-[144px] px-4 py-3 text-right">SL đặt</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedRequisitionLines.length === 0 ? (
                              <tr>
                                <td className="px-4 py-5 text-slate-500" colSpan={6}>Chưa có dòng đề xuất.</td>
                              </tr>
                            ) : (
                              selectedRequisitionLines.map((line) => {
                                const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
                                const orderDraft = resolvedOrderQtyDrafts[line.purchase_requisition_line_id];
                                const lineNature = resolveLineNature(line, item);
                                const lineTracking = resolveLineTracking(line, item);
                                const lineNeedsNormalization = line.normalization_status === "UNMAPPED" || !line.item_id;
                                return (
                                  <tr className="border-t border-slate-200 align-top" key={line.purchase_requisition_line_id}>
                                    <td className="px-4 py-3">
                                      <div className="text-base text-slate-900">{labelRequisitionLineItem(line, item)}</div>
                                      <div className="mt-1 text-xs text-slate-500">{procurementSourceLabels[line.source_type]}</div>
                                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                      {line.normalization_status === "UNMAPPED" || !line.item_id ? <StatusBadge tone="warning">{normalizationStatusLabels.UNMAPPED}</StatusBadge> : null}
                                    </div>
                                    </td>
                                    <td className="px-4 py-3 text-slate-700">{labelRequisitionLineUom(line, item, uomById)}</td>
                                    <td className="px-4 py-3">
                                      {lineNeedsNormalization ? (
                                        <div className="border-b border-dashed border-amber-300 px-0 py-2 text-sm font-medium text-amber-700">
                                          Chốt khi chuẩn hóa
                                        </div>
                                      ) : (
                                        <div className="border-b border-slate-200 px-0 py-2 text-sm text-slate-700">
                                          {purchaseNatureLabels[lineNature]}
                                        </div>
                                      )}
                                    </td>
                                    <td className="px-4 py-3">
                                      {lineNeedsNormalization ? (
                                        <div className="border-b border-dashed border-amber-300 px-0 py-2 text-sm font-medium text-amber-700">
                                          Chốt khi chuẩn hóa
                                        </div>
                                      ) : (
                                        <div className="border-b border-slate-200 px-0 py-2 text-sm text-slate-700">
                                          {trackingModeLabels[lineTracking]}
                                        </div>
                                      )}
                                    </td>
                                    <td className="px-4 py-3 text-right font-semibold text-slate-950">{formatQty(line.requested_qty)}</td>
                                    <td className="px-4 py-3">
                                      <input
                                        className={`${controlClass} min-w-[128px] px-3 text-right text-base font-semibold`}
                                        min="0"
                                        onChange={(event) => updateOrderQtyDraft(line.purchase_requisition_line_id, { qtyToOrder: event.target.value })}
                                        onFocus={(event) => event.target.select()}
                                        step="0.0001"
                                        type="number"
                                        value={orderDraft?.qtyToOrder ?? "0"}
                                      />
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {canPlaceOrder && selectedRequisition.status !== "COMPLETED" ? (
                      <div className="flex justify-end border-t border-slate-200 pt-4">
                        <Button disabled={isSaving || selectedRequisitionLines.length === 0} onClick={createOrderFromRequisition} type="button">
                          Tạo đơn đặt
                        </Button>
                      </div>
                    ) : null}

                  </div>
                ) : null}
              </>
            )}
          </section> : null}
      </SectionShell> : null}

      {visibleActiveView === "DELIVERY" ? <SectionShell>
        <section className="space-y-5">
          {!fourAxisRuntimeReady ? <Notice message={fourAxisRuntimeMessage} tone="error" /> : null}
          {deliveryListMode === "VENDOR_RECEIPT" ? (
            <div className="space-y-5">
              <div className="space-y-4 pl-4">
                <div className="grid gap-4 lg:grid-cols-[minmax(260px,360px)_minmax(0,1fr)]">
                  <Field label="NCC">
                    <Select
                      className={flatControlClass}
                      onChange={(value) => {
                        setRunnerVendorId(value);
                        setSelectedVendorDeliveryOrderIds([]);
                        setSelectedVendorNeededItemKeys([]);
                      }}
                      options={vendorOptions}
                      value={runnerVendorId}
                    />
                  </Field>
                  <Field label="Ghi chú chứng từ">
                    <input
                      className={flatControlClass}
                      onChange={(event) => setRunnerNotes(event.target.value)}
                      placeholder="Ví dụ: số bill, ghi chú NCC, người giao..."
                      value={runnerNotes}
                    />
                  </Field>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-950">Bộ chứng từ mua hàng</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => {
                        setRunnerDocumentReplaceTargetId("");
                        void openRunnerCameraCapture();
                      }}
                      type="button"
                      variant="outline"
                    >
                      {runnerDocumentDrafts.length > 0 ? "Chụp thêm" : "Chụp chứng từ"}
                    </Button>
                    <Button
                      onClick={() => {
                        setRunnerDocumentReplaceTargetId("");
                        runnerUploadInputRef.current?.click();
                      }}
                      type="button"
                      variant="outline"
                    >
                      {runnerDocumentDrafts.length > 0 ? "Tải thêm" : "Tải file"}
                    </Button>
                  </div>
                </div>
                <input
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleRunnerScanInputChange}
                  ref={runnerScanInputRef}
                  type="file"
                />
                <input
                  accept="image/*,application/pdf"
                  className="hidden"
                  multiple
                  onChange={handleRunnerUploadInputChange}
                  ref={runnerUploadInputRef}
                  type="file"
                />
                {runnerDocumentDrafts.length > 0 ? (
                  <div className="mt-4 bg-slate-50/50 py-3">
                    <button
                      className="flex w-full items-center justify-between gap-4 text-left"
                      onClick={() => openDocumentPreview("Bộ chứng từ mua hàng", buildPreviewItemsFromRunnerDrafts(runnerDocumentDrafts))}
                      type="button"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-950">{runnerDocumentDrafts.length} file chứng từ</p>
                      </div>
                      <span className="text-sm font-medium text-teal-700">Xem</span>
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="space-y-3 pl-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-slate-950">Danh sách cần mua</p>
                  {selectedVendorNeededItemKeys.length > 0 ? (
                    <button
                      className="text-sm font-medium text-slate-500 hover:text-teal-700"
                      onClick={() => {
                        setSelectedVendorNeededItemKeys([]);
                        setRunnerLineDrafts((current) => {
                          const next = { ...current };
                          vendorDeliveryOrderLines.forEach(({ line }) => {
                            if (next[line.purchase_requisition_line_id]) {
                              next[line.purchase_requisition_line_id] = {
                                ...next[line.purchase_requisition_line_id],
                                include: false,
                                qtySent: "0",
                              };
                            }
                          });
                          return next;
                        });
                      }}
                      type="button"
                    >
                      Bỏ chọn vật tư
                    </button>
                  ) : null}
                </div>
                {vendorNeededItemGroups.length === 0 ? (
                  <p className="text-sm text-slate-500">Chưa có vật tư nào còn cần mua.</p>
                ) : (
                  <div className="grid max-h-[390px] gap-2 overflow-y-auto pr-1 md:grid-cols-2">
                    {vendorNeededItemGroups.map((group) => {
                      const checked = selectedVendorNeededItemKeySet.has(group.key);
                      return (
                        <button
                          className={`min-w-0 border-b px-0 py-3 text-left transition ${
                            checked ? "border-teal-600 bg-teal-50/40" : "border-slate-200 hover:bg-slate-50/70"
                          }`}
                          key={group.key}
                          onClick={() => toggleVendorNeededItemGroup(group)}
                          type="button"
                        >
                          <div className="flex items-start gap-3">
                            <span className={`mt-1 h-4 w-4 shrink-0 rounded border ${checked ? "border-teal-700 bg-teal-700" : "border-slate-300"}`} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-slate-950">
                                {group.itemName} <span className="text-xs font-normal text-slate-500">x {group.orderCount} phiếu</span>
                              </p>
                              <p className="mt-1 truncate text-xs text-slate-500">{group.vendorName}</p>
                              <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                                <div>
                                  <p className="font-semibold uppercase tracking-[0.12em] text-slate-400">Cần</p>
                                  <p className="font-semibold text-slate-950">{formatQty(group.totalRequestedQty)}</p>
                                </div>
                                <div>
                                  <p className="font-semibold uppercase tracking-[0.12em] text-slate-400">Đã giao</p>
                                  <p className="font-semibold text-slate-950">{formatQty(group.totalDeliveredQty)}</p>
                                </div>
                                <div>
                                  <p className="font-semibold uppercase tracking-[0.12em] text-slate-400">Còn</p>
                                  <p className="font-semibold text-teal-700">{formatQty(group.totalOutstandingQty)}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-3 pl-4">
                <div>
                  <p className="text-sm font-semibold text-slate-950">Chọn phiếu đặt cùng chứng từ NCC</p>
                </div>
                <div className="max-h-[320px] overflow-y-auto">
                  <table className="min-w-full table-fixed text-left text-sm">
                    <thead className={`${flatTableHeadClass} sticky top-0 z-10 bg-slate-100/95 backdrop-blur`}>
                      <tr>
                        <th className="w-[56px] px-4 py-3">Chọn</th>
                        <th className="w-[22%] px-4 py-3">Phiếu đặt</th>
                        <th className="w-[22%] px-4 py-3">NCC</th>
                        <th className="px-4 py-3">Vật tư cần giao</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleVendorDeliveryCandidateOrders.length === 0 ? (
                        <tr>
                          <td className="px-4 py-5 text-sm text-slate-500" colSpan={4}>
                            {runnerVendorId ? "Không có phiếu đặt nào còn chờ giao cho NCC này." : "Chọn NCC để lọc phiếu đặt còn chờ giao."}
                          </td>
                        </tr>
                      ) : (
                        visibleVendorDeliveryCandidateOrders.map((order) => {
                          const candidateLines = vendorDeliveryCandidateOrderLinesByOrderId.get(order.purchase_order_id) ?? [];
                          const orderedCandidateLines =
                            selectedVendorNeededItemKeys.length > 0
                              ? [
                                  ...candidateLines.filter((row) =>
                                    selectedVendorNeededItemKeySet.has(`${order.vendor_id ?? "__no_vendor__"}__${getRequisitionLineItemKey(row.line)}`),
                                  ),
                                  ...candidateLines.filter(
                                    (row) =>
                                      !selectedVendorNeededItemKeySet.has(`${order.vendor_id ?? "__no_vendor__"}__${getRequisitionLineItemKey(row.line)}`),
                                  ),
                                ]
                              : candidateLines;
                          const checked = selectedVendorDeliveryOrderIdSet.has(order.purchase_order_id);
                          const isExpanded = expandedVendorDeliveryCandidateOrderId === order.purchase_order_id;
                          return (
                            <Fragment key={order.purchase_order_id}>
                              <tr
                                className={`cursor-pointer border-t border-slate-200 transition ${checked ? "bg-teal-50/40" : "hover:bg-slate-50/70"}`}
                                onClick={() =>
                                  setExpandedVendorDeliveryCandidateOrderId((current) =>
                                    current === order.purchase_order_id ? "" : order.purchase_order_id,
                                  )
                                }
                              >
                                <td className="px-4 py-3">
                                  <input
                                    checked={checked}
                                    className="h-4 w-4 rounded border-slate-300 text-teal-700"
                                    onChange={() => toggleVendorDeliveryOrder(order.purchase_order_id)}
                                    onClick={(event) => event.stopPropagation()}
                                    type="checkbox"
                                  />
                                </td>
                                <td className="px-4 py-3 font-semibold text-slate-950">
                                  <span className="mr-2 text-slate-500">{isExpanded ? "▾" : "▸"}</span>
                                  {order.purchase_order_code}
                                </td>
                                <td className="px-4 py-3 text-slate-600">{vendorById.get(order.vendor_id ?? "")?.vendor_name ?? "Chưa chốt NCC"}</td>
                                <td className="px-4 py-3">
                                  <div className="flex max-h-[72px] flex-wrap gap-x-4 gap-y-1 overflow-y-auto pr-1">
                                    {orderedCandidateLines.map(({ item, line, outstandingQty }) => (
                                      <div className="max-w-full truncate text-sm text-slate-700" key={line.purchase_requisition_line_id}>
                                        {labelRequisitionLineItemName(line, item)} <span className="ml-2 font-medium text-slate-950">x {formatQty(outstandingQty)}</span>
                                      </div>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                              {isExpanded ? (
                                <tr className="border-t border-slate-100 bg-slate-50/50">
                                  <td className="px-4 py-3" colSpan={4}>
                                    <div className="ml-[72px] overflow-x-auto">
                                      <table className="min-w-full table-fixed text-left text-xs">
                                        <thead className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                                          <tr>
                                            <th className="px-3 py-2">Vật tư</th>
                                            <th className="w-[90px] px-3 py-2 text-right">Cần mua</th>
                                            <th className="w-[90px] px-3 py-2 text-right">Đã giao</th>
                                            <th className="w-[90px] px-3 py-2 text-right">Còn lại</th>
                                            <th className="w-[28%] px-3 py-2">Ghi chú</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {candidateLines.map(({ deliveredQty, item, line, outstandingQty, requestedQty }) => (
                                            <tr className="border-t border-slate-200" key={line.purchase_requisition_line_id}>
                                              <td className="px-3 py-2 font-medium text-slate-950">{labelRequisitionLineItemName(line, item)}</td>
                                              <td className="px-3 py-2 text-right text-slate-700">{formatQty(requestedQty)}</td>
                                              <td className="px-3 py-2 text-right text-slate-700">{formatQty(deliveredQty)}</td>
                                              <td className="px-3 py-2 text-right font-semibold text-slate-950">{formatQty(outstandingQty)}</td>
                                              <td className="px-3 py-2 text-slate-600">{line.notes || "-"}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </td>
                                </tr>
                              ) : null}
                            </Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              {selectedVendorDeliveryOrders.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 bg-teal-50/40 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-950">Đã chọn {selectedVendorDeliveryOrders.length} phiếu đặt</p>
                  </div>
                  <Button
                    onClick={() => deliveryDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    type="button"
                    variant="outline"
                  >
                    Nhập dòng giao
                  </Button>
                </div>
              ) : null}
            </div>
          ) : deliveryListMode === "ORDERS" ? (
            <>
          <div className="space-y-4 lg:hidden">
            <p className="text-sm font-semibold text-slate-950">Phiếu đặt</p>
            {visibleDeliveryOrders.length === 0 ? (
              <p className="text-sm text-slate-500">Chưa có phiếu đặt nào để đi mua.</p>
            ) : (
              <div className="max-h-[46vh] overflow-y-auto border-y border-slate-200">
                {visibleDeliveryOrders.map((row) => {
                    const isSelected = row.purchase_order_id === selectedOrderId;
                    const relatedReceipts = deliveryReceipts.filter((receipt) => receipt.purchase_order_id === row.purchase_order_id);
                    return (
                      <div className={`border-b border-slate-200 py-2 transition ${isSelected ? "bg-teal-50/20" : ""}`} key={row.purchase_order_id}>
                        <div className="flex items-start justify-between gap-3">
                          <button
                            className="min-w-0 flex-1 px-0 text-left"
                            onClick={() => {
                              const nextSelectedId = isSelected ? "" : row.purchase_order_id;
                              resetDeliveryComposer();
                              setSelectedOrderId(nextSelectedId);
                              setSelectedRequisitionId(nextSelectedId ? row.purchase_requisition_id ?? "" : "");
                              setSelectedDeliveryAggregateKey("");
                              setSelectedDeliveryReceiptId("");
                              setSelectedReceivingDeliveryReceiptId("");
                            }}
                            type="button"
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-sm text-slate-500">{isSelected ? "▾" : "▸"}</span>
                              <p className="text-[0.82rem] font-semibold leading-5 text-slate-950">{row.purchase_order_code}</p>
                            </div>
                            <p className="mt-0.5 truncate text-[0.8rem] text-slate-500">
                              {row.purchase_requisition_id
                                ? requisitions.find((req) => req.purchase_requisition_id === row.purchase_requisition_id)?.requisition_code ?? "Có đề xuất gốc"
                                : "Không gắn phiếu đề xuất"}
                            </p>
                            <div className="mt-1.5 flex items-center gap-2">
                              <StatusBadge tone="primary">{purchaseOrderStatusLabels[row.status]}</StatusBadge>
                              <span className="text-[0.8rem] text-slate-500">{relatedReceipts.length} phiếu giao</span>
                            </div>
                          </button>
                          <button
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-base font-medium text-slate-700 transition hover:border-teal-700 hover:text-teal-700"
                            onClick={() => openDeliveryComposerForOrder(row)}
                            type="button"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          <div className="hidden space-y-2 lg:block">
            <p className="text-sm font-semibold text-slate-950">Phiếu đặt</p>
            {visibleDeliveryOrders.length === 0 ? (
              <p className="text-sm text-slate-500">Chưa có phiếu đặt nào để đi mua.</p>
            ) : (
              <div className={flatSectionTableClass}>
                <div className="max-h-[396px] overflow-y-auto">
                  <table className="min-w-full table-fixed text-left text-sm">
                    <thead className={`${flatTableHeadClass} sticky top-0 z-10 bg-slate-100/95 backdrop-blur`}>
                      <tr>
                        <th className="w-[28%] px-4 py-3">Phiếu đặt</th>
                        <th className="w-[22%] px-4 py-3">Phiếu đề xuất</th>
                        <th className="w-[20%] px-4 py-3">Người đề xuất</th>
                        <th className="w-[180px] px-4 py-3">Trạng thái</th>
                        <th className="w-[72px] px-4 py-3 text-right">Tạo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleDeliveryOrders.map((row) => {
                          const isSelected = row.purchase_order_id === selectedOrderId;
                          const sourceRequisition = row.purchase_requisition_id ? requisitionById.get(row.purchase_requisition_id) ?? null : null;
                          const proposerName =
                            getUserDisplayName(sourceRequisition?.created_by) || getUserDisplayName(sourceRequisition?.submitted_by) || "-";
                          return (
                            <tr
                              className={`cursor-pointer border-t border-slate-200 transition ${isSelected ? "bg-teal-50/50" : "hover:bg-slate-50/60"}`}
                              key={row.purchase_order_id}
                              onClick={() => {
                                const nextSelectedId = isSelected ? "" : row.purchase_order_id;
                                resetDeliveryComposer();
                                setSelectedOrderId(nextSelectedId);
                                setSelectedRequisitionId(nextSelectedId ? row.purchase_requisition_id ?? "" : "");
                                setSelectedDeliveryAggregateKey("");
                                setSelectedDeliveryReceiptId("");
                                setSelectedReceivingDeliveryReceiptId("");
                                if (!isSelected) {
                                  queueMicrotask(() => {
                                    deliveryDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                                  });
                                }
                              }}
                            >
                              <td className="px-4 py-3 font-semibold text-slate-950">{row.purchase_order_code}</td>
                              <td className="px-4 py-3 text-slate-600">
                                {sourceRequisition?.requisition_code ?? "Không gắn phiếu đề xuất"}
                              </td>
                              <td className="px-4 py-3 text-slate-600">{proposerName}</td>
                              <td className="px-4 py-3">
                                <StatusBadge tone="primary">{purchaseOrderStatusLabels[row.status]}</StatusBadge>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-lg font-medium text-slate-700 transition hover:border-teal-700 hover:text-teal-700"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    openDeliveryComposerForOrder(row);
                                    queueMicrotask(() => {
                                      deliveryDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                                    });
                                  }}
                                  type="button"
                                >
                                  +
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
            </>
          ) : deliveryListMode === "AGGREGATED_ITEMS" ? (
            <>
              <div className="space-y-4 lg:hidden">
                <p className="text-sm font-semibold text-slate-950">Tổng hợp vật tư đặt</p>
                {sortedDeliveryAggregateGroups.length === 0 ? (
                  <p className="text-sm text-slate-500">Chưa có vật tư nào còn chờ runner đi mua.</p>
                ) : (
                  <div className="max-h-[46vh] overflow-y-auto border-y border-slate-200">
                    {sortedDeliveryAggregateGroups.map((group) => {
                      const isSelected = group.key === selectedDeliveryAggregateKey;
                      return (
                        <div className={`border-b border-slate-200 py-2 transition ${isSelected ? "bg-teal-50/20" : ""}`} key={group.key}>
                          <div className="flex items-start justify-between gap-3">
                            <button
                              className="min-w-0 flex-1 px-0 text-left"
                              onClick={() => {
                                const nextKey = isSelected ? "" : group.key;
                                resetDeliveryComposer();
                                setSelectedDeliveryAggregateKey(nextKey);
                                setSelectedOrderId("");
                                setSelectedRequisitionId("");
                              }}
                              type="button"
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-sm text-slate-500">{isSelected ? "▾" : "▸"}</span>
                                <p className="truncate text-[0.82rem] font-semibold leading-5 text-slate-950">{labelItem(group.item)}</p>
                              </div>
                              <p className="mt-0.5 truncate text-[0.8rem] text-slate-500">{group.requesterName || "Chưa rõ người đề xuất"}</p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[0.8rem] text-slate-500">
                                <span>Cần {formatQty(group.totalRequestedQty)}</span>
                                <span>Đã giao {formatQty(group.totalDeliveredQty)}</span>
                                <span>Còn {formatQty(group.totalOutstandingQty)}</span>
                              </div>
                            </button>
                            <button
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-base font-medium text-slate-700 transition hover:border-teal-700 hover:text-teal-700"
                              onClick={() => openDeliveryComposerForAggregate(group)}
                              type="button"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="hidden space-y-2 lg:block">
                <p className="text-sm font-semibold text-slate-950">Tổng hợp vật tư đặt</p>
                {sortedDeliveryAggregateGroups.length === 0 ? (
                  <p className="text-sm text-slate-500">Chưa có vật tư nào còn chờ runner đi mua.</p>
                ) : (
                  <div className={flatSectionTableClass}>
                    <div className="max-h-[396px] overflow-y-auto">
                      <table className="min-w-full table-fixed text-left text-sm">
                        <thead className={`${flatTableHeadClass} sticky top-0 z-10 bg-slate-100/95 backdrop-blur`}>
                          <tr>
                            <th className="w-[28%] px-4 py-3">Vật tư</th>
                            <th className="w-[18%] px-4 py-3">Người đề xuất</th>
                            <th className="w-[110px] px-4 py-3 text-right">Tổng cần</th>
                            <th className="w-[110px] px-4 py-3 text-right">Đã giao</th>
                            <th className="w-[110px] px-4 py-3 text-right">Còn lại</th>
                            <th className="w-[120px] px-4 py-3 text-right">Số đề xuất</th>
                            <th className="w-[72px] px-4 py-3 text-right">Tạo</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sortedDeliveryAggregateGroups.map((group) => {
                            const isSelected = group.key === selectedDeliveryAggregateKey;
                            return (
                              <tr
                                className={`cursor-pointer border-t border-slate-200 transition ${isSelected ? "bg-teal-50/50" : "hover:bg-slate-50/60"}`}
                                key={group.key}
                                onClick={() => {
                                  const nextKey = isSelected ? "" : group.key;
                                  resetDeliveryComposer();
                                  setSelectedDeliveryAggregateKey(nextKey);
                                  setSelectedOrderId("");
                                  setSelectedRequisitionId("");
                                  if (!isSelected) {
                                    queueMicrotask(() => {
                                      deliveryDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                                    });
                                  }
                                }}
                              >
                                <td className="px-4 py-3 font-semibold text-slate-950">{labelItem(group.item)}</td>
                                <td className="px-4 py-3 text-slate-600">{group.requesterName || "-"}</td>
                                <td className="px-4 py-3 text-right font-medium text-slate-700">{formatQty(group.totalRequestedQty)}</td>
                                <td className="px-4 py-3 text-right font-medium text-slate-700">{formatQty(group.totalDeliveredQty)}</td>
                                <td className="px-4 py-3 text-right font-semibold text-slate-950">{formatQty(group.totalOutstandingQty)}</td>
                                <td className="px-4 py-3 text-right text-slate-600">{group.requestCount}</td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-lg font-medium text-slate-700 transition hover:border-teal-700 hover:text-teal-700"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      openDeliveryComposerForAggregate(group);
                                      queueMicrotask(() => {
                                        deliveryDetailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                                      });
                                    }}
                                    type="button"
                                  >
                                    +
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : null}

          {deliveryListMode === "VENDOR_RECEIPT" && selectedVendorDeliveryOrders.length > 0 ? (
            <div className="space-y-5 border-t border-slate-200 pt-5" ref={deliveryDetailRef}>
              <div className="pl-4">
                <p className="text-base font-semibold text-slate-950">Tạo phiếu giao theo chứng từ NCC</p>
              </div>

              <div className="space-y-5">
                {selectedVendorDeliveryOrders.map((order) => {
                  const orderLines = vendorDeliveryOrderLines.filter((row) => row.order.purchase_order_id === order.purchase_order_id);
                  return (
                    <div className="space-y-3 pl-4" key={order.purchase_order_id}>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                        <div>
                          <p className="text-base font-semibold text-slate-950">{order.purchase_order_code}</p>
                        </div>
                        <StatusBadge tone="primary">{purchaseOrderStatusLabels[order.status]}</StatusBadge>
                      </div>
                      <div className="divide-y divide-slate-200">
                        {orderLines.map(({ deliveredQty, item, line, outstandingQty, requestedQty }) => {
                          const draft = resolvedVendorRunnerLineDrafts[line.purchase_requisition_line_id];
                          const lineTracking = line.tracking_mode_final ?? line.tracking_mode_suggested ?? deriveDefaultTracking(item);
                          const lineIdentityMode = resolveIdentityMode(lineTracking, item);
                          const directQty = Math.min(Math.max(Number(draft?.directQty ?? 0), 0), Math.max(Number(draft?.qtySent ?? 0), 0));
                          const warehouseQty = Math.max(Number(draft?.qtySent ?? 0) - directQty, 0);
                          const isExpanded = expandedRunnerComposerLineId === line.purchase_requisition_line_id;
                          return (
                            <div className="py-4 pl-7 pr-4 sm:pl-8" key={`${order.purchase_order_id}-${line.purchase_requisition_line_id}`}>
                              <button
                                className="w-full text-left"
                                onClick={() =>
                                  setExpandedRunnerComposerLineId((current) =>
                                    current === line.purchase_requisition_line_id ? "" : line.purchase_requisition_line_id,
                                  )
                                }
                                type="button"
                              >
                                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_120px_120px_120px] lg:items-start">
                                  <div className="min-w-0">
                                    <p className="truncate text-base font-semibold text-slate-950">{labelRequisitionLineItemName(line, item)}</p>
                                    <p className="mt-1 text-sm text-slate-500">{isExpanded ? "Thu gọn" : "Bấm để nhập SL giao"}</p>
                                  </div>
                                  <div className="grid grid-cols-3 gap-3 lg:contents">
                                  <div className="border-b border-slate-200 pb-2 text-center">
                                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Cần mua</p>
                                    <p className="mt-1 text-lg font-semibold text-slate-950">{formatQty(requestedQty)}</p>
                                  </div>
                                  <div className="border-b border-slate-200 pb-2 text-center">
                                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Đã giao</p>
                                    <p className="mt-1 text-lg font-semibold text-slate-950">{formatQty(deliveredQty)}</p>
                                  </div>
                                  <div className="border-b border-slate-200 pb-2 text-center">
                                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Còn lại</p>
                                    <p className="mt-1 text-lg font-semibold text-slate-950">{formatQty(outstandingQty)}</p>
                                  </div>
                                  </div>
                                </div>
                              </button>

                              {isExpanded ? (
                                <div className="mt-4 space-y-4">
                                  <div className="grid gap-3 md:grid-cols-[160px_180px_160px_minmax(0,1fr)]">
                                    <div className="grid grid-cols-3 gap-3 md:contents">
                                    <Field label="SL giao">
                                      <input
                                        className="h-11 w-full border-0 border-b border-slate-200 bg-transparent px-1 text-center text-base font-semibold text-slate-950 outline-none transition focus:border-teal-700"
                                        min="0"
                                        onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { qtySent: event.target.value })}
                                        step="0.0001"
                                        type="number"
                                        value={draft?.qtySent ?? ""}
                                      />
                                    </Field>
                                    <Field label="Trực tiếp">
                                      <input
                                        className="h-11 w-full border-0 border-b border-slate-200 bg-transparent px-1 text-center text-base font-semibold text-slate-950 outline-none transition focus:border-teal-700"
                                        min="0"
                                        onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { directQty: event.target.value })}
                                        step="0.0001"
                                        type="number"
                                        value={draft?.directQty ?? "0"}
                                      />
                                    </Field>
                                    <Field label="Về kho">
                                      <input className="h-11 w-full border-0 border-b border-slate-200 bg-transparent px-1 text-center text-base font-semibold text-slate-500 outline-none" readOnly value={formatQty(warehouseQty)} />
                                    </Field>
                                    </div>
                                    <Field label="Ghi chú dòng">
                                      <input
                                        className={controlClass}
                                        onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { note: event.target.value })}
                                        placeholder="Nếu dòng này mua thiếu, đổi mẫu, tạm bỏ..."
                                        value={draft?.note ?? ""}
                                      />
                                    </Field>
                                  </div>

                                  {directQty > 0 ? (
                                    <div className="space-y-3 border-t border-slate-200 pt-3">
                                      <Field label="Người nhận trực tiếp">
                                        <input
                                          className={flatControlClass}
                                          onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { receiverName: event.target.value })}
                                          placeholder="Ví dụ: Nguyễn Văn A"
                                          value={draft?.receiverName ?? ""}
                                        />
                                      </Field>
                                      {lineIdentityMode === "QR" || lineIdentityMode === "QR_AND_SERIAL" ? (
                                        <div className="space-y-3 border-t border-slate-200 pt-3">
                                          <div className="flex items-center justify-between gap-3">
                                            <div className="text-sm font-medium text-slate-900">
                                              Kích hoạt QR {draft?.activationRows?.length ?? 0}/{Math.trunc(directQty)}
                                            </div>
                                            <QrScannerButton
                                              buttonClassName="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                                              label={<ScanIcon />}
                                              onScan={(value) => activateRunnerDirectPoolQr(line, value)}
                                            />
                                          </div>
                                          {(draft?.activationRows?.length ?? 0) > 0 ? (
                                            <div className="space-y-2">
                                              {(draft?.activationRows ?? []).map((row) => (
                                                <div className="flex items-center justify-between gap-3 border-b border-slate-200 py-2" key={row.id}>
                                                  <div className="min-w-0">
                                                    <div className="truncate text-sm font-medium text-slate-950">{row.qr_code}</div>
                                                    {lineIdentityMode === "QR_AND_SERIAL" ? (
                                                      <div className="text-xs text-slate-500">{row.serial_no ? `Serial: ${row.serial_no}` : "Serial bổ sung sau"}</div>
                                                    ) : null}
                                                  </div>
                                                  <button
                                                    className="text-sm font-medium text-slate-500 hover:text-rose-600"
                                                    onClick={() => removeRunnerActivationRow(line.purchase_requisition_line_id, row.id)}
                                                    type="button"
                                                  >
                                                    Xóa
                                                  </button>
                                                </div>
                                              ))}
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : null}
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end border-t border-slate-200 pt-5">
                <Button className="h-12 px-5 text-base" disabled={isSaving || !fourAxisRuntimeReady} onClick={() => void createVendorDeliveryReceipts()} type="button">
                  {isSaving ? "Đang tạo phiếu..." : "Kiểm tra phiếu giao"}
                </Button>
              </div>
            </div>
          ) : null}

          {isVendorDeliveryConfirmOpen ? (
            <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/20 px-4 py-4 backdrop-blur-[1px] sm:px-6 sm:py-10">
              <div className="w-full max-w-3xl rounded-[28px] bg-white px-5 py-5 shadow-[0_30px_80px_rgba(15,23,42,0.16)] sm:px-7 sm:py-6">
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <p className="text-xl font-semibold text-slate-950">Xác nhận phiếu giao NCC</p>
                    <p className="mt-1 text-sm text-slate-500">{vendorById.get(runnerVendorId)?.vendor_name ?? "Chưa chọn NCC"}</p>
                  </div>
                  <button
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-lg text-slate-500 transition hover:border-slate-300 hover:text-slate-800"
                    onClick={() => setIsVendorDeliveryConfirmOpen(false)}
                    type="button"
                  >
                    ×
                  </button>
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-full table-fixed text-left text-sm">
                    <thead className={flatTableHeadClass}>
                      <tr>
                        <th className="px-4 py-3">Mặt hàng</th>
                        <th className="w-[140px] px-4 py-3 text-right">SL giao</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vendorDeliveryConfirmationRows.map((row) => (
                        <tr className="border-t border-slate-200" key={row.itemName}>
                          <td className="px-4 py-3 font-medium text-slate-950">{row.itemName}</td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-950">{formatQty(row.qty)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                  <Button disabled={isSaving} onClick={() => setIsVendorDeliveryConfirmOpen(false)} type="button" variant="outline">
                    Quay lại sửa
                  </Button>
                  <Button disabled={isSaving} onClick={() => void createVendorDeliveryReceipts(true)} type="button">
                    {isSaving ? "Đang tạo..." : "Xác nhận tạo phiếu"}
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {deliveryListMode === "VENDOR_RECEIPT" ? (
            <div className="space-y-5 border-t border-slate-200 pt-5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-950">Danh sách phiếu đã tạo</p>
                  </div>
                  {runnerVendorId ? (
                    <span className="text-xs font-medium text-slate-500">
                      Đang lọc theo {vendorById.get(runnerVendorId)?.vendor_name ?? "NCC đã chọn"}
                    </span>
                  ) : null}
                </div>
                {vendorDeliveryRecentReceipts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-5 text-sm text-slate-500">
                    Chưa có phiếu giao nào phù hợp. Sau khi tạo PDR thành công, phiếu sẽ hiện tại đây.
                  </div>
                ) : (
                  <div>
                    <div className="overflow-x-auto">
                      <table className="min-w-full table-fixed text-left text-sm">
                        <thead className={flatTableHeadClass}>
                          <tr>
                            <th className="w-[21%] px-4 py-3">Phiếu giao</th>
                            <th className="w-[18%] px-4 py-3">Phiếu đề xuất</th>
                            <th className="w-[24%] px-4 py-3">NCC</th>
                            <th className="w-[120px] px-4 py-3">Ngày tạo</th>
                            <th className="w-[130px] px-4 py-3">Trạng thái</th>
                            <th className="w-[92px] px-4 py-3 text-right">SL giao</th>
                            <th className="w-[92px] px-4 py-3 text-right">SL nhận</th>
                            <th className="w-[64px] px-4 py-3 text-right"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {vendorDeliveryRecentReceipts.map((receipt) => {
                            const receiptLines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
                            const receiptDocuments = deliveryReceiptDocumentsByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
                            const sentQty = receiptLines.reduce((total, line) => total + Number(line.qty_sent ?? 0), 0);
                            const receivedQty = receiptLines.reduce(
                              (total, line) => total + getDeliveryReceiptLineReceivedQty(line, directConfirmationRowsByDeliveryLineId),
                              0,
                            );
                            const isSelected = receipt.purchase_delivery_receipt_id === effectiveSelectedDeliveryReceiptIdForCurrentView;
                            return (
                              <tr
                                className={`cursor-pointer border-t border-slate-200 transition ${isSelected ? "bg-teal-50/50" : "hover:bg-slate-50/70"}`}
                                key={receipt.purchase_delivery_receipt_id}
                                onClick={() =>
                                  setSelectedDeliveryReceiptId((current) =>
                                    current === receipt.purchase_delivery_receipt_id ? "" : receipt.purchase_delivery_receipt_id,
                                  )
                                }
                              >
                                <td className="px-4 py-3 font-semibold text-slate-950">
                                  <span className="mr-2 text-slate-500">{isSelected ? "▾" : "▸"}</span>
                                  {receipt.delivery_receipt_code}
                                </td>
                                <td className="px-4 py-3 text-slate-600">
                                  {requisitionById.get(receipt.purchase_requisition_id)?.requisition_code ?? "-"}
                                </td>
                                <td className="px-4 py-3 text-slate-600">{vendorById.get(receipt.vendor_id ?? "")?.vendor_name ?? "Chưa chọn NCC"}</td>
                                <td className="px-4 py-3 text-slate-600">{formatOperationDate(receipt.created_at) || "-"}</td>
                                <td className="px-4 py-3">
                                  <StatusBadge tone="primary">{deliveryReceiptStatusLabels[receipt.status]}</StatusBadge>
                                </td>
                                <td className="px-4 py-3 text-right font-semibold text-slate-950">{formatQty(sentQty)}</td>
                                <td className="px-4 py-3 text-right text-slate-700">{formatQty(receivedQty)}</td>
                                <td className="px-4 py-3">
                                  <button
                                    aria-label={`Mở chứng từ ${receipt.delivery_receipt_code}`}
                                    className="ml-auto flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-teal-700 disabled:cursor-not-allowed disabled:opacity-30"
                                    disabled={receiptDocuments.length === 0}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      openDocumentPreview(
                                        receipt.delivery_receipt_code,
                                        buildPreviewItemsFromDeliveryDocuments(receiptDocuments),
                                      );
                                    }}
                                    type="button"
                                    title="Chứng từ"
                                  >
                                    <FileIcon />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {selectedDeliveryReceiptForCurrentView ? (
                <div className="space-y-3 border-t border-slate-200 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-950">{selectedDeliveryReceiptForCurrentView.delivery_receipt_code}</p>
                      <p className="text-sm text-slate-500">
                        {vendorById.get(selectedDeliveryReceiptForCurrentView.vendor_id ?? "")?.vendor_name ?? "Chưa chọn NCC"} ·{" "}
                        {selectedDeliveryReceiptDocumentsForCurrentView.length} file chứng từ
                      </p>
                    </div>
                    <StatusBadge tone="primary">{deliveryReceiptStatusLabels[selectedDeliveryReceiptForCurrentView.status]}</StatusBadge>
                  </div>
                  <div>
                    <div className="overflow-x-auto">
                      <table className="min-w-full table-fixed text-left text-sm">
                        <thead className={flatTableHeadClass}>
                          <tr>
                            <th className="px-4 py-3">Vật tư</th>
                            <th className="w-[18%] px-4 py-3">Hình thức giao</th>
                            <th className="w-[92px] px-4 py-3 text-right">SL giao</th>
                            <th className="w-[92px] px-4 py-3 text-right">SL nhận</th>
                            <th className="w-[24%] px-4 py-3">Ghi chú</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedDeliveryReceiptLinesForCurrentView.map((line) => (
                            <tr className="border-t border-slate-200" key={line.purchase_delivery_receipt_line_id}>
                              <td className="px-4 py-3 font-medium text-slate-950">{labelItem(line.item_id ? itemById.get(line.item_id) ?? null : null)}</td>
                              <td className="px-4 py-3 text-slate-700">{deliveryModeLabels[line.delivery_mode ?? selectedDeliveryReceiptForCurrentView.delivery_mode]}</td>
                              <td className="px-4 py-3 text-right font-semibold text-slate-950">{formatQty(line.qty_sent)}</td>
                              <td className="px-4 py-3 text-right text-slate-700">{formatQty(getDeliveryReceiptLineReceivedQty(line, directConfirmationRowsByDeliveryLineId))}</td>
                              <td className="px-4 py-3 text-slate-600">{formatDeliveryReceiptLineNote(line.note)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  {selectedDeliveryReceiptDocumentsForCurrentView.length > 0 ? (
                    <button
                      className="flex w-full items-center justify-between gap-4 bg-slate-50/60 px-4 py-4 text-left transition hover:bg-slate-50"
                      onClick={() =>
                        openDocumentPreview(
                          selectedDeliveryReceiptForCurrentView.delivery_receipt_code,
                          buildPreviewItemsFromDeliveryDocuments(selectedDeliveryReceiptDocumentsForCurrentView),
                        )
                      }
                      type="button"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-950">{selectedDeliveryReceiptDocumentsForCurrentView.length} file chứng từ đã scan</p>
                      </div>
                      <span className="text-sm font-medium text-teal-700">Xem chứng từ</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {(deliveryListMode === "ORDERS" && selectedDeliveryOrder && selectedDeliveryRequisition) || (deliveryListMode === "AGGREGATED_ITEMS" && selectedDeliveryAggregate) ? (
            <div className="space-y-5 border-t border-slate-200 pt-5" ref={deliveryDetailRef}>
              {isDeliveryComposerOpen ? (
                <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/20 px-4 py-4 backdrop-blur-[1px] sm:px-6 sm:py-10">
                  <div className="max-h-[calc(100vh-2rem)] w-full max-w-[1180px] overflow-y-auto rounded-[28px] bg-white px-4 py-4 shadow-[0_30px_80px_rgba(15,23,42,0.16)] sm:max-h-[calc(100vh-5rem)] sm:rounded-[32px] sm:px-8 sm:py-7">
                    <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                      <div>
                        <p className="text-[1.02rem] font-semibold tracking-tight text-slate-950 sm:text-2xl">Tạo phiếu giao hàng</p>
                        <p className="mt-1 text-[0.8rem] text-slate-500 sm:text-sm">
                          {deliveryListMode === "AGGREGATED_ITEMS" && selectedDeliveryAggregate
                            ? `${labelItem(selectedDeliveryAggregate.item)} · ${selectedDeliveryAggregate.requesterName || "Chưa rõ người đề xuất"}`
                            : selectedDeliveryRequisition?.requisition_code ?? ""}
                        </p>
                      </div>
                      <button
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-lg text-slate-500 transition hover:border-slate-300 hover:text-slate-800 sm:h-10 sm:w-10 sm:text-xl"
                        onClick={resetDeliveryComposer}
                        type="button"
                      >
                        ×
                      </button>
                    </div>

                    <div className="mt-4 space-y-5">
                      {errorMessage ? <Notice message={errorMessage} tone="error" /> : null}
                      {successMessage ? <Notice message={successMessage} tone="success" /> : null}

                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="NCC">
                          <Select className={flatControlClass} onChange={setRunnerVendorId} options={vendorOptions} value={runnerVendorId} />
                        </Field>
                        <Field label="Ghi chú phiếu giao">
                          <input className={flatControlClass} onChange={(event) => setRunnerNotes(event.target.value)} value={runnerNotes} />
                        </Field>
                      </div>

                      <div className="space-y-3 border-t border-slate-200 pt-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-950">Bộ chứng từ mua hàng</p>
                            <p className="mt-1 text-xs text-slate-500">Có thể chụp nhiều ảnh hoặc tải nhiều file cho cùng một phiếu giao. Ngoài danh sách chỉ hiện dạng file/thumbnail gọn, bấm vào mới mở lớn.</p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              onClick={() => {
                                setRunnerDocumentReplaceTargetId("");
                                void openRunnerCameraCapture();
                              }}
                              type="button"
                              variant="outline"
                            >
                              {runnerDocumentDrafts.length > 0 ? "Chụp thêm" : "Chụp chứng từ"}
                            </Button>
                            <Button
                              onClick={() => {
                                setRunnerDocumentReplaceTargetId("");
                                runnerUploadInputRef.current?.click();
                              }}
                              type="button"
                              variant="outline"
                            >
                              {runnerDocumentDrafts.length > 0 ? "Tải thêm" : "Tải file"}
                            </Button>
                          </div>
                        </div>
                        <input
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={handleRunnerScanInputChange}
                          ref={runnerScanInputRef}
                          type="file"
                        />
                        <input
                          accept="image/*,application/pdf"
                          className="hidden"
                          multiple
                          onChange={handleRunnerUploadInputChange}
                          ref={runnerUploadInputRef}
                          type="file"
                        />
                        {runnerDocumentDrafts.length > 0 ? (
                          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50 px-4 py-4">
                            <button
                              className="flex w-full items-center justify-between gap-4 text-left"
                              onClick={() =>
                                openDocumentPreview(
                                  "Bộ chứng từ mua hàng",
                                  buildPreviewItemsFromRunnerDrafts(runnerDocumentDrafts),
                                )
                              }
                              type="button"
                            >
                              <div>
                                <p className="text-sm font-semibold text-slate-950">{runnerDocumentDrafts.length} file chứng từ</p>
                                <p className="mt-1 text-xs text-slate-500">Bấm để xem dạng tài liệu, lật từng ảnh/file.</p>
                              </div>
                              <span className="text-sm font-medium text-teal-700">Xem preview</span>
                            </button>
                            <div className="flex gap-2 overflow-x-auto pb-1">
                              {runnerDocumentDrafts.map((draft) => (
                                <div className="w-[74px] shrink-0" key={draft.id}>
                                  <button
                                    className="group w-full text-left"
                                    onClick={() =>
                                      openDocumentPreview(
                                        "Bộ chứng từ mua hàng",
                                        buildPreviewItemsFromRunnerDrafts(runnerDocumentDrafts),
                                        draft.id,
                                      )
                                    }
                                    type="button"
                                  >
                                    {draft.is_image ? (
                                      <Image
                                        alt={draft.file_name}
                                        className="h-[74px] w-[74px] rounded-2xl border border-slate-200 object-cover"
                                        height={74}
                                        src={draft.preview_url}
                                        unoptimized
                                        width={74}
                                      />
                                    ) : (
                                      <div className="flex h-[74px] w-[74px] items-center justify-center rounded-2xl border border-slate-200 bg-white text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                                        PDF
                                      </div>
                                    )}
                                  </button>
                                  <div className="mt-1 space-y-1">
                                    <p className="truncate text-[11px] text-slate-500">{draft.file_name}</p>
                                    <div className="flex items-center justify-between gap-2">
                                      {draft.is_image ? (
                                        <button
                                          className="shrink-0 text-[11px] font-medium text-slate-500 hover:text-teal-700"
                                          onClick={() => void retakeRunnerDocumentDraft(draft.id)}
                                          type="button"
                                        >
                                          Chụp lại
                                        </button>
                                      ) : (
                                        <span />
                                      )}
                                      <button
                                        className="shrink-0 text-[11px] font-medium text-slate-400 hover:text-rose-600"
                                        onClick={() => removeRunnerDocumentDraft(draft.id)}
                                        type="button"
                                      >
                                        Xóa
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-4 text-sm text-slate-500">
                            Chưa có chứng từ nào được thêm. Có thể chụp nhiều ảnh liên tiếp cho cùng một phiếu giao.
                          </div>
                        )}
                      </div>

                      <div className="hidden space-y-0 border-y border-slate-200 lg:block">
                        {deliveryListMode === "AGGREGATED_ITEMS" && selectedDeliveryAggregate ? (
                          (() => {
                            const draft = resolvedAggregateRunnerDrafts[selectedDeliveryAggregate.key];
                            const directQty = Math.min(Math.max(Number(draft?.directQty ?? 0), 0), Math.max(Number(draft?.qtySent ?? 0), 0));
                            const warehouseQty = Math.max(Number(draft?.qtySent ?? 0) - directQty, 0);
                            const identityMode = resolveIdentityMode(selectedDeliveryAggregate.trackingMode, selectedDeliveryAggregate.item);
                            return (
                              <div className="px-2 py-5">
                                <div className="space-y-4">
                                  <div className="grid gap-4 md:grid-cols-[minmax(0,1.35fr)_132px_132px_132px] md:items-end">
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                        <p className="text-[1rem] font-medium text-slate-950">{labelItem(selectedDeliveryAggregate.item)}</p>
                                        <span className="text-sm text-slate-500">{selectedDeliveryAggregate.requesterName || "Chưa rõ người đề xuất"}</span>
                                      </div>
                                      <p className="mt-1 text-sm text-slate-500">{selectedDeliveryAggregate.requestCount} đề xuất liên quan</p>
                                    </div>
                                    <div className="border-b border-slate-200 px-3 py-2 text-center">
                                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Cần mua</p>
                                      <p className="mt-1 text-base font-semibold text-slate-950">{formatQty(selectedDeliveryAggregate.totalRequestedQty)}</p>
                                    </div>
                                    <div className="border-b border-slate-200 px-3 py-2 text-center">
                                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Đã giao</p>
                                      <p className="mt-1 text-base font-semibold text-slate-950">{formatQty(selectedDeliveryAggregate.totalDeliveredQty)}</p>
                                    </div>
                                    <div className="border-b border-slate-200 px-3 py-2 text-center">
                                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Còn lại</p>
                                      <p className="mt-1 text-base font-semibold text-slate-950">{formatQty(selectedDeliveryAggregate.totalOutstandingQty)}</p>
                                    </div>
                                  </div>

                                  <div className="grid gap-3 md:grid-cols-[124px_152px_152px_minmax(260px,1fr)]">
                                    <Field label="SL giao">
                                      <input
                                        className={`${controlClass} text-center text-lg font-bold`}
                                        min="0"
                                        onChange={(event) => updateRunnerLineDraft(selectedDeliveryAggregate.key, { qtySent: event.target.value })}
                                        step="0.0001"
                                        type="number"
                                        value={draft?.qtySent ?? ""}
                                      />
                                    </Field>
                                    <Field label="SL giao trực tiếp">
                                      <input
                                        className={`${controlClass} text-center text-lg font-semibold`}
                                        min="0"
                                        onChange={(event) => updateRunnerLineDraft(selectedDeliveryAggregate.key, { directQty: event.target.value })}
                                        step="0.0001"
                                        type="number"
                                        value={draft?.directQty ?? "0"}
                                      />
                                    </Field>
                                    <Field label="Về kho">
                                      <input className={`${controlClass} bg-slate-50 text-center text-lg font-semibold text-slate-700`} readOnly value={formatQty(warehouseQty)} />
                                    </Field>
                                    <Field label="Ghi chú dòng">
                                      <input
                                        className={controlClass}
                                        onChange={(event) => updateRunnerLineDraft(selectedDeliveryAggregate.key, { note: event.target.value })}
                                        placeholder="Nếu dòng này mua thiếu, đổi mẫu, tạm bỏ..."
                                        value={draft?.note ?? ""}
                                      />
                                    </Field>
                                  </div>

                                  {directQty > 0 ? (
                                    <div className="space-y-3 border-t border-slate-200 pt-4">
                                      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(240px,0.8fr)]">
                                        <Field label="Người nhận trực tiếp">
                                          <input
                                            className={flatControlClass}
                                            onChange={(event) => updateRunnerLineDraft(selectedDeliveryAggregate.key, { receiverName: event.target.value })}
                                            placeholder="Ví dụ: Nguyễn Văn A"
                                            value={draft?.receiverName ?? ""}
                                          />
                                        </Field>
                                        <div className="border-b border-slate-200 px-0 py-3 text-sm text-slate-600">
                                          Hệ thống sẽ tự phân bổ số giao xuống từng đề xuất con của cùng mặt hàng này.
                                        </div>
                                      </div>
                                      {identityMode === "QR" || identityMode === "QR_AND_SERIAL" ? (
                                        <div className="space-y-3 border-t border-slate-200 pt-4">
                                          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                                            <div>
                                              <p className="text-sm font-semibold text-slate-950">Kích hoạt tem QR giao trực tiếp</p>
                                              <p className="mt-1 text-sm text-slate-500">
                                                {identityMode === "QR_AND_SERIAL"
                                                  ? "Runner dán và quét tem QR từng món. Serial có thể để thủ kho bổ sung sau."
                                                  : "Runner dán và quét tem QR từng món ngay tại lúc tạo phiếu giao."}
                                              </p>
                                            </div>
                                            <div className="flex items-center gap-3">
                                              <div className="text-sm font-semibold text-slate-700">
                                                Đã kích hoạt {draft?.activationRows?.length ?? 0}/{Math.trunc(directQty)}
                                              </div>
                                              <QrScannerButton
                                                buttonClassName="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                                                label={<ScanIcon />}
                                                onScan={(value) => activateRunnerDirectPoolQrForAggregate(selectedDeliveryAggregate, value)}
                                              />
                                            </div>
                                          </div>
                                          {(draft?.activationRows?.length ?? 0) > 0 ? (
                                            <div className="grid gap-2 sm:grid-cols-2">
                                              {(draft?.activationRows ?? []).map((row) => (
                                                <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-0 py-3" key={row.id}>
                                                  <div className="min-w-0">
                                                    <div className="truncate text-sm font-semibold text-slate-950">{row.qr_code}</div>
                                                    {identityMode === "QR_AND_SERIAL" ? (
                                                      <div className="text-xs text-slate-500">{row.serial_no ? `Serial: ${row.serial_no}` : "Serial bổ sung sau"}</div>
                                                    ) : null}
                                                  </div>
                                                  <button
                                                    className="text-sm font-medium text-slate-500 hover:text-rose-600"
                                                    onClick={() => removeRunnerActivationRow(selectedDeliveryAggregate.key, row.id)}
                                                    type="button"
                                                  >
                                                    Xóa
                                                  </button>
                                                </div>
                                              ))}
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : null}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })()
                        ) : selectedDeliveryRequisitionLines.length === 0 ? (
                          <p className="px-4 py-5 text-sm text-slate-500">Chưa có dòng đề xuất.</p>
                        ) : (
                          selectedDeliveryRequisitionLines.map((line, index) => {
                    const draft = resolvedRunnerLineDrafts[line.purchase_requisition_line_id];
                    const deliveredQty = Number(deliverySentByRequisitionLineId.get(line.purchase_requisition_line_id) ?? 0);
                    const remainingQty = Math.max(Number(line.requested_qty ?? 0) - deliveredQty, 0);
                    const lineItem = line.item_id ? itemById.get(line.item_id) ?? null : null;
                    const lineNature =
                      resolvedLineFlowDrafts[line.purchase_requisition_line_id]?.nature ??
                      line.purchase_nature_final ??
                      line.purchase_nature_suggested ??
                      deriveDefaultNature(lineItem);
                    const lineTracking =
                      resolvedLineFlowDrafts[line.purchase_requisition_line_id]?.tracking ??
                      line.tracking_mode_final ??
                      line.tracking_mode_suggested ??
                      deriveDefaultTracking(lineItem);
                    const lineIdentityMode = resolveIdentityMode(lineTracking, lineItem);
                    const directQty = Math.min(Math.max(Number(draft?.directQty ?? 0), 0), Math.max(Number(draft?.qtySent ?? 0), 0));
                    const warehouseQty = Math.max(Number(draft?.qtySent ?? 0) - directQty, 0);
                    return (
                      <div className={`${index === 0 ? "" : "border-t border-slate-200"} px-2 py-5`} key={line.purchase_requisition_line_id}>
                        <div className="space-y-4">
                          <div className="grid gap-4 md:grid-cols-[minmax(0,1.2fr)_132px_132px_132px] md:items-end">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                <p className="text-[1rem] font-medium text-slate-950">
                                  {labelRequisitionLineItem(line, line.item_id ? itemById.get(line.item_id) ?? null : null)}
                                </p>
                                <span className="text-sm text-slate-500">{purchaseNatureLabels[lineNature]}</span>
                              </div>
                            </div>
                            <div className="border-b border-slate-200 px-3 py-2 text-center">
                              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Cần mua</p>
                              <p className="mt-1 text-base font-semibold text-slate-950">{formatQty(line.requested_qty)}</p>
                            </div>
                            <div className="border-b border-slate-200 px-3 py-2 text-center">
                              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Đã giao</p>
                              <p className="mt-1 text-base font-semibold text-slate-950">{formatQty(deliveredQty)}</p>
                            </div>
                            <div className="border-b border-slate-200 px-3 py-2 text-center">
                              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Còn lại</p>
                              <p className="mt-1 text-base font-semibold text-slate-950">{formatQty(remainingQty)}</p>
                            </div>
                          </div>

                          <div className="grid gap-3 md:grid-cols-[124px_152px_152px_minmax(260px,1fr)]">
                            <Field label="SL giao">
                              <input
                                className={`${controlClass} text-center text-lg font-bold`}
                                min="0"
                                onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { qtySent: event.target.value })}
                                step="0.0001"
                                type="number"
                                value={draft?.qtySent ?? ""}
                              />
                            </Field>
                            <Field label="SL giao trực tiếp">
                              <input
                                className={`${controlClass} text-center text-lg font-semibold`}
                                min="0"
                                onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { directQty: event.target.value })}
                                step="0.0001"
                                type="number"
                                value={draft?.directQty ?? "0"}
                              />
                            </Field>
                            <Field label="Về kho">
                              <input className={`${controlClass} bg-slate-50 text-center text-lg font-semibold text-slate-700`} readOnly value={formatQty(warehouseQty)} />
                            </Field>
                            <Field label="Ghi chú dòng">
                              <input
                                className={controlClass}
                                onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { note: event.target.value })}
                                placeholder="Nếu dòng này mua thiếu, đổi mẫu, tạm bỏ..."
                                value={draft?.note ?? ""}
                              />
                            </Field>
                          </div>

                          {directQty > 0 ? (
                            <div className="space-y-3 border-t border-slate-200 pt-4">
                              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(240px,0.8fr)]">
                                <Field label="Người nhận trực tiếp">
                                  <input
                                    className={flatControlClass}
                                    onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { receiverName: event.target.value })}
                                    placeholder="Ví dụ: Nguyễn Văn A"
                                    value={draft?.receiverName ?? ""}
                                  />
                                </Field>
                                <div className="border-b border-slate-200 px-0 py-3 text-sm text-slate-600">
                                  Runner chỉ cần ghi đúng người nhận và số giao trực tiếp. Thủ kho sẽ xác nhận tiếp dùng luôn hay cho mượn ở bước nhận hàng.
                                </div>
                              </div>
                              {lineIdentityMode === "QR" || lineIdentityMode === "QR_AND_SERIAL" ? (
                                <div className="space-y-3 border-t border-slate-200 pt-4">
                                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                                    <div>
                                      <p className="text-sm font-semibold text-slate-950">Kích hoạt tem QR giao trực tiếp</p>
                                      <p className="mt-1 text-sm text-slate-500">
                                        {lineIdentityMode === "QR_AND_SERIAL"
                                          ? "Runner dán và quét tem QR từng món. Serial có thể để thủ kho bổ sung sau."
                                          : "Runner dán và quét tem QR từng món ngay tại lúc tạo phiếu giao."}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-3">
                                      <div className="text-sm font-semibold text-slate-700">
                                        Đã kích hoạt {draft?.activationRows?.length ?? 0}/{Math.trunc(directQty)}
                                      </div>
                                      <QrScannerButton
                                        buttonClassName="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                                        label={<ScanIcon />}
                                        onScan={(value) => activateRunnerDirectPoolQr(line, value)}
                                      />
                                    </div>
                                  </div>
                                  {(draft?.activationRows?.length ?? 0) > 0 ? (
                                    <div className="grid gap-2 sm:grid-cols-2">
                                      {(draft?.activationRows ?? []).map((row) => (
                                        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-0 py-3" key={row.id}>
                                          <div className="min-w-0">
                                            <div className="truncate text-sm font-semibold text-slate-950">{row.qr_code}</div>
                                            {lineIdentityMode === "QR_AND_SERIAL" ? (
                                              <div className="text-xs text-slate-500">{row.serial_no ? `Serial: ${row.serial_no}` : "Serial bổ sung sau"}</div>
                                            ) : null}
                                          </div>
                                          <button
                                            className="text-sm font-medium text-slate-500 hover:text-rose-600"
                                            onClick={() => removeRunnerActivationRow(line.purchase_requisition_line_id, row.id)}
                                            type="button"
                                          >
                                            Xóa
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                            null
                                  )}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                          })
                        )}
                      </div>

                      <div className="space-y-1 lg:hidden">
                        {deliveryListMode === "AGGREGATED_ITEMS" && selectedDeliveryAggregate ? (
                          (() => {
                            const draft = resolvedAggregateRunnerDrafts[selectedDeliveryAggregate.key];
                            const directQty = Math.min(Math.max(Number(draft?.directQty ?? 0), 0), Math.max(Number(draft?.qtySent ?? 0), 0));
                            const warehouseQty = Math.max(Number(draft?.qtySent ?? 0) - directQty, 0);
                            const identityMode = resolveIdentityMode(selectedDeliveryAggregate.trackingMode, selectedDeliveryAggregate.item);
                            return (
                              <div className="border-b border-slate-200 pb-2">
                                <div className="flex items-start gap-2">
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-[0.88rem] font-semibold tracking-tight text-slate-950">{labelItem(selectedDeliveryAggregate.item)}</p>
                                    <p className="mt-1 text-[0.78rem] text-slate-500">{selectedDeliveryAggregate.requesterName || "Chưa rõ người đề xuất"}</p>
                                    <div className="mt-2 grid grid-cols-3 gap-2">
                                      <div className="border-b border-slate-200 pb-1 text-center">
                                        <p className="text-[8px] font-semibold uppercase tracking-[0.08em] text-slate-500">Cần mua</p>
                                        <p className="mt-0.5 text-[0.88rem] font-semibold text-slate-900">{formatQty(selectedDeliveryAggregate.totalRequestedQty)}</p>
                                      </div>
                                      <div className="border-b border-slate-200 pb-1 text-center">
                                        <p className="text-[8px] font-semibold uppercase tracking-[0.08em] text-slate-500">Đã giao</p>
                                        <p className="mt-0.5 text-[0.88rem] font-semibold text-slate-900">{formatQty(selectedDeliveryAggregate.totalDeliveredQty)}</p>
                                      </div>
                                      <div className="border-b border-slate-200 pb-1 text-center">
                                        <p className="text-[8px] font-semibold uppercase tracking-[0.08em] text-slate-500">Còn lại</p>
                                        <p className="mt-0.5 text-[0.88rem] font-semibold text-slate-900">{formatQty(selectedDeliveryAggregate.totalOutstandingQty)}</p>
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                <div className="mt-2 space-y-3">
                                  <div className="grid grid-cols-3 gap-2">
                                    <Field label="SL giao">
                                      <input
                                        className={`${controlClass} h-11 text-center text-sm font-medium`}
                                        min="0"
                                        onChange={(event) => updateRunnerLineDraft(selectedDeliveryAggregate.key, { qtySent: event.target.value })}
                                        step="0.0001"
                                        type="number"
                                        value={draft?.qtySent ?? ""}
                                      />
                                    </Field>
                                    <Field label="Trực tiếp">
                                      <input
                                        className={`${controlClass} h-11 text-center text-sm font-medium`}
                                        min="0"
                                        onChange={(event) => updateRunnerLineDraft(selectedDeliveryAggregate.key, { directQty: event.target.value })}
                                        step="0.0001"
                                        type="number"
                                        value={draft?.directQty ?? "0"}
                                      />
                                    </Field>
                                    <Field label="Về kho">
                                      <input className={`${controlClass} h-11 bg-slate-50 text-center text-sm font-medium text-slate-700`} readOnly value={formatQty(warehouseQty)} />
                                    </Field>
                                  </div>

                                  <Field label="Ghi chú dòng">
                                    <input
                                      className={controlClass}
                                      onChange={(event) => updateRunnerLineDraft(selectedDeliveryAggregate.key, { note: event.target.value })}
                                      placeholder="Nếu dòng này mua thiếu, đổi mẫu..."
                                      value={draft?.note ?? ""}
                                    />
                                  </Field>

                                  {directQty > 0 ? (
                                    <div className="space-y-3 border-t border-slate-200 pt-3">
                                      <Field label="Người nhận trực tiếp">
                                        <input
                                          className={flatControlClass}
                                          onChange={(event) => updateRunnerLineDraft(selectedDeliveryAggregate.key, { receiverName: event.target.value })}
                                          placeholder="Ví dụ: Nguyễn Văn A"
                                          value={draft?.receiverName ?? ""}
                                        />
                                      </Field>
                                      {identityMode === "QR" || identityMode === "QR_AND_SERIAL" ? (
                                        <div className="space-y-3 border-t border-slate-200 pt-3">
                                          <div className="flex items-center justify-between gap-3">
                                            <div className="text-sm font-medium text-slate-900">
                                              Kích hoạt QR {draft?.activationRows?.length ?? 0}/{Math.trunc(directQty)}
                                            </div>
                                            <QrScannerButton
                                              buttonClassName="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                                              label={<ScanIcon />}
                                              onScan={(value) => activateRunnerDirectPoolQrForAggregate(selectedDeliveryAggregate, value)}
                                            />
                                          </div>
                                          {(draft?.activationRows?.length ?? 0) > 0 ? (
                                            <div className="space-y-2">
                                              {(draft?.activationRows ?? []).map((row) => (
                                                <div className="flex items-center justify-between gap-3 border-b border-slate-200 py-2" key={row.id}>
                                                  <div className="min-w-0">
                                                    <div className="truncate text-sm font-medium text-slate-950">{row.qr_code}</div>
                                                    {identityMode === "QR_AND_SERIAL" ? (
                                                      <div className="text-xs text-slate-500">{row.serial_no ? `Serial: ${row.serial_no}` : "Serial bổ sung sau"}</div>
                                                    ) : null}
                                                  </div>
                                                  <button
                                                    className="text-sm font-medium text-slate-500 hover:text-rose-600"
                                                    onClick={() => removeRunnerActivationRow(selectedDeliveryAggregate.key, row.id)}
                                                    type="button"
                                                  >
                                                    Xóa
                                                  </button>
                                                </div>
                                              ))}
                                            </div>
                                          ) : null}
                                        </div>
                                      ) : null}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })()
                        ) : selectedDeliveryRequisitionLines.length === 0 ? (
                          <p className="px-0 py-2 text-sm text-slate-500">Chưa có dòng đề xuất.</p>
                        ) : (
                          selectedDeliveryRequisitionLines.map((line) => {
                            const draft = resolvedRunnerLineDrafts[line.purchase_requisition_line_id];
                            const deliveredQty = Number(deliverySentByRequisitionLineId.get(line.purchase_requisition_line_id) ?? 0);
                            const remainingQty = Math.max(Number(line.requested_qty ?? 0) - deliveredQty, 0);
                            const lineItem = line.item_id ? itemById.get(line.item_id) ?? null : null;
                            const lineTracking =
                              resolvedLineFlowDrafts[line.purchase_requisition_line_id]?.tracking ??
                              line.tracking_mode_final ??
                              line.tracking_mode_suggested ??
                              deriveDefaultTracking(lineItem);
                            const lineIdentityMode = resolveIdentityMode(lineTracking, lineItem);
                            const directQty = Math.min(Math.max(Number(draft?.directQty ?? 0), 0), Math.max(Number(draft?.qtySent ?? 0), 0));
                            const warehouseQty = Math.max(Number(draft?.qtySent ?? 0) - directQty, 0);
                            const isExpanded = expandedRunnerComposerLineId === line.purchase_requisition_line_id;
                            return (
                              <div className="border-b border-slate-200 pb-2" key={line.purchase_requisition_line_id}>
                                <button
                                  className="w-full text-left"
                                  onClick={() =>
                                    setExpandedRunnerComposerLineId((current) =>
                                      current === line.purchase_requisition_line_id ? "" : line.purchase_requisition_line_id,
                                    )
                                  }
                                  type="button"
                                >
                                  <div className="flex items-start gap-2">
                                    <span className="mt-0.5 text-sm text-slate-500">{isExpanded ? "▾" : "▸"}</span>
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-[0.88rem] font-semibold tracking-tight text-slate-950">
                                        {labelRequisitionLineItem(line, line.item_id ? itemById.get(line.item_id) ?? null : null)}
                                      </p>
                                      <div className="mt-2 grid grid-cols-3 gap-2">
                                        <div className="border-b border-slate-200 pb-1 text-center">
                                          <p className="text-[8px] font-semibold uppercase tracking-[0.08em] text-slate-500">Cần mua</p>
                                          <p className="mt-0.5 text-[0.88rem] font-semibold text-slate-900">{formatQty(line.requested_qty)}</p>
                                        </div>
                                        <div className="border-b border-slate-200 pb-1 text-center">
                                          <p className="text-[8px] font-semibold uppercase tracking-[0.08em] text-slate-500">Đã giao</p>
                                          <p className="mt-0.5 text-[0.88rem] font-semibold text-slate-900">{formatQty(deliveredQty)}</p>
                                        </div>
                                        <div className="border-b border-slate-200 pb-1 text-center">
                                          <p className="text-[8px] font-semibold uppercase tracking-[0.08em] text-slate-500">Còn lại</p>
                                          <p className="mt-0.5 text-[0.88rem] font-semibold text-slate-900">{formatQty(remainingQty)}</p>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </button>

                                {isExpanded ? (
                                  <div className="mt-2 space-y-3">
                                    <div className="grid grid-cols-3 gap-2">
                                      <Field label="SL giao">
                                        <input
                                          className={`${controlClass} h-11 text-center text-sm font-medium`}
                                          min="0"
                                          onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { qtySent: event.target.value })}
                                          step="0.0001"
                                          type="number"
                                          value={draft?.qtySent ?? ""}
                                        />
                                      </Field>
                                      <Field label="Trực tiếp">
                                        <input
                                          className={`${controlClass} h-11 text-center text-sm font-medium`}
                                          min="0"
                                          onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { directQty: event.target.value })}
                                          step="0.0001"
                                          type="number"
                                          value={draft?.directQty ?? "0"}
                                        />
                                      </Field>
                                      <Field label="Về kho">
                                        <input className={`${controlClass} h-11 bg-slate-50 text-center text-sm font-medium text-slate-700`} readOnly value={formatQty(warehouseQty)} />
                                      </Field>
                                    </div>

                                    <Field label="Ghi chú dòng">
                                      <input
                                        className={controlClass}
                                        onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { note: event.target.value })}
                                        placeholder="Nếu dòng này mua thiếu, đổi mẫu..."
                                        value={draft?.note ?? ""}
                                      />
                                    </Field>

                                    {directQty > 0 ? (
                                      <div className="space-y-3 border-t border-slate-200 pt-3">
                                        <Field label="Người nhận trực tiếp">
                                          <input
                                            className={flatControlClass}
                                            onChange={(event) => updateRunnerLineDraft(line.purchase_requisition_line_id, { receiverName: event.target.value })}
                                            placeholder="Ví dụ: Nguyễn Văn A"
                                            value={draft?.receiverName ?? ""}
                                          />
                                        </Field>
                                        {lineIdentityMode === "QR" || lineIdentityMode === "QR_AND_SERIAL" ? (
                                          <div className="space-y-3 border-t border-slate-200 pt-3">
                                            <div className="flex items-center justify-between gap-3">
                                              <div className="text-sm font-medium text-slate-900">
                                                Kích hoạt QR {draft?.activationRows?.length ?? 0}/{Math.trunc(directQty)}
                                              </div>
                                              <QrScannerButton
                                                buttonClassName="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                                                label={<ScanIcon />}
                                                onScan={(value) => activateRunnerDirectPoolQr(line, value)}
                                              />
                                            </div>
                                            {(draft?.activationRows?.length ?? 0) > 0 ? (
                                              <div className="space-y-2">
                                                {(draft?.activationRows ?? []).map((row) => (
                                                  <div className="flex items-center justify-between gap-3 border-b border-slate-200 py-2" key={row.id}>
                                                    <div className="min-w-0">
                                                      <div className="truncate text-sm font-medium text-slate-950">{row.qr_code}</div>
                                                      {lineIdentityMode === "QR_AND_SERIAL" ? (
                                                        <div className="text-xs text-slate-500">{row.serial_no ? `Serial: ${row.serial_no}` : "Serial bổ sung sau"}</div>
                                                      ) : null}
                                                    </div>
                                                    <button
                                                      className="text-sm font-medium text-slate-500 hover:text-rose-600"
                                                      onClick={() => removeRunnerActivationRow(line.purchase_requisition_line_id, row.id)}
                                                      type="button"
                                                    >
                                                      Xóa
                                                    </button>
                                                  </div>
                                                ))}
                                              </div>
                                            ) : null}
                                          </div>
                                        ) : null}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })
                        )}
                      </div>

                      <div className="flex justify-end border-t border-slate-200 pt-5">
                        <Button className="h-12 px-5 text-base" disabled={isSaving || !fourAxisRuntimeReady} onClick={() => void createDeliveryReceipt()} type="button">
                          {isSaving ? "Đang tạo phiếu..." : "Tạo phiếu giao NCC"}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {deliveryListMode === "AGGREGATED_ITEMS" && selectedDeliveryAggregate ? (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-slate-950">Phân bổ theo đề xuất</p>
                  <div className={flatSectionTableClass}>
                    <table className="min-w-full table-fixed text-left text-sm">
                      <thead className={flatTableHeadClass}>
                        <tr>
                          <th className="w-[24%] px-4 py-3">Phiếu đề xuất</th>
                          <th className="w-[22%] px-4 py-3">Người đề xuất</th>
                          <th className="px-4 py-3">Vật tư</th>
                          <th className="w-[110px] px-4 py-3 text-right">Cần mua</th>
                          <th className="w-[110px] px-4 py-3 text-right">Đã giao</th>
                          <th className="w-[110px] px-4 py-3 text-right">Còn lại</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedDeliveryAggregate.members.map((member) => (
                          <tr className="border-t border-slate-200" key={member.line.purchase_requisition_line_id}>
                            <td className="px-4 py-3 font-medium text-slate-900">{member.requisition?.requisition_code ?? "-"}</td>
                            <td className="px-4 py-3 text-slate-600">{member.requesterName || "Chưa rõ"}</td>
                            <td className="px-4 py-3 text-slate-700">{labelRequisitionLineItem(member.line, member.item)}</td>
                            <td className="px-4 py-3 text-right font-medium text-slate-900">{formatQty(member.requestedQty)}</td>
                            <td className="px-4 py-3 text-right text-slate-700">{formatQty(member.deliveredQty)}</td>
                            <td className="px-4 py-3 text-right font-medium text-slate-900">{formatQty(member.outstandingQty)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              <div className="space-y-2">
                <p className="text-sm font-semibold text-slate-950">
                  {deliveryListMode === "AGGREGATED_ITEMS" ? "Phiếu giao liên quan" : "Phiếu giao đã tạo"}
                </p>
                {selectedDeliveryReceiptsForCurrentView.length === 0 ? (
                  <p className="text-sm text-slate-500">Chưa có phiếu giao NCC.</p>
                ) : (
                  <div className={flatSectionTableClass}>
                    <table className="min-w-full table-fixed text-left text-sm">
                      <thead className={flatTableHeadClass}>
                        <tr>
                          <th className="w-[28%] px-4 py-3">Phiếu giao</th>
                          <th className="w-[22%] px-4 py-3">NCC</th>
                          <th className="w-[24%] px-4 py-3">Người giao / hình thức</th>
                          <th className="w-[150px] px-4 py-3">Trạng thái</th>
                          <th className="w-[120px] px-4 py-3 text-right">Dòng giao</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedDeliveryReceiptsForCurrentView.map((receipt) => {
                          const runner = receipt.runner_user_id ? userProfileById.get(receipt.runner_user_id) : null;
                          const receiptLines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
                          const receiptDocuments = deliveryReceiptDocumentsByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
                          const lineModes = [...new Set(receiptLines.map((line) => line.delivery_mode ?? receipt.delivery_mode))];
                          const receiptDeliveryLabel =
                            lineModes.length > 1 ? "Giao hỗn hợp theo dòng" : deliveryModeLabels[lineModes[0] ?? receipt.delivery_mode];
                          const isSelected = receipt.purchase_delivery_receipt_id === effectiveSelectedDeliveryReceiptIdForCurrentView;
                          return (
                            <tr
                              className={`cursor-pointer border-t border-slate-200 transition ${isSelected ? "bg-teal-50/50" : "hover:bg-slate-50/60"}`}
                              key={receipt.purchase_delivery_receipt_id}
                              onClick={() => setSelectedDeliveryReceiptId(receipt.purchase_delivery_receipt_id)}
                            >
                              <td className="px-4 py-3 font-semibold text-slate-950">{receipt.delivery_receipt_code}</td>
                              <td className="px-4 py-3 text-slate-600">{vendorById.get(receipt.vendor_id ?? "")?.vendor_name ?? "Chưa chọn NCC"}</td>
                              <td className="px-4 py-3 text-slate-600">
                                <div>{runner?.full_name || runner?.email_login || "Chưa rõ NV giao hàng"}</div>
                                <div className="mt-1 text-xs text-slate-500">{receiptDeliveryLabel}</div>
                                {receiptDocuments.length > 0 ? <div className="mt-1 text-xs text-slate-500">{receiptDocuments.length} file chứng từ</div> : null}
                              </td>
                              <td className="px-4 py-3">
                                <StatusBadge tone="primary">{deliveryReceiptStatusLabels[receipt.status]}</StatusBadge>
                              </td>
                              <td className="px-4 py-3 text-right font-medium text-slate-700">{receiptLines.length}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {selectedDeliveryReceiptForCurrentView ? (
                <div className="space-y-3 border-t border-slate-200 pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-950">{selectedDeliveryReceiptForCurrentView.delivery_receipt_code}</p>
                        <p className="text-sm text-slate-500">
                          {vendorById.get(selectedDeliveryReceiptForCurrentView.vendor_id ?? "")?.vendor_name ?? "Chưa chọn NCC"} · {selectedDeliveryReceiptForCurrentView.receiver_label || "Chưa khai báo nơi nhận"}
                        </p>
                      </div>
                      <StatusBadge tone="primary">{deliveryReceiptStatusLabels[selectedDeliveryReceiptForCurrentView.status]}</StatusBadge>
                    </div>
                    <div className={flatSectionTableClass}>
                      <div className="overflow-x-auto">
                        <table className="min-w-full table-fixed text-left text-sm">
                          <thead className={flatTableHeadClass}>
                            <tr>
                              <th className="px-4 py-3">Vật tư</th>
                              <th className="w-[18%] px-4 py-3">Hình thức giao</th>
                              <th className="w-[92px] px-4 py-3 text-right">SL giao</th>
                              <th className="w-[92px] px-4 py-3 text-right">SL nhận</th>
                              <th className="w-[24%] px-4 py-3">Ghi chú</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedDeliveryReceiptLinesForCurrentView.map((line) => (
                              <tr className="border-t border-slate-200" key={line.purchase_delivery_receipt_line_id}>
                                <td className="px-4 py-3 font-medium text-slate-950">{labelItem(line.item_id ? itemById.get(line.item_id) ?? null : null)}</td>
                                <td className="px-4 py-3 text-slate-700">{deliveryModeLabels[line.delivery_mode ?? selectedDeliveryReceiptForCurrentView.delivery_mode]}</td>
                                <td className="px-4 py-3 text-right font-semibold text-slate-950">{formatQty(line.qty_sent)}</td>
                                <td className="px-4 py-3 text-right text-slate-700">{formatQty(line.qty_received)}</td>
                                <td className="px-4 py-3 text-slate-600">{formatDeliveryReceiptLineNote(line.note)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    {selectedDeliveryReceiptDocumentsForCurrentView.length > 0 ? (
                      <div className="space-y-2 border-t border-slate-200 pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-950">Chứng từ đã scan</p>
                          <Button
                            disabled={isSaving}
                            onClick={() => setShowExistingReceiptAddActions((current) => !current)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Thêm chứng từ
                          </Button>
                        </div>
                        {showExistingReceiptAddActions ? (
                          <div className="flex flex-wrap gap-2">
                            <Button
                              disabled={isSaving}
                              onClick={() => {
                                setExistingReceiptDocumentTarget({
                                  documentId: null,
                                  receiptId: selectedDeliveryReceiptForCurrentView.purchase_delivery_receipt_id,
                                });
                                setShowExistingReceiptAddActions(false);
                                void openRunnerCameraCapture();
                              }}
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              Chụp ảnh
                            </Button>
                            <Button
                              disabled={isSaving}
                              onClick={() => {
                                setExistingReceiptDocumentTarget({
                                  documentId: null,
                                  receiptId: selectedDeliveryReceiptForCurrentView.purchase_delivery_receipt_id,
                                });
                                setShowExistingReceiptAddActions(false);
                                existingReceiptUploadInputRef.current?.click();
                              }}
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              Tải file
                            </Button>
                          </div>
                        ) : null}
                        {effectiveExistingReceiptSelectedDocumentIds.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                            <span>{effectiveExistingReceiptSelectedDocumentIds.length} file đã chọn</span>
                            <Button
                              disabled={isSaving || effectiveExistingReceiptSelectedDocumentIds.length !== 1}
                              onClick={() => {
                                const selectedDocument = selectedDeliveryReceiptDocumentsForCurrentView.find((document) =>
                                  effectiveExistingReceiptSelectedDocumentIds.includes(document.purchase_delivery_receipt_document_id),
                                );
                                if (!selectedDocument) return;
                                if (isImageDocumentUrl(selectedDocument.file_name, selectedDocument.file_url)) {
                                  setExistingReceiptDocumentTarget({
                                    documentId: selectedDocument.purchase_delivery_receipt_document_id,
                                    receiptId: selectedDocument.purchase_delivery_receipt_id,
                                  });
                                  void openRunnerCameraCapture();
                                } else {
                                  setExistingReceiptDocumentTarget({
                                    documentId: selectedDocument.purchase_delivery_receipt_document_id,
                                    receiptId: selectedDocument.purchase_delivery_receipt_id,
                                  });
                                  existingReceiptUploadInputRef.current?.click();
                                }
                              }}
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              Chụp lại
                            </Button>
                            <Button
                              disabled={isSaving}
                              onClick={() =>
                                void deleteSelectedExistingReceiptDocuments(
                                  selectedDeliveryReceiptDocumentsForCurrentView.filter((document) =>
                                    effectiveExistingReceiptSelectedDocumentIds.includes(document.purchase_delivery_receipt_document_id),
                                  ),
                                )
                              }
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              Xóa
                            </Button>
                          </div>
                        ) : null}
                        <button
                          className="flex w-full items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-4 text-left transition hover:border-slate-300 hover:bg-slate-50"
                          onClick={() =>
                            openDocumentPreview(
                              selectedDeliveryReceiptForCurrentView.delivery_receipt_code,
                              buildPreviewItemsFromDeliveryDocuments(selectedDeliveryReceiptDocumentsForCurrentView),
                            )
                          }
                          type="button"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-slate-950">{selectedDeliveryReceiptDocumentsForCurrentView.length} file chứng từ</p>
                            <p className="mt-1 text-xs text-slate-500">Hiển thị dạng tài liệu gọn. Bấm để mở ảnh/file lớn.</p>
                          </div>
                          <div className="flex shrink-0 gap-2">
                            {selectedDeliveryReceiptDocumentsForCurrentView.slice(0, 3).map((document) =>
                              isImageDocumentUrl(document.file_name, document.file_url) ? (
                                <img
                                  alt={document.file_name}
                                  className="h-11 w-11 rounded-xl border border-slate-200 object-cover"
                                  key={document.purchase_delivery_receipt_document_id}
                                  loading="lazy"
                                  src={document.file_url}
                                />
                              ) : (
                                <div
                                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500"
                                  key={document.purchase_delivery_receipt_document_id}
                                >
                                  PDF
                                </div>
                              ),
                            )}
                          </div>
                        </button>
                        <div className="flex gap-2 overflow-x-auto pb-1">
                          {selectedDeliveryReceiptDocumentsForCurrentView.map((document) => (
                            <div className="w-[96px] shrink-0" key={document.purchase_delivery_receipt_document_id}>
                              <label className="mb-1 flex items-center gap-2 text-[11px] text-slate-500">
                                <input
                                  checked={effectiveExistingReceiptSelectedDocumentIds.includes(document.purchase_delivery_receipt_document_id)}
                                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700"
                                  onChange={(event) =>
                                    setExistingReceiptSelectedDocumentIds((current) =>
                                      event.target.checked
                                        ? [...current, document.purchase_delivery_receipt_document_id]
                                        : current.filter((id) => id !== document.purchase_delivery_receipt_document_id),
                                    )
                                  }
                                  type="checkbox"
                                />
                                Chọn
                              </label>
                              <button
                                className="group w-full text-left"
                                onClick={() =>
                                  openDocumentPreview(
                                    selectedDeliveryReceiptForCurrentView.delivery_receipt_code,
                                    buildPreviewItemsFromDeliveryDocuments(selectedDeliveryReceiptDocumentsForCurrentView),
                                    document.purchase_delivery_receipt_document_id,
                                  )
                                }
                                type="button"
                              >
                                {isImageDocumentUrl(document.file_name, document.file_url) ? (
                                  <img
                                    alt={document.file_name}
                                    className="h-[96px] w-[96px] rounded-2xl border border-slate-200 object-cover"
                                    loading="lazy"
                                    src={document.file_url}
                                  />
                                ) : (
                                  <div className="flex h-[96px] w-[96px] items-center justify-center rounded-2xl border border-slate-200 bg-white text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                                    PDF
                                  </div>
                                )}
                              </button>
                              <p className="mt-1 truncate text-[11px] text-slate-500">{document.file_name}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 border-t border-slate-200 pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-950">Chứng từ đã scan</p>
                          <Button
                            disabled={isSaving}
                            onClick={() => setShowExistingReceiptAddActions((current) => !current)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Thêm chứng từ
                          </Button>
                        </div>
                        {showExistingReceiptAddActions ? (
                          <div className="flex flex-wrap gap-2">
                            <Button
                              disabled={isSaving}
                              onClick={() => {
                                setExistingReceiptDocumentTarget({
                                  documentId: null,
                                  receiptId: selectedDeliveryReceiptForCurrentView.purchase_delivery_receipt_id,
                                });
                                setShowExistingReceiptAddActions(false);
                                void openRunnerCameraCapture();
                              }}
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              Chụp ảnh
                            </Button>
                            <Button
                              disabled={isSaving}
                              onClick={() => {
                                setExistingReceiptDocumentTarget({
                                  documentId: null,
                                  receiptId: selectedDeliveryReceiptForCurrentView.purchase_delivery_receipt_id,
                                });
                                setShowExistingReceiptAddActions(false);
                                existingReceiptUploadInputRef.current?.click();
                              }}
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              Tải file
                            </Button>
                          </div>
                        ) : null}
                        <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-4 text-sm text-slate-500">
                          Chưa có chứng từ scan.
                        </div>
                      </div>
                    )}
                </div>
              ) : null}
            </div>
          ) : deliveryListMode !== "VENDOR_RECEIPT" ? (
            <p className="text-sm text-slate-500">Chọn một phiếu đặt để tạo và nhập phiếu giao NCC.</p>
          ) : null}
        </section>
      </SectionShell> : null}

      {visibleActiveView === "RECEIVING" ? (
        <SectionShell>
          <section className="space-y-6">
            <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-2xl font-semibold text-slate-950">Nhận hàng</h2>
              <div className="relative w-full sm:w-auto">
                <button
                  className="flex w-full items-center justify-between gap-3 border-b-2 border-slate-300 px-0 py-2 text-left text-sm font-semibold text-slate-950 transition hover:border-teal-600 sm:w-auto sm:min-w-36"
                  onClick={() => setIsReceivingStatusFilterOpen((current) => !current)}
                  type="button"
                >
                  <span>Trạng thái</span>
                  <span className="text-slate-400">⌄</span>
                </button>
                {isReceivingStatusFilterOpen ? (
                  <div className="absolute left-0 right-0 z-30 mt-2 border border-slate-200 bg-white p-2 shadow-xl sm:left-auto sm:w-72">
                    <div className="border-b border-slate-100 px-3 py-2 text-xs font-semibold text-slate-500">
                      Đang chọn: {receivingStatusFilterSummary}
                    </div>
                    {receivingStatusFilterOptions.map((option) => {
                      const checked = receivingStatusFilters.includes(option.status);
                      return (
                        <label
                          className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                          key={option.status}
                        >
                          <span>{option.label}</span>
                          <input
                            checked={checked}
                            className="h-4 w-4 rounded border-slate-300"
                            onChange={(event) => {
                              setReceivingStatusFilters((current) => {
                                if (event.target.checked) return [...new Set([...current, option.status])];
                                return current.filter((status) => status !== option.status);
                              });
                            }}
                            type="checkbox"
                          />
                        </label>
                      );
                    })}
                    <div className="mt-2 flex items-center justify-between border-t border-slate-100 px-3 pt-2 text-xs font-semibold">
                      <button
                        className="text-teal-700 hover:text-teal-900"
                        onClick={() => setReceivingStatusFilters(receivingStatusFilterOptions.map((option) => option.status))}
                        type="button"
                      >
                        Tất cả
                      </button>
                      <button
                        className="text-slate-500 hover:text-slate-800"
                        onClick={() => setReceivingStatusFilters(["ORDERED", "PARTIAL_RECEIVED"])}
                        type="button"
                      >
                        Mặc định
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {receivingOrders.length === 0 ? (
              <p className="text-sm text-slate-500">Chưa có phiếu mua nào để nhận.</p>
            ) : (
              <div className="space-y-4">
                <div className="hidden grid-cols-[minmax(330px,1.3fr)_minmax(210px,0.9fr)_minmax(320px,1.45fr)_72px_72px_72px_32px] gap-4 bg-slate-50 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500 xl:grid">
                  <div>Phiếu mua</div>
                  <div>NCC</div>
                  <div>Vật tư cần nhận</div>
                  <div className="text-right whitespace-nowrap">Đã giao</div>
                  <div className="text-right whitespace-nowrap">Đã nhận</div>
                  <div className="text-right whitespace-nowrap">Còn nhận</div>
                  <div />
                </div>

                <div className="divide-y divide-slate-200">
                  {receivingOrders.map((order) => {
                    const orderLines = visiblePurchaseOrderLines.filter((line) => line.purchase_order_id === order.purchase_order_id);
                    const orderReceipts = visibleReceipts.filter((receipt) => receipt.purchase_order_id === order.purchase_order_id);
                    const orderRequisitionLineIds = new Set(
                      orderLines.map((line) => line.purchase_requisition_line_id).filter(Boolean),
                    );
                    const orderDeliveryReceipts = visibleDeliveryReceipts.filter((receipt) => {
                      if (receipt.purchase_requisition_id === (order.purchase_requisition_id ?? "")) return true;
                      const lines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
                      return lines.some((line) => orderRequisitionLineIds.has(line.purchase_requisition_line_id));
                    });
                    const orderedQty = orderLines.reduce((total, line) => total + Number(line.qty_ordered ?? 0), 0);
                    const receivedQty = orderLines.reduce((total, line) => total + Number(line.qty_received ?? 0), 0);
                    const deliverySentQty = orderDeliveryReceipts.reduce((receiptTotal, receipt) => {
                      const lines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
                      return receiptTotal + lines.reduce((lineTotal, line) => lineTotal + Number(line.qty_sent ?? 0), 0);
                    }, 0);
                    const directReceiptQty = orderReceipts
                      .filter((receipt) => (receipt.receipt_source_type ?? "DIRECT_SUPPLIER") === "DIRECT_SUPPLIER")
                      .reduce((receiptTotal, receipt) => {
                        const lines = receiptLinesByReceiptId.get(receipt.purchase_receipt_id) ?? [];
                        return receiptTotal + lines.reduce((lineTotal, line) => lineTotal + Number(line.qty_received ?? 0), 0);
                      }, 0);
                    const deliveredQty = deliverySentQty + directReceiptQty;
                    const comparableDeliveredQty = deliveredQty > 0 ? deliveredQty : orderedQty;
                    const remainingReceiveQty = Math.max(comparableDeliveredQty - receivedQty, 0);
                    const isExpanded = selectedOrderId === order.purchase_order_id;
                    const vendorLabel = vendorById.get(order.vendor_id ?? "")?.vendor_name ?? "Chưa chốt NCC";
                    const canEndOrder =
                      canReceive &&
                      order.status !== "RECEIVING_DONE" &&
                      order.status !== "COMPLETED" &&
                      order.status !== "CANCELLED" &&
                      orderReceipts.every((receipt) => receipt.status !== "OPEN") &&
                      orderLines.every((line) => Number(line.qty_received ?? 0) >= Number(line.qty_ordered ?? 0));
                    const receiptRows = [
                      ...orderDeliveryReceipts.map((receipt) => {
                        const lines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
                        const received = lines.reduce(
                          (total, line) => total + getDeliveryReceiptLineReceivedQty(line, directConfirmationRowsByDeliveryLineId),
                          0,
                        );
                        const runner = userProfileById.get(receipt.runner_user_id ?? "") ?? null;
                        return {
                          id: receipt.purchase_delivery_receipt_id,
                          code: receipt.delivery_receipt_code,
                          courierName: runner?.full_name || runner?.email_login || "",
                          helperLabel: vendorById.get(receipt.vendor_id ?? "")?.vendor_name ?? "Chưa chọn NCC",
                          isPending: lines.some((line) => !isDeliveryReceiptLineHandled(line)),
                          receivedQty: received,
                          operationDate: formatOperationDate(receipt.delivered_at),
                          sortValue: receipt.created_at,
                          statusLabel: deliveryReceiptStatusLabels[receipt.status],
                          type: "DELIVERY" as const,
                          batchNo: 0,
                        };
                      }),
                      ...orderReceipts
                        .map((receipt) => {
                          const lines = receiptLinesByReceiptId.get(receipt.purchase_receipt_id) ?? [];
                          const received = lines.reduce((total, line) => total + Number(line.qty_received ?? 0), 0);
                          return {
                            id: receipt.purchase_receipt_id,
                            code: receipt.purchase_receipt_code,
                            courierName: "",
                            helperLabel: receiptSourceLabels[receipt.receipt_source_type ?? "DIRECT_SUPPLIER"],
                            isPending: false,
                            receivedQty: received,
                            operationDate: formatOperationDate(receipt.received_at),
                            sortValue: receipt.received_at ?? receipt.purchase_receipt_code,
                            statusLabel: receiptStatusLabels[receipt.status],
                            type: "DIRECT" as const,
                            batchNo: receipt.receipt_batch_no,
                            isEmptyDirectDraft:
                              (receipt.receipt_source_type ?? "DIRECT_SUPPLIER") === "DIRECT_SUPPLIER" &&
                              received <= 0 &&
                              lines.length === 0,
                          };
                        })
                        .filter((receipt) => !receipt.isEmptyDirectDraft)
                        .map((receipt) => ({
                          id: receipt.id,
                          code: receipt.code,
                          courierName: receipt.courierName,
                          helperLabel: receipt.helperLabel,
                          isPending: receipt.isPending,
                          receivedQty: receipt.receivedQty,
                          operationDate: receipt.operationDate,
                          sortValue: receipt.sortValue,
                          statusLabel: receipt.statusLabel,
                          type: receipt.type,
                          batchNo: receipt.batchNo,
                        })),
                    ].sort((left, right) => String(right.sortValue).localeCompare(String(left.sortValue)));

	                    const openDirectOrderReceipt = orderReceipts.find(
	                      (receipt) => (receipt.receipt_source_type ?? "DIRECT_SUPPLIER") === "DIRECT_SUPPLIER" && receipt.status === "OPEN",
	                    );
	                    const hasOpenDirectOrderReceipt = Boolean(openDirectOrderReceipt);
	                    const openReceivingActionMenu = () => {
	                      setSelectedOrderId(order.purchase_order_id);
	                      setOpenReceivingOrderMenuId("");
	                      if (openDirectOrderReceipt) {
	                        setSelectedReceiptId(openDirectOrderReceipt.purchase_receipt_id);
	                      } else {
	                        setSelectedReceiptId("");
	                      }
	                      setActiveDirectReceiptLineId("");
	                      setEditingDirectReceiptLineId("");
	                      setIsDirectReceiptModalOpen(true);
	                    };
	                    const closeReceivingAction = () => {
	                      setSelectedOrderId(order.purchase_order_id);
	                      setOpenReceivingOrderMenuId("");
	                      void closeReceivingForOrder();
	                    };
	                    const itemSummaries = orderLines.map((line) => {
	                      const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
	                      const remainingQty = Math.max(Number(line.qty_ordered ?? 0) - Number(line.qty_received ?? 0), 0);
	                      return {
                        id: line.purchase_order_line_id,
                        label: labelItemName(item),
                        remainingQty,
                      };
                    });

                    return (
                      <article className="space-y-4 py-4 first:pt-0 last:pb-0" key={order.purchase_order_id}>
                        <div
                          className="w-full cursor-pointer text-left"
                          onClick={() => {
                            setSelectedOrderId(isExpanded ? "" : order.purchase_order_id);
                            setSelectedReceivingDeliveryReceiptId("");
                            setSelectedReceiptId("");
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setSelectedOrderId(isExpanded ? "" : order.purchase_order_id);
                              setSelectedReceivingDeliveryReceiptId("");
                              setSelectedReceiptId("");
                            }
                          }}
                          role="button"
                          tabIndex={0}
                        >
	                          <div className="space-y-3 xl:hidden">
	                            <div className="flex items-center justify-between gap-3">
	                              <div className="flex min-w-0 items-center gap-2">
	                                <span className="text-sm text-slate-500">{isExpanded ? "▾" : "▸"}</span>
	                                <span className="truncate text-lg font-semibold tracking-tight text-slate-950">
	                                  {order.purchase_order_code}
	                                </span>
	                              </div>
	                              <div className="relative shrink-0" onClick={(event) => event.stopPropagation()}>
	                                <button
	                                  className="flex h-9 w-9 items-center justify-center rounded-full text-xl leading-none text-slate-500 hover:bg-slate-100"
	                                  onClick={() =>
	                                    setOpenReceivingOrderMenuId((current) =>
	                                      current === order.purchase_order_id ? "" : order.purchase_order_id,
	                                    )
	                                  }
	                                  type="button"
	                                >
	                                  ⋮
	                                </button>
	                                {openReceivingOrderMenuId === order.purchase_order_id ? (
	                                  <MenuFlyout className="top-10 right-0 min-w-44">
	                                    <MenuAction disabled={!canReceive} onClick={openReceivingActionMenu}>
	                                      {hasOpenDirectOrderReceipt ? "Mở phiếu nhận" : "Tạo phiếu nhận"}
	                                    </MenuAction>
	                                    <MenuAction disabled={!canEndOrder || isSaving} onClick={closeReceivingAction} tone="primary">
	                                      Kết thúc đơn
	                                    </MenuAction>
	                                  </MenuFlyout>
	                                ) : null}
	                              </div>
	                            </div>
                            <div className="text-sm text-slate-600">{vendorLabel}</div>
	                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
	                            {itemSummaries.length === 0 ? (
	                              <span>-</span>
	                            ) : (
	                              itemSummaries.slice(0, 3).map((itemSummary) => (
	                                <span className="whitespace-nowrap" key={itemSummary.id}>
	                                    {itemSummary.label} <span className="text-slate-950">x {formatQty(itemSummary.remainingQty)}</span>
	                                  </span>
	                                ))
	                              )}
	                              {itemSummaries.length > 3 ? <span className="text-slate-500">+{itemSummaries.length - 3} mặt hàng</span> : null}
	                            </div>
                            <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-3">
                              <div className="text-center">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Đã giao</p>
                                <p className="text-base text-slate-950">{formatQty(comparableDeliveredQty)}</p>
                              </div>
                              <div className="text-center">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Đã nhận</p>
                                <p className="text-base text-slate-950">{formatQty(receivedQty)}</p>
                              </div>
                              <div className="text-center">
                                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Còn nhận</p>
                                <p className={`text-base ${remainingReceiveQty > 0 ? "text-amber-700" : "text-slate-950"}`}>
                                  {formatQty(remainingReceiveQty)}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="hidden grid-cols-[minmax(330px,1.3fr)_minmax(210px,0.9fr)_minmax(320px,1.45fr)_72px_72px_72px_32px] items-center gap-4 px-4 xl:grid">
                            <div className="min-w-0">
	                              <div className="flex items-center gap-2">
	                                <span className="text-sm text-slate-500">{isExpanded ? "▾" : "▸"}</span>
	                                <span className="whitespace-nowrap text-[15px] font-medium tracking-tight text-slate-950">
	                                  {order.purchase_order_code}
	                                </span>
	                              </div>
                            </div>
                            <div className="truncate text-[15px] text-slate-600" title={vendorLabel}>
                              {vendorLabel}
                            </div>
                            <div className="flex max-h-16 min-w-0 flex-wrap gap-x-4 gap-y-1 overflow-y-auto pr-1 text-[15px] leading-6 text-slate-700">
                              {itemSummaries.length === 0 ? (
                                <span>-</span>
                              ) : (
                                itemSummaries.map((itemSummary) => (
                                  <span className="whitespace-nowrap" key={itemSummary.id}>
                                    {itemSummary.label} <span className="text-slate-950">x {formatQty(itemSummary.remainingQty)}</span>
                                  </span>
                                ))
                              )}
                            </div>
                            <div className="text-right text-[15px] text-slate-950">{formatQty(comparableDeliveredQty)}</div>
                            <div className="text-right text-[15px] text-slate-950">{formatQty(receivedQty)}</div>
                            <div className={`text-right text-[15px] ${remainingReceiveQty > 0 ? "text-amber-700" : "text-slate-950"}`}>
                              {formatQty(remainingReceiveQty)}
                            </div>
                            <div className="relative flex justify-end" onClick={(event) => event.stopPropagation()}>
                              <button
                                className="flex h-8 w-8 items-center justify-center rounded-full text-lg leading-none text-slate-500 hover:bg-slate-100"
                                onClick={() =>
                                  setOpenReceivingOrderMenuId((current) =>
                                    current === order.purchase_order_id ? "" : order.purchase_order_id,
                                  )
                                }
                                type="button"
                              >
                                ⋮
                              </button>
                              {openReceivingOrderMenuId === order.purchase_order_id ? (
                                <MenuFlyout className="top-9 right-0 min-w-44">
                                  <MenuAction
                                    disabled={!canReceive}
                                    onClick={() => {
                                      setSelectedOrderId(order.purchase_order_id);
                                      setOpenReceivingOrderMenuId("");
	                                      openReceivingActionMenu();
	                                    }}
	                                  >
	                                    {hasOpenDirectOrderReceipt ? "Mở phiếu nhận" : "Tạo phiếu nhận"}
	                                  </MenuAction>
                                  <MenuAction
                                    disabled={!canEndOrder || isSaving}
                                    onClick={() => {
	                                      closeReceivingAction();
	                                    }}
                                    tone="primary"
                                  >
                                    Kết thúc đơn
                                  </MenuAction>
                                </MenuFlyout>
                              ) : null}
                            </div>
                          </div>
                        </div>

	                        {isExpanded ? (
	                          <div className="space-y-6 pl-5 lg:pl-10 lg:pr-5">
	                            <div className="space-y-2">
	                              <p className="text-sm font-semibold text-slate-950">Mặt hàng đặt</p>
	                              <div className="divide-y divide-slate-200">
	                                {orderLines.map((line) => {
	                                  const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
	                                  const remainingQty = Math.max(Number(line.qty_ordered ?? 0) - Number(line.qty_received ?? 0), 0);
	                                  return (
	                                    <div
	                                      className="grid gap-3 py-3 xl:grid-cols-[minmax(330px,1.3fr)_minmax(210px,0.9fr)_minmax(320px,1.45fr)_72px_72px_72px_32px] xl:items-center"
	                                      key={line.purchase_order_line_id}
	                                    >
	                                      <div className="min-w-0 xl:col-span-3">
	                                        <p className="font-semibold text-slate-950">{labelItemName(item)}</p>
	                                        <p className="mt-1 text-sm text-slate-500">{labelItemUom(item, uomById)}</p>
	                                      </div>
	                                      <div className="grid grid-cols-3 gap-4 text-center xl:contents">
	                                        <div className="xl:text-right">
	                                          <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400 xl:hidden">Duyệt</p>
	                                          <p className="text-slate-950">{formatQty(line.qty_ordered)}</p>
	                                        </div>
	                                        <div className="xl:text-right">
	                                          <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400 xl:hidden">Nhận</p>
	                                          <p className="text-slate-950">{formatQty(line.qty_received)}</p>
	                                        </div>
	                                        <div className="xl:text-right">
	                                          <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400 xl:hidden">Còn</p>
	                                          <p className={remainingQty > 0 ? "text-amber-700" : "text-slate-950"}>{formatQty(remainingQty)}</p>
	                                        </div>
	                                        <div className="hidden xl:block" />
	                                      </div>
	                                    </div>
	                                  );
                                })}
                              </div>
                            </div>

                            <div className="space-y-2">
                              <p className="text-sm font-semibold text-slate-950">Phiếu giao / phiếu nhận</p>
                              <div className="space-y-3">
                                {receiptRows.map((receiptRow) => (
                                  <button
	                                    className={`grid w-full gap-3 border-b border-slate-200 py-3 text-left last:border-b-0 xl:grid-cols-[minmax(0,1fr)_minmax(140px,0.8fr)_120px_96px_96px] xl:items-center ${
                                      receiptRow.type === "DELIVERY" && receiptRow.isPending ? "text-rose-800" : "hover:text-teal-800"
                                    }`}
                                    key={`${receiptRow.type}-${receiptRow.id}`}
                                    onClick={() => {
                                      if (receiptRow.type === "DELIVERY") {
                                        setSelectedReceivingDeliveryReceiptId(receiptRow.id);
                                        setActiveDeliveryConfirmLineId("");
                                        setEditingDeliveryConfirmLineId("");
                                        setIsDeliveryConfirmModalOpen(true);
                                      } else {
                                        setSelectedReceiptId(receiptRow.id);
                                        setActiveDirectReceiptLineId("");
                                        setEditingDirectReceiptLineId("");
                                        setIsDirectReceiptModalOpen(true);
                                      }
                                    }}
                                    type="button"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-semibold text-slate-950">{receiptRow.code}</span>
                                        <StatusBadge tone="primary">{receiptRow.statusLabel}</StatusBadge>
                                      </div>
                                      <p className="mt-1 truncate text-sm text-slate-500">{receiptRow.helperLabel}</p>
                                    </div>
                                    <div className="truncate text-sm text-slate-600">{receiptRow.courierName || "-"}</div>
	                                    <div className="grid grid-cols-3 gap-4 text-center xl:contents">
	                                      <div className="xl:text-right">
	                                        <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400 xl:hidden">Ngày</p>
                                        <p className="font-semibold text-slate-950">{receiptRow.operationDate || "-"}</p>
                                      </div>
	                                      <div className="xl:text-right">
	                                        <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400 xl:hidden">Đợt</p>
                                        <p className="font-semibold text-slate-950">{receiptRow.type === "DELIVERY" ? "-" : receiptRow.batchNo}</p>
                                      </div>
	                                      <div className="xl:text-right">
	                                        <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400 xl:hidden">SL nhận</p>
                                        <p className="font-semibold text-slate-950">{formatQty(receiptRow.receivedQty)}</p>
                                      </div>
                                    </div>
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              </div>
            )}

            {isDirectReceiptModalOpen ? (
              <PlainModal
                onClose={() => {
                  setIsDirectReceiptModalOpen(false);
                  setActiveDirectReceiptLineId("");
                  setEditingDirectReceiptLineId("");
                }}
                title={openDirectReceipt ? `Phiếu nhận trực tiếp ${selectedReceipt?.purchase_receipt_code ?? openDirectReceipt.purchase_receipt_code}` : "Phiếu nhận hàng trực tiếp từ thủ kho"}
              >
                <div className="space-y-5">
                  {selectedOrder ? (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{selectedReceipt?.purchase_receipt_code ?? "Chưa mở phiếu nhận trực tiếp"}</p>
                        <p className="mt-1 text-sm text-slate-500">
                          {vendorById.get(directReceiptVendorId || selectedOrder?.vendor_id || "")?.vendor_name ?? "Chưa chọn NCC"} · {receiptSourceLabels[selectedReceipt?.receipt_source_type ?? "DIRECT_SUPPLIER"]}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedReceipt ? <StatusBadge tone="primary">{receiptStatusLabels[selectedReceipt.status]}</StatusBadge> : null}
                        {selectedReceipt ? (
                          <Button disabled={isSaving || selectedReceipt.status !== "OPEN"} onClick={completeReceiptBatch} type="button" variant="outline">
                            Kết thúc đợt
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    <div className="overflow-x-auto border-b border-slate-200 pb-4">
                          <table className="min-w-full table-fixed text-left text-sm">
                            <thead className="text-xs uppercase tracking-[0.16em] text-slate-500">
                              <tr>
                                <th className="w-[42%] px-3 py-2">Mặt hàng</th>
                                <th className="w-[20%] px-3 py-2">Loại nhận</th>
                                <th className="w-[12%] px-3 py-2 text-right">Đặt</th>
                                <th className="w-[12%] px-3 py-2 text-right">Đã nhận</th>
                                <th className="w-[14%] px-3 py-2 text-right">Còn đơn</th>
                              </tr>
                            </thead>
                        <tbody>
                          {selectedOrderLines.map((line) => {
                            const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
                            const requisitionLine = line.purchase_requisition_line_id ? requisitionLineById.get(line.purchase_requisition_line_id) ?? null : null;
                            const lineTracking = requisitionLine ? resolveLineTracking(requisitionLine, item) : deriveDefaultTracking(item);
                            const remainingQty = Math.max(Number(line.qty_ordered) - Number(line.qty_received), 0);
                            const isActive = activeDirectReceiptLineId === line.purchase_order_line_id;
                            return (
                              <tr
                                className={`cursor-pointer border-t border-slate-200 ${isActive ? "bg-slate-50/70" : "hover:bg-slate-50/50"}`}
                                key={line.purchase_order_line_id}
                                onClick={() =>
                                  setActiveDirectReceiptLineId((current) => {
                                    const next = current === line.purchase_order_line_id ? "" : line.purchase_order_line_id;
                                    setEditingDirectReceiptLineId("");
                                    return next;
                                  })
                                }
                              >
                                <td className="px-3 py-3 font-medium text-slate-900">{labelItem(item)}</td>
                                <td className="px-3 py-3 text-slate-600">
                                  {requiresIdentityTracking(lineTracking, item) ? "Nhập kho · Nhận diện" : "Nhập kho · Số lượng"}
                                </td>
                                <td className="px-3 py-3 text-right text-slate-900">{formatQty(line.qty_ordered)}</td>
                                <td className="px-3 py-3 text-right text-slate-900">{formatQty(line.qty_received)}</td>
                                <td className={`px-3 py-3 text-right ${remainingQty > 0 ? "font-medium text-amber-700" : "text-slate-900"}`}>{formatQty(remainingQty)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {activeDirectOrderLine ? (() => {
                      const line = activeDirectOrderLine;
                      const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
                      const requisitionLine = line.purchase_requisition_line_id ? requisitionLineById.get(line.purchase_requisition_line_id) ?? null : null;
                      const lineTracking = requisitionLine ? resolveLineTracking(requisitionLine, item) : deriveDefaultTracking(item);
                      const form = receiveForms[line.purchase_order_line_id] ?? emptyReceiveForm(item);
                      const remainingQty = Math.max(Number(line.qty_ordered) - Number(line.qty_received), 0);
                      const receiveHistoryRows = visibleReceiptLines
                        .filter((row) => row.purchase_order_line_id === line.purchase_order_line_id)
                        .map((row) => ({
                          line: row,
                          receipt: receiptById.get(row.purchase_receipt_id) ?? null,
                        }))
                        .filter((row) => row.receipt && (row.receipt.receipt_source_type ?? "DIRECT_SUPPLIER") === "DIRECT_SUPPLIER")
                        .sort((left, right) => String(left.line.created_at ?? "").localeCompare(String(right.line.created_at ?? "")));

                      return (
                        <div className="space-y-4 pt-1">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 border-b border-slate-200">
                              {remainingQty > 0 ? (
                                <button
                                  className={`border-b-2 px-1 py-2 text-sm ${editingDirectOrderLine?.purchase_order_line_id === line.purchase_order_line_id ? "border-teal-700 font-medium text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700"}`}
                                  onClick={() => startDirectReceiptCreate(line.purchase_order_line_id, item)}
                                  type="button"
                                >
                                  Tạo phiếu
                                </button>
                              ) : null}
                              <button
                                className={`border-b-2 px-1 py-2 text-sm ${editingDirectOrderLine?.purchase_order_line_id === line.purchase_order_line_id ? "border-transparent text-slate-500 hover:text-slate-700" : "border-teal-700 font-medium text-slate-900"}`}
                                onClick={() => setEditingDirectReceiptLineId("")}
                                type="button"
                              >
                                Lịch sử
                              </button>
                            </div>
                            <button
                              className="text-sm font-medium text-slate-500 hover:text-slate-900"
                              onClick={() => {
                                setActiveDirectReceiptLineId("");
                                setEditingDirectReceiptLineId("");
                              }}
                              type="button"
                            >
                              Đóng
                            </button>
                          </div>

                          <div className="overflow-x-visible border border-slate-200">
                              <table className="min-w-full table-fixed text-left text-sm">
                                <thead className="bg-slate-50 text-xs uppercase tracking-[0.14em] text-slate-500">
                                  <tr>
                                    <th className="w-[18%] px-3 py-2">Ngày nhập</th>
                                    <th className="w-[12%] px-3 py-2 text-right">SL nhận</th>
                                    <th className="w-[18%] px-3 py-2 text-right">Kho</th>
                                    <th className="w-[18%] px-3 py-2 text-right">Kệ</th>
                                    <th className="w-[34%] px-3 py-2">Ghi chú</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {receiveHistoryRows.length === 0 ? (
                                    <tr>
                                      <td className="px-3 py-3 text-slate-500" colSpan={5}>Chưa có lần nhập nào cho dòng này.</td>
                                    </tr>
                                  ) : (
                                    receiveHistoryRows.map(({ line: historyLine, receipt }) => (
                                      <tr className="border-t border-slate-200" key={historyLine.purchase_receipt_line_id}>
                                        <td className="px-3 py-3 text-slate-700">{formatOperationDate(historyLine.created_at ?? receipt?.received_at ?? null) || "-"}</td>
                                        <td className="px-3 py-3 text-right text-slate-900">{formatQty(historyLine.qty_received)}</td>
                                        <td className="px-3 py-3 text-right text-slate-700">{warehouseById.get(historyLine.warehouse_id)?.warehouse_code ?? "-"}</td>
                                        <td className="px-3 py-3 text-right text-slate-700">{locationById.get(historyLine.location_id)?.location_code ?? "-"}</td>
                                        <td className="px-3 py-3 text-slate-500">{receipt?.notes || "-"}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>

                              {editingDirectOrderLine?.purchase_order_line_id === line.purchase_order_line_id && remainingQty > 0 ? (
                                <div className="space-y-4">
                              <div className="grid gap-3 border-b border-slate-200 pb-4 md:grid-cols-2 xl:grid-cols-4">
                                {selectedOrder?.vendor_id || directReceiptVendorId ? (
                                  <Field label="NCC">
                                    <input
                                      className={`${controlClass} bg-slate-50 text-slate-700`}
                                      readOnly
                                      value={vendorById.get(directReceiptVendorId || selectedOrder?.vendor_id || "")?.vendor_name ?? "Chưa chọn NCC"}
                                    />
                                  </Field>
                                ) : (
                                  <Field label="NCC">
                                    <Select onChange={setDirectReceiptVendorId} options={vendorOptions} value={directReceiptVendorId || ""} />
                                  </Field>
                                )}
                                <Field label="Số bill / hóa đơn">
                                  <input className={controlClass} onChange={(event) => setDirectReceiptInvoiceNo(event.target.value)} value={directReceiptInvoiceNo} />
                                </Field>
                                <Field label="Tên chứng từ">
                                  <input className={controlClass} onChange={(event) => setDirectReceiptDocumentName(event.target.value)} value={directReceiptDocumentName} />
                                </Field>
                                <Field label="Link chứng từ scan">
                                  <input className={controlClass} onChange={(event) => setDirectReceiptDocumentUrl(event.target.value)} placeholder="https://..." value={directReceiptDocumentUrl} />
                                </Field>
                              </div>
                              <Field label="Ghi chú phiếu nhận">
                                <input className={controlClass} onChange={(event) => setDirectReceiptNotes(event.target.value)} value={directReceiptNotes} />
                              </Field>
                              <div className="text-sm font-medium text-slate-900">B1. Xác nhận số lượng thực nhận</div>
                              <div className="grid gap-3 md:grid-cols-[180px_minmax(0,1fr)]">
                                <Field label="SL nhận">
                                  <input className={controlClass} min="0" onChange={(event) => updateReceiveForm(line.purchase_order_line_id, item, { qty: event.target.value })} step="0.0001" type="number" value={form.qty} />
                                </Field>
                                <Field label="Ghi chú dòng nhập">
                                  <input className={controlClass} onChange={(event) => updateReceiveForm(line.purchase_order_line_id, item, { notes: event.target.value })} value={form.notes} />
                                </Field>
                              </div>

                              {!form.showPutawayStep ? (
                                <div className="flex justify-end border-t border-slate-200 pt-3">
                                  <Button
                                    disabled={isSaving || Number(form.qty || 0) <= 0 || Number(form.qty || 0) > remainingQty}
                                    onClick={() => {
                                      if (requiresIdentityTracking(lineTracking, item)) {
                                        prepareReceiveIdentityRows(line.purchase_order_line_id, item, lineTracking, Number(form.qty || 0));
                                      } else {
                                        updateReceiveForm(line.purchase_order_line_id, item, { showPutawayStep: true });
                                      }
                                      requestAnimationFrame(() => {
                                        document.getElementById(`direct-putaway-${line.purchase_order_line_id}`)?.scrollIntoView({
                                          behavior: "smooth",
                                          block: "start",
                                        });
                                      });
                                    }}
                                    type="button"
                                    variant="outline"
                                  >
                                    Nhập kho
                                  </Button>
                                </div>
                              ) : null}

                              {form.showPutawayStep ? (
                                <div className="space-y-3 overflow-visible border-t border-slate-200 pt-4" id={`direct-putaway-${line.purchase_order_line_id}`}>
                                  <div className="text-sm font-medium text-slate-900">B2. Nhập kho</div>
                                  {requiresIdentityTracking(lineTracking, item) ? (
                                    <div className="space-y-3">
                                      {identityHelpText(lineTracking, item) ? <p className="text-sm text-slate-500">{identityHelpText(lineTracking, item)}</p> : null}
                                      {resolveIdentityMode(lineTracking, item) === "QR" || resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? (
                                        <div className="flex flex-wrap items-center gap-3">
                                          <Button
                                            onClick={() => void prepareReceiveIdentityCodes(line.purchase_order_line_id, item, Number(form.qty || 0))}
                                            type="button"
                                            variant="outline"
                                          >
                                            Tạo và in mã QR
                                          </Button>
                                          <span className="text-sm text-slate-500">
                                            Sẽ sinh đủ mã QR nội bộ theo SL xác nhận rồi mở in ngay trước khi nhập kho vào kệ.
                                          </span>
                                        </div>
                                      ) : null}
                                      <div className="overflow-visible rounded-3xl border border-slate-200">
                                        <div
                                          className={`grid gap-0 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase tracking-[0.28em] text-slate-500 ${
                                            resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL"
                                              ? "grid-cols-[minmax(180px,1fr)_minmax(180px,1fr)_minmax(220px,1.2fr)]"
                                              : "grid-cols-[minmax(180px,1fr)_minmax(220px,1.2fr)]"
                                          }`}
                                        >
                                          <div>{resolveIdentityMode(lineTracking, item) === "QR" ? "QR" : resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? "QR" : "Serial"}</div>
                                          {resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? <div>Serial</div> : null}
                                          <div>Kệ</div>
                                        </div>
                                        {form.identity_rows.map((row) => {
                                          const rowLocationOptions = allLocationOptions;
                                          return (
                                            <div
                                              className={`grid gap-0 border-t border-slate-200 px-4 py-3 ${
                                                resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL"
                                                  ? "grid-cols-[minmax(180px,1fr)_minmax(180px,1fr)_minmax(220px,1.2fr)]"
                                                  : "grid-cols-[minmax(180px,1fr)_minmax(220px,1.2fr)]"
                                              }`}
                                              key={row.id}
                                            >
                                              <div className="pr-3">
                                                {resolveIdentityMode(lineTracking, item) === "QR" || resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? (
                                                  <input className={controlClass} readOnly value={row.qr_code} />
                                                ) : (
                                                  <input
                                                    className={controlClass}
                                                    onChange={(event) =>
                                                      updateReceiveIdentityRow(line.purchase_order_line_id, item, lineTracking, row.id, {
                                                        serial_no: event.target.value,
                                                      })
                                                    }
                                                    placeholder="Nhập serial"
                                                    value={row.serial_no}
                                                  />
                                                )}
                                              </div>
                                              {resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? (
                                                <div className="pr-3">
                                                  <input
                                                    className={controlClass}
                                                    onChange={(event) =>
                                                      updateReceiveIdentityRow(line.purchase_order_line_id, item, lineTracking, row.id, {
                                                        serial_no: event.target.value,
                                                      })
                                                    }
                                                    placeholder="Nhập serial"
                                                    value={row.serial_no}
                                                  />
                                                </div>
                                              ) : null}
                                              <div className="relative z-20 pr-3">
                                                <div className="flex gap-2">
                                                  <div className="min-w-0 flex-1">
                                                    <Select
                                                      onChange={(value) =>
                                                        updateReceiveIdentityRow(line.purchase_order_line_id, item, lineTracking, row.id, {
                                                          location_id: value,
                                                        })
                                                      }
                                                      options={rowLocationOptions}
                                                      value={row.location_id}
                                                    />
                                                  </div>
                                                  <QrScannerButton
                                                    buttonClassName="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                                                    label={<ScanIcon />}
                                                    onScan={(value) =>
                                                      updateReceiveIdentityRow(
                                                        line.purchase_order_line_id,
                                                        item,
                                                        lineTracking,
                                                        row.id,
                                                        buildIdentityScanPatch(
                                                          value.toUpperCase(),
                                                          resolveIdentityMode(lineTracking, item) ?? "QR",
                                                          locationByQrCode,
                                                        ),
                                                      )
                                                    }
                                                  />
                                                </div>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-3">
                                      <div className="flex items-center justify-between gap-3">
                                        <p className="text-sm font-medium text-slate-900">Bảng nhập kho</p>
                                        <Button onClick={() => addReceiveAllocation(line.purchase_order_line_id, item)} type="button" variant="outline">
                                          + Thêm dòng
                                        </Button>
                                      </div>
                                      <div className="overflow-x-visible border border-slate-200">
                                        <table className="min-w-full table-fixed text-left text-sm">
                                                <thead className="bg-slate-50 text-xs uppercase tracking-[0.14em] text-slate-500">
                                                  <tr>
                                                    <th className="w-[16%] px-3 py-2 text-right">SL</th>
                                                    <th className="w-[58%] px-3 py-2">Kệ</th>
                                                    <th className="w-[12%] px-3 py-2 text-right">Bớt</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {form.allocations.map((allocation) => {
                                                    const allocationLocationOptions = allLocationOptions;
                                                    return (
                                                      <tr className="border-t border-slate-200" key={allocation.id}>
                                                        <td className="px-3 py-3">
                                                          <input className={`${controlClass} text-right`} min="0" onChange={(event) => updateReceiveAllocation(line.purchase_order_line_id, item, allocation.id, { qty: event.target.value })} step="0.0001" type="number" value={allocation.qty} />
                                                        </td>
                                                        <td className="relative z-20 px-3 py-3">
                                                          <div className="flex gap-2">
                                                            <div className="min-w-0 flex-1">
                                                              <Select onChange={(value) => updateReceiveAllocation(line.purchase_order_line_id, item, allocation.id, { location_id: value, location_qr: "" })} options={allocationLocationOptions} value={allocation.location_id} />
                                                            </div>
                                                      <QrScannerButton
                                                        buttonClassName="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                                                        label={<ScanIcon />}
                                                        onScan={(value) =>
                                                          updateReceiveAllocation(line.purchase_order_line_id, item, allocation.id, {
                                                            location_qr: value.toUpperCase(),
                                                            location_id: "",
                                                            warehouse_id: "",
                                                          })
                                                        }
                                                      />
                                                    </div>
                                                        </td>
                                                        <td className="px-3 py-3 text-right">
                                                          <button className="text-sm font-medium text-slate-500 hover:text-rose-600" onClick={() => removeReceiveAllocation(line.purchase_order_line_id, item, allocation.id)} type="button">
                                                            Xóa
                                                    </button>
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                      <div className="text-sm text-slate-500">
                                        Đã phân bổ {formatQty(sumPutawayAllocations(form.allocations))} / {formatQty(Number(form.qty || 0))}.
                                      </div>
                                    </div>
                                  )}

                                  <div className="flex justify-end">
                                    <Button
                                      disabled={isSaving || remainingQty <= 0 || Number(form.qty || 0) <= 0}
                                      onClick={async () => {
                                        const receiptId = await ensureDirectReceiptBatch();
                                        if (!receiptId) return;
                                        await receiveOrderLine(line, receiptId);
                                      }}
                                      type="button"
                                    >
                                      Hoàn tất nhập kho
                                    </Button>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })() : (
                      <div className="pt-1 text-sm text-slate-500">Bấm vào một dòng để xem lịch sử nhập.</div>
                    )}
                  </div>
                  ) : (
                    <p className="text-sm text-slate-500">Chưa có đơn mua nào được chọn.</p>
                  )}
                </div>
              </PlainModal>
            ) : null}

            {isDeliveryConfirmModalOpen ? (
              <PlainModal
                onClose={() => {
                  setIsDeliveryConfirmModalOpen(false);
                  setActiveDeliveryConfirmLineId("");
                  setEditingDeliveryConfirmLineId("");
                }}
                title={selectedReceivingDeliveryReceipt ? `Xác nhận phiếu giao ${selectedReceivingDeliveryReceipt.delivery_receipt_code}` : "Xác nhận phiếu giao NCC"}
              >
                <div className="space-y-5">
                  {selectedReceivingDeliveryReceipt ? (
                    <>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{selectedReceivingDeliveryReceipt.delivery_receipt_code}</p>
                        <p className="mt-1 text-sm text-slate-500">
                          {vendorById.get(selectedReceivingDeliveryReceipt.vendor_id ?? "")?.vendor_name ?? "Chưa chọn NCC"} · {selectedReceivingDeliveryReceipt.receiver_label || "Chưa khai báo nơi nhận"}
                        </p>
                      </div>
                      <StatusBadge tone="primary">{deliveryReceiptStatusLabels[selectedReceivingDeliveryReceipt.status]}</StatusBadge>
                    </div>

                    {selectedReceivingDeliveryReceiptLines.length === 0 ? (
                      <p className="text-sm text-slate-500">Phiếu giao này chưa có dòng hàng.</p>
                    ) : (
                      <>
                        <div className="overflow-x-auto border-b border-slate-200 pb-4">
                          <table className="min-w-full table-fixed text-left text-sm">
                            <thead className="text-xs uppercase tracking-[0.16em] text-slate-500">
                              <tr>
                                <th className="w-[38%] px-3 py-2">Mặt hàng</th>
                                <th className="w-[18%] px-3 py-2">Loại nhận</th>
                                <th className="w-[11%] px-3 py-2 text-right">Giao</th>
                                <th className="w-[11%] px-3 py-2 text-right">Đã nhận</th>
                                <th className="w-[11%] px-3 py-2 text-right">Còn phiếu</th>
                                <th className="w-[11%] px-3 py-2 text-right">Còn đơn</th>
                              </tr>
                            </thead>
                            <tbody>
                              {selectedReceivingDeliveryReceiptLines.map((line) => {
                                const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
                                const requisitionLine = requisitionLineById.get(line.purchase_requisition_line_id) ?? null;
                                const remainingQty = getDeliveryReceiptLineOutstandingQty(line);
                                const orderRemainingQty = Math.max(Number(requisitionLine?.requested_qty ?? 0) - Number(requisitionLine?.received_qty ?? 0), 0);
                                const isActive = activeDeliveryConfirmLineId === line.purchase_delivery_receipt_line_id;
                                const latestDirectConfirmation =
                                  (directConfirmationRowsByDeliveryLineId.get(line.purchase_delivery_receipt_line_id) ?? [])[0] ?? null;
                                return (
                                  <tr
                                    className={`cursor-pointer border-t border-slate-200 ${isActive ? "bg-slate-50/70" : "hover:bg-slate-50/50"}`}
                                key={line.purchase_delivery_receipt_line_id}
                                onClick={() =>
                                      setActiveDeliveryConfirmLineId((current) => {
                                        const next = current === line.purchase_delivery_receipt_line_id ? "" : line.purchase_delivery_receipt_line_id;
                                        setEditingDeliveryConfirmLineId("");
                                        return next;
                                      })
                                    }
                                  >
                                    <td className="px-3 py-3">
                                      <div className="font-medium text-slate-900">{labelItem(item)}</div>
                                    </td>
                                    <td className="px-3 py-3 text-slate-600">
                                      <div>{deliveryModeLabels[line.delivery_mode ?? selectedReceivingDeliveryReceipt.delivery_mode]}</div>
                                      {line.delivery_mode !== "TO_WAREHOUSE" && latestDirectConfirmation ? (
                                        <div className="mt-1 text-xs font-medium text-teal-700">
                                          {directDeliveryStatusLabels[latestDirectConfirmation.direct_delivery_status]}
                                        </div>
                                      ) : null}
                                    </td>
                                    <td className="px-3 py-3 text-right text-slate-900">{formatQty(line.qty_sent)}</td>
                                    <td className="px-3 py-3 text-right text-slate-900">{formatQty(getDeliveryReceiptLineReceivedQty(line, directConfirmationRowsByDeliveryLineId))}</td>
                                    <td className={`px-3 py-3 text-right ${remainingQty > 0 ? "font-medium text-amber-700" : "text-slate-900"}`}>{formatQty(remainingQty)}</td>
                                    <td className="px-3 py-3 text-right text-slate-900">{formatQty(orderRemainingQty)}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {activeReceivingDeliveryLine ? (() => {
                          const line = activeReceivingDeliveryLine;
                          const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
                          const requisitionLine = requisitionLineById.get(line.purchase_requisition_line_id) ?? null;
                          const lineTracking = requisitionLine ? resolveLineTracking(requisitionLine, item) : deriveDefaultTracking(item);
                          const form = deliveryReceiveForms[line.purchase_delivery_receipt_line_id] ?? emptyDeliveryReceiveForm();
                          const remainingQty = getDeliveryReceiptLineOutstandingQty(line);
                          const hasQtyValue = hasEnteredQty(form.qtyReceived);
                          const parsedQtyReceived = parseEnteredQty(form.qtyReceived);
                          const isZeroQtyConfirmation = hasQtyValue && !Number.isNaN(parsedQtyReceived) && parsedQtyReceived === 0;
                          const canProceedWithQty =
                            remainingQty > 0 &&
                            hasQtyValue &&
                            !Number.isNaN(parsedQtyReceived) &&
                            parsedQtyReceived >= 0 &&
                            parsedQtyReceived <= remainingQty;
                          const isWarehouseReceipt = (line.delivery_mode ?? selectedReceivingDeliveryReceipt.delivery_mode) === "TO_WAREHOUSE";
                          const directConfirmationRows = directConfirmationRowsByDeliveryLineId.get(line.purchase_delivery_receipt_line_id) ?? [];
                          const matchingOrderLine =
                            purchaseOrderLines.find(
                              (row) =>
                                row.purchase_requisition_line_id === line.purchase_requisition_line_id &&
                                row.purchase_order_id === selectedOrder?.purchase_order_id,
                            ) ?? null;
                          const receiveHistoryRows = matchingOrderLine
                            ? (() => {
                                const allRows = visibleReceiptLines
                                  .filter((row) => row.purchase_order_line_id === matchingOrderLine.purchase_order_line_id)
                                  .map((row) => ({
                                    line: row,
                                    receipt: receiptById.get(row.purchase_receipt_id) ?? null,
                                  }))
                                  .sort((left, right) => String(left.line.created_at ?? "").localeCompare(String(right.line.created_at ?? "")));
                                const runnerRows = allRows.filter(
                                  (row) => row.receipt && (row.receipt.receipt_source_type ?? "DIRECT_SUPPLIER") === "RUNNER_DELIVERY",
                                );
                                return runnerRows.length > 0 ? runnerRows : allRows;
                              })()
                            : [];
                          const latestDirectConfirmation = directConfirmationRows[0] ?? null;

                          return (
                            <div className="space-y-4 pt-1">
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 border-b border-slate-200">
                                  {remainingQty > 0 ? (
                                    <button
                                      className={`border-b-2 px-1 py-2 text-sm ${editingReceivingDeliveryLine?.purchase_delivery_receipt_line_id === line.purchase_delivery_receipt_line_id ? "border-teal-700 font-medium text-slate-900" : "border-transparent text-slate-500 hover:text-slate-700"}`}
                                      onClick={() => startDeliveryReceiptCreate(line.purchase_delivery_receipt_line_id)}
                                      type="button"
                                    >
                                      Tạo phiếu
                                    </button>
                                  ) : null}
                                  <button
                                    className={`border-b-2 px-1 py-2 text-sm ${editingReceivingDeliveryLine?.purchase_delivery_receipt_line_id === line.purchase_delivery_receipt_line_id ? "border-transparent text-slate-500 hover:text-slate-700" : "border-teal-700 font-medium text-slate-900"}`}
                                    onClick={() => setEditingDeliveryConfirmLineId("")}
                                    type="button"
                                  >
                                    Lịch sử
                                  </button>
                                </div>
                                <button
                                  className="text-sm font-medium text-slate-500 hover:text-slate-900"
                                  onClick={() => {
                                    setActiveDeliveryConfirmLineId("");
                                    setEditingDeliveryConfirmLineId("");
                                  }}
                                  type="button"
                                >
                                  Đóng
                                </button>
                              </div>

                              <div className="overflow-x-auto border border-slate-200">
                                  <table className="min-w-full table-fixed text-left text-sm">
                                    <thead className="bg-slate-50 text-xs uppercase tracking-[0.14em] text-slate-500">
                                      <tr>
                                        {isWarehouseReceipt ? (
                                          <>
                                            <th className="w-[18%] px-3 py-2">Ngày nhập</th>
                                            <th className="w-[12%] px-3 py-2 text-right">SL nhận</th>
                                            <th className="w-[18%] px-3 py-2 text-right">Kho</th>
                                            <th className="w-[18%] px-3 py-2 text-right">Kệ</th>
                                            <th className="w-[34%] px-3 py-2">Ghi chú</th>
                                          </>
                                        ) : (
                                          <>
                                            <th className="w-[18%] px-3 py-2">Ngày xác nhận</th>
                                            <th className="w-[12%] px-3 py-2 text-right">SL</th>
                                            <th className="w-[22%] px-3 py-2">Hình thức</th>
                                            <th className="w-[20%] px-3 py-2">Người nhận</th>
                                            <th className="w-[28%] px-3 py-2">Ghi chú</th>
                                          </>
                                        )}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {isWarehouseReceipt ? receiveHistoryRows.length === 0 && !hasZeroReceiveConfirmation(line.note) : directConfirmationRows.length === 0 && !hasZeroReceiveConfirmation(line.note) ? (
                                        <tr>
                                          <td className="px-3 py-3 text-slate-500" colSpan={5}>Chưa có lần xác nhận nào cho dòng này.</td>
                                        </tr>
                                      ) : (
                                        isWarehouseReceipt ? (
                                          <>
                                            {receiveHistoryRows.map(({ line: historyLine, receipt }) => (
                                              <tr className="border-t border-slate-200" key={historyLine.purchase_receipt_line_id}>
                                                <td className="px-3 py-3 text-slate-700">{formatOperationDate(historyLine.created_at ?? receipt?.received_at ?? null) || "-"}</td>
                                                <td className="px-3 py-3 text-right text-slate-900">{formatQty(historyLine.qty_received)}</td>
                                                <td className="px-3 py-3 text-right text-slate-700">{warehouseById.get(historyLine.warehouse_id)?.warehouse_code ?? "-"}</td>
                                                <td className="px-3 py-3 text-right text-slate-700">{locationById.get(historyLine.location_id)?.location_code ?? "-"}</td>
                                                <td className="px-3 py-3 text-slate-500">{historyLine.unit_cost > 0 ? `Đơn giá ${formatMoney(historyLine.unit_cost)}` : "-"}</td>
                                              </tr>
                                            ))}
                                            {hasZeroReceiveConfirmation(line.note) ? (
                                              <tr className="border-t border-slate-200">
                                                <td className="px-3 py-3 text-slate-700">-</td>
                                                <td className="px-3 py-3 text-right text-slate-900">0</td>
                                                <td className="px-3 py-3 text-right text-slate-700">-</td>
                                                <td className="px-3 py-3 text-right text-slate-700">-</td>
                                                <td className="px-3 py-3 text-slate-500">Đã xác nhận không nhận hàng.</td>
                                              </tr>
                                            ) : null}
                                          </>
                                        ) : (
                                          <>
                                            {directConfirmationRows.map((confirmation) => (
                                              <tr className="border-t border-slate-200" key={confirmation.purchase_delivery_direct_confirmation_id}>
                                                <td className="px-3 py-3 text-slate-700">{formatOperationDate(confirmation.confirmed_at) || "-"}</td>
                                                <td className="px-3 py-3 text-right text-slate-900">{formatQty(confirmation.confirmed_qty)}</td>
                                                <td className="px-3 py-3 text-slate-700">
                                                  {directDeliveryAfterUseLabels[confirmation.after_delivery_action]} · {directDeliveryStatusLabels[confirmation.direct_delivery_status]}
                                                </td>
                                                <td className="px-3 py-3 text-slate-700">{confirmation.receiver_name || "-"}</td>
                                                <td className="px-3 py-3 text-slate-500">{confirmation.notes || "-"}</td>
                                              </tr>
                                            ))}
                                            {hasZeroReceiveConfirmation(line.note) ? (
                                              <tr className="border-t border-slate-200">
                                                <td className="px-3 py-3 text-slate-700">-</td>
                                                <td className="px-3 py-3 text-right text-slate-900">0</td>
                                                <td className="px-3 py-3 text-slate-700">Không nhận hàng</td>
                                                <td className="px-3 py-3 text-slate-700">-</td>
                                                <td className="px-3 py-3 text-slate-500">Đã xác nhận không nhận hàng.</td>
                                              </tr>
                                            ) : null}
                                          </>
                                        )
                                      )}
                                    </tbody>
                                  </table>
                                </div>

                              {!isWarehouseReceipt && latestDirectConfirmation ? (
                                <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                                  Đã xác nhận {directDeliveryAfterUseLabels[latestDirectConfirmation.after_delivery_action].toLowerCase()} cho{" "}
                                  <span className="font-semibold">{latestDirectConfirmation.receiver_name || "người nhận trực tiếp"}</span>
                                  . Trạng thái hiện tại:{" "}
                                  <span className="font-semibold">{directDeliveryStatusLabels[latestDirectConfirmation.direct_delivery_status]}</span>
                                  {latestDirectConfirmation.expected_return_at
                                    ? ` · Dự kiến thu hồi ${formatOperationDate(latestDirectConfirmation.expected_return_at)}`
                                    : ""}
                                </div>
                              ) : null}

                              {editingReceivingDeliveryLine?.purchase_delivery_receipt_line_id === line.purchase_delivery_receipt_line_id && remainingQty > 0 ? (
                                <div className="space-y-4">
                                  <div className="text-sm font-medium text-slate-900">B1. Xác nhận số lượng thực nhận</div>
                                  <div className={`grid gap-3 ${isWarehouseReceipt ? "md:grid-cols-[180px_minmax(0,1fr)]" : "md:grid-cols-[180px_minmax(0,1fr)]"}`}>
                                    <Field label="SL xác nhận">
                                      <input className={controlClass} min="0" onChange={(event) => updateDeliveryReceiveForm(line.purchase_delivery_receipt_line_id, { qtyReceived: event.target.value })} step="0.0001" type="number" value={form.qtyReceived} />
                                    </Field>
                                    {isWarehouseReceipt ? (
                                      <Field label="Ghi chú nhận kho">
                                        <input className={controlClass} onChange={(event) => updateDeliveryReceiveForm(line.purchase_delivery_receipt_line_id, { confirmNote: event.target.value })} value={form.confirmNote} />
                                      </Field>
                                    ) : (
                                      <Field label="Người nhận thực tế">
                                        <input className={controlClass} onChange={(event) => updateDeliveryReceiveForm(line.purchase_delivery_receipt_line_id, { receiverName: event.target.value })} value={form.receiverName} />
                                      </Field>
                                    )}
                                  </div>

                                  {isWarehouseReceipt ? (
                                    !form.showPutawayStep ? (
                                      <div className="flex justify-end border-t border-slate-200 pt-3">
                                        <Button
                                          disabled={isSaving || !canProceedWithQty}
                                          onClick={() => {
                                            if (isZeroQtyConfirmation) {
                                              void receiveDeliveryLine(line);
                                              return;
                                            }
                                            if (requiresIdentityTracking(lineTracking, item)) {
                                              prepareDeliveryIdentityRows(line.purchase_delivery_receipt_line_id, item, lineTracking, parsedQtyReceived);
                                            } else {
                                              updateDeliveryReceiveForm(line.purchase_delivery_receipt_line_id, { showPutawayStep: true });
                                            }
                                            requestAnimationFrame(() => {
                                              document.getElementById(`delivery-putaway-${line.purchase_delivery_receipt_line_id}`)?.scrollIntoView({
                                                behavior: "smooth",
                                                block: "start",
                                              });
                                            });
                                          }}
                                          type="button"
                                          variant="outline"
                                        >
                                          {isZeroQtyConfirmation ? "Xác nhận không nhận" : "Nhập kho"}
                                        </Button>
                                      </div>
                                    ) : (
                                      <div className="space-y-3 border-t border-slate-200 pt-4" id={`delivery-putaway-${line.purchase_delivery_receipt_line_id}`}>
                                      <div className="text-sm font-medium text-slate-900">B2. Nhập kho</div>
                                      {requiresIdentityTracking(lineTracking, item) ? (
                                          <div className="space-y-3">
                                            {identityHelpText(lineTracking, item) ? <p className="text-sm text-slate-500">{identityHelpText(lineTracking, item)}</p> : null}
                                            {resolveIdentityMode(lineTracking, item) === "QR" || resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? (
                                              <div className="flex flex-wrap items-center gap-3">
                                                <Button
                                                  onClick={() => void prepareDeliveryIdentityCodes(line.purchase_delivery_receipt_line_id, item, parsedQtyReceived)}
                                                  type="button"
                                                  variant="outline"
                                                >
                                                  Tạo và in mã QR
                                                </Button>
                                                <span className="text-sm text-slate-500">
                                                  Sẽ sinh đủ mã QR nội bộ theo SL xác nhận rồi mở in ngay trước khi nhập kho vào kệ.
                                                </span>
                                              </div>
                                            ) : null}
                                            <div className="overflow-visible rounded-3xl border border-slate-200">
                                              <div
                                                className={`grid gap-0 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase tracking-[0.28em] text-slate-500 ${
                                                  resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL"
                                                    ? "grid-cols-[minmax(180px,1fr)_minmax(180px,1fr)_minmax(220px,1.2fr)]"
                                                    : "grid-cols-[minmax(180px,1fr)_minmax(220px,1.2fr)]"
                                                }`}
                                              >
                                                <div>{resolveIdentityMode(lineTracking, item) === "QR" ? "QR" : resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? "QR" : "Serial"}</div>
                                                {resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? <div>Serial</div> : null}
                                                <div>Kệ</div>
                                              </div>
                                              {form.identity_rows.map((row) => {
                                                const rowLocationOptions = allLocationOptions;
                                                return (
                                                  <div
                                                    className={`grid gap-0 border-t border-slate-200 px-4 py-3 ${
                                                      resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL"
                                                        ? "grid-cols-[minmax(180px,1fr)_minmax(180px,1fr)_minmax(220px,1.2fr)]"
                                                        : "grid-cols-[minmax(180px,1fr)_minmax(220px,1.2fr)]"
                                                    }`}
                                                    key={row.id}
                                                  >
                                                    <div className="pr-3">
                                                      {resolveIdentityMode(lineTracking, item) === "QR" || resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? (
                                                        <input className={controlClass} readOnly value={row.qr_code} />
                                                      ) : (
                                                        <input
                                                          className={controlClass}
                                                          onChange={(event) =>
                                                            updateDeliveryIdentityRow(line.purchase_delivery_receipt_line_id, item, lineTracking, row.id, {
                                                              serial_no: event.target.value,
                                                            })
                                                          }
                                                          placeholder="Nhập serial"
                                                          value={row.serial_no}
                                                        />
                                                      )}
                                                    </div>
                                                    {resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? (
                                                      <div className="pr-3">
                                                        <input
                                                          className={controlClass}
                                                          onChange={(event) =>
                                                            updateDeliveryIdentityRow(line.purchase_delivery_receipt_line_id, item, lineTracking, row.id, {
                                                              serial_no: event.target.value,
                                                            })
                                                          }
                                                          placeholder="Nhập serial"
                                                          value={row.serial_no}
                                                        />
                                                      </div>
                                                    ) : null}
                                                    <div className="pr-3">
                                                      <div className="flex gap-2">
                                                        <div className="min-w-0 flex-1">
                                                          <Select
                                                            onChange={(value) =>
                                                              updateDeliveryIdentityRow(line.purchase_delivery_receipt_line_id, item, lineTracking, row.id, {
                                                                location_id: value,
                                                              })
                                                            }
                                                            options={rowLocationOptions}
                                                            value={row.location_id}
                                                          />
                                                        </div>
                                                        <QrScannerButton
                                                          buttonClassName="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                                                          label={<ScanIcon />}
                                                          onScan={(value) =>
                                                            updateDeliveryIdentityRow(
                                                              line.purchase_delivery_receipt_line_id,
                                                              item,
                                                              lineTracking,
                                                              row.id,
                                                              buildIdentityScanPatch(
                                                                value.toUpperCase(),
                                                                resolveIdentityMode(lineTracking, item) ?? "QR",
                                                                locationByQrCode,
                                                              ),
                                                            )
                                                          }
                                                        />
                                                      </div>
                                                    </div>
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="space-y-3">
                                            <div className="flex items-center justify-between gap-3">
                                              <p className="text-sm font-medium text-slate-900">Bảng nhập kho</p>
                                              <Button onClick={() => addDeliveryAllocation(line.purchase_delivery_receipt_line_id)} type="button" variant="outline">
                                                + Thêm dòng
                                              </Button>
                                            </div>
                                            <div className="overflow-x-auto border border-slate-200">
                                              <table className="min-w-full table-fixed text-left text-sm">
                                                <thead className="bg-slate-50 text-xs uppercase tracking-[0.14em] text-slate-500">
                                                  <tr>
                                                    <th className="w-[16%] px-3 py-2 text-right">SL</th>
                                                    <th className="w-[58%] px-3 py-2">Kệ</th>
                                                    <th className="w-[12%] px-3 py-2 text-right">Bớt</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {form.allocations.map((allocation) => {
                                                    const allocationLocationOptions = allLocationOptions;
                                                    return (
                                                      <tr className="border-t border-slate-200" key={allocation.id}>
                                                        <td className="px-3 py-3">
                                                          <input className={`${controlClass} text-right`} min="0" onChange={(event) => updateDeliveryAllocation(line.purchase_delivery_receipt_line_id, allocation.id, { qty: event.target.value })} step="0.0001" type="number" value={allocation.qty} />
                                                        </td>
                                                        <td className="px-3 py-3">
                                                          <div className="flex gap-2">
                                                            <div className="min-w-0 flex-1">
                                                              <Select onChange={(value) => updateDeliveryAllocation(line.purchase_delivery_receipt_line_id, allocation.id, { location_id: value, location_qr: "" })} options={allocationLocationOptions} value={allocation.location_id} />
                                                            </div>
                                                            <QrScannerButton
                                                              buttonClassName="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"
                                                              label={<ScanIcon />}
                                                              onScan={(value) =>
                                                                updateDeliveryAllocation(line.purchase_delivery_receipt_line_id, allocation.id, {
                                                                  location_qr: value.toUpperCase(),
                                                                  location_id: "",
                                                                  warehouse_id: "",
                                                                })
                                                              }
                                                            />
                                                          </div>
                                                        </td>
                                                        <td className="px-3 py-3 text-right">
                                                          <button className="text-sm font-medium text-slate-500 hover:text-rose-600" onClick={() => removeDeliveryAllocation(line.purchase_delivery_receipt_line_id, allocation.id)} type="button">
                                                            Xóa
                                                          </button>
                                                        </td>
                                                      </tr>
                                                    );
                                                  })}
                                                </tbody>
                                              </table>
                                            </div>
                                            <div className="text-sm text-slate-500">
                                              Đã phân bổ {formatQty(sumPutawayAllocations(form.allocations))} / {formatQty(hasQtyValue && !Number.isNaN(parsedQtyReceived) ? parsedQtyReceived : 0)}.
                                            </div>
                                          </div>
                                        )}

                                        <div className="flex justify-end">
                                          <Button disabled={isSaving || !canProceedWithQty} onClick={() => void receiveDeliveryLine(line)} type="button">
                                            Hoàn tất nhập kho
                                          </Button>
                                        </div>
                                      </div>
                                    )
                                  ) : (
                                    !form.showPutawayStep ? (
                                      <div className="flex justify-end border-t border-slate-200 pt-3">
                                        <Button
                                          disabled={isSaving || !canProceedWithQty}
                                          onClick={() => {
                                            if (isZeroQtyConfirmation) {
                                              void receiveDeliveryLine(line);
                                              return;
                                            }
                                            const hasRunnerActivations =
                                              (directActivationRowsByDeliveryLineId.get(line.purchase_delivery_receipt_line_id)?.length ?? 0) > 0;
                                            if (requiresIdentityTracking(lineTracking, item) && !hasRunnerActivations) {
                                              prepareDeliveryIdentityRows(line.purchase_delivery_receipt_line_id, item, lineTracking, parsedQtyReceived);
                                            } else {
                                              updateDeliveryReceiveForm(line.purchase_delivery_receipt_line_id, { showPutawayStep: true });
                                            }
                                            requestAnimationFrame(() => {
                                              document.getElementById(`delivery-direct-${line.purchase_delivery_receipt_line_id}`)?.scrollIntoView({
                                                behavior: "smooth",
                                                block: "start",
                                              });
                                            });
                                          }}
                                          type="button"
                                          variant="outline"
                                        >
                                          {isZeroQtyConfirmation ? "Xác nhận không nhận" : "Chuẩn bị giao trực tiếp"}
                                        </Button>
                                      </div>
                                    ) : (
                                      <div className="space-y-4 border-t border-slate-200 pt-4" id={`delivery-direct-${line.purchase_delivery_receipt_line_id}`}>
                                        <div className="text-sm font-medium text-slate-900">B2. Giao trực tiếp / bàn giao</div>
                                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                                          <Field label="Hình thức sau giao">
                                            <Select
                                              includeBlank={false}
                                              onChange={(value) =>
                                                updateDeliveryReceiveForm(line.purchase_delivery_receipt_line_id, {
                                                  afterDeliveryAction: value as DirectDeliveryAfterUse,
                                                })
                                              }
                                              options={[
                                                { label: directDeliveryAfterUseLabels.USE_NOW, value: "USE_NOW" },
                                                { label: directDeliveryAfterUseLabels.LOAN_HANDOVER, value: "LOAN_HANDOVER" },
                                              ]}
                                              value={form.afterDeliveryAction}
                                            />
                                          </Field>
                                          <Field label="Lĩnh vực nhận">
                                            <Select onChange={(value) => updateDeliveryReceiveForm(line.purchase_delivery_receipt_line_id, { receiverDepartmentId: value })} options={departmentOptions} value={form.receiverDepartmentId} />
                                          </Field>
                                          <Field label="Ngày dự kiến thu hồi">
                                            <input
                                              className={controlClass}
                                              disabled={form.afterDeliveryAction !== "LOAN_HANDOVER"}
                                              onChange={(event) => updateDeliveryReceiveForm(line.purchase_delivery_receipt_line_id, { expectedReturnAt: event.target.value })}
                                              type="date"
                                              value={form.expectedReturnAt}
                                            />
                                          </Field>
                                          <Field label="Ghi chú giao trực tiếp">
                                            <input className={controlClass} onChange={(event) => updateDeliveryReceiveForm(line.purchase_delivery_receipt_line_id, { confirmNote: event.target.value })} value={form.confirmNote} />
                                          </Field>
                                        </div>

                                        {requiresIdentityTracking(lineTracking, item) ? (
                                          <div className="space-y-3">
                                            {identityHelpText(lineTracking, item) ? <p className="text-sm text-slate-500">{identityHelpText(lineTracking, item)}</p> : null}
                                            {(resolveIdentityMode(lineTracking, item) === "QR" || resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL") &&
                                            (directActivationRowsByDeliveryLineId.get(line.purchase_delivery_receipt_line_id)?.length ?? 0) === 0 ? (
                                              <div className="flex flex-wrap items-center gap-3">
                                                <Button
                                                  onClick={() => void prepareDeliveryIdentityCodes(line.purchase_delivery_receipt_line_id, item, parsedQtyReceived)}
                                                  type="button"
                                                  variant="outline"
                                                >
                                                  Tạo mã QR giao trực tiếp
                                                </Button>
                                                <span className="text-sm text-slate-500">Sinh bộ QR giao thẳng rồi ghi nhận đúng món nào đã bàn giao.</span>
                                              </div>
                                            ) : null}
                                            {(directActivationRowsByDeliveryLineId.get(line.purchase_delivery_receipt_line_id)?.length ?? 0) > 0 ? (
                                              <p className="text-sm text-teal-700">
                                                Runner đã kích hoạt sẵn {(directActivationRowsByDeliveryLineId.get(line.purchase_delivery_receipt_line_id) ?? []).length} tem QR cho phần giao trực tiếp này.
                                                {resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? " Thủ kho chỉ cần bổ sung serial nếu còn thiếu." : ""}
                                              </p>
                                            ) : null}
                                            <div className="overflow-x-auto rounded-3xl border border-slate-200">
                                              <div
                                                className={`grid gap-0 bg-slate-50 px-4 py-3 text-xs font-semibold uppercase tracking-[0.28em] text-slate-500 ${
                                                  resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL"
                                                    ? "grid-cols-[minmax(180px,1fr)_minmax(180px,1fr)]"
                                                    : "grid-cols-[minmax(180px,1fr)]"
                                                }`}
                                              >
                                                <div>{resolveIdentityMode(lineTracking, item) === "QR" ? "QR" : resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? "QR" : "Serial"}</div>
                                                {resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? <div>Serial</div> : null}
                                              </div>
                                              {form.identity_rows.map((row) => (
                                                <div
                                                  className={`grid gap-0 border-t border-slate-200 px-4 py-3 ${
                                                    resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL"
                                                      ? "grid-cols-[minmax(180px,1fr)_minmax(180px,1fr)]"
                                                      : "grid-cols-[minmax(180px,1fr)]"
                                                  }`}
                                                  key={row.id}
                                                >
                                                  <div className="pr-3">
                                                    {resolveIdentityMode(lineTracking, item) === "QR" || resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? (
                                                      <input className={controlClass} readOnly value={row.qr_code} />
                                                    ) : (
                                                      <input
                                                        className={controlClass}
                                                        onChange={(event) =>
                                                          updateDeliveryIdentityRow(line.purchase_delivery_receipt_line_id, item, lineTracking, row.id, {
                                                            serial_no: event.target.value,
                                                          })
                                                        }
                                                        placeholder="Nhập serial"
                                                        value={row.serial_no}
                                                      />
                                                    )}
                                                  </div>
                                                  {resolveIdentityMode(lineTracking, item) === "QR_AND_SERIAL" ? (
                                                    <div className="pr-3">
                                                      <input
                                                        className={controlClass}
                                                        onChange={(event) =>
                                                          updateDeliveryIdentityRow(line.purchase_delivery_receipt_line_id, item, lineTracking, row.id, {
                                                            serial_no: event.target.value,
                                                          })
                                                        }
                                                        placeholder="Nhập serial"
                                                        value={row.serial_no}
                                                      />
                                                    </div>
                                                  ) : null}
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        ) : null}

                                        <div className="flex justify-end">
                                          <Button disabled={isSaving || !canProceedWithQty} onClick={() => void receiveDeliveryLine(line)} type="button">
                                            {form.afterDeliveryAction === "LOAN_HANDOVER" ? "Xác nhận bàn giao trực tiếp" : "Xác nhận giao trực tiếp dùng ngay"}
                                          </Button>
                                        </div>
                                      </div>
                                    )
                                  )}
                                </div>
                              ) : null}
                            </div>
                          );
                        })() : (
                          <div className="pt-1 text-sm text-slate-500">Bấm vào một dòng để xem lịch sử nhập.</div>
                        )}
                      </>
                    )}
                    </>
                  ) : (
                    <p className="text-sm text-slate-500">Chọn một phiếu giao để xác nhận.</p>
                  )}
                </div>
              </PlainModal>
            ) : null}
          </section>
        </SectionShell>
      ) : null}

      {visibleActiveView === "LABELS" ? (
        <SectionShell>
          <section className="space-y-6">
            <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-2xl font-semibold text-slate-950">Tem QR</h2>
              <div className="w-full sm:w-72">
                <Field label="Kho">
                  <Select includeBlank={false} onChange={setSelectedLabelWarehouseId} options={labelWarehouseOptions} value={selectedLabelWarehouseId} />
                </Field>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h3 className="text-lg font-semibold text-slate-950">Tem vị trí</h3>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => void printLabelsDirect("Tem vị trí", selectedLocationLabels.map((location) => {
                    const warehouse = warehouseById.get(location.warehouse_id);
                    return {
                      caption: location.location_code,
                      code: location.location_code,
                      description: location.location_name,
                      qrValue: location.qr_code ?? "",
                      topLabel: warehouse?.warehouse_code ?? "",
                    };
                  }))} type="button">
                    In tem đã chọn
                  </Button>
                </div>
              </div>

              {printableLocations.length > 0 ? (
                <div className="divide-y divide-slate-200">
                  <div className="hidden grid-cols-[48px_minmax(160px,0.8fr)_minmax(220px,1fr)_minmax(260px,1.4fr)] gap-4 bg-slate-50 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500 md:grid">
                    <div>
                      <input
                        checked={selectedLocationLabelIds === null || selectedLocationLabels.length === printableLocations.length}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700"
                        onChange={(event) => setSelectedLocationLabelIds(event.target.checked ? null : [])}
                        type="checkbox"
                      />
                    </div>
                    <div>Kho</div>
                    <div>Mã tem</div>
                    <div>Vị trí</div>
                  </div>
                  {printableLocations.slice(0, 12).map((location) => {
                    const warehouse = warehouseById.get(location.warehouse_id);
                    const isSelected = selectedLocationLabelIds === null ? true : selectedLocationLabelIds.includes(location.location_id);
                    return (
                      <label className="grid cursor-pointer gap-2 px-4 py-4 text-sm transition hover:bg-slate-50 md:grid-cols-[48px_minmax(160px,0.8fr)_minmax(220px,1fr)_minmax(260px,1.4fr)] md:items-center md:gap-4" key={location.location_id}>
                        <input
                          checked={isSelected}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700"
                          onChange={() =>
                            setSelectedLocationLabelIds((current) =>
                              toggleSelection(
                                current,
                                printableLocations.map((row) => row.location_id),
                                location.location_id,
                              ),
                            )
                          }
                          type="checkbox"
                        />
                        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700">{warehouse?.warehouse_code}</div>
                        <div className="font-semibold text-slate-950">{location.location_code}</div>
                        <div className="text-slate-600">{location.location_name}</div>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-slate-500">Không có vị trí nào để in.</p>
              )}
            </div>

            <div className="space-y-3 border-t border-slate-200 pt-5">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <h3 className="min-w-24 whitespace-nowrap text-lg font-semibold text-slate-950">Tem pool</h3>
                  <input aria-label="Số tem pool" className={`${controlClass} w-full text-center sm:w-52`} min="1" onChange={(event) => setPoolLabelQty(event.target.value)} step="1" type="number" value={poolLabelQty} />
                  <Button onClick={() => void createDirectDeliveryQrPoolLabels()} type="button">
                    Tạo & in tem pool
                  </Button>
                  <div className="w-full sm:w-40">
                    <Select
                      includeBlank={false}
                      onChange={(value) => {
                        setPoolPrintStatusFilter(value as "ALL" | "UNPRINTED" | "PRINTED");
                        setSelectedPoolLabelIds(null);
                      }}
                      options={poolPrintStatusOptions}
                      value={poolPrintStatusFilter}
                    />
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    onClick={() => {
                      void (async () => {
                        await printLabelsDirect(
                        "Pool tem giao trực tiếp",
                        selectedPoolLabels.map((row) => {
                          return {
                            caption: row.qr_code,
                            code: row.qr_code,
                            description: "Tem trắng giao trực tiếp",
                            qrValue: row.qr_code,
                            topLabel: "POOL",
                          };
                        }),
                        );
                        await markDirectPoolRowsPrinted(selectedPoolLabels);
                      })();
                    }}
                    type="button"
                    variant="outline"
                  >
                    In tem pool đã chọn
                  </Button>
                </div>
              </div>
              {printableDirectPoolRows.length > 0 ? (
                <div className="divide-y divide-slate-200">
                  <div className="hidden grid-cols-[48px_minmax(240px,1fr)_minmax(150px,0.7fr)_minmax(130px,0.6fr)_minmax(220px,1fr)] gap-4 bg-slate-50 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500 md:grid">
                    <div>
                      <input
                        checked={selectedPoolLabelIds === null || selectedPoolLabels.length === printableDirectPoolRows.length}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700"
                        onChange={(event) => setSelectedPoolLabelIds(event.target.checked ? null : [])}
                        type="checkbox"
                      />
                    </div>
                    <div>Mã pool</div>
                    <div>Trạng thái</div>
                    <div>In</div>
                    <div>Ghi chú</div>
                  </div>
                  <div className="max-h-[520px] overflow-y-auto">
                    {printableDirectPoolRows.slice(0, 24).map((row) => {
                      const isSelected = selectedPoolLabelIds === null ? true : selectedPoolLabelIds.includes(row.direct_delivery_qr_pool_id);
                      return (
                        <label className="grid cursor-pointer gap-2 px-4 py-4 text-sm transition hover:bg-slate-50 md:grid-cols-[48px_minmax(240px,1fr)_minmax(150px,0.7fr)_minmax(130px,0.6fr)_minmax(220px,1fr)] md:items-center md:gap-4" key={row.direct_delivery_qr_pool_id}>
                          <input
                            checked={isSelected}
                            className="h-4 w-4 rounded border-slate-300 text-teal-700"
                            onChange={() =>
                              setSelectedPoolLabelIds((current) =>
                                toggleSelection(
                                  current,
                                  printableDirectPoolRows.map((poolRow) => poolRow.direct_delivery_qr_pool_id),
                                  row.direct_delivery_qr_pool_id,
                                ),
                              )
                            }
                            type="checkbox"
                          />
                          <div className="font-semibold text-slate-950">{row.qr_code}</div>
                          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-700">{directPoolStatusLabels[row.status]}</div>
                          <div className={row.printed_at ? "font-semibold text-slate-700" : "font-semibold text-amber-700"}>
                            {row.printed_at ? "Đã in" : "Chưa in"}
                          </div>
                          <div className="text-slate-600">
                            {row.printed_at ? `In ${Number(row.print_count ?? 0)} lần` : "Tem trắng giao trực tiếp"}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">Chưa có pool tem QR giao trực tiếp.</p>
              )}
            </div>

            {selectedReceiptLines.some((row) => (serialUnitsByReceiptLine.get(row.purchase_receipt_line_id) ?? []).length > 0) ? (
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <h3 className="text-lg font-semibold text-slate-950">Tem serial vừa nhập</h3>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() =>
                        void printLabelsDirect(
                          "Tem serial",
                          selectedSerialLabels.map((serial) => {
                            const item = itemById.get(serial.item_id);
                            const warehouse = warehouseById.get(serial.warehouse_id);
                            const location = locationById.get(serial.location_id);
                            return {
                              caption: serial.serial_no ?? serial.qr_code,
                              code: serial.serial_no ?? serial.qr_code,
                              description: `${warehouse?.warehouse_code ?? ""} · ${location?.location_code ?? ""}`,
                              qrValue: serial.qr_code,
                              topLabel: item?.item_code ?? "",
                            };
                          }),
                        )
                      }
                      type="button"
                    >
                      In serial đã chọn
                    </Button>
                  </div>
                </div>
                <div className="divide-y divide-slate-200">
                  <div className="hidden grid-cols-[48px_minmax(220px,1fr)_minmax(220px,1fr)_minmax(180px,0.8fr)] gap-4 bg-slate-50 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500 md:grid">
                    <div>
                      <input
                        checked={selectedSerialLabelIds === null || selectedSerialLabels.length === printableSerialUnits.length}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700"
                        onChange={(event) => setSelectedSerialLabelIds(event.target.checked ? null : [])}
                        type="checkbox"
                      />
                    </div>
                    <div>Serial/QR</div>
                    <div>Mặt hàng</div>
                    <div>Vị trí</div>
                  </div>
                  {printableSerialUnits.map((serial) => {
                    const item = itemById.get(serial.item_id);
                    const warehouse = warehouseById.get(serial.warehouse_id);
                    const location = locationById.get(serial.location_id);
                    const isSelected = selectedSerialLabelIds === null ? true : selectedSerialLabelIds.includes(serial.serial_unit_id);
                    return (
                      <label className="grid cursor-pointer gap-2 px-4 py-4 text-sm transition hover:bg-slate-50 md:grid-cols-[48px_minmax(220px,1fr)_minmax(220px,1fr)_minmax(180px,0.8fr)] md:items-center md:gap-4" key={serial.serial_unit_id}>
                        <input
                          checked={isSelected}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700"
                          onChange={() =>
                            setSelectedSerialLabelIds((current) =>
                              toggleSelection(
                                current,
                                printableSerialUnits.map((row) => row.serial_unit_id),
                                serial.serial_unit_id,
                              ),
                            )
                          }
                          type="checkbox"
                        />
                        <div className="font-semibold text-slate-950">{serial.serial_no || serial.qr_code}</div>
                        <div className="text-slate-600">{item?.item_name ?? item?.item_code ?? "-"}</div>
                        <div className="text-slate-600">{warehouse?.warehouse_code} · {location?.location_code}</div>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </section>
        </SectionShell>
      ) : null}

      {visibleActiveView === "VENDOR_RECONCILE" ? (
        <SectionShell>
          <section className="space-y-5">
            <div className="border-b border-slate-200 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SectionHeader title="Đối chiếu NCC" />
                <div className="flex flex-wrap items-center gap-2">
                  {vendorDebtHasClosedRows ? (
                    <span className="text-sm font-semibold text-teal-700">Đã chốt</span>
                  ) : null}
                  <Button
                    disabled={isSaving || !vendorDebtVendorId || vendorDebtFilteredRows.length === 0 || vendorDebtMissingSavedCount > 0 || vendorDebtHasClosedRows}
                    onClick={() => void closeVendorDebtReconciliation()}
                    type="button"
                  >
                    Chốt đối chiếu
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid gap-4 border-b border-slate-200 pb-4 md:grid-cols-[minmax(240px,1fr)_160px_160px]">
              <Field label="NCC">
                <Select includeBlank onChange={setVendorDebtVendorId} options={vendorDebtVendorOptions} value={vendorDebtVendorId} />
              </Field>
              <Field label="Từ ngày">
                <input className={controlClass} onChange={(event) => setVendorDebtDateFrom(event.target.value)} type="date" value={vendorDebtDateFrom} />
              </Field>
              <Field label="Đến ngày">
                <input className={controlClass} onChange={(event) => setVendorDebtDateTo(event.target.value)} type="date" value={vendorDebtDateTo} />
              </Field>
            </div>
            {isAdmin && vendorDebtHasClosedRows ? (
              <div className="grid gap-3 border-b border-slate-200 pb-4 md:grid-cols-[minmax(240px,1fr)_auto]">
                <input
                  className={controlClass}
                  onChange={(event) => setVendorDebtUnlockReason(event.target.value)}
                  placeholder="Lý do mở khóa"
                  value={vendorDebtUnlockReason}
                />
                <Button disabled={isSaving} onClick={() => void unlockVendorDebtReconciliation()} type="button" variant="outline">
                  Mở khóa
                </Button>
              </div>
            ) : null}
            {vendorDebtHasClosedRows ? (
              <p className="border-b border-slate-200 pb-4 text-sm font-medium text-amber-700">
                Kỳ đang chọn trùng kỳ đã khóa: {vendorDebtOverlappingPeriodLocks.map((lock) => `${lock.period_from} đến ${lock.period_to}`).join(", ")}.
              </p>
            ) : null}

            {!vendorDebtVendorId ? (
              <p className="py-4 text-sm text-slate-500">Chọn NCC và kỳ đối chiếu để xem bảng công nợ.</p>
            ) : vendorDebtFilteredRows.length === 0 ? (
              <p className="py-4 text-sm text-slate-500">Không có phiếu giao trong kỳ đã chọn.</p>
            ) : (
              <div className="overflow-x-auto border-y border-slate-200">
                <table className="min-w-[1160px] table-fixed text-left text-sm">
                  <thead className={flatTableHeadClass}>
                    <tr>
                      <th className="w-[8%] px-3 py-2">Ngày</th>
                      <th className="w-[17%] px-3 py-2">Phiếu giao</th>
                      <th className="w-[16%] px-3 py-2">PO</th>
                      <th className="w-[18%] px-3 py-2">Sản phẩm</th>
                      <th className="w-[8%] px-3 py-2 text-right">SL giao</th>
                      <th className="w-[8%] px-3 py-2 text-right">SL nhận</th>
                      <th className="w-[10%] whitespace-nowrap px-3 py-2 text-right">SL tính tiền</th>
                      <th className="w-[7%] px-3 py-2 text-right">Đơn giá</th>
                      <th className="w-[8%] px-3 py-2 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendorDebtFilteredRows.map((row) => {
                      const isSaved = row.savedMeta?.billQty !== undefined && row.savedMeta?.unitPrice !== undefined;
                      const billQty = Number(row.savedMeta?.billQty ?? 0);
                      const unitPrice = Number(row.savedMeta?.unitPrice ?? 0);
                      const amount = Number(row.savedMeta?.lineAmount ?? billQty * unitPrice);
                      return (
                        <tr className={`border-t border-slate-200 align-top ${isSaved ? "" : "bg-rose-50/70"}`} key={row.rowKey}>
                          <td className="px-3 py-3 text-slate-700">{formatOperationDate(row.date) || "-"}</td>
                          <td className="px-3 py-3">
                            <button
                              className="font-medium text-teal-700 hover:text-teal-900"
                              onClick={() => setActiveVendorDebtReceiptId(row.receipt.purchase_delivery_receipt_id)}
                              type="button"
                            >
                              {row.receipt.delivery_receipt_code}
                            </button>
                          </td>
                          <td className="px-3 py-3">
                            <button
                              className="font-medium text-slate-700 hover:text-teal-800"
                              onClick={() => setActiveVendorDebtOrderId(row.order.purchase_order_id)}
                              type="button"
                            >
                              {row.order.purchase_order_code}
                            </button>
                          </td>
                          <td className="px-3 py-3">
                            <div className="font-medium text-slate-950">{row.item?.item_name ?? row.itemLabel}</div>
                          </td>
                          <td className="px-3 py-3 text-right text-slate-900">{formatQty(row.sentQty)}</td>
                          <td className="px-3 py-3 text-right text-slate-900">{formatQty(row.receivedQty)}</td>
                          <td className="px-3 py-3 text-right text-slate-900">{isSaved ? formatQty(billQty) : "-"}</td>
                          <td className="px-3 py-3 text-right text-slate-900">{isSaved ? formatMoney(unitPrice) : "-"}</td>
                          <td className="px-3 py-3 text-right font-semibold text-slate-950">{isSaved ? formatMoney(amount) : "-"}</td>
                        </tr>
                      );
                    })}
                    <tr className="border-t-2 border-slate-300 bg-slate-50 font-semibold text-slate-950">
                      <td className="px-3 py-3" colSpan={4}>Tổng</td>
                      <td className="px-3 py-3 text-right">{formatQty(vendorDebtTotals.sentQty)}</td>
                      <td className="px-3 py-3 text-right">{formatQty(vendorDebtTotals.receivedQty)}</td>
                      <td className="px-3 py-3 text-right">{formatQty(vendorDebtTotals.billQty)}</td>
                      <td className="px-3 py-3" />
                      <td className="px-3 py-3 text-right">{formatMoney(vendorDebtTotals.amount)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </SectionShell>
      ) : null}

      {activeVendorDebtReceipt ? (
        <PlainModal
          onClose={() => setActiveVendorDebtReceiptId("")}
          title={`Phiếu giao ${activeVendorDebtReceipt.delivery_receipt_code}`}
        >
          <div className="space-y-4">
            <div className="grid gap-4 border-b border-slate-200 pb-4 md:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">NCC</p>
                <p className="mt-1 font-semibold text-slate-950">{vendorById.get(activeVendorDebtReceipt.vendor_id ?? "")?.vendor_name ?? "Chưa chọn NCC"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Ngày</p>
                <p className="mt-1 font-semibold text-slate-950">{formatOperationDate(activeVendorDebtReceipt.delivered_at ?? activeVendorDebtReceipt.created_at) || "-"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Trạng thái</p>
                <p className="mt-1 font-semibold text-slate-950">{deliveryReceiptStatusLabels[activeVendorDebtReceipt.status]}</p>
              </div>
            </div>
            <div className="overflow-x-auto border-y border-slate-200">
              <table className="min-w-[760px] table-fixed text-left text-sm">
                <thead className={flatTableHeadClass}>
                  <tr>
                    <th className="w-[42%] px-3 py-2">Vật tư</th>
                    <th className="w-[14%] px-3 py-2 text-right">SL giao</th>
                    <th className="w-[14%] px-3 py-2 text-right">SL nhận</th>
                    <th className="w-[30%] px-3 py-2">Hình thức</th>
                  </tr>
                </thead>
                <tbody>
                  {activeVendorDebtReceiptLines.map((line) => (
                    <tr className="border-t border-slate-200" key={line.purchase_delivery_receipt_line_id}>
                      <td className="px-3 py-3 font-medium text-slate-950">{itemById.get(line.item_id)?.item_name ?? labelItem(itemById.get(line.item_id) ?? null)}</td>
                      <td className="px-3 py-3 text-right">{formatQty(line.qty_sent)}</td>
                      <td className="px-3 py-3 text-right">{formatQty(getDeliveryReceiptLineReceivedQty(line, directConfirmationRowsByDeliveryLineId))}</td>
                      <td className="px-3 py-3 text-slate-600">{line.delivery_mode ? deliveryModeLabels[line.delivery_mode] : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </PlainModal>
      ) : null}

      {activeVendorDebtOrder ? (
        <PlainModal
          onClose={() => setActiveVendorDebtOrderId("")}
          title={`Đơn mua ${activeVendorDebtOrder.purchase_order_code}`}
        >
          <div className="space-y-4">
            <div className="grid gap-4 border-b border-slate-200 pb-4 md:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">NCC</p>
                <p className="mt-1 font-semibold text-slate-950">{vendorById.get(activeVendorDebtOrder.vendor_id ?? "")?.vendor_name ?? "Chưa chốt NCC"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Phiếu đề xuất</p>
                <p className="mt-1 font-semibold text-slate-950">{requisitionById.get(activeVendorDebtOrder.purchase_requisition_id ?? "")?.requisition_code ?? "-"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Trạng thái</p>
                <p className="mt-1 font-semibold text-slate-950">{purchaseOrderStatusLabels[activeVendorDebtOrder.status]}</p>
              </div>
            </div>
            <div className="overflow-x-auto border-y border-slate-200">
              <table className="min-w-[760px] table-fixed text-left text-sm">
                <thead className={flatTableHeadClass}>
                  <tr>
                    <th className="w-[50%] px-3 py-2">Vật tư</th>
                    <th className="w-[16%] px-3 py-2 text-right">SL đặt</th>
                    <th className="w-[16%] px-3 py-2 text-right">SL nhận</th>
                    <th className="w-[18%] px-3 py-2 text-right">Còn</th>
                  </tr>
                </thead>
                <tbody>
                  {activeVendorDebtOrderLines.map((line) => {
                    const orderedQty = Number(line.qty_ordered ?? 0);
                    const receivedQty = Number(line.qty_received ?? 0);
                    return (
                      <tr className="border-t border-slate-200" key={line.purchase_order_line_id}>
                        <td className="px-3 py-3 font-medium text-slate-950">{itemById.get(line.item_id)?.item_name ?? labelItem(itemById.get(line.item_id) ?? null)}</td>
                        <td className="px-3 py-3 text-right">{formatQty(orderedQty)}</td>
                        <td className="px-3 py-3 text-right">{formatQty(receivedQty)}</td>
                        <td className="px-3 py-3 text-right">{formatQty(Math.max(orderedQty - receivedQty, 0))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </PlainModal>
      ) : null}

      {visibleActiveView === "RECONCILE" ? (
        <SectionShell>
          <section className="space-y-4">
            <SectionHeader title="Đối chiếu bill" />

            {sortedOrders.length === 0 ? (
              <p className="text-sm text-slate-500">Chưa có đơn mua nào để đối chiếu.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
                  {sortedOrders.map((row) => (
                    <button
                      className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
                        row.purchase_order_id === selectedOrderId
                          ? "border-teal-700 bg-teal-700 text-white"
                          : "border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                      key={row.purchase_order_id}
                      onClick={() => {
                        setSelectedOrderId(row.purchase_order_id);
                        setExpandedReconcileDeliveryReceiptId("");
                        setExpandedReconcileDirectReceiptId("");
                        setExpandedReconcileVendorGroupKey("");
                      }}
                      type="button"
                    >
                      {row.purchase_order_code}
                    </button>
                  ))}
                </div>

                {selectedOrder ? (
                  <div className="space-y-4">
                    <div className="border-b border-slate-200 pb-4">
                      <div className="grid gap-4 lg:grid-cols-[minmax(320px,1fr)_minmax(420px,1.2fr)] lg:items-end">
                        <Field label="Ghi chú chốt bill">
                          <input className={controlClass} onChange={(event) => setCompletionNotes(event.target.value)} value={completionNotes} />
                        </Field>
                        <div className="grid grid-cols-4 gap-3 border-b border-slate-200 pb-2">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Đặt</p>
                            <p className="mt-1 font-semibold text-slate-950">{formatQty(selectedOrderQtySummary.ordered)}</p>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Nhận</p>
                            <p className="mt-1 font-semibold text-slate-950">{formatQty(selectedOrderQtySummary.received)}</p>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Thiếu</p>
                            <p className="mt-1 font-semibold text-amber-700">{formatQty(selectedOrderQtySummary.remaining)}</p>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Giá trị</p>
                            <p className="mt-1 font-semibold text-slate-950">{formatMoney(selectedOrderQtySummary.actualValue)}</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="border-b border-slate-200 pb-3">
                        {!allOrderReceiptsReconciled || !allVendorGroupsResolvedForClose || unresolvedVendorMessages.length > 0 || unreconciledReceiptMessages.length > 0 ? (
                          <details>
                            <summary className="cursor-pointer list-none text-sm font-semibold text-amber-800">
                              Việc còn mở trước khi chốt ({unresolvedVendorMessages.length + unreconciledReceiptMessages.length + (!allVendorGroupsResolvedForClose ? 1 : 0)})
                            </summary>
                            <div className="mt-2 max-h-44 space-y-1 overflow-y-auto text-sm text-amber-800">
                              {!allVendorGroupsResolvedForClose ? <p>Đơn mua còn NCC chưa xử lý xong SL tính tiền / trách nhiệm chênh lệch.</p> : null}
                              {unresolvedVendorMessages.map((message) => (
                                <p key={message}>{message}</p>
                              ))}
                              {unreconciledReceiptMessages.map((message) => (
                                <p key={message}>{message}</p>
                              ))}
                            </div>
                          </details>
                        ) : null}
                    </div>

                    <div className="hidden">
                      <p className="font-semibold text-slate-950">Dòng PO cần chốt</p>
                      <div className="overflow-x-auto border-y border-slate-200">
                        <table className="min-w-[1100px] table-fixed text-left text-sm">
                          <thead className={flatTableHeadClass}>
                            <tr>
                              <th className="w-[24%] px-3 py-2">Vật tư</th>
                              <th className="w-[8%] px-3 py-2 text-right">Đặt</th>
                              <th className="w-[8%] px-3 py-2 text-right">Giao</th>
                              <th className="w-[8%] px-3 py-2 text-right">Nhận</th>
                              <th className="w-[10%] px-3 py-2 text-right">Tính tiền</th>
                              <th className="w-[8%] px-3 py-2 text-right">Lệch</th>
                              <th className="w-[16%] px-3 py-2">Xử lý</th>
                              <th className="w-[12%] px-3 py-2">Trạng thái</th>
                              <th className="w-[6%] px-3 py-2 text-right">Lưu</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedOrderLines.map((line) => {
                              const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
                              const deliverySummary = line.purchase_requisition_line_id ? (deliveryReceiptQtyByRequisitionLineId.get(line.purchase_requisition_line_id) ?? { received: 0, sent: 0 }) : { received: 0, sent: 0 };
                              const orderedQty = Number(line.qty_ordered ?? 0);
                              const receivedQty = Number(line.qty_received ?? 0);
                              const sentQty = resolveComparableSentQty(Number(deliverySummary.sent ?? 0), receivedQty);
                              const draftBillQty = reconcileBillQtyDrafts[line.purchase_order_line_id] ?? String(parseOrderLineBillQty(line));
                              const billQtyNumber = Number(draftBillQty || 0);
                              const draftReason = reconcileReasonDrafts[line.purchase_order_line_id] || parseOrderLineDiscrepancyReason(line);
                              const draftReasonNote = reconcileReasonNoteDrafts[line.purchase_order_line_id] ?? parseOrderLineDiscrepancyNote(line);
                              const gapQty = billQtyNumber - receivedQty;
                              const needsResponsibility = !isQtyEqual(sentQty, receivedQty) || !isQtyEqual(billQtyNumber, receivedQty);
                              const hasReason = !needsResponsibility || Boolean(draftReason);
                              const lineReceipts = selectedDeliveryReceiptsForOrder
                                .map((receipt) => {
                                  const lines = (deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? []).filter(
                                    (receiptLine) => receiptLine.purchase_requisition_line_id === line.purchase_requisition_line_id,
                                  );
                                  if (lines.length === 0) return null;
                                  const documents = deliveryReceiptDocumentsByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
                                  const runner = receipt.runner_user_id ? userProfileById.get(receipt.runner_user_id) : null;
                                  return {
                                    documents,
                                    receipt,
                                    receivedQty: lines.reduce((total, receiptLine) => total + Number(getDeliveryReceiptLineReceivedQty(receiptLine, directConfirmationRowsByDeliveryLineId) ?? 0), 0),
                                    runnerLabel: runner?.full_name || runner?.email_login || "Chưa rõ NV giao hàng",
                                    sentQty: lines.reduce((total, receiptLine) => total + Number(receiptLine.qty_sent ?? 0), 0),
                                  };
                                })
                                .filter((receipt): receipt is NonNullable<typeof receipt> => Boolean(receipt));
                              const hasWaitingReceipt = lineReceipts.some(({ receipt }) => !isDeliveryReceiptReadyForReconcile(receipt));
                              const statusLabel = hasWaitingReceipt
                                ? "Chờ nhận"
                                : !hasReason
                                  ? "Cần xử lý"
                                  : "OK";
                              const statusTone = statusLabel === "OK" ? "success" : statusLabel === "Chờ nhận" ? "warning" : "danger";
                              const isExpanded = expandedReconcileOrderLineId === line.purchase_order_line_id;
                              return (
                                <Fragment key={line.purchase_order_line_id}>
                                  <tr className="border-t border-slate-200 align-top">
                                    <td className="px-3 py-3">
                                      <button
                                        className="flex w-full items-start gap-2 text-left font-medium text-slate-950"
                                        onClick={() => setExpandedReconcileOrderLineId((current) => current === line.purchase_order_line_id ? "" : line.purchase_order_line_id)}
                                        type="button"
                                      >
                                        <span className="text-slate-500">{isExpanded ? "▾" : "▸"}</span>
                                        <span>{labelItem(item)}</span>
                                      </button>
                                    </td>
                                    <td className="px-3 py-3 text-right">{formatQty(orderedQty)}</td>
                                    <td className="px-3 py-3 text-right">{formatQty(sentQty)}</td>
                                    <td className="px-3 py-3 text-right">{formatQty(receivedQty)}</td>
                                    <td className="px-3 py-2">
                                      <input
                                        className={`${controlClass} h-10 text-right`}
                                        min="0"
                                        onChange={(event) =>
                                          setReconcileBillQtyDrafts((current) => ({
                                            ...current,
                                            [line.purchase_order_line_id]: event.target.value,
                                          }))
                                        }
                                        step="0.0001"
                                        type="number"
                                        value={draftBillQty}
                                      />
                                    </td>
                                    <td className={`px-3 py-3 text-right ${Math.abs(gapQty) >= 0.0001 ? "font-semibold text-amber-700" : "text-slate-600"}`}>{formatQty(gapQty)}</td>
                                    <td className="px-3 py-2">
                                      {needsResponsibility ? (
                                        <Select
                                          includeBlank
                                          onChange={(value) =>
                                            setReconcileReasonDrafts((current) => ({
                                              ...current,
                                              [line.purchase_order_line_id]: value as ReconcileDiscrepancyReason | "",
                                            }))
                                          }
                                          options={Object.entries(reconcileDiscrepancyReasonLabels).map(([value, label]) => ({ label, value }))}
                                          value={draftReason}
                                        />
                                      ) : (
                                        <span className="text-slate-400">-</span>
                                      )}
                                    </td>
                                    <td className="px-3 py-3">
                                      <StatusBadge tone={statusTone}>{statusLabel}</StatusBadge>
                                    </td>
                                    <td className="px-3 py-2 text-right">
                                      <Button disabled={isSaving || hasWaitingReceipt || !hasReason} onClick={() => void saveReconcileUnitPrice(line)} size="sm" type="button" variant="outline">
                                        Lưu
                                      </Button>
                                    </td>
                                  </tr>
                                  {isExpanded ? (
                                    <tr>
                                      <td className="px-8 pb-4 pt-0" colSpan={9}>
                                        <div className="border-l-2 border-slate-200 pl-4">
                                          {needsResponsibility ? (
                                            <input
                                              className={`${controlClass} mb-3`}
                                              onChange={(event) =>
                                                setReconcileReasonNoteDrafts((current) => ({
                                                  ...current,
                                                  [line.purchase_order_line_id]: event.target.value,
                                                }))
                                              }
                                              placeholder="Ghi chú xử lý chênh lệch"
                                              value={draftReasonNote}
                                            />
                                          ) : null}
                                          {lineReceipts.length === 0 ? (
                                            <p className="py-2 text-sm text-slate-500">Chưa có PDR liên quan đến dòng này.</p>
                                          ) : (
                                            <table className="min-w-full table-fixed text-left text-sm">
                                              <thead className={flatTableHeadClass}>
                                                <tr>
                                                  <th className="w-[24%] px-2 py-2">PDR</th>
                                                  <th className="w-[22%] px-2 py-2">NCC</th>
                                                  <th className="w-[16%] px-2 py-2">Người giao</th>
                                                  <th className="w-[8%] px-2 py-2 text-right">Giao</th>
                                                  <th className="w-[8%] px-2 py-2 text-right">Nhận</th>
                                                  <th className="w-[12%] px-2 py-2">Trạng thái</th>
                                                  <th className="w-[10%] px-2 py-2 text-center">CT</th>
                                                </tr>
                                              </thead>
                                              <tbody>
                                                {lineReceipts.map(({ documents, receipt, receivedQty: receiptReceivedQty, runnerLabel, sentQty: receiptSentQty }) => (
                                                  <tr className="border-t border-slate-200" key={receipt.purchase_delivery_receipt_id}>
                                                    <td className="px-2 py-2 font-medium text-slate-950">{receipt.delivery_receipt_code}</td>
                                                    <td className="px-2 py-2 text-slate-600">{vendorById.get(receipt.vendor_id ?? "")?.vendor_name ?? "Chưa rõ NCC"}</td>
                                                    <td className="px-2 py-2 text-slate-600">{runnerLabel}</td>
                                                    <td className="px-2 py-2 text-right">{formatQty(receiptSentQty)}</td>
                                                    <td className="px-2 py-2 text-right">{formatQty(receiptReceivedQty)}</td>
                                                    <td className="px-2 py-2 text-slate-600">{isDeliveryReceiptReadyForReconcile(receipt) ? (receipt.reconciled_at || receipt.status === "RECONCILED" ? "Đã đối chiếu" : "Chờ đối chiếu") : "Chờ nhận"}</td>
                                                    <td className="px-2 py-2">
                                                      <div className="flex justify-center gap-1">
                                                        {documents.length > 0 ? (
                                                          documents.map((document) => {
                                                            const previewItems = documents.map((doc) => ({
                                                              id: doc.purchase_delivery_receipt_document_id,
                                                              isImage: isImageDocumentUrl(doc.file_name, doc.file_url),
                                                              name: doc.file_name,
                                                              url: doc.file_url,
                                                            }));
                                                            return (
                                                              <button
                                                                className="inline-flex h-8 w-8 items-center justify-center text-slate-500 transition hover:text-teal-700"
                                                                key={document.purchase_delivery_receipt_document_id}
                                                                onClick={() => openDocumentPreview(`Chứng từ ${receipt.delivery_receipt_code}`, previewItems, document.purchase_delivery_receipt_document_id)}
                                                                title={document.file_name}
                                                                type="button"
                                                              >
                                                                📎
                                                              </button>
                                                            );
                                                          })
                                                        ) : (
                                                          <span className="text-slate-400">-</span>
                                                        )}
                                                      </div>
                                                    </td>
                                                  </tr>
                                                ))}
                                              </tbody>
                                            </table>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  ) : null}
                                </Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="space-y-5">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                          <p className="font-semibold text-slate-950">Đối chiếu theo NCC</p>
                          <span className="text-sm text-slate-500">{vendorReconcileStates.length} NCC</span>
                        </div>
                        {selectedDeliveryReceiptsForOrder.length === 0 ? (
                          <p className="text-sm text-slate-500">Không có phiếu giao NCC cho đơn này.</p>
                        ) : (
                          <div className="border-y border-slate-200">
                            {vendorReconcileStates.map((group) => {
                              const isExpanded = expandedReconcileVendorGroupKey === group.key;
                              const waitingReceiptCount = group.receipts.filter(({ receipt }) => !isDeliveryReceiptReadyForReconcile(receipt)).length;
                              const canSaveVendorReconcile = waitingReceiptCount === 0;
                              const vendorGroupLockedPeriod = group.receipts
                                .map(({ receipt }) => findClosedVendorPeriodLockForDate(group.vendorId, receipt.delivered_at ?? receipt.received_at ?? receipt.created_at))
                                .find(Boolean);
                              const isVendorGroupLocked = Boolean(vendorGroupLockedPeriod);
                              return (
                                <div className="border-b border-slate-200 last:border-b-0" key={group.key}>
                                  <button
                                    className="flex w-full items-center justify-between gap-4 py-4 text-left transition hover:bg-slate-50/60"
                                    onClick={() =>
                                      setExpandedReconcileVendorGroupKey((current) => (current === group.key ? "" : group.key))
                                    }
                                    type="button"
                                  >
                                    <div className="grid min-w-0 flex-1 gap-3 md:grid-cols-[minmax(220px,1.2fr)_120px_120px_160px] md:items-center">
                                      <div className="min-w-0">
                                        <p className="truncate text-base font-semibold text-slate-950">{group.vendorName}</p>
                                        <p className="mt-1 text-sm text-slate-500">{group.receipts.length} PDR · {group.documentPreviewItems.length} chứng từ</p>
                                      </div>
                                      <div>
                                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">SL nhận</p>
                                        <p className="mt-1 font-semibold text-slate-950">{formatQty(group.totalReceivedQty)}</p>
                                      </div>
                                      <div>
                                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Đã chốt</p>
                                        <p className="mt-1 font-semibold text-slate-950">{group.itemStates.filter((item) => item.hasSavedMeta).length}/{group.itemStates.length}</p>
                                      </div>
                                      <StatusBadge tone={group.hasSavedMeta && group.resolution.isResolved ? "success" : "warning"}>
                                        {group.hasSavedMeta && group.resolution.isResolved ? "Đã chốt NCC" : "Chờ chốt NCC"}
                                      </StatusBadge>
                                    </div>
                                    <span className="shrink-0 text-slate-400">{isExpanded ? "▾" : "▸"}</span>
                                  </button>

                                  {isExpanded ? (
                                    <div className="space-y-4 border-t border-slate-200 pb-4 pt-3">
                                      <div className="overflow-x-auto">
                                        <table className="min-w-[1080px] table-fixed text-left text-sm">
                                          <thead className={flatTableHeadClass}>
                                            <tr>
                                              <th className="w-[27%] px-3 py-2 text-left">Vật tư</th>
                                              <th className="w-[8%] px-3 py-2 text-right">Đặt</th>
                                              <th className="w-[8%] px-3 py-2 text-right">Giao</th>
                                              <th className="w-[8%] px-3 py-2 text-right">Nhận</th>
                                              <th className="w-[12%] px-3 py-2 text-right">Tính tiền</th>
                                              <th className="w-[14%] px-3 py-2 text-right">Đơn giá</th>
                                              <th className="w-[23%] px-3 py-2 text-left">Xử lý</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {group.itemStates.map((item) => {
                                              const orderedQty = selectedOrderLines
                                                .filter((line) => line.item_id === item.itemId)
                                                .reduce((total, line) => total + Number(line.qty_ordered ?? 0), 0);
                                              const draftBillQty =
                                                reconcileVendorBillQtyDrafts[item.key] ??
                                                (selectedOrderVendorReconcileMap[item.key]?.billQty !== undefined
                                                  ? String(selectedOrderVendorReconcileMap[item.key]?.billQty)
                                                  : String(item.receivedQty));
                                              const draftUnitPrice =
                                                reconcileVendorUnitPriceDrafts[item.key] ??
                                                (selectedOrderVendorReconcileMap[item.key]?.unitPrice !== undefined
                                                  ? String(selectedOrderVendorReconcileMap[item.key]?.unitPrice)
                                                  : "");
                                              const draftReason =
                                                reconcileVendorReasonDrafts[item.key] ??
                                                selectedOrderVendorReconcileMap[item.key]?.discrepancyReason ??
                                                "";
                                              const billQtyNumber = Number(draftBillQty || 0);
                                              const needsResponsibility = !isQtyEqual(item.sentQty, item.receivedQty) || !isQtyEqual(billQtyNumber, item.receivedQty);
                                              return (
                                                <tr className="border-t border-slate-200 align-top" key={item.key}>
                                                  <td className="px-3 py-3 text-slate-900">{item.itemLabel}</td>
                                                  <td className="px-3 py-3 text-right text-slate-900">{formatQty(orderedQty)}</td>
                                                  <td className="px-3 py-3 text-right text-slate-900">{formatQty(item.sentQty)}</td>
                                                  <td className="px-3 py-3 text-right text-slate-900">{formatQty(item.receivedQty)}</td>
                                                  <td className="px-3 py-3">
                                                    <input
                                                      className={`${controlClass} w-28 text-right`}
                                                      disabled={isVendorGroupLocked}
                                                      min="0"
                                                      onChange={(event) =>
                                                        setReconcileVendorBillQtyDrafts((current) => ({
                                                          ...current,
                                                          [item.key]: event.target.value,
                                                        }))
                                                      }
                                                      step="0.0001"
                                                      type="number"
                                                      value={draftBillQty}
                                                    />
                                                  </td>
                                                  <td className="px-3 py-3">
                                                    <input
                                                      className={`${controlClass} w-32 text-right`}
                                                      disabled={isVendorGroupLocked}
                                                      min="0"
                                                      onChange={(event) =>
                                                        setReconcileVendorUnitPriceDrafts((current) => ({
                                                          ...current,
                                                          [item.key]: event.target.value,
                                                        }))
                                                      }
                                                      step="1000"
                                                      type="number"
                                                      value={draftUnitPrice}
                                                    />
                                                  </td>
                                                  <td className="px-3 py-3">
                                                    {needsResponsibility ? (
                                                      <Select
                                                        disabled={isVendorGroupLocked}
                                                        includeBlank
                                                        onChange={(value) =>
                                                          setReconcileVendorReasonDrafts((current) => ({
                                                            ...current,
                                                            [item.key]: value as ReconcileDiscrepancyReason | "",
                                                          }))
                                                        }
                                                        options={Object.entries(reconcileDiscrepancyReasonLabels).map(([value, label]) => ({ label, value }))}
                                                        value={draftReason}
                                                      />
                                                    ) : (
                                                      <span className="text-slate-400">-</span>
                                                    )}
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                      <div className="flex flex-wrap items-center justify-end gap-3">
                                        {isVendorGroupLocked ? (
                                          <p className="text-sm font-medium text-teal-700">
                                            Đã chốt kỳ {vendorGroupLockedPeriod?.period_from} đến {vendorGroupLockedPeriod?.period_to}
                                          </p>
                                        ) : null}
                                        {waitingReceiptCount > 0 ? (
                                          <p className="text-sm font-medium text-amber-700">Còn {waitingReceiptCount} phiếu chờ nhận</p>
                                        ) : null}
                                        <Button disabled={isSaving || !canSaveVendorReconcile || isVendorGroupLocked} onClick={() => void saveVendorReconcile(group.key, group.vendorId)} type="button" variant="outline">
                                          Lưu NCC
                                        </Button>
                                      </div>

                                      <div className="border-t border-slate-200 pt-4">
                                        <p className="text-sm font-semibold text-slate-950">Phiếu giao liên quan</p>
                                        <div className="mt-2 overflow-x-auto">
                                          <table className="min-w-full table-fixed text-left text-sm">
                                            <thead className={flatTableHeadClass}>
                                              <tr>
                                                <th className="w-[30%] px-3 py-2">Phiếu giao</th>
                                                <th className="w-[14%] px-3 py-2">Người giao</th>
                                                <th className="w-[10%] px-3 py-2 text-right">Giao</th>
                                                <th className="w-[10%] px-3 py-2 text-right">Xác nhận</th>
                                                <th className="w-[26%] px-3 py-2 text-right">Bill</th>
                                                <th className="w-[10%] px-3 py-2 text-center">File</th>
                                              </tr>
                                            </thead>
                                            <tbody>
                                              {group.receipts.map(({ receipt, receivedQty, sentQty, runnerLabel }) => {
                                                const readyForDeliveryReconcile = isDeliveryReceiptReadyForReconcile(receipt);
                                                const canReconcileDelivery = readyForDeliveryReconcile && receipt.status !== "RECONCILED";
                                                const receiptDocuments = group.documentPreviewItems.filter((item) => item.receiptCode === receipt.delivery_receipt_code);
                                                const isReceiptExpanded = expandedReconcileDeliveryReceiptId === receipt.purchase_delivery_receipt_id;
                                                const receiptLines = deliveryReceiptLinesByReceiptId.get(receipt.purchase_delivery_receipt_id) ?? [];
                                                return (
                                                  <Fragment key={receipt.purchase_delivery_receipt_id}>
                                                    <tr className="border-t border-slate-200">
                                                      <td className="px-3 py-2">
                                                        <button
                                                          className="flex items-center gap-2 text-left font-medium text-slate-950"
                                                          onClick={() =>
                                                            setExpandedReconcileDeliveryReceiptId((current) =>
                                                              current === receipt.purchase_delivery_receipt_id ? "" : receipt.purchase_delivery_receipt_id,
                                                            )
                                                          }
                                                          type="button"
                                                        >
                                                          <span className="text-slate-500">{isReceiptExpanded ? "▾" : "▸"}</span>
                                                          <span>{receipt.delivery_receipt_code}</span>
                                                        </button>
                                                      </td>
                                                      <td className="px-3 py-2 text-slate-600">{runnerLabel}</td>
                                                      <td className="px-3 py-2 text-right text-slate-900">{formatQty(sentQty)}</td>
                                                      <td className="px-3 py-2 text-right text-slate-900">{formatQty(receivedQty)}</td>
                                                      <td className="px-3 py-2 text-right">
                                                        <button
                                                          className="text-sm font-medium text-teal-700 disabled:text-slate-400"
                                                          disabled={isSaving || !canReconcileDelivery}
                                                          onClick={() => void markDeliveryReceiptReconciled(receipt)}
                                                          type="button"
                                                        >
                                                          {receipt.status === "RECONCILED" ? "Đã đối chiếu" : readyForDeliveryReconcile ? "Xác nhận" : "Chờ nhận"}
                                                        </button>
                                                      </td>
                                                      <td className="px-3 py-2">
                                                        <div className="flex justify-center gap-1">
                                                          {receiptDocuments.length > 0 ? (
                                                            receiptDocuments.map((item) => (
                                                              <button
                                                                className="inline-flex h-8 w-8 items-center justify-center text-slate-500 transition hover:text-teal-700"
                                                                key={item.id}
                                                                onClick={() => openDocumentPreview(`Chứng từ ${group.vendorName}`, group.documentPreviewItems, item.id)}
                                                                title={item.name}
                                                                type="button"
                                                              >
                                                                📎
                                                              </button>
                                                            ))
                                                          ) : (
                                                            <span className="text-slate-400">-</span>
                                                          )}
                                                        </div>
                                                      </td>
                                                    </tr>
                                                    {isReceiptExpanded ? (
                                                      <tr>
                                                        <td className="pb-4 pt-0" colSpan={6}>
                                                          <div className="border-l-2 border-slate-200 pl-4">
                                                            {receiptLines.length === 0 ? (
                                                              <p className="py-2 text-sm text-slate-500">Phiếu giao này chưa có dòng vật tư.</p>
                                                            ) : (
                                                              <table className="min-w-full table-fixed text-left text-sm">
                                                                <thead className={flatTableHeadClass}>
                                                                  <tr>
                                                                    <th className="w-[30%] px-3 py-2">Vật tư</th>
                                                                    <th className="w-[14%] px-3 py-2"></th>
                                                                    <th className="w-[10%] px-3 py-2 text-right">SL giao</th>
                                                                    <th className="w-[10%] px-3 py-2 text-right">SL nhận</th>
                                                                    <th className="w-[26%] px-3 py-2 text-right">Hình thức</th>
                                                                    <th className="w-[10%] px-3 py-2"></th>
                                                                  </tr>
                                                                </thead>
                                                                <tbody>
                                                                  {receiptLines.map((line) => {
                                                                    const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
                                                                    return (
                                                                      <tr className="border-t border-slate-200" key={line.purchase_delivery_receipt_line_id}>
                                                                        <td className="px-3 py-2 font-medium text-slate-900">{labelItem(item)}</td>
                                                                        <td className="px-3 py-2"></td>
                                                                        <td className="px-3 py-2 text-right text-slate-900">{formatQty(line.qty_sent)}</td>
                                                                        <td className="px-3 py-2 text-right text-slate-900">{formatQty(getDeliveryReceiptLineReceivedQty(line, directConfirmationRowsByDeliveryLineId))}</td>
                                                                        <td className="px-3 py-2 text-right text-slate-600">{deliveryModeLabels[line.delivery_mode ?? receipt.delivery_mode]}</td>
                                                                        <td className="px-3 py-2"></td>
                                                                      </tr>
                                                                    );
                                                                  })}
                                                                </tbody>
                                                              </table>
                                                            )}
                                                          </div>
                                                        </td>
                                                      </tr>
                                                    ) : null}
                                                  </Fragment>
                                                );
                                              })}
                                            </tbody>
                                          </table>
                                        </div>
                                      </div>
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="space-y-3">
                        <div className="border-b border-slate-200 pb-2">
                          <p className="font-semibold text-slate-950">Phiếu nhận trực tiếp từ NCC</p>
                        </div>
                        {selectedDirectOrderReceipts.length === 0 ? (
                          <p className="text-sm text-slate-500">Chưa có phiếu nhận trực tiếp nào.</p>
                        ) : (
                          <div className="border-y border-slate-200">
                            {selectedDirectOrderReceipts.map((receipt) => {
                              const docs = receiptDocumentsByReceiptId.get(receipt.purchase_receipt_id) ?? [];
                              const receiptUser = receipt.received_by ? userProfileById.get(receipt.received_by) : null;
                              const isExpanded = expandedReconcileDirectReceiptId === receipt.purchase_receipt_id;
                              return (
                                <div className="border-b border-slate-200 last:border-b-0" key={receipt.purchase_receipt_id}>
                                  <button
                                    className={`w-full px-0 py-4 text-left transition ${isExpanded ? "bg-teal-50/25" : "hover:bg-slate-50/60"}`}
                                    onClick={() =>
                                      setExpandedReconcileDirectReceiptId((current) =>
                                        current === receipt.purchase_receipt_id ? "" : receipt.purchase_receipt_id,
                                      )
                                    }
                                    type="button"
                                  >
                                    <div className="flex items-start justify-between gap-4 px-4">
                                      <div className="min-w-0 space-y-1">
                                        <p className="font-semibold text-slate-950">{receipt.purchase_receipt_code}</p>
                                        <p className="text-sm text-slate-600">
                                          {receiptSourceLabels[receipt.receipt_source_type ?? "DIRECT_SUPPLIER"]} · {receiptUser?.full_name || receiptUser?.email_login || "Chưa rõ người nhận"}
                                        </p>
                                        <p className="text-sm text-slate-500">
                                          {receipt.reconciled_at ? "Đã đối chiếu" : "Chưa đối chiếu"} · Bill: {receipt.vendor_invoice_no || "Chưa nhập"}
                                        </p>
                                        <p className="text-sm text-slate-500">{docs.length > 0 ? `${docs.length} chứng từ scan` : "Chưa có chứng từ scan."}</p>
                                      </div>
                                      <div className="flex items-center gap-3">
                                        <StatusBadge tone="primary">{receiptStatusLabels[receipt.status]}</StatusBadge>
                                        <span className="text-slate-400">{isExpanded ? "▾" : "▸"}</span>
                                      </div>
                                    </div>
                                  </button>
                                  {isExpanded ? (
                                    <div className="space-y-4 border-t border-slate-200 px-4 py-4">
                                      {receipt.notes ? <p className="text-sm text-slate-600">{receipt.notes}</p> : null}
                                      {docs.length > 0 ? (
                                        <div className="flex flex-wrap gap-2">
                                          {docs.map((doc) => (
                                            <Link className="text-sm font-medium text-teal-700 underline-offset-2 hover:underline" href={doc.file_url} key={doc.purchase_receipt_document_id} target="_blank">
                                              {doc.file_name}
                                            </Link>
                                          ))}
                                        </div>
                                      ) : null}
                                      {(receiptLinesByReceiptId.get(receipt.purchase_receipt_id) ?? []).length > 0 ? (
                                        <div className="overflow-x-auto">
                                          <table className="min-w-full table-fixed text-left text-sm">
                                            <thead className="bg-slate-50 text-xs uppercase tracking-[0.18em] text-slate-500">
                                              <tr>
                                                <th className="w-[56%] px-4 py-3">Vật tư</th>
                                                <th className="w-[16%] px-4 py-3 text-right">SL nhận</th>
                                                <th className="w-[20%] px-4 py-3 text-right">Đơn giá</th>
                                                <th className="w-[8%] px-4 py-3">Ghi chú</th>
                                              </tr>
                                            </thead>
                                            <tbody>
                                              {(receiptLinesByReceiptId.get(receipt.purchase_receipt_id) ?? []).map((line) => {
                                                const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
                                                return (
                                                  <tr className="border-t border-slate-200" key={line.purchase_receipt_line_id}>
                                                    <td className="px-4 py-3 font-medium text-slate-900">{labelItem(item)}</td>
                                                    <td className="px-4 py-3 text-right">{formatQty(line.qty_received)}</td>
                                                    <td className="px-4 py-3 text-right">{formatMoney(line.unit_cost)}</td>
                                                    <td className="px-4 py-3 text-slate-500">{formatDeliveryReceiptLineNote(line.note)}</td>
                                                  </tr>
                                                );
                                              })}
                                            </tbody>
                                          </table>
                                        </div>
                                      ) : null}
                                      <div className="flex justify-end">
                                        <Button
                                          disabled={isSaving || Boolean(receipt.reconciled_at)}
                                          onClick={() => void markDirectReceiptReconciled(receipt)}
                                          type="button"
                                          variant="outline"
                                        >
                                          {receipt.reconciled_at ? "Đã đối chiếu" : "Xác nhận đối chiếu"}
                                        </Button>
                                      </div>
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                      <input
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={handleRunnerScanInputChange}
                        ref={existingReceiptScanInputRef}
                        type="file"
                      />
                      <input
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={handleRunnerUploadInputChange}
                        ref={existingReceiptUploadInputRef}
                        type="file"
                      />

                      <details className="hidden border-t border-slate-200 pt-4">
                      <summary className="cursor-pointer list-none text-sm font-semibold text-slate-900">
                        Chi tiết dòng vật tư / đơn giá chốt (nâng cao)
                      </summary>
                      <DataTableShell>
                      <div className="overflow-x-auto">
                        <table className="min-w-full table-fixed text-left text-sm">
                          <thead className="bg-slate-50 text-xs uppercase tracking-[0.18em] text-slate-500">
                            <tr>
                              <th className="w-[20%] px-4 py-3">Vật tư</th>
                              <th className="w-[7%] px-4 py-3 text-right">SL đặt</th>
                              <th className="w-[7%] px-4 py-3 text-right">SL giao</th>
                              <th className="w-[7%] px-4 py-3 text-right">SL nhận</th>
                              <th className="w-[8%] px-4 py-3 text-right">SL bill</th>
                              <th className="w-[8%] px-4 py-3 text-right">Lệch giao/nhận</th>
                              <th className="w-[8%] px-4 py-3 text-right">Lệch bill/nhận</th>
                              <th className="w-[15%] px-4 py-3">Xử lý chênh lệch</th>
                              <th className="w-[8%] px-4 py-3 text-right">Đơn giá chốt</th>
                              <th className="w-[12%] px-4 py-3">Ghi chú</th>
                              <th className="w-[8%] px-4 py-3 text-right">Lưu</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedOrderLines.map((line) => {
                              const item = line.item_id ? itemById.get(line.item_id) ?? null : null;
                              const draftValue = reconcileUnitCostDrafts[line.purchase_order_line_id] ?? String(Number(line.actual_unit_price ?? 0));
                              const draftBillQty = reconcileBillQtyDrafts[line.purchase_order_line_id] ?? String(parseOrderLineBillQty(line));
                              const draftReason = reconcileReasonDrafts[line.purchase_order_line_id] || parseOrderLineDiscrepancyReason(line);
                              const draftReasonNote = reconcileReasonNoteDrafts[line.purchase_order_line_id] ?? parseOrderLineDiscrepancyNote(line);
                              const deliverySummary = line.purchase_requisition_line_id ? (deliveryReceiptQtyByRequisitionLineId.get(line.purchase_requisition_line_id) ?? { received: 0, sent: 0 }) : { received: 0, sent: 0 };
                              const orderedQty = Number(line.qty_ordered ?? 0);
                              const receivedQty = Number(line.qty_received ?? 0);
                              const sentQty = resolveComparableSentQty(Number(deliverySummary.sent ?? 0), receivedQty);
                              const billQtyNumber = Number(draftBillQty || 0);
                              const sentVsReceivedGap = sentQty - receivedQty;
                              const billVsWarehouseGap = billQtyNumber - receivedQty;
                              const needsResponsibility =
                                !isQtyEqual(sentQty, receivedQty) ||
                                !isQtyEqual(billQtyNumber, receivedQty);
                              return (
                                <tr className="border-t border-slate-200" key={line.purchase_order_line_id}>
                                  <td className="px-4 py-3 font-medium text-slate-900">{labelItem(item)}</td>
                                  <td className="px-4 py-3 text-right">{formatQty(orderedQty)}</td>
                                  <td className="px-4 py-3 text-right">{formatQty(sentQty)}</td>
                                  <td className="px-4 py-3 text-right">{formatQty(receivedQty)}</td>
                                  <td className="px-4 py-3">
                                    <input
                                      className={`${controlClass} text-right`}
                                      min="0"
                                      onChange={(event) =>
                                        setReconcileBillQtyDrafts((current) => ({
                                          ...current,
                                          [line.purchase_order_line_id]: event.target.value,
                                        }))
                                      }
                                      step="0.0001"
                                      type="number"
                                      value={draftBillQty}
                                    />
                                  </td>
                                  <td className={`px-4 py-3 text-right ${Math.abs(sentVsReceivedGap) >= 0.0001 ? "font-medium text-amber-700" : "text-slate-600"}`}>
                                    {formatQty(sentVsReceivedGap)}
                                  </td>
                                  <td className={`px-4 py-3 text-right ${Math.abs(billVsWarehouseGap) >= 0.0001 ? "font-medium text-amber-700" : "text-slate-600"}`}>
                                    {formatQty(billVsWarehouseGap)}
                                  </td>
                                  <td className="px-4 py-3">
                                    {needsResponsibility ? (
                                      <Select
                                        includeBlank
                                        onChange={(value) =>
                                          setReconcileReasonDrafts((current) => ({
                                            ...current,
                                            [line.purchase_order_line_id]: value as ReconcileDiscrepancyReason | "",
                                          }))
                                        }
                                        options={Object.entries(reconcileDiscrepancyReasonLabels).map(([value, label]) => ({ label, value }))}
                                        value={draftReason}
                                      />
                                    ) : (
                                      <span className="text-slate-400">-</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    <input
                                      className={`${controlClass} text-right`}
                                      min="0"
                                      onChange={(event) =>
                                        setReconcileUnitCostDrafts((current) => ({
                                          ...current,
                                          [line.purchase_order_line_id]: event.target.value,
                                        }))
                                      }
                                      step="0.0001"
                                      type="number"
                                      value={draftValue}
                                    />
                                  </td>
                                  <td className="px-4 py-3">
                                    <input
                                      className={controlClass}
                                      onChange={(event) =>
                                        setReconcileReasonNoteDrafts((current) => ({
                                          ...current,
                                          [line.purchase_order_line_id]: event.target.value,
                                        }))
                                      }
                                      placeholder="Ví dụ: NCC thiếu 5, runner thất lạc..."
                                      value={draftReasonNote}
                                    />
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <Button disabled={isSaving} onClick={() => void saveReconcileUnitPrice(line)} size="sm" type="button" variant="outline">
                                      Lưu
                                    </Button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </DataTableShell>
                    </details>

                    <div className="flex justify-end border-t border-slate-200 pt-4">
                      <Button
                        disabled={isSaving || !allVendorGroupsResolvedForClose || !allOrderReceiptsReconciled || unreconciledReceiptMessages.length > 0 || selectedOrder.status === "COMPLETED"}
                        onClick={completeOrder}
                        type="button"
                      >
                        Chốt đơn mua
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </section>
        </SectionShell>
      ) : null}

      {isRunnerCameraOpen ? (
        <div className="fixed inset-0 z-[76] flex items-center justify-center bg-slate-950/55 px-4 py-4 backdrop-blur-[1px]">
          <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_30px_80px_rgba(15,23,42,0.24)]">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-slate-950 sm:text-lg">Chụp chứng từ mua hàng</p>
                <p className="mt-1 text-xs text-slate-500">Chụp bill/hóa đơn rồi sang bước cắt gọn và tăng nét trước khi lưu vào phiếu giao.</p>
              </div>
              <button
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-xl text-slate-500 transition hover:border-slate-300 hover:text-slate-800"
                onClick={stopRunnerCamera}
                type="button"
              >
                ×
              </button>
            </div>

            <div className="space-y-4 px-4 py-4 sm:px-6">
              <div className="overflow-hidden rounded-[24px] bg-slate-950">
                <video
                  autoPlay
                  className="h-auto max-h-[68vh] w-full object-contain"
                  muted
                  playsInline
                  ref={runnerCameraVideoRef}
                />
              </div>
              {runnerCameraError ? <p className="text-sm text-rose-600">{runnerCameraError}</p> : null}
              <div className="flex flex-wrap justify-end gap-2">
                <Button onClick={() => runnerScanInputRef.current?.click()} type="button" variant="outline">
                  Chọn ảnh từ máy
                </Button>
                <Button onClick={stopRunnerCamera} type="button" variant="outline">
                  Hủy
                </Button>
                <Button onClick={() => void captureRunnerCameraFrame()} type="button">
                  Chụp ảnh
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {activeRunnerImageEdit ? (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/45 px-4 py-4 backdrop-blur-[1px]">
          <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_30px_80px_rgba(15,23,42,0.2)]">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-slate-950 sm:text-lg">Chuẩn bị ảnh chứng từ</p>
                <p className="mt-1 text-xs text-slate-500">
                  Cắt gọn mép giấy, tăng nét nhẹ rồi thêm vào bộ chứng từ mua hàng.
                </p>
              </div>
              <button
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-xl text-slate-500 transition hover:border-slate-300 hover:text-slate-800"
                onClick={cancelRunnerImageEdit}
                type="button"
              >
                ×
              </button>
            </div>

            <div className="grid flex-1 gap-0 overflow-y-auto lg:grid-cols-[minmax(0,1.45fr)_340px]">
              <div className="border-b border-slate-200 bg-slate-50/50 p-4 lg:border-b-0 lg:border-r lg:p-6">
                <div className="relative mx-auto w-fit touch-none select-none overflow-hidden rounded-[24px] border border-slate-200 bg-white">
                  <img
                    alt={activeRunnerImageEdit.file.name}
                    className="pointer-events-none block max-h-[62vh] w-auto max-w-full select-none object-contain"
                    draggable={false}
                    ref={runnerImagePreviewRef}
                    src={activeRunnerImageEdit.previewUrl}
                  />
                  <div className="pointer-events-none absolute inset-0">
                    <div
                      className="absolute inset-x-0 top-0 bg-slate-950/42"
                      style={{ height: `${activeRunnerImageEdit.cropTop}%` }}
                    />
                    <div
                      className="absolute inset-x-0 bottom-0 bg-slate-950/42"
                      style={{ height: `${activeRunnerImageEdit.cropBottom}%` }}
                    />
                    <div
                      className="absolute left-0 bg-slate-950/42"
                      style={{
                        top: `${activeRunnerImageEdit.cropTop}%`,
                        bottom: `${activeRunnerImageEdit.cropBottom}%`,
                        width: `${activeRunnerImageEdit.cropLeft}%`,
                      }}
                    />
                    <div
                      className="absolute right-0 bg-slate-950/42"
                      style={{
                        top: `${activeRunnerImageEdit.cropTop}%`,
                        bottom: `${activeRunnerImageEdit.cropBottom}%`,
                        width: `${activeRunnerImageEdit.cropRight}%`,
                      }}
                    />
                    <div
                      className="absolute border-2 border-teal-500 shadow-[0_0_0_9999px_rgba(15,23,42,0.04)]"
                      style={{
                        top: `${activeRunnerImageEdit.cropTop}%`,
                        left: `${activeRunnerImageEdit.cropLeft}%`,
                        right: `${activeRunnerImageEdit.cropRight}%`,
                        bottom: `${activeRunnerImageEdit.cropBottom}%`,
                      }}
                    />
                  </div>
                  <button
                    className="absolute left-1/2 z-10 h-11 w-11 touch-none -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-teal-600 shadow transition hover:scale-105 active:scale-95"
                    onPointerDown={(event) => startRunnerCropDrag("top", event)}
                    style={{ top: `${activeRunnerImageEdit.cropTop}%` }}
                    type="button"
                  />
                  <button
                    className="absolute bottom-0 left-1/2 z-10 h-11 w-11 touch-none -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white bg-teal-600 shadow transition hover:scale-105 active:scale-95"
                    onPointerDown={(event) => startRunnerCropDrag("bottom", event)}
                    style={{ bottom: `${activeRunnerImageEdit.cropBottom}%` }}
                    type="button"
                  />
                  <button
                    className="absolute top-1/2 z-10 h-11 w-11 touch-none -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-teal-600 shadow transition hover:scale-105 active:scale-95"
                    onPointerDown={(event) => startRunnerCropDrag("left", event)}
                    style={{ left: `${activeRunnerImageEdit.cropLeft}%` }}
                    type="button"
                  />
                  <button
                    className="absolute top-1/2 z-10 h-11 w-11 touch-none translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-teal-600 shadow transition hover:scale-105 active:scale-95"
                    onPointerDown={(event) => startRunnerCropDrag("right", event)}
                    style={{ right: `${activeRunnerImageEdit.cropRight}%` }}
                    type="button"
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                  <span className="truncate">{activeRunnerImageEdit.file.name}</span>
                  <span>Kéo trực tiếp các chấm xanh trên ảnh để cắt mép giấy.</span>
                </div>
              </div>

              <div className="space-y-5 px-4 py-4 sm:px-6">
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-3">
                    <label className="flex items-start gap-3">
                      <input
                        checked={activeRunnerImageEdit.enhanceDocument}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700"
                        onChange={(event) => updateRunnerImageEdit({ enhanceDocument: event.target.checked })}
                        type="checkbox"
                      />
                      <div>
                        <p className="text-sm font-semibold text-slate-950">Tăng nét chứng từ</p>
                        <p className="mt-1 text-xs text-slate-500">Tăng nhẹ contrast/độ sáng để chữ trên bill dễ đọc hơn.</p>
                      </div>
                    </label>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
                    <p className="font-medium text-slate-900">Cách dùng</p>
                    <p className="mt-1">Kéo chấm trên, dưới, trái, phải để ôm sát mép chứng từ. Nếu cần quay lại toàn ảnh, bấm đặt lại crop.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        onClick={() =>
                          updateRunnerImageEdit({
                            cropBottom: 0,
                            cropLeft: 0,
                            cropRight: 0,
                            cropTop: 0,
                          })
                        }
                        type="button"
                        variant="outline"
                      >
                        Đặt lại crop
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                  <Button onClick={cancelRunnerImageEdit} type="button" variant="outline">
                    Bỏ ảnh này
                  </Button>
                  <Button onClick={() => void retakeRunnerImageEdit()} type="button" variant="outline">
                    Chụp lại
                  </Button>
                  <Button onClick={() => void commitRunnerImageEdit(false)} type="button" variant="outline">
                    Giữ nguyên
                  </Button>
                  <Button onClick={() => void commitRunnerImageEdit(true)} type="button">
                    Cắt & dùng
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {documentPreviewItems.length > 0 && activeDocumentPreview ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 px-4 py-4 backdrop-blur-[1px]">
          <div className="flex max-h-[calc(100vh-2rem)] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_30px_80px_rgba(15,23,42,0.2)]">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-4 sm:px-6">
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-slate-950">{documentPreviewTitle || "Chứng từ mua hàng"}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {documentPreviewItems.length} file chứng từ
                </p>
              </div>
              <button
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-xl text-slate-500 transition hover:border-slate-300 hover:text-slate-800"
                onClick={closeDocumentPreview}
                type="button"
              >
                ×
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
              <div className="rounded-3xl bg-slate-50 p-3">
                {activeDocumentPreview.isImage && !isActiveDocumentPreviewBroken ? (
                  <div className="overflow-hidden rounded-2xl bg-white">
                    <img
                      alt={activeDocumentPreview.name}
                      className="h-auto max-h-[60vh] w-full object-contain"
                      loading="lazy"
                      onError={() => markDocumentPreviewBroken(activeDocumentPreview.id)}
                      onLoad={() => clearDocumentPreviewBroken(activeDocumentPreview.id)}
                      src={activeDocumentPreview.url}
                    />
                  </div>
                ) : (
                  <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-2xl bg-white text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-200 text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                      {activeDocumentPreview.isImage ? "ẢNH" : "PDF"}
                    </div>
                    <p className="text-sm font-medium text-slate-900">{activeDocumentPreview.name}</p>
                    {activeDocumentPreview.isImage ? <p className="text-xs text-slate-500">Không preview được ảnh này trong màn hình hiện tại.</p> : null}
                    <a
                      className="text-sm font-medium text-teal-700 underline-offset-2 hover:underline"
                      href={activeDocumentPreview.url}
                      rel="noreferrer"
                      target="_blank"
                    >
                      Mở file
                    </a>
                  </div>
                )}
              </div>

              <div className="mt-4 flex gap-3 overflow-x-auto pb-1">
                {documentPreviewItems.map((item) => (
                  <button
                    className={`w-[88px] shrink-0 rounded-2xl border px-2 py-2 text-left transition ${
                      item.id === activeDocumentPreview.id
                        ? "border-teal-700 bg-teal-50"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                    key={item.id}
                    onClick={() => setActiveDocumentPreviewId(item.id)}
                    type="button"
                  >
                    {item.isImage && !brokenDocumentPreviewIds.includes(item.id) ? (
                      <img
                        alt={item.name}
                        className="h-[68px] w-full rounded-xl object-cover"
                        loading="lazy"
                        onError={() => markDocumentPreviewBroken(item.id)}
                        onLoad={() => clearDocumentPreviewBroken(item.id)}
                        src={item.url}
                      />
                    ) : (
                      <div className="flex h-[68px] w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                        {item.isImage ? "ẢNH" : "PDF"}
                      </div>
                    )}
                    <p className="mt-2 truncate text-[11px] text-slate-500">{item.name}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
      </div>
    </section>
  );
}
