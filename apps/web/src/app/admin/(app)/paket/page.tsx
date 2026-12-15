import { formatRupiah } from "@ps/shared";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Field, inputCls, PageHead, Section } from "@/components/admin";
import { Badge } from "@/components/ui";
import { cx } from "@/lib/cx";
import { requireStaff } from "@/server/auth";
import { listPackages } from "@/server/billing";
import { getDb } from "@/server/db";
import { savePackageAction, togglePackageAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function PaketPage() {
  await requireStaff("admin");
  const pkgs = await listPackages(await getDb(), false);
  return (
    <>
      <PageHead eyebrow="Harga" title="Paket & harga" />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <Section title="Daftar paket">
          <ul className="space-y-3">
            {pkgs.map((p) => (
              <li key={p.id} className={cx("rounded-card border border-line p-4", !p.active && "opacity-55")}>
                <ActionForm action={savePackageAction} reset={false} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="id" value={p.id} />
                  <Field label="Nama" className="min-w-36 flex-1"><input name="name" defaultValue={p.name} className={inputCls} required /></Field>
                  <Field label="Menit" className="w-24"><input name="minutes" inputMode="numeric" defaultValue={p.minutes} className={inputCls} required /></Field>
                  <Field label="Harga (Rp)" className="w-32"><input name="price" inputMode="numeric" defaultValue={p.price} className={inputCls} required /></Field>
                  <Submit tone="ghost">Simpan</Submit>
                </ActionForm>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-sm text-ink/70">
                    {formatRupiah(p.price)} · {p.active ? <Badge tone="green">Aktif</Badge> : <Badge tone="gray">Nonaktif</Badge>}
                  </span>
                  <ActionForm action={togglePackageAction} reset={false}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="active" value={p.active ? "0" : "1"} />
                    <Submit tone={p.active ? "danger" : "ghost"} className="h-8 text-xs">{p.active ? "Nonaktifkan" : "Aktifkan"}</Submit>
                  </ActionForm>
                </div>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Tambah paket" className="self-start">
          <ActionForm action={savePackageAction} className="flex flex-col gap-3">
            <Field label="Nama"><input name="name" placeholder="Mis. 4 jam" className={inputCls} required /></Field>
            <Field label="Durasi (menit)"><input name="minutes" inputMode="numeric" placeholder="240" className={inputCls} required /></Field>
            <Field label="Harga (Rp)"><input name="price" inputMode="numeric" placeholder="52000" className={inputCls} required /></Field>
            <Submit>Tambah paket</Submit>
          </ActionForm>
          <p className="mt-4 text-xs text-ink/60">Harga baru berlaku untuk order berikutnya. Order yang sudah dibuat tetap pakai harga lama.</p>
        </Section>
      </div>
    </>
  );
}
