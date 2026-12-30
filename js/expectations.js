/* BayesDemon — Bayesian Base-Rate Reverse-DCF & Market Expectations Engine
 * Zero-dependency ES6, pure DOM/SVG builders, strict dark-editorial rendering.
 */
(() => {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const DATA_URL = "data/expectations.json";
  const STORAGE_KEY = "bayesdemon_exp_assumptions_v1";
  const HORIZONS = ["10y", "5y"];
  const HORIZON_YEARS = { "10y": 10, "5y": 5 };
  const HORIZON_LABEL = { "10y": "10-Year", "5y": "5-Year" };
  const EXIT_MODES = ["med25", "mkt20", "cons15", "current", "custom"];
  const TABS = ["all", "lowbar", "perfection", "discount", "reversion"];
  const TAB_LABELS = {
    all: "All",
    lowbar: "Low-Bar Quality",
    perfection: "Priced for Perfection",
    discount: "Expectation Discount",
    reversion: "Multiple Reversion",
  };
  const DEFAULT_TICKERS = ["AAPL", "MSFT", "NVDA", "GOOGL", "PLTR"];
  const INITIAL_TABLE_ROWS = 30;
  const COLORS = {
    bg: "#091318",
    panel: "#0d1a21",
    grid: "#1d323b",
    zero: "#597984",
    text: "#edf4f2",
    muted: "#95adb5",
    dim: "#68828b",
    barPast: "#233942",
    barTailOk: "#2ed3b7",
    barTailWarn: "#fb923c",
    barTailBad: "#f87171",
    needleOk: "#5eead4",
    needleWarn: "#fbbf24",
    needleBad: "#fb7185",
    medianLine: "#95adb5",
    histLine: "#a78bfa",
    lowbar: "#2ed3b7",
    reasonable: "#38bdf8",
    moderate: "#95adb5",
    perfection: "#f87171",
  };
  const CSS_VAR_NAMES = {
    bg: "--bg",
    panel: "--chart-panel",
    grid: "--chart-grid",
    zero: "--chart-axis",
    text: "--text",
    muted: "--text-muted",
    dim: "--chart-muted",
    barPast: "--line",
    barTailOk: "--good-strong",
    barTailWarn: "--orange",
    barTailBad: "--bad-strong",
    needleOk: "--good",
    needleWarn: "--warn-strong",
    needleBad: "--bad",
    medianLine: "--text-muted",
    histLine: "--purple-strong",
    lowbar: "--good-strong",
    reasonable: "--cool-strong",
    moderate: "--text-muted",
    perfection: "--bad-strong",
  };
  const DOM_COLORS = {};
  for (const [k, fb] of Object.entries(COLORS)) {
    DOM_COLORS[k] = `var(${CSS_VAR_NAMES[k]}, ${fb})`;
  }
  function resolveExportColor(varName, fallback) {
    try {
      if (typeof window !== "undefined" && typeof getComputedStyle === "function" && document && document.documentElement) {
        const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
        if (val) return val;
      }
    } catch {
      // Fallback to static concrete hex in headless/Node environments.
    }
    return fallback;
  }
  function getExportPalette() {
    const out = {};
    for (const [k, fb] of Object.entries(COLORS)) {
      out[k] = resolveExportColor(CSS_VAR_NAMES[k], fb);
    }
    out.panelBorder = resolveExportColor("--line", "#1f3a44");
    out.kpiBg = resolveExportColor("--chart-bg", "#09151b");
    out.kpiBorder = resolveExportColor("--chart-grid", "#1d353e");
    return out;
  }

  function el(tag, attrs, text) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function isFiniteNum(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  function clampZero(v, dec) {
    if (!isFiniteNum(v)) return 0;
    return Math.abs(v) < 0.5 * Math.pow(10, -dec) ? 0 : v;
  }

  function fmtPct(v, dec = 1, signed = true) {
    if (!isFiniteNum(v)) return "—";
    const c = clampZero(v, dec);
    if (c === 0) return `${(0).toFixed(dec)}%`;
    const sign = signed ? (c > 0 ? "+" : "−") : (c < 0 ? "−" : "");
    return `${sign}${Math.abs(c).toFixed(dec)}%`;
  }

  function fmtPp(v, dec = 1) {
    if (!isFiniteNum(v)) return "—";
    const c = clampZero(v, dec);
    if (c === 0) return `${(0).toFixed(dec)} pp`;
    return `${c > 0 ? "+" : "−"}${Math.abs(c).toFixed(dec)} pp`;
  }

  function fmtOdds(v) {
    if (!isFiniteNum(v)) return "—";
    const c = Math.max(0, Math.min(100, clampZero(v, 1)));
    return `${c.toFixed(1)}%`;
  }

  function fmtMult(v, dec = 1) {
    if (!isFiniteNum(v) || v <= 0) return "—";
    return `${v.toFixed(dec)}×`;
  }

  function fmtRevB(v) {
    if (!isFiniteNum(v) || v <= 0) return "—";
    if (v >= 100) return `$${v.toFixed(0)}B`;
    if (v >= 1) return `$${v.toFixed(1)}B`;
    return `$${Math.round(v * 1000)}M`;
  }

  function resolveExitPe(stock, exitMode, customExitPe, exactPe) {
    if (exitMode === "mkt20") return 20.0;
    if (exitMode === "cons15") return 15.0;
    if (exitMode === "current") return isFiniteNum(exactPe) && exactPe > 0 ? exactPe : stock.pe;
    if (exitMode === "custom") {
      const n = Number(customExitPe);
      if (Number.isFinite(n) && n >= 4 && n <= 80) return Math.round(n * 10) / 10;
      return 20.0;
    }
    // Default: med25 (own historical median P/E clamped to [8, 25], fallback 20)
    if (isFiniteNum(stock.defExitPe) && stock.defExitPe > 0) return stock.defExitPe;
    if (isFiniteNum(stock.medPe) && stock.medPe > 0) return Math.min(25, Math.max(8, stock.medPe));
    return 20.0;
  }

  function computeImpliedGrowth(pe, exitPe, targetReturnPct, divYieldPct, horizonYears) {
    const r = Number(targetReturnPct) / 100;
    const y = Math.max(0, Math.min(10, Number(divYieldPct) || 0)) / 100;
    const t = Number(horizonYears);
    const ratio = Math.max(0.01, Number(pe) / Number(exitPe));
    const rawImp = (((1 + r) / (1 + y)) * Math.pow(ratio, 1 / t) - 1) * 100;
    const peDrag = (Math.pow(1 / ratio, 1 / t) - 1) * 100;
    return {
      rawImp,
      imp: clampZero(Math.round(rawImp * 10) / 10, 1),
      peDrag: clampZero(Math.round(peDrag * 10) / 10, 1),
    };
  }

  function lookupBaseRate(dist, gImpPct) {
    if (!dist || !Array.isArray(dist.surv) || !dist.surv.length) return 0;
    const sMin = isFiniteNum(dist.survMin) ? dist.survMin : -30;
    const sMax = isFiniteNum(dist.survMax) ? dist.survMax : 50;
    const sStep = isFiniteNum(dist.survStep) ? dist.survStep : 1;
    if (gImpPct <= sMin) return clampZero(Math.round(dist.surv[0] * 10) / 10, 1);
    if (gImpPct >= sMax) return clampZero(Math.round(dist.surv[dist.surv.length - 1] * 10) / 10, 1);
    const pos = (gImpPct - sMin) / sStep;
    const lo = Math.floor(pos);
    const hi = Math.min(dist.surv.length - 1, lo + 1);
    const frac = pos - lo;
    const val = dist.surv[lo] + frac * (dist.surv[hi] - dist.surv[lo]);
    return clampZero(Math.round(Math.max(0, Math.min(100, val)) * 10) / 10, 1);
  }

  function classifyStock(odds, gImp, pe, medPe, roic, hist5) {
    const tags = [];
    if (odds >= 50 && isFiniteNum(roic) && roic >= 15) tags.push("lowbar");
    if (odds <= 10) tags.push("perfection");
    if (isFiniteNum(hist5) && gImp <= hist5 - 5 && odds >= 40) tags.push("discount");
    if (isFiniteNum(medPe) && pe >= 1.4 * medPe) tags.push("reversion");

    let regime = "Moderate Bar";
    if (odds <= 10) regime = "Priced for Perfection";
    else if (odds < 25) regime = "High Bar";
    else if (tags.includes("lowbar")) regime = "Low-Bar Quality";
    else if (odds >= 50) regime = "Reasonable Bar";
    return { tags, regime };
  }

  function computeStockMetrics(stock, baseRates, hKey, targetReturnPct, exitMode, customExitPe) {
    const t = HORIZON_YEARS[hKey] || 10;
    const exactPe = (isFiniteNum(stock.price) && isFiniteNum(stock.eps) && stock.eps > 0)
      ? stock.price / stock.eps
      : stock.pe;
    const exitPe = resolveExitPe(stock, exitMode, customExitPe, exactPe);
    const { rawImp, imp, peDrag } = computeImpliedGrowth(exactPe, exitPe, targetReturnPct, stock.divYld, t);
    const dist = baseRates && baseRates[hKey] && baseRates[hKey][stock.tier];
    const odds = lookupBaseRate(dist, rawImp);
    const { tags, regime } = classifyStock(odds, rawImp, stock.pe, stock.medPe, stock.roic, stock.hist5);
    return {
      stock,
      dist,
      exitPe,
      imp,
      peDrag,
      odds,
      tags,
      regime,
    };
  }

  function computeUniverseMetrics(stocks, baseRates, hKey, targetReturnPct, exitMode, customExitPe) {
    return stocks.map(s => computeStockMetrics(s, baseRates, hKey, targetReturnPct, exitMode, customExitPe));
  }

  function computeSummary(rows) {
    if (!rows.length) {
      return { count: 0, medianImp: 0, medianOdds: 0, lowbarCount: 0, perfectionCount: 0, discountCount: 0, reversionCount: 0 };
    }
    const imps = rows.map(r => r.imp).sort((a, b) => a - b);
    const oddsArr = rows.map(r => r.odds).sort((a, b) => a - b);
    const mid = Math.floor(rows.length / 2);
    const med = arr => (arr.length % 2 === 1 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2);
    let lowbarCount = 0;
    let perfectionCount = 0;
    let discountCount = 0;
    let reversionCount = 0;
    for (const r of rows) {
      if (r.tags.includes("lowbar")) lowbarCount += 1;
      if (r.tags.includes("perfection")) perfectionCount += 1;
      if (r.tags.includes("discount")) discountCount += 1;
      if (r.tags.includes("reversion")) reversionCount += 1;
    }
    return {
      count: rows.length,
      medianImp: clampZero(Math.round(med(imps) * 10) / 10, 1),
      medianOdds: clampZero(Math.round(med(oddsArr) * 10) / 10, 1),
      lowbarCount,
      perfectionCount,
      discountCount,
      reversionCount,
    };
  }

  function badgeClassForRegime(regime) {
    if (regime === "Low-Bar Quality") return "exp-badge--lowbar";
    if (regime === "Reasonable Bar") return "exp-badge--ok";
    if (regime === "Priced for Perfection") return "exp-badge--perf";
    if (regime === "High Bar") return "exp-badge--high";
    return "exp-badge--mod";
  }

  function shortRegimeLabel(regime) {
    if (regime === "Priced for Perfection") return "Perfection";
    if (regime === "Low-Bar Quality") return "Low-Bar";
    if (regime === "Reasonable Bar") return "Reasonable";
    if (regime === "High Bar") return "High Bar";
    return "Moderate";
  }

  function dotColorForRow(row) {
    if (row.tags.includes("perfection")) return DOM_COLORS.perfection;
    if (row.tags.includes("lowbar")) return DOM_COLORS.lowbar;
    if (row.odds >= 50) return DOM_COLORS.reasonable;
    return DOM_COLORS.moderate;
  }

  function exitModeLabel(exitMode, customExitPe) {
    if (exitMode === "mkt20") return "Market 20×";
    if (exitMode === "cons15") return "Conservative 15×";
    if (exitMode === "current") return "No Rerating (Current P/E)";
    if (exitMode === "custom") return `Custom ${Number(customExitPe).toFixed(0)}×`;
    return "Own 10Y Med ≤25×";
  }

  function buildVerdictText(row, hKey, targetReturnPct, tierLabels, baseSpan) {
    const s = row.stock;
    const hYears = HORIZON_YEARS[hKey] || 10;
    const tierLabel = (tierLabels && tierLabels[s.tier]) || s.tier;
    const nPeers = row.dist && row.dist.n ? row.dist.n.toLocaleString("en-US") : "0";
    const peShift = row.exitPe - s.pe;
    const shiftPhrase = Math.abs(peShift) < 0.4
      ? `a flat ${fmtMult(s.pe)} multiple`
      : `P/E moving from ${fmtMult(s.pe)} to ${fmtMult(row.exitPe)} (${fmtPp(row.peDrag, 1)}/yr drag/lift)`;

    let msg = `To return ${Number(targetReturnPct).toFixed(1)}%/yr over ${hYears} years with ${shiftPhrase} and a ${s.divYld.toFixed(2)}% dividend yield, ${s.t} must grow EPS at ${fmtPct(row.imp, 1, true)}/yr.`;
    msg += ` Across ${nPeers} historical ${tierLabel} company-periods (${baseSpan || "1995–2026"}), ${fmtOdds(row.odds)} achieved that hurdle or higher`;
    if (row.dist && isFiniteNum(row.dist.median)) {
      msg += ` (tier median: ${fmtPct(row.dist.median, 1, true)}/yr)`;
    }
    msg += ".";
    if (isFiniteNum(s.hist5)) {
      const diff = s.hist5 - row.imp;
      if (Math.abs(diff) < 0.05) {
        msg += ` Its own trailing 5Y EPS growth was ${fmtPct(s.hist5, 1, true)}/yr (matching the bar).`;
      } else {
        msg += ` Its own trailing 5Y EPS growth was ${fmtPct(s.hist5, 1, true)}/yr (${diff > 0 ? "above" : "below"} the bar by ${Math.abs(diff).toFixed(1)} pp).`;
      }
    }
    return msg;
  }

  function buildMarkdownSummary(row, hKey, targetReturnPct, exitMode, customExitPe, tierLabels, baseSpan) {
    const s = row.stock;
    const hLabel = HORIZON_LABEL[hKey] || hKey.toUpperCase();
    const tierLabel = (tierLabels && tierLabels[s.tier]) || s.tier;
    const lines = [
      `### ${s.n} (${s.t}) — ${hLabel} Market Expectations`,
      `- **Price / EPS (${s.epsSrc}):** $${s.price.toFixed(2)} / $${s.eps.toFixed(2)} (${fmtMult(s.pe)} P/E)`,
      `- **Assumptions:** ${Number(targetReturnPct).toFixed(1)}%/yr target return · Exit P/E ${fmtMult(row.exitPe)} (${exitModeLabel(exitMode, customExitPe)}) · Div yield ${s.divYld.toFixed(2)}%`,
      `- **Implied EPS Growth:** ${fmtPct(row.imp, 1, true)}/yr (P/E shift ${fmtPp(row.peDrag, 1)}/yr)`,
      `- **Historical Base-Rate Odds (${tierLabel}, ${baseSpan || "1995–2026"}):** ${fmtOdds(row.odds)} (tier median ${fmtPct(row.dist ? row.dist.median : null, 1, true)}/yr, n=${row.dist ? row.dist.n : 0})`,
      `- **Regime:** ${row.regime}${isFiniteNum(s.roic) ? ` · ROIC ${s.roic.toFixed(1)}%` : ""}${isFiniteNum(s.hist5) ? ` · 5Y Hist EPS ${fmtPct(s.hist5, 1, true)}/yr` : ""}`,
      `- Source: https://bayesdemon.com/expectations?ticker=${encodeURIComponent(s.t)}&h=${hKey}&r=${Number(targetReturnPct).toFixed(1)}&exit=${encodeURIComponent(exitMode === "custom" ? String(Math.round(customExitPe)) : exitMode)}`,
    ];
    return lines.join("\n");
  }

  function buildHistogramSvg(row, hKey, tierLabels, opts) {
    const dist = row.dist;
    const width = (opts && opts.width) || 780;
    const height = (opts && opts.height) || 290;
    const ml = 46;
    const mr = 22;
    const mt = 48;
    const mb = 44;
    const plotW = width - ml - mr;
    const plotH = height - mt - mb;

    const svg = svgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      width: "100%",
      role: "img",
      class: "exp-hist-svg",
      "aria-label": `${row.stock.t} empirical ${HORIZON_LABEL[hKey] || hKey} EPS growth distribution for ${(tierLabels && tierLabels[row.stock.tier]) || row.stock.tier} peers`,
    });

    const edges = (dist && Array.isArray(dist.histEdges)) ? dist.histEdges : [-25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30, 35, 40];
    const bins = (dist && Array.isArray(dist.hist)) ? dist.hist : [];
    const nBins = edges.length + 1;
    const xMin = edges[0] - 5; // -30
    const xMax = edges[edges.length - 1] + 5; // +45
    const maxPct = Math.max(10, ...bins.map(v => (isFiniteNum(v) ? v : 0)));
    const yMax = Math.ceil(maxPct / 5) * 5;

    const xToPx = v => ml + ((Math.max(xMin, Math.min(xMax, v)) - xMin) / (xMax - xMin)) * plotW;
    const yToPx = v => mt + plotH - (v / yMax) * plotH;

    // Horizontal grid
    const yStep = yMax <= 20 ? 5 : 10;
    for (let yv = 0; yv <= yMax; yv += yStep) {
      const py = yToPx(yv);
      svg.append(
        svgEl("line", {
          x1: ml,
          x2: width - mr,
          y1: py.toFixed(1),
          y2: py.toFixed(1),
          stroke: yv === 0 ? DOM_COLORS.zero : DOM_COLORS.grid,
          "stroke-width": yv === 0 ? "1.2" : "1",
        }),
        svgEl("text", {
          x: ml - 8,
          y: (py + 3.5).toFixed(1),
          fill: DOM_COLORS.dim,
          "font-size": "10",
          "font-family": "JetBrains Mono, ui-monospace, monospace",
          "text-anchor": "end",
        }, `${yv}%`)
      );
    }

    const tailColor = row.odds <= 10 ? DOM_COLORS.barTailBad : (row.odds < 25 ? DOM_COLORS.barTailWarn : DOM_COLORS.barTailOk);
    const needleColor = row.odds <= 10 ? DOM_COLORS.needleBad : (row.odds < 25 ? DOM_COLORS.needleWarn : DOM_COLORS.needleOk);

    // Shaded bins
    for (let i = 0; i < nBins; i++) {
      const bLo = i === 0 ? xMin : edges[i - 1];
      const bHi = i === edges.length ? xMax : edges[i];
      const pct = isFiniteNum(bins[i]) ? bins[i] : 0;
      const x0 = xToPx(bLo) + 1.5;
      const x1 = xToPx(bHi) - 1.5;
      const bw = Math.max(2, x1 - x0);
      const y0 = yToPx(pct);
      const bh = Math.max(0, yToPx(0) - y0);
      const bMid = (bLo + bHi) / 2;
      const inTail = bHi > row.imp;
      const label = i === 0 ? `< ${bHi}%` : (i === edges.length ? `≥ ${bLo}%` : `${bLo}% to ${bHi}%`);

      if (bh > 0) {
        const rect = svgEl("rect", {
          x: x0.toFixed(1),
          y: y0.toFixed(1),
          width: bw.toFixed(1),
          height: bh.toFixed(1),
          rx: "2",
          fill: inTail ? tailColor : DOM_COLORS.barPast,
          opacity: inTail ? (bMid >= row.imp ? "0.82" : "0.45") : "0.85",
        });
        rect.append(svgEl("title", null, `${label}/yr EPS CAGR: ${pct.toFixed(1)}% of peers`));
        svg.append(rect);
      }
    }

    // X-axis ticks
    for (let xv = -30; xv <= 45; xv += 10) {
      const px = xToPx(xv);
      svg.append(
        svgEl("text", {
          x: px.toFixed(1),
          y: (height - mb + 17).toFixed(1),
          fill: DOM_COLORS.muted,
          "font-size": "10",
          "font-family": "JetBrains Mono, ui-monospace, monospace",
          "text-anchor": "middle",
        }, xv === 0 ? "0%" : `${xv > 0 ? "+" : "−"}${Math.abs(xv)}%`)
      );
    }
    svg.append(
      svgEl("text", {
        x: (ml + plotW / 2).toFixed(1),
        y: (height - 8).toFixed(1),
        fill: DOM_COLORS.dim,
        "font-size": "10.5",
        "font-family": "Space Grotesk, system-ui, sans-serif",
        "text-anchor": "middle",
      }, `Annualized ${HORIZON_LABEL[hKey] || hKey} EPS CAGR (empirical peer distribution)`)
    );

    // Tier Median line
    if (dist && isFiniteNum(dist.median)) {
      const mx = xToPx(dist.median);
      svg.append(
        svgEl("line", {
          x1: mx.toFixed(1),
          x2: mx.toFixed(1),
          y1: mt,
          y2: (mt + plotH).toFixed(1),
          stroke: DOM_COLORS.medianLine,
          "stroke-width": "1.2",
          "stroke-dasharray": "4,3",
        }),
        svgEl("text", {
          x: mx.toFixed(1),
          y: (mt - 8).toFixed(1),
          fill: DOM_COLORS.muted,
          "font-size": "9.5",
          "font-family": "JetBrains Mono, ui-monospace, monospace",
          "text-anchor": mx > width - 120 ? "end" : "middle",
        }, `Med ${fmtPct(dist.median, 1, true)}`)
      );
    }

    // Own 5Y Historical EPS CAGR line
    if (isFiniteNum(row.stock.hist5)) {
      const hx = xToPx(row.stock.hist5);
      svg.append(
        svgEl("line", {
          x1: hx.toFixed(1),
          x2: hx.toFixed(1),
          y1: mt + 6,
          y2: (mt + plotH).toFixed(1),
          stroke: DOM_COLORS.histLine,
          "stroke-width": "1.4",
          "stroke-dasharray": "2,3",
        }),
        svgEl("text", {
          x: (hx + (hx > width - 120 ? -5 : 5)).toFixed(1),
          y: (mt + 18).toFixed(1),
          fill: DOM_COLORS.histLine,
          "font-size": "9.5",
          "font-family": "JetBrains Mono, ui-monospace, monospace",
          "text-anchor": hx > width - 120 ? "end" : "start",
        }, `5Y ${fmtPct(row.stock.hist5, 1, true)}`)
      );
    }

    // Implied Growth Needle
    const nx = xToPx(row.imp);
    const alignRight = nx > width - 150;
    const alignLeft = nx < ml + 110;
    const anchor = alignRight ? "end" : (alignLeft ? "start" : "middle");
    const labelX = alignRight ? nx - 6 : (alignLeft ? nx + 6 : nx);

    svg.append(
      svgEl("line", {
        x1: nx.toFixed(1),
        x2: nx.toFixed(1),
        y1: mt - 6,
        y2: (mt + plotH).toFixed(1),
        stroke: needleColor,
        "stroke-width": "2.6",
      }),
      svgEl("circle", {
        cx: nx.toFixed(1),
        cy: (mt - 6).toFixed(1),
        r: "4.5",
        fill: needleColor,
      }),
      svgEl("text", {
        x: labelX.toFixed(1),
        y: (mt - 28).toFixed(1),
        fill: needleColor,
        "font-size": "11.5",
        "font-weight": "700",
        "font-family": "JetBrains Mono, ui-monospace, monospace",
        "text-anchor": anchor,
      }, `Implied ${fmtPct(row.imp, 1, true)}/yr → ${fmtOdds(row.odds)} odds`)
    );

    return svg;
  }

  function filterAndSortRows(rows, tab, sector, query, sortKey, sortDir) {
    const q = (query || "").trim().toLowerCase();
    const out = [];
    for (const r of rows) {
      if (tab && tab !== "all" && !r.tags.includes(tab)) continue;
      if (sector && r.stock.s !== sector) continue;
      if (q) {
        const hay = `${r.stock.t} ${r.stock.n} ${r.stock.s} ${r.stock.sub || ""}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      out.push(r);
    }

    const dir = sortDir === "asc" ? 1 : -1;
    const valOf = (r, key) => {
      if (key === "pe") return r.stock.pe;
      if (key === "exitPe") return r.exitPe;
      if (key === "revB") return r.stock.revB;
      if (key === "imp") return r.imp;
      if (key === "odds") return r.odds;
      if (key === "roic") return r.stock.roic;
      if (key === "hist5") return r.stock.hist5;
      return r.odds;
    };

    out.sort((a, b) => {
      if (sortKey === "t" || sortKey === "s") {
        const av = String(a.stock[sortKey] || "");
        const bv = String(b.stock[sortKey] || "");
        const cmp = av.localeCompare(bv);
        return cmp !== 0 ? cmp * dir : a.stock.t.localeCompare(b.stock.t);
      }
      const av = valOf(a, sortKey);
      const bv = valOf(b, sortKey);
      const aNull = !isFiniteNum(av);
      const bNull = !isFiniteNum(bv);
      if (aNull && bNull) return a.stock.t.localeCompare(b.stock.t);
      if (aNull) return 1;
      if (bNull) return -1;
      const diff = av - bv;
      if (Math.abs(diff) > 1e-9) return diff * dir;
      return a.stock.t.localeCompare(b.stock.t);
    });
    return out;
  }

  function renderShareCardCanvas(row, hKey, targetReturnPct, exitMode, customExitPe, tierLabels, baseSpan) {
    const W = 2400;
    const H = 1350;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const C = getExportPalette();
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle border panel
    ctx.fillStyle = C.panel;
    ctx.fillRect(60, 60, W - 120, H - 120);
    ctx.strokeStyle = C.panelBorder;
    ctx.lineWidth = 3;
    ctx.strokeRect(60, 60, W - 120, H - 120);

    const s = row.stock;
    const tierLabel = (tierLabels && tierLabels[s.tier]) || s.tier;
    const hLabel = HORIZON_LABEL[hKey] || hKey.toUpperCase();
    const tailColor = row.odds <= 10 ? C.barTailBad : (row.odds < 25 ? C.barTailWarn : C.barTailOk);

    // Header
    ctx.fillStyle = C.barTailOk;
    ctx.font = "600 28px 'JetBrains Mono', monospace";
    ctx.fillText(`BAYESDEMON · ${hLabel.toUpperCase()} REVERSE-DCF & BASE RATES`, 120, 145);

    ctx.fillStyle = C.text;
    ctx.font = "700 68px 'Fraunces', Georgia, serif";
    ctx.fillText(`${s.n} (${s.t})`, 120, 232, W - 240);

    ctx.fillStyle = C.muted;
    ctx.font = "500 32px 'Space Grotesk', system-ui, sans-serif";
    ctx.fillText(
      `Price $${s.price.toFixed(2)}  ·  P/E ${fmtMult(s.pe)} (${s.epsSrc}) → Exit ${fmtMult(row.exitPe)}  ·  Target ${Number(targetReturnPct).toFixed(1)}%/yr  ·  ${tierLabel} Peers`,
      120,
      290,
      W - 240
    );

    // Hero KPI band
    const kpis = [
      ["IMPLIED EPS GROWTH", `${fmtPct(row.imp, 1, true)}/yr`, tailColor],
      ["BASE-RATE ODDS", fmtOdds(row.odds), tailColor],
      ["TIER MEDIAN", `${fmtPct(row.dist ? row.dist.median : null, 1, true)}/yr`, C.text],
      ["REGIME", shortRegimeLabel(row.regime).toUpperCase(), tailColor],
    ];
    const kw = (W - 240 - 90) / 4;
    kpis.forEach(([lbl, val, col], idx) => {
      const kx = 120 + idx * (kw + 30);
      ctx.fillStyle = C.kpiBg;
      ctx.fillRect(kx, 340, kw, 160);
      ctx.strokeStyle = C.kpiBorder;
      ctx.lineWidth = 2;
      ctx.strokeRect(kx, 340, kw, 160);
      ctx.fillStyle = C.dim;
      ctx.font = "600 22px 'JetBrains Mono', monospace";
      ctx.fillText(lbl, kx + 28, 392);
      ctx.fillStyle = col;
      ctx.font = "700 48px 'JetBrains Mono', monospace";
      ctx.fillText(val, kx + 28, 458);
    });

    // Histogram plot
    const px0 = 150;
    const py0 = 596;
    const pw = W - 300;
    const ph = 488;
    const dist = row.dist;
    const edges = (dist && dist.histEdges) || [-25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30, 35, 40];
    const bins = (dist && dist.hist) || [];
    const xMin = edges[0] - 5;
    const xMax = edges[edges.length - 1] + 5;
    const maxPct = Math.max(10, ...bins);
    const yMax = Math.ceil(maxPct / 5) * 5;
    const xOf = v => px0 + ((Math.max(xMin, Math.min(xMax, v)) - xMin) / (xMax - xMin)) * pw;
    const yOf = v => py0 + ph - (v / yMax) * ph;

    // Grid
    for (let yv = 0; yv <= yMax; yv += 5) {
      const yy = yOf(yv);
      ctx.strokeStyle = yv === 0 ? C.zero : C.grid;
      ctx.lineWidth = yv === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(px0, yy);
      ctx.lineTo(px0 + pw, yy);
      ctx.stroke();
    }

    // Bars
    for (let i = 0; i <= edges.length; i++) {
      const bLo = i === 0 ? xMin : edges[i - 1];
      const bHi = i === edges.length ? xMax : edges[i];
      const pct = bins[i] || 0;
      const bx0 = xOf(bLo) + 5;
      const bx1 = xOf(bHi) - 5;
      const by = yOf(pct);
      const bh = yOf(0) - by;
      ctx.fillStyle = bHi > row.imp ? tailColor : C.barPast;
      ctx.globalAlpha = bHi > row.imp ? 0.85 : 0.9;
      ctx.fillRect(bx0, by, Math.max(4, bx1 - bx0), bh);
      ctx.globalAlpha = 1;
    }

    // X ticks
    ctx.fillStyle = C.muted;
    ctx.font = "500 24px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    for (let xv = -30; xv <= 45; xv += 10) {
      ctx.fillText(xv === 0 ? "0%" : `${xv > 0 ? "+" : "−"}${Math.abs(xv)}%`, xOf(xv), py0 + ph + 44);
    }

    // Needle
    const nx = xOf(row.imp);
    ctx.strokeStyle = tailColor;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(nx, py0 - 16);
    ctx.lineTo(nx, py0 + ph);
    ctx.stroke();

    ctx.fillStyle = tailColor;
    ctx.beginPath();
    ctx.arc(nx, py0 - 16, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = "700 30px 'JetBrains Mono', monospace";
    ctx.textAlign = nx > px0 + pw - 320 ? "right" : (nx < px0 + 320 ? "left" : "center");
    ctx.fillText(`Implied ${fmtPct(row.imp, 1, true)}/yr`, nx, py0 - 40);

    // Footer & watermark
    ctx.textAlign = "left";
    ctx.fillStyle = C.muted;
    ctx.font = "500 26px 'Space Grotesk', system-ui, sans-serif";
    ctx.fillText(
      `Empirical ${baseSpan || "1995–2026"} SEC base rates (n=${dist ? dist.n : 0} ${tierLabel} periods). Survivorship tilt means true unconditional odds may be lower.`,
      120,
      1215,
      W - 760
    );
    ctx.textAlign = "right";
    ctx.fillStyle = C.barTailOk;
    ctx.font = "700 30px 'JetBrains Mono', monospace";
    ctx.fillText("bayesdemon.com/expectations", W - 120, 1215);

    return canvas;
  }

  function buildScatterSvg(rows, selectedTicker, yAxis, onSelect, tooltipEl, wrapEl) {
    const width = 940;
    const height = 390;
    const ml = 58;
    const mr = 24;
    const mt = 24;
    const mb = 44;
    const plotW = width - ml - mr;
    const plotH = height - mt - mb;

    const plotRows = yAxis === "roic"
      ? rows.filter(r => isFiniteNum(r.stock.roic))
      : rows;

    const xMin = -5;
    const xMax = 35;
    const yMin = yAxis === "roic" ? -10 : 0;
    const yMax = yAxis === "roic" ? 80 : 100;

    const xToPx = v => ml + ((Math.max(xMin, Math.min(xMax, v)) - xMin) / (xMax - xMin)) * plotW;
    const yToPx = v => mt + plotH - ((Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin)) * plotH;

    const svg = svgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      width: "100%",
      role: "img",
      class: "exp-scatter-svg",
      "aria-label": `Market expectations scatter: implied EPS growth versus ${yAxis === "roic" ? "ROIC" : "historical base-rate odds"}`,
    });

    // Gridlines
    const xTicks = [-5, 0, 5, 10, 15, 20, 25, 30, 35];
    for (const xt of xTicks) {
      const px = xToPx(xt);
      svg.append(
        svgEl("line", {
          x1: px.toFixed(1),
          x2: px.toFixed(1),
          y1: mt,
          y2: (mt + plotH).toFixed(1),
          stroke: xt === 10 ? "var(--line-strong, #3b5f6c)" : DOM_COLORS.grid,
          "stroke-width": xt === 10 ? "1.3" : "1",
          "stroke-dasharray": xt === 10 ? "4,4" : null,
        }),
        svgEl("text", {
          x: px.toFixed(1),
          y: (height - mb + 18).toFixed(1),
          fill: DOM_COLORS.muted,
          "font-size": "10",
          "font-family": "JetBrains Mono, ui-monospace, monospace",
          "text-anchor": "middle",
        }, xt === 0 ? "0%" : `${xt > 0 ? "+" : "−"}${Math.abs(xt)}%`)
      );
    }

    const yTicks = yAxis === "roic" ? [-10, 0, 15, 30, 45, 60, 75] : [0, 10, 25, 50, 75, 100];
    for (const yt of yTicks) {
      const py = yToPx(yt);
      const isGuide = (yAxis === "odds" && (yt === 10 || yt === 50)) || (yAxis === "roic" && yt === 15);
      svg.append(
        svgEl("line", {
          x1: ml,
          x2: width - mr,
          y1: py.toFixed(1),
          y2: py.toFixed(1),
          stroke: isGuide ? "var(--line-strong, #3b5f6c)" : DOM_COLORS.grid,
          "stroke-width": isGuide ? "1.2" : "1",
          "stroke-dasharray": isGuide ? "4,4" : null,
        }),
        svgEl("text", {
          x: ml - 8,
          y: (py + 3.5).toFixed(1),
          fill: DOM_COLORS.muted,
          "font-size": "10",
          "font-family": "JetBrains Mono, ui-monospace, monospace",
          "text-anchor": "end",
        }, `${yt}%`)
      );
    }

    svg.append(
      svgEl("text", {
        x: (ml + plotW / 2).toFixed(1),
        y: (height - 8).toFixed(1),
        fill: DOM_COLORS.dim,
        "font-size": "11",
        "font-family": "Space Grotesk, system-ui, sans-serif",
        "text-anchor": "middle",
      }, "Implied EPS Growth Required (%/yr) →"),
      svgEl("text", {
        x: 16,
        y: (mt + plotH / 2).toFixed(1),
        fill: DOM_COLORS.dim,
        "font-size": "11",
        "font-family": "Space Grotesk, system-ui, sans-serif",
        "text-anchor": "middle",
        transform: `rotate(-90 16 ${(mt + plotH / 2).toFixed(1)})`,
      }, yAxis === "roic" ? "Latest FY ROIC (%) →" : "Historical Base-Rate Odds (%) →")
    );

    // Draw non-selected dots first, selected dot last (on top)
    const ordered = plotRows.slice().sort((a, b) => {
      const aSel = a.stock.t === selectedTicker ? 1 : 0;
      const bSel = b.stock.t === selectedTicker ? 1 : 0;
      return aSel - bSel;
    });

    const showTip = (ev, r) => {
      if (!tooltipEl || !wrapEl) return;
      const yVal = yAxis === "roic" ? `${isFiniteNum(r.stock.roic) ? `${r.stock.roic.toFixed(1)}%` : "—"} ROIC` : `${fmtOdds(r.odds)} odds`;
      tooltipEl.replaceChildren(
        el("strong", null, `${r.stock.t} — ${r.stock.n}`),
        el("span", null, `P/E ${fmtMult(r.stock.pe)} → ${fmtMult(r.exitPe)} · Implied ${fmtPct(r.imp, 1, true)}/yr · ${yVal} · ${shortRegimeLabel(r.regime)}`)
      );
      tooltipEl.hidden = false;
      const rect = wrapEl.getBoundingClientRect();
      const px = ev.clientX - rect.left + 12;
      const py = ev.clientY - rect.top - 12;
      tooltipEl.style.left = `${Math.min(Math.max(8, px), Math.max(8, rect.width - 260))}px`;
      tooltipEl.style.top = `${Math.max(8, py)}px`;
    };

    const hideTip = () => {
      if (tooltipEl) tooltipEl.hidden = true;
    };

    for (const r of ordered) {
      const isSel = r.stock.t === selectedTicker;
      const yVal = yAxis === "roic" ? r.stock.roic : r.odds;
      const cx = xToPx(r.imp);
      const cy = yToPx(yVal);
      const dot = svgEl("circle", {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: isSel ? "7" : "4",
        fill: dotColorForRow(r),
        opacity: isSel ? "1" : "0.68",
        stroke: isSel ? "var(--text, #f1f6f4)" : "var(--bg, #091318)",
        "stroke-width": isSel ? "2.2" : "0.7",
        class: isSel ? "exp-dot is-selected" : "exp-dot",
        tabindex: "0",
        role: "button",
        "aria-label": `${r.stock.t}: implied ${fmtPct(r.imp, 1, true)}/yr, odds ${fmtOdds(r.odds)}`,
      });
      dot.addEventListener("pointerenter", ev => showTip(ev, r));
      dot.addEventListener("pointermove", ev => showTip(ev, r));
      dot.addEventListener("pointerleave", hideTip);
      dot.addEventListener("click", () => {
        if (typeof onSelect === "function") onSelect(r.stock.t);
      });
      dot.addEventListener("keydown", ev => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          if (typeof onSelect === "function") onSelect(r.stock.t);
        }
      });
      svg.append(dot);
    }

    return svg;
  }

  function loadSavedAssumptions() {
    try {
      if (typeof localStorage === "undefined") return null;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== "object") return null;
      const h = HORIZONS.includes(obj.horizon) ? obj.horizon : "10y";
      const rNum = Number(obj.targetReturn);
      const r = Number.isFinite(rNum) && rNum >= 6 && rNum <= 20 ? Math.round(rNum * 2) / 2 : 10;
      const em = EXIT_MODES.includes(obj.exitMode) ? obj.exitMode : "med25";
      const ceNum = Number(obj.customExitPe);
      const ce = Number.isFinite(ceNum) && ceNum >= 8 && ceNum <= 40 ? Math.round(ceNum) : 20;
      return { horizon: h, targetReturn: r, exitMode: em, customExitPe: ce };
    } catch {
      return null;
    }
  }

  function saveAssumptions(st) {
    try {
      if (typeof localStorage === "undefined" || !st) return;
      const rRaw = Number(st.targetReturn);
      const ceRaw = Number(st.customExitPe);
      const payload = {
        horizon: HORIZONS.includes(st.horizon) ? st.horizon : "10y",
        targetReturn: Number.isFinite(rRaw) ? Math.min(20, Math.max(6, Math.round(rRaw * 2) / 2)) : 10,
        exitMode: EXIT_MODES.includes(st.exitMode) ? st.exitMode : "med25",
        customExitPe: Number.isFinite(ceRaw) ? Math.min(40, Math.max(8, Math.round(ceRaw))) : 20,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
  }

  // Export pure helpers for Node unit tests
  if (typeof module !== "undefined") {
    module.exports = {
      STORAGE_KEY,
      loadSavedAssumptions,
      saveAssumptions,
      resolveExitPe,
      computeImpliedGrowth,
      lookupBaseRate,
      classifyStock,
      computeStockMetrics,
      computeUniverseMetrics,
      computeSummary,
      fmtPct,
      fmtPp,
      fmtOdds,
      fmtMult,
      buildVerdictText,
      buildMarkdownSummary,
      buildHistogramSvg,
      buildScatterSvg,
      filterAndSortRows,
      shortRegimeLabel,
    };
  }

  if (typeof document === "undefined") return;

  async function init() {
    const statusEl = document.getElementById("exp-status");
    const asOfEl = document.getElementById("exp-asof");
    const noticeEl = document.getElementById("exp-notice");
    const kpiImp = document.getElementById("exp-kpi-imp");
    const kpiCount = document.getElementById("exp-kpi-count");
    const kpiOdds = document.getElementById("exp-kpi-odds");
    const kpiLowbar = document.getElementById("exp-kpi-lowbar");
    const kpiPerf = document.getElementById("exp-kpi-perfection");

    const rSlider = document.getElementById("exp-r-slider");
    const rValEl = document.getElementById("exp-r-val");
    const exitSlider = document.getElementById("exp-exit-slider");
    const exitValEl = document.getElementById("exp-exit-val");
    const resetBtn = document.getElementById("exp-reset-btn");

    const tickerInput = document.getElementById("exp-ticker-input");
    const tickerList = document.getElementById("exp-ticker-list");
    const spotlightTitle = document.getElementById("exp-spotlight-title");
    const spotlightBadge = document.getElementById("exp-spotlight-badge");
    const spotlightMeta = document.getElementById("exp-spotlight-meta");
    const scorecardLink = document.getElementById("exp-scorecard-link");
    const anatomyLink = document.getElementById("exp-anatomy-link");
    const statsStrip = document.getElementById("exp-stats-strip");
    const chartWrap = document.getElementById("exp-chart-wrap");
    const verdictEl = document.getElementById("exp-verdict");

    const exportPngBtn = document.getElementById("exp-export-png");
    const copyMdBtn = document.getElementById("exp-copy-md");
    const copyLinkBtn = document.getElementById("exp-copy-link");

    const scatterWrap = document.getElementById("exp-scatter-wrap");
    const sectorSelect = document.getElementById("exp-sector-filter");
    const tableSearch = document.getElementById("exp-table-search");
    const visibleCountEl = document.getElementById("exp-visible-count");
    const tbody = document.getElementById("exp-table-body");
    const showMoreBtn = document.getElementById("exp-show-more");

    if (!tbody || !chartWrap || !scatterWrap) return;

    let payload = null;
    try {
      const resp = await fetch(DATA_URL, { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      payload = await resp.json();
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = "Unable to load expectations dataset. Please refresh the page.";
        statusEl.hidden = false;
      }
      return;
    }

    const stocks = Array.isArray(payload.stocks) ? payload.stocks : [];
    const baseRates = payload.baseRates || {};
    const tierLabels = payload.tierLabels || {};
    const baseSpan = payload.baseRateSpan || "1995–2026";
    if (!stocks.length) {
      if (statusEl) statusEl.textContent = "No eligible stocks found in dataset.";
      return;
    }

    if (asOfEl) {
      asOfEl.textContent = `As of ${payload.asOf || "—"} · ${baseSpan} SEC base rates · ${stocks.length} stocks`;
    }
    if (statusEl) statusEl.hidden = true;

    // Populate sector select
    if (sectorSelect) {
      const sectors = Array.from(new Set(stocks.map(s => s.s).filter(Boolean))).sort();
      sectors.forEach(sec => {
        sectorSelect.append(el("option", { value: sec }, sec));
      });
    }

    // Parse URL state (explicit URL param wins; otherwise fall back to saved preferences)
    const params = new URLSearchParams(window.location.search);
    const saved = loadSavedAssumptions();
    const rawH = params.get("h");
    const rawR = params.get("r");
    const paramR = rawR !== null && rawR !== "" ? Number(rawR) : NaN;
    const paramExit = (params.get("exit") || "").trim();
    const paramTicker = (params.get("ticker") || "").trim().toUpperCase();

    const state = {
      horizon: HORIZONS.includes(rawH) ? rawH : (saved ? saved.horizon : "10y"),
      targetReturn: Number.isFinite(paramR) && paramR >= 6 && paramR <= 20
        ? Math.round(paramR * 2) / 2
        : (saved ? saved.targetReturn : 10),
      exitMode: saved ? saved.exitMode : "med25",
      customExitPe: saved ? saved.customExitPe : 20,
      ticker: "AAPL",
      yAxis: "odds",
      tab: "all",
      sector: "",
      query: "",
      sortKey: "odds",
      sortDir: "desc",
      showAll: false,
    };

    if (paramExit) {
      if (EXIT_MODES.includes(paramExit)) {
        state.exitMode = paramExit;
      } else if (Number.isFinite(Number(paramExit))) {
        const n = Number(paramExit);
        if (n >= 8 && n <= 40) {
          state.exitMode = "custom";
          state.customExitPe = Math.round(n);
        }
      }
    }

    const matchByTicker = t => {
      if (!t) return null;
      const up = t.toUpperCase();
      return (
        stocks.find(s => s.t.toUpperCase() === up) ||
        stocks.find(s => s.t.toUpperCase().replace(".", "-") === up.replace(".", "-")) ||
        null
      );
    };

    const initialStock = matchByTicker(paramTicker) || matchByTicker("AAPL") || stocks[0];
    state.ticker = initialStock.t;

    // Create absolute-positioned tooltip once inside scatterWrap (0.0px layout shift)
    const tooltipEl = el("div", { class: "exp-tooltip", role: "tooltip", hidden: "" });

    let computedRows = [];
    let currentRow = null;
    let noticeTimer = null;

    const showNotice = msg => {
      if (!noticeEl) return;
      noticeEl.textContent = msg;
      noticeEl.hidden = false;
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        noticeEl.hidden = true;
      }, 2800);
    };

    const syncUrl = () => {
      const p = new URLSearchParams();
      p.set("ticker", state.ticker);
      p.set("h", state.horizon);
      p.set("r", String(state.targetReturn));
      p.set("exit", state.exitMode === "custom" ? String(Math.round(state.customExitPe)) : state.exitMode);
      const next = `${window.location.pathname}?${p.toString()}`;
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, "", next);
      }
    };

    const syncControls = () => {
      document.querySelectorAll("#exp-horizon-tabs .exp-horizon-btn").forEach(btn => {
        const active = btn.dataset.horizon === state.horizon;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      if (rSlider) rSlider.value = String(state.targetReturn);
      if (rValEl) rValEl.textContent = `${state.targetReturn.toFixed(1)}%/yr`;
      document.querySelectorAll("#exp-r-presets .exp-pill").forEach(btn => {
        const active = Math.abs(Number(btn.dataset.r) - state.targetReturn) < 1e-6;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      if (exitSlider) exitSlider.value = String(Math.round(state.customExitPe));
      if (exitValEl) exitValEl.textContent = exitModeLabel(state.exitMode, state.customExitPe);
      document.querySelectorAll("#exp-exit-modes .exp-pill").forEach(btn => {
        const active = btn.dataset.exitMode === state.exitMode;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      document.querySelectorAll("#exp-y-toggle .exp-pill").forEach(btn => {
        const active = btn.dataset.yaxis === state.yAxis;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      document.querySelectorAll(".exp-preset-btn").forEach(btn => {
        btn.classList.toggle("is-active", btn.dataset.ticker === state.ticker);
      });
    };

    const renderSpotlight = () => {
      currentRow = computedRows.find(r => r.stock.t === state.ticker) || computedRows[0];
      if (!currentRow) return;
      const s = currentRow.stock;
      const tierLabel = tierLabels[s.tier] || s.tier;
      const hLabel = HORIZON_LABEL[state.horizon] || state.horizon;

      if (spotlightTitle) spotlightTitle.textContent = `${s.n} (${s.t})`;
      if (spotlightBadge) {
        spotlightBadge.className = `exp-badge ${badgeClassForRegime(currentRow.regime)}`;
        spotlightBadge.textContent = currentRow.regime;
      }
      if (spotlightMeta) {
        spotlightMeta.textContent = `${s.s || "Equity"} · ${fmtRevB(s.revB)} rev (${tierLabel} tier) · FY${s.fy} · ${hLabel} hurdle at ${state.targetReturn.toFixed(1)}%/yr`;
      }
      if (scorecardLink) scorecardLink.href = s.u || `/stocks/${s.t}-US`;
      if (anatomyLink) anatomyLink.href = `/return-anatomy?ticker=${encodeURIComponent(s.t)}&h=${state.horizon}`;

      if (statsStrip) {
        const items = [
          ["Price", `$${s.price.toFixed(2)}`, ""],
          [`P/E (${s.epsSrc})`, fmtMult(s.pe), isFiniteNum(s.medPe) ? `10Y med ${fmtMult(s.medPe)}` : "No 10Y med"],
          ["Exit P/E", fmtMult(currentRow.exitPe), fmtPp(currentRow.peDrag, 1) + "/yr"],
          ["Div Yield", `${s.divYld.toFixed(2)}%`, "SEC cash"],
          ["ROIC", isFiniteNum(s.roic) ? `${s.roic.toFixed(1)}%` : "—", isFiniteNum(s.roicWacc) ? `${s.roicWacc.toFixed(2)}× WACC` : "Latest FY"],
          ["5Y Hist EPS", isFiniteNum(s.hist5) ? fmtPct(s.hist5, 1, true) : "—", "SEC CAGR"],
          ["Implied EPS", fmtPct(currentRow.imp, 1, true) + "/yr", hLabel, "is-accent"],
          ["Base-Rate Odds", fmtOdds(currentRow.odds), `${tierLabel} peers`, currentRow.odds <= 10 ? "is-bad" : (currentRow.odds >= 50 ? "is-good" : "is-warn")],
        ];
        statsStrip.replaceChildren(
          ...items.map(([lbl, val, sub, cls]) => {
            const box = el("div", { class: `exp-stat-chip${cls ? ` ${cls}` : ""}` });
            box.append(
              el("span", { class: "exp-stat-lbl" }, lbl),
              el("strong", { class: "exp-stat-val" }, val),
              el("span", { class: "exp-stat-sub" }, sub)
            );
            return box;
          })
        );
      }

      chartWrap.replaceChildren(buildHistogramSvg(currentRow, state.horizon, tierLabels));
      if (verdictEl) {
        verdictEl.textContent = buildVerdictText(currentRow, state.horizon, state.targetReturn, tierLabels, baseSpan);
      }
    };

    const renderScatter = () => {
      const svg = buildScatterSvg(
        computedRows,
        state.ticker,
        state.yAxis,
        ticker => {
          state.ticker = ticker;
          syncControls();
          renderSpotlight();
          renderScatter();
          syncUrl();
          const sp = document.getElementById("exp-spotlight-section");
          if (sp && sp.scrollIntoView) sp.scrollIntoView({ behavior: "smooth", block: "start" });
        },
        tooltipEl,
        scatterWrap
      );
      tooltipEl.hidden = true;
      scatterWrap.replaceChildren(svg, tooltipEl);
    };

    const renderTable = () => {
      const sum = computeSummary(computedRows);
      const tabCounts = {
        all: sum.count,
        lowbar: sum.lowbarCount,
        perfection: sum.perfectionCount,
        discount: sum.discountCount,
        reversion: sum.reversionCount,
      };
      document.querySelectorAll("[data-count-for]").forEach(sp => {
        const k = sp.dataset.countFor;
        if (k in tabCounts) sp.textContent = String(tabCounts[k]);
      });
      document.querySelectorAll("#exp-filter-tabs .exp-tab").forEach(btn => {
        const active = btn.dataset.tab === state.tab;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll(".exp-sort-btn").forEach(btn => {
        const active = btn.dataset.sort === state.sortKey;
        btn.classList.toggle("is-active", active);
        btn.dataset.dir = active ? state.sortDir : "";
      });

      const filtered = filterAndSortRows(computedRows, state.tab, state.sector, state.query, state.sortKey, state.sortDir);
      const visible = state.showAll ? filtered : filtered.slice(0, INITIAL_TABLE_ROWS);
      if (visibleCountEl) {
        visibleCountEl.textContent = `Showing ${visible.length} of ${filtered.length} stocks`;
      }

      if (!visible.length) {
        const tr = el("tr", { class: "exp-empty-row" });
        tr.append(el("td", { colspan: "10" }, "No stocks match the current filter criteria."));
        tbody.replaceChildren(tr);
      } else {
        const frag = document.createDocumentFragment();
        for (const r of visible) {
          const s = r.stock;
          const tr = el("tr", { class: s.t === state.ticker ? "exp-row is-selected" : "exp-row" });

          const tdStock = el("td", { class: "exp-cell-stock" });
          const link = el("a", { href: s.u || `/stocks/${s.t}-US`, class: "exp-ticker-link" }, s.t);
          link.addEventListener("click", ev => {
            if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
            ev.preventDefault();
            state.ticker = s.t;
            syncControls();
            renderSpotlight();
            renderScatter();
            renderTable();
            syncUrl();
            const sp = document.getElementById("exp-spotlight-section");
            if (sp && sp.scrollIntoView) sp.scrollIntoView({ behavior: "smooth", block: "start" });
          });
          tdStock.append(link, el("span", { class: "exp-company-sub" }, s.n));

          const oddsCls = r.odds <= 10 ? "exp-neg" : (r.odds >= 50 ? "exp-pos" : "");
          const tdRegime = el("td", { class: "exp-col-regime" });
          tdRegime.append(el("span", { class: `exp-badge exp-badge--sm ${badgeClassForRegime(r.regime)}` }, shortRegimeLabel(r.regime)));

          tr.append(
            tdStock,
            el("td", { class: "exp-col-sector" }, s.s || "—"),
            el("td", { class: "is-num" }, fmtMult(s.pe)),
            el("td", { class: "is-num exp-col-exit" }, fmtMult(r.exitPe)),
            el("td", { class: "exp-col-tier" }, tierLabels[s.tier] || s.tier),
            el("td", { class: "is-num exp-cell-imp" }, fmtPct(r.imp, 1, true)),
            el("td", { class: `is-num exp-cell-odds ${oddsCls}` }, fmtOdds(r.odds)),
            el("td", { class: "is-num exp-col-roic" }, isFiniteNum(s.roic) ? `${s.roic.toFixed(1)}%` : "—"),
            el("td", { class: "is-num exp-col-hist5" }, isFiniteNum(s.hist5) ? fmtPct(s.hist5, 1, true) : "—"),
            tdRegime
          );
          frag.append(tr);
        }
        tbody.replaceChildren(frag);
      }

      if (showMoreBtn) {
        if (filtered.length > INITIAL_TABLE_ROWS && !state.showAll) {
          showMoreBtn.hidden = false;
          showMoreBtn.textContent = `Show all ${filtered.length} stocks`;
        } else if (filtered.length > INITIAL_TABLE_ROWS && state.showAll) {
          showMoreBtn.hidden = false;
          showMoreBtn.textContent = `Show top ${INITIAL_TABLE_ROWS}`;
        } else {
          showMoreBtn.hidden = true;
        }
      }
    };

    const recalcAndRender = () => {
      computedRows = computeUniverseMetrics(
        stocks,
        baseRates,
        state.horizon,
        state.targetReturn,
        state.exitMode,
        state.customExitPe
      );
      const sum = computeSummary(computedRows);
      if (kpiImp) kpiImp.textContent = `${fmtPct(sum.medianImp, 1, true)}/yr`;
      if (kpiCount) kpiCount.textContent = `${sum.count} eligible stocks (${state.horizon.toUpperCase()})`;
      if (kpiOdds) kpiOdds.textContent = fmtOdds(sum.medianOdds);
      if (kpiLowbar) kpiLowbar.textContent = String(sum.lowbarCount);
      if (kpiPerf) kpiPerf.textContent = String(sum.perfectionCount);

      syncControls();
      renderSpotlight();
      renderScatter();
      renderTable();
      syncUrl();
    };

    // Wire horizon tabs
    document.querySelectorAll("#exp-horizon-tabs .exp-horizon-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const nextH = btn.dataset.horizon;
        if (!HORIZONS.includes(nextH) || nextH === state.horizon) return;
        state.horizon = nextH;
        saveAssumptions(state);
        recalcAndRender();
      });
    });

    // Wire target return presets & slider
    document.querySelectorAll("#exp-r-presets .exp-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        state.targetReturn = Number(btn.dataset.r);
        saveAssumptions(state);
        recalcAndRender();
      });
    });
    if (rSlider) {
      rSlider.addEventListener("input", () => {
        state.targetReturn = Number(rSlider.value);
        saveAssumptions(state);
        recalcAndRender();
      });
    }

    // Wire exit P/E mode presets & slider
    document.querySelectorAll("#exp-exit-modes .exp-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.exitMode;
        if (!EXIT_MODES.includes(mode)) return;
        state.exitMode = mode;
        if (mode === "mkt20") state.customExitPe = 20;
        else if (mode === "cons15") state.customExitPe = 15;
        else if (mode === "current" && currentRow) state.customExitPe = Math.min(40, Math.max(8, Math.round(currentRow.stock.pe)));
        else if (mode === "med25" && currentRow) state.customExitPe = Math.min(40, Math.max(8, Math.round(currentRow.stock.defExitPe)));
        saveAssumptions(state);
        recalcAndRender();
      });
    });
    if (exitSlider) {
      exitSlider.addEventListener("input", () => {
        state.exitMode = "custom";
        state.customExitPe = Number(exitSlider.value);
        saveAssumptions(state);
        recalcAndRender();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.horizon = "10y";
        state.targetReturn = 10;
        state.exitMode = "med25";
        state.customExitPe = 20;
        saveAssumptions(state);
        recalcAndRender();
        showNotice("Reset to 10Y · 10.0%/yr target · Own 10Y Med ≤25×.");
      });
    }

    const syncFromStorage = () => {
      const next = loadSavedAssumptions();
      if (!next) return;
      const changed = (
        next.horizon !== state.horizon ||
        next.targetReturn !== state.targetReturn ||
        next.exitMode !== state.exitMode ||
        (next.exitMode === "custom" && next.customExitPe !== state.customExitPe)
      );
      if (!changed) return;
      state.horizon = next.horizon;
      state.targetReturn = next.targetReturn;
      state.exitMode = next.exitMode;
      state.customExitPe = next.customExitPe;
      recalcAndRender();
    };

    window.addEventListener("storage", ev => {
      if (!ev.key || ev.key === STORAGE_KEY) syncFromStorage();
    });
    window.addEventListener("pageshow", ev => {
      if (ev && ev.persisted) syncFromStorage();
    });

    // Preset chips
    document.querySelectorAll(".exp-preset-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const found = matchByTicker(btn.dataset.ticker);
        if (!found) return;
        state.ticker = found.t;
        if (tickerInput) tickerInput.value = "";
        syncControls();
        renderSpotlight();
        renderScatter();
        renderTable();
        syncUrl();
      });
    });

    // Combobox search
    if (tickerInput && tickerList) {
      const closeList = () => {
        tickerList.hidden = true;
        tickerInput.setAttribute("aria-expanded", "false");
      };
      const updateList = () => {
        const q = tickerInput.value.trim().toLowerCase();
        if (!q) {
          closeList();
          return;
        }
        const matches = stocks
          .filter(s => `${s.t} ${s.n}`.toLowerCase().includes(q))
          .slice(0, 8);
        if (!matches.length) {
          closeList();
          return;
        }
        tickerList.replaceChildren(
          ...matches.map(s => {
            const li = el("li", { class: "exp-dropdown-item", role: "option", "data-ticker": s.t });
            li.append(el("strong", null, s.t), el("span", null, s.n));
            li.addEventListener("mousedown", ev => {
              ev.preventDefault();
              state.ticker = s.t;
              tickerInput.value = "";
              closeList();
              syncControls();
              renderSpotlight();
              renderScatter();
              renderTable();
              syncUrl();
            });
            return li;
          })
        );
        tickerList.hidden = false;
        tickerInput.setAttribute("aria-expanded", "true");
      };
      tickerInput.addEventListener("input", updateList);
      tickerInput.addEventListener("blur", () => setTimeout(closeList, 120));
      tickerInput.addEventListener("keydown", ev => {
        if (ev.key === "Escape") {
          closeList();
        } else if (ev.key === "Enter") {
          const first = tickerList.querySelector(".exp-dropdown-item");
          const found = first ? matchByTicker(first.dataset.ticker) : matchByTicker(tickerInput.value.trim());
          if (found) {
            state.ticker = found.t;
            tickerInput.value = "";
            closeList();
            syncControls();
            renderSpotlight();
            renderScatter();
            renderTable();
            syncUrl();
          }
        }
      });
    }

    // Scatter Y-axis toggle
    document.querySelectorAll("#exp-y-toggle .exp-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        const y = btn.dataset.yaxis;
        if (y !== "odds" && y !== "roic") return;
        state.yAxis = y;
        syncControls();
        renderScatter();
      });
    });

    // Leaderboard tabs, sector, search, sort, show more
    document.querySelectorAll("#exp-filter-tabs .exp-tab").forEach(btn => {
      btn.addEventListener("click", () => {
        const t = btn.dataset.tab;
        if (!TABS.includes(t)) return;
        state.tab = t;
        state.showAll = false;
        renderTable();
      });
    });
    if (sectorSelect) {
      sectorSelect.addEventListener("change", () => {
        state.sector = sectorSelect.value;
        state.showAll = false;
        renderTable();
      });
    }
    if (tableSearch) {
      tableSearch.addEventListener("input", () => {
        state.query = tableSearch.value;
        state.showAll = false;
        renderTable();
      });
    }
    document.querySelectorAll(".exp-sort-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.sort;
        if (state.sortKey === k) state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
        else {
          state.sortKey = k;
          state.sortDir = (k === "t" || k === "s") ? "asc" : "desc";
        }
        renderTable();
      });
    });
    if (showMoreBtn) {
      showMoreBtn.addEventListener("click", () => {
        state.showAll = !state.showAll;
        renderTable();
      });
    }

    // Actions: Share Card PNG, Copy Markdown, Copy Link
    if (exportPngBtn) {
      exportPngBtn.addEventListener("click", () => {
        if (!currentRow) return;
        const canvas = renderShareCardCanvas(
          currentRow,
          state.horizon,
          state.targetReturn,
          state.exitMode,
          state.customExitPe,
          tierLabels,
          baseSpan
        );
        if (!canvas) {
          showNotice("Canvas export is unavailable in this browser.");
          return;
        }
        const filename = `bayesdemon-expectations-${currentRow.stock.t.toLowerCase()}-${state.horizon}.png`;
        if (canvas.toBlob) {
          canvas.toBlob(blob => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            const a = el("a", { href: url, download: filename });
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showNotice(`Downloaded ${filename} (2400×1350 PNG).`);
          }, "image/png");
        }
      });
    }

    if (copyMdBtn) {
      copyMdBtn.addEventListener("click", async () => {
        if (!currentRow) return;
        const md = buildMarkdownSummary(
          currentRow,
          state.horizon,
          state.targetReturn,
          state.exitMode,
          state.customExitPe,
          tierLabels,
          baseSpan
        );
        try {
          await navigator.clipboard.writeText(md);
          showNotice("Copied Markdown summary to clipboard.");
        } catch {
          showNotice("Clipboard permission denied — copy from address bar or PNG card.");
        }
      });
    }

    if (copyLinkBtn) {
      copyLinkBtn.addEventListener("click", async () => {
        syncUrl();
        try {
          await navigator.clipboard.writeText(window.location.href);
          showNotice("Copied shareable link to clipboard.");
        } catch {
          showNotice("Clipboard permission denied.");
        }
      });
    }

    recalcAndRender();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
