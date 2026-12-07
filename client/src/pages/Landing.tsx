import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Globe from '../components/Globe';
import Marquee from '../components/Marquee';
import Nav from '../components/Nav';
import { api, type Rate } from '../lib/api';
import { money, rateFmt } from '../lib/format';
import { useCountUp, useLenis, useMagnetic, useReveal } from '../lib/hooks';

function Stat({ value, suffix = '', prefix = '', label, decimals = 0 }: { value: number; suffix?: string; prefix?: string; label: string; decimals?: number }) {
  const [on, setOn] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const v = useCountUp(on ? value : 0, 1400);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect(); } });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="stat reveal" ref={ref}>
      <strong>{prefix}{v.toFixed(decimals)}{suffix}</strong>
      <span>{label}</span>
    </div>
  );
}

const FEATURES = [
  { cls: 'tile--lime span2', icon: '👛', title: 'Multi-currency wallets', text: 'Hold USD, EUR, GBP, INR, AUD, SGD, JPY and more in one account. See every balance, and the total, in the currency you think in.', chips: ['USD', 'EUR', 'GBP', 'INR', 'SGD'] },
  { cls: 'tile--lilac', icon: '🔁', title: 'Mid-market FX', text: 'Lock a quote for 30 seconds at the interbank rate plus a flat 0.3%. No surprise markups.' },
  { cls: 'tile--tangerine', icon: '🚀', title: 'Free local payouts', text: 'Pay suppliers over SEPA, FPS, ACH, IMPS, NPP and FAST with no transfer fee. SWIFT only when needed.' },
  { cls: 'tile--sky', icon: '💳', title: 'Virtual cards', text: 'Spin up a card per team or tool with its own limit. Freeze it in one tap.' },
  { cls: 'tile--mint', icon: '🧾', title: 'Live activity', text: 'Every conversion, payout and card swipe in one searchable feed, with rails and fees shown.' },
  { cls: 'tile--ink span2', icon: '📈', title: 'Cash flow at a glance', text: 'Money in vs money out for the last 14 days, across every currency, converted to one base.', chips: ['in', 'out', '14d'] },
];

const STEPS = [
  { n: '01', t: 'Collect like a local', d: 'Marketplace and store payouts land in the right currency wallet. No forced conversion on arrival.' },
  { n: '02', t: 'Convert when the rate is right', d: 'Ask for a quote, watch the 30-second lock count down, and confirm. Both balances update instantly.' },
  { n: '03', t: 'Pay out on local rails', d: 'Pick a beneficiary. Airflux picks the cheapest rail and shows the fee and arrival time before you send.' },
  { n: '04', t: 'Spend with guardrails', d: 'Hand out virtual cards with limits. Declines, freezes and spend all show up in the feed.' },
];

