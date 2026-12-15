// Uji jalan ujung ke ujung lewat HTTP terhadap server yang sedang jalan.
// Pakai: BASE=http://localhost:3100 node scripts/smoke.mjs
const BASE = process.env.BASE ?? "http://localhost:3100";
let cookie = "";
let pass = 0;
const fails = [];

function check(name, ok, extra = "") {
  if (ok) pass++;
  else fails.push(`${name} ${extra}`);
  console.log(`${ok ? "OK  " : "GAGAL"} ${name}${!ok && extra ? " -> " + extra : ""}`);
}

async function req(path, { method = "GET", body, headers = {}, auth = false } = {}) {
  const h = { ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (auth && cookie) h.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const sc = r.headers.getSetCookie?.() ?? [];
  for (const c of sc) if (c.startsWith("psb_staff=")) cookie = c.split(";")[0];
  const ct = r.headers.get("content-type") ?? "";
  const data = ct.includes("json") ? await r.json() : ct.includes("pdf") ? new Uint8Array(await r.arrayBuffer()) : await r.text();
  return { status: r.status, data, headers: r.headers };
}

const phone = "0812" + String(Date.now()).slice(-8);

// 1. Login staf
let r = await req("/api/admin/login", { method: "POST", body: { username: "owner", password: "owner12345" } });
check("login owner", r.status === 200 && !!cookie, JSON.stringify(r.data));
r = await req("/api/admin/login", { method: "POST", body: { username: "owner", password: "salah" } });
check("password salah ditolak", r.status === 401);

// 2. TV daftar & pairing
r = await req("/api/tv/register", { method: "POST", body: { deviceName: "Uji TV" } });
const tvToken = r.data.deviceToken;
check("TV daftar", r.status === 200 && !!tvToken);
const tv = () => req("/api/tv/state", { headers: { Authorization: `Bearer ${tvToken}` } });
r = await tv();
check("TV tampil kode pairing", r.data.paired === false && /^\d{6}$/.test(r.data.pairingCode ?? ""));
const pairing = r.data.pairingCode;
const board = await req("/api/admin/stations", { auth: true });
const st = board.data.items.find((i) => !i.session) ?? board.data.items[0];
r = await req("/api/admin/tv", { method: "POST", auth: true, body: { code: pairing, stationId: st.id } });
check("pasang TV ke " + st.code, r.status === 200, JSON.stringify(r.data));
r = await tv();
check("TV terkunci + QR unit", r.data.paired && r.data.locked && r.data.qrUrl?.includes(`/s/${st.code}?t=`));
check("TV dapat daftar paket", (r.data.packages ?? []).length > 0);
const qr = new URL(r.data.qrUrl);
const t = qr.searchParams.get("t");

// 3. Halaman unit
r = await req(`/s/${st.code}?t=${t}`);
check("halaman unit tampil", r.status === 200 && r.data.includes("Bayar pakai QRIS"));
const pkgId = (r.data.match(/\\?"id\\?":\\?"([0-9a-f-]{36})\\?"/) ?? [])[1];
check("paket terbaca dari halaman", !!pkgId);

// 4. Keamanan order
r = await req("/api/orders", { method: "POST", body: { stationCode: st.code, packageId: pkgId } });
check("order tanpa token QR ditolak", r.status >= 400);
r = await req("/api/orders", { method: "POST", body: { stationCode: st.code, t: "000000", packageId: pkgId } });
check("token QR palsu ditolak", r.status >= 400);

// 5. Order & bayar
r = await req("/api/orders", { method: "POST", body: { stationCode: st.code, t, packageId: pkgId, phone } });
check("nomor baru tanpa PIN poin ditolak", r.status === 400 && /PIN/.test(r.data.error ?? ""), JSON.stringify(r.data));
r = await req("/api/orders", { method: "POST", body: { stationCode: st.code, t, packageId: pkgId, phone, pin: "2580" } });
const code = r.data.orderCode;
check("order dibuat", r.status === 200 && !!code, JSON.stringify(r.data));
r = await req(`/o/${code}`);
check("halaman bayar tampil", r.status === 200);
r = await req(`/api/orders/${code}`);
check("status awal menunggu", r.data.status === "pending" && !!r.data.qrString);
r = await req(`/api/dev/mock-pay/${code}`, { method: "POST" });
check("simulasi bayar", r.status === 200, JSON.stringify(r.data));
r = await req(`/api/dev/mock-pay/${code}`, { method: "POST" });
check("bayar ulang tidak dobel", r.status === 200);
r = await req(`/api/orders/${code}`);
const sid = r.data.sessionId;
check("order lunas + sesi mulai", r.data.status === "paid" && !!sid);
r = await tv();
check("TV terbuka setelah lunas", r.data.locked === false && r.data.session?.id === sid);

// 6. Timer & tambah waktu
r = await req(`/play/${sid}`);
check("halaman timer tampil", r.status === 200);
const before = (await req(`/api/sessions/${sid}`)).data.endsAt;
r = await req("/api/orders", { method: "POST", body: { stationCode: st.code, sessionId: sid, packageId: pkgId, phone } });
check("order tambah waktu", r.status === 200, JSON.stringify(r.data));
await req(`/api/dev/mock-pay/${r.data.orderCode}`, { method: "POST" });
const after = (await req(`/api/sessions/${sid}`)).data.endsAt;
check("waktu bertambah tanpa jeda", new Date(after) > new Date(before), `${before} -> ${after}`);

// 7. Poin
const t2 = new URL((await tv()).data.qrUrl ?? qr.href).searchParams.get("t") ?? t;
r = await req(`/api/members/points?phone=${phone}&station=${st.code}&sessionId=${sid}&t=${t2}`);
check("poin member bertambah", r.data.points > 0, JSON.stringify(r.data));
check("member punya PIN poin", r.data.hasPin === true, JSON.stringify(r.data));
r = await req("/api/orders", { method: "POST", body: { stationCode: st.code, sessionId: sid, packageId: pkgId, phone, redeemPoints: 5, pin: "0000" } });
check("tukar poin dengan PIN salah ditolak", r.status === 403, JSON.stringify(r.data));
r = await req("/api/orders", { method: "POST", body: { stationCode: st.code, sessionId: sid, packageId: pkgId, phone, redeemPoints: 5, pin: "2580" } });
check("tukar poin dengan PIN benar", r.status === 200 && !!r.data.orderCode, JSON.stringify(r.data));

// 8. Halaman admin
for (const p of ["/admin", "/admin/transaksi", "/admin/paket", "/admin/member", "/admin/tv", "/admin/stok", "/admin/laporan", "/admin/audit", "/admin/pengaturan", "/admin/staf"]) {
  r = await req(p, { auth: true });
  check(`halaman ${p}`, r.status === 200 && !r.data.includes("Terjadi kesalahan"), String(r.status));
}
for (const p of ["/", "/tv", "/admin/login"]) {
  r = await req(p);
  check(`halaman publik ${p}`, r.status === 200 && !r.data.includes("Terjadi kesalahan"), String(r.status));
}
r = await req("/admin/transaksi");
check("admin tanpa login dialihkan", r.status === 307 || r.status === 302 || r.status === 303, String(r.status));
const period = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
r = await req(`/api/admin/report-pdf?p=${period}`, { auth: true });
check("unduh PDF laporan", r.status === 200 && r.data instanceof Uint8Array && String.fromCharCode(...r.data.slice(0, 4)) === "%PDF");
r = await req(`/admin/audit`, { auth: true });
check("audit mencatat order & TV", r.data.includes("order created") && r.data.includes("tv paired"));

// 8b. Kasir: halaman kasir terbuka, halaman admin tertutup
cookie = "";
r = await req("/api/admin/login", { method: "POST", body: { username: "kasir", password: "kasir12345" } });
check("login kasir", r.status === 200 && !!cookie, JSON.stringify(r.data));
for (const p of ["/admin", "/admin/transaksi", "/admin/member", "/admin/stok", "/admin/staf"]) {
  r = await req(p, { auth: true });
  check(`kasir buka ${p}`, r.status === 200 && !r.data.includes("Terjadi kesalahan"), String(r.status));
}
r = await req("/admin/pengaturan", { auth: true });
check("kasir tidak bisa buka pengaturan", r.status !== 200 || !r.data.includes("PIN admin TV"), String(r.status));

// 9. Tema
r = await req("/tema?pilih=c&ke=/");
const tc = (r.headers.getSetCookie?.() ?? []).find((c) => c.startsWith("ui_theme="))?.split(";")[0];
r = await fetch(BASE + "/", { headers: { Cookie: tc ?? "" } }).then((x) => x.text());
check("tema C bisa dipratinjau", r.includes('data-theme="c"'));
r = await fetch(BASE + "/").then((x) => x.text());
check("tema bawaan A", r.includes('data-theme="a"'));

console.log(`\n${pass} lulus, ${fails.length} gagal`);
if (fails.length) {
  console.log(fails.join("\n"));
  process.exit(1);
}
