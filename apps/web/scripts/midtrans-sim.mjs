// Simulator lokal Midtrans Core API (QRIS) untuk uji E2E tanpa akun sandbox.
// Meniru: POST /v2/charge, GET /v2/:order/status, notifikasi HTTP bertanda tangan SHA512.
// Bentuk jawaban mengikuti contoh di docs.midtrans.com (QRIS charge 201, gross_amount "275000.00").
//
// Pakai: SIM_PORT=3901 SIM_SERVER_KEY=SB-Mid-server-xxx SIM_NOTIFY_URL=http://localhost:3100/api/payments/webhook/midtrans node scripts/midtrans-sim.mjs
//
// Kendali uji (bukan bagian Midtrans):
//   POST /_sim/pay/:order     {notify?: true, times?: 1, paidAmount?: number, badSignature?: false}
//   POST /_sim/expire/:order  {notify?: true}
//   POST /_sim/down           {on: true|false}   -> semua API menjawab 503 (gateway gangguan)
//   GET  /_sim/tx/:order
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.SIM_PORT ?? 3901);
const SERVER_KEY = process.env.SIM_SERVER_KEY ?? "SB-Mid-server-simulator-key";
const NOTIFY_URL = process.env.SIM_NOTIFY_URL ?? "http://localhost:3100/api/payments/webhook/midtrans";
const SELF = `http://127.0.0.1:${PORT}`;

/** @type {Map<string, any>} */
const txs = new Map();
let down = false;

const amountStr = (n) => `${Number(n).toFixed(2)}`;
const now = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const sign = (orderId, statusCode, gross, key = SERVER_KEY) =>
  createHash("sha512").update(`${orderId}${statusCode}${gross}${key}`).digest("hex");

const statusCodeOf = (st) => ({ pending: "201", settlement: "200", expire: "407", cancel: "200", deny: "202" })[st] ?? "201";

function view(tx) {
  const gross = amountStr(tx.paidAmount ?? tx.amount);
  const code = statusCodeOf(tx.status);
  return {
    status_code: code,
    status_message: tx.status === "settlement" ? "Success, transaction is found" : "Success, transaction is found",
    transaction_id: tx.id,
    order_id: tx.orderId,
    merchant_id: "G000000000",
    gross_amount: gross,
    currency: "IDR",
    payment_type: "qris",
    transaction_time: tx.createdAt,
    transaction_status: tx.status,
    fraud_status: "accept",
    acquirer: "gopay",
    ...(tx.settledAt ? { settlement_time: tx.settledAt } : {}),
    signature_key: sign(tx.orderId, code, gross),
  };
}

async function notify(tx, { badSignature = false } = {}) {
  const body = view(tx);
  if (badSignature) body.signature_key = sign(tx.orderId, body.status_code, body.gross_amount, "kunci-palsu");
  const url = tx.notifyUrl ?? NOTIFY_URL;
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const text = await r.text();
    let data = text;
    try {
      data = JSON.parse(text);
    } catch {
      /* biarkan teks */
    }
    return { status: r.status, data };
  } catch (e) {
    return { status: 0, data: String(e) };
  }
}

function send(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  let raw = "";
  for await (const c of req) raw += c;
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return null;
  }
}

const authOk = (req) => req.headers.authorization === "Basic " + Buffer.from(SERVER_KEY + ":").toString("base64");

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", SELF);
  const p = url.pathname;

  // ---------- kendali uji
  if (p === "/_sim/down" && req.method === "POST") {
    const b = (await readJson(req)) ?? {};
    down = !!b.on;
    return send(res, 200, { down });
  }
  let m = p.match(/^\/_sim\/(pay|expire|tx)\/(.+)$/);
  if (m) {
    const tx = txs.get(decodeURIComponent(m[2]));
    if (!tx) return send(res, 404, { error: "tx tidak ada" });
    if (m[1] === "tx") return send(res, 200, { ...tx, view: view(tx) });
    const b = (await readJson(req)) ?? {};
    if (m[1] === "pay") {
      tx.status = "settlement";
      tx.settledAt = now();
      if (typeof b.paidAmount === "number") tx.paidAmount = b.paidAmount;
    } else {
      tx.status = "expire";
    }
    const results = [];
    if (b.notify !== false) {
      for (let i = 0; i < (b.times ?? 1); i++) results.push(await notify(tx, { badSignature: !!b.badSignature }));
    }
    return send(res, 200, { status: tx.status, notifications: results });
  }

  // ---------- API Midtrans
  if (p.startsWith("/v2/")) {
    if (down) return send(res, 503, { status_code: "503", status_message: "Midtrans is under maintenance" });
    if (!authOk(req)) {
      return send(res, 401, { status_code: "401", status_message: "Unknown Merchant server_key/id", id: randomUUID() });
    }
  }

  if (p === "/v2/charge" && req.method === "POST") {
    const b = await readJson(req);
    const orderId = b?.transaction_details?.order_id;
    const gross = b?.transaction_details?.gross_amount;
    if (b?.payment_type !== "qris" || !orderId || !Number.isInteger(gross) || gross <= 0) {
      return send(res, 400, { status_code: "400", status_message: "One or more parameters in the payload is invalid." });
    }
    if (txs.has(orderId)) {
      return send(res, 406, {
        status_code: "406",
        status_message: "The request could not be completed due to a conflict with the current state of the target resource, please try again",
      });
    }
    const tx = {
      id: randomUUID(),
      orderId,
      amount: gross,
      status: "pending",
      createdAt: now(),
      expiry: b.custom_expiry ?? null,
      notifyUrl: req.headers["x-override-notification"] ?? null,
    };
    txs.set(orderId, tx);
    return send(res, 201, {
      status_code: "201",
      status_message: "QRIS transaction is created",
      transaction_id: tx.id,
      order_id: orderId,
      merchant_id: "G000000000",
      gross_amount: amountStr(gross),
      currency: "IDR",
      payment_type: "qris",
      transaction_time: tx.createdAt,
      transaction_status: "pending",
      fraud_status: "accept",
      acquirer: "gopay",
      qr_string: `00020101021226SIMULATOR5303360540${String(gross).length}${gross}5802ID|${orderId}`,
      actions: [
        { name: "generate-qr-code", method: "GET", url: `${SELF}/v2/qris/${tx.id}/qr-code` },
        { name: "generate-qr-code-v2", method: "GET", url: `${SELF}/v2/qris/${tx.id}/qr-code?qr_version=v2` },
      ],
    });
  }

  m = p.match(/^\/v2\/([^/]+)\/status$/);
  if (m && req.method === "GET") {
    const tx = txs.get(decodeURIComponent(m[1]));
    if (!tx) return send(res, 404, { status_code: "404", status_message: "Transaction doesn't exist." });
    return send(res, 200, view(tx));
  }

  send(res, 404, { status_code: "404", status_message: "not found" });
});

server.listen(PORT, "127.0.0.1", () => console.log(`simulator Midtrans di ${SELF}`));
