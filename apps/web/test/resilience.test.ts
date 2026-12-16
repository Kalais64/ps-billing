/**
 * Uji "WiFi lemot / putus": kirim ulang, webhook ganda/terbalik/hilang, TV offline,
 * timer tetap jalan di server walau HP & TV tidak bertanya.
 */
import { makeStationToken } from "@ps/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cashierSell,
  createCustomerOrder,
  getOrderView,
  getSessionView,
  handlePaymentWebhook,
  resetReconcileThrottle,
} from "@/server/billing";
import { createTestDb, one, type Db } from "@/server/db";
import { env } from "@/server/env";
import { signMockPayload } from "@/server/payments/mock";
import { midtransProvider } from "@/server/payments/midtrans";
import type { PaymentProvider, StatusResult } from "@/server/payments/types";
import { pairTv, registerTv, tvState, authTv } from "@/server/tv";
import { login } from "@/server/auth";

const T0 = new Date("2026-12-15T10:00:00Z");
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const token = (code: string, now: Date) => makeStationToken(env.qrSecret, code, now);
const KEY = "11111111-2222-4333-8444-555555555555";

let db: Db;
let pkg60: string;
let pkg30: string;
let kasir: { id: string; role: string };
let owner: { id: string; role: string };

beforeEach(async () => {
  db = await createTestDb();
  resetReconcileThrottle();
  pkg60 = (await one<{ id: string }>(db, `select id from packages where minutes = 60`))!.id;
  pkg30 = (await one<{ id: string }>(db, `select id from packages where minutes = 30`))!.id;
  kasir = (await one<{ id: string; role: string }>(db, `select id, role from staff where username = 'kasir'`))!;
  owner = (await one<{ id: string; role: string }>(db, `select id, role from staff where username = 'owner'`))!;
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.MIDTRANS_SERVER_KEY;
});

async function stationId(code: string) {
  return (await one<{ id: string }>(db, `select id from stations where code = $1`, [code]))!.id;
}

function mockWebhook(orderCode: string, amount: number, status = "paid") {
  const body = JSON.stringify({ order_code: orderCode, status, amount, ref: `mock-${orderCode}` });
  return { body, h: new Headers({ "x-mock-signature": signMockPayload(body) }) };
}

async function pay(code: string, now: Date, status = "paid") {
  const o = await getOrderView(db, code, now);
  const { body, h } = mockWebhook(code, o!.amount, status);
  return handlePaymentWebhook(db, "mock", body, h, now);
}

async function pendingCount(code = "PS-01") {
  return (await one<{ n: number }>(
    db,
    `select count(*)::int as n from orders o join stations s on s.id = o.station_id where s.code = $1 and o.status = 'pending'`,
    [code],
  ))!.n;
}

async function pairedTv(code: string, now: Date) {
  const reg = await registerTv(db, { deviceName: "TV uji" }, now);
  await pairTv(db, owner, reg.pairingCode, await stationId(code), now);
  const dev = (await authTv(db, `Bearer ${reg.deviceToken}`))!;
  await tvState(db, dev, now); // TV bertanya = online
  return dev;
}

