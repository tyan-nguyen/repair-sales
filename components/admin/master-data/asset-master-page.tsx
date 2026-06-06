"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { CheckboxControl, FieldShell, inputClassName, SelectControl, StatusMessage } from "@/components/admin/master-data/form-controls";
import { MasterDataHeader } from "@/components/admin/master-data/master-data-header";
import { assetStatuses, assetTypes, MasterDataOption, normalizeCode, toOptions } from "@/lib/master-data/schema";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type AssetRow = {
  active: boolean | null;
  actual_manager_name: string | null;
  asset_code: string;
  asset_id: string;
  asset_name: string;
  asset_type: string;
  company_id: string;
  created_at?: string | null;
  current_status: string;
  default_location_id: string | null;
  deactivated_date: string | null;
  department_id: string | null;
  description: string | null;
  in_service_date: string | null;
  is_active: boolean;
  maintenance_department_id: string | null;
  maintenance_vendor_id: string | null;
  managing_department_id: string | null;
  manufacture_year: number | null;
  model: string | null;
  origin_country: string | null;
  owner_user_id: string | null;
  plate_no: string | null;
  primary_operator_name: string | null;
  purchase_date: string | null;
  serial_no: string | null;
  supplier_vendor_id: string | null;
  updated_at?: string | null;
  warranty_expiry_date: string | null;
  warranty_period_months: number | null;
};

type AssetDocumentRow = {
  asset_document_id: string;
  asset_id: string;
  document_type: string | null;
  file_name: string;
  file_url: string;
  note: string | null;
  uploaded_at: string;
  uploaded_by: string | null;
};

type AssetAssignmentRow = {
  asset_id: string;
  assignment_id: string;
  effective_from: string;
  effective_to: string | null;
  is_current: boolean;
  managing_department_id: string;
};

type ReferenceRow = {
  code?: string;
  id: string;
  label: string;
};

type AssetFormState = {
  active: boolean;
  actual_manager_name: string;
  asset_code: string;
  asset_name: string;
  asset_type: string;
  company_id: string;
  current_status: string;
  default_location_id: string;
  deactivated_date: string;
  description: string;
  group_id: string;
  in_service_date: string;
  maintenance_department_id: string;
  maintenance_vendor_id: string;
  managing_department_id: string;
  manufacture_year: string;
  model: string;
  origin_country: string;
  plate_no: string;
  primary_operator_name: string;
  purchase_date: string;
  serial_no: string;
  supplier_vendor_id: string;
  warranty_expiry_date: string;
  warranty_period_months: string;
};

type DocumentDraft = {
  document_type: string;
  file_name: string;
  file_url: string;
  note: string;
  temp_id: string;
};

const documentTypeOptions: MasterDataOption[] = [
  { label: "Hình ảnh", value: "IMAGE" },
  { label: "Bảo hành", value: "WARRANTY" },
  { label: "Biên bản / hồ sơ", value: "DOCUMENT" },
  { label: "Khác", value: "OTHER" },
];

function emptyForm(): AssetFormState {
  return {
    active: true,
    actual_manager_name: "",
    asset_code: "",
    asset_name: "",
    asset_type: "VEHICLE",
    company_id: "",
    current_status: "NORMAL",
    default_location_id: "",
    deactivated_date: "",
    description: "",
    group_id: "",
    in_service_date: "",
    maintenance_department_id: "",
    maintenance_vendor_id: "",
    managing_department_id: "",
    manufacture_year: "",
    model: "",
    origin_country: "",
    plate_no: "",
    primary_operator_name: "",
    purchase_date: "",
    serial_no: "",
    supplier_vendor_id: "",
    warranty_expiry_date: "",
    warranty_period_months: "",
  };
}

function emptyDocumentDraft(): Omit<DocumentDraft, "temp_id"> {
  return {
    document_type: "DOCUMENT",
    file_name: "",
    file_url: "",
    note: "",
  };
}

function formatDateInput(value: string | null | undefined) {
  return value ? String(value).slice(0, 10) : "";
}

function formatDateTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString("vi-VN") : "-";
}

function displayActive(value: boolean) {
  return value ? "Có" : "Không";
}

