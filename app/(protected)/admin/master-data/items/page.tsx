"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useEffectEvent, useMemo, useState } from "react";

import {
  CheckboxControl,
  FieldShell,
  inputClassName,
  SelectControl,
  StatusMessage,
} from "@/components/admin/master-data/form-controls";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import {
  MasterDataOption,
  MasterDataRow,
  formatBoolean,
  itemManageMethods,
  normalizeCode,
  recoveryMethods,
  toOptions,
} from "@/lib/master-data/schema";

type ReferenceState = {
  itemGroups: MasterDataOption[];
  uoms: MasterDataOption[];
};

type SeedableUom = {
  uom_code: string;
  uom_name: string;
};

const manageMethodOptions = toOptions(itemManageMethods);
const recoveryMethodOptions = toOptions(recoveryMethods);
const purchaseNatureOptions: MasterDataOption[] = [
  { label: "Tiêu hao", value: "CONSUMABLE" },
  { label: "Phụ tùng", value: "SPARE_PART" },
  { label: "Công cụ thu hồi", value: "RECOVERABLE_TOOL" },
  { label: "Tài sản thu hồi", value: "RETURNABLE_ASSET" },
];
const itemKindOptions: MasterDataOption[] = [
  { label: "Hàng hóa", value: "GOODS" },
  { label: "Dịch vụ", value: "SERVICE" },
];
const trackingModeOptions: MasterDataOption[] = [
  { label: "Quản lý số lượng", value: "QTY" },
  { label: "Quản lý từng đơn vị", value: "UNIT_TRACKED" },
];
const identityModeOptions: MasterDataOption[] = [
  { label: "QR nội bộ", value: "QR" },
  { label: "Serial", value: "SERIAL" },
  { label: "QR + Serial", value: "QR_AND_SERIAL" },
];
const activeFilterOptions: MasterDataOption[] = [
  { label: "Tất cả", value: "ALL" },
  { label: "Đang hoạt động", value: "true" },
  { label: "Ngưng hoạt động", value: "false" },
];

const uomLabelOverrides: Record<string, string> = {
  CON: "Con",
  HOUR: "Giờ công",
  L: "Lít",
  PCS: "Cái",
  SET: "Bộ",
};

const uomDisplayAliases: Record<string, string> = {
  BO: "Bộ",
  CAI: "Cái",
  CHIEC: "Chiếc",
  CON: "Con",
  GIO: "Giờ",
  HOUR: "Giờ công",
  KG: "Kg",
  L: "Lít",
  LIT: "Lít",
  M: "Mét",
  MET: "Mét",
  NGAY: "Ngày",
  PCS: "Cái",
  SET: "Bộ",
};

const defaultItemGroups = [
  { item_group_code: "PARTS", item_group_name: "Phụ tùng", parent_group_code: null },
  { item_group_code: "TIRES", item_group_name: "Lốp xe", parent_group_code: "PARTS" },
  { item_group_code: "BATTERY", item_group_name: "Bình điện", parent_group_code: "PARTS" },
  { item_group_code: "FLUIDS", item_group_name: "Dầu nhớt và dung dịch", parent_group_code: "PARTS" },
  { item_group_code: "MATERIALS", item_group_name: "Vật tư", parent_group_code: null },
  { item_group_code: "TOOLS", item_group_name: "Công cụ", parent_group_code: null },
  { item_group_code: "EQUIPMENT", item_group_name: "Thiết bị", parent_group_code: null },
  { item_group_code: "ASSETS", item_group_name: "Tài sản", parent_group_code: null },
  { item_group_code: "SERVICES", item_group_name: "Dịch vụ", parent_group_code: null },
  { item_group_code: "OTHER", item_group_name: "Khác / Chưa phân nhóm", parent_group_code: null },
] as const;

const defaultItemGroup = defaultItemGroups[defaultItemGroups.length - 1];

const defaultUoms: SeedableUom[] = [
  { uom_code: "CON", uom_name: "Con" },
  { uom_code: "PCS", uom_name: "Cái" },
  { uom_code: "SET", uom_name: "Bộ" },
  { uom_code: "CHIEC", uom_name: "Chiếc" },
  { uom_code: "KG", uom_name: "Kg" },
  { uom_code: "TAN", uom_name: "Tấn" },
  { uom_code: "MET", uom_name: "Mét" },
  { uom_code: "MET_VUONG", uom_name: "Mét vuông" },
  { uom_code: "MET_KHOI", uom_name: "Mét khối" },
  { uom_code: "L", uom_name: "Lít" },
  { uom_code: "CHAI", uom_name: "Chai" },
  { uom_code: "THUNG", uom_name: "Thùng" },
  { uom_code: "BAO", uom_name: "Bao" },
  { uom_code: "CUON", uom_name: "Cuộn" },
  { uom_code: "CAP", uom_name: "Cặp" },
  { uom_code: "DOI", uom_name: "Đôi" },
  { uom_code: "HOUR", uom_name: "Giờ công" },
  { uom_code: "NGAY", uom_name: "Ngày" },
];

