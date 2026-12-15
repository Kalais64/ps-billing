"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/components/ActionForm";
import { staffOrThrow } from "@/lib/adminApi";
import type { Role, Staff } from "@/server/auth";
import { resolveReview } from "@/server/billing";
import { getDb, type Db } from "@/server/db";
import { UserError } from "@/server/errors";
import { adjustStock, createPurchaseOrder, receivePurchaseOrder, saveProduct, sellProduct } from "@/server/inventory";
import * as m from "@/server/manage";
import { setMemberPin } from "@/server/memberPin";
import * as staffMod from "@/server/staff";
import { sendMonthlyReport } from "@/server/reports";
import { pairTv, revokeTv } from "@/server/tv";

/** Jalankan aksi admin: cek login & peran, ubah error jadi pesan, segarkan halaman. */
async function run(min: Role, path: string, fn: (db: Db, staff: Staff) => Promise<string>): Promise<ActionResult> {
  try {
    const staff = await staffOrThrow(min);
    const msg = await fn(await getDb(), staff);
    revalidatePath(path);
    return { ok: true, msg };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, msg: e.message };
    console.error(e);
    return { ok: false, msg: "Terjadi kesalahan. Coba lagi." };
  }
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const int = (fd: FormData, k: string) => {
  const v = str(fd, k).replace(/[.\s]/g, "");
  const n = Number(v);
  if (!v || !Number.isFinite(n)) throw new UserError("Angka tidak valid");
  return Math.round(n);
};

// ---------- Transaksi ----------
export async function resolveReviewAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/transaksi", async (db, s) => {
    await resolveReview(db, s, str(fd, "orderId"), str(fd, "note"));
    return "Ditandai selesai";
  });
}

// ---------- Paket ----------
export async function savePackageAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/paket", async (db, s) => {
    await m.savePackage(db, s, { id: str(fd, "id") || null, name: str(fd, "name"), minutes: int(fd, "minutes"), price: int(fd, "price") });
    return "Paket disimpan";
  });
}
export async function togglePackageAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/paket", async (db, s) => {
    const on = str(fd, "active") === "1";
    await m.setPackageActive(db, s, str(fd, "id"), on);
    return on ? "Paket diaktifkan" : "Paket dinonaktifkan";
  });
}

// ---------- Member ----------
export async function updateMemberAction(_: ActionResult, fd: FormData) {
  return run("cashier", "/admin/member", async (db, s) => {
    await m.updateMember(db, s, str(fd, "id"), str(fd, "name"));
    return "Nama disimpan";
  });
}
export async function adjustPointsAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/member", async (db, s) => {
    await m.adjustPoints(db, s, str(fd, "id"), int(fd, "delta"), str(fd, "reason"));
    return "Poin dikoreksi";
  });
}
/** Kasir membuat/mengganti PIN poin; member mengetik sendiri PIN-nya di kasir. */
export async function setMemberPinAction(_: ActionResult, fd: FormData) {
  return run("cashier", "/admin/member", async (db, s) => {
    await setMemberPin(db, { type: "staff", id: s.id }, str(fd, "id"), str(fd, "pin"));
    return "PIN poin disimpan";
  });
}

// ---------- TV & unit ----------
export async function pairTvAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/tv", async (db, s) => {
    const code = str(fd, "code").replace(/\D/g, "");
    if (code.length !== 6) throw new UserError("Kode pairing 6 angka, lihat di layar TV");
    await pairTv(db, s, code, str(fd, "stationId"));
    return "TV terpasang. Layar TV akan berubah dalam beberapa detik.";
  });
}
export async function revokeTvAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/tv", async (db, s) => {
    await revokeTv(db, s, str(fd, "id"));
    return "TV dilepas";
  });
}
export async function saveStationAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/tv", async (db, s) => {
    const id = str(fd, "id") || null;
    await m.saveStation(db, s, { id, code: str(fd, "code"), name: str(fd, "name") });
    return id ? "Unit disimpan" : "Unit ditambahkan";
  });
}
export async function setStationActiveAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/tv", async (db, s) => {
    const active = str(fd, "active") === "1";
    await m.setStationActive(db, s, str(fd, "id"), active);
    return active ? "Unit aktif lagi" : "Unit dinonaktifkan. TV tetap terkunci dan QR-nya tidak bisa dipakai pesan.";
  });
}

