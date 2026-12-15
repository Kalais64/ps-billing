import { audit } from "./audit";
import type { Role, Staff } from "./auth";
import { hashSecret, verifySecret } from "./crypto";
import { one, type Db } from "./db";
import { UserError } from "./errors";

/**
 * Kelola akun staf.
 * - Owner: kelola admin & kasir. Admin: kelola kasir saja. Kasir: hanya ganti password sendiri.
 * - Akun owner tidak bisa dibuat/diubah dari sini (pakai script create-owner), supaya tidak ada yang
 *   bisa menaikkan diri jadi owner atau mengunci owner keluar.
 * - Tidak bisa menonaktifkan diri sendiri.
 */
const MANAGEABLE: Record<Role, Role[]> = { owner: ["admin", "cashier"], admin: ["cashier"], cashier: [] };
const actor = (s: Staff) => ({ type: "staff" as const, id: s.id });

export function canManage(by: Staff, targetRole: Role): boolean {
  return MANAGEABLE[by.role].includes(targetRole);
}

function checkPassword(pw: string) {
  if (pw.length < 8) throw new UserError("Password minimal 8 karakter");
  if (pw.length > 72) throw new UserError("Password terlalu panjang");
}

export async function listStaff(q: Db) {
  return q.query<{ id: string; username: string; name: string; role: Role; active: boolean; created_at: Date; last_login: Date | null }>(
    `select s.id, s.username, s.name, s.role, s.active, s.created_at,
            (select max(created_at) from audit_log a where a.action = 'login' and a.actor_id = s.id::text) as last_login
     from staff s order by case s.role when 'owner' then 0 when 'admin' then 1 else 2 end, s.active desc, s.name`,
  );
}

export async function createStaff(q: Db, by: Staff, input: { username: string; name: string; role: string; password: string }) {
  const role = input.role as Role;
  if (!canManage(by, role)) throw new UserError("Kamu tidak boleh membuat akun dengan peran ini", 403);
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new UserError("Username 3-32 huruf kecil/angka, tanpa spasi");
  const name = input.name.trim().slice(0, 60);
  if (!name) throw new UserError("Nama wajib diisi");
  checkPassword(input.password);
  const exists = await one(q, `select 1 from staff where username = $1`, [username]);
  if (exists) throw new UserError("Username sudah dipakai");
  const r = await one<{ id: string }>(
    q,
    `insert into staff (username, name, role, password_hash) values ($1,$2,$3,$4) returning id`,
    [username, name, role, await hashSecret(input.password)],
  );
  await audit(q, actor(by), "staff_created", { type: "staff", id: r!.id }, { username, role });
}

async function target(q: Db, by: Staff, id: string) {
  const t = await one<{ id: string; role: Role; username: string }>(q, `select id, role, username from staff where id = $1`, [id]);
  if (!t) throw new UserError("Akun tidak ditemukan", 404);
  if (!canManage(by, t.role)) throw new UserError("Kamu tidak boleh mengubah akun ini", 403);
  return t;
}

export async function setStaffActive(q: Db, by: Staff, id: string, active: boolean) {
  if (id === by.id) throw new UserError("Tidak bisa menonaktifkan akun sendiri");
  const t = await target(q, by, id);
  await q.query(`update staff set active = $2 where id = $1`, [id, active]);
  await audit(q, actor(by), active ? "staff_enabled" : "staff_disabled", { type: "staff", id }, { username: t.username });
}

export async function resetStaffPassword(q: Db, by: Staff, id: string, password: string) {
  const t = await target(q, by, id);
  checkPassword(password);
  await q.query(`update staff set password_hash = $2 where id = $1`, [id, await hashSecret(password)]);
  await audit(q, actor(by), "staff_password_reset", { type: "staff", id }, { username: t.username });
}

export async function changeOwnPassword(q: Db, me: Staff, current: string, next: string) {
  const row = await one<{ password_hash: string }>(q, `select password_hash from staff where id = $1`, [me.id]);
  if (!row || !(await verifySecret(current, row.password_hash))) throw new UserError("Password lama salah");
  checkPassword(next);
  if (current === next) throw new UserError("Password baru harus beda");
  await q.query(`update staff set password_hash = $2 where id = $1`, [me.id, await hashSecret(next)]);
  await audit(q, actor(me), "staff_password_changed", { type: "staff", id: me.id });
}
