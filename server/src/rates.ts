/**
 * Mid-market reference rates (units per 1 USD), roughly in line with late-2026 markets.
 * A tiny deterministic drift makes the demo feel "live" without calling a paid FX API.
 */
export const BASE_RATES: Record<string, number> = {
  USD: 1,
  EUR: 0.861,
  GBP: 0.752,
  INR: 88.42,
  AUD: 1.524,
  SGD: 1.297,
  JPY: 154.8,
  CAD: 1.386,
  AED: 3.6725,
  HKD: 7.781,
};

export const CURRENCIES = Object.keys(BASE_RATES);

export const CURRENCY_META: Record<string, { name: string; flag: string; country: string; decimals: number }> = {
  USD: { name: 'US Dollar', flag: '🇺🇸', country: 'US', decimals: 2 },
  EUR: { name: 'Euro', flag: '🇪🇺', country: 'DE', decimals: 2 },
  GBP: { name: 'British Pound', flag: '🇬🇧', country: 'GB', decimals: 2 },
  INR: { name: 'Indian Rupee', flag: '🇮🇳', country: 'IN', decimals: 2 },
  AUD: { name: 'Australian Dollar', flag: '🇦🇺', country: 'AU', decimals: 2 },
  SGD: { name: 'Singapore Dollar', flag: '🇸🇬', country: 'SG', decimals: 2 },
  JPY: { name: 'Japanese Yen', flag: '🇯🇵', country: 'JP', decimals: 0 },
  CAD: { name: 'Canadian Dollar', flag: '🇨🇦', country: 'CA', decimals: 2 },
  AED: { name: 'UAE Dirham', flag: '🇦🇪', country: 'AE', decimals: 2 },
  HKD: { name: 'Hong Kong Dollar', flag: '🇭🇰', country: 'HK', decimals: 2 },
};

/** Airflux spread on top of mid-market, and a typical high-street bank spread for comparison. */
export const AIRFLUX_SPREAD = 0.003;
export const BANK_SPREAD = 0.03;

const PEGGED = new Set(['USD', 'AED', 'HKD']);

export function usdRate(ccy: string, at: number = Date.now()): number {
  const base = BASE_RATES[ccy];
  if (base === undefined) throw new Error(`Unsupported currency ${ccy}`);
  if (PEGGED.has(ccy)) return base;
  const i = CURRENCIES.indexOf(ccy);
  const t = at / 1000;
  const drift = 0.0018 * Math.sin(t / 97 + i * 1.7) + 0.0007 * Math.sin(t / 13 + i);
  return base * (1 + drift);
}

/** Mid-market rate: how many `buy` units one `sell` unit buys. */
export function midRate(sell: string, buy: string, at?: number): number {
  return usdRate(buy, at) / usdRate(sell, at);
}

export function round(amount: number, ccy: string): number {
  const d = CURRENCY_META[ccy]?.decimals ?? 2;
  const f = 10 ** d;
  return Math.round(amount * f) / f;
}

export function toUsd(amount: number, ccy: string, at?: number): number {
  return amount / usdRate(ccy, at);
}

export function snapshot(at: number = Date.now()) {
  return CURRENCIES.map((c) => ({ currency: c, ...CURRENCY_META[c], perUsd: Number(usdRate(c, at).toFixed(6)) }));
}
