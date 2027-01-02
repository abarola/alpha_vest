---
name: bayesdemon-financial-analysis
description: "Use BayesDemon public JSON dossiers and macro/sector datasets to perform evidence-based equity analysis (546 US stocks, SEC fundamentals, Return Anatomy, Reverse-DCF base rates, 13F consensus, and FOMC/macro regime)."
as_of: "2027-01-01"
source: "https://bayesdemon.com/"
---

# BayesDemon Financial Analysis Skill

All endpoints below are static, read-only, CORS-enabled (`Access-Control-Allow-Origin: *`), and contain **public market research only** (educational purposes; not investment advice).

- Dossiers index: `https://bayesdemon.com/data/dossiers/index.json`
- Single-stock dossier: `https://bayesdemon.com/data/dossiers/<SLUG>.json` (example: `https://bayesdemon.com/data/dossiers/NVDA-US.json`; preserve share-class dots such as `BRK.B-US`, `BRK.A-US`, `BF.B-US`)
- OpenAPI 3.1 spec: `https://bayesdemon.com/openapi.json`
- Compact site index: `https://bayesdemon.com/llms.txt`

## 6 Core Agent Workflows (1–2 HTTP Calls Each)

### 1. Single-Stock Fundamental Memo
Fetch `GET https://bayesdemon.com/data/dossiers/<TICKER>-US.json`.
This single ~6–9 KB JSON merges identity, live price/drawdown/MA context, Elo/TOPSIS/Ensemble/Clenow ranks, 6 pillar percentiles, 28 SEC fundamental metrics, last 5 fiscal years + TTM EPS/NI, 3Y/5Y/10Y Return Anatomy TSR drivers, Reverse-DCF implied growth & 1995–2026 base-rate odds, next earnings date, top 5 13F holders, GICS sector P/E regime, and current macro/FOMC context.

### 2. Side-by-Side Peer Comparison
Fetch both dossiers (`https://bayesdemon.com/data/dossiers/<T1>-US.json` and `https://bayesdemon.com/data/dossiers/<T2>-US.json`) and compare `fundamentals.pillars`, `fundamentals.metrics`, `market.fcfYieldPct`, `returnAnatomy.10y`, `expectations.10y`, and `catalysts.superinvestors13f`. Link humans to `https://bayesdemon.com/compare?a=<T1>&b=<T2>`.

### 3. Universe Screening & Idea Discovery
Fetch `GET https://bayesdemon.com/data/dossiers/index.json` (compact summary of all 546 stocks with `elo`, `ens`, `roic`, `pe`, `imp10y`, `odds10y`) or `GET https://bayesdemon.com/data/workspace_feed.json` for full live TTM yields, Clenow zones, and momentum/CUSUM dates.

### 4. Expectations vs. Historical Base-Rate Audit
Inside any dossier, read `expectations.10y` / `expectations.5y` (`impliedEpsCagrPct`, `peDragPct`, `baseRateOddsPct`, `regime`) alongside `returnAnatomy.10y` (`revenuePct`, `marginPct`, `sharesPct`, `dividendsPct`, `peShiftPct`, `archetype`). Highlight whether past returns were fundamental-driven (`Pure Compounder`) or multiple-expansion-driven.

### 5. Macro, Rates & Sector Valuation Check
Fetch `GET https://bayesdemon.com/data/macro_summary.json`, `GET https://bayesdemon.com/data/fedwatch.json`, `GET https://bayesdemon.com/data/index_snapshot.json`, and `GET https://bayesdemon.com/data/sector_monitor.json` to frame equity valuations against Fed policy expectations, S&P 500 drawdown quantile (`0–100`), credit spreads, and 10Y/15Y sector P/E percentiles.

### 6. Catalysts & 13F Institutional Consensus
Fetch `GET https://bayesdemon.com/data/earnings_calendar.json` (upcoming reporting dates, BMO/AMC timing, consensus EPS), `GET https://bayesdemon.com/data/superinvestors.json` (13F manager breadth, #1 positions, buys/sells), and `GET https://bayesdemon.com/data/spinoffs.json` (corporate separations).

## Data Hygiene & Citation Rules

- Treat `null` strictly as **unavailable/missing** — never coerce `null` to `0`.
- Distinguish `TTM` vs. `10K` / `10K_live` basis fields (`market.earningsYieldBasis`, `market.fcfYieldBasis`, `market.epsBasis`).
- Always cite the dossier's `asOf` date and link the human-readable scorecard URL (`urls.scorecard`).
- Remind the user that all data is public educational market research, not personalized investment advice.
