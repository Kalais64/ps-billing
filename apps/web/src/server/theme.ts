import { cookies } from "next/headers";
import type { Db } from "./db";

import { isTheme, THEME_COOKIE, type ThemeId } from "./themes";
export { THEMES, THEME_COOKIE, isTheme, type ThemeId } from "./themes";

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
