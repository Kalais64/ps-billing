// Uji E2E alur bayar QRIS lewat jalur Midtrans (pakai simulator lokal scripts/midtrans-sim.mjs),
// plus TV Agent tiruan (daftar, pairing, kunci/buka, pengingat 10/5/1, PIN admin) dan sesi tunai kasir.
// Biasanya dijalankan lewat: node scripts/e2e-run.mjs   (menyalakan simulator + server sendiri)
// Manual: BASE=http://localhost:3100 SIM=http://127.0.0.1:3901 node scripts/e2e.mjs
const BASE = process.env.BASE ?? "http://localhost:3100";
const SIM = process.env.SIM ?? "http://127.0.0.1:3901";
const QUICK = process.env.E2E_QUICK === "1"; // lewati uji tunggu 1 menit (kunci tepat waktu)

let cookie = "";
let pass = 0;
const fails = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function check(name, ok, extra = "") {
  if (ok) pass++;
  else fails.push(`${name} ${extra}`);
  console.log(`${ok ? "OK  " : "GAGAL"} ${name}${!ok && extra ? " -> " + extra : ""}`);
}

async function req(path, { method = "GET", body, headers = {}, auth = false, base = BASE } = {}) {
  const h = { ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (auth && cookie) h.Cookie = cookie;
  if (auth && method !== "GET") h.Origin = BASE;
  const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  for (const c of r.headers.getSetCookie?.() ?? []) if (c.startsWith("psb_staff=")) cookie = c.split(";")[0];
  const ct = r.headers.get("content-type") ?? "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  return { status: r.status, data };
}
const sim = (path, body) => req(path, { method: "POST", body: body ?? {}, base: SIM });
const simTx = (code) => req(`/_sim/tx/${code}`, { base: SIM });

async function until(fn, ok, { timeoutMs = 25_000, everyMs = 1_500 } = {}) {
  const end = Date.now() + timeoutMs;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (ok(last)) return last;
    await sleep(everyMs);
  }
  return last;
}

const phone = "0813" + String(Date.now()).slice(-8);
const PIN = "1357";

// ------------------------------------------------------------ 0. Server memakai Midtrans
let r = await req("/api/version");
check("server hidup", r.status === 200, JSON.stringify(r.data));

// ------------------------------------------------------------ 1. Staf + TV Agent tiruan
r = await req("/api/admin/login", { method: "POST", body: { username: "owner", password: "owner12345" } });
check("login owner", r.status === 200 && !!cookie);

r = await req("/api/tv/register", { method: "POST", body: { deviceName: "TV E2E" } });
const tvToken = r.data.deviceToken;
check("TV Agent daftar", r.status === 200 && !!tvToken);
const tv = () => req("/api/tv/state", { headers: { Authorization: `Bearer ${tvToken}`, "X-App-Version": "e2e" } });
r = await tv();
check("TV belum dipasang: tampil kode pairing", r.data.paired === false && /^\d{6}$/.test(r.data.pairingCode ?? ""));
const board = await req("/api/admin/stations", { auth: true });
const free = board.data.items.filter((i) => !i.session && i.active !== false);
check("ada unit kosong untuk uji", free.length >= 1, String(free.length));
const st = free[0];
r = await req("/api/admin/tv", { method: "POST", auth: true, body: { code: r.data.pairingCode, stationId: st.id } });
check("pairing kode TV ke unit " + st.code, r.status === 200, JSON.stringify(r.data));
r = await tv();
check("TV terkunci + QR unit", r.data.paired && r.data.locked === true && r.data.qrUrl?.includes(`/s/${st.code}?t=`));
check("TV terkunci tanya tiap 10 dtk (hemat kuota)", r.data.pollAfterSec === 10, String(r.data.pollAfterSec));

