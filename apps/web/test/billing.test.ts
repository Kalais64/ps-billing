import { makeStationToken } from "@ps/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { cashierSell, cashierStop, createCustomerOrder, getOrderView, getSessionView, handlePaymentWebhook, markOrderPaid } from "@/server/billing";
import { createTestDb, one, type Db } from "@/server/db";
import { env } from "@/server/env";
import { signMockPayload } from "@/server/payments/mock";
import { authTv, pairTv, registerTv, tvState, verifyTvPin } from "@/server/tv";
import { adjustStock, createPurchaseOrder, receivePurchaseOrder, sellProduct } from "@/server/inventory";
import { buildReportPdf, monthSummary, previousPeriod, sendMonthlyReport } from "@/server/reports";
import { DEV_ACCOUNTS } from "@/server/seed";
import { hashSecret } from "@/server/crypto";

const T0 = new Date("2026-12-15T10:00:00Z");
const at = (min: number) => new Date(T0.getTime() + min * 60_000);

let db: Db;
let pkg60: string;
let pkg30: string;
let owner: { id: string; role: string };
let kasir: { id: string; role: string };

function mockWebhook(orderCode: string, amount: number, status = "paid") {
  const body = JSON.stringify({ order_code: orderCode, status, amount, ref: `mock-${orderCode}` });
  const h = new Headers({ "x-mock-signature": signMockPayload(body) });
  return { body, h };
}

async function payViaWebhook(code: string, now: Date) {
  const o = await getOrderView(db, code, now);
  const { body, h } = mockWebhook(code, o!.amount);
  return handlePaymentWebhook(db, "mock", body, h, now);
}

const token = (code: string, now: Date) => makeStationToken(env.qrSecret, code, now);

beforeEach(async () => {
  db = await createTestDb();
  pkg60 = (await one<{ id: string }>(db, `select id from packages where minutes = 60`))!.id;
  pkg30 = (await one<{ id: string }>(db, `select id from packages where minutes = 30`))!.id;
  owner = (await one<{ id: string; role: string }>(db, `select id, role from staff where username = 'owner'`))!;
  kasir = (await one<{ id: string; role: string }>(db, `select id, role from staff where username = 'kasir'`))!;
});

describe("alur pelanggan: scan QR -> bayar QRIS -> main -> perpanjang", () => {
  it("order baru menunggu bayar, lalu webhook memulai sesi", async () => {
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0);
    const o = await getOrderView(db, orderCode, T0);
    expect(o).toMatchObject({ status: "pending", kind: "start", amount: 15000, minutes: 60 });
    expect(o!.qrString).toContain("MOCKQRIS");

    const r = await payViaWebhook(orderCode, at(1));
    expect(r.status).toBe(200);
    expect(r.body.result).toBe("applied");

    const paid = await getOrderView(db, orderCode, at(1));
    const s = await getSessionView(db, paid!.sessionId!, at(1));
    expect(s).toMatchObject({ status: "active", remainingSec: 3600 });
  });

  it("webhook ganda tidak menambah waktu dua kali (idempotent)", async () => {
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0);
    await payViaWebhook(orderCode, T0);
    const again = await payViaWebhook(orderCode, T0);
    expect(again.body.result).toBe("already_paid");
    const s = await one<{ n: number }>(db, `select count(*)::int as n from sessions`);
    expect(s!.n).toBe(1);
  });

  it("perpanjang tanpa jeda: sisa waktu ditambah durasi paket", async () => {
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0);
    await payViaWebhook(orderCode, T0);
    const sessionId = (await getOrderView(db, orderCode, T0))!.sessionId!;

    // menit ke-55: pengingat 5 menit aktif, pelanggan perpanjang 30 menit dari HP (tanpa token TV)
    expect((await getSessionView(db, sessionId, at(55)))!.reminder).toBe(300);
    const ext = await createCustomerOrder(db, { stationCode: "PS-01", sessionId, packageId: pkg30 }, at(55));
    expect((await getOrderView(db, ext.orderCode, at(55)))!.kind).toBe("extend");
    await payViaWebhook(ext.orderCode, at(56));
    const s = await getSessionView(db, sessionId, at(56));
    expect(s!.remainingSec).toBe(34 * 60); // 60+30 dikurangi 56 menit
  });

  it("sesi otomatis selesai saat waktu habis dan TV terkunci lagi", async () => {
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg30 }, T0);
    await payViaWebhook(orderCode, T0);
    const sessionId = (await getOrderView(db, orderCode, T0))!.sessionId!;
    expect((await getSessionView(db, sessionId, at(31)))!.status).toBe("ended");
  });
});

