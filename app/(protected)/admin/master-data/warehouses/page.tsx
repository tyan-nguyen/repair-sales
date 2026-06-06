"use client";

import { CrudPage } from "@/components/admin/master-data/crud-page";
import { toOptions, warehousePurposes, warehouseTypes } from "@/lib/master-data/schema";

export default function WarehousesPage() {
  return (
    <CrudPage
      description="Tạo và quản lý danh mục kho. Mỗi kho phải thuộc một lĩnh vực/bộ phận để admin còn gán đúng thủ kho, QLTS và phạm vi nhập xuất sau này."
      fields={[
        { label: "Công ty", name: "company_id", reference: "companies", required: true, type: "select" },
        { label: "Lĩnh vực", name: "department_id", reference: "departments", required: true, type: "select" },
        { autoCode: { prefix: "KHO" }, label: "Mã kho", name: "warehouse_code", required: true, type: "text" },
        { label: "Tên kho", name: "warehouse_name", required: true, type: "text" },
        { label: "Loại kho", name: "warehouse_type", options: toOptions(warehouseTypes), required: true, type: "select" },
        { label: "Công dụng kho", name: "warehouse_purpose", options: toOptions(warehousePurposes), required: true, type: "select" },
        { defaultValue: true, label: "Đang hoạt động", name: "is_active", type: "checkbox" },
      ]}
      filters={[
        { label: "Lĩnh vực", name: "department_id", reference: "departments", type: "select" },
        { label: "Loại kho", name: "warehouse_type", options: toOptions(warehouseTypes), type: "select" },
        { label: "Công dụng kho", name: "warehouse_purpose", options: toOptions(warehousePurposes), type: "select" },
        { label: "Trạng thái", name: "is_active", type: "boolean" },
      ]}
      orderBy="warehouse_code"
      primaryKey="warehouse_id"
      references={{
        companies: { idColumn: "company_id", labelColumn: "company_code", table: "companies" },
        departments: { idColumn: "department_id", labelColumn: "department_code", table: "departments" },
      }}
      searchFields={["warehouse_code", "warehouse_name"]}
      table="warehouses"
      title="Kho"
    />
  );
}
