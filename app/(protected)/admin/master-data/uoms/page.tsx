"use client";

import { CrudPage } from "@/components/admin/master-data/crud-page";

export default function UomsPage() {
  return (
    <div className="space-y-10">
      <CrudPage
        description="Tạo và quản lý đơn vị tính."
        fields={[
          { autoCode: { prefix: "DVT" }, label: "Mã đơn vị tính", name: "uom_code", required: true, type: "text" },
          { label: "Tên đơn vị tính", name: "uom_name", required: true, type: "text" },
          { defaultValue: true, label: "Đang hoạt động", name: "is_active", type: "checkbox" },
        ]}
        filters={[{ label: "Trạng thái", name: "is_active", type: "boolean" }]}
        orderBy="uom_code"
        primaryKey="uom_id"
        searchFields={["uom_code", "uom_name"]}
        table="uoms"
        title="Đơn vị tính"
      />

      <CrudPage
        description="Tạo và quản lý quy đổi đơn vị tính theo từng hàng hóa."
        fields={[
          { label: "Hàng hóa", name: "item_id", reference: "items", required: true, type: "select" },
          { label: "Từ đơn vị", name: "from_uom_id", reference: "uoms", required: true, type: "select" },
          { label: "Sang đơn vị", name: "to_uom_id", reference: "uoms", required: true, type: "select" },
          { defaultValue: 1, label: "Hệ số quy đổi", name: "factor", required: true, type: "number" },
          { defaultValue: true, label: "Đang hoạt động", name: "is_active", type: "checkbox" },
        ]}
        filters={[{ label: "Trạng thái", name: "is_active", type: "boolean" }]}
        orderBy="created_at"
        primaryKey="conversion_id"
        references={{
          items: { idColumn: "item_id", labelColumn: "item_code", table: "item_master" },
          uoms: { idColumn: "uom_id", labelColumn: "uom_code", table: "uoms" },
        }}
        searchFields={[]}
        table="uom_conversions"
        title="Quy đổi đơn vị tính"
        validateBeforeSave={(payload) => {
          if (payload.from_uom_id === payload.to_uom_id) {
            return "Đơn vị nguồn và đơn vị đích phải khác nhau.";
          }
          if (Number(payload.factor) <= 0) {
            return "Hệ số quy đổi phải lớn hơn 0.";
          }
          return null;
        }}
      />
    </div>
  );
}