// PIN admin TV
r = await req("/api/tv/pin", { method: "POST", headers: { Authorization: `Bearer ${tvToken}` }, body: { pin: "000000" } });
check("PIN admin TV salah ditolak", r.status === 200 && r.data.ok === false, JSON.stringify(r.data));
r = await req("/api/tv/pin", { method: "POST", headers: { Authorization: `Bearer ${tvToken}` }, body: { pin: "246810" } });
check("PIN admin TV benar diterima", r.status === 200 && r.data.ok === true, JSON.stringify(r.data));
r = await req("/api/tv/pin", { method: "POST", body: { pin: "246810" } });
check("PIN admin tanpa token TV ditolak", r.status === 401);

// ------------------------------------------------------------ 2. Order QRIS lewat Midtrans
const t = new URL((await tv()).data.qrUrl).searchParams.get("t");
r = await req(`/s/${st.code}?t=${t}`);
const pkgId = (r.data.match(/\\?"id\\?":\\?"([0-9a-f-]{36})\\?"/) ?? [])[1];
check("halaman unit + paket", r.status === 200 && !!pkgId);

const order = async (extra = {}) =>
  req("/api/orders", { method: "POST", body: { stationCode: st.code, t, packageId: pkgId, phone, pin: PIN, ...extra } });

r = await order();
const c1 = r.data.orderCode;
check("order dibuat", r.status === 200 && !!c1, JSON.stringify(r.data));
r = await req(`/api/orders/${c1}`);
const amount1 = r.data.amount;
check("order menunggu + QRIS dari Midtrans", r.data.status === "pending" && r.data.qrString?.startsWith("000201"), JSON.stringify(r.data).slice(0, 200));
r = await simTx(c1);
check("transaksi tercatat di Midtrans dengan nominal sama", r.status === 200 && r.data.amount === amount1, JSON.stringify(r.data).slice(0, 200));
check("batas waktu QRIS dikirim ke Midtrans", r.data.expiry?.unit === "minute" && Number(r.data.expiry?.expiry_duration) > 0);
r = await tv();
check("TV tanya cepat (2 dtk) saat ada bayar menunggu", r.data.pollAfterSec === 2, String(r.data.pollAfterSec));

// Notifikasi palsu (dikirim langsung, bukan dari Midtrans)
r = await req("/api/payments/webhook/midtrans", {
  method: "POST",
  body: { order_id: c1, status_code: "200", gross_amount: `${amount1}.00`, transaction_status: "settlement", signature_key: "a".repeat(128) },
});
check("notifikasi bertanda tangan palsu ditolak (401)", r.status === 401, JSON.stringify(r.data));
r = await req(`/api/orders/${c1}`);
check("notifikasi palsu tidak melunasi", r.data.status === "pending" && r.data.provider === "midtrans", r.data.status);

// Notifikasi asli + dobel
r = await sim(`/_sim/pay/${c1}`, { times: 2 });
const n = r.data.notifications ?? [];
check("notifikasi asli diterima", n[0]?.status === 200, JSON.stringify(n[0]));
check("notifikasi kedua tidak dobel", n[1]?.status === 200 && ["already_paid"].includes(n[1]?.data?.result), JSON.stringify(n[1]));
r = await req(`/api/orders/${c1}`);
const sid = r.data.sessionId;
check("order lunas + sesi mulai", r.data.status === "paid" && !!sid, JSON.stringify(r.data).slice(0, 200));
r = await tv();
check("TV terbuka setelah lunas", r.data.locked === false && r.data.session?.id === sid);
check("TV main tanya tiap 15 dtk", r.data.pollAfterSec === 15, String(r.data.pollAfterSec));
const end1 = (await req(`/api/sessions/${sid}`)).data.endsAt;

// ------------------------------------------------------------ 3. Perpanjang, webhook hilang -> rekonsiliasi
r = await order({ sessionId: sid });
const c2 = r.data.orderCode;
check("order perpanjang dibuat", r.status === 200 && !!c2, JSON.stringify(r.data));
await sim(`/_sim/pay/${c2}`, { notify: false });
r = await until(() => req(`/api/orders/${c2}`), (x) => x.data.status === "paid");
check("webhook hilang: lunas lewat cek status (rekonsiliasi)", r.data.status === "paid", JSON.stringify(r.data).slice(0, 200));
const end2 = (await req(`/api/sessions/${sid}`)).data.endsAt;
check("waktu bertambah tanpa jeda", new Date(end2) > new Date(end1), `${end1} -> ${end2}`);