describe("anti-fraud", () => {
  it("menolak order tanpa token QR TV atau token kadaluarsa", async () => {
    await expect(createCustomerOrder(db, { stationCode: "PS-01", packageId: pkg60 }, T0)).rejects.toThrow(/QR/);
    const old = token("PS-01", at(-20));
    await expect(createCustomerOrder(db, { stationCode: "PS-01", stationToken: old, packageId: pkg60 }, T0)).rejects.toThrow(/kadaluarsa/);
  });

  it("webhook dengan signature palsu ditolak & dicatat", async () => {
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0);
    const body = JSON.stringify({ order_code: orderCode, status: "paid", amount: 15000 });
    const r = await handlePaymentWebhook(db, "mock", body, new Headers({ "x-mock-signature": "deadbeef" }), T0);
    expect(r.status).toBe(401);
    expect((await getOrderView(db, orderCode, T0))!.status).toBe("pending");
    const ev = await one<{ verified: boolean }>(db, `select verified from payment_events`);
    expect(ev!.verified).toBe(false);
  });

  it("nominal tidak cocok -> tidak membuka TV, ditandai untuk ditinjau", async () => {
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0);
    const { body, h } = mockWebhook(orderCode, 1000);
    const r = await handlePaymentWebhook(db, "mock", body, h, T0);
    expect(r.body.result).toBe("needs_review");
    const o = await getOrderView(db, orderCode, T0);
    expect(o).toMatchObject({ status: "pending", needsReview: true, sessionId: null });
  });

  it("order kadaluarsa setelah 15 menit (+2 menit toleransi bayar telat) dan poin dikembalikan", async () => {
    await db.query(`insert into members (phone, points, pin_hash) values ('6281234567890', 100, $1)`, [await hashSecret("4321")]);
    const { orderCode } = await createCustomerOrder(
      db,
      { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60, phone: "081234567890", redeemPoints: 50, pin: "4321" },
      T0,
    );
    const o = await getOrderView(db, orderCode, T0);
    expect(o).toMatchObject({ amount: 10000, discount: 5000 });
    expect((await one<{ points: number }>(db, `select points from members`))!.points).toBe(50);
    // Masih dalam toleransi 2 menit setelah QRIS habis: belum dikadaluarsakan (uang telat masih bisa masuk).
    expect((await getOrderView(db, orderCode, at(16)))!.status).toBe("pending");
    expect((await getOrderView(db, orderCode, at(17.5)))!.status).toBe("expired");
    expect((await one<{ points: number }>(db, `select points from members`))!.points).toBe(100);
  });

  it("satu unit tidak bisa punya dua sesi aktif (constraint DB)", async () => {
    await cashierSell(db, kasir, { stationId: (await stationId("PS-01")), packageId: pkg60 }, T0);
    const sid = await stationId("PS-01");
    await expect(
      db.query(`insert into sessions (station_id, source, started_at, ends_at) values ($1,'cashier',$2,$3)`, [sid, T0, at(60)]),
    ).rejects.toThrow();
  });

  it("audit log tidak bisa diubah/dihapus", async () => {
    await cashierSell(db, kasir, { stationId: await stationId("PS-01"), packageId: pkg60 }, T0);
    await expect(db.query(`delete from audit_log`)).rejects.toThrow(/append-only/);
  });
});

