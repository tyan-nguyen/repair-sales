"use client";

import { CrudPage } from "@/components/admin/master-data/crud-page";

export default function ItemGroupsPage() {
  return (
    <CrudPage
      description="Tạo và quản lý cây nhóm hàng dùng cho danh mục hàng hóa và vị trí lắp trên tài sản."
      fields={[
        { autoCode: { prefix: "NHOM" }, label: "Mã nhóm", name: "item_group_code", required: true, type: "text" },
        { label: "Tên nhóm", name: "item_group_name", required: true, type: "text" },
        { label: "Nhóm cha", name: "parent_group_id", reference: "itemGroups", type: "select" },
        { defaultValue: true, label: "Đang hoạt động", name: "is_active", type: "checkbox" },
      ]}
      filters={[{ label: "Trạng thái", name: "is_active", type: "boolean" }]}
      orderBy="item_group_code"
      primaryKey="item_group_id"
      references={{
        itemGroups: { idColumn: "item_group_id", labelColumn: "item_group_name", table: "item_groups" },
      }}
      searchFields={["item_group_code", "item_group_name"]}
      table="item_groups"
      title="Nhóm hàng hóa"
    />
  );
}
