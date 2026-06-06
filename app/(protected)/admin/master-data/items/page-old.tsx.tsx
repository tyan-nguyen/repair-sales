"use client";

import { CrudPage } from "@/components/admin/master-data/crud-page";
import { itemManageMethods, recoveryMethods, toOptions } from "@/lib/master-data/schema";

export default function ItemsPage() {
  return (
    <CrudPage
      description="Quản lý danh mục hàng hóa dùng chung cho kho, sửa chữa, mua hàng và bán hàng."
      fields={[
        { autoCode: { prefix: "HH" }, label: "Mã hàng hóa", name: "item_code", required: true, type: "text" },
        { label: "Tên hàng hóa", name: "item_name", required: true, type: "text" },
        { label: "Nhóm hàng", name: "item_group_id", reference: "itemGroups", required: true, type: "select" },
        {
          label: "Cách quản lý",
          name: "manage_method",
          options: toOptions(itemManageMethods),
          required: true,
          type: "select",
        },
        { defaultValue: false, label: "Được bán", name: "can_sell", type: "checkbox" },
        { defaultValue: true, label: "Được dùng cho sửa chữa", name: "can_use_for_repair", type: "checkbox" },
        {
          defaultValue: false,
          label: "Cho phép dùng trực tiếp từ nhà cung cấp",
          name: "allow_direct_use_from_vendor",
          type: "checkbox",
        },
        { defaultValue: false, label: "Có thu hồi", name: "has_recovery", type: "checkbox" },
        {
          defaultValue: "NONE",
          label: "Cách thu hồi",
          name: "recovery_method",
          options: toOptions(recoveryMethods),
          required: true,
          type: "select",
        },
        { label: "Đơn vị chính", name: "primary_uom_id", reference: "uoms", required: true, type: "select" },
        { label: "Đơn vị thao tác", name: "handling_uom_id", reference: "uoms", type: "select" },
        { defaultValue: true, label: "Cần quản lý vị trí kho", name: "need_location_control", type: "checkbox" },
        {
          defaultValue: false,
          label: "Cần theo dõi lắp trên tài sản",
          name: "need_asset_install_tracking",
          type: "checkbox",
        },
        { defaultValue: true, label: "Đang hoạt động", name: "is_active", type: "checkbox" },
      ]}
      filters={[
        { label: "Cách quản lý", name: "manage_method", options: toOptions(itemManageMethods), type: "select" },
        { label: "Được bán", name: "can_sell", type: "boolean" },
        { label: "Được dùng cho sửa chữa", name: "can_use_for_repair", type: "boolean" },
        { label: "Trạng thái", name: "is_active", type: "boolean" },
        { label: "Nhóm hàng", name: "item_group_id", reference: "itemGroups", type: "select" },
      ]}
      orderBy="item_code"
      primaryKey="item_id"
      references={{
        itemGroups: { idColumn: "item_group_id", labelColumn: "item_group_name", table: "item_groups" },
        uoms: { idColumn: "uom_id", labelColumn: "uom_code", table: "uoms" },
      }}
      searchFields={["item_code", "item_name"]}
      table="item_master"
      title="Danh mục hàng hóa"
      transformBeforeSave={(payload) => {
        const next = { ...payload };

        if (next.manage_method === "SERVICE") {
          next.has_recovery = false;
          next.recovery_method = "NONE";
          next.need_asset_install_tracking = false;
          next.need_location_control = false;
        }

        if (!next.has_recovery) {
          next.recovery_method = "NONE";
        }

        if (next.has_recovery && next.recovery_method === "NONE") {
          next.recovery_method = next.manage_method === "SERIAL" ? "DETAIL" : "QUANTITY";
        }

        return next;
      }}
      validateBeforeSave={(payload) => {
        if (payload.has_recovery && payload.recovery_method === "NONE") {
          return "Khi bật thu hồi, cách thu hồi phải là theo chi tiết hoặc theo số lượng.";
        }
        if (payload.manage_method === "SERVICE" && payload.need_asset_install_tracking) {
          return "Hàng hóa loại dịch vụ không cần theo dõi lắp trên tài sản.";
        }
        return null;
      }}
    />
  );
}