describe("member & poin", () => {
  it("poin bertambah setelah bayar", async () => {
    const { orderCode } = await createCustomerOrder(
      db,
      { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60, phone: "0812 3456 7890", pin: "1234" },
      T0,
    );
    await payViaWebhook(orderCode, T0);
    const m = await one<{ points: number; total_minutes: number; total_spent: number }>(db, `select * from members`);
    expect(m).toMatchObject({ points: 15, total_minutes: 60, total_spent: 15000 });
  });
});

describe("kasir", () => {
  it("mulai tunai, tambah waktu, stop dengan alasan, semua tercatat", async () => {
    const sid = await stationId("PS-02");
    const r = await cashierSell(db, kasir, { stationId: sid, packageId: pkg60 }, T0);
    expect(r.result).toBe("applied");
    const r2 = await cashierSell(db, kasir, { stationId: sid, packageId: pkg30 }, at(10));
    expect(r2.result).toBe("applied");
    const sessionId = (r as { sessionId: string }).sessionId;
    expect((await getSessionView(db, sessionId, at(10)))!.remainingSec).toBe(80 * 60);
    await expect(cashierStop(db, kasir, sessionId, "", at(20))).rejects.toThrow(/Alasan/);
    await cashierStop(db, kasir, sessionId, "pelanggan selesai lebih awal", at(20));
    expect((await getSessionView(db, sessionId, at(20)))!.status).toBe("stopped");
    const actions = (await db.query<{ action: string }>(`select action from audit_log order by id`)).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["cashier_order", "session_started", "session_extended", "session_stopped"]));
  });

  it("kasir tidak boleh durasi custom, admin/owner boleh dengan alasan", async () => {
    const sid = await stationId("PS-03");
    await expect(cashierSell(db, kasir, { stationId: sid, customMinutes: 15, customPrice: 0, note: "x" }, T0)).rejects.toThrow(/admin/);
    await expect(cashierSell(db, owner, { stationId: sid, customMinutes: 15, customPrice: 0 }, T0)).rejects.toThrow(/Alasan/);
    const r = await cashierSell(db, owner, { stationId: sid, customMinutes: 15, customPrice: 0, note: "kompensasi TV error" }, T0);
    expect(r.result).toBe("applied");
  });

  it("QRIS start saat unit sudah dipakai -> needs_review, sesi lama tidak terganggu", async () => {
    const t = token("PS-01", T0);
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: t, packageId: pkg60 }, T0);
    // kasir keburu memulai sesi tunai di unit yang sama sebelum QRIS dibayar
    const cash = await cashierSell(db, kasir, { stationId: await stationId("PS-01"), packageId: pkg30 }, at(1));
    const r = await payViaWebhook(orderCode, at(2));
    expect(r.body.result).toBe("needs_review");
    const s = await getSessionView(db, (cash as { sessionId: string }).sessionId, at(2));
    expect(s!.remainingSec).toBe(29 * 60);
  });
});

