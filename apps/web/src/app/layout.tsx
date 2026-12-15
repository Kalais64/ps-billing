import type { Metadata, Viewport } from "next";
import { getDb } from "@/server/db";
import { THEMES, currentTheme } from "@/server/theme";
import "./globals.css";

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
    <html lang="id" data-theme={theme}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?family=${THEMES[theme].font}&display=swap`} />
      </head>
      <body className="min-h-dvh font-sans">
        <div className="wallpaper" aria-hidden />
        {children}
      </body>
    </html>
  );
}