const initialForm: MasterDataRow = {
  allow_direct_use_from_vendor: false,
  allow_qr_print: false,
  can_sell: true,
  can_use_for_repair: true,
  handling_uom_id: "",
  has_recovery: false,
  identity_mode_default: "",
  is_active: true,
  item_code: "",
  item_kind: "GOODS",
  item_group_id: "",
  item_name: "",
  manage_method: "QUANTITY",
  min_stock_qty: "0",
  need_asset_install_tracking: false,
  must_return_to_scrap: false,
  need_location_control: true,
  purchase_nature_default: "CONSUMABLE",
  primary_uom_id: "",
  reorder_qty: "0",
  recovery_method: recoveryMethodOptions[0]?.value ?? "NONE",
  tracking_mode_default: "QTY",
};

function buildSuggestedAutoCode(rows: MasterDataRow[], editingId: string | null) {
  const pattern = /^HH_(\d{4})$/;
  const nextNumber =
    rows
      .filter((row) => String(row.item_id ?? "") !== String(editingId ?? ""))
      .reduce((max, row) => {
        const value = String(row.item_code ?? "");
        const match = value.match(pattern);
        if (!match) {
          return max;
        }
        return Math.max(max, Number(match[1]));
      }, 0) + 1;

  return `HH_${String(nextNumber).padStart(4, "0")}`;
}

function displayOptionLabel(options: MasterDataOption[], value: unknown) {
  return options.find((option) => option.value === value)?.label ?? String(value ?? "");
}

function formatUomOptionLabel(row: { uom_code?: string | null; uom_name?: string | null }) {
  return uomLabelOverrides[row.uom_code ?? ""] ?? row.uom_name ?? row.uom_code ?? "";
}

function deriveUomCodeFromName(uomName: string) {
  const normalized = uomName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (normalized === "CAI") return "PCS";
  if (normalized === "BO") return "SET";
  if (normalized === "LIT") return "L";
  if (normalized === "GIO") return "HOUR";
  if (normalized === "CON") return "CON";

  return normalized || `DVT_${Date.now()}`;
}

function formatPrefillUomName(uomRaw: string) {
  const normalizedCode = deriveUomCodeFromName(uomRaw);
  const aliased = uomDisplayAliases[normalizedCode];
  if (aliased) return aliased;
  return uomRaw.charAt(0).toUpperCase() + uomRaw.slice(1);
}

function matchesPrefillUom(option: MasterDataOption, prefillUom: string) {
  if (!prefillUom) return false;

  const normalizedWanted = deriveUomCodeFromName(prefillUom);
  const normalizedLabel = option.label.trim().toLowerCase();
  const normalizedValue = String(option.value ?? "").trim().toLowerCase();

  return (
    normalizedLabel === prefillUom ||
    normalizedLabel.includes(prefillUom) ||
    normalizedValue === prefillUom ||
    deriveUomCodeFromName(option.label) === normalizedWanted
  );
}

function mergeUomRowsWithDefaults(rows: Array<{ uom_id: string; uom_code?: string | null; uom_name?: string | null }>) {
  const byCode = new Map<string, { uom_id: string; uom_code?: string | null; uom_name?: string | null }>();

  for (const row of rows) {
    if (row.uom_code) {
      byCode.set(String(row.uom_code).toUpperCase(), row);
    }
  }

  for (const fallback of defaultUoms) {
    if (!byCode.has(fallback.uom_code)) {
      byCode.set(fallback.uom_code, {
        uom_id: `__virtual_${fallback.uom_code.toLowerCase()}__`,
        uom_code: fallback.uom_code,
        uom_name: fallback.uom_name,
      });
    }
  }

  return Array.from(byCode.values()).sort((left, right) => {
    const leftLabel = formatUomOptionLabel(left);
    const rightLabel = formatUomOptionLabel(right);
    return leftLabel.localeCompare(rightLabel, "vi");
  });
}

