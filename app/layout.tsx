import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kho phụ tùng - Sửa chữa - Bán hàng",
  description: "Internal app bootstrap for inventory, repair, procurement, sales, and cost approval.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
