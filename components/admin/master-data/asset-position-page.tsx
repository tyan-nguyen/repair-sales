"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { generateTirePositions, parseAxleConfig } from "@/lib/assets/axle-positions";
import { assetTypes, MasterDataOption, MasterDataRow, normalizeCode, toOptions } from "@/lib/master-data/schema";
import { CheckboxControl, FieldShell, inputClassName, SelectControl, StatusMessage } from "./form-controls";
import { MasterDataHeader } from "./master-data-header";

type PositionForm = {
  asset_type: string;
  is_active: boolean;
  item_group_ids: string[];
  position_code: string;
  position_name: string;
};

const initialForm: PositionForm = {
  asset_type: "VEHICLE",
  is_active: true,
  item_group_ids: [],
  position_code: "",
  position_name: "",
};

function buildSuggestedPositionCode(positions: MasterDataRow[], editingId: string | null) {
  const pattern = /^VTTS_(\d{4})$/;
  const nextNumber =
    positions
      .filter((position) => String(position.position_id ?? "") !== String(editingId ?? ""))
      .reduce((max, position) => {
        const match = String(position.position_code ?? "").match(pattern);
        if (!match) {
          return max;
        }
        return Math.max(max, Number(match[1]));
      }, 0) + 1;

  return `VTTS_${String(nextNumber).padStart(4, "0")}`;
}