describe("HP kirim ulang saat sinyal putus (idempotent)", () => {
  it("tekan Bayar dua kali dengan kunci yang sama -> satu order, satu QRIS", async () => {
    const input = { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60, clientKey: KEY };
    const a = await createCustomerOrder(db, input, T0);
    const b = await createCustomerOrder(db, input, at(0.5));
    expect(b.orderCode).toBe(a.orderCode);
    expect(await pendingCount()).toBe(1);
  });

  it("dua kiriman bersamaan dengan kunci yang sama tetap satu order", async () => {
    const input = { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60, clientKey: KEY };
    const [a, b] = await Promise.all([createCustomerOrder(db, input, T0), createCustomerOrder(db, input, T0)]);
    expect(a.orderCode).toBe(b.orderCode);
    expect(await pendingCount()).toBe(1);
  });

  it("kirim ulang setelah sudah lunas mengembalikan order yang sama (tidak bayar dua kali)", async () => {
    const input = { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60, clientKey: KEY };
    const a = await createCustomerOrder(db, input, T0);
    await pay(a.orderCode, at(1));
    const b = await createCustomerOrder(db, { ...input, stationToken: token("PS-01", at(2)) }, at(2));
    expect(b.orderCode).toBe(a.orderCode);
    expect((await getOrderView(db, b.orderCode, at(2)))!.status).toBe("paid");
  });

  it("kunci berbeda = order baru (pelanggan memang bayar lagi)", async () => {
    const t = token("PS-01", T0);
    const a = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: t, packageId: pkg60, clientKey: KEY }, T0);
    const b = await createCustomerOrder(
      db,
      { stationCode: "PS-01", stationToken: t, packageId: pkg60, clientKey: "99999999-2222-4333-8444-555555555555" },
      T0,
    );
    expect(b.orderCode).not.toBe(a.orderCode);
  });

  it("kasir: tombol Terima tunai terkirim dua kali -> waktu ditambah sekali", async () => {
    const st = await stationId("PS-01");
    const a = await cashierSell(db, kasir, { stationId: st, packageId: pkg60, clientKey: KEY }, T0);
    const b = await cashierSell(db, kasir, { stationId: st, packageId: pkg60, clientKey: KEY }, at(0.2));
    expect(b.orderCode).toBe(a.orderCode);
    expect(b.result).toBe("already_paid");
    const s = await getSessionView(db, (a as { sessionId: string }).sessionId, at(1));
    expect(s!.remainingSec).toBe(59 * 60);
    expect((await one<{ n: number }>(db, `select count(*)::int as n from orders where method = 'cash'`))!.n).toBe(1);
  });
});

