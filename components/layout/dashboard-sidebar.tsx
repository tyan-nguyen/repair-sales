"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { sidebarItems } from "@/components/layout/sidebar-items";
import { useUserRoles } from "@/components/layout/user-role-context";
import { cn } from "@/lib/utils/cn";

type DashboardSidebarProps = {
  isOpen?: boolean;
  onToggle?: () => void;
};

export function DashboardSidebar({ isOpen = true, onToggle }: DashboardSidebarProps) {
  const pathname = usePathname();
  const userRoles = useUserRoles();
  const isAdmin = userRoles.includes("ADMIN");
  const visibleItems = sidebarItems.filter((item) => {
    if (!item.allowedRoles || item.allowedRoles.length === 0) return true;
    if (isAdmin) return true;
    return item.allowedRoles.some((role) => userRoles.includes(role));
  });
  const visibleSections = Array.from(new Set(visibleItems.map((item) => item.section)));
  const activeItemId = visibleItems
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((left, right) => right.href.length - left.href.length)[0]?.id;

  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-40 overflow-hidden border-r border-white/15 bg-[#0f5c79] text-white shadow-2xl transition-all duration-200 md:static md:z-0 md:shadow-none",
        isOpen
          ? "w-[320px] translate-x-0"
          : "w-0 -translate-x-full border-r-0 md:w-0 md:translate-x-0",
      )}
    >
      <div className={cn("h-full overflow-y-auto", isOpen ? "opacity-100" : "pointer-events-none opacity-0 md:hidden")}>
        <div className="border-b border-white/15 px-5 py-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-white/70">ERP</p>
              <p className="mt-2 text-[2.6rem] font-semibold leading-none tracking-tight text-white">Phụ tùng</p>
              <p className="text-[2.6rem] font-semibold leading-none tracking-tight text-white">& sửa chữa</p>
            </div>
            <button
              aria-label="Đóng menu"
              className="inline-flex h-14 w-14 items-center justify-center rounded-[1.35rem] border border-white/25 bg-white/5 text-2xl font-semibold text-white hover:bg-white/10"
              onClick={onToggle}
              type="button"
            >
              ≡
            </button>
          </div>
        </div>

        <nav className="space-y-7 px-5 py-6">
          {visibleSections.map((section) => (
            <div key={section}>
              <div className="mb-4 flex items-center justify-between gap-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/55">{section}</p>
                <span className="text-3xl font-light leading-none text-white/70">{section === "Điều hướng" ? "−" : "+"}</span>
              </div>
              <div className="space-y-1">
              {visibleItems
                .filter((item) => item.section === section)
                .map((item) => {
                  const isActive = item.id === activeItemId;

                  return (
                    <Link
                      className={cn(
                        "block rounded-lg px-6 py-3 text-[0.98rem] font-medium transition",
                        isActive
                          ? "bg-white/12 text-white"
                          : "text-white/95 hover:bg-white/5 hover:text-white",
                      )}
                      href={item.href}
                      key={item.id}
                      title={item.label}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>
    </aside>
  );
}