function computeWarrantyExpiry(baseDate: string, months: string) {
  if (!baseDate || !months) {
    return "";
  }

  const parsedMonths = Number(months);
  if (!Number.isFinite(parsedMonths) || parsedMonths < 0) {
    return "";
  }

  const date = new Date(`${baseDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  date.setMonth(date.getMonth() + parsedMonths);
  return date.toISOString().slice(0, 10);
}

function rowLabel(options: ReferenceRow[], value: string | null | undefined) {
  return options.find((option) => option.id === value)?.label ?? "-";
}

function currentManagingDepartmentId(asset: AssetRow, currentAssignments: Record<string, AssetAssignmentRow>) {
  return currentAssignments[asset.asset_id]?.managing_department_id ?? asset.managing_department_id ?? asset.department_id;
}

function nextTempId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const assetTypePrefixMap: Record<string, string> = {
  VEHICLE: "XE",
  EQUIPMENT: "TB",
  TOOL: "CC",
  OTHER: "TS",
};

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function resolveAssetPrefix(form: AssetFormState, assetGroups: ReferenceRow[]) {
  const groupPrefix = assetGroups.find((group) => group.id === form.group_id)?.code;
  return normalizeCode(groupPrefix || assetTypePrefixMap[form.asset_type] || "TS");
}

function buildSuggestedAssetCode(
  form: AssetFormState,
  assets: AssetRow[],
  assetGroups: ReferenceRow[],
  editingId: string | null,
) {
  const prefix = resolveAssetPrefix(form, assetGroups);
  const pattern = new RegExp(`^${escapeRegex(prefix)}-(\\d{4})$`);
  const nextNumber =
    assets
      .filter((asset) => asset.company_id === form.company_id && asset.asset_id !== editingId)
      .map((asset) => {
        const match = String(asset.asset_code || "").match(pattern);
        return match ? Number(match[1]) : 0;
      })
      .reduce((maxValue, current) => Math.max(maxValue, current), 0) + 1;

  return `${prefix}-${String(nextNumber).padStart(4, "0")}`;
}

export function AssetMasterPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const router = useRouter();
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [currentAssignments, setCurrentAssignments] = useState<Record<string, AssetAssignmentRow>>({});
  const [companies, setCompanies] = useState<ReferenceRow[]>([]);
  const [departments, setDepartments] = useState<ReferenceRow[]>([]);
  const [locations, setLocations] = useState<ReferenceRow[]>([]);
  const [vendors, setVendors] = useState<ReferenceRow[]>([]);
  const [assetGroups, setAssetGroups] = useState<ReferenceRow[]>([]);
  const [assetGroupByAssetId, setAssetGroupByAssetId] = useState<Record<string, string>>({});
  const [existingDocuments, setExistingDocuments] = useState<AssetDocumentRow[]>([]);
  const [pendingDocuments, setPendingDocuments] = useState<DocumentDraft[]>([]);
  const [documentDraft, setDocumentDraft] = useState(emptyDocumentDraft());
  const [form, setForm] = useState<AssetFormState>(emptyForm());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterAssetType, setFilterAssetType] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterDepartment, setFilterDepartment] = useState("");
  const [filterActive, setFilterActive] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [warrantyExpiryTouched, setWarrantyExpiryTouched] = useState(false);
  const [quickEditAssetId, setQuickEditAssetId] = useState<string | null>(null);
  const [quickEditForm, setQuickEditForm] = useState({ actual_manager_name: "", primary_operator_name: "" });
  const [isQuickSaving, setIsQuickSaving] = useState(false);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [openActionMenuAssetId, setOpenActionMenuAssetId] = useState<string | null>(null);

  useEffect(() => {
    if (!openActionMenuAssetId) {
      return;
    }

    function handleCloseActionMenu() {
      setOpenActionMenuAssetId(null);
    }

    document.addEventListener("click", handleCloseActionMenu);
    return () => document.removeEventListener("click", handleCloseActionMenu);
  }, [openActionMenuAssetId]);

  async function loadDocuments(assetId: string) {
    const { data, error } = await supabase
      .from("asset_documents")
      .select("asset_document_id, asset_id, file_name, file_url, document_type, note, uploaded_by, uploaded_at")
      .eq("asset_id", assetId)
      .order("uploaded_at", { ascending: false });

    if (error) {
      throw error;
    }

    setExistingDocuments((data ?? []) as AssetDocumentRow[]);
  }

  async function loadData() {
    setIsLoading(true);
    setErrorMessage(null);

    const [
      authResult,
      assetResult,
      assignmentResult,
      companyResult,
      departmentResult,
      locationResult,
      vendorResult,
      assetGroupResult,
      assetGroupMemberResult,
    ] = await Promise.all([
      supabase.auth.getUser(),
      supabase
        .from("assets")
        .select("asset_id, company_id, department_id, asset_code, asset_name, plate_no, asset_type, current_status, is_active, active, actual_manager_name, default_location_id, manufacture_year, serial_no, model, origin_country, warranty_period_months, supplier_vendor_id, description, owner_user_id, primary_operator_name, managing_department_id, maintenance_vendor_id, maintenance_department_id, purchase_date, in_service_date, warranty_expiry_date, deactivated_date, created_at, updated_at")
        .order("asset_code"),
      supabase
        .from("asset_management_assignments")
        .select("assignment_id, asset_id, managing_department_id, effective_from, effective_to, is_current")
        .eq("is_current", true),
      supabase.from("companies").select("company_id, company_code, company_name").order("company_code"),
      supabase.from("departments").select("department_id, department_code, department_name").order("department_code"),
      supabase.from("locations").select("location_id, location_code, location_name").order("location_code"),
      supabase.from("vendors").select("vendor_id, vendor_code, vendor_name").order("vendor_code"),
      supabase.from("asset_groups").select("asset_group_id, group_code, group_name").order("group_code"),
      supabase.from("asset_group_members").select("asset_group_id, asset_id"),
    ]);

    const firstError =
      assetResult.error ??
      assignmentResult.error ??
      companyResult.error ??
      departmentResult.error ??
      locationResult.error ??
      vendorResult.error ??
      assetGroupResult.error ??
      assetGroupMemberResult.error;

    if (firstError) {
      setErrorMessage(firstError.message);
      setIsLoading(false);
      return;
    }

    setCurrentUserId(authResult.data.user?.id ?? null);
    setCurrentAssignments(
      Object.fromEntries(
        (((assignmentResult.data ?? []) as AssetAssignmentRow[]).map((row) => [row.asset_id, row])),
      ),
    );
    const loadedCompanies = (companyResult.data ?? []).map((row) => ({
      id: row.company_id,
      label: `${row.company_code} - ${row.company_name}`,
    }));

    setAssets((assetResult.data ?? []) as AssetRow[]);
    setCompanies(
      loadedCompanies,
    );
    setDepartments(
      (departmentResult.data ?? []).map((row) => ({
        id: row.department_id,
        label: `${row.department_code} - ${row.department_name}`,
      })),
    );
    setLocations(
      (locationResult.data ?? []).map((row) => ({
        id: row.location_id,
        label: `${row.location_code} - ${row.location_name}`,
      })),
    );
    setVendors(
      (vendorResult.data ?? []).map((row) => ({
        id: row.vendor_id,
        label: `${row.vendor_code} - ${row.vendor_name}`,
      })),
    );
    setAssetGroups(
      (assetGroupResult.data ?? []).map((row) => ({
        code: row.group_code,
        id: row.asset_group_id,
        label: `${row.group_code} - ${row.group_name}`,
      })),
    );
    setAssetGroupByAssetId(
      Object.fromEntries(((assetGroupMemberResult.data ?? []) as Array<{ asset_group_id: string; asset_id: string }>).map((row) => [row.asset_id, row.asset_group_id])),
    );
    setForm((current) => ({
      ...current,
      asset_code: current.asset_code || buildSuggestedAssetCode({ ...current, company_id: current.company_id || loadedCompanies[0]?.id || "" }, (assetResult.data ?? []) as AssetRow[], (assetGroupResult.data ?? []).map((row) => ({
        code: row.group_code,
        id: row.asset_group_id,
        label: `${row.group_code} - ${row.group_name}`,
      })), null),
      company_id: current.company_id || loadedCompanies[0]?.id || "",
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
  }, []);

  const visibleAssets = assets.filter((asset) => {
    const haystack = [asset.asset_code, asset.asset_name, asset.plate_no, asset.serial_no]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const matchesSearch = !search.trim() || haystack.includes(search.trim().toLowerCase());
    const matchesType = !filterAssetType || asset.asset_type === filterAssetType;
    const matchesStatus = !filterStatus || asset.current_status === filterStatus;
    const matchesDepartment = !filterDepartment || currentManagingDepartmentId(asset, currentAssignments) === filterDepartment;
    const activeValue = asset.active ?? asset.is_active;
    const matchesActive = !filterActive || String(Boolean(activeValue)) === filterActive;

    return matchesSearch && matchesType && matchesStatus && matchesDepartment && matchesActive;
  });

  function resetForm() {
    const resetState = {
      ...emptyForm(),
      company_id: companies[0]?.id ?? "",
    };
    setEditingId(null);
    setForm({
      ...resetState,
      asset_code: buildSuggestedAssetCode(resetState, assets, assetGroups, null),
    });
    setExistingDocuments([]);
    setPendingDocuments([]);
    setDocumentDraft(emptyDocumentDraft());
    setWarrantyExpiryTouched(false);
    setErrorMessage(null);
    setSuccessMessage(null);
  }

  function openCreateEditor() {
    resetForm();
    setIsEditorOpen(true);
  }

  function closeEditor() {
    setIsEditorOpen(false);
    setErrorMessage(null);
  }

  async function startEdit(asset: AssetRow) {
    setIsEditorOpen(true);
    setEditingId(asset.asset_id);
    setForm({
      active: asset.active ?? asset.is_active,
      actual_manager_name: asset.actual_manager_name ?? "",
      asset_code: asset.asset_code,
      asset_name: asset.asset_name,
      asset_type: asset.asset_type,
      company_id: asset.company_id,
      current_status: asset.current_status,
      default_location_id: asset.default_location_id ?? "",
      deactivated_date: formatDateInput(asset.deactivated_date),
      description: asset.description ?? "",
      group_id: assetGroupByAssetId[asset.asset_id] ?? "",
      in_service_date: formatDateInput(asset.in_service_date),
      maintenance_department_id: asset.maintenance_department_id ?? "",
      maintenance_vendor_id: asset.maintenance_vendor_id ?? "",
      managing_department_id: currentManagingDepartmentId(asset, currentAssignments) ?? "",
      manufacture_year: asset.manufacture_year ? String(asset.manufacture_year) : "",
      model: asset.model ?? "",
      origin_country: asset.origin_country ?? "",
      plate_no: asset.plate_no ?? "",
      primary_operator_name: asset.primary_operator_name ?? "",
      purchase_date: formatDateInput(asset.purchase_date),
      serial_no: asset.serial_no ?? "",
      supplier_vendor_id: asset.supplier_vendor_id ?? "",
      warranty_expiry_date: formatDateInput(asset.warranty_expiry_date),
      warranty_period_months: asset.warranty_period_months !== null ? String(asset.warranty_period_months) : "",
    });
    setWarrantyExpiryTouched(Boolean(asset.warranty_expiry_date));
    setPendingDocuments([]);
    setDocumentDraft(emptyDocumentDraft());
    setSuccessMessage(null);
    setErrorMessage(null);
    setQuickEditAssetId(null);
    await loadDocuments(asset.asset_id);
  }

  function updateForm<K extends keyof AssetFormState>(key: K, value: AssetFormState[K]) {
    setForm((current) => {
      const next = { ...current, [key]: value };

      if (!warrantyExpiryTouched && (key === "purchase_date" || key === "in_service_date" || key === "warranty_period_months")) {
        next.warranty_expiry_date = computeWarrantyExpiry(next.in_service_date || next.purchase_date, next.warranty_period_months);
      }

      if (key === "active" && value === true) {
        next.deactivated_date = "";
      }

      if (!editingId && (key === "company_id" || key === "asset_type" || key === "group_id")) {
        next.asset_code = buildSuggestedAssetCode(next, assets, assetGroups, null);
      }

      return next;
    });
  }

  function addPendingDocument() {
    if (!documentDraft.file_name.trim() || !documentDraft.file_url.trim()) {
      setErrorMessage("Tài liệu cần có tên file và link/file URL.");
      return;
    }

    setPendingDocuments((current) => [
      ...current,
      {
        ...documentDraft,
        file_name: documentDraft.file_name.trim(),
        file_url: documentDraft.file_url.trim(),
        note: documentDraft.note.trim(),
        temp_id: nextTempId(),
      },
    ]);
    setDocumentDraft(emptyDocumentDraft());
    setErrorMessage(null);
  }

  async function deleteExistingDocument(assetDocumentId: string) {
    const { error } = await supabase.from("asset_documents").delete().eq("asset_document_id", assetDocumentId);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setExistingDocuments((current) => current.filter((document) => document.asset_document_id !== assetDocumentId));
    setSuccessMessage("Đã xóa tài liệu khỏi tài sản.");
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!form.company_id || !form.asset_name.trim()) {
      setErrorMessage("Cần nhập công ty và tên tài sản.");
      setIsSaving(false);
      return;
    }

    if (!form.asset_type || !form.current_status) {
      setErrorMessage("Cần chọn loại tài sản và trạng thái hiện tại.");
      setIsSaving(false);
      return;
    }

    const payload = {
      active: form.active,
      actual_manager_name: form.actual_manager_name.trim() || null,
      asset_code: editingId ? normalizeCode(form.asset_code) : buildSuggestedAssetCode(form, assets, assetGroups, null),
      asset_name: form.asset_name.trim(),
      asset_type: form.asset_type,
      company_id: form.company_id,
      current_status: form.current_status,
      default_location_id: form.default_location_id || null,
      deactivated_date: form.deactivated_date || null,
      department_id: form.managing_department_id || null,
      description: form.description.trim() || null,
      in_service_date: form.in_service_date || null,
      is_active: form.active,
      maintenance_department_id: form.maintenance_department_id || null,
      maintenance_vendor_id: form.maintenance_vendor_id || null,
      managing_department_id: form.managing_department_id || null,
      manufacture_year: form.manufacture_year ? Number(form.manufacture_year) : null,
      model: form.model.trim() || null,
      origin_country: form.origin_country.trim() || null,
      plate_no: form.plate_no.trim() || null,
      primary_operator_name: form.primary_operator_name.trim() || null,
      purchase_date: form.purchase_date || null,
      serial_no: form.serial_no.trim() || null,
      supplier_vendor_id: form.supplier_vendor_id || null,
      warranty_expiry_date:
        form.warranty_expiry_date || computeWarrantyExpiry(form.in_service_date || form.purchase_date, form.warranty_period_months) || null,
      warranty_period_months: form.warranty_period_months ? Number(form.warranty_period_months) : null,
    };

    const query = editingId
      ? supabase.from("assets").update(payload).eq("asset_id", editingId).select("*").single()
      : supabase.from("assets").insert(payload).select("*").single();

    const { data, error } = await query;

    if (error) {
      setErrorMessage(error.message);
      setIsSaving(false);
      return;
    }

    const savedAsset = data as AssetRow;

    const currentAssignment = currentAssignments[savedAsset.asset_id] ?? null;
    const nextManagingDepartmentId = form.managing_department_id || null;
    const today = new Date().toISOString().slice(0, 10);

    if (currentAssignment && currentAssignment.managing_department_id !== nextManagingDepartmentId) {
      const { error: closeAssignmentError } = await supabase
        .from("asset_management_assignments")
        .update({
          effective_to: today,
          is_current: false,
        })
        .eq("assignment_id", currentAssignment.assignment_id);

      if (closeAssignmentError) {
        setErrorMessage(closeAssignmentError.message);
        setIsSaving(false);
        return;
      }
    }

    if (nextManagingDepartmentId && (!currentAssignment || currentAssignment.managing_department_id !== nextManagingDepartmentId)) {
      const { error: insertAssignmentError } = await supabase.from("asset_management_assignments").insert({
        asset_id: savedAsset.asset_id,
        effective_from: today,
        is_current: true,
        managing_department_id: nextManagingDepartmentId,
        notes: editingId ? "Cập nhật đơn vị quản lý từ hồ sơ tài sản." : "Khởi tạo từ hồ sơ tài sản.",
      });

      if (insertAssignmentError) {
        setErrorMessage(insertAssignmentError.message);
        setIsSaving(false);
        return;
      }
    }

    const deleteGroupResult = await supabase.from("asset_group_members").delete().eq("asset_id", savedAsset.asset_id);
    if (deleteGroupResult.error) {
      setErrorMessage(deleteGroupResult.error.message);
      setIsSaving(false);
      return;
    }

    if (form.group_id) {
      const groupInsertResult = await supabase.from("asset_group_members").insert({
        asset_group_id: form.group_id,
        asset_id: savedAsset.asset_id,
      });

      if (groupInsertResult.error) {
        setErrorMessage(groupInsertResult.error.message);
        setIsSaving(false);
        return;
      }
    }

    if (pendingDocuments.length > 0) {
      const { error: documentInsertError } = await supabase.from("asset_documents").insert(
        pendingDocuments.map((document) => ({
          asset_id: savedAsset.asset_id,
          document_type: document.document_type || null,
          file_name: document.file_name,
          file_url: document.file_url,
          note: document.note || null,
          uploaded_by: currentUserId,
        })),
      );

      if (documentInsertError) {
        setErrorMessage(documentInsertError.message);
        setIsSaving(false);
        return;
      }
    }

    await loadData();

    if (editingId) {
      await loadDocuments(savedAsset.asset_id);
      setEditingId(savedAsset.asset_id);
      setIsEditorOpen(true);
      setPendingDocuments([]);
      setDocumentDraft(emptyDocumentDraft());
      setSuccessMessage("Đã cập nhật tài sản.");
    } else {
      resetForm();
      setIsEditorOpen(true);
      setSuccessMessage("Đã tạo tài sản mới.");
    }

    setIsSaving(false);
  }

  async function toggleAssetActive(asset: AssetRow) {
    const nextActive = !(asset.active ?? asset.is_active);
    const { error } = await supabase
      .from("assets")
      .update({
        active: nextActive,
        deactivated_date: nextActive ? null : new Date().toISOString().slice(0, 10),
        is_active: nextActive,
      })
      .eq("asset_id", asset.asset_id);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    await loadData();
    setSuccessMessage(nextActive ? "Đã kích hoạt lại tài sản." : "Đã ngưng hoạt động tài sản.");
  }

  function startQuickEdit(asset: AssetRow) {
    setQuickEditAssetId(asset.asset_id);
    setQuickEditForm({
      actual_manager_name: asset.actual_manager_name ?? "",
      primary_operator_name: asset.primary_operator_name ?? "",
    });
    setErrorMessage(null);
    setSuccessMessage(null);
  }

  async function saveQuickEdit() {
    if (!quickEditAssetId) {
      return;
    }

    setIsQuickSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    const { error } = await supabase
      .from("assets")
      .update({
        actual_manager_name: quickEditForm.actual_manager_name.trim() || null,
        primary_operator_name: quickEditForm.primary_operator_name.trim() || null,
      })
      .eq("asset_id", quickEditAssetId);

    if (error) {
      setErrorMessage(error.message);
      setIsQuickSaving(false);
      return;
    }

    await loadData();
    setIsQuickSaving(false);
    setSuccessMessage("Đã cập nhật nhanh thông tin quản lý / vận hành.");
  }

  function openAssetDossier(assetId: string) {
    router.push(`/admin/master-data/assets/${assetId}`);
  }

  const assetTypeOptions = toOptions(assetTypes);
  const assetStatusOptions = toOptions(assetStatuses);

  return (
    <section className="space-y-6 bg-white px-4 md:px-6">
      <MasterDataHeader
        actions={
          <button
            className="rounded-xl bg-[#1f5d7a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#184a61]"
            onClick={openCreateEditor}
            type="button"
          >
            Thêm mới
          </button>
        }
        description="Quản lý hồ sơ tài sản dài hạn cho sửa chữa, dossier, điều động sử dụng, bảo hành và tài liệu đi kèm."
        title="Tài sản / xe"
      />

      <section className="border-t border-slate-200 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Danh sách</p>
            <h2 className="mt-1 text-2xl font-semibold text-slate-950">Tài sản hiện có</h2>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <FieldShell label="Tìm kiếm">
            <input
              className={inputClassName}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm mã, tên, biển số, serial..."
              value={search}
            />
          </FieldShell>
          <FieldShell label="Lọc theo loại">
            <SelectControl onChange={setFilterAssetType} options={assetTypeOptions} value={filterAssetType} />
          </FieldShell>
          <FieldShell label="Lọc theo trạng thái">
            <SelectControl onChange={setFilterStatus} options={assetStatusOptions} value={filterStatus} />
          </FieldShell>
          <FieldShell label="Lọc theo đơn vị quản lý">
            <SelectControl
              onChange={setFilterDepartment}
              options={departments.map((department) => ({ label: department.label, value: department.id }))}
              value={filterDepartment}
            />
          </FieldShell>
          <FieldShell label="Lọc theo hoạt động">
            <SelectControl
              onChange={setFilterActive}
              options={[
                { label: "Đang hoạt động", value: "true" },
                { label: "Ngưng hoạt động", value: "false" },
              ]}
              value={filterActive}
            />
          </FieldShell>
        </div>

        {quickEditAssetId ? (
          <div className="mt-6 border-t border-slate-200 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Sửa nhanh từ danh sách</p>
                <h3 className="mt-1 text-lg font-semibold text-slate-950">
                  {assets.find((asset) => asset.asset_id === quickEditAssetId)?.asset_code ?? "-"} - {assets.find((asset) => asset.asset_id === quickEditAssetId)?.asset_name ?? ""}
                </h3>
              </div>
              <button
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
                onClick={() => setQuickEditAssetId(null)}
                type="button"
              >
                Đóng
              </button>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <FieldShell label="Người quản lý thực tế">
                <input
                  className={inputClassName}
                  onChange={(event) => setQuickEditForm((current) => ({ ...current, actual_manager_name: event.target.value }))}
                  value={quickEditForm.actual_manager_name}
                />
              </FieldShell>
              <FieldShell label="Người vận hành chính">
                <input
                  className={inputClassName}
                  onChange={(event) => setQuickEditForm((current) => ({ ...current, primary_operator_name: event.target.value }))}
                  value={quickEditForm.primary_operator_name}
                />
              </FieldShell>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                className="rounded-xl bg-[#1f5d7a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#184a61] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isQuickSaving}
                onClick={() => saveQuickEdit().catch((error: Error) => setErrorMessage(error.message))}
                type="button"
              >
                {isQuickSaving ? "Đang lưu..." : "Lưu nhanh"}
              </button>
            </div>
          </div>
        ) : null}

        {isLoading ? (
          <p className="mt-6 text-sm text-slate-500">Đang tải dữ liệu tài sản...</p>
        ) : (
          <>
            <div className="mt-5 hidden overflow-x-auto md:block">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.18em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Mã tài sản</th>
                    <th className="px-4 py-3">Tên tài sản</th>
                    <th className="px-4 py-3">Loại</th>
                    <th className="px-4 py-3">Đơn vị quản lý tài sản</th>
                    <th className="px-4 py-3">Người quản lý thực tế</th>
                    <th className="px-4 py-3">Người vận hành chính</th>
                    <th className="px-4 py-3">Biển số</th>
                    <th className="px-4 py-3">Serial</th>
                    <th className="px-4 py-3">Vị trí mặc định / bãi gốc</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Hoạt động</th>
                    <th className="px-4 py-3 text-right"></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAssets.length === 0 ? (
                    <tr>
                      <td className="px-4 py-5 text-slate-500" colSpan={12}>
                        Chưa có tài sản phù hợp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    visibleAssets.map((asset) => {
                      const activeValue = asset.active ?? asset.is_active;
                      return (
                        <tr
                          className="cursor-pointer border-t border-slate-200 hover:bg-slate-50"
                          key={asset.asset_id}
                          onClick={() => openAssetDossier(asset.asset_id)}
                        >
                          <td className="px-4 py-3 font-semibold text-slate-950">{asset.asset_code}</td>
                          <td className="px-4 py-3 text-slate-700">{asset.asset_name}</td>
                          <td className="px-4 py-3 text-slate-700">{assetTypeOptions.find((option) => option.value === asset.asset_type)?.label ?? asset.asset_type}</td>
                          <td className="px-4 py-3 text-slate-700">{rowLabel(departments, currentManagingDepartmentId(asset, currentAssignments))}</td>
                          <td className="px-4 py-3 text-slate-700">{asset.actual_manager_name || "-"}</td>
                          <td className="px-4 py-3 text-slate-700">{asset.primary_operator_name || "-"}</td>
                          <td className="px-4 py-3 text-slate-700">{asset.plate_no || "-"}</td>
                          <td className="px-4 py-3 text-slate-700">{asset.serial_no || "-"}</td>
                          <td className="px-4 py-3 text-slate-700">{rowLabel(locations, asset.default_location_id)}</td>
                          <td className="px-4 py-3 text-slate-700">{assetStatusOptions.find((option) => option.value === asset.current_status)?.label ?? asset.current_status}</td>
                          <td className="px-4 py-3 text-slate-700">{displayActive(activeValue)}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="relative flex justify-end">
                              <button
                                aria-label="Mở menu thao tác"
                                className="inline-flex h-10 w-8 items-center justify-center text-2xl font-semibold leading-none text-slate-500 hover:text-slate-800"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setOpenActionMenuAssetId((current) => (current === asset.asset_id ? null : asset.asset_id));
                                }}
                                type="button"
                              >
                                ⋮
                              </button>
                              {openActionMenuAssetId === asset.asset_id ? (
                                <div
                                  className="absolute right-0 top-12 z-10 w-44 rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
                                  onClick={(event) => event.stopPropagation()}
                                >
                                  <button
                                    className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                                    onClick={() => {
                                      setOpenActionMenuAssetId(null);
                                      startQuickEdit(asset);
                                    }}
                                    type="button"
                                  >
                                    QL / VH
                                  </button>
                                  <button
                                    className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                                    onClick={() => {
                                      setOpenActionMenuAssetId(null);
                                      startEdit(asset).catch((error: Error) => setErrorMessage(error.message));
                                    }}
                                    type="button"
                                  >
                                    Sửa
                                  </button>
                                  <button
                                    className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                                    onClick={() => {
                                      setOpenActionMenuAssetId(null);
                                      toggleAssetActive(asset).catch((error: Error) => setErrorMessage(error.message));
                                    }}
                                    type="button"
                                  >
                                    {activeValue ? "Ngưng hoạt động" : "Kích hoạt"}
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-5 space-y-3 md:hidden">
              {visibleAssets.length === 0 ? (
                <p className="text-sm text-slate-500">Chưa có tài sản phù hợp bộ lọc.</p>
              ) : (
                visibleAssets.map((asset) => {
                  const activeValue = asset.active ?? asset.is_active;
                  return (
                    <div className="border-t border-slate-200 py-4 first:border-t-0" key={asset.asset_id} onClick={() => openAssetDossier(asset.asset_id)} role="button" tabIndex={0}>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{asset.asset_code}</p>
                          <h3 className="mt-1 text-base font-semibold text-slate-950">{asset.asset_name}</h3>
                        </div>
                        <span className="text-xs font-medium text-slate-500">{assetStatusOptions.find((option) => option.value === asset.current_status)?.label ?? asset.current_status}</span>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                        <MobileMetric label="Loại" value={assetTypeOptions.find((option) => option.value === asset.asset_type)?.label ?? asset.asset_type} />
                        <MobileMetric label="Biển số" value={asset.plate_no || "-"} />
                        <MobileMetric label="Serial" value={asset.serial_no || "-"} />
                        <MobileMetric label="Đang hoạt động" value={displayActive(activeValue)} />
                        <MobileMetric label="Đơn vị quản lý tài sản" value={rowLabel(departments, currentManagingDepartmentId(asset, currentAssignments))} />
                        <MobileMetric label="Người quản lý thực tế" value={asset.actual_manager_name || "-"} />
                        <MobileMetric label="Người vận hành chính" value={asset.primary_operator_name || "-"} />
                        <MobileMetric label="Vị trí" value={rowLabel(locations, asset.default_location_id)} />
                      </div>
                      <div className="mt-4 flex gap-2">
                        <button
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
                          onClick={(event) => {
                            event.stopPropagation();
                            startQuickEdit(asset);
                          }}
                          type="button"
                        >
                          QL / VH
                        </button>
                        <button
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"
                          onClick={(event) => {
                            event.stopPropagation();
                            startEdit(asset).catch((error: Error) => setErrorMessage(error.message));
                          }}
                          type="button"
                        >
                          Sửa
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </section>

      {isEditorOpen ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-50">
          <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur md:px-8 lg:px-10">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Hồ sơ tài sản</p>
                <h2 className="mt-1 text-3xl font-semibold text-slate-950">{editingId ? "Sửa tài sản" : "Tạo tài sản mới"}</h2>
                <p className="mt-2 text-sm text-slate-600">Biểu mẫu full-screen để tạo hoặc chỉnh hồ sơ mặc định cho tài sản.</p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                  onClick={resetForm}
                  type="button"
                >
                  {editingId ? "Tạo biểu mẫu mới" : "Xóa nhập liệu"}
                </button>
                <button
                  className="rounded-xl bg-[#1f5d7a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#184a61] disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSaving}
                  form="asset-editor-form"
                  type="submit"
                >
                  {isSaving ? "Đang lưu..." : editingId ? "Lưu cập nhật" : "Tạo tài sản"}
                </button>
                <button
                  aria-label="Đóng biểu mẫu tài sản"
                  className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-300 bg-white text-3xl font-light text-slate-700 hover:bg-slate-50"
                  onClick={closeEditor}
                  type="button"
                >
                  ×
                </button>
              </div>
            </div>
          </div>

          <div className="mx-auto w-full max-w-[1480px] px-5 py-6 md:px-8 lg:px-10">
            <form className="space-y-5 bg-white px-4 md:px-6" id="asset-editor-form" onSubmit={handleSave}>
              <StatusMessage message={errorMessage} tone="error" />
              <StatusMessage message={successMessage} tone="success" />

              <AssetSection title="1. Thông tin chung">
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <FieldShell label="Công ty">
                    <SelectControl
                      includeBlank={false}
                      onChange={(value) => updateForm("company_id", value)}
                      options={companies.map((company) => ({ label: company.label, value: company.id }))}
                      value={form.company_id}
                    />
                  </FieldShell>
                  <FieldShell label="Loại thiết bị / loại tài sản">
                    <SelectControl
                      includeBlank={false}
                      onChange={(value) => updateForm("asset_type", value)}
                      options={assetTypeOptions}
                      value={form.asset_type}
                    />
                  </FieldShell>
                  <FieldShell label="Mã tài sản">
                    <input className={inputClassName} disabled value={editingId ? form.asset_code : buildSuggestedAssetCode(form, assets, assetGroups, null)} />
                  </FieldShell>
                  <FieldShell label="Tên tài sản">
                    <input className={inputClassName} onChange={(event) => updateForm("asset_name", event.target.value)} value={form.asset_name} />
                  </FieldShell>
                  <FieldShell label="Vị trí mặc định / bãi gốc">
                    <SelectControl
                      onChange={(value) => updateForm("default_location_id", value)}
                      options={locations.map((location) => ({ label: location.label, value: location.id }))}
                      value={form.default_location_id}
                    />
                  </FieldShell>
                  <FieldShell label="Nhóm tài sản">
                    <SelectControl
                      onChange={(value) => updateForm("group_id", value)}
                      options={assetGroups.map((group) => ({ label: group.label, value: group.id }))}
                      value={form.group_id}
                    />
                  </FieldShell>
                </div>
              </AssetSection>

              <AssetSection title="2. Thông tin kỹ thuật">
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <FieldShell label="Năm sản xuất">
                    <input className={inputClassName} min="1950" onChange={(event) => updateForm("manufacture_year", event.target.value)} type="number" value={form.manufacture_year} />
                  </FieldShell>
                  <FieldShell label="Serial">
                    <input className={inputClassName} onChange={(event) => updateForm("serial_no", event.target.value)} value={form.serial_no} />
                  </FieldShell>
                  <FieldShell label="Biển số">
                    <input className={inputClassName} onChange={(event) => updateForm("plate_no", event.target.value)} value={form.plate_no} />
                  </FieldShell>
                  <FieldShell label="Model">
                    <input className={inputClassName} onChange={(event) => updateForm("model", event.target.value)} value={form.model} />
                  </FieldShell>
                  <FieldShell label="Xuất xứ">
                    <input className={inputClassName} onChange={(event) => updateForm("origin_country", event.target.value)} value={form.origin_country} />
                  </FieldShell>
                  <FieldShell label="Bảo hành (tháng)">
                    <input className={inputClassName} min="0" onChange={(event) => updateForm("warranty_period_months", event.target.value)} type="number" value={form.warranty_period_months} />
                  </FieldShell>
                  <FieldShell label="Hạn bảo hành">
                    <input
                      className={inputClassName}
                      onChange={(event) => {
                        setWarrantyExpiryTouched(Boolean(event.target.value));
                        updateForm("warranty_expiry_date", event.target.value);
                      }}
                      type="date"
                      value={form.warranty_expiry_date}
                    />
                  </FieldShell>
                  <FieldShell label="Đơn vị cung cấp">
                    <SelectControl
                      onChange={(value) => updateForm("supplier_vendor_id", value)}
                      options={vendors.map((vendor) => ({ label: vendor.label, value: vendor.id }))}
                      value={form.supplier_vendor_id}
                    />
                  </FieldShell>
                </div>
                <div className="mt-4">
                  <FieldShell label="Miêu tả">
                    <textarea
                      className={`${inputClassName} min-h-28`}
                      onChange={(event) => updateForm("description", event.target.value)}
                      value={form.description}
                    />
                  </FieldShell>
                </div>
              </AssetSection>

              <AssetSection title="3. Quản lý / vận hành">
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <FieldShell label="Người quản lý thực tế">
                    <input className={inputClassName} onChange={(event) => updateForm("actual_manager_name", event.target.value)} value={form.actual_manager_name} />
                  </FieldShell>
                  <FieldShell label="Đơn vị quản lý tài sản">
                    <SelectControl
                      onChange={(value) => updateForm("managing_department_id", value)}
                      options={departments.map((department) => ({ label: department.label, value: department.id }))}
                      value={form.managing_department_id}
                    />
                  </FieldShell>
                  <FieldShell label="Người vận hành chính">
                    <input className={inputClassName} onChange={(event) => updateForm("primary_operator_name", event.target.value)} value={form.primary_operator_name} />
                  </FieldShell>
                  <FieldShell label="Đơn vị bảo trì (bộ phận)">
                    <SelectControl
                      onChange={(value) => updateForm("maintenance_department_id", value)}
                      options={departments.map((department) => ({ label: department.label, value: department.id }))}
                      value={form.maintenance_department_id}
                    />
                  </FieldShell>
                  <FieldShell label="Đơn vị bảo trì (vendor)">
                    <SelectControl
                      onChange={(value) => updateForm("maintenance_vendor_id", value)}
                      options={vendors.map((vendor) => ({ label: vendor.label, value: vendor.id }))}
                      value={form.maintenance_vendor_id}
                    />
                  </FieldShell>
                </div>
              </AssetSection>

              <AssetSection title="4. Thời gian và trạng thái">
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                  <FieldShell label="Ngày mua">
                    <input className={inputClassName} onChange={(event) => updateForm("purchase_date", event.target.value)} type="date" value={form.purchase_date} />
                  </FieldShell>
                  <FieldShell label="Ngày đưa vào sử dụng">
                    <input className={inputClassName} onChange={(event) => updateForm("in_service_date", event.target.value)} type="date" value={form.in_service_date} />
                  </FieldShell>
                  <FieldShell label="Ngày ngưng hoạt động">
                    <input className={inputClassName} onChange={(event) => updateForm("deactivated_date", event.target.value)} type="date" value={form.deactivated_date} />
                  </FieldShell>
                  <FieldShell label="Trạng thái hiện tại">
                    <SelectControl
                      includeBlank={false}
                      onChange={(value) => updateForm("current_status", value)}
                      options={assetStatusOptions}
                      value={form.current_status}
                    />
                  </FieldShell>
                  <div className="flex items-end">
                    <CheckboxControl checked={form.active} label="Đang hoạt động" onChange={(checked) => updateForm("active", checked)} />
                  </div>
                </div>
              </AssetSection>

              <AssetSection title="5. Tài liệu">
                <p className="text-sm text-slate-600">
                  Vòng này chưa làm upload file thật. Bạn có thể nhập link/file URL placeholder để gắn tài liệu, hình ảnh, bảo hành hoặc biên bản cho tài sản.
                </p>
                <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <FieldShell label="Loại tài liệu">
                    <SelectControl
                      includeBlank={false}
                      onChange={(value) => setDocumentDraft((current) => ({ ...current, document_type: value }))}
                      options={documentTypeOptions}
                      value={documentDraft.document_type}
                    />
                  </FieldShell>
                  <FieldShell label="Tên file / tiêu đề">
                    <input
                      className={inputClassName}
                      onChange={(event) => setDocumentDraft((current) => ({ ...current, file_name: event.target.value }))}
                      value={documentDraft.file_name}
                    />
                  </FieldShell>
                  <FieldShell label="Link / file URL">
                    <input
                      className={inputClassName}
                      onChange={(event) => setDocumentDraft((current) => ({ ...current, file_url: event.target.value }))}
                      value={documentDraft.file_url}
                    />
                  </FieldShell>
                  <div className="flex items-end">
                    <button
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
                      onClick={addPendingDocument}
                      type="button"
                    >
                      Thêm tài liệu chờ lưu
                    </button>
                  </div>
                </div>
                <div className="mt-4">
                  <FieldShell label="Ghi chú tài liệu">
                    <textarea
                      className={`${inputClassName} min-h-24`}
                      onChange={(event) => setDocumentDraft((current) => ({ ...current, note: event.target.value }))}
                      value={documentDraft.note}
                    />
                  </FieldShell>
                </div>

                <div className="mt-5 grid gap-4 xl:grid-cols-2">
                  <DocumentList
                    documents={pendingDocuments.map((document) => ({
                      asset_document_id: document.temp_id,
                      asset_id: editingId ?? "new",
                      document_type: document.document_type,
                      file_name: document.file_name,
                      file_url: document.file_url,
                      note: document.note,
                      uploaded_at: "",
                      uploaded_by: currentUserId,
                    }))}
                    emptyText="Chưa có tài liệu chờ lưu."
                    onRemove={(documentId) => setPendingDocuments((current) => current.filter((document) => document.temp_id !== documentId))}
                    title="Tài liệu chờ lưu"
                  />
                  <DocumentList
                    documents={existingDocuments}
                    emptyText={editingId ? "Tài sản này chưa có tài liệu đã lưu." : "Tạo tài sản xong mới có danh sách tài liệu đã lưu."}
                    onRemove={editingId ? deleteExistingDocument : undefined}
                    title="Tài liệu đã lưu"
                  />
                </div>
              </AssetSection>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function AssetSection({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <section className="border-t border-slate-200 pt-5 first:border-t-0 first:pt-0">
      <div className="mb-4">
        <h3 className="text-lg font-semibold text-slate-950">{title}</h3>
      </div>
      {children}
    </section>
  );
}

function DocumentList({
  documents,
  emptyText,
  onRemove,
  title,
}: {
  documents: AssetDocumentRow[];
  emptyText: string;
  onRemove?: (documentId: string) => void;
  title: string;
}) {
  return (
    <div className="border-t border-slate-200 pt-4">
      <div className="pb-3">
        <p className="text-sm font-semibold text-slate-950">{title}</p>
      </div>
      <div className="space-y-0">
        {documents.length === 0 ? (
          <p className="text-sm text-slate-500">{emptyText}</p>
        ) : (
          documents.map((document) => (
            <div className="border-t border-slate-200 py-3 first:border-t-0" key={document.asset_document_id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{document.document_type || "Tài liệu"}</p>
                  <p className="mt-1 font-semibold text-slate-950">{document.file_name}</p>
                  <a className="mt-1 block break-all text-sm font-medium text-[#1f5d7a]" href={document.file_url} rel="noreferrer" target="_blank">
                    {document.file_url}
                  </a>
                  <p className="mt-1 text-sm text-slate-500">{document.note || "Không có ghi chú."}</p>
                  <p className="mt-2 text-xs text-slate-400">{document.uploaded_at ? formatDateTime(document.uploaded_at) : "Chưa lưu"}</p>
                </div>
                {onRemove ? (
                  <button
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700"
                    onClick={() => onRemove(document.asset_document_id)}
                    type="button"
                  >
                    Xóa
                  </button>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function MobileMetric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-1 text-sm text-slate-900">{value}</p>
    </div>
  );
}
