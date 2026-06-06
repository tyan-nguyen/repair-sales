"use client";

import { useEffect, useState } from "react";

type TabKey = "thong-tin" | "sua-chua" | "su-dung";

const TABS: { key: TabKey; label: string }[] = [
  { key: "thong-tin", label: "Thông tin tài sản" },
  { key: "sua-chua", label: "Lịch sử sửa chữa" },
  { key: "su-dung", label: "Lịch sử sử dụng" },
];

// Thanh tab client: chuyển tab tức thì bằng cách ẩn/hiện các panel server đã render sẵn,
// đồng thời đồng bộ URL (?tab=) để bookmark/chia sẻ/nút back hoạt động — không gọi lại server.
export function DossierTabsBar({ assetId, initialTab }: { assetId: string; initialTab: TabKey }) {
  const [active, setActive] = useState<TabKey>(initialTab);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    document.querySelectorAll<HTMLElement>("[data-tab-panel]").forEach((el) => {
      el.classList.toggle("hidden", el.dataset.tabPanel !== active);
    });
  }, [active]);

  function handleSelect(key: TabKey) {
    setActive(key);
    if (typeof window !== "undefined") {
      window.history.replaceState(window.history.state, "", `/admin/master-data/assets/${assetId}?tab=${key}`);
    }
  }

  return (
    <nav className="flex flex-wrap gap-6 border-t border-slate-200 pt-4">
      {TABS.map((item) => (
        <button
          className={`-mb-px border-b-2 px-1 pb-3 text-sm font-semibold ${active === item.key ? "border-teal-600 text-teal-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          key={item.key}
          onClick={() => handleSelect(item.key)}
          type="button"
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}
