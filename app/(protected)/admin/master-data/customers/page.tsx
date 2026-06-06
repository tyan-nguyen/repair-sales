"use client";

import { CrudPage } from "@/components/admin/master-data/crud-page";

export default function CustomersPage() {
  return (
    <CrudPage
      description="Quản lý thông tin liên hệ khách hàng. Chưa bao gồm luồng đơn bán ở vòng này."
      fields={[
        { autoCode: { prefix: "KH" }, label: "Mã khách hàng", name: "customer_code", required: true, type: "text" },
        { label: "Tên khách hàng", name: "customer_name", required: true, type: "text" },
        { label: "Người liên hệ", name: "contact_name", type: "text" },
        { label: "Điện thoại", name: "phone", type: "text" },
        { label: "Email", name: "email", type: "email" },
        { label: "Mã số thuế", name: "tax_code", type: "text" },
        { label: "Địa chỉ", name: "address", type: "textarea" },
        { defaultValue: true, label: "Đang hoạt động", name: "is_active", type: "checkbox" },
      ]}
      filters={[{ label: "Trạng thái", name: "is_active", type: "boolean" }]}
      orderBy="customer_code"
      primaryKey="customer_id"
      searchFields={["customer_code", "customer_name", "phone", "email"]}
      table="customers"
      title="Khách hàng"
    />
  );
}
