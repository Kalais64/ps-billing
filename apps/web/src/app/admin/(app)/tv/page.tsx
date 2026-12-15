import { ActionForm, Submit } from "@/components/ActionForm";
import { Field, fmtTime, inputCls, PageHead, Section, Table } from "@/components/admin";
import { Badge } from "@/components/ui";
import { requireStaff } from "@/server/auth";
import { getDb } from "@/server/db";
import { listStations, listTvDevices } from "@/server/manage";
import { pairTvAction, revokeTvAction, saveStationAction, setStationActiveAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function TvPage() {
  await requireStaff("admin");
  const db = await getDb();
  const [tvs, stations] = await Promise.all([listTvDevices(db), listStations(db)]);
  const paired = new Set(tvs.map((t) => t.station_code));
  return (
    <>
      <PageHead eyebrow="Perangkat" title="Pasang TV" />
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <div className="space-y-4">
          <Section title="Pasang TV baru">
            <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-ink/70">
              <li>Buka aplikasi TV (atau halaman /tv di browser TV).</li>
              <li>Layar menampilkan kode 6 angka.</li>
              <li>Masukkan kode itu di sini dan pilih unitnya.</li>
            </ol>
            <ActionForm action={pairTvAction} className="flex flex-col gap-3">
              <Field label="Kode pairing di layar TV">
                <input name="code" inputMode="numeric" maxLength={7} placeholder="123456" className={`${inputCls} tabular text-xl tracking-[0.3em]`} required />
              </Field>
              <Field label="Unit PS">
                <select name="stationId" className={inputCls} required>
                  {stations.filter((s) => s.active).map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.code}){paired.has(s.code) ? " · ganti TV lama" : ""}</option>
                  ))}
                </select>
              </Field>
              <Submit>Pasangkan</Submit>
            </ActionForm>
          </Section>
          <Section title="Tambah unit PS">
            <ActionForm action={saveStationAction} className="flex flex-col gap-3">
              <Field label="Kode unit"><input name="code" placeholder="PS-04" className={inputCls} required /></Field>
              <Field label="Nama"><input name="name" placeholder="PS5 Unit 4" className={inputCls} required /></Field>
              <Submit tone="ghost">Tambah unit</Submit>
            </ActionForm>
          </Section>
        </div>
        <div className="space-y-4">
        <Section title="TV terpasang">
          <Table head={["Unit", "Perangkat", "Status", "Terakhir aktif", ""]} empty={!tvs.length}>
            {tvs.map((t) => (
              <tr key={t.id}>
                <td className="font-medium">{t.station_name} <span className="text-ink/55">{t.station_code}</span></td>
                <td className="text-ink/80">{t.device_name}{t.app_version ? ` · v${t.app_version}` : ""}</td>
                <td>{t.online ? <Badge tone="green" pulse>Online</Badge> : <Badge tone="gray">Offline</Badge>}</td>
                <td className="tabular text-ink/75">{fmtTime(t.last_seen_at)}</td>
                <td>
                  <ActionForm action={revokeTvAction} reset={false} confirm={`Lepas TV dari ${t.station_name}? TV perlu dipasang ulang dengan kode baru.`}>
                    <input type="hidden" name="id" value={t.id} />
                    <Submit tone="danger" className="h-8 text-xs">Lepas</Submit>
                  </ActionForm>
                </td>
              </tr>
            ))}
          </Table>
          <p className="mt-4 text-xs text-ink/60">TV dianggap offline kalau tidak lapor lebih dari 35 detik. Saat offline, layar tetap terkunci kecuali sesi yang sudah berjalan.</p>
        </Section>
        <Section title="Daftar unit">
          <Table head={["Kode", "Nama", "Status", ""]} empty={!stations.length}>
            {stations.map((s) => (
              <tr key={s.id}>
                <td colSpan={2}>
                  <ActionForm action={saveStationAction} reset={false} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={s.id} />
                    <input name="code" defaultValue={s.code} aria-label="Kode unit" className={`${inputCls} h-9 w-28`} required />
                    <input name="name" defaultValue={s.name} aria-label="Nama unit" className={`${inputCls} h-9 w-44`} required />
                    <Submit tone="ghost" className="h-8 text-xs">Simpan</Submit>
                  </ActionForm>
                </td>
                <td>{s.active ? <Badge tone="green">Aktif</Badge> : <Badge tone="gray">Nonaktif</Badge>}</td>
                <td>
                  <ActionForm
                    action={setStationActiveAction}
                    reset={false}
                    confirm={s.active ? `Nonaktifkan ${s.name}? Pelanggan tidak bisa pesan di unit ini sampai diaktifkan lagi.` : undefined}
                  >
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="active" value={s.active ? "0" : "1"} />
                    <Submit tone={s.active ? "danger" : "ghost"} className="h-8 text-xs">{s.active ? "Nonaktifkan" : "Aktifkan"}</Submit>
                  </ActionForm>
                </td>
              </tr>
            ))}
          </Table>
          <p className="mt-4 text-xs text-ink/60">Mengganti kode unit membuat QR lama tidak berlaku. TV terpasang otomatis memakai kode baru.</p>
        </Section>
        </div>
      </div>
    </>
  );
}
