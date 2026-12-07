import Database from 'better-sqlite3';
import { seedWorkspace } from './seed.js';

let db: Database.Database | null = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, company TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS wallets (
  workspace_id TEXT NOT NULL, currency TEXT NOT NULL, balance REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, currency));
CREATE TABLE IF NOT EXISTS beneficiaries (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, name TEXT NOT NULL, country TEXT NOT NULL,
  currency TEXT NOT NULL, bank TEXT NOT NULL, account_mask TEXT NOT NULL, email TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, sell_ccy TEXT NOT NULL, buy_ccy TEXT NOT NULL,
  sell_amount REAL NOT NULL, buy_amount REAL NOT NULL, rate REAL NOT NULL, mid_rate REAL NOT NULL,
  expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, type TEXT NOT NULL, description TEXT NOT NULL,
  debit_ccy TEXT, debit_amount REAL, credit_ccy TEXT, credit_amount REAL, rate REAL,
  fee REAL NOT NULL DEFAULT 0, fee_ccy TEXT, counterparty TEXT, rail TEXT, settles_at INTEGER,
  created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS tx_ws_time ON transactions (workspace_id, created_at DESC);
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, nickname TEXT NOT NULL, holder TEXT NOT NULL,
  last4 TEXT NOT NULL, currency TEXT NOT NULL, limit_amount REAL NOT NULL, spent REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active', color TEXT NOT NULL, created_at INTEGER NOT NULL);
`;

/** SQLite lives in /tmp on Vercel (the only writable path); AIRFLUX_DB overrides it (tests use :memory:). */
export function getDb(): Database.Database {
  if (db) return db;
  const file = process.env.AIRFLUX_DB || '/tmp/airflux.sqlite';
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);
  return db;
}

/** Each visitor gets an isolated demo workspace (id kept in their browser), seeded on first use. */
export function ensureWorkspace(id: string) {
  const d = getDb();
  const row = d.prepare('SELECT id FROM workspaces WHERE id = ?').get(id);
  if (!row) d.transaction(() => seedWorkspace(d, id))();
}

export function resetWorkspace(id: string) {
  const d = getDb();
  d.transaction(() => {
    for (const t of ['wallets', 'beneficiaries', 'quotes', 'transactions', 'cards']) {
      d.prepare(`DELETE FROM ${t} WHERE workspace_id = ?`).run(id);
    }
    d.prepare('DELETE FROM workspaces WHERE id = ?').run(id);
    seedWorkspace(d, id);
  })();
}
