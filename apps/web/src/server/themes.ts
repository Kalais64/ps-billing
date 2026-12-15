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

