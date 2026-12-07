const SYM: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', INR: '₹', AUD: 'A$', SGD: 'S$', JPY: '¥', CAD: 'C$', AED: 'AED ', HKD: 'HK$' };
const DEC: Record<string, number> = { JPY: 0 };

export const sym = (c: string) => SYM[c] ?? `${c} `;
export function money(amount: number, ccy: string, opts: { compact?: boolean } = {}) {
  const d = DEC[ccy] ?? 2;
  if (opts.compact && Math.abs(amount) >= 10000) {
    return sym(ccy) + new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(amount);
  }
  return sym(ccy) + new Intl.NumberFormat(ccy === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(amount);
}
export const rateFmt = (r: number) => (r >= 100 ? r.toFixed(2) : r >= 1 ? r.toFixed(4) : r.toFixed(6));
export function ago(ts: number) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
export const COUNTRIES: Record<string, string> = {
  US: '🇺🇸 United States', GB: '🇬🇧 United Kingdom', DE: '🇩🇪 Germany', FR: '🇫🇷 France', IN: '🇮🇳 India', AU: '🇦🇺 Australia',
  SG: '🇸🇬 Singapore', JP: '🇯🇵 Japan', CA: '🇨🇦 Canada', HK: '🇭🇰 Hong Kong', AE: '🇦🇪 UAE',
};
export const flagOf = (country: string) => COUNTRIES[country]?.split(' ')[0] ?? '🏳️';
