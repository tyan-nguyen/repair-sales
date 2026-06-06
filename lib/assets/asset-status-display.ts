// Helper dùng chung cho hiển thị TRẠNG THÁI TÀI SẢN (cột assets.current_status).
// Chỉ phục vụ hiển thị nhãn + màu; KHÔNG dùng cho trạng thái phiếu sửa chữa hay dòng sử dụng
// (đó là các enum khác). Mục đích: 3 chức năng tài sản hiển thị nhãn/màu nhất quán.

export type AssetStatusTone = "default" | "success" | "warning" | "danger" | "primary";

// Khớp đúng enum public.asset_status trong DB và nhãn tiếng Việt trong lib/master-data/schema.ts.
const ASSET_STATUS_LABELS: Record<string, string> = {
  NORMAL: "Bình thường",
  WAITING_CHECK: "Chờ kiểm tra",
  UNDER_REPAIR: "Đang sửa chữa",
  WAITING_ACCEPTANCE: "Chờ nghiệm thu",
  ACTIVE_AGAIN: "Đã hoạt động lại",
  STOPPED: "Ngừng hoạt động",
  IN_USE: "Đang sử dụng",
  IN_USE_WITH_FAULT: "Đang sử dụng nhưng có lỗi",
  STANDBY_ON_SITE: "Giữ tại công trình",
  STOPPED_DOWN: "Dừng máy",
};

const ASSET_STATUS_TONES: Record<string, AssetStatusTone> = {
  NORMAL: "success",
  ACTIVE_AGAIN: "success",
  IN_USE: "primary",
  STANDBY_ON_SITE: "primary",
  WAITING_CHECK: "warning",
  WAITING_ACCEPTANCE: "warning",
  UNDER_REPAIR: "warning",
  IN_USE_WITH_FAULT: "warning",
  STOPPED: "danger",
  STOPPED_DOWN: "danger",
};

/** Nhãn tiếng Việt cho trạng thái tài sản; giá trị lạ trả về nguyên văn, rỗng trả về fallback. */
export function assetStatusLabel(status: unknown, fallback = "Chưa rõ"): string {
  if (typeof status !== "string" || !status.trim()) {
    return fallback;
  }
  return ASSET_STATUS_LABELS[status] ?? status;
}

/** Màu badge cho trạng thái tài sản; giá trị lạ/rỗng trả về "default". */
export function assetStatusTone(status: unknown): AssetStatusTone {
  if (typeof status !== "string" || !status.trim()) {
    return "default";
  }
  return ASSET_STATUS_TONES[status] ?? "default";
}
