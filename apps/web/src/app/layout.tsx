import type { Metadata, Viewport } from "next";
import { Albert_Sans, Outfit, Plus_Jakarta_Sans } from "next/font/google";
import { getDb } from "@/server/db";
import { currentTheme } from "@/server/theme";
import "./globals.css";

// Font di-host sendiri oleh Next (tidak menunggu Google Fonts saat halaman dibuka).
// Hanya font tema bawaan (A) yang di-preload; B dan C dimuat kalau temanya dipakai.
const albert = Albert_Sans({ subsets: ["latin"], variable: "--font-albert", display: "swap" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap", preload: false });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap", preload: false });

export const metadata: Metadata = {
  title: "Rental Corner — Billing Rental PS5",
  description: "Scan, bayar QRIS, langsung main.",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Rental Corner" },
};

export const viewport: Viewport = {
  themeColor: "#020611",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = await currentTheme(getDb);
  return (
    <html lang="id" data-theme={theme} className={`${albert.variable} ${jakarta.variable} ${outfit.variable}`}>
      <body className="min-h-dvh font-sans">
        <div className="wallpaper" aria-hidden />
        {children}
      </body>
    </html>
  );
}
