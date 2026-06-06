"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type CostRequestRow = {
  amount_estimated: number;
  company_id: string;
  cost_request_code: string;
  cost_request_id: string;
  cost_type_code: string;
  created_at: string;
  notes: string | null;
  repair_issue_id: string | null;
  source_repair_id: string | null;
  status: string;
  submitted_by: string | null;
  vendor_id: string | null;
};

type StepRow = {
  acted_at: string | null;
  acted_by: string | null;
  approval_level: number;
  approver_role_code: string;
  assigned_user_id: string | null;
  note: string | null;
  status: string;
  step_id: string;
};

type LogRow = {
  action: string;
  action_at: string;
  from_status: string | null;
  log_id: string;
  note: string | null;
  to_status: string | null;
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

type CompanyRow = {
  company_code: string;
  company_id: string;
  company_name: string;
};

const statusLabels: Record<string, string> = {
  APPROVED: "Đã duyệt",
  DRAFT: "Nháp",
  REJECTED: "Từ chối",
  RETURNED: "Trả về",
  WAITING_APPROVAL_L1: "Chờ duyệt cấp 1",
  WAITING_APPROVAL_L2: "Chờ duyệt cấp 2",
  WAITING_APPROVAL_L3: "Chờ duyệt cấp 3",
};

const stepStatusLabels: Record<string, string> = {
  APPROVED: "Đã duyệt",
  CURRENT: "Đang chờ duyệt",
  PENDING: "Chờ tới lượt",
  REJECTED: "Từ chối",
  RETURNED: "Trả về",
  SKIPPED: "Bỏ qua",
};

function formatMoney(value: number) {
  return new Intl.NumberFormat("vi-VN").format(value);
}

const controlClass = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600";

export function CostApprovalDetailPage({ costRequestId }: { costRequestId: string }) {
  const supabase = createBrowserSupabaseClient();
  const [request, setRequest] = useState<CostRequestRow | null>(null);
  const [steps, setSteps] = useState<StepRow[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [repair, setRepair] = useState<RepairRow | null>(null);
  const [issue, setIssue] = useState<IssueRow | null>(null);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const currentStep = useMemo(() => steps.find((step) => step.status === "CURRENT") ?? null, [steps]);
  const canSubmit = Boolean(request && ["DRAFT", "RETURNED"].includes(request.status) && (
    request.submitted_by === userId ||
    roles.includes("REPAIR_TECH") ||
    roles.includes("REPAIR_MANAGER") ||
    roles.includes("ADMIN")
  ));
  const canActOnCurrentStep = Boolean(currentStep && (
    currentStep.assigned_user_id === userId ||
    roles.includes(currentStep.approver_role_code)
  ));

  async function loadData() {
    setIsLoading(true);
    setMessage("");

    const authResult = await supabase.auth.getUser();
    setUserId(authResult.data.user?.id ?? null);

    const [requestResult, roleResult, stepResult, logResult] = await Promise.all([
      supabase.from("cost_requests").select("*").eq("cost_request_id", costRequestId).single(),
      supabase.rpc("get_current_user_role_codes"),
      supabase.from("cost_approval_steps").select("*").eq("cost_request_id", costRequestId).order("approval_level"),
      supabase.from("cost_approval_logs").select("*").eq("cost_request_id", costRequestId).order("action_at", { ascending: false }),
    ]);

    const error = requestResult.error ?? roleResult.error ?? stepResult.error ?? logResult.error;
    if (error) {
      setMessage(error.message);
      setIsLoading(false);
      return;
    }

    const loadedRequest = requestResult.data as CostRequestRow;
    setRequest(loadedRequest);
    setRoles((roleResult.data ?? []) as string[]);
    setSteps((stepResult.data ?? []) as StepRow[]);
    setLogs((logResult.data ?? []) as LogRow[]);

    const [repairResult, issueResult, companyResult] = await Promise.all([
      loadedRequest.source_repair_id
        ? supabase.from("repair_requests").select("repair_id, repair_code").eq("repair_id", loadedRequest.source_repair_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      loadedRequest.repair_issue_id
        ? supabase.from("repair_issues").select("repair_issue_id, issue_seq, title").eq("repair_issue_id", loadedRequest.repair_issue_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase.from("companies").select("company_id, company_code, company_name").eq("company_id", loadedRequest.company_id).maybeSingle(),
    ]);

    const relationError = repairResult.error ?? issueResult.error ?? companyResult.error;
    if (relationError) {
      setMessage(relationError.message);
    } else {
      setRepair(repairResult.data as RepairRow | null);
      setIssue(issueResult.data as IssueRow | null);
      setCompany(companyResult.data as CompanyRow | null);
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
  }, [costRequestId]);

  async function runAction(action: "SUBMIT" | "APPROVE" | "RETURN" | "REJECT") {
    setIsSaving(true);
    setMessage("");

    const result = action === "SUBMIT"
      ? await supabase.rpc("submit_cost_request", { p_cost_request_id: costRequestId, p_note: note || null })
      : await supabase.rpc("act_on_cost_approval_step", { p_action: action, p_cost_request_id: costRequestId, p_note: note || null });

    if (result.error) {
      setMessage(result.error.message);
    } else {
      setNote("");
      setMessage(action === "SUBMIT" ? "Đã gửi đề nghị chi vào luồng duyệt." : "Đã cập nhật bước duyệt.");
      await loadData();
    }

    setIsSaving(false);
  }

  if (isLoading) {
    return <div className="text-slate-600">Đang tải đề nghị chi...</div>;
  }

  if (!request) {
    return <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">Không tìm thấy đề nghị chi.</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link className="text-sm font-semibold text-teal-700" href="/cost-approval">← Danh sách duyệt chi</Link>
        <p className="mt-4 text-sm font-semibold uppercase tracking-wide text-teal-700">Duyệt chi</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-950">{request.cost_request_code}</h1>
        <p className="mt-2 text-slate-600">Khoản chi mới cần duyệt, phát sinh từ hồ sơ sửa chữa. Đây không phải chi phí vật tư nội bộ đã xuất kho.</p>
      </div>

      {message ? (
        <div className={`rounded-md border px-4 py-3 text-sm ${message.toLowerCase().includes("permission") || message.toLowerCase().includes("not") || message.toLowerCase().includes("no ") ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
          {message}
        </div>
      ) : null}

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 md:grid-cols-4">
        <Info label="Trạng thái" value={statusLabels[request.status] ?? request.status} />
        <Info label="Công ty" value={company ? `${company.company_code} - ${company.company_name}` : request.company_id} />
        <Info label="Loại chi phí" value={request.cost_type_code} />
        <Info label="Số tiền dự kiến" value={formatMoney(request.amount_estimated)} />
        <Info label="Repair" value={repair?.repair_code ?? "-"} />
        <Info label="Hạng mục lỗi" value={issue ? `#${issue.issue_seq} - ${issue.title}` : "-"} />
        <Info label="Role hiện tại" value={roles.length > 0 ? roles.join(", ") : "Chưa có role"} />
        <Info label="Bước hiện tại" value={currentStep ? `Cấp ${currentStep.approval_level} - ${currentStep.approver_role_code}` : "-"} />
        <div className="md:col-span-4">
          <Info label="Ghi chú đề nghị" value={request.notes || "-"} />
        </div>
        {repair ? (
          <div className="md:col-span-4">
            <Link className="font-semibold text-teal-700" href={`/repair/requests/${repair.repair_id}`}>Mở hồ sơ sửa chữa liên quan</Link>
          </div>
        ) : null}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold text-slate-950">Các bước duyệt</h2>
        <div className="mt-4 overflow-hidden rounded-md border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Cấp</th>
                <th className="px-4 py-3">Role duyệt</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Thời điểm xử lý</th>
                <th className="px-4 py-3">Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {steps.length === 0 ? (
                <tr><td className="px-4 py-4 text-slate-500" colSpan={5}>Chưa submit nên chưa sinh bước duyệt.</td></tr>
              ) : steps.map((step) => (
                <tr className="border-t border-slate-100" key={step.step_id}>
                  <td className="px-4 py-3">L{step.approval_level}</td>
                  <td className="px-4 py-3">{step.approver_role_code}</td>
                  <td className="px-4 py-3">{stepStatusLabels[step.status] ?? step.status}</td>
                  <td className="px-4 py-3">{step.acted_at ? new Date(step.acted_at).toLocaleString("vi-VN") : "-"}</td>
                  <td className="px-4 py-3">{step.note || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold text-slate-950">Thao tác duyệt</h2>
        <label className="space-y-1 text-sm font-medium text-slate-800">
          <span>Ghi chú thao tác</span>
          <textarea className={`${controlClass} min-h-24`} onChange={(event) => setNote(event.target.value)} value={note} />
        </label>
        <div className="flex flex-wrap gap-3">
          {["DRAFT", "RETURNED"].includes(request.status) ? (
            <button className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={!canSubmit || isSaving} onClick={() => void runAction("SUBMIT")} type="button">Gửi duyệt</button>
          ) : null}
          {currentStep ? (
            <>
              <button className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={!canActOnCurrentStep || isSaving} onClick={() => void runAction("APPROVE")} type="button">Duyệt cấp hiện tại</button>
              <button className="rounded-md border border-amber-300 px-4 py-2 text-sm font-semibold text-amber-700 disabled:opacity-60" disabled={!canActOnCurrentStep || isSaving} onClick={() => void runAction("RETURN")} type="button">Trả về</button>
              <button className="rounded-md border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-60" disabled={!canActOnCurrentStep || isSaving} onClick={() => void runAction("REJECT")} type="button">Từ chối</button>
            </>
          ) : null}
        </div>
        <p className="text-sm text-slate-500">
          Nút duyệt chỉ mở khi tài khoản có đúng role của bước hiện tại, ví dụ `COST_APPROVER_L1`, `COST_APPROVER_L2`, `COST_APPROVER_L3`.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold text-slate-950">Lịch sử thao tác</h2>
        <div className="mt-3 space-y-2 text-sm text-slate-700">
          {logs.length === 0 ? <p className="text-slate-500">Chưa có log duyệt.</p> : logs.map((log) => (
            <p className="rounded-md bg-slate-50 p-3" key={log.log_id}>
              <span className="font-semibold">{log.action}</span> - {log.from_status || "-"} → {log.to_status || "-"} lúc {new Date(log.action_at).toLocaleString("vi-VN")}
              {log.note ? <span className="block text-slate-500">Ghi chú: {log.note}</span> : null}
            </p>
          ))}
        </div>
      </section>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-medium text-slate-900">{value}</p>
    </div>
  );
}
