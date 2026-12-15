import { assertRupiah } from "./money";

export interface LoyaltySettings {
  /** 1 poin didapat setiap kelipatan nominal ini (mis. 1000 = 1 poin per Rp1.000). */
  earnRupiahPerPoint: number;
  /** Nilai 1 poin saat ditukar, dalam rupiah. */
  pointValueRupiah: number;
  /** Maksimal porsi harga yang boleh dibayar pakai poin (0..1). */
  maxRedeemRatio: number;
}

export const DEFAULT_LOYALTY: LoyaltySettings = {
  earnRupiahPerPoint: 1000,
  pointValueRupiah: 100,
  maxRedeemRatio: 0.5,
};

export interface QuoteInput {
  packagePrice: number;
  memberPoints?: number;
  /** Jumlah poin yang ingin ditukar. Dibatasi otomatis oleh saldo & maxRedeemRatio. */
  redeemPoints?: number;
  loyalty?: LoyaltySettings;
}

export interface Quote {
  subtotal: number;
  pointsUsed: number;
  discount: number;
  total: number;
  pointsEarned: number;
}

/**
 * Hitung tagihan. Server SELALU menghitung ulang harga dari paket di database,
 * tidak pernah percaya angka dari browser (anti-fraud).
 */
export function quote(input: QuoteInput): Quote {
  const loyalty = input.loyalty ?? DEFAULT_LOYALTY;
  const subtotal = assertRupiah(input.packagePrice, "packagePrice");
  const balance = Math.max(0, Math.floor(input.memberPoints ?? 0));
  const wanted = Math.max(0, Math.floor(input.redeemPoints ?? 0));

  const maxDiscount = Math.floor(subtotal * loyalty.maxRedeemRatio);
  const maxPointsByRatio = Math.floor(maxDiscount / loyalty.pointValueRupiah);
  const pointsUsed = Math.min(wanted, balance, maxPointsByRatio);
  const discount = pointsUsed * loyalty.pointValueRupiah;
  const total = subtotal - discount;
  const pointsEarned = Math.floor(total / loyalty.earnRupiahPerPoint);

  return { subtotal, pointsUsed, discount, total, pointsEarned };
}
