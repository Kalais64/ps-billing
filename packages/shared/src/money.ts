/** Semua nominal disimpan sebagai integer rupiah (tanpa desimal). */
export function formatRupiah(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(Math.round(amount));
  return `${sign}Rp${abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function assertRupiah(amount: number, field = "amount"): number {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new Error(`${field} harus integer rupiah >= 0, dapat ${amount}`);
  }
  return amount;
}