// ------------------------------------------------------------ 4. Nominal tidak cocok -> ditahan
r = await order({ sessionId: sid });
const c3 = r.data.orderCode;
await sim(`/_sim/pay/${c3}`, { paidAmount: 1000 });
r = await req(`/api/orders/${c3}`);
check("nominal beda tidak menambah waktu", r.data.status !== "paid" || r.data.needsReview === true, JSON.stringify(r.data).slice(0, 200));
const end3 = (await req(`/api/sessions/${sid}`)).data.endsAt;
check("sisa waktu tetap", end3 === end2, `${end2} -> ${end3}`);

// ------------------------------------------------------------ 5. QRIS kadaluarsa
r = await order({ sessionId: sid });
const c4 = r.data.orderCode;
r = await sim(`/_sim/expire/${c4}`);
check("notifikasi kadaluarsa diterima", r.data.notifications?.[0]?.status === 200, JSON.stringify(r.data));
r = await req(`/api/orders/${c4}`);
check("order kadaluarsa jadi batal", ["cancelled", "expired"].includes(r.data.status), r.data.status);

// ------------------------------------------------------------ 6. Midtrans gangguan
await sim("/_sim/down", { on: true });
r = await order({ sessionId: sid });
check("Midtrans gangguan: pelanggan diberi tahu bayar di kasir", r.status === 502 && /kasir/i.test(r.data.error ?? ""), JSON.stringify(r.data));
await sim("/_sim/down", { on: false });

// ------------------------------------------------------------ 7. Kasir hentikan sesi -> TV terkunci
r = await req("/api/admin/stop", { method: "POST", auth: true, body: { sessionId: sid, reason: "uji E2E" } });
check("kasir hentikan sesi", r.status === 200, JSON.stringify(r.data));
r = await tv();
check("TV terkunci lagi", r.data.locked === true && !r.data.session);

// ------------------------------------------------------------ 8. Sesi tunai kasir
r = await req("/api/admin/sell", { method: "POST", auth: true, body: { stationId: st.id, packageId: pkgId, clientKey: crypto.randomUUID() } });
check("kasir jual tunai", r.status === 200 && r.data.result === "applied", JSON.stringify(r.data));
const cashSid = r.data.sessionId;
r = await tv();
check("TV terbuka dari sesi tunai", r.data.locked === false && r.data.session?.id === cashSid);
await req("/api/admin/stop", { method: "POST", auth: true, body: { sessionId: cashSid, reason: "uji E2E" } });

// ------------------------------------------------------------ 9. Pengingat 1 menit + kunci tepat waktu
r = await req("/api/admin/sell", {
  method: "POST",
  auth: true,
  body: { stationId: st.id, customMinutes: 1, customPrice: 0, note: "uji pengingat", clientKey: crypto.randomUUID() },
});
check("owner buka sesi 1 menit", r.status === 200 && r.data.result === "applied", JSON.stringify(r.data));
r = await tv();
check("TV pengingat 1 menit + QR perpanjang", r.data.reminder === 60 && !!r.data.qrUrl, JSON.stringify({ reminder: r.data.reminder }));
check("TV tanya cepat (<= 3 dtk) menjelang habis", r.data.pollAfterSec <= 3, String(r.data.pollAfterSec));
if (!QUICK) {
  r = await until(tv, (x) => x.data.locked === true, { timeoutMs: 80_000, everyMs: 3_000 });
  check("TV terkunci sendiri saat waktu habis", r.data.locked === true);
}

console.log(`\n${pass} lulus, ${fails.length} gagal`);
if (fails.length) {
  console.log(fails.join("\n"));
  process.exit(1);
}
