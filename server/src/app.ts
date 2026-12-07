import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z, ZodError } from 'zod';
import { ensureWorkspace, getDb, resetWorkspace } from './db.js';
import { createSync, type SyncDb } from './wsync.js';
import { HttpError } from './http.js';
import { AIRFLUX_SPREAD, BANK_SPREAD, snapshot } from './rates.js';
import * as svc from './service.js';

type WsRequest = Request & { ws: string };
const WS_RE = /^[a-zA-Z0-9-]{8,64}$/;

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  // Keeps each visitor's workspace consistent across serverless instances (see wsync.ts).
  app.use(createSync({
    db: () => getDb() as unknown as SyncDb,
    wsOf: (req) => String(req.header('x-workspace-id') ?? 'public-demo-workspace'),
    tables: [
      { name: 'workspaces', where: 'id = ?' },
      ...['wallets', 'beneficiaries', 'quotes', 'transactions', 'cards'].map((name) => ({ name, where: 'workspace_id = ?' })),
    ],
  }).middleware);
  app.use(express.json({ limit: '50kb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'airflux-api', time: new Date().toISOString() }));
  app.get('/api/rates', (_req, res) =>
    res.json({ updatedAt: new Date().toISOString(), spread: AIRFLUX_SPREAD, bankSpread: BANK_SPREAD, rates: snapshot() }),
  );

  // Everything below works on the visitor's own demo workspace (id sent in the x-workspace-id header).
  const api = express.Router();
  api.use((req, _res, next) => {
    const id = String(req.header('x-workspace-id') ?? 'public-demo-workspace');
    if (!WS_RE.test(id)) return next(new HttpError(400, 'Invalid workspace id', 'bad_workspace'));
    ensureWorkspace(id);
    (req as WsRequest).ws = id;
    next();
  });
  const ws = (req: Request) => (req as WsRequest).ws;
  const ccy = z.string().trim().toUpperCase().length(3);
  const money = z.coerce.number().positive().max(100_000_000);

  api.get('/wallets', (req, res) => res.json(svc.listWallets(ws(req), String(req.query.base ?? 'USD').toUpperCase())));
  api.get('/cashflow', (req, res) => res.json(svc.cashflow(ws(req))));

  api.post('/quotes', (req, res) => {
    const b = z.object({ sell: ccy, buy: ccy, amount: money }).parse(req.body);
    res.status(201).json(svc.createQuote(ws(req), b.sell, b.buy, b.amount));
  });
  api.post('/conversions', (req, res) => {
    const b = z.object({ quoteId: z.string().min(4) }).parse(req.body);
    res.status(201).json(svc.executeQuote(ws(req), b.quoteId));
  });

  api.get('/beneficiaries', (req, res) => res.json(svc.listBeneficiaries(ws(req))));
  api.post('/beneficiaries', (req, res) => {
    const b = z
      .object({
        name: z.string().trim().min(2).max(80),
        country: z.string().trim().toUpperCase().length(2),
        currency: ccy,
        bank: z.string().trim().min(2).max(80),
        account: z.string().trim().min(4).max(40),
        email: z.string().trim().email().optional().or(z.literal('')),
      })
      .parse(req.body);
    const tail = b.account.replace(/\s/g, '').slice(-4);
    res.status(201).json(
      svc.addBeneficiary(ws(req), { name: b.name, country: b.country, currency: b.currency, bank: b.bank, account_mask: `•••• ${tail}`, email: b.email || null }),
    );
  });

  const transferBody = z.object({ beneficiaryId: z.string().min(4), sourceCcy: ccy, amount: money, reference: z.string().max(80).optional() });
  api.post('/transfers/preview', (req, res) => {
    const b = transferBody.parse(req.body);
    res.json(svc.previewTransfer(ws(req), b.beneficiaryId, b.sourceCcy, b.amount));
  });
  api.post('/transfers', (req, res) => res.status(201).json(svc.createTransfer(ws(req), transferBody.parse(req.body))));

  api.get('/transactions', (req, res) =>
    res.json(svc.listTransactions(ws(req), { type: req.query.type as string | undefined, q: (req.query.q as string | undefined)?.slice(0, 60), limit: Number(req.query.limit) || 100 })),
  );
  api.get('/transactions/:id', (req, res) => res.json(svc.getTx(ws(req), req.params.id)));

  api.get('/cards', (req, res) => res.json(svc.listCards(ws(req))));
  api.post('/cards', (req, res) => {
    const b = z.object({ nickname: z.string().trim().min(2).max(40), holder: z.string().trim().min(2).max(60), currency: ccy, limit: money }).parse(req.body);
    res.status(201).json(svc.issueCard(ws(req), b));
  });
  api.patch('/cards/:id', (req, res) => {
    const b = z.object({ status: z.enum(['active', 'frozen']) }).parse(req.body);
    res.json(svc.setCardStatus(ws(req), req.params.id, b.status));
  });
  api.post('/cards/:id/spend', (req, res) => {
    const b = z.object({ amount: money.optional(), merchant: z.string().max(40).optional() }).parse(req.body ?? {});
    res.status(201).json(svc.spendOnCard(ws(req), req.params.id, b.amount, b.merchant));
  });

  api.post('/reset', (req, res) => {
    resetWorkspace(ws(req));
    res.json({ ok: true });
  });

  app.use('/api', api);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found', code: 'not_found' }));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
    if (err instanceof ZodError) {
      const i = err.issues[0];
      return res.status(400).json({ error: `${i.path.join('.') || 'body'}: ${i.message}`, code: 'validation' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong', code: 'internal' });
  });
  return app;
}

/** The Express app is default-exported; api/index.ts (the Vercel Function) imports it. */
const app = createApp();
export default app;