// ---------- Stok ----------
export async function saveProductAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/stok", async (db, s) => {
    await saveProduct(db, s, {
      id: str(fd, "id") || null,
      sku: str(fd, "sku"),
      name: str(fd, "name"),
      category: str(fd, "category") || "snack",
      unit: str(fd, "unit") || "pcs",
      price: int(fd, "price"),
      cost: str(fd, "cost") ? int(fd, "cost") : 0,
      minStock: str(fd, "minStock") ? int(fd, "minStock") : 0,
    });
    return "Barang disimpan";
  });
}
export async function sellProductAction(_: ActionResult, fd: FormData) {
  return run("cashier", "/admin/stok", async (db, s) => {
    await sellProduct(db, s, str(fd, "productId"), int(fd, "qty"));
    return "Penjualan dicatat";
  });
}
export async function adjustStockAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/stok", async (db, s) => {
    await adjustStock(db, s, str(fd, "productId"), int(fd, "delta"), str(fd, "note"));
    return "Stok disesuaikan";
  });
}
export async function saveSupplierAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/stok", async (db, s) => {
    await m.saveSupplier(db, s, { name: str(fd, "name"), phone: str(fd, "phone") });
    return "Supplier ditambahkan";
  });
}
export async function createPoAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/stok", async (db, s) => {
    const ids = fd.getAll("productId").map(String);
    const qtys = fd.getAll("qty").map((v) => Number(String(v).replace(/\D/g, "")) || 0);
    const costs = fd.getAll("unitCost").map((v) => Number(String(v).replace(/\D/g, "")) || 0);
    const items = ids.map((productId, i) => ({ productId, qty: qtys[i] ?? 0, unitCost: costs[i] ?? 0 })).filter((i) => i.productId && i.qty > 0);
    await createPurchaseOrder(db, s, { supplierId: str(fd, "supplierId") || null, note: str(fd, "note"), items });
    return "PO dibuat. Stok bertambah setelah barang diterima.";
  });
}
export async function receivePoAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/stok", async (db, s) => {
    await receivePurchaseOrder(db, s, str(fd, "id"));
    return "Barang diterima, stok bertambah";
  });
}
export async function cancelPoAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/stok", async (db, s) => {
    await m.cancelPurchaseOrder(db, s, str(fd, "id"));
    return "PO dibatalkan";
  });
}

// ---------- Laporan ----------
export async function sendReportAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/laporan", async (db, s) => {
    const period = str(fd, "period");
    if (!/^\d{4}-\d{2}$/.test(period)) throw new UserError("Periode tidak valid");
    const r = await sendMonthlyReport(db, period, { force: true, actorId: s.id });
    return r.status === "sent" ? "Laporan terkirim ke email owner" : "Laporan dibuat dan dicatat (mode uji, email tidak benar-benar dikirim)";
  });
}

// ---------- Pengaturan ----------
export async function saveCafeAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/pengaturan", async (db, s) => {
    await m.saveCafeSettings(db, s, { name: str(fd, "name"), ownerEmail: str(fd, "ownerEmail") });
    return "Disimpan";
  });
}
export async function saveLoyaltyAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/pengaturan", async (db, s) => {
    await m.saveLoyaltySettings(db, s, {
      earnRupiahPerPoint: int(fd, "earn"),
      pointValueRupiah: int(fd, "value"),
      maxRedeemRatio: int(fd, "maxPct") / 100,
    });
    return "Aturan poin disimpan";
  });
}
export async function setTvPinAction(_: ActionResult, fd: FormData) {
  return run("owner", "/admin/pengaturan", async (db, s) => {
    const pin = str(fd, "pin");
    if (pin !== str(fd, "pin2")) throw new UserError("PIN tidak sama");
    await m.setTvPin(db, s, pin);
    return "PIN TV diganti";
  });
}
export async function saveThemeAction(_: ActionResult, fd: FormData) {
  return run("admin", "/", async (db, s) => {
    await m.saveTheme(db, s, str(fd, "theme"));
    revalidatePath("/", "layout");
    return "Tampilan diganti untuk semua layar";
  });
}

// ---------- Staf & akun ----------
export async function createStaffAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/staf", async (db, s) => {
    await staffMod.createStaff(db, s, { username: str(fd, "username"), name: str(fd, "name"), role: str(fd, "role"), password: String(fd.get("password") ?? "") });
    return "Akun dibuat";
  });
}
export async function setStaffActiveAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/staf", async (db, s) => {
    const on = str(fd, "active") === "1";
    await staffMod.setStaffActive(db, s, str(fd, "id"), on);
    return on ? "Akun diaktifkan" : "Akun dinonaktifkan";
  });
}
export async function resetStaffPasswordAction(_: ActionResult, fd: FormData) {
  return run("admin", "/admin/staf", async (db, s) => {
    await staffMod.resetStaffPassword(db, s, str(fd, "id"), String(fd.get("password") ?? ""));
    return "Password diganti";
  });
}
export async function changeOwnPasswordAction(_: ActionResult, fd: FormData) {
  return run("cashier", "/admin/staf", async (db, s) => {
    await staffMod.changeOwnPassword(db, s, String(fd.get("current") ?? ""), String(fd.get("next") ?? ""));
    return "Password kamu sudah diganti";
  });
}