describe("TV kiosk", () => {
  it("register -> pairing -> terkunci dengan QR -> terbuka setelah bayar -> pengingat", async () => {
    const reg = await registerTv(db, { deviceName: "TCL Meja 1" }, T0);
    const dev = await authTv(db, `Bearer ${reg.deviceToken}`);
    expect(await tvState(db, dev!, T0)).toMatchObject({ paired: false, locked: true, pairingCode: reg.pairingCode });

    await pairTv(db, owner, reg.pairingCode, await stationId("PS-01"), T0);
    const dev2 = await authTv(db, reg.deviceToken);
    const locked = await tvState(db, dev2!, T0);
    expect(locked).toMatchObject({ paired: true, locked: true, station: { code: "PS-01" }, pollAfterSec: 10 });
    const t = new URL(locked.qrUrl!).searchParams.get("t");

    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: t, packageId: pkg30 }, T0);
    // Ada pembayaran menunggu: TV bertanya lebih sering supaya cepat terbuka.
    expect((await tvState(db, dev2!, T0)).pollAfterSec).toBe(2);
    await payViaWebhook(orderCode, T0);
    expect(await tvState(db, dev2!, at(1))).toMatchObject({ locked: false, reminder: null, pollAfterSec: 15 });
    expect((await tvState(db, dev2!, at(29))).pollAfterSec).toBe(3);
    expect((await tvState(db, dev2!, at(21))).reminder).toBe(600);
    expect((await tvState(db, dev2!, at(25))).reminder).toBe(300);
    expect((await tvState(db, dev2!, at(29.5))).reminder).toBe(60);
    expect((await tvState(db, dev2!, at(31))).locked).toBe(true);
  });

  it("PIN admin: benar/salah tercatat, dibatasi 5 kali salah", async () => {
    const reg = await registerTv(db, {}, T0);
    const st = (await one<{ id: string }>(db, `select id from stations where code = 'PS-03'`))!;
    await pairTv(db, owner, reg.pairingCode, st.id, T0);
    const dev = (await authTv(db, reg.deviceToken))!;
    expect(await verifyTvPin(db, dev, DEV_ACCOUNTS.tvPin, T0)).toBe(true);
    for (let i = 0; i < 5; i++) expect(await verifyTvPin(db, dev, "0000", T0)).toBe(false);
    await expect(verifyTvPin(db, dev, DEV_ACCOUNTS.tvPin, T0)).rejects.toThrow(/Terlalu banyak/);
  });

  it("token TV palsu ditolak", async () => {
    expect(await authTv(db, "Bearer ngasal")).toBeNull();
  });
});

describe("stok & laporan", () => {
  it("PO diterima menambah stok, penjualan mengurangi, tidak bisa minus", async () => {
    const p = (await one<{ id: string; stock: number }>(db, `select id, stock from products where sku = 'SNK-001'`))!;
    const po = await createPurchaseOrder(db, owner, { items: [{ productId: p.id, qty: 10, unitCost: 6000 }] });
    await receivePurchaseOrder(db, owner, po, T0);
    await expect(receivePurchaseOrder(db, owner, po, T0)).rejects.toThrow();
    await sellProduct(db, kasir, p.id, 4, T0);
    expect((await one<{ stock: number }>(db, `select stock from products where id = $1`, [p.id]))!.stock).toBe(p.stock + 6);
    await expect(sellProduct(db, kasir, p.id, 999, T0)).rejects.toThrow(/Stok/);
    await expect(adjustStock(db, owner, p.id, -1, "", T0)).rejects.toThrow(/Alasan/);
  });

  it("ringkasan bulanan + PDF + email (mode mock)", async () => {
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0);
    await payViaWebhook(orderCode, T0);
    await cashierSell(db, kasir, { stationId: await stationId("PS-02"), packageId: pkg30 }, T0);
    const s = await monthSummary(db, "2026-12");
    expect(s.revenue).toMatchObject({ qris: 15000, cash: 8000, rental: 23000 });
    expect(s.sessions).toBe(2);
    const pdf = await buildReportPdf(s, "Test Cafe");
    expect(Buffer.from(pdf.slice(0, 4)).toString()).toBe("%PDF");
    expect(previousPeriod(new Date("2027-01-01T01:00:00Z"))).toBe("2026-12");
    expect((await sendMonthlyReport(db, "2026-12")).status).toBe("logged");
    // Mode mock tidak benar-benar mengirim, jadi tidak ditandai terkirim dan boleh dicoba lagi.
    expect((await sendMonthlyReport(db, "2026-12")).status).toBe("logged");
    expect((await one<{ sent_at: Date | null }>(db, `select sent_at from monthly_reports where period = '2026-12'`))!.sent_at).toBeNull();
  });
});

async function stationId(code: string) {
  return (await one<{ id: string }>(db, `select id from stations where code = $1`, [code]))!.id;
}

// markOrderPaid dipakai juga untuk order nol rupiah; pastikan tidak crash pada kode tak dikenal
it("markOrderPaid kode tak dikenal", async () => {
  expect((await markOrderPaid(db, { orderCode: "NOPE", actor: { type: "system" } })).result).toBe("not_found");
});
