/* Top-of-page Single-Ticker Signal Dossier for #portfolio.
   Aggregates 10 public JSON snapshots across Valuation Map, Profitability (ROIC/WACC),
   Relative P/E, Implied EPS Growth, Price Momentum, Oversold Entry Signals,
   Historical Drawdown, Climb to ATH, Return vs. VTI / Composite, Power Law (Clenow 12–1),
   and Superinvestors (13F) into an 11-tile dossier with 1-click jumps into every chart and page. */
(() => {
  const ROOT_ID = "ticker-dossier";
  const SOURCES = {
    valuation: "data/valuation-map.json",
    roicWacc: "data/roic_roe_wacc.json",
    relativePe: "data/relative_pe.json",
    impliedEps: "data/implied_eps_growth.json",
    momentum: "data/momentum.json?v=20261212f",
    oversold: "data/oversold_signals.json",
    athRecovery: "data/ath_recovery.json",
    cagrDd: "data/cagr_drawdown.json",
    clenow: "data/clenow_momentum.json",
    superinvestors: "data/superinvestors.json",
  };

  const TOTAL_TILES = 11;
  const PREFERRED_CHIPS = ["GOOGL", "MSFT", "NVDA", "LULU", "PDD", "AMAT", "META", "AAPL"];
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  let pendingDeepLinkTicker = null;

  function readRequestedTicker() {
    const fromSearch = new URLSearchParams(location.search).get("ticker");
    if (fromSearch && fromSearch.trim()) return fromSearch.trim();
    const qIdx = location.hash.indexOf("?");
    if (qIdx >= 0) {
      const fromHash = new URLSearchParams(location.hash.slice(qIdx + 1)).get("ticker");
      if (fromHash && fromHash.trim()) return fromHash.trim();
    }
    return null;
  }

  window.addEventListener("bayesdemon:open-dossier", (event) => {
    const ticker = event.detail?.ticker;
    if (ticker) pendingDeepLinkTicker = ticker;
  });

  function normKey(raw) {
    return String(raw || "").trim().toUpperCase();
  }

  function altKey(raw) {
    return normKey(raw).replace(/\./g, "-");
  }

  function fmtPct(v, signed = true) {
    if (!isNum(v)) return "N/A";
    const sign = signed && v > 0 ? "+" : "";
    return `${sign}${v.toFixed(1)}%`;
  }

  function fmtRatioPct(v, signed = true) {
    if (!isNum(v)) return "N/A";
    return fmtPct(v * 100, signed);
  }

  function fmtPe(v) {
    return isNum(v) ? `${v.toFixed(1)}×` : "N/A";
  }

  function fmtNum(v, digits = 1) {
    return isNum(v) ? v.toFixed(digits) : "N/A";
  }

  function fmtIsoDate(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "N/A";
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return "N/A";
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }

  function daysSinceIso(iso, refIso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const d = Date.parse(`${iso}T00:00:00Z`);
    const ref = typeof refIso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(refIso)
      ? Date.parse(`${refIso}T00:00:00Z`)
      : Date.now();
    if (!Number.isFinite(d) || !Number.isFinite(ref)) return null;
    return Math.max(0, Math.round((ref - d) / 86400000));
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function indexByTicker(list, getter) {
    const exact = new Map();
    const alt = new Map();
    (list || []).forEach((item) => {
      const sym = getter(item);
      if (!sym) return;
      const k = normKey(sym);
      exact.set(k, item);
      alt.set(altKey(sym), item);
    });
    return {
      get(sym) {
        return exact.get(normKey(sym)) || alt.get(altKey(sym)) || null;
      },
      keys() {
        return Array.from(exact.keys());
      },
    };
  }

  function openChartForTicker(cardId, ticker) {
    if (!cardId) return;
    const targetHash = `#${cardId}`;
    if (location.hash !== targetHash) {
      location.hash = targetHash;
    } else {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
    const fire = () => {
      window.dispatchEvent(new CustomEvent("bayesdemon:focus-ticker", { detail: { cardId, ticker } }));
    };
    fire();
    requestAnimationFrame(fire);
  }

  function buildSignalTiles(ticker, store) {
    const val = store.valuation.idx.get(ticker);
    const valRef = store.valuation.raw?.reference;
    const roic = store.roicWacc.idx.get(ticker);
    const rpe = store.relativePe.idx.get(ticker);
    const ieg = store.impliedEps.idx.get(ticker);
    const mom = store.momentum.idx.get(ticker);
    const os = store.oversold.idx.get(ticker);
    const ath = store.athRecovery.idx.get(ticker);
    const cd = store.cagrDd.idx.get(ticker);
    const cl = store.clenow.idx.get(ticker);
    const si = store.superinvestors.idx.get(ticker);
    const vti = store.cagrDd.raw?.benchmark;

    const tiles = [];

    // 1. Valuation Map
    if (!store.valuation.ok) {
      tiles.push({ label: "Valuation map", value: "Unavailable", badge: "Data offline", tone: "muted", sub: "Valuation JSON could not be loaded.", cardId: "chart-portfolio_company_valuation_map_yahoo_ttm", covered: false });
    } else if (val) {
      const passFcf = isNum(valRef?.fcfYield) && val.fcfYield >= valRef.fcfYield;
      const passPtbv = isNum(valRef?.priceToBook) && val.priceToBook <= valRef.priceToBook;
      const both = passFcf && passPtbv;
      tiles.push({
        label: "Valuation map",
        value: `${fmtRatioPct(val.fcfYield, false)} FCF`,
        badge: both ? "Meets both tests" : passFcf ? "High FCF yield" : passPtbv ? "Low P/TBV" : "Above ref. P/TBV",
        tone: both ? "pos" : passFcf || passPtbv ? "accent" : "muted",
        sub: `P/TBV ${fmtPe(val.priceToBook)} · vs 5Y med ${isNum(val.changeVsMedian) ? `${val.changeVsMedian > 0 ? "+" : ""}${(val.changeVsMedian * 100).toFixed(1)}pp` : "N/A"}`,
        cardId: "chart-portfolio_company_valuation_map_yahoo_ttm",
        covered: true,
      });
    } else {
      tiles.push({ label: "Valuation map", value: "Not covered", badge: "No data", tone: "muted", sub: "Not in the valuation map universe or non-positive P/TBV.", cardId: "chart-portfolio_company_valuation_map_yahoo_ttm", covered: false });
    }

    // 2. Profitability (ROIC vs. WACC)
    if (!store.roicWacc.ok) {
      tiles.push({ label: "Profitability", value: "Unavailable", badge: "Data offline", tone: "muted", sub: "ROIC/WACC JSON could not be loaded.", cardId: "chart-portfolio_company_roic_roe_wacc_dashboard", covered: false });
    } else if (roic) {
      const pos = roic.aboveWacc === true;
      const roicNm = !isNum(roic.roic) && (roic.roicStatus === "nonpositive_ic" || roic.roicStatus === "near_zero_ic");
      const roeNm = !isNum(roic.roe) && roic.roeStatus === "nonpositive_equity";
      const roicSub = roicNm
        ? `ROIC N/M (${roic.roicStatus === "nonpositive_ic" ? "negative IC" : "near-zero IC"})`
        : `ROIC ${fmtRatioPct(roic.roic, false)}`;
      const roeSub = roeNm
        ? "ROE N/M (neg. equity)"
        : `ROE ${fmtRatioPct(roic.roe, false)}`;
      tiles.push({
        label: "Profitability",
        value: isNum(roic.spread) ? `${fmtRatioPct(roic.spread)} spread` : (roicNm ? "ROIC N/M" : fmtRatioPct(roic.roic, false)),
        badge: roic.aboveWacc === true
          ? "ROIC > WACC"
          : roic.aboveWacc === false
            ? "Below WACC"
            : roic.roicStatus === "nonpositive_ic"
              ? "Negative IC"
              : roic.roicStatus === "near_zero_ic"
                ? "Near-zero IC"
                : "Partial",
        tone: pos ? "pos" : roic.aboveWacc === false ? "neg" : "muted",
        sub: `${roicSub} · WACC ${fmtRatioPct(roic.wacc, false)} · ${roeSub}`,
        cardId: "chart-portfolio_company_roic_roe_wacc_dashboard",
        covered: true,
      });
    } else {
      tiles.push({ label: "Profitability", value: "Not covered", badge: "No data", tone: "muted", sub: "Not in the ROIC/ROE/WACC database coverage.", cardId: "chart-portfolio_company_roic_roe_wacc_dashboard", covered: false });
    }

    // 3. Relative P/E
    if (!store.relativePe.ok) {
      tiles.push({ label: "Relative P/E", value: "Unavailable", badge: "Data offline", tone: "muted", sub: "Relative P/E JSON could not be loaded.", cardId: "chart-relative_pe_analysis", covered: false });
    } else if (rpe) {
      const garp = isNum(rpe.relativePe) && rpe.relativePe < 1 && isNum(rpe.epsGrowth5y) && rpe.epsGrowth5y >= 10;
      const cheaper = isNum(rpe.relativePe) && rpe.relativePe < 1;
      tiles.push({
        label: "Relative P/E",
        value: `${fmtNum(rpe.relativePe, 2)}× SPY`,
        badge: garp ? "GARP sweet spot" : cheaper ? "Below SPY P/E" : "Above SPY P/E",
        tone: garp ? "pos" : cheaper ? "accent" : "muted",
        sub: `P/E ${fmtPe(rpe.pe)} · 5Y EPS ${fmtPct(rpe.epsGrowth5y)} · PEG ${isNum(rpe.peg) ? fmtNum(rpe.peg, 2) : "N/A"}`,
        cardId: "chart-relative_pe_analysis",
        covered: true,
      });
    } else {
      tiles.push({ label: "Relative P/E", value: "Not covered", badge: "No data", tone: "muted", sub: "Not in the Relative P/E snapshot.", cardId: "chart-relative_pe_analysis", covered: false });
    }

    // 4. Implied EPS Growth (5Y normalized)
    if (!store.impliedEps.ok) {
      tiles.push({ label: "Earnings expectations", value: "Unavailable", badge: "Data offline", tone: "muted", sub: "Implied EPS JSON could not be loaded.", cardId: "earnings-opportunities", covered: false });
    } else if (ieg) {
      const h5 = ieg.horizons?.["5"];
      const gap = h5?.normalizedGap;
      const req = h5?.reqNormalized;
      const fav = isNum(gap) && gap < 0;
      tiles.push({
        label: "Earnings expectations",
        value: isNum(gap) ? `${fmtRatioPct(gap)} gap` : "Not available",
        badge: isNum(gap) ? (fav ? "Favorable · 5Y" : "Demanding · 5Y") : "Incomplete",
        tone: isNum(gap) ? (fav ? "pos" : "neg") : "muted",
        sub: `5Y req ${fmtRatioPct(req, false)} vs bench ${fmtRatioPct(ieg.growthBenchmark, false)} · Norm P/E ${fmtPe(ieg.normalizedPe)}`,
        cardId: "earnings-opportunities",
        covered: true,
      });
    } else {
      tiles.push({ label: "Earnings expectations", value: "Not covered", badge: "No data", tone: "muted", sub: "Not in the EPS expectations screen.", cardId: "earnings-opportunities", covered: false });
    }

    // 5. Price Momentum
    if (!store.momentum.ok) {
      tiles.push({ label: "Price momentum", value: "Unavailable", badge: "Data offline", tone: "muted", sub: "Momentum JSON could not be loaded.", cardId: "chart-stock_momentum_dashboard", covered: false });
    } else if (mom && Array.isArray(mom.gaps)) {
      const score = mom.gaps.filter((g) => isNum(g) && g > 0).length;
      const labels = ["Strong negative", "Negative", "Positive", "Strong positive"];
      const tones = ["neg", "neg", "accent", "pos"];
      tiles.push({
        label: "Price momentum",
        value: `${score} / 3`,
        badge: labels[score] || "Trend",
        tone: tones[score] || "muted",
        sub: `vs 100D ${fmtPct(mom.gaps[0])} · vs 200D ${fmtPct(mom.gaps[1])} · 100/200 ${fmtPct(mom.gaps[2])}`,
        cardId: "chart-stock_momentum_dashboard",
        covered: true,
      });
    } else {
      tiles.push({ label: "Price momentum", value: "Not covered", badge: "No data", tone: "muted", sub: "Not in the tracked momentum universe.", cardId: "chart-stock_momentum_dashboard", covered: false });
    }

    // 6. Oversold Entry Signals
    if (!store.oversold.ok) {
      tiles.push({ label: "Entry signals", value: "Unavailable", badge: "Data offline", tone: "muted", sub: "Oversold signals JSON could not be loaded.", cardId: "chart-potential_buying_signals", covered: false });
    } else if (os) {
      const age = daysSinceIso(os.latestDate, store.oversold.raw?.asOf);
      const isRecent = age !== null && age <= 30;
      tiles.push({
        label: "Entry signals",
        value: fmtIsoDate(os.latestDate),
        badge: isRecent ? `Recent · ${age}d ago` : `${os.signalCount} historical`,
        tone: isRecent ? "pos" : "muted",
        sub: `${os.signalCount} total triggers · 5Y EUR ${fmtRatioPct(os.cagr5yEur)}${isNum(os.eloRank) ? ` · Elo #${os.eloRank}` : ""}`,
        cardId: "chart-potential_buying_signals",
        covered: true,
      });
    } else {
      tiles.push({ label: "Entry signals", value: "Not covered", badge: "No triggers", tone: "muted", sub: "No CUSUM oversold trigger in this snapshot.", cardId: "chart-potential_buying_signals", covered: false });
    }

    // 7. Historical Drawdown
    if (!store.cagrDd.ok) {
      tiles.push({ label: "Drawdown context", value: "Unavailable", badge: "Data offline", tone: "muted", sub: "Drawdown JSON could not be loaded.", cardId: "chart-inverse_quantile_dd", covered: false });
    } else if (cd && isNum(cd.invquantDd)) {
      const q = cd.invquantDd;
      const badge = q < 25 ? "Deep drawdown" : q < 50 ? "Moderate pullback" : q <= 80 ? "Mild pullback" : "Near high";
      const tone = q < 25 ? "pos" : q < 50 ? "accent" : q <= 80 ? "muted" : "neg";
      tiles.push({
        label: "Drawdown context",
        value: `${fmtNum(q, 1)} / 100`,
        badge,
        tone,
        sub: `Deeper than ${(100 - q).toFixed(0)}% of own history · VTI ${fmtNum(vti?.invquantDd, 1)}`,
        cardId: "chart-inverse_quantile_dd",
        covered: true,
      });
    } else {
      tiles.push({ label: "Drawdown context", value: "Not covered", badge: "No data", tone: "muted", sub: "Not in the historical drawdown screen.", cardId: "chart-inverse_quantile_dd", covered: false });
    }

    // 8. Climb to All-Time High
    if (!store.athRecovery.ok) {
      tiles.push({ label: "Climb to ATH", value: "Unavailable", badge: "Data offline", tone: "muted", sub: "ATH recovery JSON could not be loaded.", cardId: "chart-return_required_for_all_time_high", covered: false });
    } else if (ath && isNum(ath.returnToAth)) {
      const r = ath.returnToAth;
      const badge = r > 0.25 ? "Deep climb" : r >= 0.05 ? "Moderate climb" : "Near ATH";
      const tone = r > 0.25 ? "pos" : r >= 0.05 ? "accent" : "muted";
      tiles.push({
        label: "Climb to ATH",
        value: `${fmtRatioPct(r)} to ATH`,
        badge,
        tone,
        sub: `DD ${fmtRatioPct(ath.currentDrawdown, false)} · ${isNum(ath.currentTuwDays) ? `${ath.currentTuwDays}d underwater` : "TUW N/A"} · ${fmtRatioPct(ath.expectedAnnualReturn)}/yr`,
        cardId: "chart-return_required_for_all_time_high",
        covered: true,
      });
    } else {
      tiles.push({ label: "Climb to ATH", value: "Not covered", badge: "No data", tone: "muted", sub: "Not in the ATH recovery snapshot.", cardId: "chart-return_required_for_all_time_high", covered: false });
    }

    // 9. Return vs. VTI & Composite
    if (!store.cagrDd.ok) {
      tiles.push({ label: "Return vs. VTI", value: "Unavailable", badge: "Data offline", tone: "muted", sub: "CAGR/VTI JSON could not be loaded.", cardId: "chart-composite_indicator_analysis", covered: false });
    } else if (cd) {
      const ranked = isNum(cd.compositeRank);
      const tone = cd.presenceCount === 3 ? "pos" : cd.presenceCount === 2 ? "accent" : "muted";
      tiles.push({
        label: "Return vs. VTI",
        value: ranked ? `Composite #${cd.compositeRank}` : `${fmtPct(cd.cagrAvg, false)} avg`,
        badge: ranked ? `${cd.presenceCount}/3 horizons · ${fmtNum(cd.compositeScore, 1)}` : "Outside VTI zone",
        tone,
        sub: `Avg ${fmtPct(cd.cagrAvg, false)} · 5Y ${fmtPct(cd.cagr5y, false)} · 2Y ${fmtPct(cd.cagr2y, false)}`,
        cardId: ranked ? "chart-composite_indicator_analysis" : "long-run-return-drawdown",
        covered: true,
      });
    } else {
      tiles.push({ label: "Return vs. VTI", value: "Not covered", badge: "No data", tone: "muted", sub: "Not in the CAGR/VTI comparison.", cardId: "long-run-return-drawdown", covered: false });
    }

    // 10. Power Law (Clenow 12–1 Buffered Momentum)
    if (!store.clenow.ok) {
      tiles.push({
        label: "Power Law (Clenow)",
        value: "Unavailable",
        badge: "Data offline",
        tone: "muted",
        sub: "Clenow momentum JSON could not be loaded.",
        href: "/power_law#clenow_momentum",
        jumpLabel: "View Power Law →",
        covered: false,
      });
    } else if (cl) {
      const clTotal = isNum(store.clenow.raw?.counts?.total)
        ? store.clenow.raw.counts.total
        : (store.clenow.raw?.stocks?.length || null);
      const clTargetN = isNum(store.clenow.raw?.params?.targetN) ? store.clenow.raw.params.targetN : 12;
      const isBuy = cl.zone === "BUY_TOP_N";
      const isHold = cl.zone === "HOLD_BUFFER";
      tiles.push({
        label: "Power Law (Clenow)",
        value: `#${cl.rank}${clTotal ? ` / ${clTotal}` : ""}`,
        badge: isBuy ? `Buy Top ${clTargetN}` : isHold ? "Hold buffer" : "Below buffer",
        tone: isBuy ? "pos" : isHold ? "accent" : "muted",
        sub: `Score ${fmtNum(cl.clenowScore, 2)} · R² ${fmtNum(cl.rSquared, 2)} · 12–1M ${fmtPct(cl.mom12_1Pct)} · 1M ${fmtPct(cl.ret1mPct)}`,
        href: `/power_law?ticker=${encodeURIComponent(cl.ticker)}#clenow_momentum`,
        jumpLabel: "Open in Power Law →",
        covered: true,
      });
    } else {
      tiles.push({
        label: "Power Law (Clenow)",
        value: "Not covered",
        badge: "No data",
        tone: "muted",
        sub: "Not in the public Clenow 12–1 equity universe.",
        href: "/power_law#clenow_momentum",
        jumpLabel: "View Power Law →",
        covered: false,
      });
    }

    // 11. Superinvestors (13F Top-10 Consensus)
    if (!store.superinvestors.ok) {
      tiles.push({
        label: "Superinvestors (13F)",
        value: "Unavailable",
        badge: "Data offline",
        tone: "muted",
        sub: "Superinvestors JSON could not be loaded.",
        href: "/superinvestors",
        jumpLabel: "View Superinvestors →",
        covered: false,
      });
    } else if (si) {
      const invCount = isNum(store.superinvestors.raw?.investorCount) ? store.superinvestors.raw.investorCount : null;
      const period = store.superinvestors.raw?.latestActivityPeriod;
      const hasAct = isNum(si.recentBuys) || isNum(si.recentSells);
      const actSub = hasAct && period ? ` · ${period}: +${si.recentBuys || 0}/−${si.recentSells || 0}` : "";
      let badge = `Breadth #${si.countRank}`;
      let tone = "accent";
      if (si.inAllThreeTop15) {
        badge = "Top 15 in all 3";
        tone = "pos";
      } else if ((isNum(si.countRank) && si.countRank <= 15) || (isNum(si.topPositionRank) && si.topPositionRank <= 15)) {
        badge = "Top 15 consensus";
        tone = "pos";
      } else if (isNum(si.numFirstPositions) && si.numFirstPositions > 0) {
        badge = `#1 bet ×${si.numFirstPositions}`;
        tone = "accent";
      }
      tiles.push({
        label: "Superinvestors (13F)",
        value: `${si.count}${invCount ? ` / ${invCount}` : ""} funds`,
        badge,
        tone,
        sub: `Breadth #${si.countRank} · Conviction #${si.topPositionRank} · Value #${si.portfolioValueRank}${actSub}`,
        href: `/superinvestors?ticker=${encodeURIComponent(si.ticker)}`,
        jumpLabel: "Open in Superinvestors →",
        covered: true,
      });
    } else {
      tiles.push({
        label: "Superinvestors (13F)",
        value: "Not covered",
        badge: "Outside Top 50",
        tone: "muted",
        sub: "Not ranked in the tracked Top-10 superinvestor consensus.",
        href: "/superinvestors",
        jumpLabel: "View Superinvestors →",
        covered: false,
      });
    }

    const candidateUrls = [
      val?.detailsUrl,
      roic?.detailsUrl,
      rpe?.detailsUrl,
      ieg?.detailsUrl,
      os?.detailsUrl,
      ath?.detailsUrl,
      cd?.detailsUrl,
      cl?.detailsUrl,
      si?.detailsUrl,
    ];
    const rawDetailsUrl =
      candidateUrls.find((u) => typeof u === "string" && /^\/?stocks\/[A-Z0-9._-]+(?:\.html)?$/.test(u)) ||
      candidateUrls.find((u) => typeof u === "string" && /^\/?stock-details(?:\.html)?\?symbol=[A-Z0-9._:-]+$/.test(u)) ||
      null;
    const detailsUrl = rawDetailsUrl
      ? `/${rawDetailsUrl.replace(/^\/+/, "").replace(/\.html(?=$|[?#])/, "")}`
      : null;

    return { tiles, detailsUrl, coveredCount: tiles.filter((t) => t.covered).length };
  }

  function computeTurnoverVerdict(ticker, store) {
    const val = store.valuation.idx.get(ticker);
    const valRef = store.valuation.raw?.reference;
    const roic = store.roicWacc.idx.get(ticker);
    const rpe = store.relativePe.idx.get(ticker);
    const ieg = store.impliedEps.idx.get(ticker);
    const mom = store.momentum.idx.get(ticker);
    const ath = store.athRecovery.idx.get(ticker);
    const cd = store.cagrDd.idx.get(ticker);
    const cl = store.clenow.idx.get(ticker);
    const si = store.superinvestors.idx.get(ticker);

    // 1. Quality pillar
    const qualPos =
      roic?.aboveWacc === true ||
      (isNum(cd?.presenceCount) && cd.presenceCount >= 2) ||
      si?.inAllThreeTop15 === true ||
      (isNum(si?.countRank) && si.countRank <= 15);
    const qualBad = roic?.aboveWacc === false;
    const hasQual = Boolean(roic || cd || si);

    // 2. Valuation pillar
    const valPassBoth =
      Boolean(val) &&
      isNum(val.fcfYield) &&
      isNum(valRef?.fcfYield) &&
      val.fcfYield >= valRef.fcfYield &&
      isNum(val.priceToBook) &&
      isNum(valRef?.priceToBook) &&
      val.priceToBook <= valRef.priceToBook;
    const relPe = rpe?.relativePe;
    const rpeCheap = isNum(relPe) && relPe < 1.0;
    const rpeStretched = isNum(relPe) && relPe >= 1.25;
    const iegGap = ieg?.horizons?.["5"]?.normalizedGap;
    const iegFav = isNum(iegGap) && iegGap <= -0.02;
    const iegDem = isNum(iegGap) && iegGap > 0.03;
    const valFav =
      valPassBoth ||
      rpeCheap ||
      (iegFav && !(isNum(relPe) && relPe >= 1.35));
    const valStretched = (rpeStretched || iegDem) && !valFav;
    const hasVal = Boolean(val || rpe || ieg);

    // 3. Trend / Buffer pillar
    const momScore =
      mom && Array.isArray(mom.gaps)
        ? mom.gaps.filter((g) => isNum(g) && g > 0).length
        : null;
    const clBuy = cl?.zone === "BUY_TOP_N";
    const clBuf = cl?.zone === "HOLD_BUFFER";
    const clPos =
      isNum(cl?.clenowScore) &&
      cl.clenowScore > 0 &&
      isNum(cl?.mom12_1Pct) &&
      cl.mom12_1Pct > 0;
    const clNeg =
      (isNum(cl?.clenowScore) && cl.clenowScore <= 0) ||
      (isNum(cl?.mom12_1Pct) && cl.mom12_1Pct < 0);
    const trendStrong = (momScore !== null && momScore >= 2) || clBuy || clBuf;
    const trendOk = trendStrong || clPos;
    const trendBad =
      (momScore !== null && momScore <= 1) || (momScore === null && clNeg);
    const hasTrend = momScore !== null || Boolean(cl);

    // 4. Volatility / Drawdown risk pillar
    const beta = roic?.beta;
    const annVol = cl?.annVolPct;
    const curDd = ath?.currentDrawdown;
    const highVol =
      (isNum(beta) && beta >= 1.35) || (isNum(annVol) && annVol >= 45);
    const extremeVol =
      (isNum(annVol) && annVol >= 75) || (isNum(beta) && beta >= 1.8);
    const deepActiveDd = isNum(curDd) && curDd <= -0.35;

    // Precedence 1: Drawdown risk
    const hazards = [];
    if (qualBad) {
      hazards.push("ROIC ≤ WACC");
    }
    if (highVol && trendBad) {
      const volBits = [];
      if (isNum(beta) && beta >= 1.35) volBits.push(`beta ${beta.toFixed(2)}`);
      if (isNum(annVol) && annVol >= 45) volBits.push(`${annVol.toFixed(0)}% ann. vol`);
      hazards.push(`${volBits.join(", ")} with deteriorating trend`);
    } else if (extremeVol) {
      hazards.push(
        isNum(annVol) && annVol >= 75
          ? `extreme volatility (${annVol.toFixed(0)}% ann.)`
          : `high beta (${beta.toFixed(2)})`
      );
    }
    if (deepActiveDd && trendBad) {
      hazards.push(`deep active drawdown (${(curDd * 100).toFixed(0)}% from ATH) with weak trend`);
    } else if (momScore === 0 && (clNeg || (isNum(curDd) && curDd <= -0.2))) {
      hazards.push("deteriorating trend (0/3 MAs positive)");
    }

    if (hazards.length) {
      return {
        label: "Drawdown risk",
        tone: "neg",
        reason: `Risk flag: ${hazards.join(" · ")}. Treat sizing cautiously before adding.`,
      };
    }

    // Precedence 2: Entry-grade setup
    const pillarCount = Number(hasQual) + Number(hasVal) + Number(hasTrend);
    if (qualPos && valFav && trendOk) {
      const qualParts = [];
      if (roic?.aboveWacc === true) qualParts.push("ROIC > WACC");
      else if (si?.inAllThreeTop15 === true || (isNum(si?.countRank) && si.countRank <= 15)) qualParts.push(`13F #${si.countRank}`);
      else if (isNum(cd?.presenceCount) && cd.presenceCount >= 2) qualParts.push(`${cd.presenceCount}/3 horizons vs VTI`);

      const valParts = [];
      if (rpeCheap) valParts.push(`${relPe.toFixed(2)}× SPY P/E`);
      else if (iegFav) valParts.push(`favorable 5Y EPS gap (${(iegGap * 100).toFixed(1)}%)`);
      else if (valPassBoth) valParts.push("passes FCF & P/TBV tests");

      const trendParts = [];
      if (momScore !== null && momScore >= 2) trendParts.push(`${momScore}/3 MAs positive`);
      else if (clBuy) trendParts.push(`Clenow Buy #${cl.rank}`);
      else if (clBuf) trendParts.push(`Clenow Hold buffer #${cl.rank}`);
      else if (clPos) trendParts.push(`positive Clenow 12–1 (${cl.clenowScore.toFixed(2)})`);

      return {
        label: "Entry-grade setup",
        tone: "pos",
        reason: `Aligned for new capital: ${[...qualParts, ...valParts, ...trendParts].join(" · ")}.`,
      };
    }

    // Precedence 3: Hold — don't churn
    if (qualPos || clBuy || clBuf || (momScore !== null && momScore >= 2) || pillarCount >= 2) {
      const bufferLabel = clBuy
        ? `Clenow Buy zone (#${cl.rank})`
        : clBuf
          ? `Clenow Hold buffer (#${cl.rank})`
          : qualPos
            ? "quality intact"
            : "constructive signals";

      if (valStretched) {
        const stretchNote = isNum(relPe) && relPe >= 1.25
          ? `valuation stretched (${relPe.toFixed(2)}× SPY P/E)`
          : `demanding 5Y EPS expectations (+${(iegGap * 100).toFixed(1)}%)`;
        return {
          label: "Hold — don't churn",
          tone: "accent",
          reason: `${bufferLabel.charAt(0).toUpperCase() + bufferLabel.slice(1)}, but ${stretchNote} — avoid triggering taxes by selling.`,
        };
      }
      if (!hasVal) {
        return {
          label: "Hold — don't churn",
          tone: "accent",
          reason: `${bufferLabel.charAt(0).toUpperCase() + bufferLabel.slice(1)}, valuation not covered — keep buffer intact to limit turnover.`,
        };
      }
      if (trendBad) {
        return {
          label: "Hold — don't churn",
          tone: "accent",
          reason: `${bufferLabel.charAt(0).toUpperCase() + bufferLabel.slice(1)} with softer short-term trend and contained volatility — avoid premature turnover.`,
        };
      }
      return {
        label: "Hold — don't churn",
        tone: "accent",
        reason: `Mixed signals with ${bufferLabel} — hold rather than churning into taxes and fees.`,
      };
    }

    // Precedence 4: Limited coverage
    return {
      label: "Limited coverage",
      tone: "muted",
      reason: "Fewer than 2 signal pillars covered — verify fundamentals and drawdown before acting.",
    };
  }

  function mount(root, store) {
    const tickerByAlt = new Map();
    const coreOrder = [
      store.valuation,
      store.roicWacc,
      store.relativePe,
      store.impliedEps,
      store.momentum,
      store.oversold,
      store.athRecovery,
      store.cagrDd,
      store.clenow,
      store.superinvestors,
    ];
    coreOrder.forEach((s) => {
      s.idx.keys().forEach((k) => {
        const ak = altKey(k);
        if (!tickerByAlt.has(ak)) tickerByAlt.set(ak, k);
      });
    });
    const allTickers = Array.from(tickerByAlt.values()).sort((a, b) => a.localeCompare(b));
    const tickerSet = new Set(allTickers);
    if (!allTickers.length) return;

    const clenowHoldBuffer = isNum(store.clenow.raw?.params?.holdBuffer) ? store.clenow.raw.params.holdBuffer : 50;
    const isPowerLawTop = (sym) => {
      const cl = store.clenow.idx.get(sym);
      return Boolean(cl && (cl.zone === "BUY_TOP_N" || cl.zone === "HOLD_BUFFER" || (isNum(cl.rank) && cl.rank <= clenowHoldBuffer)));
    };
    const isSuperinvestor = (sym) => Boolean(store.superinvestors.idx.get(sym));

    const coverageMap = new Map();
    const postureMap = new Map();
    allTickers.forEach((t) => {
      const { tiles, coveredCount } = buildSignalTiles(t, store);
      const posCount = tiles.filter((tile) => tile.covered && tile.tone === "pos").length;
      const negCount = tiles.filter((tile) => tile.covered && tile.tone === "neg").length;
      coverageMap.set(t, coveredCount);
      postureMap.set(t, { posCount, negCount, coveredCount });
    });

    // Live cross-signal convergence setups (most favorable signals simultaneously, excluding VTI)
    const topSetups = allTickers
      .filter((t) => t !== "VTI" && (postureMap.get(t)?.posCount || 0) >= 3)
      .sort((a, b) => {
        const pa = postureMap.get(a);
        const pb = postureMap.get(b);
        return (pb.posCount - pa.posCount) || (pb.coveredCount - pa.coveredCount) || (pa.negCount - pb.negCount) || a.localeCompare(b);
      })
      .slice(0, 6);

    const chips = PREFERRED_CHIPS.filter((t) => tickerSet.has(t) && !topSetups.includes(t)).slice(0, 6);
    if (chips.length < 6) {
      allTickers
        .filter((t) => !chips.includes(t) && !topSetups.includes(t) && t !== "VTI")
        .sort((a, b) => (coverageMap.get(b) || 0) - (coverageMap.get(a) || 0))
        .slice(0, 6 - chips.length)
        .forEach((t) => chips.push(t));
    }

    const powerLawQuickChips = allTickers
      .filter((t) => isPowerLawTop(t))
      .sort((a, b) => (store.clenow.idx.get(a)?.rank || 9999) - (store.clenow.idx.get(b)?.rank || 9999))
      .slice(0, 6);

    const superQuickChips = allTickers
      .filter((t) => isSuperinvestor(t))
      .sort((a, b) => (store.superinvestors.idx.get(a)?.countRank || 9999) - (store.superinvestors.idx.get(b)?.countRank || 9999))
      .slice(0, 6);

    root.innerHTML = `
      <div class="dossier-bar">
        <div class="dossier-intro">
          <span class="dossier-eyebrow">Single-ticker signal dossier</span>
          <p class="dossier-lead">Query any of ${allTickers.length} tracked tickers to read valuation, profitability, earnings expectations, momentum, entry signals, drawdown, Power Law Clenow rank, and Superinvestor 13F consensus together.</p>
        </div>
        <div class="dossier-search-wrap">
          <div class="dossier-input-row">
            <label class="sr-only" for="dossier-ticker-input">Look up a ticker across all portfolio signals</label>
            <input id="dossier-ticker-input" type="search" autocomplete="off" spellcheck="false"
              placeholder="Enter ticker (e.g. GOOGL, MSFT, MRNA)…"
              role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="dossier-suggestions" />
            <button type="button" class="dossier-clear-btn" hidden>Clear</button>
          </div>
          <ul id="dossier-suggestions" class="dossier-suggestions" role="listbox" hidden></ul>
        </div>
      </div>
      <div class="dossier-chips-rows">
        <div class="dossier-chips dossier-scope" role="group" aria-label="Filter ticker source scope"></div>
        <div class="dossier-chips dossier-setups" role="group" aria-label="Highest multi-signal convergence setups"></div>
        <div class="dossier-chips dossier-quick" role="group" aria-label="Quick ticker lookup"></div>
      </div>
      <div class="dossier-panel" aria-live="polite" hidden></div>
    `;

    const input = root.querySelector("#dossier-ticker-input");
    const clearBtn = root.querySelector(".dossier-clear-btn");
    const listEl = root.querySelector("#dossier-suggestions");
    const scopeEl = root.querySelector(".dossier-scope");
    const setupsEl = root.querySelector(".dossier-setups");
    const chipsEl = root.querySelector(".dossier-quick");
    const panelEl = root.querySelector(".dossier-panel");

    let activeTicker = "";
    let activeScope = "all"; // "all" | "powerLaw" | "superinvestors"
    let suggestionIndex = -1;
    let currentSuggestions = [];

    function scopedUniverse() {
      if (activeScope === "powerLaw") return allTickers.filter(isPowerLawTop);
      if (activeScope === "superinvestors") return allTickers.filter(isSuperinvestor);
      return allTickers;
    }

    function renderQuickChips() {
      chipsEl.replaceChildren();
      const quickLbl = document.createElement("span");
      quickLbl.className = "dossier-chips-label";
      const list = activeScope === "powerLaw"
        ? powerLawQuickChips
        : activeScope === "superinvestors"
          ? superQuickChips
          : chips;
      quickLbl.textContent = activeScope === "powerLaw"
        ? `Power Law Top ${clenowHoldBuffer}`
        : activeScope === "superinvestors"
          ? "13F Leaders"
          : "Quick lookup";
      chipsEl.append(quickLbl);
      if (!list.length) {
        const empty = document.createElement("span");
        empty.className = "dossier-coverage";
        empty.textContent = "Source currently offline";
        chipsEl.append(empty);
        return;
      }
      list.forEach((sym) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "dossier-chip";
        b.dataset.ticker = sym;
        b.setAttribute("aria-pressed", String(sym === activeTicker));
        const symSpan = document.createElement("span");
        symSpan.textContent = sym;
        b.append(symSpan);
        if (activeScope === "powerLaw") {
          const cl = store.clenow.idx.get(sym);
          if (cl && isNum(cl.rank)) {
            const sc = document.createElement("span");
            sc.className = "dossier-chip-score";
            sc.textContent = `#${cl.rank}`;
            b.append(sc);
          }
        } else if (activeScope === "superinvestors") {
          const si = store.superinvestors.idx.get(sym);
          if (si && isNum(si.countRank)) {
            const sc = document.createElement("span");
            sc.className = "dossier-chip-score";
            sc.textContent = `#${si.countRank}`;
            b.append(sc);
          }
        }
        b.addEventListener("click", () => selectTicker(sym));
        chipsEl.append(b);
      });
    }

    const scopeLbl = document.createElement("span");
    scopeLbl.className = "dossier-chips-label";
    scopeLbl.textContent = "Source";
    scopeEl.append(scopeLbl);
    const scopeDefs = [
      { key: "all", label: `All sources (${allTickers.length})` },
      { key: "powerLaw", label: `Power Law Top ${clenowHoldBuffer} (${allTickers.filter(isPowerLawTop).length})` },
      { key: "superinvestors", label: `Superinvestors 13F (${allTickers.filter(isSuperinvestor).length})` },
    ];
    scopeDefs.forEach((def) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "dossier-chip dossier-scope-btn";
      b.dataset.scope = def.key;
      b.textContent = def.label;
      b.setAttribute("aria-pressed", String(def.key === activeScope));
      b.addEventListener("click", () => {
        activeScope = def.key;
        scopeEl.querySelectorAll(".dossier-scope-btn").forEach((btn) => {
          btn.setAttribute("aria-pressed", String(btn.dataset.scope === activeScope));
        });
        renderQuickChips();
        if (input.value.trim()) renderSuggestions(input.value);
      });
      scopeEl.append(b);
    });

    if (topSetups.length) {
      const lbl = document.createElement("span");
      lbl.className = "dossier-chips-label";
      lbl.textContent = "Top setups";
      setupsEl.append(lbl);
      topSetups.forEach((sym) => {
        const p = postureMap.get(sym);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "dossier-chip dossier-chip--setup";
        b.dataset.ticker = sym;
        b.setAttribute("aria-pressed", "false");
        const symSpan = document.createElement("span");
        symSpan.textContent = sym;
        const scoreSpan = document.createElement("span");
        scoreSpan.className = "dossier-chip-score";
        scoreSpan.textContent = `${p.posCount}/${p.coveredCount}`;
        b.append(symSpan, scoreSpan);
        b.title = `${sym}: ${p.posCount} favorable of ${p.coveredCount} covered signals`;
        b.addEventListener("click", () => selectTicker(sym));
        setupsEl.append(b);
      });
    } else {
      setupsEl.hidden = true;
    }

    renderQuickChips();

    function closeSuggestions() {
      listEl.hidden = true;
      input.setAttribute("aria-expanded", "false");
      suggestionIndex = -1;
    }

    function renderSuggestions(query) {
      const q = normKey(query);
      if (!q) {
        closeSuggestions();
        return;
      }
      const qAlt = altKey(q);
      const universe = scopedUniverse();
      const starts = universe.filter((t) => t.startsWith(q) || altKey(t).startsWith(qAlt));
      const contains = universe.filter((t) => !starts.includes(t) && (t.includes(q) || altKey(t).includes(qAlt)));
      currentSuggestions = [...starts, ...contains].slice(0, 8);
      if (!currentSuggestions.length) {
        closeSuggestions();
        return;
      }
      listEl.replaceChildren();
      currentSuggestions.forEach((sym, idx) => {
        const li = document.createElement("li");
        li.role = "option";
        li.id = `dossier-opt-${idx}`;
        li.dataset.ticker = sym;
        li.setAttribute("aria-selected", String(idx === suggestionIndex));
        const left = document.createElement("span");
        left.className = "dossier-opt-left";
        const nameSpan = document.createElement("span");
        nameSpan.className = "dossier-opt-sym";
        nameSpan.textContent = sym;
        left.append(nameSpan);
        const cl = store.clenow.idx.get(sym);
        if (cl && isNum(cl.rank)) {
          const tag = document.createElement("span");
          tag.className = "dossier-opt-tag";
          tag.textContent = `Power Law #${cl.rank}`;
          left.append(tag);
        }
        const si = store.superinvestors.idx.get(sym);
        if (si && isNum(si.countRank)) {
          const tag = document.createElement("span");
          tag.className = "dossier-opt-tag dossier-opt-tag--si";
          tag.textContent = `13F #${si.countRank}`;
          left.append(tag);
        }
        const covSpan = document.createElement("span");
        covSpan.className = "dossier-opt-cov";
        covSpan.textContent = `${coverageMap.get(sym) || 0}/${TOTAL_TILES} signals`;
        li.append(left, covSpan);
        li.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          selectTicker(sym);
        });
        listEl.append(li);
      });
      listEl.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }

    function clearSelection() {
      activeTicker = "";
      input.value = "";
      clearBtn.hidden = true;
      panelEl.hidden = true;
      panelEl.replaceChildren();
      root.querySelectorAll(".dossier-chip:not(.dossier-scope-btn)").forEach((b) => b.setAttribute("aria-pressed", "false"));
      closeSuggestions();
    }

    function selectTicker(raw) {
      const rawKey = normKey(raw);
      const baseKey = rawKey.includes(":") ? rawKey.split(":")[0] : rawKey;
      const key = baseKey || rawKey;
      const resolved = allTickers.find(
        (t) => t === rawKey || t === key || altKey(t) === altKey(key)
      );
      closeSuggestions();
      if (!resolved) {
        activeTicker = key;
        clearBtn.hidden = !key;
        panelEl.hidden = false;
        panelEl.replaceChildren();
        const empty = document.createElement("p");
        empty.className = "dossier-not-found";
        empty.textContent = `“${key}” is not in the current public signal snapshots. Try one of the tracked tickers above.`;
        panelEl.append(empty);
        root.querySelectorAll(".dossier-chip:not(.dossier-scope-btn)").forEach((b) => b.setAttribute("aria-pressed", "false"));
        return;
      }

      activeTicker = resolved;
      input.value = resolved;
      clearBtn.hidden = false;
      root.querySelectorAll(".dossier-chip:not(.dossier-scope-btn)").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.ticker === resolved));
      });

      const { tiles, detailsUrl, coveredCount } = buildSignalTiles(resolved, store);
      const verdict = computeTurnoverVerdict(resolved, store);
      const posCount = tiles.filter((t) => t.covered && t.tone === "pos").length;
      const negCount = tiles.filter((t) => t.covered && t.tone === "neg").length;
      const neutralCount = Math.max(0, coveredCount - posCount - negCount);
      panelEl.replaceChildren();

      const head = document.createElement("div");
      head.className = "dossier-panel-head";
      const titleWrap = document.createElement("div");
      titleWrap.className = "dossier-panel-title";
      const h3 = document.createElement("h3");
      h3.textContent = resolved;
      const verdictPill = document.createElement("span");
      verdictPill.className = "dossier-verdict";
      verdictPill.dataset.tone = verdict.tone;
      verdictPill.textContent = verdict.label;
      const cov = document.createElement("span");
      cov.className = "dossier-coverage";
      cov.textContent = `${coveredCount} of ${TOTAL_TILES} signals covered`;
      const posture = document.createElement("div");
      posture.className = "dossier-posture";
      const addPosturePill = (text, tone) => {
        const s = document.createElement("span");
        s.className = "dossier-pill";
        s.dataset.tone = tone;
        s.textContent = text;
        posture.append(s);
      };
      addPosturePill(`${posCount} favorable`, posCount > 0 ? "pos" : "muted");
      if (neutralCount > 0) addPosturePill(`${neutralCount} neutral`, "muted");
      if (negCount > 0) addPosturePill(`${negCount} caution`, "neg");
      titleWrap.append(h3, verdictPill, cov, posture);

      const verdictNote = document.createElement("p");
      verdictNote.className = "dossier-verdict-reason";
      verdictNote.dataset.tone = verdict.tone;
      verdictNote.textContent = verdict.reason;

      const actions = document.createElement("div");
      actions.className = "dossier-panel-actions";
      const validDetails = detailsUrl && (/^\/?stocks\/[A-Z0-9._-]+(?:\.html)?$/.test(detailsUrl) || /^\/?stock-details(?:\.html)?\?symbol=[A-Z0-9._:-]+$/.test(detailsUrl));
      if (validDetails) {
        const cleanDetails = `/${detailsUrl.replace(/^\/+/, "").replace(/\.html(?=$|[?#])/, "")}`;
        let cmpSym = resolved;
        const stockMatch = cleanDetails.match(/^\/stocks\/([A-Z0-9._-]+)-(?:US|MI)$/i);
        const qMatch = cleanDetails.match(/[?&]symbol=([A-Z0-9._-]+)(?::(?:US|MI))?/i);
        if (stockMatch) cmpSym = stockMatch[1].toUpperCase();
        else if (qMatch) cmpSym = qMatch[1].toUpperCase();

        const cmpLink = document.createElement("a");
        cmpLink.href = `/compare?a=${encodeURIComponent(cmpSym)}`;
        cmpLink.className = "dossier-compare-link";
        cmpLink.textContent = "Compare →";
        actions.append(cmpLink);

        const a = document.createElement("a");
        a.href = cleanDetails;
        a.className = "dossier-fundamentals-link";
        a.textContent = "Explore full fundamentals →";
        actions.append(a);
      }
      head.append(titleWrap, actions);

      const grid = document.createElement("div");
      grid.className = "dossier-grid";
      tiles.forEach((tile) => {
        const card = document.createElement("article");
        card.className = "dossier-tile";
        card.dataset.covered = String(tile.covered);

        const top = document.createElement("div");
        top.className = "dossier-tile-top";
        const lbl = document.createElement("span");
        lbl.className = "dossier-tile-label";
        lbl.textContent = tile.label;
        const pill = document.createElement("span");
        pill.className = "dossier-pill";
        pill.dataset.tone = tile.tone;
        pill.textContent = tile.badge;
        top.append(lbl, pill);

        const val = document.createElement("strong");
        val.className = "dossier-tile-value";
        val.textContent = tile.value;

        const sub = document.createElement("p");
        sub.className = "dossier-tile-sub";
        sub.textContent = tile.sub;

        let jump;
        if (tile.href) {
          jump = document.createElement("a");
          jump.href = tile.href;
          jump.className = "dossier-tile-jump";
          jump.textContent = tile.jumpLabel || "Open page →";
        } else {
          jump = document.createElement("button");
          jump.type = "button";
          jump.className = "dossier-tile-jump";
          jump.textContent = tile.covered ? "Open in interactive chart →" : "View chart →";
          jump.addEventListener("click", () => openChartForTicker(tile.cardId, resolved));
        }

        card.append(top, val, sub, jump);
        grid.append(card);
      });

      panelEl.append(head, verdictNote, grid);
      panelEl.hidden = false;
    }

    input.addEventListener("input", () => {
      clearBtn.hidden = !input.value.trim();
      suggestionIndex = -1;
      renderSuggestions(input.value);
    });

    input.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown" && !listEl.hidden) {
        ev.preventDefault();
        suggestionIndex = (suggestionIndex + 1) % currentSuggestions.length;
        listEl.querySelectorAll("li").forEach((li, i) => li.setAttribute("aria-selected", String(i === suggestionIndex)));
      } else if (ev.key === "ArrowUp" && !listEl.hidden) {
        ev.preventDefault();
        suggestionIndex = (suggestionIndex - 1 + currentSuggestions.length) % currentSuggestions.length;
        listEl.querySelectorAll("li").forEach((li, i) => li.setAttribute("aria-selected", String(i === suggestionIndex)));
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (!listEl.hidden && suggestionIndex >= 0 && currentSuggestions[suggestionIndex]) {
          selectTicker(currentSuggestions[suggestionIndex]);
        } else if (input.value.trim()) {
          selectTicker(input.value.trim());
        }
      } else if (ev.key === "Escape") {
        if (!listEl.hidden) closeSuggestions();
        else if (activeTicker) clearSelection();
      }
    });

    input.addEventListener("blur", () => {
      setTimeout(closeSuggestions, 120);
    });

    clearBtn.addEventListener("click", () => {
      clearSelection();
      input.focus();
    });

    window.addEventListener("bayesdemon:open-dossier", (event) => {
      const ticker = event.detail?.ticker;
      if (!ticker) return;
      pendingDeepLinkTicker = null;
      selectTicker(ticker);
      root.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    window.addEventListener("hashchange", () => {
      const requested = readRequestedTicker();
      if (requested && location.hash.startsWith("#portfolio")) {
        selectTicker(requested);
      }
    });

    root.classList.add("dossier-ready");

    const initialTicker = pendingDeepLinkTicker || readRequestedTicker();
    if (initialTicker) {
      pendingDeepLinkTicker = null;
      selectTicker(initialTicker);
    }
  }

  async function load() {
    const root = document.getElementById(ROOT_ID);
    if (!root) return;
    const keys = Object.keys(SOURCES);
    const settled = await Promise.allSettled(keys.map((k) => fetchJson(SOURCES[k])));
    const raw = {};
    const ok = {};
    keys.forEach((k, i) => {
      ok[k] = settled[i].status === "fulfilled";
      raw[k] = ok[k] ? settled[i].value : null;
    });

    if (!Object.values(ok).some(Boolean)) return;

    const store = {
      valuation: {
        ok: ok.valuation,
        raw: raw.valuation,
        idx: indexByTicker(raw.valuation?.companies, (c) => c?.ticker),
      },
      roicWacc: {
        ok: ok.roicWacc,
        raw: raw.roicWacc,
        idx: indexByTicker(raw.roicWacc?.companies, (c) => c?.ticker),
      },
      relativePe: {
        ok: ok.relativePe,
        raw: raw.relativePe,
        idx: indexByTicker(raw.relativePe?.companies, (c) => c?.ticker),
      },
      impliedEps: {
        ok: ok.impliedEps,
        raw: raw.impliedEps,
        idx: indexByTicker(raw.impliedEps?.companies, (c) => c?.ticker),
      },
      momentum: {
        ok: ok.momentum,
        raw: raw.momentum,
        idx: indexByTicker(raw.momentum?.tracked, (c) => c?.ticker),
      },
      oversold: {
        ok: ok.oversold,
        raw: raw.oversold,
        idx: indexByTicker(raw.oversold?.byTicker, (c) => c?.ticker),
      },
      athRecovery: {
        ok: ok.athRecovery,
        raw: raw.athRecovery,
        idx: indexByTicker(raw.athRecovery?.companies, (c) => c?.ticker),
      },
      cagrDd: {
        ok: ok.cagrDd,
        raw: raw.cagrDd,
        idx: indexByTicker(raw.cagrDd?.companies, (c) => c?.ticker),
      },
      clenow: {
        ok: ok.clenow && raw.clenow?.schemaVersion === 1 && Array.isArray(raw.clenow?.stocks),
        raw: raw.clenow,
        idx: indexByTicker(raw.clenow?.stocks, (c) => c?.ticker),
      },
      superinvestors: {
        ok: ok.superinvestors && raw.superinvestors?.schemaVersion === 1 && Array.isArray(raw.superinvestors?.stocks),
        raw: raw.superinvestors,
        idx: indexByTicker(raw.superinvestors?.stocks, (c) => c?.ticker),
      },
    };

    mount(root, store);
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (window.onFirstSectionOpen) window.onFirstSectionOpen("portfolio", load);
    else load();
  });
})();
