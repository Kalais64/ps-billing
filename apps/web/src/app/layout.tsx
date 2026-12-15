import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PS Corner — Billing Rental PS5",
  description: "Scan, bayar QRIS, langsung main.",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "PS Corner" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body className="min-h-dvh font-sans">
        <div className="ios-wallpaper" aria-hidden />
        {children}
      </body>
    </html>
  );
}
