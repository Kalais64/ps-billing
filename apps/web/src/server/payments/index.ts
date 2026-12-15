import { env } from "../env";
import { midtransProvider } from "./midtrans";
import { mockProvider } from "./mock";
import type { PaymentProvider } from "./types";

export function getPaymentProvider(name?: string): PaymentProvider {
  const n = name ?? env.paymentProvider;
  if (n === "midtrans") return midtransProvider;
  if (n === "mock") return mockProvider;
  throw new Error(`payment provider tidak dikenal: ${n}`);
}

export type { PaymentProvider } from "./types";
