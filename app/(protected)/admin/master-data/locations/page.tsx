"use client";

import { CrudPage } from "@/components/admin/master-data/crud-page";
import { locationTypes, toOptions } from "@/lib/master-data/schema";

export default function LocationsPage() {
  return (
    <CrudPage
      description="Tạo và quản lý vị trí vật lý hoặc vị trí logic bên trong từng kho."
      fields={[
        { label: "Kho", name: "warehouse_id", reference: "warehouses", required: true, type: "select" },
        { label: "Vị trí cha", name: "parent_location_id", reference: "locations", type: "select" },
        { autoCode: { prefix: "VT" }, label: "Mã vị trí", name: "location_code", required: true, type: "text" },
        { label: "Tên vị trí", name: "location_name", required: true, type: "text" },
        { label: "Loại vị trí", name: "location_type", options: toOptions(locationTypes), required: true, type: "select" },
        { defaultValue: true, label: "Đang hoạt động", name: "is_active", type: "checkbox" },
      ]}
      filters={[
        { label: "Kho", name: "warehouse_id", reference: "warehouses", type: "select" },
        { label: "Loại vị trí", name: "location_type", options: toOptions(locationTypes), type: "select" },
        { label: "Trạng thái", name: "is_active", type: "boolean" },
      ]}
      orderBy="location_code"
      primaryKey="location_id"
      references={{
        locations: { idColumn: "location_id", labelColumn: "location_code", table: "locations" },
        warehouses: { idColumn: "warehouse_id", labelColumn: "warehouse_code", table: "warehouses" },
      }}
      searchFields={["location_code", "location_name"]}
      table="locations"
      title="Vị trí kho"
      validateBeforeSave={(payload) =>
        payload.parent_location_id && payload.parent_location_id === payload.location_id
          ? "Vị trí cha không được là chính nó."
          : null
      }
    />
  );
}
