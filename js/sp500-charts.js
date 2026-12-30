/* Zero-dependency interactive SVG explorer for S&P 500 benchmark charts (schema v1, mobile & fullscreen). */
(() => {
  "use strict";

  const DATA_URL = "data/sp500_benchmark.json";
  const PRICE_RANGES = [
    ["1y", "1Y", 365],
    ["3y", "3Y", 1095],
    ["5y", "5Y", 1826],
    ["10y", "10Y", 3652],
    ["all", "All", null],
  ];
  const BUBBLE_RANGES = [
    ["25y", "25Y", 25],
    ["50y", "50Y", 50],
    ["100y", "100Y", 100],
    ["all", "All", null],
  ];
  const HURDLES = [10, 12.5, 15];

  const isFiniteNum = (v) => typeof v === "number" && Number.isFinite(v);
  const isNullableFinite = (v) => v === null || isFiniteNum(v);
  const isNullablePos = (v) => v === null || (isFiniteNum(v) && v > 0);
  const validDate = (v) => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const ms = Date.parse(`${v}T00:00:00Z`);
    if (!Number.isFinite(ms)) return false;
    return new Date(ms).toISOString().slice(0, 10) === v;
  };
  const isMonotonicDates = (arr) =>
    Array.isArray(arr) && arr.length >= 2 && arr.every((d, i) => validDate(d) && (i === 0 || d > arr[i - 1]));

  function formatDateLabel(day) {
    if (!validDate(day)) return "—";
    return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatMonthLabel(day) {
    if (!validDate(day)) return "—";
    return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatEur(value, decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    const dec = Number.isInteger(decimals) && decimals >= 0 && decimals <= 4 ? decimals : 2;
    return `€${value.toLocaleString("en-GB", { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
  }

  function formatNumber(value, decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    return value.toLocaleString("en-GB", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  function formatCompactNumber(value) {
    if (!isFiniteNum(value)) return "";
    if (Math.abs(value) >= 1000) {
      const k = value / 1000;
      return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`;
    }
    return value % 1 === 0 ? String(value) : value.toFixed(1);
  }

  function formatSignedPct(value, decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    const threshold = 0.5 * Math.pow(10, -decimals);
    const clean = Math.abs(value) < threshold ? 0 : value;
    const str = clean.toFixed(decimals);
    return clean > 0 ? `+${str}%` : `${str}%`;
  }

  function formatDrawdownPct(value, decimals = 2) {
    if (!isFiniteNum(value) || value > 0) return "—";
    const threshold = 0.5 * Math.pow(10, -decimals);
    const clean = Math.abs(value) < threshold ? 0 : value;
    return `${clean.toFixed(decimals)}%`;
  }

  function formatSigma(value, decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    const threshold = 0.5 * Math.pow(10, -decimals);
    const clean = Math.abs(value) < threshold ? 0 : value;
    return `${clean > 0 ? "+" : ""}${clean.toFixed(decimals)}σ`;
  }

  function formatMonths(months) {
    if (!Number.isInteger(months) || months < 0) return "—";
    if (months < 12) return `${months} mo`;
    const y = Math.floor(months / 12);
    const m = months % 12;
    return m === 0 ? `${y}y` : `${y}y ${m}m`;
  }

  function computeLinearTicks(minVal, maxVal, targetCount = 4) {
    if (!isFiniteNum(minVal) || !isFiniteNum(maxVal) || targetCount < 1) return [];
    let lo = minVal;
    let hi = maxVal;
    if (hi <= lo) {
      hi = lo + (Math.abs(lo) || 1);
    }
    const rawStep = (hi - lo) / targetCount;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    let step = mag;
    if (norm > 5) step = 10 * mag;
    else if (norm > 2.5) step = 5 * mag;
    else if (norm > 2) step = 2.5 * mag;
    else if (norm > 1) step = 2 * mag;

    const start = Math.floor(lo / step) * step;
    const end = Math.ceil(hi / step) * step;
    const ticks = [];
    for (let v = start; v <= end + step * 0.001; v += step) {
      const clean = Math.abs(v) < step * 1e-9 ? 0 : Number(v.toFixed(6));
      ticks.push(clean);
      if (ticks.length > 20) break;
    }
    return ticks;
  }

  function computeLogTicks(minVal, maxVal) {
    if (!isFiniteNum(minVal) || !isFiniteNum(maxVal) || minVal <= 0 || maxVal <= minVal) return [];
    const candidates = [1, 2, 5];
    const startExp = Math.floor(Math.log10(minVal)) - 1;
    const endExp = Math.ceil(Math.log10(maxVal)) + 1;
    const ticks = [];
    for (let exp = startExp; exp <= endExp; exp++) {
      const base = Math.pow(10, exp);
      for (const mult of candidates) {
        const val = Number((mult * base).toPrecision(10));
        if (val >= minVal * 0.999 && val <= maxVal * 1.001) {
          ticks.push(val);
        }
      }
    }
    if (ticks.length > 8) {
      return ticks.filter((v) => {
        const lead = Number(v.toExponential(0)[0]);
        return lead === 1 || lead === 2 || lead === 5;
      }).filter((_, idx, arr) => arr.length <= 8 || idx % 2 === 0 || idx === arr.length - 1);
    }
    return ticks;
  }

  function summarizeCagr(rows, benchmarkPct) {
    if (!Array.isArray(rows) || !rows.length || !isFiniteNum(benchmarkPct)) {
      return { mean: null, median: null, beatCount: 0, total: 0, firstYear: null, firstCagr: null };
    }
    const vals = rows.map((r) => r.cagr_pct).filter(isFiniteNum);
    if (!vals.length) {
      return { mean: null, median: null, beatCount: 0, total: rows.length, firstYear: null, firstCagr: null };
    }
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sorted = [...vals].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    const beatCount = rows.filter((r) => isFiniteNum(r.cagr_pct) && r.cagr_pct >= benchmarkPct).length;
    return {
      mean,
      median,
      beatCount,
      total: rows.length,
      firstYear: rows[0].year,
      firstCagr: rows[0].cagr_pct,
    };
  }

  function validate(data) {
    if (!data || typeof data !== "object") return false;
    if (data.schema_version !== 1) return false;
    if (!validDate(data.as_of)) return false;

    const closeEnough = (a, b, tol = 0.011) => isFiniteNum(a) && isFiniteNum(b) && Math.abs(a - b) <= tol;
    const nullableClose = (a, b, tol = 0.011) => (a === null && b === null) || closeEnough(a, b, tol);

    // 1. price_ma
    const pm = data.price_ma;
    if (!pm || typeof pm !== "object") return false;
    if (typeof pm.symbol !== "string" || !pm.symbol.trim()) return false;
    if (!validDate(pm.start) || !validDate(pm.as_of) || pm.start > pm.as_of) return false;
    if (data.as_of !== pm.as_of) return false;
    if (!Number.isInteger(pm.observations) || pm.observations < 2) return false;
    const nPm = pm.observations;
    if (!isMonotonicDates(pm.dates) || pm.dates.length !== nPm) return false;
    if (pm.dates[0] !== pm.start || pm.dates[nPm - 1] !== pm.as_of) return false;
    if (!Array.isArray(pm.prices) || pm.prices.length !== nPm || !pm.prices.every((v) => isFiniteNum(v) && v > 0)) return false;
    if (!Array.isArray(pm.sma100) || pm.sma100.length !== nPm || !pm.sma100.every(isNullablePos)) return false;
    if (!Array.isArray(pm.sma200) || pm.sma200.length !== nPm || !pm.sma200.every(isNullablePos)) return false;
    if (
      !Array.isArray(pm.drawdown_pct) ||
      pm.drawdown_pct.length !== nPm ||
      !pm.drawdown_pct.every((v) => isFiniteNum(v) && v <= 0 && v >= -100)
    ) {
      return false;
    }
    const pmLt = pm.latest;
    if (!pmLt || typeof pmLt !== "object" || pmLt.date !== pm.as_of || !isFiniteNum(pmLt.price) || pmLt.price <= 0) {
      return false;
    }
    if (!closeEnough(pmLt.price, pm.prices[nPm - 1])) return false;
    if (!isNullablePos(pmLt.sma100) || !isNullablePos(pmLt.sma200)) return false;
    if (!nullableClose(pmLt.sma100, pm.sma100[nPm - 1])) return false;
    if (!nullableClose(pmLt.sma200, pm.sma200[nPm - 1])) return false;
    if (!isFiniteNum(pmLt.drawdown_ath_pct) || pmLt.drawdown_ath_pct > 0 || pmLt.drawdown_ath_pct < -100) return false;
    if (!closeEnough(pmLt.drawdown_ath_pct, pm.drawdown_pct[nPm - 1])) return false;
    if (!isFiniteNum(pmLt.ath_price) || pmLt.ath_price <= 0 || pmLt.ath_price < pm.prices[nPm - 1] - 0.011) return false;
    if (!validDate(pmLt.ath_date) || pmLt.ath_date < pm.start || pmLt.ath_date > pm.as_of) return false;
    if (!isNullableFinite(pmLt.vs_sma100_pct) || !isNullableFinite(pmLt.vs_sma200_pct)) return false;
    if (pmLt.golden_cross !== null && typeof pmLt.golden_cross !== "boolean") return false;
    if (typeof pmLt.regime !== "string" || !pmLt.regime.trim()) return false;

    // 2. cagr
    const cg = data.cagr;
    if (!cg || typeof cg !== "object") return false;
    if (typeof cg.symbol !== "string" || !cg.symbol.trim()) return false;
    if (!validDate(cg.as_of) || !isFiniteNum(cg.latest_price) || cg.latest_price <= 0) return false;
    if (!isFiniteNum(cg.benchmark_pct)) return false;
    if (!Array.isArray(cg.rows) || cg.rows.length < 1) return false;
    if (cg.total_years !== cg.rows.length) return false;
    if (!isFiniteNum(cg.min_cagr_pct) || !isFiniteNum(cg.max_cagr_pct)) return false;
    if (!isFiniteNum(cg.average_cagr_pct) || !isFiniteNum(cg.median_cagr_pct)) return false;
    if (
      cg.min_cagr_pct > cg.max_cagr_pct + 0.011 ||
      cg.average_cagr_pct < cg.min_cagr_pct - 0.011 ||
      cg.average_cagr_pct > cg.max_cagr_pct + 0.011 ||
      cg.median_cagr_pct < cg.min_cagr_pct - 0.011 ||
      cg.median_cagr_pct > cg.max_cagr_pct + 0.011
    ) {
      return false;
    }
    if (
      !Number.isInteger(cg.above_benchmark_count) ||
      cg.above_benchmark_count < 0 ||
      cg.above_benchmark_count > cg.rows.length
    ) {
      return false;
    }
    let prevYear = -Infinity;
    for (const r of cg.rows) {
      if (!r || typeof r !== "object") return false;
      if (!Number.isInteger(r.year) || r.year <= prevYear) return false;
      prevYear = r.year;
      if (!validDate(r.entry_date) || r.entry_date.slice(0, 4) !== String(r.year) || r.entry_date > cg.as_of) {
        return false;
      }
      if (!isFiniteNum(r.entry_price) || r.entry_price <= 0) return false;
      if (!isFiniteNum(r.years_elapsed) || r.years_elapsed <= 0) return false;
      if (!isFiniteNum(r.total_return_pct) || !isFiniteNum(r.cagr_pct)) return false;
      if (typeof r.annualized !== "boolean") return false;
    }

    // 3. bubble
    const bb = data.bubble;
    if (!bb || typeof bb !== "object") return false;
    if (typeof bb.sources !== "string" || !bb.sources.trim()) return false;
    if (!Number.isInteger(bb.min_expanding_years) || bb.min_expanding_years < 1) return false;
    if (!validDate(bb.start) || !validDate(bb.as_of) || bb.start > bb.as_of) return false;
    if (!Number.isInteger(bb.observations) || bb.observations < 2) return false;
    if (!isFiniteNum(bb.bubble_threshold) || !isFiniteNum(bb.extreme_threshold) || bb.bubble_threshold >= bb.extreme_threshold) {
      return false;
    }
    const bs = bb.series;
    const nB = bb.observations;
    if (!bs || typeof bs !== "object") return false;
    if (!isMonotonicDates(bs.dates) || bs.dates.length !== nB) return false;
    if (bs.dates[0] !== bb.start || bs.dates[nB - 1] !== bb.as_of) return false;
    if (!Array.isArray(bs.real_price) || bs.real_price.length !== nB || !bs.real_price.every((v) => isFiniteNum(v) && v > 0)) {
      return false;
    }
    for (const key of ["expanding_trend", "expanding_sigma1", "expanding_sigma2", "expanding_sigma3", "full_sample_trend"]) {
      if (!Array.isArray(bs[key]) || bs[key].length !== nB || !bs[key].every(isNullablePos)) return false;
    }
    for (const key of ["full_sample_z", "expanding_z"]) {
      if (!Array.isArray(bs[key]) || bs[key].length !== nB || !bs[key].every(isNullableFinite)) return false;
    }
    const bLt = bb.latest;
    if (!bLt || typeof bLt !== "object" || bLt.date !== bb.as_of) return false;
    if (!isFiniteNum(bLt.real_price) || bLt.real_price <= 0 || !closeEnough(bLt.real_price, bs.real_price[nB - 1])) return false;
    for (const key of ["expanding_trend", "expanding_sigma1", "expanding_sigma2", "expanding_sigma3", "full_sample_trend"]) {
      if (!isNullablePos(bLt[key]) || !nullableClose(bLt[key], bs[key][nB - 1])) return false;
    }
    if (!isNullableFinite(bLt.full_sample_z) || !nullableClose(bLt.full_sample_z, bs.full_sample_z[nB - 1], 0.002)) return false;
    if (!isNullableFinite(bLt.expanding_z) || !nullableClose(bLt.expanding_z, bs.expanding_z[nB - 1], 0.002)) return false;
    if (typeof bLt.in_bubble !== "boolean" || typeof bLt.in_extreme_bubble !== "boolean") return false;
    if (bLt.expanding_z === null) {
      if (bLt.in_bubble || bLt.in_extreme_bubble) return false;
    } else {
      if (bLt.in_bubble !== (bLt.expanding_z >= bb.bubble_threshold)) return false;
      if (bLt.in_extreme_bubble !== (bLt.expanding_z >= bb.extreme_threshold)) return false;
    }
    if (!isNullableFinite(bLt.pct_above_trend) || !isNullableFinite(bLt.pct_vs_sigma2)) return false;
    if (
      !Number.isInteger(bLt.bubble_months) ||
      !Number.isInteger(bLt.expanding_months) ||
      bLt.bubble_months < 0 ||
      bLt.expanding_months < bLt.bubble_months ||
      bLt.expanding_months > nB
    ) {
      return false;
    }
    if (bLt.bubble_pct_of_time !== null && (!isFiniteNum(bLt.bubble_pct_of_time) || bLt.bubble_pct_of_time < 0 || bLt.bubble_pct_of_time > 100)) {
      return false;
    }
    if (!Array.isArray(bb.periods)) return false;
    let prevEnd = null;
    for (let i = 0; i < bb.periods.length; i++) {
      const p = bb.periods[i];
      if (!p || typeof p !== "object") return false;
      if (!validDate(p.start) || !validDate(p.end) || !validDate(p.peak_date)) return false;
      if (p.start < bb.start || p.start > p.peak_date || p.peak_date > p.end || p.end > bb.as_of) return false;
      if (prevEnd !== null && p.start <= prevEnd) return false;
      prevEnd = p.end;
      if (!Number.isInteger(p.months) || p.months < 1) return false;
      if (!isFiniteNum(p.peak_z) || p.peak_z < bb.bubble_threshold - 0.011) return false;
      if (typeof p.ongoing !== "boolean") return false;
      if (p.ongoing && (p.end !== bb.as_of || i !== bb.periods.length - 1)) return false;
    }
    return true;
  }

  function filterPriceRange(pm, range) {
    const spec = PRICE_RANGES.find(([id]) => id === range);
    const days = spec ? spec[2] : null;
    if (!days || pm.dates.length < 2) {
      return {
        dates: pm.dates,
        prices: pm.prices,
        sma100: pm.sma100,
        sma200: pm.sma200,
        drawdown_pct: pm.drawdown_pct,
      };
    }
    const endMs = Date.parse(`${pm.dates[pm.dates.length - 1]}T00:00:00Z`);
    const cutoffMs = endMs - days * 86400000;
    let startIdx = pm.dates.findIndex((d) => Date.parse(`${d}T00:00:00Z`) >= cutoffMs);
    if (startIdx < 0) startIdx = 0;
    if (pm.dates.length - startIdx < 2) startIdx = Math.max(0, pm.dates.length - 2);
    return {
      dates: pm.dates.slice(startIdx),
      prices: pm.prices.slice(startIdx),
      sma100: pm.sma100.slice(startIdx),
      sma200: pm.sma200.slice(startIdx),
      drawdown_pct: pm.drawdown_pct.slice(startIdx),
    };
  }

  function filterBubbleRange(series, range) {
    const spec = BUBBLE_RANGES.find(([id]) => id === range);
    const years = spec ? spec[2] : null;
    if (!years || series.dates.length < 2) return series;
    const endDt = new Date(`${series.dates[series.dates.length - 1]}T00:00:00Z`);
    const cutoffYear = endDt.getUTCFullYear() - years;
    const cutoffIso = `${String(cutoffYear).padStart(4, "0")}-${String(endDt.getUTCMonth() + 1).padStart(2, "0")}-01`;
    let startIdx = series.dates.findIndex((d) => d >= cutoffIso);
    if (startIdx < 0) startIdx = 0;
    if (series.dates.length - startIdx < 2) startIdx = Math.max(0, series.dates.length - 2);
    return {
      dates: series.dates.slice(startIdx),
      real_price: series.real_price.slice(startIdx),
      expanding_trend: series.expanding_trend.slice(startIdx),
      expanding_sigma1: series.expanding_sigma1.slice(startIdx),
      expanding_sigma2: series.expanding_sigma2.slice(startIdx),
      expanding_sigma3: series.expanding_sigma3.slice(startIdx),
      full_sample_trend: series.full_sample_trend.slice(startIdx),
      full_sample_z: series.full_sample_z.slice(startIdx),
      expanding_z: series.expanding_z.slice(startIdx),
    };
  }

  function svgNode(tag, attrs = {}, text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function makeKpi(label, value, detail, tone = "") {
    const card = el("article", "sp500-kpi");
    if (tone) card.dataset.tone = tone;
    card.append(
      el("span", "sp500-kpi-label", label),
      el("strong", "sp500-kpi-value", value),
      el("small", "sp500-kpi-detail", detail)
    );
    return card;
  }

  function buildLinePath(xs, vals, yFn) {
    let d = "";
    let connected = false;
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i];
      if (!isFiniteNum(v)) {
        connected = false;
        continue;
      }
      d += `${connected ? "L" : "M"}${xs[i].toFixed(1)},${yFn(v).toFixed(1)}`;
      connected = true;
    }
    return d;
  }

  function syncFreshness(cardId, asOf, cadenceDays, unavailable = false) {
    const card = document.getElementById(cardId);
    if (!card) return;
    const badge = card.querySelector(".chart-freshness");
    if (!badge) return;
    if (unavailable || !validDate(asOf)) {
      badge.dataset.freshnessState = "unavailable";
      badge.title = "Last updated date could not be verified.";
      badge.replaceChildren(el("span", "chart-freshness-text", "Update date unavailable"));
      return;
    }
    card.dataset.asOf = asOf;
    const parsedMs = Date.parse(`${asOf}T00:00:00Z`);
    const now = new Date();
    const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const ageDays = Math.floor((todayUtcMs - parsedMs) / 86400000);
    const stale = ageDays > cadenceDays;
    const label = formatDateLabel(asOf);
    badge.dataset.freshnessState = stale ? "stale" : "fresh";
    badge.title = stale
      ? `Data as of ${label} (${ageDays} days ago — past ${cadenceDays}-day expected update window)`
      : `Data as of ${label} (${ageDays <= 0 ? "today" : ageDays === 1 ? "1 day ago" : `${ageDays} days ago`})`;
    badge.replaceChildren(el("span", "chart-freshness-text", `Data as of ${label}`));
    if (stale) badge.append(el("span", "chart-stale-badge", "Out of date"));
  }

  function observeWidth(container, onResize) {
    if (typeof ResizeObserver !== "function") return null;
    let prev = container.clientWidth;
    const obs = new ResizeObserver(() => {
      const next = container.clientWidth;
      if (next > 0 && Math.abs(next - prev) > 2) {
        prev = next;
        onResize();
      }
    });
    obs.observe(container);
    return obs;
  }

  function isCompactViewport() {
    if (typeof window === "undefined") return false;
    if (typeof window.matchMedia === "function") {
      return window.matchMedia("(max-width: 600px)").matches;
    }
    return (window.innerWidth || 1024) <= 600;
  }

  function computePlotHeight(baseCompact, baseDesktop, stageEl, compact, dualPanel = false) {
    if (stageEl && stageEl.classList.contains("is-fullscreen") && typeof window !== "undefined") {
      const vh = window.innerHeight || 600;
      const head = typeof document !== "undefined" ? document.querySelector(".sp500-fs-head") : null;
      const headH = head ? head.getBoundingClientRect().height : 56;
      const used = stageEl.querySelectorAll(".sp500-toolbar, .sp500-legend, .sp500-readout-bar");
      let ctrlH = 0;
      used.forEach((node) => {
        ctrlH += node.getBoundingClientRect().height;
      });
      // Keep enough vertical height for dual-panel charts so sub-panels stay legible.
      const chromeH = headH + ctrlH + 46;
      const minH = dualPanel ? 320 : 185;
      return Math.max(minH, Math.min(baseDesktop + 60, Math.floor(vh - chromeH)));
    }
    return compact ? baseCompact : baseDesktop;
  }

  function insetTickY(py, panelTop, hasTitle) {
    return hasTitle && py - panelTop < 14 ? py + 11 : py - 4;
  }

  function appendDeferredInsetTicks(svg, items) {
    let lastY = -Infinity;
    const sorted = [...items].sort((a, b) => a.y - b.y);
    sorted.forEach((tk) => {
      if (tk.y - lastY < 11) return;
      lastY = tk.y;
      svg.append(
        svgNode("text", { x: tk.x, y: tk.y, "text-anchor": tk.anchor || "start", class: tk.cls || "sp500-inset-tick" }, tk.text)
      );
    });
  }

  // Shared lazily-mounted fullscreen modal so rotating to landscape gives ~750–850px plot width.
  let fsState = null;
  function ensureFullscreenModal() {
    if (fsState) return fsState;
    const backdrop = el("div", "sp500-fs-backdrop");
    backdrop.hidden = true;
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-label", "Expanded interactive chart");

    const dialog = el("div", "sp500-fs-dialog");
    const head = el("div", "sp500-fs-head");
    const titleEl = el("h3", "sp500-fs-title", "");
    const closeBtn = el("button", "sp500-fs-close", "Close ×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close fullscreen chart");
    head.append(titleEl, closeBtn);

    const body = el("div", "sp500-fs-body");
    dialog.append(head, body);
    backdrop.append(dialog);
    document.body.append(backdrop);

    const state = {
      backdrop,
      titleEl,
      closeBtn,
      body,
      active: null,
      close() {
        if (!state.active) return;
        const { stageEl, placeholder, openerBtn, onResize, prevOverflow } = state.active;
        state.active = null;
        stageEl.classList.remove("is-fullscreen");
        if (placeholder.parentNode) {
          placeholder.parentNode.insertBefore(stageEl, placeholder);
          placeholder.remove();
        }
        backdrop.hidden = true;
        document.body.style.overflow = prevOverflow;
        openerBtn?.focus({ preventScroll: true });
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => onResize());
        } else {
          onResize();
        }
      },
      open(title, stageEl, openerBtn, onResize) {
        if (state.active) state.close();
        const placeholder = document.createComment("sp500-fs-anchor");
        stageEl.parentNode.insertBefore(placeholder, stageEl);
        const prevOverflow = document.body.style.overflow;
        state.active = { stageEl, placeholder, openerBtn, onResize, prevOverflow };
        titleEl.textContent = title;
        stageEl.classList.add("is-fullscreen");
        body.append(stageEl);
        backdrop.hidden = false;
        document.body.style.overflow = "hidden";
        closeBtn.focus({ preventScroll: true });
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => onResize());
        } else {
          onResize();
        }
      },
    };

    closeBtn.addEventListener("click", () => state.close());
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) state.close();
    });
    document.addEventListener("keydown", (e) => {
      if (!state.active) return;
      const higherOpen = document.querySelector(".cmdk-keys-backdrop:not([hidden]), .cmdk-backdrop:not([hidden])");
      if (higherOpen) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        state.close();
        return;
      }
      if (e.key === "Tab") {
        const focusables = Array.from(
          dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
        ).filter((n) => !n.disabled && !n.hidden && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== "hidden");
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialog.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !dialog.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    }, true);
    window.addEventListener("hashchange", () => {
      if (state.active) state.close();
    });
    const onWinResize = () => {
      if (state.active) state.active.onResize();
    };
    window.addEventListener("resize", onWinResize);
    window.addEventListener("orientationchange", () => setTimeout(onWinResize, 120));

    fsState = state;
    return state;
  }

  function makeExpandButton(title, stageEl, onResize) {
    const btn = el("button", "sp500-pill sp500-expand-btn", "Expand ⤢");
    btn.type = "button";
    btn.setAttribute("aria-label", `Expand ${title} fullscreen`);
    btn.addEventListener("click", () => {
      const modal = ensureFullscreenModal();
      if (modal.active && modal.active.stageEl === stageEl) {
        modal.close();
      } else {
        modal.open(title, stageEl, btn, onResize);
      }
    });
    return btn;
  }

  function makeOptionsToggle(panelEl, onToggle) {
    const btn = el("button", "sp500-pill sp500-options-toggle", "Options ▾");
    btn.type = "button";
    btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", () => {
      const open = panelEl.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", String(open));
      btn.textContent = open ? "Options ▴" : "Options ▾";
      if (typeof onToggle === "function") onToggle(open);
    });
    return btn;
  }

  function makeReadoutBar(onStep, stepUnitLabel) {
    const bar = el("div", "sp500-readout-bar");
    const readout = el("p", "sp500-readout");
    readout.setAttribute("aria-live", "polite");
    const stepper = el("div", "sp500-stepper");
    const prevBtn = el("button", "sp500-step-btn", "‹");
    prevBtn.type = "button";
    prevBtn.setAttribute("aria-label", `Previous ${stepUnitLabel}`);
    prevBtn.addEventListener("click", () => onStep(-1));
    const nextBtn = el("button", "sp500-step-btn", "›");
    nextBtn.type = "button";
    nextBtn.setAttribute("aria-label", `Next ${stepUnitLabel}`);
    nextBtn.addEventListener("click", () => onStep(1));
    stepper.append(prevBtn, nextBtn);
    bar.append(readout, stepper);
    const setBounds = (atStart, atEnd) => {
      prevBtn.disabled = Boolean(atStart);
      nextBtn.disabled = Boolean(atEnd);
    };
    return { bar, readout, setBounds };
  }

  function attachScrubHandlers(svg, idxFromX, onSelect, onKeyDown) {
    let touchStart = null;
    let touchScrubbing = false;
    let touchCancelled = false;
    svg.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") {
        touchStart = { x: e.clientX, y: e.clientY };
        touchScrubbing = false;
        touchCancelled = false;
        return;
      }
      onSelect(idxFromX(e.clientX));
    });
    svg.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") {
        if (!touchStart || touchCancelled) return;
        const dx = Math.abs(e.clientX - touchStart.x);
        const dy = Math.abs(e.clientY - touchStart.y);
        if (!touchScrubbing) {
          if (dx < 6 && dy < 6) return;
          if (dy > dx * 1.25) {
            touchCancelled = true;
            return;
          }
          touchScrubbing = true;
        }
      }
      onSelect(idxFromX(e.clientX));
    });
    svg.addEventListener("pointerup", (e) => {
      if (e.pointerType === "touch" && touchStart && !touchCancelled && !touchScrubbing) {
        onSelect(idxFromX(e.clientX));
      }
      touchStart = null;
      touchScrubbing = false;
      touchCancelled = false;
    });
    svg.addEventListener("pointercancel", () => {
      touchStart = null;
      touchScrubbing = false;
      touchCancelled = false;
    });
    svg.addEventListener("keydown", onKeyDown);
  }

  function makeToggleGroup(ariaLabel, items, getActive, onSelect, extraClass = "") {
    const group = el("div", `sp500-btn-group ${extraClass}`.trim());
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", ariaLabel);
    const buttons = items.map(([val, label]) => {
      const btn = el("button", "sp500-pill", label);
      btn.type = "button";
      btn.dataset.value = String(val);
      btn.setAttribute("aria-pressed", String(getActive() === val));
      btn.addEventListener("click", () => {
        onSelect(val);
      });
      group.append(btn);
      return { val, btn };
    });
    const sync = () => {
      const active = getActive();
      buttons.forEach(({ val, btn }) => {
        btn.setAttribute("aria-pressed", String(active === val));
      });
    };
    return { group, sync };
  }

  // =========================================================================
  // 1. Price & 100/200 SMA + Drawdown Explorer
  // =========================================================================
  function mountPriceMa(host, pm) {
    const mobileInit = isCompactViewport();
    let range = mobileInit ? "3y" : "all";
    let logScale = false;
    let showSma100 = true;
    let showSma200 = true;
    let showDd = !mobileInit;
    let cursorDate = pm.as_of;
    let stepBy = () => {};

    const lt = pm.latest;
    const kpis = el("div", "sp500-kpis");
    const v100Tone = isFiniteNum(lt.vs_sma100_pct) ? (lt.vs_sma100_pct >= 0 ? "good" : "bad") : "";
    const v200Tone = isFiniteNum(lt.vs_sma200_pct) ? (lt.vs_sma200_pct >= 0 ? "good" : "bad") : "";
    const ddTone = lt.drawdown_ath_pct <= -15 ? "bad" : lt.drawdown_ath_pct <= -5 ? "warn" : "good";
    kpis.append(
      makeKpi(
        "Latest close (EUR)",
        formatEur(lt.price, 2),
        `ATH ${formatEur(lt.ath_price, 2)} · ${formatDateLabel(lt.ath_date)}`
      ),
      makeKpi(
        "100-day SMA",
        formatEur(lt.sma100, 2),
        isFiniteNum(lt.vs_sma100_pct) ? `${formatSignedPct(lt.vs_sma100_pct)} vs 100 SMA` : "Warming up",
        v100Tone
      ),
      makeKpi(
        "200-day SMA",
        formatEur(lt.sma200, 2),
        isFiniteNum(lt.vs_sma200_pct) ? `${formatSignedPct(lt.vs_sma200_pct)} vs 200 SMA` : "Warming up",
        v200Tone
      ),
      makeKpi(
        "Drawdown from ATH",
        formatDrawdownPct(lt.drawdown_ath_pct, 2),
        lt.regime || "—",
        ddTone
      )
    );

    const stage = el("div", "sp500-stage");
    const toolbar = el("div", "sp500-toolbar");
    const primaryRow = el("div", "sp500-toolbar-primary");
    const rangeCtrl = makeToggleGroup(
      "Price timeframe",
      PRICE_RANGES.map(([id, label]) => [id, label]),
      () => range,
      (val) => {
        if (range === val) return;
        range = val;
        rangeCtrl.sync();
        renderChart();
      }
    );

    const rightWrap = el("div", "sp500-toolbar-right");
    const scaleCtrl = makeToggleGroup(
      "Price scale",
      [
        ["linear", "Linear"],
        ["log", "Log"],
      ],
      () => (logScale ? "log" : "linear"),
      (val) => {
        const next = val === "log";
        if (logScale === next) return;
        logScale = next;
        scaleCtrl.sync();
        renderChart();
      }
    );

    const overlayGroup = el("div", "sp500-btn-group");
    overlayGroup.setAttribute("role", "group");
    overlayGroup.setAttribute("aria-label", "Chart overlays");
    const makeOverlayBtn = (label, get, toggle) => {
      const btn = el("button", "sp500-pill", label);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(get()));
      btn.addEventListener("click", () => {
        toggle();
        btn.setAttribute("aria-pressed", String(get()));
        updateLegend();
        renderChart();
      });
      overlayGroup.append(btn);
    };
    makeOverlayBtn("100 MA", () => showSma100, () => { showSma100 = !showSma100; });
    makeOverlayBtn("200 MA", () => showSma200, () => { showSma200 = !showSma200; });
    makeOverlayBtn("Drawdown", () => showDd, () => { showDd = !showDd; });

    rightWrap.append(scaleCtrl.group, overlayGroup);
    const actionsWrap = el("div", "sp500-toolbar-actions");
    const optionsBtn = makeOptionsToggle(rightWrap, () => {
      if (stage.classList.contains("is-fullscreen")) renderChart();
    });
    const expandBtn = makeExpandButton(`${pm.symbol} Price & Moving Averages`, stage, () => renderChart());
    actionsWrap.append(optionsBtn, expandBtn);
    primaryRow.append(rangeCtrl.group, actionsWrap);
    toolbar.append(primaryRow, rightWrap);

    const legend = el("div", "sp500-legend");
    const updateLegend = () => {
      const items = [el("span", "sp500-lg sp500-lg--price", `${pm.symbol} price (EUR)`)];
      if (showSma100) items.push(el("span", "sp500-lg sp500-lg--sma100", "100-obs SMA"));
      if (showSma200) items.push(el("span", "sp500-lg sp500-lg--sma200", "200-obs SMA"));
      if (showDd) items.push(el("span", "sp500-lg sp500-lg--dd", "Drawdown from high (%)"));
      legend.replaceChildren(...items);
    };
    updateLegend();

    const { bar: readoutBar, readout, setBounds } = makeReadoutBar((dir) => stepBy(dir), "observation");
    const plotWrap = el("div", "sp500-plot");
    stage.append(toolbar, legend, readoutBar, plotWrap);
    host.replaceChildren(kpis, stage);

    function renderChart() {
      const sliced = filterPriceRange(pm, range);
      const dates = sliced.dates;
      const prices = sliced.prices;
      const sma100 = sliced.sma100;
      const sma200 = sliced.sma200;
      const dds = sliced.drawdown_pct;
      const last = dates.length - 1;
      const times = dates.map((d) => Date.parse(`${d}T00:00:00Z`));
      const spanT = Math.max(86400000, times[last] - times[0]);

      const width = Math.max(280, plotWrap.clientWidth || 920);
      const compact = width < 600;
      const height = computePlotHeight(showDd ? 440 : 305, showDd ? 410 : 320, stage, compact, showDd);
      const left = compact ? 6 : 66;
      const right = compact ? width - 6 : width - 20;
      const pTop = showDd ? 24 : (compact ? 22 : 20);
      const pBot = showDd ? Math.round((height - 62) * 0.64) + pTop : height - 30;
      const ddTop = showDd ? pBot + 32 : 0;
      const ddBot = showDd ? height - 28 : 0;
      const pH = pBot - pTop;
      const ddH = showDd ? ddBot - ddTop : 0;

      const xPos = (t) => left + ((t - times[0]) / spanT) * (right - left);
      const xs = times.map(xPos);

      // Y domain for price panel
      const vals = [...prices];
      if (showSma100) sma100.forEach((v) => { if (isFiniteNum(v)) vals.push(v); });
      if (showSma200) sma200.forEach((v) => { if (isFiniteNum(v)) vals.push(v); });
      let minV = Math.min(...vals);
      let maxV = Math.max(...vals);
      if (maxV <= minV) { maxV = minV * 1.1; minV = minV * 0.9; }

      let yMin;
      let yMax;
      let yTicks;
      let yPrice;
      if (logScale) {
        yMin = minV * 0.92;
        yMax = maxV * 1.08;
        const lMin = Math.log10(yMin);
        const lMax = Math.log10(yMax);
        yTicks = computeLogTicks(yMin, yMax);
        yPrice = (v) => pBot - ((Math.log10(Math.max(1e-6, v)) - lMin) / (lMax - lMin || 1)) * (pBot - pTop);
      } else {
        const pad = (maxV - minV) * 0.08;
        yMin = Math.max(0, minV - pad);
        yMax = maxV + pad;
        const pTickTarget = pH < 130 ? 3 : (compact ? 4 : 5);
        yTicks = computeLinearTicks(yMin, yMax, pTickTarget);
        yMin = Math.min(yMin, yTicks[0] ?? yMin);
        yMax = Math.max(yMax, yTicks[yTicks.length - 1] ?? yMax);
        yPrice = (v) => pBot - ((v - yMin) / (yMax - yMin || 1)) * (pBot - pTop);
      }

      const svg = svgNode("svg", {
        viewBox: `0 0 ${width} ${height}`,
        class: "sp500-svg",
        role: "img",
        tabindex: "0",
        "aria-label": `${pm.symbol} price and moving averages (${dates[0]} to ${dates[last]}). Use pointer or arrow keys to inspect values.`,
      });
      svg.append(
        svgNode("title", {}, `${pm.symbol} Price & Moving Averages (${dates[0]} to ${dates[last]})`),
        svgNode("desc", {}, `Daily EUR close with optional 100/200-observation moving averages and percentage drawdown from peak.`)
      );

      const defs = svgNode("defs");
      const gradPx = svgNode("linearGradient", { id: "sp500-grad-px", x1: "0", y1: "0", x2: "0", y2: "1" });
      gradPx.append(
        svgNode("stop", { offset: "0%", "stop-color": "var(--cool, #84bdf2)", "stop-opacity": "0.22" }),
        svgNode("stop", { offset: "100%", "stop-color": "var(--cool, #84bdf2)", "stop-opacity": "0.01" })
      );
      const gradDd = svgNode("linearGradient", { id: "sp500-grad-dd", x1: "0", y1: "0", x2: "0", y2: "1" });
      gradDd.append(
        svgNode("stop", { offset: "0%", "stop-color": "var(--bad, #f29b9b)", "stop-opacity": "0.28" }),
        svgNode("stop", { offset: "100%", "stop-color": "var(--bad, #f29b9b)", "stop-opacity": "0.03" })
      );
      defs.append(gradPx, gradDd);
      svg.append(defs);

      if (showDd) {
        svg.append(svgNode("text", { x: left, y: pTop - 9, class: "sp500-panel-title" }, `Price (EUR${logScale ? ", log scale" : ""})`));
      }

      // Price gridlines behind paths; defer inset Y-ticks until after data paths
      const priceInsetTicks = [];
      let lastPriceDeskY = Infinity;
      yTicks.forEach((tv) => {
        const py = yPrice(tv);
        if (py < pTop - 4 || py > pBot + 4) return;
        if (!compact && Math.abs(lastPriceDeskY - py) < 14) return;
        lastPriceDeskY = py;
        svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "sp500-grid" }));
        if (compact) {
          priceInsetTicks.push({ x: left + 4, y: insetTickY(py, pTop, showDd), text: `€${Math.round(tv)}` });
        } else {
          svg.append(svgNode("text", { x: left - 7, y: py + 3.5, "text-anchor": "end" }, `€${Math.round(tv)}`));
        }
      });

      const pxLine = buildLinePath(xs, prices, yPrice);
      const pxArea = `${pxLine}L${xs[last].toFixed(1)},${pBot.toFixed(1)}L${xs[0].toFixed(1)},${pBot.toFixed(1)}Z`;
      svg.append(svgNode("path", { d: pxArea, fill: "url(#sp500-grad-px)" }));
      if (showSma200) {
        const d200 = buildLinePath(xs, sma200, yPrice);
        if (d200) svg.append(svgNode("path", { d: d200, class: "sp500-line-sma200" }));
      }
      if (showSma100) {
        const d100 = buildLinePath(xs, sma100, yPrice);
        if (d100) svg.append(svgNode("path", { d: d100, class: "sp500-line-sma100" }));
      }
      svg.append(svgNode("path", { d: pxLine, class: "sp500-line-price" }));

      // Window peak marker (only label "ATH" when it equals the true all-time high)
      let winAthIdx = 0;
      for (let i = 1; i <= last; i++) {
        if (prices[i] >= prices[winAthIdx]) winAthIdx = i;
      }
      const athX = xs[winAthIdx];
      const athY = yPrice(prices[winAthIdx]);
      const isTrueAth = range === "all" || Math.abs(prices[winAthIdx] - pm.latest.ath_price) < 0.01;
      const peakLbl = isTrueAth ? `ATH ${formatEur(prices[winAthIdx], 0)}` : `${range.toUpperCase()} high ${formatEur(prices[winAthIdx], 0)}`;
      svg.append(svgNode("circle", { cx: athX, cy: athY, r: "3.5", class: "sp500-ath-dot" }));
      if (!compact) {
        const athAnchor = athX > right - 108 ? "end" : "start";
        const athDx = athAnchor === "end" ? -7 : 7;
        svg.append(
          svgNode(
            "text",
            { x: athX + athDx, y: Math.max(pTop + 10, athY - 6), "text-anchor": athAnchor, class: "sp500-label-accent" },
            peakLbl
          )
        );
      }

      // Optional drawdown sub-panel
      let yDd = null;
      const ddInsetTicks = [];
      if (showDd) {
        const minDd = Math.min(...dds, -5);
        const step = minDd <= -25 ? 10 : 5;
        const yMinDd = Math.max(-100, Math.floor(minDd / step) * step);
        yDd = (v) => ddTop + (Math.min(0, v) / yMinDd) * (ddBot - ddTop);
        svg.append(svgNode("text", { x: left, y: ddTop - 9, class: "sp500-panel-title" }, "Drawdown from running high (%)"));
        const ddTicks = ddH < 70 ? [0, yMinDd] : [0, yMinDd / 2, yMinDd];
        ddTicks.forEach((tv, i) => {
          const py = yDd(tv);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: i === 0 ? "sp500-zero-line" : "sp500-grid" }));
          const ddLbl = `${Math.abs(tv) < 0.05 ? "0" : tv.toFixed(0)}%`;
          if (compact) {
            ddInsetTicks.push({ x: left + 4, y: insetTickY(py, ddTop, true), text: ddLbl });
          } else {
            svg.append(svgNode("text", { x: left - 7, y: py + 3.5, "text-anchor": "end" }, ddLbl));
          }
        });
        const ddLine = buildLinePath(xs, dds, yDd);
        const ddArea = `${ddLine}L${xs[last].toFixed(1)},${ddTop.toFixed(1)}L${xs[0].toFixed(1)},${ddTop.toFixed(1)}Z`;
        svg.append(svgNode("path", { d: ddArea, fill: "url(#sp500-grad-dd)" }));
        svg.append(svgNode("path", { d: ddLine, class: "sp500-line-dd" }));
      }

      // Draw deferred inset Y-axis ticks on top of fills/paths
      if (priceInsetTicks.length) appendDeferredInsetTicks(svg, priceInsetTicks);
      if (ddInsetTicks.length) appendDeferredInsetTicks(svg, ddInsetTicks);

      // X ticks
      const xTicks = compact ? 3 : 6;
      const showMonth = range === "1y" || range === "3y";
      for (let i = 0; i < xTicks; i++) {
        const t = times[0] + (spanT * i) / (xTicks - 1);
        const dObj = new Date(t);
        const lbl = showMonth
          ? dObj.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })
          : String(dObj.getUTCFullYear());
        svg.append(
          svgNode(
            "text",
            { x: xPos(t), y: height - 8, "text-anchor": i === 0 ? "start" : i === xTicks - 1 ? "end" : "middle" },
            lbl
          )
        );
      }

      // Synchronized crosshair
      const cBot = showDd ? ddBot : pBot;
      const cursor = svgNode("line", { x1: right, x2: right, y1: pTop, y2: cBot, class: "sp500-cursor" });
      const dotPx = svgNode("circle", { r: "4", class: "sp500-dot-price" });
      const dot100 = showSma100 ? svgNode("circle", { r: "3.2", class: "sp500-dot-sma100" }) : null;
      const dot200 = showSma200 ? svgNode("circle", { r: "3.2", class: "sp500-dot-sma200" }) : null;
      const dotDd = showDd ? svgNode("circle", { r: "3.5", class: "sp500-dot-dd" }) : null;
      svg.append(cursor, dotPx);
      if (dot100) svg.append(dot100);
      if (dot200) svg.append(dot200);
      if (dotDd) svg.append(dotDd);

      let selIdx = dates.indexOf(cursorDate);
      if (selIdx < 0) selIdx = last;

      const showAt = (idx) => {
        selIdx = Math.max(0, Math.min(last, idx));
        cursorDate = dates[selIdx];
        const px = xs[selIdx];
        cursor.setAttribute("x1", px);
        cursor.setAttribute("x2", px);
        dotPx.setAttribute("cx", px);
        dotPx.setAttribute("cy", yPrice(prices[selIdx]));
        if (dot100) {
          const v = sma100[selIdx];
          dot100.style.display = isFiniteNum(v) ? "" : "none";
          if (isFiniteNum(v)) { dot100.setAttribute("cx", px); dot100.setAttribute("cy", yPrice(v)); }
        }
        if (dot200) {
          const v = sma200[selIdx];
          dot200.style.display = isFiniteNum(v) ? "" : "none";
          if (isFiniteNum(v)) { dot200.setAttribute("cx", px); dot200.setAttribute("cy", yPrice(v)); }
        }
        if (dotDd && yDd) {
          dotDd.setAttribute("cx", px);
          dotDd.setAttribute("cy", yDd(dds[selIdx]));
        }
        const parts = [
          formatDateLabel(dates[selIdx]),
          `Close ${formatEur(prices[selIdx], 2)}`,
        ];
        if (showSma100 && isFiniteNum(sma100[selIdx])) parts.push(`100 MA ${formatEur(sma100[selIdx], 2)}`);
        if (showSma200 && isFiniteNum(sma200[selIdx])) parts.push(`200 MA ${formatEur(sma200[selIdx], 2)}`);
        parts.push(`DD ${formatDrawdownPct(dds[selIdx], 2)}`);
        readout.textContent = parts.join(" · ");
        setBounds(selIdx <= 0, selIdx >= last);
      };

      const idxFromX = (clientX) => {
        const bounds = svg.getBoundingClientRect();
        const px = ((clientX - bounds.left) / (bounds.width || 1)) * width;
        const targetT = times[0] + ((px - left) / (right - left || 1)) * spanT;
        let lo = 0;
        let hi = last;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (times[mid] < targetT) lo = mid + 1;
          else hi = mid;
        }
        return lo && Math.abs(times[lo - 1] - targetT) < Math.abs(times[lo] - targetT) ? lo - 1 : lo;
      };

      stepBy = (dir) => {
        const delta = range === "1y" ? 1 : 5;
        showAt(selIdx + dir * delta);
      };

      attachScrubHandlers(svg, idxFromX, showAt, (e) => {
        const step = e.shiftKey ? 20 : 1;
        const next = { ArrowLeft: selIdx - step, ArrowRight: selIdx + step, Home: 0, End: last }[e.key];
        if (next !== undefined) { e.preventDefault(); showAt(next); }
      });

      plotWrap.replaceChildren(svg);
      showAt(selIdx);
    }

    renderChart();
    observeWidth(plotWrap, renderChart);
  }

  // =========================================================================
  // 2. Entry-Year CAGR & Total Return Bar Chart
  // =========================================================================
  function mountCagr(host, cg) {
    let metric = "cagr"; // "cagr" | "total"
    let hurdle = HURDLES.includes(cg.benchmark_pct) ? cg.benchmark_pct : 12.5;
    let showMean = true;
    let selectedIdx = cg.rows.length - 1;
    let stepBy = () => {};

    const kpis = el("div", "sp500-kpis");
    const stage = el("div", "sp500-stage");
    const toolbar = el("div", "sp500-toolbar");
    const primaryRow = el("div", "sp500-toolbar-primary");
    const metricCtrl = makeToggleGroup(
      "Return metric",
      [
        ["cagr", "Annualized CAGR"],
        ["total", "Total return"],
      ],
      () => metric,
      (val) => {
        if (metric === val) return;
        metric = val;
        metricCtrl.sync();
        hurdleCtrl.group.hidden = metric !== "cagr";
        updateLegend();
        renderKpis();
        renderChart();
      }
    );

    const rightWrap = el("div", "sp500-toolbar-right");
    const hurdleCtrl = makeToggleGroup(
      "Benchmark hurdle",
      HURDLES.map((h) => [h, `${h}%`]),
      () => hurdle,
      (val) => {
        if (hurdle === val) return;
        hurdle = val;
        hurdleCtrl.sync();
        updateLegend();
        renderKpis();
        renderChart();
      }
    );
    const hurdlePrefix = el("span", "sp500-group-prefix", "Hurdle");
    hurdleCtrl.group.prepend(hurdlePrefix);

    const meanBtn = el("button", "sp500-pill", "Mean line");
    meanBtn.type = "button";
    meanBtn.setAttribute("aria-pressed", String(showMean));
    meanBtn.addEventListener("click", () => {
      showMean = !showMean;
      meanBtn.setAttribute("aria-pressed", String(showMean));
      updateLegend();
      renderChart();
    });

    rightWrap.append(hurdleCtrl.group, meanBtn);
    const actionsWrap = el("div", "sp500-toolbar-actions");
    const optionsBtn = makeOptionsToggle(rightWrap, () => {
      if (stage.classList.contains("is-fullscreen")) renderChart();
    });
    const expandBtn = makeExpandButton(`${cg.symbol} Entry-Year Returns`, stage, () => renderChart());
    actionsWrap.append(optionsBtn, expandBtn);
    primaryRow.append(metricCtrl.group, actionsWrap);
    toolbar.append(primaryRow, rightWrap);

    const legend = el("div", "sp500-legend");
    const { bar: readoutBar, readout, setBounds } = makeReadoutBar((dir) => stepBy(dir), "entry year");
    const plotWrap = el("div", "sp500-plot");
    stage.append(toolbar, legend, readoutBar, plotWrap);
    host.replaceChildren(kpis, stage);

    function renderKpis() {
      if (metric === "total") {
        const tVals = cg.rows.map((r) => r.total_return_pct).filter(isFiniteNum);
        const mean = tVals.reduce((a, b) => a + b, 0) / tVals.length;
        const sorted = [...tVals].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
        const minT = sorted[0];
        const maxT = sorted[sorted.length - 1];
        const posCount = tVals.filter((v) => v >= 0).length;
        const first = cg.rows[0];
        kpis.replaceChildren(
          makeKpi("Mean total return", formatSignedPct(mean, 1), `Across ${cg.rows.length} entry years`, mean >= 0 ? "good" : "bad"),
          makeKpi("Median total return", formatSignedPct(median, 1), `Range ${formatSignedPct(minT, 1)} to ${formatSignedPct(maxT, 1)}`),
          makeKpi("Positive entry years", `${posCount} / ${cg.rows.length}`, "Cumulative EUR gain ≥ 0%", posCount === cg.rows.length ? "good" : ""),
          makeKpi(`Full-history (${first.year}–)`, formatSignedPct(first.total_return_pct, 1), `Latest ${formatEur(cg.latest_price, 2)} · ${formatDateLabel(cg.as_of)}`)
        );
        return;
      }
      const s = summarizeCagr(cg.rows, hurdle);
      const meanTone = isFiniteNum(s.mean) ? (s.mean >= hurdle ? "good" : "warn") : "";
      const beatTone = s.total > 0 && s.beatCount / s.total >= 0.7 ? "good" : "";
      kpis.replaceChildren(
        makeKpi("Mean entry-year CAGR", formatSignedPct(s.mean, 2), `Across ${s.total} entry years`, meanTone),
        makeKpi("Median entry-year CAGR", formatSignedPct(s.median, 2), `Range ${formatSignedPct(cg.min_cagr_pct, 1)} to ${formatSignedPct(cg.max_cagr_pct, 1)}`),
        makeKpi(`Beats ${hurdle}% hurdle`, `${s.beatCount} / ${s.total}`, `Entry years at or above ${hurdle}%`, beatTone),
        makeKpi(`Full-history (${s.firstYear}–)`, formatSignedPct(s.firstCagr, 2), `Latest ${formatEur(cg.latest_price, 2)} · ${formatDateLabel(cg.as_of)}`)
      );
    }

    function updateLegend() {
      const hasPartial = cg.rows.some((r) => !r.annualized);
      const activeVals = cg.rows.map((r) => (metric === "cagr" ? r.cagr_pct : r.total_return_pct));
      const hasNeg = activeVals.some((v) => isFiniteNum(v) && v < 0);
      const items = [];
      if (metric === "cagr") {
        items.push(
          el("span", "sp500-lg sp500-lg--good", `≥ ${hurdle}% hurdle`),
          el("span", "sp500-lg sp500-lg--price", `0% to < ${hurdle}%`)
        );
      } else {
        items.push(el("span", "sp500-lg sp500-lg--good", "Positive total return"));
      }
      if (hasNeg) items.push(el("span", "sp500-lg sp500-lg--bad", "< 0%"));
      if (showMean) items.push(el("span", "sp500-lg sp500-lg--mean", "Mean line"));
      if (hasPartial) items.push(el("span", "sp500-lg sp500-lg--partial", metric === "cagr" ? "* <1Y unannualized" : "* <1Y partial year"));
      legend.replaceChildren(...items);
    }

    function renderChart() {
      const rows = cg.rows;
      const vals = rows.map((r) => (metric === "cagr" ? r.cagr_pct : r.total_return_pct));
      const meanVal = vals.reduce((a, b) => a + b, 0) / vals.length;

      const width = Math.max(280, plotWrap.clientWidth || 920);
      const compact = width < 600;
      const height = computePlotHeight(295, 335, stage, compact);
      const left = compact ? 6 : 58;
      const right = compact ? width - 6 : width - 88;
      const top = 26;
      const bottom = height - 42;
      const plotW = right - left;

      const maxRaw = Math.max(...vals, metric === "cagr" ? hurdle : 0, meanVal, 0);
      const minRaw = Math.min(...vals, 0);
      const padTop = Math.max(2, (maxRaw - minRaw) * 0.14);
      const padBot = minRaw < 0 ? Math.max(2, (maxRaw - minRaw) * 0.12) : 0;
      const ticks = computeLinearTicks(minRaw - padBot, maxRaw + padTop, compact ? 4 : 5);
      const yMin = Math.min(minRaw, ticks[0] ?? 0);
      const yMax = Math.max(maxRaw + padTop * 0.35, ticks[ticks.length - 1] ?? 10);
      const yPos = (v) => bottom - ((v - yMin) / (yMax - yMin || 1)) * (bottom - top);
      const yZero = yPos(0);

      const svg = svgNode("svg", {
        viewBox: `0 0 ${width} ${height}`,
        class: "sp500-svg",
        role: "img",
        tabindex: "0",
        "aria-label": `${cg.symbol} ${metric === "cagr" ? "annualized CAGR" : "cumulative total return"} by entry year. Use pointer or arrow keys to inspect each year.`,
      });
      svg.append(
        svgNode("title", {}, `${cg.symbol} ${metric === "cagr" ? "Annualized CAGR" : "Total Return"} by Entry Year (${rows[0].year}–${rows[rows.length - 1].year})`),
        svgNode("desc", {}, `Entry-year returns through ${cg.as_of}.`)
      );

      // Horizontal gridlines behind bars; save inset Y-ticks to draw on top of bars on mobile
      const insetTicks = [];
      ticks.forEach((tv) => {
        const py = yPos(tv);
        if (py < top - 4 || py > bottom + 4) return;
        svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: tv === 0 ? "sp500-zero-line" : "sp500-grid" }));
        if (compact) {
          insetTicks.push({ y: py - 4, text: `${tv.toFixed(0)}%` });
        } else {
          svg.append(svgNode("text", { x: left - 7, y: py + 3.5, "text-anchor": "end" }, `${tv.toFixed(0)}%`));
        }
      });

      const slotW = plotW / rows.length;
      const barW = Math.max(8, Math.min(34, slotW * 0.68));
      const barEls = [];
      const showValueLabels = !compact && slotW >= 34;
      const valueLabelSpecs = [];

      rows.forEach((r, i) => {
        const val = vals[i];
        const cx = left + slotW * (i + 0.5);
        const bx = cx - barW / 2;
        const byTop = yPos(Math.max(val, 0));
        const byBot = yPos(Math.min(val, 0));
        const bh = Math.max(1.5, byBot - byTop);

        let cls = "sp500-bar-good";
        if (val < 0) cls = "sp500-bar-bad";
        else if (metric === "cagr" && val < hurdle) cls = "sp500-bar-cool";

        const rect = svgNode("rect", {
          x: bx.toFixed(1),
          y: byTop.toFixed(1),
          width: barW.toFixed(1),
          height: bh.toFixed(1),
          rx: "1",
          class: `sp500-bar ${cls}${r.annualized ? "" : " sp500-bar-partial"}`,
        });
        barEls.push(rect);
        svg.append(rect);

        if (showValueLabels) {
          valueLabelSpecs.push({
            x: cx.toFixed(1),
            y: (val >= 0 ? byTop - 6 : byBot + 12).toFixed(1),
            text: `${val.toFixed(1)}`,
          });
        }

        // X year label (thin cleanly on narrow viewports with zero collision near final bar)
        const every = compact ? (rows.length > 10 ? 3 : 2) : 1;
        const isLast = i === rows.length - 1;
        const showYr = isLast || (compact ? i % every === 0 && i < rows.length - 2 : true);
        if (showYr) {
          const yrLbl = compact
            ? `'${String(r.year).slice(-2)}${r.annualized ? "" : "*"}`
            : `${r.year}${r.annualized ? "" : "*"}`;
          svg.append(
            svgNode(
              "text",
              {
                x: cx.toFixed(1),
                y: (bottom + 18).toFixed(1),
                "text-anchor": "middle",
                class: "sp500-x-tick",
              },
              yrLbl
            )
          );
        }

        // Wide invisible hit zone for easy hover/tap
        const hit = svgNode("rect", {
          x: (left + slotW * i).toFixed(1),
          y: top,
          width: slotW.toFixed(1),
          height: bottom - top + 24,
          fill: "transparent",
          class: "sp500-bar-hit",
        });
        hit.addEventListener("pointerenter", (e) => {
          if (e.pointerType !== "touch") selectBar(i);
        });
        hit.addEventListener("pointerdown", (e) => {
          if (e.pointerType !== "touch") selectBar(i);
        });
        hit.addEventListener("click", () => selectBar(i));
        svg.append(hit);
      });

      // Reference lines drawn after bars, then value labels on top with dark halo so lines never cut through digits
      const refLabels = [];
      if (metric === "cagr") {
        const pyH = yPos(hurdle);
        svg.append(svgNode("line", { x1: left, x2: right, y1: pyH, y2: pyH, class: "sp500-ref-hurdle" }));
        refLabels.push({ y: pyH, text: `${hurdle}%`, cls: "sp500-label-warn" });
      }
      if (showMean) {
        const pyM = yPos(meanVal);
        svg.append(svgNode("line", { x1: left, x2: right, y1: pyM, y2: pyM, class: "sp500-ref-mean" }));
        refLabels.push({ y: pyM, text: `Avg ${meanVal.toFixed(1)}%`, cls: "sp500-label-accent" });
      }
      valueLabelSpecs.forEach((vl) => {
        svg.append(
          svgNode(
            "text",
            {
              x: vl.x,
              y: vl.y,
              "text-anchor": "middle",
              class: "sp500-bar-val",
            },
            vl.text
          )
        );
      });
      insetTicks.forEach((tk) => {
        svg.append(
          svgNode("text", { x: left + 4, y: tk.y, "text-anchor": "start", class: "sp500-inset-tick" }, tk.text)
        );
      });
      if (refLabels.length) {
        refLabels.sort((a, b) => a.y - b.y);
        for (let i = 1; i < refLabels.length; i++) {
          if (refLabels[i].y - refLabels[i - 1].y < 14) {
            refLabels[i].y = refLabels[i - 1].y + 14;
          }
        }
        refLabels.forEach((rl) => {
          if (compact) {
            svg.append(
              svgNode("text", { x: right - 4, y: rl.y - 4, "text-anchor": "end", class: `${rl.cls} sp500-inset-badge` }, rl.text)
            );
          } else {
            svg.append(svgNode("text", { x: right + 6, y: rl.y + 3.5, class: rl.cls }, rl.text));
          }
        });
      }

      const selectBar = (idx) => {
        selectedIdx = Math.max(0, Math.min(rows.length - 1, idx));
        barEls.forEach((b, bi) => {
          b.setAttribute("data-active", String(bi === selectedIdx));
        });
        const r = rows[selectedIdx];
        const parts = [
          `Entry ${r.year} (${formatDateLabel(r.entry_date)})`,
          `Start ${formatEur(r.entry_price, 2)}`,
          `${r.years_elapsed.toFixed(2)}y`,
          `${r.annualized ? "CAGR" : "YTD*"} ${formatSignedPct(r.cagr_pct, 2)}`,
          `Total ${formatSignedPct(r.total_return_pct, 2)}`,
        ];
        if (metric === "cagr") {
          const diff = r.cagr_pct - hurdle;
          parts.push(`${formatSignedPct(diff, 2)} vs ${hurdle}% hurdle`);
        }
        readout.textContent = parts.join(" · ");
        setBounds(selectedIdx <= 0, selectedIdx >= rows.length - 1);
      };

      stepBy = (dir) => selectBar(selectedIdx + dir);
      svg.addEventListener("keydown", (e) => {
        const next = {
          ArrowLeft: selectedIdx - 1,
          ArrowRight: selectedIdx + 1,
          Home: 0,
          End: rows.length - 1,
        }[e.key];
        if (next !== undefined) { e.preventDefault(); selectBar(next); }
      });

      plotWrap.replaceChildren(svg);
      selectBar(selectedIdx);
    }

    renderKpis();
    updateLegend();
    renderChart();
    observeWidth(plotWrap, renderChart);
  }

  // =========================================================================
  // 3. Real S&P 500 & Grantham 2-Sigma Bubble Indicator
  // =========================================================================
  function mountBubble(host, bb) {
    const mobileInit = isCompactViewport();
    let range = mobileInit ? "25y" : "all";
    let view = mobileInit ? "price" : "both"; // "both" | "price" | "z"
    let showFullZ = true;
    let showExpZ = true;
    let showBands = true;
    let selectedEp = null;
    let cursorDate = bb.as_of;
    let stepBy = () => {};

    const lt = bb.latest;
    const zTone = lt.in_extreme_bubble || lt.in_bubble ? "bad" : isFiniteNum(lt.expanding_z) && lt.expanding_z >= 1 ? "warn" : "good";
    const statusText = lt.in_extreme_bubble
      ? `Extreme ≥ +${bb.extreme_threshold}σ`
      : lt.in_bubble
        ? `Bubble territory (≥ +${bb.bubble_threshold}σ)`
        : "Below +2σ threshold";

    const kpis = el("div", "sp500-kpis");
    kpis.append(
      makeKpi("Expanding Z-score", formatSigma(lt.expanding_z, 2), statusText, zTone),
      makeKpi(
        "Full-sample Z-score",
        formatSigma(lt.full_sample_z, 2),
        `Trend ${formatNumber(lt.full_sample_trend, 0)} · ${formatMonthLabel(lt.date)}`
      ),
      makeKpi(
        "Real price vs trend",
        formatSignedPct(lt.pct_above_trend, 1),
        `${formatNumber(lt.real_price, 0)} vs +2σ at ${formatNumber(lt.expanding_sigma2, 0)}`,
        isFiniteNum(lt.pct_vs_sigma2) && lt.pct_vs_sigma2 >= 0 ? "bad" : ""
      ),
      makeKpi(
        "Historical bubble share",
        isFiniteNum(lt.bubble_pct_of_time) ? `${lt.bubble_pct_of_time.toFixed(1)}%` : "—",
        `${lt.bubble_months} of ${lt.expanding_months} months ≥ +${bb.bubble_threshold}σ`
      )
    );

    const stage = el("div", "sp500-stage");
    const toolbar = el("div", "sp500-toolbar");
    const primaryRow = el("div", "sp500-toolbar-primary");
    const viewCtrl = makeToggleGroup(
      "Bubble chart panels",
      [
        ["both", "Both"],
        ["price", "Real price"],
        ["z", "Z-score"],
      ],
      () => view,
      (val) => {
        if (view === val) return;
        view = val;
        viewCtrl.sync();
        syncOverlayVisibility();
        updateLegend();
        renderChart();
      }
    );

    const rightWrap = el("div", "sp500-toolbar-right");
    const rangeCtrl = makeToggleGroup(
      "Bubble timeframe",
      BUBBLE_RANGES.map(([id, label]) => [id, label]),
      () => range,
      (val) => {
        if (range === val) return;
        range = val;
        rangeCtrl.sync();
        if (selectedEp) {
          const nextSlice = filterBubbleRange(bb.series, range);
          if (selectedEp.end < nextSlice.dates[0]) {
            selectedEp = null;
            clearEpBtn.hidden = true;
            renderEpisodes();
          }
        }
        renderChart();
      }
    );

    const overlayGroup = el("div", "sp500-btn-group");
    overlayGroup.setAttribute("role", "group");
    overlayGroup.setAttribute("aria-label", "Bubble chart overlays");
    const overlayBtns = {};
    const makeOverlayBtn = (key, label, get, toggle) => {
      const btn = el("button", "sp500-pill", label);
      btn.type = "button";
      btn.dataset.overlay = key;
      btn.setAttribute("aria-pressed", String(get()));
      btn.addEventListener("click", () => {
        toggle();
        syncOverlayPressed();
        updateLegend();
        renderChart();
      });
      overlayBtns[key] = btn;
      overlayGroup.append(btn);
    };
    const syncOverlayPressed = () => {
      overlayBtns.bands.setAttribute("aria-pressed", String(showBands));
      overlayBtns.fullz.setAttribute("aria-pressed", String(showFullZ));
      overlayBtns.expz.setAttribute("aria-pressed", String(showExpZ));
    };
    const syncOverlayVisibility = () => {
      overlayBtns.bands.hidden = view === "z";
      overlayBtns.fullz.hidden = view === "price";
      overlayBtns.expz.hidden = view === "price";
      if (view === "z" && !showFullZ && !showExpZ) {
        showExpZ = true;
        syncOverlayPressed();
      }
    };
    makeOverlayBtn("bands", "σ bands", () => showBands, () => { showBands = !showBands; });
    makeOverlayBtn("fullz", "Full Z", () => showFullZ, () => {
      showFullZ = !showFullZ;
      if (!showFullZ && !showExpZ) showExpZ = true;
    });
    makeOverlayBtn("expz", "Expanding Z", () => showExpZ, () => {
      showExpZ = !showExpZ;
      if (!showFullZ && !showExpZ) showFullZ = true;
    });
    syncOverlayVisibility();

    const clearEpBtn = el("button", "sp500-pill sp500-clear-ep", "Clear episode");
    clearEpBtn.type = "button";
    clearEpBtn.hidden = true;
    clearEpBtn.addEventListener("click", () => {
      selectedEp = null;
      clearEpBtn.hidden = true;
      renderEpisodes();
      renderChart();
    });

    rightWrap.append(overlayGroup);
    const actionsWrap = el("div", "sp500-toolbar-actions");
    const optionsBtn = makeOptionsToggle(rightWrap, () => {
      if (stage.classList.contains("is-fullscreen")) renderChart();
    });
    const expandBtn = makeExpandButton("Real S&P 500 & 2σ Bubble Indicator", stage, () => renderChart());
    actionsWrap.append(clearEpBtn, optionsBtn, expandBtn);
    primaryRow.append(viewCtrl.group, rangeCtrl.group, actionsWrap);
    toolbar.append(primaryRow, rightWrap);

    const legend = el("div", "sp500-legend");
    const updateLegend = () => {
      const items = [];
      const showP = view === "both" || view === "price";
      const showZ = view === "both" || view === "z";
      if (showP && showZ) {
        items.push(el("span", "sp500-lg sp500-lg--price", showFullZ ? "Real S&P 500 / Full Z" : "Real S&P 500"));
        items.push(el("span", "sp500-lg sp500-lg--trend", "Recursive trend"));
        if (showBands) {
          items.push(
            el("span", "sp500-lg sp500-lg--sma100", "+1σ"),
            el("span", "sp500-lg sp500-lg--dd", "+2σ bubble"),
            el("span", "sp500-lg sp500-lg--s3", "+3σ extreme")
          );
        }
        if (showExpZ) items.push(el("span", "sp500-lg sp500-lg--expz", "Expanding Z"));
      } else if (showP) {
        items.push(
          el("span", "sp500-lg sp500-lg--price", "Real S&P 500"),
          el("span", "sp500-lg sp500-lg--trend", "Recursive trend")
        );
        if (showBands) {
          items.push(
            el("span", "sp500-lg sp500-lg--sma100", "+1σ"),
            el("span", "sp500-lg sp500-lg--dd", "+2σ bubble"),
            el("span", "sp500-lg sp500-lg--s3", "+3σ extreme")
          );
        }
      } else {
        if (showFullZ) items.push(el("span", "sp500-lg sp500-lg--price", "Full-sample Z"));
        if (showExpZ) items.push(el("span", "sp500-lg sp500-lg--expz", "Expanding Z"));
        items.push(
          el("span", "sp500-lg sp500-lg--dd", "+2σ bubble"),
          el("span", "sp500-lg sp500-lg--s3", "+3σ extreme")
        );
      }
      legend.replaceChildren(...items);
    };
    updateLegend();

    const { bar: readoutBar, readout, setBounds } = makeReadoutBar((dir) => stepBy(dir), "month");
    const plotWrap = el("div", "sp500-plot");
    stage.append(toolbar, legend, readoutBar, plotWrap);

    // Historical Bubble Episodes Table
    const epSection = el("section", "sp500-episodes-section");
    epSection.setAttribute("aria-label", "Historical recursive bubble episodes");
    epSection.append(
      el("h4", "", `Historical bubble episodes (≥ +${bb.bubble_threshold}σ, ${bb.periods.length} total)`),
      el("p", "sp500-episodes-desc", `Contiguous months where the ${bb.min_expanding_years}-year minimum expanding-window z-score reached +${bb.bubble_threshold}σ. Click any row to highlight it on the chart.`),
      el("p", "sp500-scroll-hint", "Scroll table horizontally for Peak Z →")
    );
    const epTableWrap = el("div", "table-container");
    const epTable = el("table", "reference-table sp500-episodes");
    const epThead = el("thead");
    const hRow = el("tr");
    ["Start", "End", "Peak", "Duration", "Peak Z"].forEach((col) => {
      const th = el("th", "", col);
      th.scope = "col";
      hRow.append(th);
    });
    epThead.append(hRow);
    const epTbody = el("tbody");
    epTable.append(epThead, epTbody);
    epTableWrap.append(epTable);
    epSection.append(epTableWrap);

    const sourceNote = el("p", "sp500-source-note", `Sources: ${bb.sources}. Shading uses a ${bb.min_expanding_years}-year minimum recursive trend.`);

    host.replaceChildren(kpis, stage, epSection, sourceNote);

    function renderEpisodes() {
      epTbody.replaceChildren();
      if (!bb.periods.length) {
        const tr = el("tr");
        const td = el("td", "", "No bubble episodes recorded.");
        td.colSpan = 5;
        tr.append(td);
        epTbody.append(tr);
        return;
      }
      bb.periods.forEach((p) => {
        const tr = el("tr", "sp500-ep-row");
        tr.tabIndex = 0;
        const active = selectedEp && selectedEp.start === p.start && selectedEp.end === p.end;
        if (active) tr.setAttribute("data-selected", "true");
        tr.setAttribute("aria-pressed", String(Boolean(active)));
        const endCell = el("td");
        if (p.ongoing) {
          endCell.append(el("span", "sp500-ongoing-badge", "Ongoing"));
        } else {
          endCell.textContent = formatMonthLabel(p.end);
        }
        tr.append(
          el("td", "", formatMonthLabel(p.start)),
          endCell,
          el("td", "", formatMonthLabel(p.peak_date)),
          el("td", "sp500-num", formatMonths(p.months)),
          el("td", "sp500-num sp500-dd-val", formatSigma(p.peak_z, 2))
        );

        const activate = (restoreFocus) => {
          if (active) {
            selectedEp = null;
          } else {
            selectedEp = p;
            cursorDate = p.peak_date;
            const sliced = filterBubbleRange(bb.series, range);
            if (sliced.dates[0] > p.start) {
              range = "all";
              rangeCtrl.sync();
            }
          }
          clearEpBtn.hidden = !selectedEp;
          renderEpisodes();
          renderChart();
          if (restoreFocus) {
            const match = epTbody.querySelector(`tr.sp500-ep-row[data-start="${p.start}"][data-end="${p.end}"]`);
            match?.focus({ preventScroll: true });
          }
        };
        tr.dataset.start = p.start;
        tr.dataset.end = p.end;
        tr.addEventListener("click", () => activate(false));
        tr.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            activate(true);
          }
        });
        epTbody.append(tr);
      });
    }

    function buildBubbleFillPaths(xs, topArr, baseArr, yFn, isActive, leftBound, rightBound) {
      const paths = [];
      let run = [];
      const avgStep = xs.length > 1 ? Math.abs(xs[xs.length - 1] - xs[0]) / (xs.length - 1) : 3;
      const halfW = Math.max(1.6, avgStep * 0.42);
      const flush = () => {
        if (run.length >= 2) {
          const upper = run.map((i, k) => `${k === 0 ? "M" : "L"}${xs[i].toFixed(1)},${yFn(topArr[i]).toFixed(1)}`).join("");
          const lower = [...run]
            .reverse()
            .map((i) => `L${xs[i].toFixed(1)},${yFn(baseArr(i)).toFixed(1)}`)
            .join("");
          paths.push(`${upper}${lower}Z`);
        } else if (run.length === 1) {
          const i = run[0];
          const x1 = Math.max(leftBound, xs[i] - halfW);
          const x2 = Math.min(rightBound, xs[i] + halfW);
          const yTop = yFn(topArr[i]);
          const yBase = yFn(baseArr(i));
          paths.push(
            `M${x1.toFixed(1)},${yTop.toFixed(1)}L${x2.toFixed(1)},${yTop.toFixed(1)}L${x2.toFixed(1)},${yBase.toFixed(1)}L${x1.toFixed(1)},${yBase.toFixed(1)}Z`
          );
        }
        run = [];
      };
      for (let i = 0; i < xs.length; i++) {
        if (isActive(i)) run.push(i);
        else flush();
      }
      flush();
      return paths;
    }

    function renderChart() {
      const s = filterBubbleRange(bb.series, range);
      const dates = s.dates;
      const last = dates.length - 1;
      const times = dates.map((d) => Date.parse(`${d}T00:00:00Z`));
      const spanT = Math.max(86400000, times[last] - times[0]);

      const showP = view === "both" || view === "price";
      const showZ = view === "both" || view === "z";

      const width = Math.max(280, plotWrap.clientWidth || 920);
      const compact = width < 600;
      const height = computePlotHeight(view === "both" ? 460 : 310, view === "both" ? 465 : 320, stage, compact, view === "both");
      const left = compact ? 6 : 62;
      const right = compact ? width - 6 : width - 48;

      let pTop = 0;
      let pBot = 0;
      let zTop = 0;
      let zBot = 0;
      if (view === "both") {
        pTop = 24;
        pBot = Math.round((height - 62) * 0.57) + pTop;
        zTop = pBot + 36;
        zBot = height - 28;
      } else if (showP) {
        pTop = 24;
        pBot = height - 30;
      } else {
        zTop = 24;
        zBot = height - 30;
      }
      const pH = showP ? pBot - pTop : 0;
      const zH = showZ ? zBot - zTop : 0;

      const xPos = (t) => left + ((t - times[0]) / spanT) * (right - left);
      const xs = times.map(xPos);

      const svg = svgNode("svg", {
        viewBox: `0 0 ${width} ${height}`,
        class: "sp500-svg",
        role: "img",
        tabindex: "0",
        "aria-label": `S&P 500 real price and Grantham two-sigma bubble indicator (${dates[0]} to ${dates[last]}). Use pointer or arrow keys to inspect monthly values.`,
      });
      svg.append(
        svgNode("title", {}, `S&P 500 Real Price & Grantham Two-Sigma Bubble Indicator (${dates[0]} to ${dates[last]})`),
        svgNode("desc", {}, "Log-scale inflation-adjusted S&P 500 price with recursive trend/sigma bands and full-sample vs expanding-window z-scores.")
      );

      // Selected episode highlight band
      if (selectedEp) {
        const epS = Date.parse(`${selectedEp.start}T00:00:00Z`);
        const epE = Date.parse(`${selectedEp.end}T00:00:00Z`);
        if (epE >= times[0] && epS <= times[last]) {
          const bx1 = xPos(Math.max(epS, times[0]));
          const bx2 = xPos(Math.min(epE, times[last]));
          const bw = Math.max(3, bx2 - bx1);
          if (showP) svg.append(svgNode("rect", { x: bx1, y: pTop, width: bw, height: pBot - pTop, class: "sp500-band" }));
          if (showZ) svg.append(svgNode("rect", { x: bx1, y: zTop, width: bw, height: zBot - zTop, class: "sp500-band" }));
        }
      }

      // Upper log-scale real price panel
      let yPrice = null;
      const priceInsetTicks = [];
      if (showP) {
        const vals = [...s.real_price];
        s.expanding_trend.forEach((v) => { if (isFiniteNum(v)) vals.push(v); });
        if (showBands) {
          s.expanding_sigma3.forEach((v) => { if (isFiniteNum(v)) vals.push(v); });
        }
        const minV = Math.min(...vals) * 0.88;
        const maxV = Math.max(...vals) * 1.14;
        const lMin = Math.log10(Math.max(1e-6, minV));
        const lMax = Math.log10(Math.max(1e-5, maxV));
        yPrice = (v) => pBot - ((Math.log10(Math.max(1e-6, v)) - lMin) / (lMax - lMin || 1)) * (pBot - pTop);

        svg.append(svgNode("text", { x: left, y: pTop - 9, class: "sp500-panel-title" }, "Real S&P 500 price (log scale)"));
        let lastDeskY = Infinity;
        computeLogTicks(minV, maxV).forEach((tv) => {
          const py = yPrice(tv);
          if (py < pTop - 3 || py > pBot + 3) return;
          if (!compact && pH < 140 && Math.abs(lastDeskY - py) < 15) return;
          lastDeskY = py;
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "sp500-grid" }));
          if (compact) {
            priceInsetTicks.push({ x: left + 4, y: insetTickY(py, pTop, true), text: formatCompactNumber(tv) });
          } else {
            svg.append(svgNode("text", { x: left - 7, y: py + 3.5, "text-anchor": "end" }, formatCompactNumber(tv)));
          }
        });

        // Bubble territory fill polygons (real_price >= expanding_sigma2)
        if (showBands) {
          const fills = buildBubbleFillPaths(
            xs,
            s.real_price,
            (i) => s.expanding_sigma2[i],
            yPrice,
            (i) => isFiniteNum(s.expanding_sigma2[i]) && s.real_price[i] >= s.expanding_sigma2[i],
            left,
            right
          );
          fills.forEach((d) => svg.append(svgNode("path", { d, class: "sp500-bubble-fill" })));
        }

        const trPath = buildLinePath(xs, s.expanding_trend, yPrice);
        if (trPath) svg.append(svgNode("path", { d: trPath, class: "sp500-line-trend" }));
        if (showBands) {
          const s1 = buildLinePath(xs, s.expanding_sigma1, yPrice);
          const s2 = buildLinePath(xs, s.expanding_sigma2, yPrice);
          const s3 = buildLinePath(xs, s.expanding_sigma3, yPrice);
          if (s1) svg.append(svgNode("path", { d: s1, class: "sp500-line-s1" }));
          if (s2) svg.append(svgNode("path", { d: s2, class: "sp500-line-s2" }));
          if (s3) svg.append(svgNode("path", { d: s3, class: "sp500-line-s3" }));
        }
        svg.append(svgNode("path", { d: buildLinePath(xs, s.real_price, yPrice), class: "sp500-line-price" }));
      }

      // Lower Z-score panel
      let yZ = null;
      const zInsetTicks = [];
      const zInsetBadges = [];
      if (showZ) {
        const zVals = [-2, 0, bb.bubble_threshold, bb.extreme_threshold];
        if (showFullZ) s.full_sample_z.forEach((v) => { if (isFiniteNum(v)) zVals.push(v); });
        if (showExpZ) s.expanding_z.forEach((v) => { if (isFiniteNum(v)) zVals.push(v); });
        const zMin = Math.floor(Math.min(...zVals) - 0.3);
        const zMax = Math.ceil(Math.max(...zVals) + 0.3);
        yZ = (v) => zBot - ((v - zMin) / (zMax - zMin || 1)) * (zBot - zTop);

        svg.append(svgNode("text", { x: left, y: zTop - 9, class: "sp500-panel-title" }, "Standard deviations from trend (z-score)"));
        const zTickTarget = zH < 110 ? 3 : (compact ? 4 : 6);
        computeLinearTicks(zMin, zMax, zTickTarget).forEach((tv) => {
          const py = yZ(tv);
          if (py < zTop - 3 || py > zBot + 3) return;
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: tv === 0 ? "sp500-zero-line" : "sp500-grid" }));
          const zLbl = `${tv > 0 ? "+" : ""}${tv.toFixed(0)}σ`;
          if (compact) {
            zInsetTicks.push({ x: left + 4, y: insetTickY(py, zTop, true), text: zLbl });
          } else {
            svg.append(svgNode("text", { x: left - 7, y: py + 3.5, "text-anchor": "end" }, zLbl));
          }
        });

        // Threshold lines & nudge +2σ/+3σ labels apart by >= 12px when panel height is tight
        const py2 = yZ(bb.bubble_threshold);
        const py3 = yZ(bb.extreme_threshold);
        svg.append(svgNode("line", { x1: left, x2: right, y1: py2, y2: py2, class: "sp500-ref-s2" }));
        svg.append(svgNode("line", { x1: left, x2: right, y1: py3, y2: py3, class: "sp500-ref-s3" }));
        let lbl2Y = compact ? insetTickY(py2, zTop, true) : py2 + 3.5;
        let lbl3Y = compact ? insetTickY(py3, zTop, true) : py3 + 3.5;
        if (lbl2Y - lbl3Y < 12) {
          if (lbl3Y - 12 >= zTop + 10) lbl3Y = lbl2Y - 12;
          else lbl2Y = lbl3Y + 12;
        }
        if (compact) {
          zInsetBadges.push(
            { x: right - 4, y: lbl2Y, anchor: "end", cls: "sp500-label-bad sp500-inset-badge", text: `+${bb.bubble_threshold}σ` },
            { x: right - 4, y: lbl3Y, anchor: "end", cls: "sp500-label-s3 sp500-inset-badge", text: `+${bb.extreme_threshold}σ` }
          );
        } else {
          svg.append(svgNode("text", { x: right + 5, y: lbl2Y, class: "sp500-label-bad" }, `+${bb.bubble_threshold}σ`));
          svg.append(svgNode("text", { x: right + 5, y: lbl3Y, class: "sp500-label-s3" }, `+${bb.extreme_threshold}σ`));
        }

        // Fill above +2σ
        const zFillArr = showExpZ ? s.expanding_z : showFullZ ? s.full_sample_z : null;
        if (zFillArr) {
          const zFills = buildBubbleFillPaths(
            xs,
            zFillArr,
            () => bb.bubble_threshold,
            yZ,
            (i) => isFiniteNum(zFillArr[i]) && zFillArr[i] >= bb.bubble_threshold,
            left,
            right
          );
          zFills.forEach((d) => svg.append(svgNode("path", { d, class: "sp500-bubble-fill" })));
        }

        if (showFullZ) {
          const fz = buildLinePath(xs, s.full_sample_z, yZ);
          if (fz) svg.append(svgNode("path", { d: fz, class: "sp500-line-price" }));
        }
        if (showExpZ) {
          const ez = buildLinePath(xs, s.expanding_z, yZ);
          if (ez) svg.append(svgNode("path", { d: ez, class: "sp500-line-expz" }));
        }
      }

      // Draw deferred inset ticks and badges on top of fills/paths
      if (priceInsetTicks.length) appendDeferredInsetTicks(svg, priceInsetTicks);
      if (zInsetTicks.length) appendDeferredInsetTicks(svg, zInsetTicks);
      zInsetBadges.forEach((b) => {
        svg.append(svgNode("text", { x: b.x, y: b.y, "text-anchor": b.anchor, class: b.cls }, b.text));
      });

      // X year ticks
      const xTicks = compact ? 4 : 7;
      for (let i = 0; i < xTicks; i++) {
        const t = times[0] + (spanT * i) / (xTicks - 1);
        const yr = String(new Date(t).getUTCFullYear());
        svg.append(
          svgNode(
            "text",
            { x: xPos(t), y: height - 8, "text-anchor": i === 0 ? "start" : i === xTicks - 1 ? "end" : "middle" },
            yr
          )
        );
      }

      // Synchronized crosshair
      const cTop = showP ? pTop : zTop;
      const cBot = showZ ? zBot : pBot;
      const cursor = svgNode("line", { x1: right, x2: right, y1: cTop, y2: cBot, class: "sp500-cursor" });
      const dotPx = showP ? svgNode("circle", { r: "3.8", class: "sp500-dot-price" }) : null;
      const dotFz = showZ && showFullZ ? svgNode("circle", { r: "3.5", class: "sp500-dot-price" }) : null;
      const dotEz = showZ && showExpZ ? svgNode("circle", { r: "3.5", class: "sp500-dot-expz" }) : null;
      svg.append(cursor);
      if (dotPx) svg.append(dotPx);
      if (dotFz) svg.append(dotFz);
      if (dotEz) svg.append(dotEz);

      let selIdx = dates.indexOf(cursorDate);
      if (selIdx < 0) selIdx = last;

      const showAt = (idx) => {
        selIdx = Math.max(0, Math.min(last, idx));
        cursorDate = dates[selIdx];
        const px = xs[selIdx];
        cursor.setAttribute("x1", px);
        cursor.setAttribute("x2", px);
        if (dotPx && yPrice) {
          dotPx.setAttribute("cx", px);
          dotPx.setAttribute("cy", yPrice(s.real_price[selIdx]));
        }
        if (dotFz && yZ) {
          const v = s.full_sample_z[selIdx];
          dotFz.style.display = isFiniteNum(v) ? "" : "none";
          if (isFiniteNum(v)) { dotFz.setAttribute("cx", px); dotFz.setAttribute("cy", yZ(v)); }
        }
        if (dotEz && yZ) {
          const v = s.expanding_z[selIdx];
          dotEz.style.display = isFiniteNum(v) ? "" : "none";
          if (isFiniteNum(v)) { dotEz.setAttribute("cx", px); dotEz.setAttribute("cy", yZ(v)); }
        }

        const parts = [formatMonthLabel(dates[selIdx]), `Real ${formatNumber(s.real_price[selIdx], 0)}`];
        if (isFiniteNum(s.expanding_trend[selIdx])) parts.push(`Trend ${formatNumber(s.expanding_trend[selIdx], 0)}`);
        if (isFiniteNum(s.expanding_sigma2[selIdx])) parts.push(`+2σ ${formatNumber(s.expanding_sigma2[selIdx], 0)}`);
        if (isFiniteNum(s.expanding_z[selIdx])) parts.push(`Exp ${formatSigma(s.expanding_z[selIdx], 2)}`);
        if (isFiniteNum(s.full_sample_z[selIdx])) parts.push(`Full ${formatSigma(s.full_sample_z[selIdx], 2)}`);
        readout.textContent = parts.join(" · ");
        setBounds(selIdx <= 0, selIdx >= last);
      };

      const idxFromX = (clientX) => {
        const bounds = svg.getBoundingClientRect();
        const px = ((clientX - bounds.left) / (bounds.width || 1)) * width;
        const targetT = times[0] + ((px - left) / (right - left || 1)) * spanT;
        let lo = 0;
        let hi = last;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (times[mid] < targetT) lo = mid + 1;
          else hi = mid;
        }
        return lo && Math.abs(times[lo - 1] - targetT) < Math.abs(times[lo] - targetT) ? lo - 1 : lo;
      };

      stepBy = (dir) => showAt(selIdx + dir);
      attachScrubHandlers(svg, idxFromX, showAt, (e) => {
        const step = e.shiftKey ? 12 : 1;
        const next = { ArrowLeft: selIdx - step, ArrowRight: selIdx + step, Home: 0, End: last }[e.key];
        if (next !== undefined) { e.preventDefault(); showAt(next); }
      });

      plotWrap.replaceChildren(svg);
      showAt(selIdx);
    }

    renderEpisodes();
    renderChart();
    observeWidth(plotWrap, renderChart);
  }

  function renderError(ids, message) {
    ids.forEach(([cardId, hostId]) => {
      syncFreshness(cardId, null, 14, true);
      const host = document.getElementById(hostId);
      if (!host) return;
      const box = el("p", "sp500-status", message);
      box.setAttribute("role", "status");
      host.replaceChildren(box);
    });
  }

  const CHART_TARGETS = [
    ["chart-CSSPX_Mi_price_moving_averages", "sp500-ma-app"],
    ["chart-CSSPX_Mi_CAGR", "sp500-cagr-app"],
    ["chart-sp500_real_price_bubble_indicator", "sp500-bubble-app"],
  ];

  const DEEP_LINK_IDS = new Set([
    "gallery-indext-stat",
    "chart-CSSPX_Mi_price_moving_averages",
    "chart-CSSPX_Mi_CAGR",
    "chart-sp500_real_price_bubble_indicator",
  ]);
  let userScrolled = false;
  if (typeof window !== "undefined") {
    const markScrolled = () => { userScrolled = true; };
    window.addEventListener("wheel", markScrolled, { passive: true, once: true });
    window.addEventListener("touchstart", markScrolled, { passive: true, once: true });
    window.addEventListener("keydown", (e) => {
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(e.key)) markScrolled();
    }, { passive: true });
  }

  let loadStarted = false;
  async function loadCharts() {
    if (loadStarted) return;
    const maHost = document.getElementById("sp500-ma-app");
    const cagrHost = document.getElementById("sp500-cagr-app");
    const bubbleHost = document.getElementById("sp500-bubble-app");
    if (!maHost && !cagrHost && !bubbleHost) return;
    loadStarted = true;
    try {
      const response = await fetch(DATA_URL, { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!validate(data)) throw new Error("Invalid benchmark schema");

      syncFreshness("chart-CSSPX_Mi_price_moving_averages", data.price_ma.as_of, 14);
      syncFreshness("chart-CSSPX_Mi_CAGR", data.cagr.as_of, 14);
      syncFreshness("chart-sp500_real_price_bubble_indicator", data.bubble.as_of, 75);

      if (maHost) mountPriceMa(maHost, data.price_ma);
      if (cagrHost) mountCagr(cagrHost, data.cagr);
      if (bubbleHost) mountBubble(bubbleHost, data.bubble);

      const hashId = (typeof location !== "undefined" ? location.hash.slice(1).split("?")[0] : "");
      if (!userScrolled && DEEP_LINK_IDS.has(hashId)) {
        const target = document.getElementById(hashId);
        if (target) {
          requestAnimationFrame(() => target.scrollIntoView({ behavior: "instant", block: "start" }));
        }
      }
    } catch {
      renderError(
        CHART_TARGETS,
        "Interactive S&P 500 benchmark data could not be loaded or verified. Refresh the page to try again."
      );
    }
  }

  function init() {
    // Keep index.html #overview cold payload lean: lazy-load until #stats opens.
    // On standalone sp500-drawdown.html (no onFirstSectionOpen), load immediately.
    if (typeof window !== "undefined" && typeof window.onFirstSectionOpen === "function") {
      window.onFirstSectionOpen("stats", loadCharts);
    } else {
      loadCharts();
    }
  }

  if (typeof module !== "undefined") {
    module.exports = {
      validate,
      filterPriceRange,
      filterBubbleRange,
      computeLinearTicks,
      computeLogTicks,
      summarizeCagr,
      formatEur,
      formatSignedPct,
      formatDrawdownPct,
      formatSigma,
      formatDateLabel,
      formatMonthLabel,
      isCompactViewport,
      computePlotHeight,
    };
  }
  if (typeof document === "undefined") return;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
