import type Database from 'better-sqlite3';
import { midRate, round, AIRFLUX_SPREAD } from './rates.js';
import { newId } from './id.js';

const DAY = 86_400_000;

export const SEED_WALLETS: Record<string, number> = {
  USD: 48250.0,
  EUR: 12940.5,
  GBP: 6320.0,
  INR: 1845000.0,
  AUD: 9800.0,
  SGD: 4150.0,
  JPY: 0,
};

export const SEED_BENEFICIARIES = [
  { name: 'Lumen Studio GmbH', country: 'DE', currency: 'EUR', bank: 'Berliner Volksbank', account_mask: 'DE89 •••• 3000', email: 'billing@lumen.example' },
  { name: 'Kettle & Co Ltd', country: 'GB', currency: 'GBP', bank: 'Monzo Business', account_mask: '04-00-75 ••••6512', email: 'ap@kettle.example' },
  { name: 'Arjun Mehta Design', country: 'IN', currency: 'INR', bank: 'HDFC Bank', account_mask: 'HDFC0001234 ••••8821', email: 'arjun@mehta.example' },
  { name: 'Harbour Freight Pty', country: 'AU', currency: 'AUD', bank: 'Westpac', account_mask: 'BSB 032-000 ••••4410', email: 'accounts@harbour.example' },
  { name: 'Sora Components KK', country: 'JP', currency: 'JPY', bank: 'MUFG Bank', account_mask: '0005 •••• 7712', email: 'finance@sora.example' },
];

const SEED_CARDS = [
  { nickname: 'Marketing ads', holder: 'Priya Raman', last4: '4821', currency: 'USD', limit_amount: 5000, spent: 3120.4, color: 'lime' },
  { nickname: 'Team travel', holder: 'Daniel Okafor', last4: '0937', currency: 'EUR', limit_amount: 3000, spent: 940.0, color: 'lilac' },
  { nickname: 'SaaS tools', holder: 'Mei Tan', last4: '7710', currency: 'SGD', limit_amount: 1200, spent: 1068.9, color: 'tangerine', status: 'frozen' },
];

export function seedWorkspace(db: Database.Database, id: string, now: number = Date.now()) {
  db.prepare('INSERT INTO workspaces (id, company, created_at) VALUES (?, ?, ?)').run(id, 'Nimbus Goods Pvt Ltd', now);
  const w = db.prepare('INSERT INTO wallets (workspace_id, currency, balance) VALUES (?, ?, ?)');
  for (const [ccy, bal] of Object.entries(SEED_WALLETS)) w.run(id, ccy, bal);

  const b = db.prepare(
    'INSERT INTO beneficiaries (id, workspace_id, name, country, currency, bank, account_mask, email, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
  );
  SEED_BENEFICIARIES.forEach((x, i) => b.run(newId('ben'), id, x.name, x.country, x.currency, x.bank, x.account_mask, x.email, now - (30 - i) * DAY));

  const c = db.prepare(
    'INSERT INTO cards (id, workspace_id, nickname, holder, last4, currency, limit_amount, spent, status, color, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
  );
  SEED_CARDS.forEach((x, i) =>
    c.run(newId('card'), id, x.nickname, x.holder, x.last4, x.currency, x.limit_amount, x.spent, x.status ?? 'active', x.color, now - (20 - i) * DAY),
  );

  const t = db.prepare(`INSERT INTO transactions
    (id, workspace_id, type, description, debit_ccy, debit_amount, credit_ccy, credit_amount, rate, fee, fee_ccy, counterparty, rail, settles_at, created_at)
    VALUES (@id, @ws, @type, @description, @debit_ccy, @debit_amount, @credit_ccy, @credit_amount, @rate, @fee, @fee_ccy, @counterparty, @rail, @settles_at, @created_at)`);
  const fx = (sell: string, buy: string, amt: number, daysAgo: number) => {
    const at = now - daysAgo * DAY;
    const rate = midRate(sell, buy, at) * (1 - AIRFLUX_SPREAD);
    return { debit_ccy: sell, debit_amount: amt, credit_ccy: buy, credit_amount: round(amt * rate, buy), rate, created_at: at, settles_at: at };
  };
  const base = { fee: 0, fee_ccy: null, counterparty: null, rail: null, rate: null, debit_ccy: null, debit_amount: null, credit_ccy: null, credit_amount: null };
  const rows = [
    { ...base, type: 'deposit', description: 'Stripe payout · US store', credit_ccy: 'USD', credit_amount: 18420.55, counterparty: 'Stripe Payments', rail: 'ACH', created_at: now - 13.2 * DAY },
    { ...base, type: 'deposit', description: 'Amazon EU marketplace settlement', credit_ccy: 'EUR', credit_amount: 7310.2, counterparty: 'Amazon EU S.à r.l.', rail: 'SEPA', created_at: now - 12.4 * DAY },
    { ...base, ...fx('USD', 'INR', 6000, 11.1), type: 'convert', description: 'USD → INR for payroll' },
    { ...base, type: 'payout', description: 'Payroll · Bengaluru studio', debit_ccy: 'INR', debit_amount: 412000, credit_ccy: 'INR', credit_amount: 412000, counterparty: 'Arjun Mehta Design', rail: 'LOCAL · IMPS', created_at: now - 10.8 * DAY },
    { ...base, type: 'card', description: 'Meta Ads', debit_ccy: 'USD', debit_amount: 1240.0, counterparty: 'Card •4821', created_at: now - 9.5 * DAY },
    { ...base, ...fx('GBP', 'EUR', 1500, 8.3), type: 'convert', description: 'GBP → EUR supplier float' },
    { ...base, type: 'payout', description: 'Packaging invoice #LS-2291', debit_ccy: 'EUR', debit_amount: 3860.0, credit_ccy: 'EUR', credit_amount: 3860.0, counterparty: 'Lumen Studio GmbH', rail: 'LOCAL · SEPA', created_at: now - 7.6 * DAY },
    { ...base, type: 'deposit', description: 'Shopify payout · UK store', credit_ccy: 'GBP', credit_amount: 4210.75, counterparty: 'Shopify Payments', rail: 'FPS', created_at: now - 6.2 * DAY },
    { ...base, type: 'card', description: 'Lufthansa · team offsite', debit_ccy: 'EUR', debit_amount: 940.0, counterparty: 'Card •0937', created_at: now - 5.1 * DAY },
    { ...base, type: 'payout', description: 'Freight to Sydney warehouse', debit_ccy: 'AUD', debit_amount: 2650.0, credit_ccy: 'AUD', credit_amount: 2650.0, counterparty: 'Harbour Freight Pty', rail: 'LOCAL · NPP', created_at: now - 3.9 * DAY },
    { ...base, type: 'deposit', description: 'Wholesale order · Singapore', credit_ccy: 'SGD', credit_amount: 2980.0, counterparty: 'Raffles Retail Pte', rail: 'FAST', created_at: now - 2.7 * DAY },
    { ...base, type: 'card', description: 'Google Ads', debit_ccy: 'USD', debit_amount: 1880.4, counterparty: 'Card •4821', created_at: now - 1.4 * DAY },
    { ...base, ...fx('USD', 'EUR', 2500, 0.6), type: 'convert', description: 'USD → EUR invoice float' },
  ];
  for (const r of rows) t.run({ id: newId('tx'), ws: id, settles_at: r.created_at, ...r });
}
