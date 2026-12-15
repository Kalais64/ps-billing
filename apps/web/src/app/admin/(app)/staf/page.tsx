import { ActionForm, Submit } from "@/components/ActionForm";
import { Field, fmtTime, inputCls, PageHead, Section, Table } from "@/components/admin";
import { cx } from "@/lib/cx";
import { hasRole, requireStaff } from "@/server/auth";
import { getDb } from "@/server/db";
import { canManage, listStaff } from "@/server/staff";
import { changeOwnPasswordAction, createStaffAction, resetStaffPasswordAction, setStaffActiveAction } from "../actions";

export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", cashier: "Kasir" };

export default async function StafPage() {
  const me = await requireStaff();
  const isManager = hasRole(me, "admin");
  const staff = isManager ? await listStaff(await getDb()) : [];
  return (
    <>
      <PageHead eyebrow="Akun" title={isManager ? "Staf & akun" : "Akun saya"} />
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        {isManager && (
          <Section title="Daftar staf">
            <p className="mb-3 text-sm text-ink/65">
              {me.role === "owner" ? "Owner bisa mengelola admin dan kasir." : "Admin bisa mengelola akun kasir."} Akun nonaktif langsung keluar dan tidak bisa login.
            </p>
            <Table head={["Nama", "Username", "Peran", "Status", "Login terakhir", ""]} empty={!staff.length}>
              {staff.map((s) => {
                const editable = canManage(me, s.role) && s.id !== me.id;
                return (
                  <tr key={s.id} className={cx(!s.active && "opacity-55")}>
                    <td className="font-medium">{s.name}{s.id === me.id && <span className="ml-1.5 text-xs text-ink/55">(kamu)</span>}</td>
                    <td className="tabular text-ink/75">{s.username}</td>
                    <td>{ROLE[s.role]}</td>
                    <td className={s.active ? "text-good" : "text-bad"}>{s.active ? "Aktif" : "Nonaktif"}</td>
                    <td className="tabular text-ink/75">{fmtTime(s.last_login)}</td>
                    <td>
                      {editable && (
                        <div className="flex flex-wrap items-start gap-2">
                          <ActionForm action={setStaffActiveAction} confirm={s.active ? `Nonaktifkan ${s.name}?` : undefined}>
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="active" value={s.active ? "0" : "1"} />
                            <Submit tone="ghost" className="h-8 px-2.5 text-xs">{s.active ? "Nonaktifkan" : "Aktifkan"}</Submit>
                          </ActionForm>
                          <details>
                            <summary className="cursor-pointer pt-1.5 text-xs text-accent">Ganti password</summary>
                            <ActionForm action={resetStaffPasswordAction} className="mt-2 flex gap-1.5">
                              <input type="hidden" name="id" value={s.id} />
                              <input name="password" type="password" minLength={8} placeholder="Min. 8 karakter" autoComplete="new-password" className={cx(inputCls, "h-8 w-36 text-sm")} required />
                              <Submit tone="ghost" className="h-8 px-2.5 text-xs">Simpan</Submit>
                            </ActionForm>
                          </details>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
          </Section>
        )}
        <div className="flex flex-col gap-4">
          {isManager && (
            <Section title="Tambah akun">
              <ActionForm action={createStaffAction} className="flex flex-col gap-3">
                <Field label="Nama"><input name="name" className={inputCls} required /></Field>
                <Field label="Username (huruf kecil, tanpa spasi)"><input name="username" pattern="[a-z0-9._\-]{3,32}" autoComplete="off" className={inputCls} required /></Field>
                <Field label="Peran">
                  <select name="role" className={inputCls} defaultValue="cashier">
                    <option value="cashier">Kasir</option>
                    {me.role === "owner" && <option value="admin">Admin</option>}
                  </select>
                </Field>
                <Field label="Password awal"><input name="password" type="password" minLength={8} autoComplete="new-password" className={inputCls} required /></Field>
                <Submit>Buat akun</Submit>
              </ActionForm>
            </Section>
          )}
          <Section title="Ganti password saya">
            <ActionForm action={changeOwnPasswordAction} className="flex flex-col gap-3">
              <Field label="Password lama"><input name="current" type="password" autoComplete="current-password" className={inputCls} required /></Field>
              <Field label="Password baru (min. 8 karakter)"><input name="next" type="password" minLength={8} autoComplete="new-password" className={inputCls} required /></Field>
              <Submit>Ganti password</Submit>
            </ActionForm>
          </Section>
        </div>
      </div>
    </>
  );
}
