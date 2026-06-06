// Helper dùng chung để quyết định MỘT TÀI SẢN có nằm trong phạm vi của user hay không.
// Gom logic vốn bị lặp (và từng lệch) giữa các màn sử dụng tài sản, đảm bảo nhất quán.
//
// Quy ước:
// - Mảng phạm vi = null  -> KHÔNG giới hạn chiều đó (vd ADMIN / global).
// - Mảng phạm vi = []    -> cũng coi là KHÔNG giới hạn chiều đó (scope không nêu chiều này).
// - Mảng có phần tử      -> giới hạn: tài sản phải khớp.
// - Khi có giới hạn: khớp LĨNH VỰC HOẶC khớp KHO là đủ (QLTS quản theo lĩnh vực,
//   tài sản di động không buộc phải nằm trong một kho cố định).
// - "Lĩnh vực của tài sản" xét theo NHIỀU ứng viên (department_id và managing_department_id)
//   để không phụ thuộc một cột duy nhất có thể bị cũ.

export type AssetScopeInput = {
  // Các ứng viên lĩnh vực của tài sản (department_id, managing_department_id, ...).
  assetDepartmentIds: Array<string | null | undefined>;
  // Kho hiện thời của tài sản (đã phân giải từ default_warehouse_id hoặc location).
  assetWarehouseId: string | null | undefined;
  // Phạm vi lĩnh vực user được phép (null = không giới hạn).
  scopedDepartmentIds: string[] | null;
  // Phạm vi kho user được phép (null = không giới hạn).
  scopedWarehouseIds: string[] | null;
};

export function isAssetInScope({
  assetDepartmentIds,
  assetWarehouseId,
  scopedDepartmentIds,
  scopedWarehouseIds,
}: AssetScopeInput): boolean {
  const departmentRestricted = Array.isArray(scopedDepartmentIds) && scopedDepartmentIds.length > 0;
  const warehouseRestricted = Array.isArray(scopedWarehouseIds) && scopedWarehouseIds.length > 0;

  // Không có giới hạn nào -> thấy tất cả.
  if (!departmentRestricted && !warehouseRestricted) {
    return true;
  }

  const departmentMatch =
    departmentRestricted &&
    assetDepartmentIds.some((id) => Boolean(id) && scopedDepartmentIds!.includes(id as string));
  const warehouseMatch =
    warehouseRestricted && Boolean(assetWarehouseId) && scopedWarehouseIds!.includes(assetWarehouseId as string);

  return departmentMatch || warehouseMatch;
}