describe("notifikasi pembayaran ganda / terbalik / telat", () => {
  async function newOrder(now = T0) {
    return (await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", now), packageId: pkg60 }, now)).orderCode;
  }

  it("webhook lunas datang dua kali bersamaan -> satu sesi, waktu tidak dobel", async () => {
    const code = await newOrder();
    const o = await getOrderView(db, code, T0);
    const w = mockWebhook(code, o!.amount);
    const [r1, r2] = await Promise.all([
      handlePaymentWebhook(db, "mock", w.body, w.h, at(1)),
      handlePaymentWebhook(db, "mock", w.body, w.h, at(1)),
    ]);
    expect([r1.body.result, r2.body.result].sort()).toEqual(["already_paid", "applied"]);
    expect((await one<{ n: number }>(db, `select count(*)::int as n from sessions`))!.n).toBe(1);
  });

  it("notifikasi 'kadaluarsa' datang SETELAH 'lunas' -> tetap lunas, TV tetap terbuka", async () => {
    const code = await newOrder();
    await pay(code, at(1));
    await pay(code, at(1.1), "expired");
    const o = await getOrderView(db, code, at(2));
    expect(o!.status).toBe("paid");
    expect((await getSessionView(db, o!.sessionId!, at(2)))!.status).toBe("active");
  });

  it("bayar di detik terakhir, notifikasi telat 1 menit -> tetap memulai sesi (toleransi 2 menit)", async () => {
    const code = await newOrder();
    const r = await pay(code, at(16));
    expect(r.body.result).toBe("applied");
    expect((await getOrderView(db, code, at(16)))!.needsReview).toBe(false);
  });

  it("uang masuk jauh setelah kadaluarsa -> tercatat lunas tapi ditandai untuk kasir (tidak hilang)", async () => {
    const code = await newOrder();
    await getOrderView(db, code, at(20)); // kadaluarsa
    const r = await pay(code, at(21));
    expect(r.body.result).toBe("needs_review");
    expect((await getOrderView(db, code, at(21)))).toMatchObject({ status: "paid", needsReview: true });
  });

  it("gateway bilang 'gagal' lalu ternyata 'lunas' -> ditandai untuk kasir, tidak diam-diam hilang", async () => {
    const code = await newOrder();
    await pay(code, at(1), "failed");
    const r = await pay(code, at(2));
    expect(r.body.result).toBe("needs_review");
  });
});

describe("webhook hilang: server menanyakan langsung ke gateway (rekonsiliasi)", () => {
  function fakeGateway(result: () => Promise<StatusResult>): PaymentProvider {
    return {
      name: "mock",
      createQrisCharge: async ({ orderCode, amount }) => ({ providerRef: `x-${orderCode}`, qrString: `Q|${orderCode}|${amount}` }),
      parseWebhook: async () => ({ verified: false, orderCode: null, status: "unknown", providerRef: null, grossAmount: null, eventType: "x", payload: {} }),
      checkStatus: () => result(),
    };
  }

  it("HP bertanya status, gateway bilang lunas -> sesi mulai walau webhook tidak pernah datang", async () => {
    const code = (await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0)).orderCode;
    const gw = fakeGateway(async () => ({ status: "paid", grossAmount: 15000, providerRef: "trx-1" }));
    const o = await getOrderView(db, code, at(1), { reconcile: true, provider: gw });
    expect(o!.status).toBe("paid");
    expect((await getSessionView(db, o!.sessionId!, at(1)))!.remainingSec).toBe(3600);
  });

  it("gateway tidak terjangkau (timeout) -> order tetap menunggu, tidak rusak", async () => {
    const code = (await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0)).orderCode;
    const gw = fakeGateway(async () => {
      throw new Error("timeout");
    });
    expect((await getOrderView(db, code, at(1), { reconcile: true, provider: gw }))!.status).toBe("pending");
  });

  it("tidak membanjiri gateway: paling sering tiap 8 detik per order", async () => {
    const code = (await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0)).orderCode;
    let calls = 0;
    const gw = fakeGateway(async () => {
      calls++;
      return { status: "pending", grossAmount: null, providerRef: null };
    });
    for (const sec of [10, 12, 14, 16, 19]) await getOrderView(db, code, new Date(T0.getTime() + sec * 1000), { reconcile: true, provider: gw });
    expect(calls).toBe(2); // detik 10 dan 19
  });

  it("nominal dari gateway beda -> tidak membuka TV, ditandai untuk kasir", async () => {
    const code = (await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0)).orderCode;
    const gw = fakeGateway(async () => ({ status: "paid", grossAmount: 1000, providerRef: "trx-1" }));
    const o = await getOrderView(db, code, at(1), { reconcile: true, provider: gw });
    expect(o).toMatchObject({ status: "pending", needsReview: true });
  });

  it("HP pelanggan mati setelah bayar: TV yang bertanya ikut mengecek ke gateway (Midtrans) lalu terbuka", async () => {
    process.env.MIDTRANS_SERVER_KEY = "SB-Mid-server-uji-123";
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).endsWith("/v2/charge")) {
        return new Response(JSON.stringify({ status_code: "201", transaction_id: "trx-9", qr_string: "00020101QR" }));
      }
      return new Response(JSON.stringify({ transaction_status: "settlement", gross_amount: "15000.00", transaction_id: "trx-9" }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const dev = await pairedTv("PS-01", T0);
    await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0, midtransProvider);
    const st = await tvState(db, dev, at(0.5));
    expect(st.locked).toBe(false);
    expect(st.session!.remainingSec).toBe(3600);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/status"))).toBe(true);
  });

  it("webhook Midtrans masuk tapi cek status timeout -> ditolak (Midtrans kirim ulang), tidak diproses setengah", async () => {
    process.env.MIDTRANS_SERVER_KEY = "SB-Mid-server-uji-123";
    vi.stubGlobal("fetch", async (url: string) => {
      if (String(url).endsWith("/v2/charge")) return new Response(JSON.stringify({ transaction_id: "t", qr_string: "q" }));
      throw new DOMException("timeout", "TimeoutError");
    });
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, T0, midtransProvider);
    const { createHash } = await import("node:crypto");
    const p = { order_id: orderCode, status_code: "200", gross_amount: "15000.00", transaction_status: "settlement" };
    const sig = createHash("sha512").update(`${p.order_id}${p.status_code}${p.gross_amount}${process.env.MIDTRANS_SERVER_KEY}`).digest("hex");
    const r = await handlePaymentWebhook(db, "midtrans", JSON.stringify({ ...p, signature_key: sig }), new Headers(), at(1));
    expect(r.status).toBe(401);
    expect((await getOrderView(db, orderCode, at(1)))!.status).toBe("pending");
  });
});