export default function Landing() {
  useLenis();
  useReveal();
  const [rates, setRates] = useState<Rate[]>([]);
  const [coords, setCoords] = useState({ lat: 1.29, lon: 103.85 });
  const [routed, setRouted] = useState(0);
  const [lastRoute, setLastRoute] = useState('Click a city to send a payment');
  const [amount, setAmount] = useState(10000);
  const [from, setFrom] = useState('USD');
  const [to, setTo] = useState('INR');
  const cta = useMagnetic<HTMLAnchorElement>(0.3);

  useEffect(() => {
    let alive = true;
    const load = () => api<{ rates: Rate[] }>('/rates').then((r) => alive && setRates(r.rates)).catch(() => {});
    load();
    const t = setInterval(load, 15000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const rateItems = useMemo(() => {
    const usd = rates.find((r) => r.currency === 'USD');
    if (!usd) return ['Loading live mid-market rates…'];
    return rates.filter((r) => r.currency !== 'USD').map((r) => (
      <><b>USD/{r.currency}</b> {rateFmt(r.perUsd)} <i className={r.perUsd >= 1 ? 'up' : 'down'}>{r.flag}</i></>
    ));
  }, [rates]);

  const calc = useMemo(() => {
    const a = rates.find((r) => r.currency === from), b = rates.find((r) => r.currency === to);
    if (!a || !b || from === to) return null;
    const mid = b.perUsd / a.perUsd;
    const bank = amount * mid * 0.97, flux = amount * mid * 0.997;
    return { mid, bank, flux, saved: flux - bank };
  }, [rates, from, to, amount]);

  const ccys = rates.map((r) => r.currency);

  return (
    <div className="landing">
      <a href="#main" className="skip">Skip to content</a>
      <Nav />
      <main id="main">
        <section className="hero" aria-labelledby="hero-title">
          <Globe
            onHover={(lat, lon) => setCoords({ lat, lon })}
            onRoute={(a, b) => { setRouted((n) => n + 1); setLastRoute(`${a.toUpperCase()} → ${b.toUpperCase()}`); }}
          />
          <div className="hud hud--tl mono" aria-hidden="true">
            <span className="blink">●</span> FX DESK // LIVE<br />
            LAT {Math.abs(coords.lat).toFixed(2)}° {coords.lat >= 0 ? 'N' : 'S'} · LON {Math.abs(coords.lon).toFixed(2)}° {coords.lon >= 0 ? 'E' : 'W'}
          </div>
          <div className="hud hud--tr mono">
            <span>PAYMENTS ROUTED</span>
            <strong aria-live="polite">{String(routed).padStart(3, '0')}</strong>
            <em>{lastRoute}</em>
          </div>
          <div className="hud hud--bl mono" aria-hidden="true">
            DIRECTIONS:<br />1. DRAG TO SPIN THE GLOBE<br />2. CLICK A CITY TO SEND MONEY<br />3. SCROLL TO SPEED IT UP
          </div>
          <div className="hero__copy">
            <p className="edition mono reveal">2026 EDITION · CLONE NO.01 · GLOBAL BUSINESS ACCOUNT</p>
            <h1 id="hero-title" className="reveal">
              Move money across borders like it’s <em className="serif">local.</em>
            </h1>
            <p className="hero__sub reveal">
              One account for 10 currencies, FX at mid-market + 0.3%, free local payouts and virtual cards. A working demo you can play with, no sign-up.
            </p>
            <div className="hero__ctas reveal">
              <Link to="/app" className="btn btn--lime">Open the demo dashboard ↗</Link>
              <a href="#fx" className="btn btn--glass">Compare FX fees</a>
            </div>
          </div>
          <span className="sticker sticker--a" aria-hidden="true">0.3% FX ✦</span>
          <span className="sticker sticker--b" aria-hidden="true">10 currencies</span>
          <span className="sticker sticker--c" aria-hidden="true">₹0 local fees</span>
          <a href="#story" className="scroll-cue mono"><span className="scroll-cue__line" aria-hidden="true" />Scroll to continue</a>
        </section>

        <Marquee items={rateItems} label="Live mid-market rates" />

        <section id="story" className="story">
          <p className="kicker mono reveal">§01 · THE HIDDEN TAX ON GOING GLOBAL</p>
          <h2 className="wipe">
            Your bank quietly keeps <em className="serif">~3%</em> every time you convert. We think that’s <span className="hl">absurd.</span>
          </h2>
          <div className="story__grid">
            <p className="reveal">A D2C brand in Bengaluru selling in the US, UK and EU gets paid in four currencies and pays suppliers in three more. Each hop through a traditional bank costs a wide FX spread plus a wire fee.</p>
            <p className="reveal">Airflux (a learning clone of a real global-account product) keeps balances in each currency, converts only when you choose at near-interbank rates, and pays out over local rails so the money arrives faster and costs less.</p>
          </div>
          <div className="stats">
            <Stat value={0.3} decimals={1} suffix="%" label="FX spread vs ~3% at a typical bank" />
            <Stat value={11} label="local payout rails, from SEPA to IMPS" />
            <Stat value={10} label="currencies in one account" />
            <Stat value={30} suffix="s" label="rate lock on every quote" />
          </div>
        </section>

        <section id="features" className="features">
          <div className="section-head">
            <p className="kicker mono reveal">§02 · PRODUCT</p>
            <h2 className="reveal">Everything a cross-border team needs, <em className="serif">in one place.</em></h2>
          </div>
          <div className="bento stagger">
            {FEATURES.map((f) => (
              <article key={f.title} className={`tile ${f.cls}`}>
                <span className="tile__icon" aria-hidden="true">{f.icon}</span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
                {f.chips && <div className="chips">{f.chips.map((c) => <span key={c} className="chip">{c}</span>)}</div>}
                <span className="tile__arrow" aria-hidden="true">↗</span>
              </article>
            ))}
          </div>
        </section>

        <section id="fx" className="fx">
          <div className="fx__copy">
            <p className="kicker mono reveal">§03 · FX CALCULATOR · LIVE RATES</p>
            <h2 className="reveal">See what your bank <em className="serif">keeps.</em></h2>
            <p className="reveal">Uses the same mid-market feed as the demo. Bank estimate assumes a 3% spread, Airflux applies 0.3%.</p>
          </div>
          <div className="fx__card reveal" aria-live="polite">
            <div className="fx__row">
              <label>
                <span className="mono">YOU SEND</span>
                <input type="number" min={1} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))} />
              </label>
              <label>
                <span className="mono">FROM</span>
                <select value={from} onChange={(e) => setFrom(e.target.value)}>{ccys.map((c) => <option key={c}>{c}</option>)}</select>
              </label>
              <button className="swap" aria-label="Swap currencies" onClick={() => { setFrom(to); setTo(from); }}>⇄</button>
              <label>
                <span className="mono">TO</span>
                <select value={to} onChange={(e) => setTo(e.target.value)}>{ccys.map((c) => <option key={c}>{c}</option>)}</select>
              </label>
            </div>
            {calc ? (
              <>
                <p className="mono fx__mid">MID-MARKET 1 {from} = {rateFmt(calc.mid)} {to}</p>
                <div className="bars">
                  <div className="bar"><span>Typical bank</span><div className="bar__track"><div className="bar__fill bar__fill--bank" style={{ width: '90%' }} /></div><b>{money(calc.bank, to)}</b></div>
                  <div className="bar"><span>Airflux</span><div className="bar__track"><div className="bar__fill bar__fill--flux" style={{ width: `${90 * (calc.flux / calc.bank)}%` }} /></div><b>{money(calc.flux, to)}</b></div>
                </div>
                <p className="fx__save">You keep <strong>{money(calc.saved, to)}</strong> more 🎉</p>
              </>
            ) : <p className="mono">{from === to ? 'Pick two different currencies.' : 'Loading rates…'}</p>}
          </div>
        </section>

        <section id="how" className="how">
          <div className="how__sticky">
            <p className="kicker mono">§04 · HOW IT WORKS</p>
            <h2>Four moves from <em className="serif">invoice</em> to <em className="serif">paid.</em></h2>
            <Link to="/app" className="btn btn--ink">Try each step in the demo</Link>
          </div>
          <ol className="how__steps">
            {STEPS.map((s) => (
              <li key={s.n} className="step wipe">
                <span className="step__n mono">{s.n}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </li>
            ))}
          </ol>
        </section>

        <Marquee reverse label="Supported local payout rails" items={['ACH 🇺🇸', 'SEPA 🇪🇺', 'FPS 🇬🇧', 'IMPS 🇮🇳', 'NPP 🇦🇺', 'FAST 🇸🇬', 'Zengin 🇯🇵', 'EFT 🇨🇦', 'FPS HK 🇭🇰', 'UAEFTS 🇦🇪', 'SWIFT 🌐']} />

        <section className="cta">
          <h2 className="reveal">Ready to take it for a <em className="serif">spin?</em></h2>
          <p className="reveal">A sandboxed workspace with $48k, €12.9k, £6.3k and ₹18.4 lakh is waiting. Break things, then hit reset.</p>
          <Link ref={cta} to="/app" className="btn btn--ink btn--xl">Open the demo dashboard ↗</Link>
        </section>
      </main>
      <footer className="footer">
        <p><strong>Inspired by <a href="https://www.airwallex.com" target="_blank" rel="noreferrer">Airwallex</a>, educational clone.</strong> Not affiliated with or endorsed by Airwallex. No real money moves; rates are simulated around real mid-market levels.</p>
        <p className="mono">Built by Payaswini N · <a href="https://github.com/payaswini126/airwallex-clone" target="_blank" rel="noreferrer">Source on GitHub</a></p>
      </footer>
    </div>
  );
}
