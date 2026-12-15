/**
 * Normalisasi nomor HP Indonesia ke format E.164 tanpa "+": 628xxxxxxxxx.
 * Dipakai sebagai kunci membership, jadi harus konsisten.
 */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, "").replace(/^\+/, "");
  let n = digits;
  if (n.startsWith("0")) n = "62" + n.slice(1);
  else if (n.startsWith("8")) n = "62" + n;
  if (!/^628\d{7,11}$/.test(n)) return null;
  return n;
}

/** 6281234567890 -> 0812****7890 (untuk tampilan, tidak membocorkan nomor penuh) */
export function maskPhone(phone: string): string {
  const local = phone.startsWith("62") ? "0" + phone.slice(2) : phone;
  if (local.length < 8) return local;
  return local.slice(0, 4) + "*".repeat(local.length - 8) + local.slice(-4);
}
