import { ActionForm, Submit } from "@/components/ActionForm";
import { Field, inputCls, PageHead, Section } from "@/components/admin";
import { cx } from "@/lib/cx";
import { requireStaff } from "@/server/auth";
import { getDb } from "@/server/db";
import { getCafe, getLoyalty } from "@/server/settings";
import { currentTheme, THEMES } from "@/server/theme";
import { saveCafeAction, saveLoyaltyAction, saveThemeAction, setTvPinAction } from "../actions";

export const dynamic = "force-dynamic";

const PREVIEW: Record<string, { bg: string; tile: string; font: string }> = {
  a: { bg: "linear-gradient(160deg,#0b2c6b,#020611 75%)", tile: "linear-gradient(150deg,#3d7cff,#123b9a)", font: "Albert Sans" },
  b: { bg: "radial-gradient(circle at 20% 20%,#3b4cca,#0a0f24 70%)", tile: "rgba(255,255,255,.3)", font: "Plus Jakarta Sans" },
  c: { bg: "#000", tile: "#2d7dff", font: "Outfit" },
};

export default async function PengaturanPage() {
  const staff = await requireStaff("admin");
  const db = await getDb();
  const [cafe, loyalty, theme] = await Promise.all([getCafe(db), getLoyalty(db), currentTheme(getDb)]);
  return (
    <>
      <PageHead eyebrow="Sistem" title="Pengaturan" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Tempat">
          <ActionForm action={saveCafeAction} reset={false} className="flex flex-col gap-3">
            <Field label="Nama tempat (tampil di HP & TV)"><input name="name" defaultValue={cafe.name} className={inputCls} required /></Field>
            <Field label="Email owner (laporan bulanan)"><input name="ownerEmail" type="email" defaultValue={cafe.ownerEmail} className={inputCls} /></Field>
            <Submit>Simpan</Submit>
          </ActionForm>
        </Section>
        <Section title="Aturan poin">
          <ActionForm action={saveLoyaltyAction} reset={false} className="grid grid-cols-3 gap-3">
            <Field label="1 poin tiap (Rp)"><input name="earn" inputMode="numeric" defaultValue={loyalty.earnRupiahPerPoint} className={inputCls} /></Field>
            <Field label="Nilai 1 poin (Rp)"><input name="value" inputMode="numeric" defaultValue={loyalty.pointValueRupiah} className={inputCls} /></Field>
            <Field label="Maks. bayar pakai poin (%)"><input name="maxPct" inputMode="numeric" defaultValue={Math.round(loyalty.maxRedeemRatio * 100)} className={inputCls} /></Field>
            <Submit className="col-span-3">Simpan aturan poin</Submit>
          </ActionForm>
        </Section>
        <Section title="Tampilan">
          <p className="mb-4 text-sm text-ink/70">Berlaku untuk HP pelanggan, layar TV, dan dashboard.</p>
          <ActionForm action={saveThemeAction} reset={false} className="grid grid-cols-3 gap-3">
            {Object.entries(THEMES).map(([id, t]) => (
              <label key={id} className="cursor-pointer">
                <input type="radio" name="theme" value={id} defaultChecked={id === theme} className="peer sr-only" />
                <span
                  className={cx("block h-24 rounded-[12px] border-2 border-transparent p-2 transition peer-checked:border-[var(--focus)] peer-focus-visible:border-[var(--focus)]")}
                  style={{ background: PREVIEW[id].bg }}
                >
                  <span className="block size-9 rounded-[8px]" style={{ background: PREVIEW[id].tile }} />
                </span>
                <span className="mt-1.5 block text-sm" style={{ fontFamily: PREVIEW[id].font }}>{id.toUpperCase()} · {t.name}</span>
              </label>
            ))}
            <Submit className="col-span-3">Pakai tampilan ini</Submit>
          </ActionForm>
        </Section>
        <Section title="PIN admin TV">
          <p className="mb-4 text-sm text-ink/70">Dipakai untuk keluar dari layar kunci di TV. Salah 5 kali, PIN dikunci 15 menit.</p>
          {staff.role === "owner" ? (
            <ActionForm action={setTvPinAction} className="grid grid-cols-2 gap-3">
              <Field label="PIN baru (4-8 angka)"><input name="pin" type="password" inputMode="numeric" maxLength={8} className={inputCls} required /></Field>
              <Field label="Ulangi PIN"><input name="pin2" type="password" inputMode="numeric" maxLength={8} className={inputCls} required /></Field>
              <Submit className="col-span-2">Ganti PIN</Submit>
            </ActionForm>
          ) : (
            <p className="text-sm text-ink/60">Hanya owner yang bisa mengganti PIN.</p>
          )}
        </Section>
      </div>
    </>
  );
}
