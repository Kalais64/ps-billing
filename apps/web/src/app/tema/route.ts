import { NextResponse, type NextRequest } from "next/server";
import { THEME_COOKIE, isTheme } from "@/server/theme";

/**
 * Pratinjau tema di perangkat ini saja: /tema?pilih=b (hapus: /tema?pilih=reset).
 * Tema untuk semua pelanggan diatur di /admin/pengaturan.
 */
export function GET(req: NextRequest) {
  const pick = req.nextUrl.searchParams.get("pilih");
  const back = req.nextUrl.searchParams.get("ke");
  const dest = back && back.startsWith("/") && !back.startsWith("//") ? back : "/";
  const res = NextResponse.redirect(new URL(dest, req.url));
  if (isTheme(pick)) res.cookies.set(THEME_COOKIE, pick, { path: "/", maxAge: 60 * 60 * 24 * 30, sameSite: "lax" });
  else res.cookies.delete(THEME_COOKIE);
  return res;
}