function buildPayload(form: MasterDataRow, editingId: string | null, autoCodePreview: string) {
  const itemKind = String(form.item_kind ?? "GOODS");
  const trackingModeDefault = String(form.tracking_mode_default ?? "QTY");
  const purchaseNatureDefault = String(form.purchase_nature_default ?? "CONSUMABLE");
  const identityModeDefault =
    itemKind === "SERVICE" || trackingModeDefault !== "UNIT_TRACKED"
      ? null
      : String(form.identity_mode_default ?? "SERIAL") || "SERIAL";
  const manageMethod =
    itemKind === "SERVICE" ? "SERVICE" : trackingModeDefault === "UNIT_TRACKED" ? "SERIAL" : "QUANTITY";
  const allowQrPrint =
    identityModeDefault === "QR" || identityModeDefault === "QR_AND_SERIAL";
  const hasRecovery =
    itemKind === "SERVICE"
      ? false
      : purchaseNatureDefault === "RECOVERABLE_TOOL" || purchaseNatureDefault === "RETURNABLE_ASSET";

  const payload: MasterDataRow = {
    allow_direct_use_from_vendor: Boolean(form.allow_direct_use_from_vendor),
    allow_qr_print: allowQrPrint,
    can_sell: Boolean(form.can_sell ?? true),
    can_use_for_repair: Boolean(form.can_use_for_repair),
    handling_uom_id: form.handling_uom_id === "" ? null : form.handling_uom_id,
    has_recovery: hasRecovery,
    identity_mode_default: identityModeDefault,
    is_active: Boolean(form.is_active),
    item_code: editingId ? normalizeCode(form.item_code) : autoCodePreview,
    item_group_id: form.item_group_id === "" ? null : form.item_group_id,
    item_name: String(form.item_name ?? "").trim(),
    manage_method: manageMethod,
    min_stock_qty: Number(form.min_stock_qty ?? 0),
    need_asset_install_tracking: Boolean(form.need_asset_install_tracking),
    must_return_to_scrap: Boolean(form.must_return_to_scrap),
    need_location_control: itemKind === "SERVICE" ? false : true,
    purchase_nature_default: purchaseNatureDefault,
    primary_uom_id: form.primary_uom_id,
    reorder_qty: Number(form.reorder_qty ?? 0),
    recovery_method: hasRecovery ? form.recovery_method : "NONE",
    tracking_mode_default: itemKind === "SERVICE" ? "QTY" : trackingModeDefault,
  };

  if (payload.manage_method === "SERVICE") {
    payload.has_recovery = false;
    payload.recovery_method = "NONE";
    payload.need_asset_install_tracking = false;
    payload.need_location_control = false;
    payload.identity_mode_default = null;
  }

  if (!payload.has_recovery) {
    payload.recovery_method = "NONE";
  }

  if (payload.has_recovery && payload.recovery_method === "NONE") {
    payload.recovery_method = payload.manage_method === "SERIAL" ? "DETAIL" : "QUANTITY";
  }

  return payload;
}

function buildFormFromRow(row: MasterDataRow): MasterDataRow {
  return {
    allow_direct_use_from_vendor: Boolean(row.allow_direct_use_from_vendor),
    allow_qr_print: Boolean(row.allow_qr_print),
    can_sell: Boolean(row.can_sell),
    can_use_for_repair: Boolean(row.can_use_for_repair),
    handling_uom_id: row.handling_uom_id ?? "",
    has_recovery: Boolean(row.has_recovery),
    identity_mode_default:
      row.identity_mode_default ??
      ((row.tracking_mode_default ?? "QTY") === "UNIT_TRACKED"
        ? (row.allow_qr_print ? "QR_AND_SERIAL" : "SERIAL")
        : ""),
    is_active: Boolean(row.is_active),
    item_code: row.item_code ?? "",
    item_kind: row.manage_method === "SERVICE" ? "SERVICE" : "GOODS",
    item_group_id: row.item_group_id ?? "",
    item_name: row.item_name ?? "",
    manage_method: row.manage_method ?? manageMethodOptions[0]?.value ?? "SERIAL",
    min_stock_qty: String(row.min_stock_qty ?? "0"),
    need_asset_install_tracking: Boolean(row.need_asset_install_tracking),
    must_return_to_scrap: Boolean(row.must_return_to_scrap),
    need_location_control: Boolean(row.need_location_control),
    purchase_nature_default: row.purchase_nature_default ?? "CONSUMABLE",
    primary_uom_id: row.primary_uom_id ?? "",
    reorder_qty: String(row.reorder_qty ?? "0"),
    recovery_method: row.recovery_method ?? recoveryMethodOptions[0]?.value ?? "NONE",
    tracking_mode_default: row.manage_method === "SERVICE" ? "QTY" : row.tracking_mode_default ?? "QTY",
  };
}

