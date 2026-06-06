"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type Option = {
  label: string;
  value: string;
};

type CostRequestRow = {
  amount_estimated: number;
  company_id: string;
  cost_request_code: string;
  cost_request_id: string;
  cost_type_code: string;
  created_at: string;
  repair_issue_id: string | null;
  source_repair_id: string | null;
  status: string;
};

type CompanyRow = {
  company_code: string;
  company_id: string;
  company_name: string;
};

type CostTypeRow = {
  cost_type_code: string;
  cost_type_name: string;
};

type RepairRow = {
  repair_code: string;
  repair_id: string;
};

type IssueRow = {
  issue_seq: number;
  repair_issue_id: string;
  title: string;
};

const statusOptions = [
  "DRAFT",
  "WAITING_APPROVAL_L1",
  "WAITING_APPROVAL_L2",
  "WAITING_APPROVAL_L3",
  "APPROVED",
  "RETURNED",
  "REJECTED",
];

const statusLabels: Record<string, string> = {
  APPROVED: "Đã duyệt",
  DRAFT: "Nháp",
  REJECTED: "Từ chối",
  RETURNED: "Trả về",
  WAITING_APPROVAL_L1: "Chờ duyệt cấp 1",
  WAITING_APPROVAL_L2: "Chờ duyệt cấp 2",
  WAITING_APPROVAL_L3: "Chờ duyệt cấp 3",
};

const controlClass = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600";

function formatMoney(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value);
}

export function CostApprovalListPage() {
  const supabase = createBrowserSupabaseClient();
  const [requests, setRequests] = useState<CostRequestRow[]>([]);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [costTypes, setCostTypes] = useState<Option[]>([]);
  const [repairs, setRepairs] = useState<RepairRow[]>([]);
  const [issues, setIssues] = useState<IssueRow[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [costTypeFilter, setCostTypeFilter] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const companyById = useMemo(() => new Map(companies.map((row) => [row.company_id, row])), [companies]);
  const repairById = useMemo(() => new Map(repairs.map((row) => [row.repair_id, row])), [repairs]);
  const issueById = useMemo(() => new Map(issues.map((row) => [row.repair_issue_id, row])), [issues]);

  async function loadData() {
    setIsLoading(true);
    setMessage("");

    const [requestResult, companyResult, costTypeResult, repairResult, issueResult] = await Promise.all([
      supabase.from("cost_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("companies").select("company_id, company_code, company_name").order("company_code"),
      supabase.from("cost_types").select("cost_type_code, cost_type_name").eq("is_active", true).order("cost_type_code"),
      supabase.from("repair_requests").select("repair_id, repair_code").order("created_at", { ascending: false }),
      supabase.from("repair_issues").select("repair_issue_id, issue_seq, title").order("issue_seq"),
    ]);

    const error = requestResult.error ?? companyResult.error ?? costTypeResult.error ?? repairResult.error ?? issueResult.error;
    if (error) {
      setMessage(error.message);
    } else {
      setRequests((requestResult.data ?? []) as CostRequestRow[]);
      setCompanies((companyResult.data ?? []) as CompanyRow[]);
      setCostTypes(((costTypeResult.data ?? []) as CostTypeRow[]).map((row) => ({
        label: `${row.cost_type_code} - ${row.cost_type_name}`,
        value: row.cost_type_code,
      })));
      setRepairs((repairResult.data ?? []) as RepairRow[]);
      setIssues((issueResult.data ?? []) as IssueRow[]);
    }

    setIsLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData().catch((error: Error) => {
      setMessage(error.message);
      setIsLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredRequests = requests.filter((row) => {
    return (
      (!statusFilter || row.status === statusFilter) &&
      (!companyFilter || row.company_id === companyFilter) &&
      (!costTypeFilter || row.cost_type_code === costTypeFilter)
    );
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-teal-700">Duyệt chi</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-950">Khoản chi mới cần duyệt</h1>
        <p className="mt-2 text-slate-600">Danh sách đề nghị chi phát sinh thêm từ hồ sơ sửa chữa. Vật tư đã xuất từ kho nội bộ không bắt buộc tạo đề nghị chi.</p>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="grid gap-4 md:grid-cols-4">
          <label className="space-y-1 text-sm font-medium text-slate-800">
            <span>Trạng thái</span>
            <select className={controlClass} onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}>
              <option value="">Tất cả</option>
              {statusOptions.map((status) => <option key={status} value={status}>{statusLabels[status] ?? status}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium text-slate-800">
            <span>Công ty</span>
            <select className={controlClass} onChange={(event) => setCompanyFilter(event.target.value)} value={companyFilter}>
              <option value="">Tất cả</option>
              {companies.map((company) => <option key={company.company_id} value={company.company_id}>{company.company_code} - {company.company_name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium text-slate-800">
            <span>Loại chi phí</span>
            <select className={controlClass} onChange={(event) => setCostTypeFilter(event.target.value)} value={costTypeFilter}>
              <option value="">Tất cả</option>
              {costTypes.map((costType) => <option key={costType.value} value={costType.value}>{costType.label}</option>)}
            </select>
          </label>
          <div className="flex items-end">
            <button className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700" onClick={() => void loadData()} type="button">Tải lại</button>
          </div>
        </div>
      </section>

      {message ? <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{message}</div> : null}

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Mã đề nghị</th>
              <th className="px-4 py-3">Nguồn repair</th>
              <th className="px-4 py-3">Loại chi phí</th>
              <th className="px-4 py-3">Số tiền</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3">Công ty</th>
              <th className="px-4 py-3">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td className="px-4 py-5 text-slate-500" colSpan={7}>Đang tải...</td></tr>
            ) : filteredRequests.length === 0 ? (
              <tr><td className="px-4 py-5 text-slate-500" colSpan={7}>Chưa có khoản chi phù hợp.</td></tr>
            ) : filteredRequests.map((request) => {
              const repair = request.source_repair_id ? repairById.get(request.source_repair_id) : null;
              const issue = request.repair_issue_id ? issueById.get(request.repair_issue_id) : null;
              const company = companyById.get(request.company_id);
              return (
                <tr className="border-t border-slate-100" key={request.cost_request_id}>
                  <td className="px-4 py-3 font-medium text-slate-950">{request.cost_request_code}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {repair?.repair_code ?? "-"}
                    {issue ? <span className="block text-xs text-slate-500">Lỗi #{issue.issue_seq}: {issue.title}</span> : null}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{request.cost_type_code}</td>
                  <td className="px-4 py-3 text-slate-700">{formatMoney(request.amount_estimated)}</td>
                  <td className="px-4 py-3 text-slate-700">{statusLabels[request.status] ?? request.status}</td>
                  <td className="px-4 py-3 text-slate-700">{company?.company_code ?? "-"}</td>
                  <td className="px-4 py-3">
                    <Link className="font-semibold text-teal-700" href={`/cost-approval/${request.cost_request_id}`}>Xem duyệt</Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
