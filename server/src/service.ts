import type Database from 'better-sqlite3';
import { getDb } from './db.js';
import { HttpError } from './http.js';
import { newId } from './id.js';
import { AIRFLUX_SPREAD, BANK_SPREAD, CURRENCIES, CURRENCY_META, midRate, round, toUsd, usdRate } from './rates.js';

export const QUOTE_TTL_MS = 30_000;
export const SWIFT_FEE_USD = 15;
const LOCAL_SETTLE_MS = 25_000;
const SWIFT_SETTLE_MS = 90_000;

/** Countries where Airflux can pay out on a local rail (no SWIFT fee) in the local currency. */
export const LOCAL_RAILS: Record<string, { currency: string; rail: string }> = {
  US: { currency: 'USD', rail: 'ACH' },
  DE: { currency: 'EUR', rail: 'SEPA' },
  FR: { currency: 'EUR', rail: 'SEPA' },
  GB: { currency: 'GBP', rail: 'FPS' },
  IN: { currency: 'INR', rail: 'IMPS' },
  AU: { currency: 'AUD', rail: 'NPP' },
  SG: { currency: 'SGD', rail: 'FAST' },
  JP: { currency: 'JPY', rail: 'Zengin' },
  CA: { currency: 'CAD', rail: 'EFT' },
  HK: { currency: 'HKD', rail: 'FPS HK' },
  AE: { currency: 'AED', rail: 'UAEFTS' },
};

export function assertCurrency(c: string) {
  if (!CURRENCIES.includes(c)) throw new HttpError(400, `Unsupported currency ${c}`, 'bad_currency');
}

function wallet(db: Database.Database, ws: string, ccy: string): number {
  const r = db.prepare('SELECT balance FROM wallets WHERE workspace_id = ? AND currency = ?').get(ws, ccy) as { balance: number } | undefined;
  return r?.balance ?? 0;
}

function adjust(db: Database.Database, ws: string, ccy: string, delta: number) {
  db.prepare(
    `INSERT INTO wallets (workspace_id, currency, balance) VALUES (?, ?, ?)
     ON CONFLICT(workspace_id, currency) DO UPDATE SET balance = round(balance + excluded.balance, 6)`,
  ).run(ws, ccy, delta);
}

export function listWallets(ws: string, base = 'USD') {
  assertCurrency(base);
  const db = getDb();
  const rows = db.prepare('SELECT currency, balance FROM wallets WHERE workspace_id = ? ORDER BY rowid').all(ws) as { currency: string; balance: number }[];
  const wallets = rows.map((r) => ({
    currency: r.currency,
    ...CURRENCY_META[r.currency],
    balance: round(r.balance, r.currency),
    inBase: round(toUsd(r.balance, r.currency) * usdRate(base), base),
  }));
  const total = round(wallets.reduce((s, w) => s + w.inBase, 0), base);
  return { base, total, wallets };
}

