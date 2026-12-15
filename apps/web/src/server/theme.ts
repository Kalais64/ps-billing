import { cookies } from "next/headers";
import type { Db } from "./db";

export const THEMES = {
  a: { name: "Beranda konsol", font: "Albert+Sans:wght@200;300;400;500;600;700" },
  b: { name: "Kaca ala iPhone", font: "Plus+Jakarta+Sans:wght@300;400;500;600;700" },
  c: { name: "Hitam minimal", font: "Outfit:wght@100;200;300;400;500;600" },
} as const;
export type ThemeId = keyof typeof THEMES;
export const THEME_COOKIE = "ui_theme";

export function isTheme(v: unknown): v is ThemeId {
  return typeof v === "string" && v in THEMES;
}

/** Tema aktif: cookie pratinjau (khusus perangkat itu) → pengaturan admin → env → "a". */
export async function currentTheme(getDb: () => Promise<Db>): Promise<ThemeId> {
  const c = (await cookies()).get(THEME_COOKIE)?.value;
  if (isTheme(c)) return c;
  // Saat build (prerender) tidak ada database: pakai env/default.
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    try {
      const db = await getDb();
      const r = await db.query<{ value: { theme?: string } }>("select value from settings where key = 'ui'");
      const s = r[0]?.value?.theme;
      if (isTheme(s)) return s;
    } catch {
      /* database belum siap: jatuh ke default */
    }
  }
  const e = process.env.NEXT_PUBLIC_UI_THEME;
  return isTheme(e) ? e : "a";
}
