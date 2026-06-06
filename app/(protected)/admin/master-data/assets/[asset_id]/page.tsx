import Link from "next/link";
import { notFound } from "next/navigation";

import { DossierTabsBar } from "@/components/assets/dossier-tabs-bar";
import { getAssetDossier } from "@/lib/assets/asset-dossier";
import { assetStatusLabel } from "@/lib/assets/asset-status-display";

type PageProps = {
  params: Promise<{
    asset_id: string;
  }>;
  searchParams: Promise<{
    tab?: string;
  }>;
};


const statusLabels: Record<string, string> = {
  APPROVED: "Đã duyệt",
  CANCELLED: "Đã hủy",
  COMPLETED: "Hoàn tất",
  DRAFT: "Nháp",
  DIAGNOSING: "Đang chẩn đoán",
  IN_PROGRESS: "Đang thực hiện",
  IN_USE: "Đang sử dụng",
  NEW: "Mới",
  READY_FOR_EXECUTION: "Sẵn sàng thực hiện",
  REJECTED: "Từ chối",
  RETURNED: "Trả về",
  RETURNED_TO_YARD: "Đã về bãi",
  STANDBY_ON_SITE: "Giữ tại công trình",
  STOPPED_DOWN: "Dừng máy",
  UNDER_REPAIR: "Đang sửa chữa",
  WAITING_ACCEPTANCE: "Chờ tiếp nhận",
  WAITING_FINAL_ACCEPTANCE: "Chờ nghiệm thu",
  WAITING_APPROVAL_L1: "Chờ duyệt cấp 1",
  WAITING_APPROVAL_L2: "Chờ duyệt cấp 2",
  WAITING_APPROVAL_L3: "Chờ duyệt cấp 3",
  WAITING_PARTS_OR_COST: "Chờ vật tư/chi phí",
  WAITING_PLAN: "Chờ phương án",
};

const movementLabels: Record<string, string> = {
  CHECK_OUT: "Xuất đi sử dụng",
  HANDOVER_NEXT_JOB: "Bàn giao công trình kế tiếp",
  MOVE_TO_SITE_HOLD: "Giữ tại công trình",
  RETURN_TO_YARD: "Về bãi",
  SEND_TO_REPAIR: "Chuyển đi sửa",
};

const returnModeLabels: Record<string, string> = {
  HANDOVER_TO_NEXT_JOB: "Bàn giao công trình kế tiếp",
  HOLD_ON_SITE: "Giữ tại công trình",
  RETURN_TO_YARD: "Về bãi",
  SEND_TO_REPAIR: "Chuyển đi sửa",
};

const locationTypeLabels: Record<string, string> = {
  OTHER: "Khác",
  PROJECT: "Dự án",
  REPAIR: "Khu sửa chữa",
  SITE: "Công trình",
  YARD: "Bãi / kho gốc",
};

const tokenLabels: Record<string, string> = {
  REPLACE_NEW: "Thay mới",
  REPAIR_INHOUSE: "Sửa tại chỗ",
  REPAIR: "Sửa",
  REUSE: "Tái sử dụng",
  INTERNAL: "Nội bộ",
  EXTERNAL: "Thuê ngoài",
  OTHER_REPAIR_COST: "Chi phí sửa khác",
  PART_COST: "Chi phí vật tư",
  LABOR_COST: "Chi phí nhân công",
  SERVICE_COST: "Chi phí dịch vụ",
};

const urgencyLabels: Record<string, string> = {
  HIGH: "Ưu tiên cao",
  URGENT: "Khẩn",
  NORMAL: "Bình thường",
  LOW: "Thấp",
};

function translateTokens(value: string | null | undefined) {
  if (!value || value === "-") return "-";
  return value.split("/").map((part) => tokenLabels[part.trim()] ?? part.trim()).join(" / ");
}

function repairStatusClass(status: string) {
  if (status === "COMPLETED") return "text-emerald-600";
  if (status === "CANCELLED") return "text-slate-400";
  if (status === "WAITING_FINAL_ACCEPTANCE") return "text-sky-700";
  return "text-amber-600";
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value);
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString("vi-VN") : "-";
}

function labelStatus(value: string) {
  return statusLabels[value] ?? value;
}

