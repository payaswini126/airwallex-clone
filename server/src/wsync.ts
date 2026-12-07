import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';

/**
 * wsync: keeps a visitor's demo data consistent across serverless instances.
 *
 * On Vercel every function instance has its own /tmp SQLite file, so a write on one
 * instance is invisible to the next. The browser keeps the latest snapshot of its
 * workspace (plus a version tag). Reads send the tag; an instance whose tag differs
 * answers with an x-ws-stale header, and the browser then re-sends the request inside an envelope
 * (POST /api/__run) that carries the snapshot. The instance restores the snapshot and
 * runs the request in the same invocation, then returns the response together with
 * the new tag and snapshot. Writes always go through the envelope.
 */
type Stmt = { all: (...p: never[]) => unknown[]; run: (...p: never[]) => unknown };
export type SyncDb = { prepare: (sql: string) => Stmt; exec: (sql: string) => unknown };
export type SyncTable = { name: string; where?: string };
export type Snapshot = Record<string, Record<string, unknown>[]>;
export interface SyncConfig {
  db: () => SyncDb;
  /** Parent tables first. `where` filters rows to one workspace (a single `?` = workspace id); omit for global tables. */
  tables: SyncTable[];
  wsOf: (req: Request) => string;
  /** Called after a snapshot is restored, to drop in-memory caches. */
  afterRestore?: (ws: string) => void;
}

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function createSync(cfg: SyncConfig) {
  let ready = false;
  const db = () => {
    const d = cfg.db();
    if (!ready) { d.exec('CREATE TABLE IF NOT EXISTS _wsync (ws TEXT PRIMARY KEY, tag TEXT NOT NULL)'); ready = true; }
    return d;
  };
  const args = (t: SyncTable, ws: string) => (t.where ? (t.where.match(/\?/g) ?? []).map(() => ws) : []);
  const tagOf = (ws: string) => (db().prepare('SELECT tag FROM _wsync WHERE ws = ?').all(ws as never)[0] as { tag?: string } | undefined)?.tag ?? null;
  const setTag = (ws: string, tag: string) => db().prepare('INSERT INTO _wsync (ws, tag) VALUES (?, ?) ON CONFLICT(ws) DO UPDATE SET tag = excluded.tag').run(ws as never, tag as never);

  function dump(ws: string): Snapshot {
    const out: Snapshot = {};
    for (const t of cfg.tables) {
      const rows = db().prepare(`SELECT * FROM ${q(t.name)}${t.where ? ` WHERE ${t.where}` : ''}`).all(...(args(t, ws) as never[])) as Record<string, unknown>[];
      out[t.name] = rows.map((r) => ({ ...r }));
    }
    return out;
  }

  function restore(ws: string, snap: Snapshot, tag: string) {
    const d = db();
    d.exec('BEGIN');
    try {
      for (const t of [...cfg.tables].reverse()) d.prepare(`DELETE FROM ${q(t.name)}${t.where ? ` WHERE ${t.where}` : ''}`).run(...(args(t, ws) as never[]));
      for (const t of cfg.tables) {
        for (const row of snap[t.name] ?? []) {
          const cols = Object.keys(row);
          if (!cols.length) continue;
          d.prepare(`INSERT OR REPLACE INTO ${q(t.name)} (${cols.map(q).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
            .run(...(cols.map((c) => row[c] as never)));
        }
      }
      setTag(ws, tag);
      d.exec('COMMIT');
    } catch (e) {
      d.exec('ROLLBACK');
      throw e;
    }
    cfg.afterRestore?.(ws);
  }

  const parseEnvelope = express.json({ limit: '4mb' });

  const middleware: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/')) return next();
    if (req.method === 'POST' && req.path === '/api/__run') {
      return parseEnvelope(req, res, (err?: unknown) => {
        if (err) return next(err);
        const env = (req.body ?? {}) as { method?: string; url?: string; body?: unknown; tag?: string | null; snap?: Snapshot | null };
        const method = String(env.method ?? 'GET').toUpperCase();
        const url = String(env.url ?? '');
        if (!url.startsWith('/api/') || url.startsWith('/api/__run')) return res.status(400).json({ error: 'Bad envelope' });
        const ws = cfg.wsOf(req);
        try {
          if (env.snap && env.tag && tagOf(ws) !== env.tag) restore(ws, env.snap, env.tag);
        } catch (e) {
          console.warn('[wsync] restore failed, keeping this instance state:', (e as Error).message);
        }
        req.method = method;
        req.url = url;
        req.body = env.body ?? {};
        (req as unknown as { _body: boolean })._body = true; // body-parser: already parsed
        const chunks: Buffer[] = [];
        const origWrite = res.write.bind(res) as (...a: unknown[]) => boolean;
        const origEnd = res.end.bind(res) as (...a: unknown[]) => Response;
        const toBuf = (c: unknown, enc?: unknown) => (Buffer.isBuffer(c) ? c : Buffer.from(String(c), typeof enc === 'string' ? (enc as BufferEncoding) : 'utf8'));
        (res as unknown as { write: unknown }).write = (c: unknown, enc?: unknown) => { if (c != null) chunks.push(toBuf(c, enc)); return true; };
        (res as unknown as { end: unknown }).end = (c?: unknown, enc?: unknown) => {
          if (c != null && typeof c !== 'function') chunks.push(toBuf(c, enc));
          const status = res.statusCode;
          const contentType = String(res.getHeader('content-type') ?? '');
          let tag = tagOf(ws);
          try {
            if (!tag || (method !== 'GET' && method !== 'HEAD' && status < 400)) { tag = randomUUID(); setTag(ws, tag); }
          } catch { /* ignore */ }
          let snap: Snapshot | null = null;
          try { snap = dump(ws); } catch (e) { console.warn('[wsync] dump failed:', (e as Error).message); }
          const payload = JSON.stringify({ status, contentType, body: Buffer.concat(chunks).toString('utf8'), tag, snap });
          for (const h of ['content-length', 'etag', 'content-type', 'content-encoding']) res.removeHeader(h);
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json; charset=utf-8');
          res.setHeader('cache-control', 'no-store');
          (res as unknown as { write: unknown }).write = origWrite;
          return origEnd(payload);
        };
        next();
      });
    }
    const want = req.header('x-ws-tag');
    if (want) {
      let have: string | null = null;
      try { have = tagOf(cfg.wsOf(req)); } catch { /* treat as stale */ }
      // 200 + header (not 409) so browsers don't log a console error for this routine retry.
      if (have !== want) { res.setHeader('x-ws-stale', '1'); res.setHeader('cache-control', 'no-store'); return res.status(200).json({ code: 'ws_stale' }); }
    }
    next();
  };

  return { middleware, dump, restore };
}
