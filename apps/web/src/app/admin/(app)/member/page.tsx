import { formatRupiah, maskPhone } from "@ps/shared";
import { ActionForm, Submit } from "@/components/ActionForm";
import { fmtTime, inputCls, PageHead, Section, Table } from "@/components/admin";
import { cx } from "@/lib/cx";
import { requireStaff } from "@/server/auth";
import { getDb } from "@/server/db";
import { listMembers } from "@/server/manage";
import { adjustPointsAction, setMemberPinAction, updateMemberAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function MemberPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const staff = await requireStaff();
  const { q = "" } = await searchParams;
  const members = await listMembers(await getDb(), q.slice(0, 40));
  const canAdjust = staff.role !== "cashier";
  return (
    <>
      <PageHead
        eyebrow="Loyalti"
        title="Member & poin"
        right={
          <form className="flex gap-2">
            <input name="q" defaultValue={q} placeholder="Cari no. HP atau nama" className={cx(inputCls, "w-56")} />
            <button className="rounded-btn glass h-10 px-4 text-sm">Cari</button>
          </form>
        }
      />
      <Section>
        <p className="mb-3 text-sm text-ink/65">Member terdaftar otomatis saat pelanggan mengisi no. HP dan membuat PIN poin 4 angka waktu bayar. Poin hanya bisa ditukar dengan PIN itu. Kalau member lupa PIN, minta dia ketik PIN baru di sini (bukan kasir yang memilih). No. HP ditampilkan tersamar.</p>
        <Table head={["No. HP", "Nama", "Poin", "PIN", "Total main", "Total belanja", "Terakhir main", ""]} empty={!members.length}>
          {members.map((mb) => (
            <tr key={mb.id}>
              <td className="tabular">{maskPhone(mb.phone)}</td>
              <td>
                <ActionForm action={updateMemberAction} reset={false} className="flex gap-1.5">
                  <input type="hidden" name="id" value={mb.id} />
                  <input name="name" defaultValue={mb.name ?? ""} placeholder="(tanpa nama)" className={cx(inputCls, "h-8 w-32 text-sm")} />
                  <Submit tone="ghost" className="h-8 px-2.5 text-xs">OK</Submit>
                </ActionForm>
              </td>
              <td className="tabular font-semibold">{mb.points}</td>
              <td className="text-xs">
                <span className={mb.pin_locked ? "text-bad" : mb.has_pin ? "text-good" : "text-warn"}>
                  {mb.pin_locked ? "Terkunci" : mb.has_pin ? "Ada" : "Belum"}
                </span>
                <details className="mt-1">
                  <summary className="cursor-pointer text-accent">{mb.has_pin ? "Ganti PIN" : "Buat PIN"}</summary>
                  <ActionForm action={setMemberPinAction} className="mt-2 flex gap-1.5">
                    <input type="hidden" name="id" value={mb.id} />
                    <input name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="4 angka" autoComplete="off" className={cx(inputCls, "h-8 w-20 text-sm")} required />
                    <Submit tone="ghost" className="h-8 px-2.5 text-xs">Simpan</Submit>
                  </ActionForm>
                </details>
              </td>
              <td className="tabular">{Math.round(mb.total_minutes / 6) / 10} jam</td>
              <td className="tabular">{formatRupiah(mb.total_spent)}</td>
              <td className="tabular text-ink/75">{fmtTime(mb.last_play)}</td>
              <td>
                {canAdjust && (
                  <details>
                    <summary className="cursor-pointer text-xs text-accent">Koreksi poin</summary>
                    <ActionForm action={adjustPointsAction} className="mt-2 flex flex-wrap gap-1.5">
                      <input type="hidden" name="id" value={mb.id} />
                      <input name="delta" placeholder="+10 / -5" className={cx(inputCls, "h-8 w-20 text-sm")} required />
                      <input name="reason" placeholder="Alasan" className={cx(inputCls, "h-8 w-36 text-sm")} required />
                      <Submit tone="ghost" className="h-8 px-2.5 text-xs">Simpan</Submit>
                    </ActionForm>
                  </details>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}
