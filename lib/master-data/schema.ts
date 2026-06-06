export const warehouseTypes = ["MAIN", "REPAIR", "STORE", "BRANCH", "MOBILE", "TRANSIT", "YARD", "MATERIAL"] as const;
export const warehousePurposes = ["NORMAL_MATERIALS", "REPAIR_PARTS"] as const;

export const locationTypes = [
  "SHELF",
  "BIN",
  "HOLD_REPAIR",
  "HOLD_SALES",
  "RECOVERY",
  "TRANSIT",
  "WARRANTY",
  "DISPOSAL",
  "ASSET",
] as const;

export const itemManageMethods = ["SERIAL", "QUANTITY", "SERVICE"] as const;

export const recoveryMethods = ["DETAIL", "QUANTITY", "NONE"] as const;

export const assetTypes = ["VEHICLE", "EQUIPMENT", "TOOL", "OTHER"] as const;

export const assetStatuses = [
  "NORMAL",
  "WAITING_CHECK",
  "UNDER_REPAIR",
  "WAITING_ACCEPTANCE",
  "ACTIVE_AGAIN",
  "STOPPED",
  "IN_USE",
  "IN_USE_WITH_FAULT",
  "STANDBY_ON_SITE",
  "STOPPED_DOWN",
] as const;

export type MasterDataOption = {
  label: string;
  value: string;
};

export type MasterDataRow = Record<string, string | number | boolean | null | undefined>;

const optionLabels: Record<string, string> = {
  ACTIVE_AGAIN: "Đã hoạt động lại",
  ASSET: "Vị trí tài sản",
  BIN: "Ô/kệ nhỏ",
  BRANCH: "Chi nhánh",
  DETAIL: "Theo chi tiết",
  DISPOSAL: "Thanh lý/hủy",
  EQUIPMENT: "Thiết bị",
  HOLD_REPAIR: "Giữ cho sửa chữa",
  HOLD_SALES: "Giữ cho bán hàng",
  IN_USE: "Đang sử dụng",
  IN_USE_WITH_FAULT: "Đang sử dụng nhưng có lỗi",
  MAIN: "Kho tổng",
  MATERIAL: "Kho vật tư",
  MOBILE: "Kho lưu động",
  NONE: "Không áp dụng",
  NORMAL_MATERIALS: "Kho vật tư lĩnh vực",
  NORMAL: "Bình thường",
  QUANTITY: "Theo số lượng",
  RECOVERY: "Thu hồi",
  REPAIR: "Kho sửa chữa",
  REPAIR_PARTS: "Kho phụ tùng sửa chữa",
  SERIAL: "Theo serial",
  SERVICE: "Dịch vụ",
  SHELF: "Kệ",
  STOPPED: "Ngừng hoạt động",
  STOPPED_DOWN: "Dừng máy",
  STORE: "Cửa hàng",
  STANDBY_ON_SITE: "Giữ tại công trình",
  TOOL: "Công cụ",
  TRANSIT: "Đang vận chuyển",
  UNDER_REPAIR: "Đang sửa chữa",
  VEHICLE: "Xe",
  YARD: "Bãi đậu xe",
  WAITING_ACCEPTANCE: "Chờ nghiệm thu",
  WAITING_CHECK: "Chờ kiểm tra",
  WARRANTY: "Bảo hành",
  OTHER: "Khác",
};

export function toOptions<T extends string>(values: readonly T[]): MasterDataOption[] {
  return values.map((value) => ({ label: optionLabels[value] ?? value, value }));
}

export function formatBoolean(value: unknown) {
  return value ? "Có" : "Không";
}

export function normalizeCode(value: unknown) {
  return String(value ?? "")
    .trim()
    .toUpperCase();
}