export default function ItemsPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const searchParams = useSearchParams();
  const [rows, setRows] = useState<MasterDataRow[]>([]);
  const [referenceOptions, setReferenceOptions] = useState<ReferenceState>({
    itemGroups: [],
    uoms: [],
  });
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [form, setForm] = useState<MasterDataRow>(initialForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showCreatePanel, setShowCreatePanel] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [prefillApplied, setPrefillApplied] = useState(false);

  const autoCodePreview = useMemo(
    () => buildSuggestedAutoCode(rows, editingId),
    [editingId, rows],
  );

  const visibleRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return rows.filter((row) => {
      const matchesSearch =
        !normalizedSearch ||
        [String(row.item_code ?? ""), String(row.item_name ?? "")]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);
      const matchesActive =
        activeFilter === "ALL" || String(Boolean(row.is_active)) === activeFilter;

      return matchesSearch && matchesActive;
    });
  }, [activeFilter, rows, search]);

  async function loadDataImpl() {
    setErrorMessage(null);
    setIsLoading(true);

    const ensureDefaults = await Promise.all([
      supabase.from("uoms").upsert(defaultUoms, { onConflict: "uom_code" }),
      supabase.from("item_groups").select("item_group_id, item_group_code").in(
        "item_group_code",
        defaultItemGroups.map((group) => group.item_group_code),
      ),
    ]);

    if (ensureDefaults.some((result) => result.error)) {
      setErrorMessage(
        ensureDefaults.find((result) => result.error)?.error?.message ?? "Không tạo được dữ liệu nền mặc định.",
      );
      setIsLoading(false);
      return;
    }

    const existingGroupRows = (ensureDefaults[1].data ?? []) as Array<{ item_group_id: string; item_group_code: string }>;

    const baseGroups = defaultItemGroups.filter((group) => !group.parent_group_code);
    const childGroups = defaultItemGroups.filter((group) => group.parent_group_code);

    const baseGroupPayload = baseGroups.map((group) => ({
      item_group_code: group.item_group_code,
      item_group_name: group.item_group_name,
      is_active: true,
      parent_group_id: null,
    }));
    const baseUpsert = await supabase.from("item_groups").upsert(baseGroupPayload, { onConflict: "item_group_code" }).select("item_group_id, item_group_code");
    if (baseUpsert.error) {
      setErrorMessage(baseUpsert.error.message);
      setIsLoading(false);
      return;
    }

    const mergedBaseByCode = new Map(
      [...existingGroupRows, ...((baseUpsert.data ?? []) as Array<{ item_group_id: string; item_group_code: string }>)].map((row) => [row.item_group_code, row.item_group_id]),
    );

    const childPayload = childGroups.map((group) => ({
      item_group_code: group.item_group_code,
      item_group_name: group.item_group_name,
      is_active: true,
      parent_group_id: group.parent_group_code ? mergedBaseByCode.get(group.parent_group_code) ?? null : null,
    }));
    const childUpsert = await supabase.from("item_groups").upsert(childPayload, { onConflict: "item_group_code" });
    if (childUpsert.error) {
      setErrorMessage(childUpsert.error.message);
      setIsLoading(false);
      return;
    }

    const [itemGroupsResult, uomsResult, itemsResult] = await Promise.all([
      supabase.from("item_groups").select("*").order("item_group_code", { ascending: true }),
      supabase.from("uoms").select("*").order("uom_code", { ascending: true }),
      supabase.from("item_master").select("*").order("item_code", { ascending: true }),
    ]);

    if (itemGroupsResult.error || uomsResult.error || itemsResult.error) {
      setErrorMessage(
        itemGroupsResult.error?.message ??
          uomsResult.error?.message ??
          itemsResult.error?.message ??
          "Không tải được dữ liệu.",
      );
      setIsLoading(false);
      return;
    }

    setReferenceOptions({
      itemGroups: (itemGroupsResult.data ?? []).map((row) => ({
        label: row.item_group_name,
        value: row.item_group_id,
      })),
      uoms: mergeUomRowsWithDefaults((uomsResult.data ?? []) as Array<{ uom_id: string; uom_code?: string | null; uom_name?: string | null }>).map((row) => ({
        label: formatUomOptionLabel(row),
        value: row.uom_id,
      })),
    });
    setRows((itemsResult.data ?? []) as MasterDataRow[]);
    setIsLoading(false);
  }

  const loadInitialData = useEffectEvent(() => {
    void loadDataImpl();
  });

  useEffect(() => {
    queueMicrotask(() => {
      loadInitialData();
    });
  }, []);

  function resetForm() {
    setForm(initialForm);
    setEditingId(null);
    setShowAdvanced(false);
  }

  function closeCreatePanel() {
    resetForm();
    setShowCreatePanel(false);
    setErrorMessage(null);
    setSuccessMessage(null);
  }

  function openCreatePanel() {
    resetForm();
    setShowCreatePanel(true);
    setErrorMessage(null);
    setSuccessMessage(null);
  }

  function setFormValue(name: string, value: boolean | string) {
    setForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  useEffect(() => {
    if (prefillApplied || editingId) return;

    const prefillName = searchParams.get("prefill_name")?.trim() ?? "";
    const prefillNote = searchParams.get("prefill_note")?.trim() ?? "";
    const prefillUom = searchParams.get("prefill_uom")?.trim().toLowerCase() ?? "";
    const shouldOpen = searchParams.get("source") === "procurement" || Boolean(prefillName || prefillNote || prefillUom);

    if (!shouldOpen) return;

    async function ensurePrefill() {
      const matchedUom = referenceOptions.uoms.find((option) => matchesPrefillUom(option, prefillUom));
      let resolvedUomId = matchedUom?.value ?? "";

      if (!resolvedUomId && prefillUom) {
        const insertResult = await supabase
          .from("uoms")
          .insert({
            is_active: true,
            uom_code: deriveUomCodeFromName(prefillUom),
            uom_name: formatPrefillUomName(prefillUom),
          })
          .select("uom_id, uom_code, uom_name")
          .single();

        if (!insertResult.error && insertResult.data) {
          const createdLabel = formatUomOptionLabel(insertResult.data);
          setReferenceOptions((current) => ({
            ...current,
            uoms: [...current.uoms, { label: createdLabel, value: String(insertResult.data?.uom_id ?? "") }],
          }));
          resolvedUomId = String(insertResult.data.uom_id);
        }
      }

      queueMicrotask(() => {
        setForm((current) => ({
          ...current,
          item_group_id:
            String(current.item_group_id ?? "") ||
            String(
              referenceOptions.itemGroups.find((option) => option.label === defaultItemGroup.item_group_name)?.value ?? "",
            ),
          item_name: prefillName || String(current.item_name ?? ""),
          primary_uom_id: resolvedUomId || String(current.primary_uom_id ?? ""),
        }));
        setShowCreatePanel(true);
        setShowAdvanced(false);
        setPrefillApplied(true);
        setSuccessMessage(prefillNote ? `Đã nhận mô tả từ phiếu mua: ${prefillNote}` : null);
      });
    }

    void ensurePrefill();
  }, [editingId, prefillApplied, referenceOptions.itemGroups, referenceOptions.uoms, searchParams, supabase]);

  async function handleEdit(row: MasterDataRow) {
    setEditingId(String(row.item_id));
    setForm(buildFormFromRow(row));
    setShowAdvanced(true);
    setShowCreatePanel(true);
    setErrorMessage(null);
    setSuccessMessage(null);
  }

  async function handleToggleActive(row: MasterDataRow) {
    setErrorMessage(null);
    setSuccessMessage(null);

    const { error } = await supabase
      .from("item_master")
      .update({ is_active: !row.is_active })
      .eq("item_id", row.item_id);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setSuccessMessage("Đã cập nhật trạng thái.");
    await loadDataImpl();
  }

  async function saveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!String(form.item_name ?? "").trim()) {
      setErrorMessage("Tên hàng hóa là bắt buộc.");
      return;
    }

    if (!String(form.item_kind ?? "").trim()) {
      setErrorMessage("Loại mặt hàng là bắt buộc.");
      return;
    }

    if (!String(form.primary_uom_id ?? "").trim()) {
      setErrorMessage("Đơn vị chính là bắt buộc.");
      return;
    }

    if (!String(form.purchase_nature_default ?? "").trim()) {
      setErrorMessage("Tính chất mặc định là bắt buộc.");
      return;
    }

    if (!String(form.tracking_mode_default ?? "").trim()) {
      setErrorMessage("Quản lý mặc định là bắt buộc.");
      return;
    }

    if (
      String(form.item_kind ?? "GOODS") !== "SERVICE" &&
      String(form.tracking_mode_default ?? "QTY") === "UNIT_TRACKED" &&
      !String(form.identity_mode_default ?? "").trim()
    ) {
      setErrorMessage("Hình thức nhận diện là bắt buộc khi quản lý từng đơn vị.");
      return;
    }

    if (Number(form.min_stock_qty ?? 0) < 0 || Number(form.reorder_qty ?? 0) < 0) {
      setErrorMessage("Min tồn và SL gợi ý đặt phải lớn hơn hoặc bằng 0.");
      return;
    }

    const resolvedItemGroupId =
      String(form.item_group_id ?? "").trim() ||
      String(referenceOptions.itemGroups.find((option) => option.label === defaultItemGroup.item_group_name)?.value ?? "");

    if (!resolvedItemGroupId) {
      setErrorMessage("Chưa có Nhóm hàng mặc định để tạo nhanh. Hãy tải lại màn hình hoặc tạo nhóm hàng trước.");
      return;
    }

    const payload = buildPayload(
      {
        ...form,
        item_group_id: resolvedItemGroupId,
      },
      editingId,
      autoCodePreview,
    );

    if (payload.has_recovery && payload.recovery_method === "NONE") {
      setErrorMessage("Khi bật thu hồi, cách thu hồi phải là theo chi tiết hoặc theo số lượng.");
      return;
    }

    if (payload.manage_method === "SERVICE" && payload.need_asset_install_tracking) {
      setErrorMessage("Hàng hóa loại dịch vụ không cần theo dõi lắp trên tài sản.");
      return;
    }

    setIsSaving(true);

    try {
      const result = editingId
        ? await supabase
            .from("item_master")
            .update(payload)
            .eq("item_id", editingId)
            .select("*")
            .single()
        : await supabase.from("item_master").insert(payload).select("*").single();

      setIsSaving(false);

      if (result.error) {
        setErrorMessage(result.error.message);
        return;
      }
    } catch (error) {
      setIsSaving(false);
      setErrorMessage(
        error instanceof Error
          ? `Không lưu được hàng hóa: ${error.message}`
          : "Không lưu được hàng hóa. Vui lòng thử lại.",
      );
      return;
    }

    setSuccessMessage(editingId ? "Đã cập nhật thành công." : "Đã tạo mới thành công.");
    closeCreatePanel();
    await loadDataImpl();
  }

  return (
    <section className="space-y-6">
      <div className="space-y-5 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2.5">
            <Link
              className="text-sm font-medium text-teal-700 hover:text-teal-800"
              href="/admin/master-data"
            >
              Quay lại danh mục nền tảng
            </Link>
            <div className="space-y-2">
              <h1 className="text-3xl font-semibold text-slate-900 md:text-4xl">
                Danh mục hàng hóa
              </h1>
              <p className="max-w-3xl text-base text-slate-600">
                Quản lý danh mục hàng hóa dùng chung cho kho, sửa chữa, mua hàng và bán hàng.
              </p>
            </div>
          </div>

          {showCreatePanel ? (
            <button
              className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-slate-300 text-2xl font-medium text-slate-600 hover:bg-slate-100"
              onClick={closeCreatePanel}
              type="button"
            >
              ×
            </button>
          ) : (
            <button
              className="rounded-md bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800"
              onClick={openCreatePanel}
              type="button"
            >
              Thêm mới
            </button>
          )}
        </div>

        <StatusMessage message={errorMessage} tone="error" />
        <StatusMessage message={successMessage} tone="success" />

        {showCreatePanel ? (
          <div className="space-y-4 border-t border-slate-200 pt-5">
            <form className="space-y-4" onSubmit={saveForm}>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 md:p-5">
                <div className="mb-4 space-y-1.5">
                  <div className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">
                    Tạo mới
                  </div>
                  <h2 className="text-2xl font-semibold text-slate-900">
                    1. Thông tin cơ bản
                  </h2>
                </div>

                <div className="grid gap-4 md:grid-cols-6 xl:grid-cols-12">
                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Mã hàng hóa">
                    <input
                      className={inputClassName}
                      disabled
                      value={editingId ? String(form.item_code ?? "") : autoCodePreview}
                    />
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Tên hàng hóa">
                    <input
                      className={inputClassName}
                      disabled={isSaving}
                      onChange={(event) => setFormValue("item_name", event.target.value)}
                      required
                      value={String(form.item_name ?? "")}
                    />
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Nhóm hàng">
                    <SelectControl
                      disabled={isSaving}
                      includeBlank
                      onChange={(value) => setFormValue("item_group_id", value)}
                      options={referenceOptions.itemGroups}
                      value={String(form.item_group_id ?? "")}
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Có thể để trống trước nếu đang tạo nhanh từ phiếu mua, rồi phân nhóm lại sau.
                    </p>
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Loại mặt hàng">
                    <SelectControl
                      disabled={isSaving}
                      onChange={(value) => setFormValue("item_kind", value)}
                      options={itemKindOptions}
                      value={String(form.item_kind ?? "GOODS")}
                    />
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Đơn vị chính">
                    <SelectControl
                      disabled={isSaving}
                      onChange={(value) => setFormValue("primary_uom_id", value)}
                      options={referenceOptions.uoms}
                      value={String(form.primary_uom_id ?? "")}
                    />
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Tính chất mặc định">
                    <SelectControl
                      disabled={isSaving}
                      onChange={(value) => setFormValue("purchase_nature_default", value)}
                      options={purchaseNatureOptions}
                      value={String(form.purchase_nature_default ?? "")}
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Nếu chọn `Công cụ thu hồi` hoặc `Tài sản thu hồi`, hệ thống sẽ tự hiểu là mặt hàng có thu hồi.
                    </p>
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-4" label="Quản lý khi mua/nhập">
                    <SelectControl
                      disabled={isSaving || String(form.item_kind ?? "GOODS") === "SERVICE"}
                      onChange={(value) => setFormValue("tracking_mode_default", value)}
                      options={trackingModeOptions}
                      value={String(form.item_kind ?? "GOODS") === "SERVICE" ? "QTY" : String(form.tracking_mode_default ?? "")}
                    />
                  </FieldShell>

                  {String(form.item_kind ?? "GOODS") !== "SERVICE" &&
                  String(form.tracking_mode_default ?? "QTY") === "UNIT_TRACKED" ? (
                    <FieldShell className="md:col-span-3 xl:col-span-4" label="Hình thức nhận diện">
                      <SelectControl
                        disabled={isSaving}
                        onChange={(value) => setFormValue("identity_mode_default", value)}
                        options={identityModeOptions}
                        value={String(form.identity_mode_default ?? "")}
                      />
                    </FieldShell>
                  ) : null}

                  <FieldShell className="md:col-span-3 xl:col-span-2" label="Min tồn">
                    <input
                      className={inputClassName}
                      disabled={isSaving}
                      min="0"
                      onChange={(event) => setFormValue("min_stock_qty", event.target.value)}
                      step="0.0001"
                      type="number"
                      value={String(form.min_stock_qty ?? "0")}
                    />
                  </FieldShell>

                  <FieldShell className="md:col-span-3 xl:col-span-2" label="SL gợi ý đặt">
                    <input
                      className={inputClassName}
                      disabled={isSaving}
                      min="0"
                      onChange={(event) => setFormValue("reorder_qty", event.target.value)}
                      step="0.0001"
                      type="number"
                      value={String(form.reorder_qty ?? "0")}
                    />
                  </FieldShell>
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white transition-all duration-200">
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-slate-900">
                      2. Thông tin nâng cao
                    </h3>
                    <p className="text-sm text-slate-500">
                      Mặc định có thể để trống. Chỉ mở khi cần cấu hình thêm cho thu hồi hoặc theo dõi lắp trên tài sản.
                    </p>
                  </div>
                  <button
                    className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
                    onClick={() => setShowAdvanced((current) => !current)}
                    type="button"
                  >
                    {showAdvanced ? "Thu gọn" : "Mở thông tin nâng cao"}
                  </button>
                </div>

                {showAdvanced ? (
                  <div className="border-t border-slate-200 px-4 pb-4 pt-4 transition-all duration-200 md:px-5 md:pb-5">
                    <div className="grid gap-4 md:grid-cols-6 xl:grid-cols-12">
                      {[
                        { label: "Cần theo dõi lắp trên tài sản", name: "need_asset_install_tracking" },
                        { label: "Bắt buộc lưu kho phế liệu (cấm hủy)", name: "must_return_to_scrap" },
                        { label: "Đang hoạt động", name: "is_active" },
                      ].map((field) => (
                        <div className="flex items-end md:col-span-3 xl:col-span-4" key={field.name}>
                          <CheckboxControl
                            checked={Boolean(form[field.name])}
                            disabled={isSaving}
                            label={field.label}
                            onChange={(checked) => setFormValue(field.name, checked)}
                          />
                        </div>
                      ))}

                      {String(form.purchase_nature_default ?? "") === "RECOVERABLE_TOOL" ||
                      String(form.purchase_nature_default ?? "") === "RETURNABLE_ASSET" ? (
                        <FieldShell className="md:col-span-3 xl:col-span-4" label="Cách thu hồi">
                          <SelectControl
                            disabled={isSaving}
                            onChange={(value) => setFormValue("recovery_method", value)}
                            options={recoveryMethodOptions}
                            value={String(form.recovery_method ?? "")}
                          />
                          <p className="mt-1 text-xs text-slate-500">
                            Chỉ cần khai khi mặt hàng thuộc nhóm có thu hồi.
                          </p>
                        </FieldShell>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSaving}
                  type="submit"
                >
                  {isSaving ? "Đang lưu..." : editingId ? "Cập nhật" : "Tạo mới"}
                </button>
                <button
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  disabled={isSaving}
                  onClick={closeCreatePanel}
                  type="button"
                >
                  Hủy
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-5 border-t border-slate-200 pt-5">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">
                Danh sách
              </div>
              <h2 className="text-2xl font-semibold text-slate-900">Hàng hóa hiện có</h2>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <FieldShell label="Tìm kiếm">
                <input
                  className={inputClassName}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Tìm mã hàng, tên hàng..."
                  value={search}
                />
              </FieldShell>

              <FieldShell label="Lọc theo hoạt động">
                <SelectControl
                  onChange={(value) => setActiveFilter(value)}
                  options={activeFilterOptions}
                  value={activeFilter}
                />
              </FieldShell>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Mã hàng hóa</th>
                    <th className="px-4 py-3">Tên hàng hóa</th>
                    <th className="px-4 py-3">Nhóm hàng</th>
                    <th className="px-4 py-3">Đơn vị chính</th>
                    <th className="px-4 py-3">Tính chất</th>
                    <th className="px-4 py-3">Loại mặt hàng</th>
                    <th className="px-4 py-3">Quản lý khi mua/nhập</th>
                    <th className="px-4 py-3">Hình thức nhận diện</th>
                    <th className="px-4 py-3">Min tồn</th>
                    <th className="px-4 py-3">SL gợi ý đặt</th>
                    <th className="px-4 py-3">Thu hồi</th>
                    <th className="px-4 py-3">Lắp trên tài sản</th>
                    <th className="px-4 py-3">Hoạt động</th>
                    <th className="px-4 py-3">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoading ? (
                    <tr>
                      <td className="px-4 py-6 text-slate-500" colSpan={13}>
                        Đang tải...
                      </td>
                    </tr>
                  ) : visibleRows.length === 0 ? (
                    <tr>
                      <td className="px-4 py-6 text-slate-500" colSpan={13}>
                        Không có dữ liệu.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row) => (
                      <tr className="align-top" key={String(row.item_id)}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {String(row.item_code ?? "")}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {String(row.item_name ?? "")}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {displayOptionLabel(referenceOptions.itemGroups, row.item_group_id)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {displayOptionLabel(referenceOptions.uoms, row.primary_uom_id)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {displayOptionLabel(purchaseNatureOptions, row.purchase_nature_default)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {row.manage_method === "SERVICE" ? "Dịch vụ" : "Hàng hóa"}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {displayOptionLabel(trackingModeOptions, row.tracking_mode_default)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {row.tracking_mode_default === "UNIT_TRACKED"
                            ? displayOptionLabel(identityModeOptions, row.identity_mode_default ?? (row.allow_qr_print ? "QR_AND_SERIAL" : "SERIAL"))
                            : "-"}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {String(row.min_stock_qty ?? "0")}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {String(row.reorder_qty ?? "0")}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {formatBoolean(row.has_recovery)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {formatBoolean(row.need_asset_install_tracking)}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {formatBoolean(row.is_active)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <button
                            className="font-medium text-teal-700 hover:text-teal-800"
                            onClick={() => void handleEdit(row)}
                            type="button"
                          >
                            Sửa
                          </button>
                          <button
                            className="ml-4 font-medium text-slate-600 hover:text-slate-950"
                            onClick={() => void handleToggleActive(row)}
                            type="button"
                          >
                            {row.is_active ? "Ngưng hoạt động" : "Kích hoạt"}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
