import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../src/app.js';

const WS = 'test-workspace-0001';
const api = () => ({
  get: (p: string) => request(app).get(p).set('x-workspace-id', WS),
  post: (p: string, b?: object) => request(app).post(p).set('x-workspace-id', WS).send(b ?? {}),
  patch: (p: string, b: object) => request(app).patch(p).set('x-workspace-id', WS).send(b),
});
const bal = async (c: string) => (await api().get('/api/wallets')).body.wallets.find((w: { currency: string }) => w.currency === c).balance as number;

describe('Airflux API', () => {
  it('health and rates', async () => {
    expect((await request(app).get('/api/health')).body.status).toBe('ok');
    const r = await request(app).get('/api/rates');
    expect(r.body.rates.length).toBe(10);
  });

  it('seeds a demo workspace with wallets, beneficiaries, cards and history', async () => {
    const w = await api().get('/api/wallets?base=EUR');
    expect(w.body.base).toBe('EUR');
    expect(w.body.wallets.length).toBeGreaterThanOrEqual(7);
    expect(w.body.total).toBeGreaterThan(0);
    expect((await api().get('/api/beneficiaries')).body.length).toBe(5);
    expect((await api().get('/api/cards')).body.length).toBe(3);
    expect((await api().get('/api/transactions')).body.length).toBeGreaterThan(10);
    expect((await api().get('/api/cashflow')).body.length).toBe(14);
  });

  it('quotes and converts at mid-market minus 0.3%, moving both balances', async () => {
    const usd0 = await bal('USD');
    const eur0 = await bal('EUR');
    const q = await api().post('/api/quotes', { sell: 'USD', buy: 'EUR', amount: 1000 });
    expect(q.status).toBe(201);
    expect(q.body.rate).toBeCloseTo(q.body.midRate * 0.997, 8);
    expect(q.body.savedVsBank).toBeGreaterThan(0);
    const c = await api().post('/api/conversions', { quoteId: q.body.id });
    expect(c.status).toBe(201);
    expect(await bal('USD')).toBeCloseTo(usd0 - 1000, 2);
    expect(await bal('EUR')).toBeCloseTo(eur0 + q.body.buyAmount, 2);
    expect((await api().post('/api/conversions', { quoteId: q.body.id })).status).toBe(409);
  });

  it('rejects conversions without enough funds', async () => {
    const q = await api().post('/api/quotes', { sell: 'JPY', buy: 'USD', amount: 5000 });
    const c = await api().post('/api/conversions', { quoteId: q.body.id });
    expect(c.status).toBe(422);
    expect(c.body.code).toBe('insufficient_funds');
  });

  it('pays a beneficiary on a local rail for free, and charges SWIFT when needed', async () => {
    const bens = (await api().get('/api/beneficiaries')).body;
    const lumen = bens.find((b: { name: string }) => b.name.startsWith('Lumen'));
    const eur0 = await bal('EUR');
    const t = await api().post('/api/transfers', { beneficiaryId: lumen.id, sourceCcy: 'EUR', amount: 250, reference: 'Invoice 42' });
    expect(t.status).toBe(201);
    expect(t.body.rail).toBe('LOCAL · SEPA');
    expect(t.body.fee).toBe(0);
    expect(t.body.status).toBe('processing');
    expect(await bal('EUR')).toBeCloseTo(eur0 - 250, 2);

    const nb = await api().post('/api/beneficiaries', { name: 'Gulf Traders', country: 'AE', currency: 'USD', bank: 'Emirates NBD', account: 'AE07 0331 2345 6789 0123 456' });
    expect(nb.status).toBe(201);
    const p = await api().post('/api/transfers/preview', { beneficiaryId: nb.body.id, sourceCcy: 'GBP', amount: 100 });
    expect(p.body.rail).toBe('SWIFT');
    expect(p.body.fee).toBeGreaterThan(0);
    expect(p.body.totalDebit).toBeCloseTo(p.body.sourceAmount + p.body.fee, 2);
  });

  it('issues, freezes and spends on virtual cards with limits', async () => {
    const card = (await api().post('/api/cards', { nickname: 'Test card', holder: 'Ada L', currency: 'USD', limit: 100 })).body;
    expect(card.status).toBe('active');
    const s = await api().post(`/api/cards/${card.id}/spend`, { amount: 60, merchant: 'Figma' });
    expect(s.status).toBe(201);
    expect(s.body.card.spent).toBe(60);
    expect((await api().post(`/api/cards/${card.id}/spend`, { amount: 60 })).body.code).toBe('over_limit');
    await api().patch(`/api/cards/${card.id}`, { status: 'frozen' });
    expect((await api().post(`/api/cards/${card.id}/spend`, { amount: 5 })).body.code).toBe('card_frozen');
  });

  it('validates input and can reset the workspace', async () => {
    expect((await api().post('/api/quotes', { sell: 'USD', buy: 'USD', amount: 10 })).status).toBe(400);
    expect((await api().post('/api/quotes', { sell: 'XXX', buy: 'USD', amount: 10 })).status).toBe(400);
    expect((await request(app).get('/api/wallets').set('x-workspace-id', 'bad id!')).status).toBe(400);
    await api().post('/api/reset');
    expect(await bal('USD')).toBe(48250);
  });
});
