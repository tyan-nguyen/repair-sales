"use client";

import { CrudPage } from "@/components/admin/master-data/crud-page";

export default function DepartmentsPage() {
  return (
    <CrudPage
      description="Tạo và quản lý bộ phận nội bộ trong công ty, ví dụ QLSX xe tải, QLTS máy xúc, kế toán, xưởng sửa chữa hoặc công trình."
      fields={[
        { label: "Công ty", name: "company_id", reference: "companies", required: true, type: "select" },
        { autoCode: { prefix: "BP" }, label: "Mã bộ phận", name: "department_code", required: true, type: "text" },
        { label: "Tên bộ phận", name: "department_name", required: true, type: "text" },
        { defaultValue: true, label: "Đang hoạt động", name: "is_active", type: "checkbox" },
      ]}
      filters={[{ label: "Trạng thái", name: "is_active", type: "boolean" }]}
      orderBy="department_code"
      primaryKey="department_id"
      references={{
        companies: { idColumn: "company_id", labelColumn: "company_code", table: "companies" },
      }}
      searchFields={["department_code", "department_name"]}
      table="departments"
      title="Bộ phận"
    />
  );
}