export default async function AssetDossierPage({ params, searchParams }: PageProps) {
  const { asset_id } = await params;
  const { tab: tabParam } = await searchParams;
  const tab = tabParam === "su-dung" || tabParam === "sua-chua" ? tabParam : "thong-tin";
  const data = await getAssetDossier(asset_id);

  if (!data) {
    notFound();
  }

  const {
    asset,
    company,
    costRequests,
    currentAssignment,
    defaultLocation,
    department,
    documents,
    installedComponents,
    issues,
    issuedParts,
    currentLocation,
    currentStateDriver,
    latestMovement,
    maintenanceDepartment,
    maintenanceVendor,
    repairs,
    supplierVendor,
    summary,
    systemScopeUsers,
    usageLines,
  } = data;

  const openRepairCount = repairs.filter((repair) => !["COMPLETED", "CANCELLED"].includes(repair.status)).length;
  const repairCards = repairs.map((repair) => {
    const cardIssues = issues.filter((issue) => (issue.repair?.repair_id ?? "") === repair.repair_id);
    const cardCosts = costRequests.filter((cost) => (cost.repair?.repair_id ?? "") === repair.repair_id);
    const costTotal = cardCosts.reduce((acc, cost) => acc + Number(cost.estimated_amount ?? cost.amount_estimated ?? 0), 0);
    return { cardCosts, cardIssues, costTotal, repair };
  });
  const openCards = repairCards.filter((card) => !["COMPLETED", "CANCELLED"].includes(card.repair.status));
  const closedCards = repairCards.filter((card) => ["COMPLETED", "CANCELLED"].includes(card.repair.status));
  const renderRepairTable = (cards: typeof repairCards, emptyText: string) => (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th className="px-4 py-3">Phiếu</th>
            <th className="px-4 py-3">Trạng thái</th>
            <th className="px-4 py-3">Hạng mục lỗi (triệu chứng)</th>
            <th className="px-4 py-3">Chẩn đoán kỹ thuật</th>
            <th className="px-4 py-3">Chi phí</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {cards.length === 0 ? (
            <EmptyRow colSpan={6} text={emptyText} />
          ) : cards.map(({ cardCosts, cardIssues, costTotal, repair }) => {
            const mainIssue = cardIssues[0];
            return (
              <tr className="border-t border-slate-100 align-top" key={repair.repair_id}>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-950">{repair.repair_code}</p>
                  <p className="text-xs text-slate-500">{formatDate(repair.reported_at)}</p>
                </td>
                <td className="px-4 py-3">
                  <span className={`font-semibold ${repairStatusClass(repair.status)}`}>{labelStatus(repair.status)}</span>
                  {["HIGH", "URGENT"].includes(repair.urgency) ? (
                    <p className="text-xs font-semibold text-rose-600">{urgencyLabels[repair.urgency] ?? repair.urgency}</p>
                  ) : null}
                </td>
                <td className="px-4 py-3 text-slate-700">
                  {mainIssue ? `${mainIssue.title}${cardIssues.length > 1 ? ` · +${cardIssues.length - 1} lỗi` : ""}` : "-"}
                </td>
                <td className="px-4 py-3 text-slate-700">
                  {mainIssue && mainIssue.currentDiagnosis !== "-" ? (
                    <>
                      <p>{mainIssue.currentDiagnosis}</p>
                      {mainIssue.currentPlan !== "-" ? <p className="text-xs text-slate-500">Phương án: {translateTokens(mainIssue.currentPlan)}</p> : null}
                    </>
                  ) : (
                    <span className="text-slate-400">Chưa chẩn đoán</span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-700">{cardCosts.length > 0 ? formatMoney(costTotal) : "-"}</td>
                <td className="px-4 py-3"><Link className="font-semibold text-teal-700" href={`/repair/requests/${repair.repair_id}`}>Mở →</Link></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <section className="space-y-0 overflow-x-hidden bg-white px-4 md:px-6">
      <div className="pb-6">
        <Link className="text-sm font-semibold text-teal-700" href="/asset-status">← Tài sản</Link>
        <p className="mt-4 text-sm font-semibold uppercase tracking-wide text-teal-700">Hồ sơ tài sản</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-950">
          {asset.asset_code} - {asset.asset_name}
        </h1>
        <p className="mt-2 text-slate-600">
          Gom lịch sử sửa chữa, vật tư đã xuất và khoản chi mới cần duyệt theo từng xe/tài sản.
        </p>
      </div>

      <DossierTabsBar assetId={asset_id} initialTab={tab} />

      <div data-tab-panel="thong-tin" className={tab === "thong-tin" ? "" : "hidden"}>
      <section className="grid gap-4 border-t border-slate-200 py-6 md:grid-cols-3 xl:grid-cols-6">
        <Info label="Biển số" value={asset.plate_no || "-"} />
        <Info label="Serial" value={asset.serial_no || "-"} />
        <Info label="Loại tài sản" value={asset.asset_type} />
        <Info label="Trạng thái hiện tại" value={assetStatusLabel(asset.current_status)} />
        <Info label="Đang hoạt động" value={(asset.active ?? asset.is_active) ? "Có" : "Không"} />
        <Info label="Công ty" value={company ? `${company.company_code} - ${company.company_name}` : asset.company_id} />
        <Info
          label="Đơn vị quản lý tài sản hiện hành"
          value={
            currentAssignment.department
              ? `${currentAssignment.department.department_code} - ${currentAssignment.department.department_name}`
              : department
                ? `${department.department_code} - ${department.department_name}`
                : "-"
          }
        />
        <Info label="Vị trí mặc định / bãi gốc" value={defaultLocation ? `${defaultLocation.location_code} - ${defaultLocation.location_name}` : "-"} />
        <Info
          label="Vị trí hiện tại"
          value={`${currentLocation.text}${currentLocation.type ? ` (${locationTypeLabels[currentLocation.type] ?? currentLocation.type})` : ""}`}
        />
        <Info label="Nguồn xác định vị trí hiện tại" value={currentLocation.sourceLabel} />
        <Info
          label="End-state gần nhất"
          value={asset.latest_usage_end_state ? (returnModeLabels[asset.latest_usage_end_state] ?? asset.latest_usage_end_state) : "-"}
        />
      </section>

      <section className="grid gap-4 border-t border-slate-200 py-6 md:grid-cols-2 xl:grid-cols-4">
        <Info label="Model" value={asset.model || "-"} />
        <Info label="Năm sản xuất" value={asset.manufacture_year ? String(asset.manufacture_year) : "-"} />
        <Info label="Xuất xứ" value={asset.origin_country || "-"} />
        <Info label="Ngày mua" value={formatDate(asset.purchase_date)} />
        <Info label="Ngày đưa vào sử dụng" value={formatDate(asset.in_service_date)} />
        <Info
          label="Bảo hành"
          value={
            asset.warranty_period_months || asset.warranty_expiry_date
              ? `${asset.warranty_period_months ? `${asset.warranty_period_months} tháng` : "-"} · hết hạn ${formatDate(asset.warranty_expiry_date)}`
              : "-"
          }
        />
        <Info label="Nhà cung cấp" value={supplierVendor ? `${supplierVendor.vendor_code} - ${supplierVendor.vendor_name}` : "-"} />
        <Info
          label="Đơn vị bảo trì"
          value={
            maintenanceVendor
              ? `${maintenanceVendor.vendor_code} - ${maintenanceVendor.vendor_name}`
              : maintenanceDepartment
                ? `${maintenanceDepartment.department_code} - ${maintenanceDepartment.department_name}`
                : "-"
          }
        />
        <Info label="Ngày ngưng hoạt động" value={formatDate(asset.deactivated_date)} />
        <Info label="Miêu tả" value={asset.description || "-"} />
      </section>

      <section className="grid gap-5 border-t border-slate-200 py-6 lg:grid-cols-2">
        <section className="min-w-0 py-1" id="quan-ly-tai-san">
          <SectionTitle title="Quản lý tài sản" />
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Info
              label="Đơn vị quản lý tài sản"
              value={
                currentAssignment.department
                  ? `${currentAssignment.department.department_code} - ${currentAssignment.department.department_name}`
                  : department
                    ? `${department.department_code} - ${department.department_name}`
                    : "-"
              }
            />
            <Info label="Người quản lý thực tế" value={asset.actual_manager_name || "-"} />
            <Info label="Người vận hành chính" value={asset.primary_operator_name || "-"} />
            <Info
              label="Assignment hiện hành"
              value={
                currentAssignment.assignment
                  ? `Từ ${formatDate(currentAssignment.assignment.effective_from)}${currentAssignment.assignment.effective_to ? ` đến ${formatDate(currentAssignment.assignment.effective_to)}` : ""}`
                  : "Chưa có lịch sử assignment"
              }
            />
            <Info label="Vị trí hiện tại cập nhật lúc" value={formatDate(currentLocation.updatedAt)} />
            <Info
              label="Latest movement"
              value={
                latestMovement
                  ? `${movementLabels[latestMovement.movement_type] ?? latestMovement.movement_type} · ${formatDate(latestMovement.moved_at)}`
                  : "Chưa có movement"
              }
            />
          </div>
        </section>

        <section className="min-w-0 py-1" id="quyen-he-thong">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <SectionTitle title="Quyền hệ thống liên quan" />
            <Link className="shrink-0 text-sm font-semibold text-teal-700" href="/admin/asset-scopes?section=asset-scopes">
              Mở quyền & phạm vi tài sản
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {systemScopeUsers.length === 0 ? (
              <p className="text-sm text-slate-500">Chưa có user nào đang có phạm vi hệ thống với tài sản này.</p>
            ) : systemScopeUsers.map((user) => (
              <div className="border-t border-slate-200 py-3 first:border-t-0" key={user.userId}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-950">{user.fullName || user.emailLogin}</p>
                    <p className="mt-1 break-words text-sm text-slate-600">{user.emailLogin}</p>
                    <p className="mt-2 break-words text-sm text-slate-700">Quyền trong phần mềm: {user.roleCodes.join(", ") || "-"}</p>
                    <p className="mt-1 break-words text-sm text-slate-700">Nguồn phạm vi: {user.scopeSources.join(", ") || "-"}</p>
                    <p className="mt-1 break-words text-sm text-slate-700">Đội sửa chữa: {user.teamLabels.join(", ") || "-"}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Link className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700" href={`/admin/users/${user.userId}`}>
                      Hồ sơ user
                    </Link>
                    <Link className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700" href={`/admin/asset-scopes?section=asset-scopes&user_id=${user.userId}`}>
                      Mở phạm vi
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </section>

      <section className="border-t border-slate-200 py-6">
        <SectionTitle title="Tài liệu tài sản" />
        <div className="mt-4 space-y-3">
          {documents.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có tài liệu gắn với tài sản này.</p>
          ) : documents.map((document) => (
            <div className="border-t border-slate-200 py-3 first:border-t-0" key={document.asset_document_id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{document.document_type || "Tài liệu"}</p>
                  <p className="mt-1 font-semibold text-slate-950">{document.file_name}</p>
                  <a className="mt-1 block text-sm font-semibold text-teal-700" href={document.file_url} rel="noreferrer" target="_blank">
                    {document.file_url}
                  </a>
                  <p className="mt-1 text-sm text-slate-600">{document.note || "Không có ghi chú."}</p>
                </div>
                <p className="text-xs text-slate-400">{formatDate(document.uploaded_at)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-slate-200 py-6">
        <SectionTitle title={`Linh kiện đang gắn trên xe (${installedComponents.length})`} />
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Vị trí</th>
                <th className="px-4 py-3">Linh kiện</th>
                <th className="px-4 py-3">Serial / Tem</th>
                <th className="px-4 py-3">Ngày lắp</th>
              </tr>
            </thead>
            <tbody>
              {installedComponents.length === 0 ? (
                <EmptyRow colSpan={4} text="Chưa theo dõi linh kiện nào trên tài sản này." />
              ) : installedComponents.map((component) => (
                <tr className="border-t border-slate-100" key={component.asset_component_id}>
                  <td className="px-4 py-3 text-slate-700">{component.position_label || component.position_code || "—"}</td>
                  <td className="px-4 py-3 font-medium text-slate-950">{component.itemName || component.spec || "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{component.serialNo || component.self_tag_code || "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{formatDate(component.installed_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 border-t border-slate-200 py-6 md:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Số phiếu sửa chữa" value={summary.repairCount} />
        <SummaryCard label="Số hạng mục lỗi" value={summary.issueCount} />
        <SummaryCard label="Số lỗi đang mở" value={summary.openIssueCount} />
        <SummaryCard label="Số khoản chi mới" value={summary.costRequestCount} />
        <SummaryCard label="Tổng giá trị vật tư nội bộ đã xuất" value={formatMoney(summary.internalPartsCostTotal)} />
        <SummaryCard label="Tổng estimated khoản chi mới" value={formatMoney(summary.estimatedCostRequestTotal)} />
        <SummaryCard label="Tổng approved khoản chi mới" value={formatMoney(summary.approvedCostRequestTotal)} />
        <SummaryCard label="Tổng chi phí lũy kế cơ bản" value={formatMoney(summary.lifecycleCostBasicTotal)} />
      </section>
      </div>

      <div data-tab-panel="su-dung" className={tab === "su-dung" ? "" : "hidden"}>
      <section className="border-t border-slate-200 py-6" id="su-dung-noi-bo">
        <SectionTitle title="Sử dụng / cho thuê nội bộ" />
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Info label="Vị trí mặc định / bãi gốc" value={defaultLocation ? `${defaultLocation.location_code} - ${defaultLocation.location_name}` : "-"} />
          <Info
            label="Vị trí hiện tại"
            value={`${currentLocation.text}${currentLocation.type ? ` (${locationTypeLabels[currentLocation.type] ?? currentLocation.type})` : ""}`}
          />
          <Info
            label="Latest end-state"
            value={asset.latest_usage_end_state ? (returnModeLabels[asset.latest_usage_end_state] ?? asset.latest_usage_end_state) : "-"}
          />
          <Info
            label="Đang bị quyết định bởi"
            value={currentStateDriver ? currentStateDriver.label : "Chưa có line/repair active đang quyết định trạng thái"}
          />
        </div>
        {latestMovement ? (
          <div className="mt-4 border-t border-slate-200 pt-4 text-sm text-slate-700">
            <p className="font-semibold text-slate-950">Latest movement</p>
            <p className="mt-2">
              {movementLabels[latestMovement.movement_type] ?? latestMovement.movement_type} · từ {latestMovement.from_location_ref || latestMovement.from_location_type || "-"} đến{" "}
              {latestMovement.to_location_ref || latestMovement.to_location_type || "-"} · {formatDate(latestMovement.moved_at)}
            </p>
            {latestMovement.notes ? <p className="mt-1 text-slate-600">{latestMovement.notes}</p> : null}
          </div>
        ) : null}
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Yêu cầu</th>
                <th className="px-4 py-3">Dòng tài sản</th>
                <th className="px-4 py-3">Trạng thái sử dụng</th>
                <th className="px-4 py-3">Dự kiến / thực tế</th>
                <th className="px-4 py-3">Cách kết thúc</th>
                <th className="px-4 py-3">Vị trí sau kết thúc</th>
                <th className="px-4 py-3">Thời gian dừng</th>
                <th className="px-4 py-3">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {usageLines.length === 0 ? (
                <EmptyRow colSpan={8} text="Chưa có lịch sử sử dụng/cho thuê nội bộ cho tài sản này." />
              ) : usageLines.map((line) => (
                <tr className="border-t border-slate-100" key={line.use_request_line_id}>
                  <td className="px-4 py-3 font-medium text-slate-950">
                    {line.request?.request_code ?? "-"}
                    {line.request?.project_ref ? <span className="block text-xs text-slate-500">{line.request.project_ref}</span> : null}
                  </td>
                  <td className="px-4 py-3 text-slate-700">#{line.line_seq}</td>
                  <td className="px-4 py-3 text-slate-700">{labelStatus(line.status)}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatDate(line.planned_start_at)} → {formatDate(line.planned_end_at)}
                    <span className="block text-xs text-slate-500">{formatDate(line.actual_start_at)} → {formatDate(line.actual_end_at)}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {line.return_mode ? (returnModeLabels[line.return_mode] ?? line.return_mode) : "-"}
                    {line.hold_until ? <span className="block text-xs text-slate-500">Giữ đến: {formatDate(line.hold_until)}</span> : null}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{line.return_location_text || "-"}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {line.downtimeCount}
                    {line.downtimeLogs.slice(0, 2).map((downtime) => (
                      <span className="block text-xs text-slate-500" key={downtime.started_at}>{downtime.fault_mode} · trừ tính phí: {downtime.is_billable_pause ? "Có" : "Không"}</span>
                    ))}
                  </td>
                  <td className="px-4 py-3">
                    {line.request ? <Link className="font-semibold text-teal-700" href={`/asset-use/requests/${line.request.use_request_id}`}>Mở yêu cầu sử dụng</Link> : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      </div>

      <div data-tab-panel="sua-chua" className={tab === "sua-chua" ? "" : "hidden"}>
      <section className="border-t border-slate-200 py-6">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="Phiếu đang mở" value={openRepairCount} />
          <SummaryCard label="Tổng lần sửa" value={summary.repairCount} />
          <SummaryCard label="Tổng vật tư đã dùng" value={formatMoney(summary.internalPartsCostTotal)} />
          <SummaryCard label="Chi phí sửa đã duyệt" value={formatMoney(summary.approvedCostRequestTotal)} />
        </div>
      </section>

      <section className="border-t border-slate-200 py-6">
        <SectionTitle title="Phiếu sửa chữa đang xử lý" />
        <div className="mt-4">{renderRepairTable(openCards, "Không có phiếu sửa đang xử lý.")}</div>
        {closedCards.length > 0 ? (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-700">Lịch sử phiếu đã đóng ({closedCards.length})</summary>
            <div className="mt-3 max-h-96 overflow-auto">{renderRepairTable(closedCards, "")}</div>
          </details>
        ) : null}
      </section>

      <details className="border-t border-slate-200 py-6">
        <summary className="cursor-pointer text-lg font-bold text-slate-950">Chi tiết vật tư đã xuất ({issuedParts.length})</summary>
        <div className="mt-4 max-h-96 overflow-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Vật tư</th>
                <th className="px-4 py-3">Số lượng xuất</th>
                <th className="px-4 py-3">Phiếu sửa</th>
                <th className="px-4 py-3">Hạng mục lỗi</th>
                <th className="px-4 py-3">Ngày xuất</th>
                <th className="px-4 py-3">Đơn giá nội bộ</th>
                <th className="px-4 py-3">Giá trị nội bộ</th>
              </tr>
            </thead>
            <tbody>
              {issuedParts.length === 0 ? (
                <EmptyRow colSpan={7} text="Chưa có vật tư đã xuất cho tài sản này." />
              ) : issuedParts.map((part, index) => (
                <tr className="border-t border-slate-100" key={`${part.repair?.repair_id ?? "repair"}-${part.issue?.repair_issue_id ?? "issue"}-${part.item?.item_id ?? "item"}-${index}`}>
                  <td className="px-4 py-3 font-medium text-slate-950">{part.item ? `${part.item.item_code} - ${part.item.item_name}` : "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{part.qty}</td>
                  <td className="px-4 py-3 text-slate-700">{part.repair?.repair_code ?? "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{part.issue ? `#${part.issue.issue_seq} - ${part.issue.title}` : "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{formatDate(part.txnDatetime)}</td>
                  <td className="px-4 py-3 text-slate-700">{formatMoney(part.unitCost)}</td>
                  <td className="px-4 py-3 text-slate-700">{formatMoney(part.extendedCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <details className="border-t border-slate-200 py-6">
        <summary className="cursor-pointer text-lg font-bold text-slate-950">Khoản chi cần duyệt / đã duyệt ({costRequests.length})</summary>
        <div className="mt-4 max-h-96 overflow-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Mã đề nghị</th>
                <th className="px-4 py-3">Phiếu sửa</th>
                <th className="px-4 py-3">Hạng mục lỗi</th>
                <th className="px-4 py-3">Loại chi phí</th>
                <th className="px-4 py-3">Số tiền dự kiến</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Cấp duyệt hiện tại</th>
                <th className="px-4 py-3">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {costRequests.length === 0 ? (
                <EmptyRow colSpan={8} text="Chưa có khoản chi mới cho tài sản này." />
              ) : costRequests.map((cost) => (
                <tr className="border-t border-slate-100" key={cost.cost_request_id}>
                  <td className="px-4 py-3 font-medium text-slate-950">{cost.cost_request_code}</td>
                  <td className="px-4 py-3 text-slate-700">{cost.repair?.repair_code ?? "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{cost.issue ? `#${cost.issue.issue_seq} - ${cost.issue.title}` : "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{translateTokens(cost.cost_type_code)}</td>
                  <td className="px-4 py-3 text-slate-700">{formatMoney(Number(cost.estimated_amount ?? cost.amount_estimated ?? 0))}</td>
                  <td className="px-4 py-3 text-slate-700">{labelStatus(cost.status)}</td>
                  <td className="px-4 py-3 text-slate-700">{cost.currentApprovalLevel ?? "-"}</td>
                  <td className="px-4 py-3"><Link className="font-semibold text-teal-700" href={`/cost-approval/${cost.cost_request_id}`}>Mở duyệt chi</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      </div>
    </section>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
      <p className="mt-1 break-words text-sm font-medium text-slate-950">{value}</p>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="border-t border-slate-200 pt-4 first:border-t-0">
      <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-slate-950">{value}</p>
    </div>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <h2 className="text-lg font-bold text-slate-950">{title}</h2>;
}

function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return (
    <tr>
      <td className="px-4 py-5 text-slate-500" colSpan={colSpan}>{text}</td>
    </tr>
  );
}