function buildSuggestedGroupCode(groups: Array<{ group_code: string }>) {
  const pattern = /^NX_(\d{4})$/;
  const next =
    groups.reduce((max, group) => {
      const match = String(group.group_code ?? "").match(pattern);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0) + 1;
  return `NX_${String(next).padStart(4, "0")}`;
}

function formatGroups(positionId: string, joins: MasterDataRow[], itemGroups: MasterDataOption[]) {
  const allowedIds = joins
    .filter((row) => row.position_id === positionId)
    .map((row) => String(row.item_group_id));

  return allowedIds
    .map((id) => itemGroups.find((group) => group.value === id)?.label ?? id)
    .filter(Boolean)
    .join(", ");
}

function formatOption(options: MasterDataOption[], value: unknown) {
  return options.find((option) => option.value === value)?.label ?? String(value ?? "");
}

export function AssetPositionPage() {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [positions, setPositions] = useState<MasterDataRow[]>([]);
  const [itemGroups, setItemGroups] = useState<MasterDataOption[]>([]);
  const [joins, setJoins] = useState<MasterDataRow[]>([]);
  const [form, setForm] = useState<PositionForm>(initialForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [assetTypeFilter, setAssetTypeFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [groups, setGroups] = useState<Array<{ asset_group_id: string; group_code: string; group_name: string; axle_config: unknown }>>([]);
  const [axleGroupId, setAxleGroupId] = useState("");
  const [axleSpecs, setAxleSpecs] = useState<Array<{ dual: boolean; steer: boolean }>>([
    { dual: false, steer: true },
    { dual: false, steer: false },
  ]);
  const [axleSpares, setAxleSpares] = useState("0");
  const [axleSaving, setAxleSaving] = useState(false);
  const [axleMessage, setAxleMessage] = useState<string | null>(null);
  const [companies, setCompanies] = useState<MasterDataOption[]>([]);
  const [newGroup, setNewGroup] = useState({ company_id: "", name: "" });
  const [newGroupSaving, setNewGroupSaving] = useState(false);

  const axleConfigDraft = {
    axles: axleSpecs.map((spec, index) => ({ dual: spec.dual, no: index + 1, steer: spec.steer })),
    spares: Number(axleSpares) || 0,
  };
  const axlePreview = generateTirePositions(axleConfigDraft);

  const visiblePositions = positions.filter((position) => {
    const normalizedSearch = search.trim().toLowerCase();
    const matchesSearch =
      !normalizedSearch ||
      String(position.position_code ?? "")
        .toLowerCase()
        .includes(normalizedSearch) ||
      String(position.position_name ?? "")
        .toLowerCase()
        .includes(normalizedSearch);

    const matchesType = !assetTypeFilter || position.asset_type === assetTypeFilter;
    const matchesActive = !activeFilter || String(Boolean(position.is_active)) === activeFilter;

    return matchesSearch && matchesType && matchesActive;
  });
  const suggestedPositionCode = buildSuggestedPositionCode(positions, editingId);
  const suggestedGroupCode = buildSuggestedGroupCode(groups);

  async function loadData() {
    setIsLoading(true);
    setErrorMessage(null);

    const [positionResult, itemGroupResult, joinResult, groupResult, companyResult] = await Promise.all([
      supabase.from("asset_positions").select("*").order("position_code", { ascending: true }),
      supabase.from("item_groups").select("item_group_id, item_group_code, item_group_name").order("item_group_code", { ascending: true }),
      supabase.from("asset_position_allowed_item_groups").select("position_id, item_group_id"),
      supabase.from("asset_groups").select("asset_group_id, group_code, group_name, axle_config").order("group_code", { ascending: true }),
      supabase.from("companies").select("company_id, company_code, company_name").order("company_code", { ascending: true }),
    ]);

    const error = positionResult.error ?? itemGroupResult.error ?? joinResult.error ?? groupResult.error ?? companyResult.error;

    if (error) {
      setErrorMessage(error.message);
      setIsLoading(false);
      return;
    }

    setPositions((positionResult.data ?? []) as MasterDataRow[]);
    setItemGroups(
      (itemGroupResult.data ?? []).map((row) => ({
        label: String(row.item_group_name ?? row.item_group_code),
        value: row.item_group_id,
      })),
    );
    setJoins((joinResult.data ?? []) as MasterDataRow[]);
    setGroups((groupResult.data ?? []) as Array<{ asset_group_id: string; group_code: string; group_name: string; axle_config: unknown }>);
    const companyOptions = (companyResult.data ?? []).map((row) => ({
      label: `${row.company_code} - ${row.company_name}`,
      value: String(row.company_id),
    }));
    setCompanies(companyOptions);
    setNewGroup((current) => (current.company_id ? current : { ...current, company_id: companyOptions[0]?.value ?? "" }));
    setIsLoading(false);
  }

  async function createGroup() {
    if (!newGroup.company_id || !newGroup.name.trim()) {
      setAxleMessage("Nhập đủ công ty và tên nhóm xe.");
      return;
    }
    setNewGroupSaving(true);
    setAxleMessage(null);
    const { data, error } = await supabase
      .from("asset_groups")
      .insert({ company_id: newGroup.company_id, group_code: buildSuggestedGroupCode(groups), group_name: newGroup.name.trim() })
      .select("asset_group_id")
      .single();
    setNewGroupSaving(false);
    if (error) {
      setAxleMessage(error.message);
      return;
    }
    setAxleMessage("Đã tạo nhóm xe.");
    setNewGroup((current) => ({ ...current, name: "" }));
    await loadData();
    if (data) {
      setAxleGroupId(String(data.asset_group_id));
      setAxleSpecs([{ dual: false, steer: true }, { dual: false, steer: false }]);
      setAxleSpares("0");
    }
  }

  function selectAxleGroup(groupId: string) {
    setAxleGroupId(groupId);
    setAxleMessage(null);
    const group = groups.find((row) => row.asset_group_id === groupId);
    const config = group ? parseAxleConfig(group.axle_config) : null;
    if (config && config.axles.length > 0) {
      setAxleSpecs(config.axles.map((axle) => ({ dual: Boolean(axle.dual), steer: Boolean(axle.steer) })));
      setAxleSpares(String(config.spares ?? 0));
    } else {
      setAxleSpecs([{ dual: false, steer: true }, { dual: false, steer: false }]);
      setAxleSpares("0");
    }
  }

  function setAxleCount(count: number) {
    const next = Math.max(1, Math.min(10, count));
    setAxleSpecs((current) => {
      const copy = [...current];
      while (copy.length < next) copy.push({ dual: copy.length === 0, steer: false });
      copy.length = next;
      return copy;
    });
  }

  async function saveAxleConfig() {
    if (!axleGroupId) {
      setAxleMessage("Vui lòng chọn nhóm xe.");
      return;
    }
    setAxleSaving(true);
    setAxleMessage(null);
    const { error } = await supabase
      .from("asset_groups")
      .update({ axle_config: axleConfigDraft })
      .eq("asset_group_id", axleGroupId);
    setAxleSaving(false);
    if (error) {
      setAxleMessage(error.message);
      return;
    }
    setAxleMessage("Đã lưu cấu hình trục cho nhóm xe.");
    await loadData();
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData().catch((error: Error) => {
      setErrorMessage(error.message);
      setIsLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resetForm() {
    setForm(initialForm);
    setEditingId(null);
  }

  function editPosition(position: MasterDataRow) {
    const positionId = String(position.position_id);
    setEditingId(positionId);
    setForm({
      asset_type: String(position.asset_type ?? "VEHICLE"),
      is_active: Boolean(position.is_active),
      item_group_ids: joins.filter((row) => row.position_id === positionId).map((row) => String(row.item_group_id)),
      position_code: String(position.position_code ?? ""),
      position_name: String(position.position_name ?? ""),
    });
    setErrorMessage(null);
    setSuccessMessage(null);
  }

  function toggleGroup(groupId: string, checked: boolean) {
    setForm((current) => ({
      ...current,
      item_group_ids: checked
        ? [...new Set([...current.item_group_ids, groupId])]
        : current.item_group_ids.filter((id) => id !== groupId),
    }));
  }

  async function savePosition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSaving(true);

    const payload = {
      asset_type: form.asset_type,
      is_active: form.is_active,
      position_code: editingId ? normalizeCode(form.position_code) : suggestedPositionCode,
      position_name: form.position_name.trim(),
    };

    const positionResult = editingId
      ? await supabase.from("asset_positions").update(payload).eq("position_id", editingId).select("position_id").single()
      : await supabase.from("asset_positions").insert(payload).select("position_id").single();

    if (positionResult.error) {
      setErrorMessage(positionResult.error.message);
      setIsSaving(false);
      return;
    }

    const positionId = String(positionResult.data.position_id);
    const deleteResult = await supabase.from("asset_position_allowed_item_groups").delete().eq("position_id", positionId);

    if (deleteResult.error) {
      setErrorMessage(deleteResult.error.message);
      setIsSaving(false);
      return;
    }

    if (form.item_group_ids.length > 0) {
      const insertResult = await supabase.from("asset_position_allowed_item_groups").insert(
        form.item_group_ids.map((itemGroupId) => ({
          item_group_id: itemGroupId,
          position_id: positionId,
        })),
      );

      if (insertResult.error) {
        setErrorMessage(insertResult.error.message);
        setIsSaving(false);
        return;
      }
    }

    setSuccessMessage(editingId ? "Đã cập nhật thành công." : "Đã tạo mới thành công.");
    setIsSaving(false);
    resetForm();
    await loadData();
  }

  async function toggleActive(position: MasterDataRow) {
    setErrorMessage(null);
    setSuccessMessage(null);

    const { error } = await supabase
      .from("asset_positions")
      .update({ is_active: !position.is_active })
      .eq("position_id", position.position_id);

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    setSuccessMessage("Đã cập nhật trạng thái.");
    await loadData();
  }

  return (
    <section className="space-y-6">
      <MasterDataHeader
        description="Quản lý vị trí lắp linh kiện theo loại tài sản và nhóm hàng được phép sử dụng."
        title="Vị trí lắp trên tài sản"
      />

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={savePosition}>
          <FieldShell label="Loại tài sản">
            <SelectControl
              disabled={isSaving}
              includeBlank={false}
              onChange={(value) => setForm((current) => ({ ...current, asset_type: value }))}
              options={toOptions(assetTypes)}
              value={form.asset_type}
            />
          </FieldShell>

          <FieldShell label="Mã vị trí">
            <input
              className={inputClassName}
              disabled
              onChange={(event) => setForm((current) => ({ ...current, position_code: normalizeCode(event.target.value) }))}
              required
              value={editingId ? form.position_code : suggestedPositionCode}
            />
          </FieldShell>

          <FieldShell label="Tên vị trí">
            <input
              className={inputClassName}
              disabled={isSaving}
              onChange={(event) => setForm((current) => ({ ...current, position_name: event.target.value }))}
              required
              value={form.position_name}
            />
          </FieldShell>

          <div className="flex items-end">
            <CheckboxControl
              checked={form.is_active}
              disabled={isSaving}
              label="Đang hoạt động"
              onChange={(checked) => setForm((current) => ({ ...current, is_active: checked }))}
            />
          </div>

          <div className="md:col-span-2 xl:col-span-3">
            <p className="mb-2 text-sm font-medium text-slate-800">Nhóm hàng được phép dùng</p>
            <div className="grid gap-2 rounded-md border border-slate-200 p-3 md:grid-cols-2 xl:grid-cols-3">
              {itemGroups.length === 0 ? (
                <p className="text-sm text-slate-500">Chưa có nhóm hàng.</p>
              ) : (
                itemGroups.map((group) => (
                  <CheckboxControl
                    checked={form.item_group_ids.includes(group.value)}
                    disabled={isSaving}
                    key={group.value}
                    label={group.label}
                    onChange={(checked) => toggleGroup(group.value, checked)}
                  />
                ))
              )}
            </div>
          </div>

          <div className="flex items-end gap-2">
            <button
              className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={isSaving}
              type="submit"
            >
              {isSaving ? "Đang lưu..." : editingId ? "Cập nhật" : "Tạo mới"}
            </button>
            {editingId ? (
              <button
                className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                disabled={isSaving}
                onClick={resetForm}
                type="button"
              >
                Hủy
              </button>
            ) : null}
          </div>
        </form>
      </div>

      <StatusMessage message={errorMessage} tone="error" />
      <StatusMessage message={successMessage} tone="success" />

      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="grid gap-3 border-b border-slate-200 p-4 md:grid-cols-3">
          <input
            className={inputClassName}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm vị trí..."
            value={search}
          />
          <SelectControl
            onChange={setAssetTypeFilter}
            options={toOptions(assetTypes)}
            value={assetTypeFilter}
          />
          <SelectControl
            onChange={setActiveFilter}
            options={[
              { label: "Đang hoạt động", value: "true" },
              { label: "Ngưng hoạt động", value: "false" },
            ]}
            value={activeFilter}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Loại tài sản</th>
                <th className="px-4 py-3">Mã vị trí</th>
                <th className="px-4 py-3">Tên vị trí</th>
                <th className="px-4 py-3">Nhóm hàng được phép</th>
                <th className="px-4 py-3">Hoạt động</th>
                <th className="px-4 py-3">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td className="px-4 py-6 text-slate-500" colSpan={6}>
                    Đang tải...
                  </td>
                </tr>
              ) : visiblePositions.length === 0 ? (
                <tr>
                  <td className="px-4 py-6 text-slate-500" colSpan={6}>
                    Không có vị trí.
                  </td>
                </tr>
              ) : (
                visiblePositions.map((position) => (
                  <tr key={String(position.position_id)}>
                    <td className="px-4 py-3 text-slate-700">{formatOption(toOptions(assetTypes), position.asset_type)}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{position.position_code}</td>
                    <td className="px-4 py-3 text-slate-700">{position.position_name}</td>
                    <td className="max-w-sm px-4 py-3 text-slate-700">
                      {formatGroups(String(position.position_id), joins, itemGroups)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{position.is_active ? "Có" : "Không"}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <button
                        className="font-medium text-teal-700 hover:text-teal-800"
                        onClick={() => editPosition(position)}
                      >
                        Sửa
                      </button>
                      <button
                        className="ml-4 font-medium text-slate-600 hover:text-slate-950"
                        onClick={() => toggleActive(position)}
                      >
                        {position.is_active ? "Ngưng hoạt động" : "Kích hoạt"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-950">Cấu hình trục theo nhóm xe (tự sinh vị trí lốp)</h2>
        <p className="mt-1 text-sm text-slate-600">Khai số trục + bánh đôi/lái + sơ-cua cho từng nhóm xe; hệ thống tự sinh vị trí lốp. Xe đặc biệt có thể ghi đè ở hồ sơ xe.</p>

        <details className="mt-3 rounded-md border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-teal-700">+ Tạo nhóm xe mới</summary>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <SelectControl
              includeBlank={false}
              onChange={(value) => setNewGroup((current) => ({ ...current, company_id: value }))}
              options={companies}
              value={newGroup.company_id}
            />
            <input
              className={inputClassName}
              onChange={(event) => setNewGroup((current) => ({ ...current, name: event.target.value }))}
              placeholder="Tên nhóm (vd Xe con 4 bánh)"
              value={newGroup.name}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500">Mã nhóm tự sinh: <span className="font-mono text-slate-700">{suggestedGroupCode}</span></p>
          <button
            className="mt-2 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            disabled={newGroupSaving}
            onClick={createGroup}
            type="button"
          >
            {newGroupSaving ? "Đang tạo..." : "Tạo nhóm"}
          </button>
        </details>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <FieldShell label="Nhóm xe">
            <SelectControl
              onChange={selectAxleGroup}
              options={groups.map((group) => ({ label: `${group.group_code} - ${group.group_name}`, value: group.asset_group_id }))}
              value={axleGroupId}
            />
          </FieldShell>
          <FieldShell label="Số trục">
            <div className="flex items-center gap-3">
              <button
                className="h-9 w-9 rounded-md border border-slate-300 text-lg font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                disabled={!axleGroupId || axleSpecs.length <= 1}
                onClick={() => setAxleCount(axleSpecs.length - 1)}
                type="button"
              >
                −
              </button>
              <span className="w-8 text-center text-base font-semibold text-slate-900">{axleSpecs.length}</span>
              <button
                className="h-9 w-9 rounded-md border border-slate-300 text-lg font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                disabled={!axleGroupId || axleSpecs.length >= 10}
                onClick={() => setAxleCount(axleSpecs.length + 1)}
                type="button"
              >
                +
              </button>
            </div>
          </FieldShell>
        </div>
        {axleGroupId ? (
          <>
            <p className="mt-4 text-xs text-slate-500">Mỗi trục có 2 phía (trái/phải). Tick &quot;Bánh đôi&quot; nếu mỗi phía lắp 2 bánh (ngoài + trong) — thường ở xe tải/đầu kéo. Tick &quot;Trục lái&quot; cho trục đánh lái (thường trục trước). Đơn/đôi đặt riêng từng trục.</p>
            <div className="mt-2 space-y-2">
              {axleSpecs.map((spec, index) => (
                <div className="flex flex-wrap items-center gap-5 rounded-md border border-slate-200 p-2" key={index}>
                  <span className="text-sm font-medium text-slate-800">Trục {index + 1}</span>
                  <CheckboxControl
                    checked={spec.steer}
                    label="Trục lái"
                    onChange={(checked) => setAxleSpecs((current) => current.map((item, i) => (i === index ? { ...item, steer: checked } : item)))}
                  />
                  <CheckboxControl
                    checked={spec.dual}
                    label="Bánh đôi (ngoài + trong)"
                    onChange={(checked) => setAxleSpecs((current) => current.map((item, i) => (i === index ? { ...item, dual: checked } : item)))}
                  />
                </div>
              ))}
            </div>
            <div className="mt-3 max-w-xs">
              <FieldShell label="Số lốp sơ-cua">
                <input
                  className={inputClassName}
                  max="4"
                  min="0"
                  onChange={(event) => setAxleSpares(event.target.value)}
                  type="number"
                  value={axleSpares}
                />
              </FieldShell>
            </div>
            <div className="mt-4">
              <p className="text-sm font-medium text-slate-800">Vị trí lốp sẽ sinh ra ({axlePreview.length}):</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {axlePreview.map((position) => (
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700" key={position.code} title={position.label}>
                    {position.code}
                  </span>
                ))}
              </div>
            </div>
            <button
              className="mt-4 rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              disabled={axleSaving}
              onClick={saveAxleConfig}
              type="button"
            >
              {axleSaving ? "Đang lưu..." : "Lưu cấu hình trục"}
            </button>
          </>
        ) : null}
        <div className="mt-3">
          <StatusMessage message={axleMessage} tone={axleMessage && axleMessage.startsWith("Đã") ? "success" : "error"} />
        </div>
      </div>
    </section>
  );
}