describe("timer dihitung di server, bukan di HP/TV", () => {
  it("tidak ada yang bertanya selama main -> sesi tetap selesai tepat waktu", async () => {
    const st = await stationId("PS-01");
    const r = await cashierSell(db, kasir, { stationId: st, packageId: pkg30 }, T0);
    const sid = (r as { sessionId: string }).sessionId;
    expect((await getSessionView(db, sid, at(29)))!.remainingSec).toBe(60);
    expect((await getSessionView(db, sid, at(31)))!.status).toBe("ended");
  });

  it("TV baru online lagi setelah waktu habis -> langsung terkunci", async () => {
    const dev = await pairedTv("PS-01", T0);
    await cashierSell(db, kasir, { stationId: await stationId("PS-01"), packageId: pkg30 }, T0);
    expect((await tvState(db, dev, at(1))).locked).toBe(false);
    expect((await tvState(db, dev, at(45))).locked).toBe(true);
  });
});

describe("TV offline", () => {
  it("TV unit tidak bertanya > 45 detik -> HP tidak bisa bayar untuk MULAI (supaya tidak bayar tapi TV tetap terkunci)", async () => {
    await pairedTv("PS-01", T0);
    await expect(
      createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", at(2)), packageId: pkg60 }, at(2)),
    ).rejects.toThrow(/tidak tersambung/);
  });

  it("TV online -> bisa bayar; HP diberi tahu kalau TV putus setelah bayar", async () => {
    const dev = await pairedTv("PS-01", T0);
    const { orderCode } = await createCustomerOrder(db, { stationCode: "PS-01", stationToken: token("PS-01", T0), packageId: pkg60 }, at(0.2));
    await tvState(db, dev, at(0.3));
    await pay(orderCode, at(0.4));
    expect((await getOrderView(db, orderCode, at(0.5)))!.tv).toBe("online");
    expect((await getOrderView(db, orderCode, at(3)))!.tv).toBe("offline");
  });

  it("perpanjang tetap boleh walau TV offline (TV sudah terbuka & menghitung sendiri)", async () => {
    await pairedTv("PS-01", T0);
    const r = await cashierSell(db, kasir, { stationId: await stationId("PS-01"), packageId: pkg60 }, T0);
    const sid = (r as { sessionId: string }).sessionId;
    const ext = await createCustomerOrder(db, { stationCode: "PS-01", sessionId: sid, packageId: pkg30 }, at(5));
    expect(ext.orderCode).toMatch(/^PS/);
  });

  it("unit tanpa TV terpasang (dikelola kasir) tidak diblokir", async () => {
    const r = await createCustomerOrder(db, { stationCode: "PS-02", stationToken: token("PS-02", T0), packageId: pkg60 }, T0);
    expect(r.orderCode).toMatch(/^PS/);
  });
});

describe("batas percobaan", () => {
  it("login: 20 gagal dari satu IP (username berbeda-beda) -> IP itu diblokir sementara", async () => {
    for (let i = 0; i < 20; i++) await login(db, `tebak${i}`, "salah", "10.0.0.9");
    expect(await login(db, "owner", "owner12345", "10.0.0.9")).toBeNull();
    expect(await login(db, "owner", "owner12345", "10.0.0.10")).not.toBeNull();
  });

  it("pendaftaran TV tanpa login dibatasi 30 per jam", async () => {
    const now = new Date();
    for (let i = 0; i < 30; i++) await registerTv(db, { deviceName: `x${i}` }, now);
    await expect(registerTv(db, { deviceName: "spam" }, now)).rejects.toThrow(/Terlalu banyak/);
  });
});
