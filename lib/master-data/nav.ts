export type MasterDataNavItem = {
  title: string;
  description: string;
  href: string;
};

export type MasterDataNavSection = {
  key: string;
  title: string;
  note: string;
  items: MasterDataNavItem[];
};

export const masterDataNavSections: MasterDataNavSection[] = [
  {
    key: "org",
    title: "1. Tạo nền tổ chức",
    note: "Làm trước để các dropdown công ty, bộ phận, quyền thao tác và phạm vi quản lý có dữ liệu gốc.",
    items: [
      {
        title: "Bộ phận",
        description: "Danh mục phòng ban, đội, xưởng hoặc đơn vị nội bộ trong công ty.",
        href: "/admin/master-data/departments",
      },
      {
        title: "Quyền & phạm vi tài sản",
        description: "Tạo role, đội sửa chữa, nhóm tài sản và gán tài sản cho người quản lý.",
        href: "/admin/asset-scopes",
      },
    ],
  },
  {
    key: "inventory",
    title: "2. Tạo danh mục kho và đối tác",
    note: "Các danh mục này là nền để nhập kho, chọn vị trí mặc định cho tài sản, chọn nhà cung cấp và chạy kho sau này.",
    items: [
      {
        title: "Nhà cung cấp",
        description: "Thông tin cơ bản của nhà cung cấp và đơn vị bảo trì ngoài.",
        href: "/admin/master-data/vendors",
      },
      {
        title: "Khách hàng",
        description: "Thông tin cơ bản của khách hàng để chuẩn bị cho bán hàng giai đoạn sau.",
        href: "/admin/master-data/customers",
      },
      {
        title: "Kho",
        description: "Danh mục kho, loại kho và trạng thái hoạt động.",
        href: "/admin/master-data/warehouses",
      },
      {
        title: "Vị trí kho",
        description: "Vị trí, kệ, ô chứa, khu giữ hàng, transit và vị trí mặc định của tài sản.",
        href: "/admin/master-data/locations",
      },
    ],
  },
  {
    key: "items",
    title: "3. Tạo danh mục hàng hóa",
    note: "Làm trước khi nhập kho, sửa chữa hoặc bán hàng để vật tư, dịch vụ và đơn vị tính được thống nhất.",
    items: [
      {
        title: "Nhóm hàng hóa",
        description: "Cây nhóm phụ tùng, vật tư và dịch vụ.",
        href: "/admin/master-data/item-groups",
      },
      {
        title: "Đơn vị tính",
        description: "Đơn vị tính và quy đổi đơn vị theo hàng hóa.",
        href: "/admin/master-data/uoms",
      },
      {
        title: "Danh mục hàng hóa",
        description: "Danh mục dùng chung cho kho, sửa chữa, mua hàng và bán hàng.",
        href: "/admin/master-data/items",
      },
    ],
  },
  {
    key: "assets",
    title: "4. Tạo danh mục tài sản",
    note: "Sau khi có bộ phận, nhà cung cấp và vị trí, mới tạo hồ sơ tài sản và vị trí lắp để chạy asset dossier, điều động và sửa chữa.",
    items: [
      {
        title: "Tài sản / xe",
        description: "Danh mục xe, máy móc và tài sản vận hành.",
        href: "/admin/master-data/assets",
      },
      {
        title: "Vị trí lắp trên tài sản",
        description: "Vị trí lắp linh kiện và nhóm hàng được phép dùng.",
        href: "/admin/master-data/asset-positions",
      },
    ],
  },
];

export const masterDataNavItems = masterDataNavSections.flatMap((section) => section.items);
