# ✈️ Airflux: Airwallex-inspired global business account (educational clone)

> **Educational clone.** Airflux is a learning project inspired by [Airwallex](https://www.airwallex.com), the global payments and business-account platform founded by Jack Zhang and team. It is **not affiliated with or endorsed by Airwallex**. All names, code, copy and visuals here are original. No real money moves, and FX rates are simulated around real mid-market levels.
>
> Found via the [ARR Founder leaderboard](https://arrfounder.com/) (Jack Zhang, Airwallex, #1 by ARR).

**Live demo:** https://airwallex-clone.vercel.app (to be imported on Vercel)

![Airflux landing page](docs/screenshots/landing-desktop.png)

## What the original does
Airwallex gives businesses one account to collect, hold, convert and pay out money in many currencies. It offers near-interbank FX, local payout rails in dozens of countries, multi-currency virtual and physical cards, and APIs for embedding finance. The pitch is simple: cross-border money should cost and feel like local money.

## What this clone does (working end to end)
| Area | What you can do |
|---|---|
| 🌍 **Interactive landing** | A canvas dot-globe hero: drag to spin, click a city to "route" a payment (a coin flies along a great-circle arc), scroll to speed it up. Live HUD labels, a mid-market rate marquee, a bank-vs-Airflux FX calculator and a sticky "how it works" story. |
| 👛 **Multi-currency wallets** | 7 seeded wallets (USD, EUR, GBP, INR, AUD, SGD, JPY) with the total shown in USD, EUR, GBP or INR via a sliding pill toggle. Includes a 14-day cash-flow pill-bar chart. |
| 🔁 **Mid-market FX** | Request a quote (mid-market − 0.3%), watch a 30-second rate-lock ring count down, see savings against a 3% bank spread, then confirm. Both balances update atomically. Expired or reused quotes are rejected. |
| ↗️ **Payouts** | Pick or add a beneficiary. Airflux picks a **free local rail** (SEPA, FPS, ACH, IMPS, NPP, FAST, Zengin…) when the currency matches the country, or SWIFT with a $15 fee. You see the FX rate, fee, total debit and ETA first, then track the payment until it's delivered. |
| 💳 **Virtual cards** | Issue cards with monthly limits, freeze or unfreeze them, and simulate purchases. Limits, frozen cards and empty wallets cause declines. The cards tilt toward your cursor. |
| 🧾 **Activity** | A searchable, filterable feed of deposits, conversions, payouts and card spend, with rail, fee and processing/completed status. |
| 🧪 **Sandbox per visitor** | Each browser gets its own seeded workspace (id in localStorage), and **Reset demo** restores it. No sign-up. |

## Design & motion
Fintech + acid-lime + cinematic-dark style families (refero.design), mixed with a candy bento palette: lime `#D7FF3A`, lilac `#B9A8FF`, tangerine `#FF8A3D`, sky `#7FB4FF` and mint `#9FF0C8` on ink `#0D0E12` and cream `#F4F1E8`. Type is Space Grotesk with Instrument Serif accents and JetBrains Mono HUD labels.
- timq.xyz-style interactive hero with mono telemetry labels, "Scroll to continue" and edition tags
- Lenis smooth scroll, fade/rise/blur reveals, clip-path section wipes and staggered bento tiles
- A frosted pill nav that shrinks on scroll, marquee strips, magnetic CTAs and morphing hover states
- View Transitions between dashboard tabs, a sliding tab indicator, count-up balances and charts that draw in
- Fully responsive (tested at 1280 px and 390 px), WCAG AA colour contrast, keyboard focus styles and a skip link
- `prefers-reduced-motion` turns off auto-spin, smooth scroll and animations

## Tech stack
- **Client:** React 18, TypeScript, Vite 5, React Router 6, Lenis, Canvas 2D (no UI kit)
- **Server:** Node, Express 4, better-sqlite3 (SQLite), Zod validation
- **Tests:** Vitest + Supertest (7 API tests: seeding, quotes and conversion, insufficient funds, local vs SWIFT payouts, card limits and freezing, validation, reset)
- **Deploy:** Vercel: static Vite client plus one Express Vercel Function (`api/index.ts`), configured in `vercel.json`

```
client/   React + Vite app (landing page + /app dashboard)
server/   Express API (src/app.ts is default-exported for Vercel), SQLite schema, seed and tests
```

### API overview
`GET /api/health` · `GET /api/rates` · `GET /api/wallets?base=EUR` · `GET /api/cashflow` · `POST /api/quotes` · `POST /api/conversions` · `GET|POST /api/beneficiaries` · `POST /api/transfers/preview` · `POST /api/transfers` · `GET /api/transactions?type=&q=` · `GET|POST /api/cards` · `PATCH /api/cards/:id` · `POST /api/cards/:id/spend` · `POST /api/reset`

Every workspace route reads the `x-workspace-id` header and seeds that workspace the first time it's used.

## Run locally
```bash
npm run install:all           # installs server/ and client/
npm run dev:api               # API on http://localhost:4000 (PORT to change)
npm run dev:web               # app on http://localhost:5173 (proxies /api; API_PORT to change)
npm test                      # API tests
```
The SQLite file defaults to `/tmp/airflux.sqlite`. Set `AIRFLUX_DB` to change it, or use `:memory:`.

## Deploy on Vercel
1. Import `payaswini126/airwallex-clone` in Vercel and name the project **airwallex-clone**.
2. **Framework Preset:** Other (or whatever Vercel shows; `vercel.json` sets `"framework": null`). **Root Directory:** `./` (leave it empty; do not pick `client` or `server`). Leave the build, output and install overrides off.
3. **Environment variables:** none are required.
4. Deploy. `vercel.json` installs with `npm ci --prefix server && npm ci --prefix client`, builds only the client (`npm run build`) and serves `client/dist`. The Express app runs as one Vercel Function, `api/index.ts`, which imports `server/src/app.ts`. `/api/*` is rewritten to that function (Express still sees the `/api/...` path), and every other path falls back to `index.html`.

Data lives in SQLite under `/tmp`, so it is per-instance and short-lived, which suits a sandbox demo. Every new instance reseeds itself automatically.

## Screenshots
| Dashboard | Convert (rate locked) |
|---|---|
| ![Dashboard](docs/screenshots/dashboard-overview.png) | ![Convert](docs/screenshots/convert-quote.png) |
| **Payouts with tracker** | **Virtual cards** |
| ![Pay](docs/screenshots/pay-tracker.png) | ![Cards](docs/screenshots/virtual-cards.png) |
| **Mobile landing** | **Mobile dashboard** |
| ![Mobile landing](docs/screenshots/landing-mobile.png) | ![Mobile dashboard](docs/screenshots/dashboard-mobile.png) |

## Credits
- Original product: [Airwallex](https://www.airwallex.com). Listing: [arrfounder.com](https://arrfounder.com/)
- Built by **Payaswini N** ([@payaswini126](https://github.com/payaswini126)) as a portfolio and learning project. MIT licensed (code only; the Airwallex name belongs to its owner).
