import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import Nav from '../components/Nav';
import { api, ApiError, type Beneficiary, type Card, type Flow, type Quote, type TransferPreview, type Tx, type Wallets } from '../lib/api';
import { ago, COUNTRIES, flagOf, money, rateFmt, sym } from '../lib/format';
import { useCountUp, useReveal, withViewTransition } from '../lib/hooks';

const TABS = [
  { id: 'overview', label: 'Overview', icon: '◎' },
  { id: 'convert', label: 'Convert', icon: '⇄' },
  { id: 'pay', label: 'Pay', icon: '↗' },
  { id: 'cards', label: 'Cards', icon: '▭' },
  { id: 'activity', label: 'Activity', icon: '≡' },
] as const;
type TabId = (typeof TABS)[number]['id'];
const WALLET_COLORS = ['lime', 'lilac', 'tangerine', 'sky', 'mint', 'pink', 'sand'];

type Toast = { id: number; kind: 'ok' | 'err'; text: string };

export default function Dashboard() {
  const loc = useLocation();
  const navigate = useNavigate();
  const tab = (loc.pathname.split('/')[2] || 'overview') as TabId;
  const [base, setBase] = useState('USD');
  const [wallets, setWallets] = useState<Wallets | null>(null);
  const [tick, setTick] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [loadErr, setLoadErr] = useState('');

  const toast = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  useEffect(() => {
    api<Wallets>(`/wallets?base=${base}`).then((w) => { setWallets(w); setLoadErr(''); }).catch((e) => setLoadErr(e.message));
  }, [base, tick]);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  const go = (id: TabId) => withViewTransition(() => flushSync(() => navigate(id === 'overview' ? '/app' : `/app/${id}`)));
  const idx = TABS.findIndex((t) => t.id === tab);

  return (
    <div className="dash">
      <a href="#panel" className="skip">Skip to content</a>
      <Nav app />
      <div className="dash__head">
        <div>
          <p className="mono kicker">NIMBUS GOODS PVT LTD · DEMO WORKSPACE</p>
          <h1>Good evening, <em className="serif">Priya.</em></h1>
        </div>
        <button className="btn btn--ghost btn--sm" onClick={async () => { await api('/reset', { method: 'POST' }); refresh(); toast('ok', 'Workspace reset to the demo data'); }}>
          ↺ Reset demo
        </button>
      </div>
      <nav className="tabs" aria-label="Dashboard sections" style={{ ['--i' as string]: idx, ['--n' as string]: TABS.length }}>
        <span className="tabs__pill" aria-hidden="true" />
        {TABS.map((t) => (
          <button key={t.id} className={`tabs__btn ${t.id === tab ? 'is-on' : ''}`} aria-current={t.id === tab ? 'page' : undefined} onClick={() => go(t.id)}>
            <span aria-hidden="true">{t.icon}</span> {t.label}
          </button>
        ))}
      </nav>
      {loadErr && <p className="alert" role="alert">Couldn’t reach the API: {loadErr}</p>}
      <main id="panel" className="panel" style={{ viewTransitionName: 'panel' }}>
        {tab === 'overview' && <Overview wallets={wallets} base={base} setBase={setBase} tick={tick} go={go} />}
        {tab === 'convert' && <Convert wallets={wallets} refresh={refresh} toast={toast} />}
        {tab === 'pay' && <Pay wallets={wallets} refresh={refresh} toast={toast} tick={tick} />}
        {tab === 'cards' && <Cards refresh={refresh} toast={toast} />}
        {tab === 'activity' && <Activity tick={tick} />}
      </main>
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast toast--${t.kind}`}>{t.kind === 'ok' ? '✓' : '!'} {t.text}</div>)}
      </div>
      <footer className="footer footer--app">
        <p>Inspired by <a href="https://www.airwallex.com" target="_blank" rel="noreferrer">Airwallex</a>, educational clone. Simulated money only.</p>
      </footer>
    </div>
  );
}

/* ---------------- Overview ---------------- */
function Overview({ wallets, base, setBase, tick, go }: { wallets: Wallets | null; base: string; setBase: (b: string) => void; tick: number; go: (t: TabId) => void }) {
  const [flow, setFlow] = useState<Flow[]>([]);
  const [recent, setRecent] = useState<Tx[]>([]);
  useEffect(() => {
    api<Flow[]>('/cashflow').then(setFlow).catch(() => {});
    api<Tx[]>('/transactions?limit=6').then(setRecent).catch(() => {});
  }, [tick]);
  useReveal([wallets, flow.length]);
  const total = useCountUp(wallets?.total ?? 0);
  const bases = ['USD', 'EUR', 'GBP', 'INR'];
  const max = Math.max(1, ...flow.flatMap((f) => [f.in, f.out]));
  const sums = flow.reduce((a, f) => ({ in: a.in + f.in, out: a.out + f.out }), { in: 0, out: 0 });

  return (
    <div className="overview">
      <section className="balance-card reveal" aria-label="Total balance">
        <div className="balance-card__top">
          <span className="mono">TOTAL BALANCE · {wallets?.wallets.length ?? '–'} WALLETS</span>
          <div className="seg" role="radiogroup" aria-label="Base currency" style={{ ['--i' as string]: bases.indexOf(base), ['--n' as string]: bases.length }}>
            <span className="seg__pill" aria-hidden="true" />
            {bases.map((b) => (
              <button key={b} role="radio" aria-checked={b === base} className={b === base ? 'is-on' : ''} onClick={() => setBase(b)}>{b}</button>
            ))}
          </div>
        </div>
        <p className="balance-card__total">{wallets ? money(total, base) : '—'}</p>
        <div className="balance-card__actions">
          <button className="btn btn--lime btn--sm" onClick={() => go('convert')}>⇄ Convert</button>
          <button className="btn btn--glass btn--sm" onClick={() => go('pay')}>↗ Send money</button>
          <button className="btn btn--glass btn--sm" onClick={() => go('cards')}>▭ Cards</button>
        </div>
        <span className="balance-card__orb" aria-hidden="true" />
      </section>

      <section className="wallets stagger" aria-label="Currency wallets">
        {(wallets?.wallets ?? []).map((w, i) => (
          <article key={w.currency} className={`wallet wallet--${WALLET_COLORS[i % WALLET_COLORS.length]}`}>
            <div className="wallet__top"><span className="wallet__flag" aria-hidden="true">{w.flag}</span><span className="mono">{w.currency}</span></div>
            <p className="wallet__bal">{money(w.balance, w.currency, { compact: true })}</p>
            <p className="wallet__sub">{w.name}{w.currency !== base && <> · ≈ {money(w.inBase, base, { compact: true })}</>}</p>
          </article>
        ))}
      </section>

      <section className="flow reveal" aria-labelledby="flow-title">
        <div className="flow__head">
          <h2 id="flow-title">Cash flow · 14 days</h2>
          <div className="legend mono"><span className="dot dot--in" /> IN {money(sums.in, 'USD', { compact: true })} <span className="dot dot--out" /> OUT {money(sums.out, 'USD', { compact: true })}</div>
        </div>
        <div className="chart" role="img" aria-label={`Money in ${money(sums.in, 'USD')} and out ${money(sums.out, 'USD')} over 14 days, in USD`}>
          {flow.map((f) => (
            <div className="chart__col" key={f.date} title={`${f.date}: in $${f.in.toLocaleString()} · out $${f.out.toLocaleString()}`}>
              <div className="chart__bars">
                <span className="pillbar pillbar--in" style={{ height: `${Math.max(3, (f.in / max) * 100)}%` }} />
                <span className="pillbar pillbar--out" style={{ height: `${Math.max(3, (f.out / max) * 100)}%` }} />
              </div>
              <span className="chart__lbl mono">{new Date(f.date).toLocaleDateString('en-GB', { day: '2-digit' })}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="recent reveal" aria-labelledby="recent-title">
        <div className="flow__head"><h2 id="recent-title">Latest activity</h2><button className="link" onClick={() => go('activity')}>See all →</button></div>
        <TxList items={recent} />
      </section>
    </div>
  );
}

/* ---------------- Transactions list ---------------- */
const TYPE_META: Record<Tx['type'], { icon: string; label: string; cls: string }> = {
  deposit: { icon: '↓', label: 'Money in', cls: 'mint' },
  convert: { icon: '⇄', label: 'Conversion', cls: 'lilac' },
  payout: { icon: '↗', label: 'Payout', cls: 'tangerine' },
  card: { icon: '▭', label: 'Card', cls: 'sky' },
};
function TxList({ items }: { items: Tx[] }) {
  if (!items.length) return <p className="empty">Nothing here yet.</p>;
  return (
    <ul className="txlist">
      {items.map((t) => {
        const m = TYPE_META[t.type];
        const amount =
          t.type === 'deposit' ? <b className="pos">+{money(t.credit_amount ?? 0, t.credit_ccy!)}</b>
          : t.type === 'convert' ? <b>{money(t.debit_amount ?? 0, t.debit_ccy!)} → {money(t.credit_amount ?? 0, t.credit_ccy!)}</b>
          : <b className="neg">−{money(t.debit_amount ?? 0, t.debit_ccy!)}</b>;
        return (
          <li key={t.id} className="tx">
            <span className={`tx__icon bg--${m.cls}`} aria-hidden="true">{m.icon}</span>
            <div className="tx__main">
              <p className="tx__title">{t.description}</p>
              <p className="tx__meta mono">{m.label}{t.counterparty ? ` · ${t.counterparty}` : ''}{t.rail ? ` · ${t.rail}` : ''} · {ago(t.created_at)}</p>
            </div>
            <div className="tx__amt">
              {amount}
              <span className={`status status--${t.status}`}>{t.status === 'processing' ? '◌ processing' : '● completed'}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------- Convert ---------------- */
function Convert({ wallets, refresh, toast }: { wallets: Wallets | null; refresh: () => void; toast: (k: Toast['kind'], t: string) => void }) {
  const [sell, setSell] = useState('USD');
  const [buy, setBuy] = useState('EUR');
  const [amount, setAmount] = useState('2500');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const all = ['USD', 'EUR', 'GBP', 'INR', 'AUD', 'SGD', 'JPY', 'CAD', 'AED', 'HKD'];
  const avail = wallets?.wallets.find((w) => w.currency === sell)?.balance ?? 0;

  useEffect(() => {
    if (!quote) return;
    const t = setInterval(() => setLeft(Math.max(0, Math.ceil((quote.expiresAt - Date.now()) / 1000))), 250);
    setLeft(Math.ceil((quote.expiresAt - Date.now()) / 1000));
    return () => clearInterval(t);
  }, [quote]);
  useEffect(() => { setQuote(null); setErr(''); }, [sell, buy, amount]);

  const getQuote = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true); setErr('');
    try { setQuote(await api<Quote>('/quotes', { body: { sell, buy, amount: Number(amount) } })); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!quote) return;
    setBusy(true);
    try {
      await api('/conversions', { body: { quoteId: quote.id } });
      toast('ok', `Converted ${money(quote.sellAmount, quote.sell)} → ${money(quote.buyAmount, quote.buy)}`);
      setQuote(null); refresh();
    } catch (x) {
      const e = x as ApiError;
      setErr(e.message); toast('err', e.message);
      if (e.code === 'quote_expired') setQuote(null);
    } finally { setBusy(false); }
  };
  const expired = quote && left <= 0;
  const C = 2 * Math.PI * 26;

  return (
    <div className="two-col">
      <form className="card form reveal in" onSubmit={getQuote} aria-labelledby="cv-title">
        <h2 id="cv-title">Convert between wallets</h2>
        <p className="muted">Rates are mid-market + 0.3%. Every quote is locked for 30 seconds.</p>
        <div className="field-row">
          <label className="field"><span className="mono">SELL</span>
            <select value={sell} onChange={(e) => setSell(e.target.value)}>{all.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <button type="button" className="swap" aria-label="Swap currencies" onClick={() => { setSell(buy); setBuy(sell); }}>⇄</button>
          <label className="field"><span className="mono">BUY</span>
            <select value={buy} onChange={(e) => setBuy(e.target.value)}>{all.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
        </div>
        <label className="field"><span className="mono">AMOUNT TO SELL ({sell})</span>
          <div className="money-input"><span>{sym(sell)}</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} aria-describedby="avail" /></div>
        </label>
        <p id="avail" className="mono muted small">AVAILABLE {money(avail, sell)} <button type="button" className="link" onClick={() => setAmount(String(avail))}>Use max</button></p>
        <button className="btn btn--ink" disabled={busy || !Number(amount)}>{busy && !quote ? 'Getting rate…' : 'Get a locked rate'}</button>
        {err && <p className="alert" role="alert">{err}</p>}
      </form>

      <section className={`card quote reveal in ${quote ? 'quote--on' : ''}`} aria-live="polite" aria-labelledby="q-title">
        <h2 id="q-title">Your quote</h2>
        {!quote ? (
          <div className="quote__empty"><span className="big-emoji" aria-hidden="true">🪙</span><p>Pick a pair and amount, then grab a locked rate.</p></div>
        ) : (
          <>
            <div className="quote__lock">
              <svg viewBox="0 0 60 60" width="64" height="64" aria-hidden="true">
                <circle cx="30" cy="30" r="26" className="ring-bg" />
                <circle cx="30" cy="30" r="26" className="ring" strokeDasharray={C} strokeDashoffset={C * (1 - left / 30)} />
              </svg>
              <div><p className="mono small">{expired ? 'RATE EXPIRED' : 'RATE LOCKED FOR'}</p><p className="quote__secs">{expired ? '—' : `${left}s`}</p></div>
            </div>
            <dl className="quote__dl">
              <div><dt>You sell</dt><dd>{money(quote.sellAmount, quote.sell)}</dd></div>
              <div><dt>You get</dt><dd className="big">{money(quote.buyAmount, quote.buy)}</dd></div>
              <div><dt>Rate</dt><dd className="mono">1 {quote.sell} = {rateFmt(quote.rate)} {quote.buy}</dd></div>
              <div><dt>Mid-market</dt><dd className="mono">{rateFmt(quote.midRate)}</dd></div>
              <div><dt>Bank would give</dt><dd>{money(quote.bankAmount, quote.buy)}</dd></div>
            </dl>
            <p className="save-pill">You save {money(quote.savedVsBank, quote.buy)} vs a 3% bank spread</p>
            {expired
              ? <button className="btn btn--lime" onClick={() => getQuote()}>Refresh rate</button>
              : <button className="btn btn--lime" onClick={confirm} disabled={busy}>{busy ? 'Converting…' : 'Confirm conversion'}</button>}
          </>
        )}
      </section>
    </div>
  );
}

/* ---------------- Pay ---------------- */
function Pay({ wallets, refresh, toast, tick }: { wallets: Wallets | null; refresh: () => void; toast: (k: Toast['kind'], t: string) => void; tick: number }) {
  const [bens, setBens] = useState<Beneficiary[]>([]);
  const [sel, setSel] = useState<string>('');
  const [source, setSource] = useState('');
  const [amount, setAmount] = useState('500');
  const [ref, setRef] = useState('');
  const [preview, setPreview] = useState<TransferPreview | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [sent, setSent] = useState<Tx | null>(null);
  const [, force] = useState(0);
  const ben = bens.find((b) => b.id === sel);

  useEffect(() => {
    api<Beneficiary[]>('/beneficiaries').then((b) => { setBens(b); if (!sel && b[0]) { setSel(b[0].id); setSource(b[0].currency === 'JPY' ? 'USD' : b[0].currency); } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  useEffect(() => {
    if (!sel || !source || !(Number(amount) > 0)) { setPreview(null); return; }
    const t = setTimeout(() => {
      api<TransferPreview>('/transfers/preview', { body: { beneficiaryId: sel, sourceCcy: source, amount: Number(amount) } })
        .then((p) => { setPreview(p); setErr(''); }).catch((e) => setErr(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [sel, source, amount, tick]);

  useEffect(() => {
    if (!sent || sent.status === 'completed') return;
    const t = setInterval(async () => {
      force((n) => n + 1);
      if (sent.settles_at && Date.now() >= sent.settles_at) {
        const fresh = await api<Tx>(`/transactions/${sent.id}`).catch(() => null);
        if (fresh) setSent(fresh);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [sent]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const tx = await api<Tx>('/transfers', { body: { beneficiaryId: sel, sourceCcy: source, amount: Number(amount), reference: ref || undefined } });
      setSent(tx); refresh(); toast('ok', `Payment to ${ben?.name} is on its way`);
    } catch (x) { setErr((x as Error).message); toast('err', (x as Error).message); }
    finally { setBusy(false); }
  };

  const pct = sent?.settles_at ? Math.min(100, ((Date.now() - sent.created_at) / (sent.settles_at - sent.created_at)) * 100) : 0;
  const done = sent?.status === 'completed' || pct >= 100;

  return (
    <div className="pay">
      <section className="bens reveal in" aria-labelledby="bens-title">
        <div className="flow__head"><h2 id="bens-title">Who are you paying?</h2><button className="btn btn--ghost btn--sm" onClick={() => setAdding((a) => !a)}>{adding ? 'Close' : '+ New beneficiary'}</button></div>
        {adding && <AddBeneficiary onDone={(b) => { setBens((x) => [...x, b]); setSel(b.id); setSource(b.currency); setAdding(false); toast('ok', `${b.name} added`); }} />}
        <div className="bens__grid" role="radiogroup" aria-label="Beneficiaries">
          {bens.map((b) => (
            <button key={b.id} role="radio" aria-checked={b.id === sel} className={`ben ${b.id === sel ? 'is-on' : ''}`}
              onClick={() => { setSel(b.id); setSource(wallets?.wallets.some((w) => w.currency === b.currency && w.balance > 0) ? b.currency : 'USD'); setSent(null); }}>
              <span className="ben__avatar" aria-hidden="true">{b.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span>
              <span className="ben__name">{b.name}</span>
              <span className="ben__meta mono">{flagOf(b.country)} {b.currency} · {b.bank}</span>
              <span className="ben__acct mono">{b.account_mask}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="two-col">
        <form className="card form" onSubmit={send} aria-labelledby="send-title">
          <h2 id="send-title">Send {ben ? <>to <em className="serif">{ben.name}</em></> : 'money'}</h2>
          <label className="field"><span className="mono">THEY RECEIVE ({ben?.currency ?? '—'})</span>
            <div className="money-input"><span>{ben ? sym(ben.currency) : ''}</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} /></div>
          </label>
          <label className="field"><span className="mono">PAY FROM WALLET</span>
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              {(wallets?.wallets ?? []).map((w) => <option key={w.currency} value={w.currency}>{w.flag} {w.currency} · {money(w.balance, w.currency)}</option>)}
            </select>
          </label>
          <label className="field"><span className="mono">REFERENCE (OPTIONAL)</span>
            <input value={ref} maxLength={80} onChange={(e) => setRef(e.target.value)} placeholder="e.g. Invoice #2291" />
          </label>
          <button className="btn btn--ink" disabled={busy || !preview}>{busy ? 'Sending…' : preview ? `Send ${money(preview.deliverAmount, preview.deliverCcy)}` : 'Send'}</button>
          {err && <p className="alert" role="alert">{err}</p>}
        </form>

        <section className="card summary" aria-live="polite" aria-labelledby="sum-title">
          <h2 id="sum-title">{sent ? 'Payment tracker' : 'Before you send'}</h2>
          {sent ? (
            <div className="tracker">
              <p className="tracker__amt">{money(sent.credit_amount ?? 0, sent.credit_ccy!)}</p>
              <p className="mono muted small">TO {sent.counterparty?.toUpperCase()} · {sent.rail}</p>
              <div className="truck-track"><div className="truck-track__fill" style={{ width: `${done ? 100 : pct}%` }} /><span className="truck" style={{ left: `${done ? 100 : pct}%` }} aria-hidden="true">✈︎</span></div>
              <ol className="timeline">
                <li className="is-done">Payment created · debited {money(sent.debit_amount ?? 0, sent.debit_ccy!)}</li>
                <li className={pct > 30 || done ? 'is-done' : ''}>Sent on {sent.rail}</li>
                <li className={done ? 'is-done' : ''}>{done ? 'Delivered 🎉' : 'Arriving…'}</li>
              </ol>
              <button className="btn btn--ghost btn--sm" onClick={() => setSent(null)}>Send another</button>
            </div>
          ) : preview ? (
            <dl className="quote__dl">
              <div><dt>Rail</dt><dd><span className={`rail ${preview.rail.startsWith('LOCAL') ? 'rail--local' : 'rail--swift'}`}>{preview.rail}</span></dd></div>
              <div><dt>They receive</dt><dd className="big">{money(preview.deliverAmount, preview.deliverCcy)}</dd></div>
              {preview.sourceCcy !== preview.deliverCcy && <div><dt>FX rate</dt><dd className="mono">1 {preview.sourceCcy} = {rateFmt(preview.rate)} {preview.deliverCcy}</dd></div>}
              <div><dt>Transfer fee</dt><dd>{preview.fee ? money(preview.fee, preview.sourceCcy) : 'Free 🎉'}</dd></div>
              <div><dt>Total debit</dt><dd>{money(preview.totalDebit, preview.sourceCcy)}</dd></div>
              <div><dt>Arrives</dt><dd>{preview.eta}</dd></div>
              {preview.available < preview.totalDebit && <p className="alert">Not enough {preview.sourceCcy}. Convert first or pick another wallet.</p>}
            </dl>
          ) : <p className="muted">Pick a beneficiary and amount to see the rail, fee and arrival time.</p>}
        </section>
      </div>
    </div>
  );
}

function AddBeneficiary({ onDone }: { onDone: (b: Beneficiary) => void }) {
  const [f, setF] = useState({ name: '', country: 'US', currency: 'USD', bank: '', account: '', email: '' });
  const [err, setErr] = useState('');
  const local: Record<string, string> = { US: 'USD', GB: 'GBP', DE: 'EUR', FR: 'EUR', IN: 'INR', AU: 'AUD', SG: 'SGD', JP: 'JPY', CA: 'CAD', HK: 'HKD', AE: 'AED' };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try { onDone(await api<Beneficiary>('/beneficiaries', { body: f })); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <form className="card form addben" onSubmit={submit} aria-label="New beneficiary">
      <div className="grid3">
        <label className="field"><span className="mono">NAME</span><input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Acme Supplies Ltd" /></label>
        <label className="field"><span className="mono">COUNTRY</span>
          <select value={f.country} onChange={(e) => setF({ ...f, country: e.target.value, currency: local[e.target.value] ?? f.currency })}>
            {Object.entries(COUNTRIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="field"><span className="mono">CURRENCY</span>
          <select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>
            {['USD', 'EUR', 'GBP', 'INR', 'AUD', 'SGD', 'JPY', 'CAD', 'AED', 'HKD'].map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="field"><span className="mono">BANK</span><input required value={f.bank} onChange={(e) => setF({ ...f, bank: e.target.value })} placeholder="Bank name" /></label>
        <label className="field"><span className="mono">ACCOUNT / IBAN</span><input required value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })} placeholder="Only the last 4 are stored" /></label>
        <label className="field"><span className="mono">EMAIL (OPTIONAL)</span><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      </div>
      <p className="muted small">Local currency for the country = free local rail. Anything else goes over SWIFT ($15 fee).</p>
      <button className="btn btn--lime btn--sm">Save beneficiary</button>
      {err && <p className="alert" role="alert">{err}</p>}
    </form>
  );
}

/* ---------------- Cards ---------------- */
function Cards({ refresh, toast }: { refresh: () => void; toast: (k: Toast['kind'], t: string) => void }) {
  const [cards, setCards] = useState<Card[]>([]);
  const [f, setF] = useState({ nickname: '', holder: '', currency: 'USD', limit: '1000' });
  const load = useCallback(() => api<Card[]>('/cards').then(setCards).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);

  const tilt = (e: React.PointerEvent<HTMLElement>) => {
    const el = e.currentTarget, r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--rx', `${-y * 12}deg`); el.style.setProperty('--ry', `${x * 14}deg`);
    el.style.setProperty('--gx', `${(x + 0.5) * 100}%`); el.style.setProperty('--gy', `${(y + 0.5) * 100}%`);
  };
  const untilt = (e: React.PointerEvent<HTMLElement>) => { e.currentTarget.style.setProperty('--rx', '0deg'); e.currentTarget.style.setProperty('--ry', '0deg'); };

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast('ok', ok); load(); refresh(); } catch (x) { toast('err', (x as Error).message); }
  };

  return (
    <div className="cards-page">
      <div className="cards-grid">
        {cards.map((c) => {
          const pct = Math.min(100, (c.spent / c.limit_amount) * 100);
          return (
            <article key={c.id} className={`vcard-wrap ${c.status === 'frozen' ? 'is-frozen' : ''}`}>
              <div className={`vcard vcard--${c.color}`} onPointerMove={tilt} onPointerLeave={untilt}>
                <div className="vcard__top"><span className="mono">AIRFLUX · VIRTUAL</span><span className="vcard__chip" aria-hidden="true" /></div>
                <p className="vcard__num mono">•••• •••• •••• {c.last4}</p>
                <div className="vcard__bottom"><span>{c.holder}</span><span className="mono">{c.currency}</span></div>
                {c.status === 'frozen' && <span className="vcard__ice" aria-hidden="true">❄ FROZEN</span>}
              </div>
              <div className="vcard__info">
                <h3>{c.nickname}</h3>
                <div className="limit"><div className="limit__fill" style={{ width: `${pct}%` }} /></div>
                <p className="mono small">{money(c.spent, c.currency)} of {money(c.limit_amount, c.currency)} spent</p>
                <div className="row">
                  <button className="btn btn--ghost btn--sm" onClick={() => act(() => api(`/cards/${c.id}`, { method: 'PATCH', body: { status: c.status === 'active' ? 'frozen' : 'active' } }), c.status === 'active' ? 'Card frozen' : 'Card unfrozen')}>
                    {c.status === 'active' ? '❄ Freeze' : '☀ Unfreeze'}
                  </button>
                  <button className="btn btn--ink btn--sm" onClick={() => act(() => api(`/cards/${c.id}/spend`, { body: {} }), 'Test purchase approved')}>Simulate purchase</button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <form className="card form issue" aria-labelledby="issue-title" onSubmit={(e) => {
        e.preventDefault();
        act(() => api('/cards', { body: { ...f, limit: Number(f.limit) } }), `Card “${f.nickname}” issued`).then(() => setF({ ...f, nickname: '', holder: '' }));
      }}>
        <h2 id="issue-title">Issue a virtual card</h2>
        <div className="grid3">
          <label className="field"><span className="mono">NICKNAME</span><input required minLength={2} value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} placeholder="Design tools" /></label>
          <label className="field"><span className="mono">CARDHOLDER</span><input required minLength={2} value={f.holder} onChange={(e) => setF({ ...f, holder: e.target.value })} placeholder="Full name" /></label>
          <label className="field"><span className="mono">CURRENCY</span><select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{['USD', 'EUR', 'GBP', 'INR', 'AUD', 'SGD'].map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="field"><span className="mono">MONTHLY LIMIT</span><input inputMode="decimal" value={f.limit} onChange={(e) => setF({ ...f, limit: e.target.value.replace(/[^0-9.]/g, '') })} /></label>
        </div>
        <button className="btn btn--lime">Issue card ✦</button>
      </form>
    </div>
  );
}

/* ---------------- Activity ---------------- */
function Activity({ tick }: { tick: number }) {
  const [type, setType] = useState('all');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Tx[]>([]);
  const timer = useRef<number>();
  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      api<Tx[]>(`/transactions?type=${type}&q=${encodeURIComponent(q)}`).then(setItems).catch(() => {});
    }, 200);
  }, [type, q, tick]);
  const types = ['all', 'deposit', 'convert', 'payout', 'card'];
  const labels: Record<string, string> = { all: 'All', deposit: 'In', convert: 'FX', payout: 'Payouts', card: 'Cards' };
  const totals = useMemo(() => ({ n: items.length, processing: items.filter((i) => i.status === 'processing').length }), [items]);
  return (
    <section className="card activity" aria-labelledby="act-title">
      <div className="flow__head">
        <h2 id="act-title">Activity <span className="mono muted small">{totals.n} ITEMS{totals.processing ? ` · ${totals.processing} PROCESSING` : ''}</span></h2>
      </div>
      <div className="filters">
        <div className="seg seg--light" role="radiogroup" aria-label="Filter by type" style={{ ['--i' as string]: types.indexOf(type), ['--n' as string]: types.length }}>
          <span className="seg__pill" aria-hidden="true" />
          {types.map((t) => <button key={t} role="radio" aria-checked={t === type} className={t === type ? 'is-on' : ''} onClick={() => setType(t)}>{labels[t]}</button>)}
        </div>
        <label className="search"><span className="sr-only">Search activity</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search payee, currency, note…" /></label>
      </div>
      <TxList items={items} />
    </section>
  );
}
