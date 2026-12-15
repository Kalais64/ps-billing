// Buat atau reset akun staf di database production, plus PIN TV.
// Pakai: DATABASE_URL=... node scripts/create-owner.mjs <username> "<Nama>" [owner|admin|cashier]
// Password & PIN diketik saat diminta (tidak tersimpan di riwayat terminal).
import { randomBytes, scrypt as scryptCb } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { promisify } from "node:util";
import pg from "pg";

const scrypt = promisify(scryptCb);
const hash = async (plain) => {
  const salt = randomBytes(16);
  const h = await scrypt(plain, salt, 32);
  return `scrypt$${salt.toString("base64")}$${h.toString("base64")}`;
};

const [username, name, role = "owner"] = process.argv.slice(2);
if (!process.env.DATABASE_URL || !username || !name) {
  console.log('Pakai: DATABASE_URL=... node scripts/create-owner.mjs <username> "<Nama>" [owner|admin|cashier]');
  process.exit(1);
}
if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new Error("username 3-32 huruf kecil/angka");
if (!["owner", "admin", "cashier"].includes(role)) throw new Error("role tidak dikenal");

const rl = createInterface({ input: process.stdin, output: process.stdout });
const password = await rl.question("Password (min. 10 karakter): ");
if (password.length < 10) throw new Error("Password terlalu pendek");
const pin = role === "owner" ? await rl.question("PIN admin TV, 6-8 angka (kosongkan kalau tidak diganti): ") : "";
rl.close();
if (pin && !/^\d{6,8}$/.test(pin)) throw new Error("PIN harus 6-8 angka");

const url = process.env.DATABASE_URL;
const client = new pg.Client({ connectionString: url, ssl: url.includes("localhost") ? false : { rejectUnauthorized: false } });
await client.connect();
await client.query(
  `insert into staff (username, name, role, password_hash) values ($1,$2,$3,$4)
   on conflict (username) do update set name = excluded.name, role = excluded.role, password_hash = excluded.password_hash, active = true`,
  [username, name, role, await hash(password)],
);
if (pin) {
  await client.query(
    `insert into settings(key, value) values ('tv_admin_pin', $1) on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [JSON.stringify({ hash: await hash(pin) })],
  );
}
await client.query(`insert into audit_log (actor_type, action, entity, entity_id) values ('system','staff_created_cli','staff',$1)`, [username]);
await client.end();
console.log(`Akun ${username} (${role}) siap.${pin ? " PIN TV diganti." : ""}`);
