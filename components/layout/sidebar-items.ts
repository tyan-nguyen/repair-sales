export type SidebarItem = {
  allowedRoles?: string[];
  href: string;
  id: string;
  label: string;
  section: string;
};

export const sidebarItems: SidebarItem[] = [
  { id: "dashboard", label: "Tổng quan", href: "/dashboard", section: "Điều hướng" },

  { id: "admin-master-data", label: "Danh mục nền tảng", href: "/admin/master-data", allowedRoles: ["ADMIN"], section: "Thiết lập" },
  { id: "admin-users", label: "Người dùng & hồ sơ", href: "/admin/users", allowedRoles: ["ADMIN"], section: "Thiết lập" },
  { id: "admin-asset-scopes", label: "Quyền & phạm vi tài sản", href: "/admin/asset-scopes", allowedRoles: ["ADMIN"], section: "Thiết lập" },

  { id: "asset-hub", label: "Tài sản", href: "/asset-status", allowedRoles: ["ADMIN", "ASSET_MANAGER"], section: "Tài sản" },
  { id: "asset-use-requests", label: "Yêu cầu sử dụng tài sản", href: "/asset-use/requests", allowedRoles: ["ADMIN", "ASSET_MANAGER", "ASSET_ACCOUNTANT"], section: "Tài sản" },

  { id: "repair-requests", label: "Phiếu sửa chữa", href: "/repair/requests", allowedRoles: ["ADMIN", "ASSET_MANAGER", "REPAIR_COORDINATOR", "REPAIR_TECH", "WAREHOUSE_KEEPER"], section: "Sửa chữa" },
  { id: "repair-cost-approval", label: "Duyệt chi sửa chữa", href: "/cost-approval", allowedRoles: ["ADMIN", "ACCOUNTING"], section: "Sửa chữa" },

  { id: "inventory-receipt", label: "Nhập kho cơ bản", href: "/inventory/receipt", allowedRoles: ["ADMIN"], section: "Kho" },
  { id: "inventory-stock", label: "Tra cứu tồn kho", href: "/inventory/stock", allowedRoles: ["ADMIN", "ASSET_MANAGER", "WAREHOUSE_KEEPER"], section: "Kho" },
  { id: "inventory-issue", label: "Xuất kho nội bộ", href: "/inventory/issue", allowedRoles: ["ADMIN", "WAREHOUSE_KEEPER"], section: "Kho" },
  { id: "inventory-old-parts", label: "Thu hồi đồ cũ", href: "/inventory/old-parts", allowedRoles: ["ADMIN", "WAREHOUSE_KEEPER"], section: "Kho" },

  { id: "procurement", label: "Mua hàng", href: "/procurement", allowedRoles: ["ADMIN", "PURCHASE_STAFF", "PURCHASE_RUNNER", "WAREHOUSE_KEEPER"], section: "Mua hàng" },
];