export function createQuote(ws: string, sell: string, buy: string, sellAmount: number, now = Date.now()) {
  assertCurrency(sell);
  assertCurrency(buy);
  if (sell === buy) throw new HttpError(400, 'Pick two different currencies', 'same_currency');
  if (!(sellAmount > 0)) throw new HttpError(400, 'Amount must be greater than zero', 'bad_amount');
  const mid = midRate(sell, buy, now);
  const rate = mid * (1 - AIRFLUX_SPREAD);
  const amount = round(sellAmount, sell);
  const buyAmount = round(amount * rate, buy);
  const bankAmount = round(amount * mid * (1 - BANK_SPREAD), buy);
  const q = {
    id: newId('qt'),
    sell,
    buy,
    sellAmount: amount,
    buyAmount,
    rate,
    midRate: mid,
    spread: AIRFLUX_SPREAD,
    bankAmount,
    savedVsBank: round(buyAmount - bankAmount, buy),
    expiresAt: now + QUOTE_TTL_MS,
    available: round(wallet(getDb(), ws, sell), sell),
  };
  getDb()
    .prepare('INSERT INTO quotes (id, workspace_id, sell_ccy, buy_ccy, sell_amount, buy_amount, rate, mid_rate, expires_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(q.id, ws, sell, buy, amount, buyAmount, rate, mid, q.expiresAt, now);
  return q;
}

type QuoteRow = { id: string; sell_ccy: string; buy_ccy: string; sell_amount: number; buy_amount: number; rate: number; expires_at: number; used: number };

export function executeQuote(ws: string, quoteId: string, now = Date.now()) {
  const db = getDb();
  return db.transaction(() => {
    const q = db.prepare('SELECT * FROM quotes WHERE id = ? AND workspace_id = ?').get(quoteId, ws) as QuoteRow | undefined;
    if (!q) throw new HttpError(404, 'Quote not found', 'quote_not_found');
    if (q.used) throw new HttpError(409, 'Quote already used', 'quote_used');
    if (q.expires_at < now) throw new HttpError(410, 'Quote expired, grab a fresh rate', 'quote_expired');
    if (wallet(db, ws, q.sell_ccy) + 1e-9 < q.sell_amount)
      throw new HttpError(422, `Not enough ${q.sell_ccy} in your wallet`, 'insufficient_funds');
    adjust(db, ws, q.sell_ccy, -q.sell_amount);
    adjust(db, ws, q.buy_ccy, q.buy_amount);
    db.prepare('UPDATE quotes SET used = 1 WHERE id = ?').run(q.id);
    const tx = {
      id: newId('tx'), ws, type: 'convert', description: `${q.sell_ccy} → ${q.buy_ccy} conversion`,
      debit_ccy: q.sell_ccy, debit_amount: q.sell_amount, credit_ccy: q.buy_ccy, credit_amount: q.buy_amount,
      rate: q.rate, fee: 0, fee_ccy: null, counterparty: null, rail: 'FX', settles_at: now, created_at: now,
    };
    insertTx(db, tx);
    return getTx(ws, tx.id, now);
  })();
}

function insertTx(db: Database.Database, tx: Record<string, unknown>) {
  db.prepare(`INSERT INTO transactions
    (id, workspace_id, type, description, debit_ccy, debit_amount, credit_ccy, credit_amount, rate, fee, fee_ccy, counterparty, rail, settles_at, created_at)
    VALUES (@id, @ws, @type, @description, @debit_ccy, @debit_amount, @credit_ccy, @credit_amount, @rate, @fee, @fee_ccy, @counterparty, @rail, @settles_at, @created_at)`).run(tx);
}

type TxRow = Record<string, unknown> & { settles_at: number | null; created_at: number };
function shapeTx(r: TxRow, now: number) {
  return { ...r, status: r.settles_at && r.settles_at > now ? 'processing' : 'completed' };
}

export function getTx(ws: string, id: string, now = Date.now()) {
  const r = getDb().prepare('SELECT * FROM transactions WHERE id = ? AND workspace_id = ?').get(id, ws) as TxRow | undefined;
  if (!r) throw new HttpError(404, 'Transaction not found', 'tx_not_found');
  return shapeTx(r, now);
}

export function listTransactions(ws: string, opts: { type?: string; q?: string; limit?: number } = {}, now = Date.now()) {
  const where = ['workspace_id = @ws'];
  if (opts.type && opts.type !== 'all') where.push('type = @type');
  if (opts.q) where.push("(description LIKE @q OR IFNULL(counterparty,'') LIKE @q OR IFNULL(debit_ccy,'') LIKE @q OR IFNULL(credit_ccy,'') LIKE @q)");
  const rows = getDb()
    .prepare(`SELECT * FROM transactions WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT @limit`)
    .all({ ws, type: opts.type, q: `%${opts.q ?? ''}%`, limit: Math.min(opts.limit ?? 100, 500) }) as TxRow[];
  return rows.map((r) => shapeTx(r, now));
}

export type Beneficiary = { id: string; name: string; country: string; currency: string; bank: string; account_mask: string; email: string | null };

export function listBeneficiaries(ws: string) {
  return getDb().prepare('SELECT * FROM beneficiaries WHERE workspace_id = ? ORDER BY created_at').all(ws) as Beneficiary[];
}

export function addBeneficiary(ws: string, b: Omit<Beneficiary, 'id'>) {
  assertCurrency(b.currency);
  const id = newId('ben');
  getDb()
    .prepare('INSERT INTO beneficiaries (id, workspace_id, name, country, currency, bank, account_mask, email, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(id, ws, b.name, b.country, b.currency, b.bank, b.account_mask, b.email ?? null, Date.now());
  return { id, ...b };
}

export function previewTransfer(ws: string, beneficiaryId: string, sourceCcy: string, amount: number, now = Date.now()) {
  assertCurrency(sourceCcy);
  if (!(amount > 0)) throw new HttpError(400, 'Amount must be greater than zero', 'bad_amount');
  const ben = getDb().prepare('SELECT * FROM beneficiaries WHERE id = ? AND workspace_id = ?').get(beneficiaryId, ws) as Beneficiary | undefined;
  if (!ben) throw new HttpError(404, 'Beneficiary not found', 'beneficiary_not_found');
  const local = LOCAL_RAILS[ben.country];
  const isLocal = !!local && local.currency === ben.currency;
  const rail = isLocal ? `LOCAL · ${local.rail}` : 'SWIFT';
  const rate = sourceCcy === ben.currency ? 1 : midRate(sourceCcy, ben.currency, now) * (1 - AIRFLUX_SPREAD);
  const deliver = round(amount, ben.currency); // amount = what the beneficiary receives
  const sourceAmount = round(deliver / rate, sourceCcy);
  const fee = isLocal ? 0 : round(SWIFT_FEE_USD * usdRate(sourceCcy, now), sourceCcy);
  const totalDebit = round(sourceAmount + fee, sourceCcy);
  return {
    beneficiary: ben, sourceCcy, deliverCcy: ben.currency, deliverAmount: deliver, rate, sourceAmount, fee, totalDebit, rail,
    eta: isLocal ? 'Same day (demo: ~25 seconds)' : '1–2 business days (demo: ~90 seconds)',
    settleMs: isLocal ? LOCAL_SETTLE_MS : SWIFT_SETTLE_MS,
    available: round(wallet(getDb(), ws, sourceCcy), sourceCcy),
  };
}

export function createTransfer(ws: string, input: { beneficiaryId: string; sourceCcy: string; amount: number; reference?: string }, now = Date.now()) {
  const db = getDb();
  return db.transaction(() => {
    const p = previewTransfer(ws, input.beneficiaryId, input.sourceCcy, input.amount, now);
    if (p.available + 1e-9 < p.totalDebit) throw new HttpError(422, `Not enough ${p.sourceCcy} in your wallet`, 'insufficient_funds');
    adjust(db, ws, p.sourceCcy, -p.totalDebit);
    const tx = {
      id: newId('tx'), ws, type: 'payout',
      description: input.reference?.trim() || `Payment to ${p.beneficiary.name}`,
      debit_ccy: p.sourceCcy, debit_amount: p.totalDebit, credit_ccy: p.deliverCcy, credit_amount: p.deliverAmount,
      rate: p.sourceCcy === p.deliverCcy ? null : p.rate, fee: p.fee, fee_ccy: p.sourceCcy,
      counterparty: p.beneficiary.name, rail: p.rail, settles_at: now + p.settleMs, created_at: now,
    };
    insertTx(db, tx);
    return getTx(ws, tx.id, now);
  })();
}

export type Card = { id: string; nickname: string; holder: string; last4: string; currency: string; limit_amount: number; spent: number; status: string; color: string };

export function listCards(ws: string) {
  return getDb().prepare('SELECT * FROM cards WHERE workspace_id = ? ORDER BY created_at').all(ws) as Card[];
}

const COLORS = ['lime', 'lilac', 'tangerine', 'sky', 'mint'];
export function issueCard(ws: string, input: { nickname: string; holder: string; currency: string; limit: number }) {
  assertCurrency(input.currency);
  if (!(input.limit > 0)) throw new HttpError(400, 'Limit must be greater than zero', 'bad_amount');
  const db = getDb();
  const count = (db.prepare('SELECT COUNT(*) n FROM cards WHERE workspace_id = ?').get(ws) as { n: number }).n;
  if (count >= 12) throw new HttpError(422, 'Demo workspaces can hold up to 12 cards', 'card_limit');
  const card = {
    id: newId('card'), nickname: input.nickname, holder: input.holder,
    last4: String(Math.floor(1000 + Math.random() * 9000)), currency: input.currency,
    limit_amount: round(input.limit, input.currency), spent: 0, status: 'active', color: COLORS[count % COLORS.length],
  };
  db.prepare('INSERT INTO cards (id, workspace_id, nickname, holder, last4, currency, limit_amount, spent, status, color, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(card.id, ws, card.nickname, card.holder, card.last4, card.currency, card.limit_amount, 0, 'active', card.color, Date.now());
  return card;
}

export function setCardStatus(ws: string, id: string, status: 'active' | 'frozen') {
  const r = getDb().prepare('UPDATE cards SET status = ? WHERE id = ? AND workspace_id = ?').run(status, id, ws);
  if (!r.changes) throw new HttpError(404, 'Card not found', 'card_not_found');
  return getDb().prepare('SELECT * FROM cards WHERE id = ?').get(id) as Card;
}

const MERCHANTS = ['Figma', 'Notion', 'AWS', 'Canva', 'Slack', 'Uber', 'Airbnb', 'LinkedIn Ads', 'Vercel', 'Zoom'];
export function spendOnCard(ws: string, id: string, amount?: number, merchant?: string, now = Date.now()) {
  const db = getDb();
  return db.transaction(() => {
    const card = db.prepare('SELECT * FROM cards WHERE id = ? AND workspace_id = ?').get(id, ws) as Card | undefined;
    if (!card) throw new HttpError(404, 'Card not found', 'card_not_found');
    if (card.status !== 'active') throw new HttpError(422, 'Card is frozen. Unfreeze it to spend.', 'card_frozen');
    const amt = round(amount ?? 20 + Math.random() * 180, card.currency);
    if (card.spent + amt > card.limit_amount + 1e-9) throw new HttpError(422, 'Declined: over the card’s spend limit', 'over_limit');
    if (wallet(db, ws, card.currency) + 1e-9 < amt) throw new HttpError(422, `Declined: not enough ${card.currency}`, 'insufficient_funds');
    const m = merchant || MERCHANTS[Math.floor(Math.random() * MERCHANTS.length)];
    adjust(db, ws, card.currency, -amt);
    db.prepare('UPDATE cards SET spent = round(spent + ?, 6) WHERE id = ?').run(amt, id);
    const tx = {
      id: newId('tx'), ws, type: 'card', description: m, debit_ccy: card.currency, debit_amount: amt,
      credit_ccy: null, credit_amount: null, rate: null, fee: 0, fee_ccy: null, counterparty: `Card •${card.last4}`,
      rail: 'CARD', settles_at: now, created_at: now,
    };
    insertTx(db, tx);
    return { card: db.prepare('SELECT * FROM cards WHERE id = ?').get(id) as Card, transaction: getTx(ws, tx.id, now) };
  })();
}

/** Money in/out per day (in USD) for the last N days, for the dashboard chart. */
export function cashflow(ws: string, days = 14, now = Date.now()) {
  const start = now - days * 86_400_000;
  const rows = getDb()
    .prepare('SELECT type, debit_ccy, debit_amount, credit_ccy, credit_amount, created_at FROM transactions WHERE workspace_id = ? AND created_at >= ?')
    .all(ws, start) as { type: string; debit_ccy: string | null; debit_amount: number | null; credit_ccy: string | null; credit_amount: number | null; created_at: number }[];
  const buckets = Array.from({ length: days }, (_, i) => {
    const d = new Date(start + (i + 1) * 86_400_000);
    return { date: d.toISOString().slice(0, 10), in: 0, out: 0 };
  });
  for (const r of rows) {
    if (r.type === 'convert') continue;
    const i = Math.min(days - 1, Math.floor((r.created_at - start) / 86_400_000));
    if (r.type === 'deposit' && r.credit_ccy) buckets[i].in += toUsd(r.credit_amount ?? 0, r.credit_ccy);
    else if (r.debit_ccy) buckets[i].out += toUsd(r.debit_amount ?? 0, r.debit_ccy);
  }
  return buckets.map((b) => ({ ...b, in: Math.round(b.in), out: Math.round(b.out) }));
}
