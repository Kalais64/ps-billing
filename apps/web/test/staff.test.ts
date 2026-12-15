import { beforeEach, describe, expect, it } from "vitest";
import { login, type Staff } from "@/server/auth";
import { createTestDb, one, type Db } from "@/server/db";
import { DEV_ACCOUNTS } from "@/server/seed";
import { changeOwnPassword, createStaff, resetStaffPassword, setStaffActive } from "@/server/staff";

let db: Db;
let owner: Staff;
let kasir: Staff;
const get = async (u: string) => (await one<Staff>(db, `select id, username, name, role from staff where username = $1`, [u]))!;

beforeEach(async () => {
  db = await createTestDb();
  owner = await get("owner");
  kasir = await get("kasir");
});

describe("kelola staf", () => {
  it("owner buat admin, admin buat kasir, kasir tidak bisa buat akun", async () => {
    await createStaff(db, owner, { username: "Rina.Admin", name: "Rina", role: "admin", password: "rahasia123" });
    const admin = await get("rina.admin");
    expect(admin.role).toBe("admin");
    await createStaff(db, admin, { username: "budi", name: "Budi", role: "cashier", password: "rahasia123" });
    await expect(createStaff(db, admin, { username: "x-admin", name: "X", role: "admin", password: "rahasia123" })).rejects.toThrow(/peran/);
    await expect(createStaff(db, owner, { username: "x-owner", name: "X", role: "owner", password: "rahasia123" })).rejects.toThrow(/peran/);
    await expect(createStaff(db, kasir, { username: "y", name: "Y", role: "cashier", password: "rahasia123" })).rejects.toThrow();
    await expect(createStaff(db, owner, { username: "budi", name: "B2", role: "cashier", password: "rahasia123" })).rejects.toThrow(/sudah dipakai/);
    await expect(createStaff(db, owner, { username: "pendek", name: "P", role: "cashier", password: "123" })).rejects.toThrow(/8 karakter/);
  });

  it("akun nonaktif tidak bisa login; tidak bisa menonaktifkan diri sendiri atau owner", async () => {
    await setStaffActive(db, owner, kasir.id, false);
    expect(await login(db, "kasir", DEV_ACCOUNTS.kasir.password, "t")).toBeNull();
    await setStaffActive(db, owner, kasir.id, true);
    expect(await login(db, "kasir", DEV_ACCOUNTS.kasir.password, "t")).not.toBeNull();
    await expect(setStaffActive(db, owner, owner.id, false)).rejects.toThrow(/sendiri/);
    await createStaff(db, owner, { username: "adm", name: "Adm", role: "admin", password: "rahasia123" });
    await expect(setStaffActive(db, await get("adm"), owner.id, false)).rejects.toThrow(/tidak boleh/);
  });

  it("reset & ganti password sendiri, tercatat di audit", async () => {
    await resetStaffPassword(db, owner, kasir.id, "baru-12345");
    expect(await login(db, "kasir", "baru-12345", "t")).not.toBeNull();
    await expect(changeOwnPassword(db, kasir, "salah", "lagi-12345")).rejects.toThrow(/lama salah/);
    await changeOwnPassword(db, kasir, "baru-12345", "lagi-12345");
    expect(await login(db, "kasir", "lagi-12345", "t")).not.toBeNull();
    const n = await one<{ n: number }>(db, `select count(*)::int as n from audit_log where action in ('staff_password_reset','staff_password_changed')`);
    expect(n!.n).toBe(2);
  });
});
