// Menjalankan uji E2E lengkap di laptop/CI: simulator Midtrans + server Next (mode production, database PGlite baru)
// lalu scripts/e2e.mjs. Butuh `pnpm --filter web build` lebih dulu.
// Pakai: node scripts/e2e-run.mjs        (E2E_QUICK=1 untuk melewati uji tunggu 1 menit)
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..");
const APP_PORT = Number(process.env.E2E_APP_PORT ?? 3170);
const SIM_PORT = Number(process.env.E2E_SIM_PORT ?? 3971);
const BASE = `http://localhost:${APP_PORT}`;
const SIM = `http://127.0.0.1:${SIM_PORT}`;
const KEY = "SB-Mid-server-e2e-simulator-0001";

if (!existsSync(join(web, ".next", "BUILD_ID"))) {
  console.error("Build dulu: pnpm --filter web build");
  process.exit(2);
}

const dataDir = mkdtempSync(join(tmpdir(), "psb-e2e-"));
const kids = [];
const run = (cmd, args, env, tag) => {
  const p = spawn(cmd, args, { cwd: web, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  const log = (b) => process.env.E2E_VERBOSE && process.stdout.write(`[${tag}] ${b}`);
  p.stdout.on("data", log);
  p.stderr.on("data", (b) => process.stderr.write(`[${tag}] ${b}`));
  kids.push(p);
  return p;
};
const cleanup = () => {
  for (const k of kids) k.kill("SIGTERM");
  rmSync(dataDir, { recursive: true, force: true });
};
process.on("exit", cleanup);
process.on("SIGINT", () => process.exit(130));

run(process.execPath, ["scripts/midtrans-sim.mjs"], {
  SIM_PORT: String(SIM_PORT),
  SIM_SERVER_KEY: KEY,
  SIM_NOTIFY_URL: `${BASE}/api/payments/webhook/midtrans`,
}, "sim");

const nextBin = join(web, "node_modules", "next", "dist", "bin", "next");
run(process.execPath, [nextBin, "start", "-p", String(APP_PORT)], {
  NODE_ENV: "production",
  DEMO_MODE: "1",
  PGLITE_DIR: join(dataDir, "pglite"),
  APP_URL: BASE,
  PAYMENT_PROVIDER: "midtrans",
  MIDTRANS_SERVER_KEY: KEY,
  MIDTRANS_IS_PRODUCTION: "0",
  MIDTRANS_API_BASE: SIM,
  SESSION_SECRET: "e2e-session-secret-0123456789",
  QR_SECRET: "e2e-qr-secret-0123456789abcdef",
  CRON_SECRET: "e2e-cron-secret-0123456789",
  MOCK_WEBHOOK_SECRET: "e2e-mock-webhook-secret-0123",
  ALLOW_MOCK_PAY: "0",
  EMAIL_PROVIDER: "mock",
  DATABASE_URL: "",
}, "web");

// tunggu server siap
const deadline = Date.now() + 60_000;
for (;;) {
  try {
    const r = await fetch(`${BASE}/api/version`);
    if (r.ok) break;
  } catch {
    /* belum siap */
  }
  if (Date.now() > deadline) {
    console.error("server tidak menyala dalam 60 detik");
    process.exit(2);
  }
  await new Promise((r) => setTimeout(r, 500));
}

const e2e = spawn(process.execPath, ["scripts/e2e.mjs"], { cwd: web, env: { ...process.env, BASE, SIM }, stdio: "inherit" });
e2e.on("exit", (code) => process.exit(code ?? 1));
