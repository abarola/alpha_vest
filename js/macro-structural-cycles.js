/* Public-market interactive COVID-adjusted Real M1 YoY, Mises Index, USD Purchasing Power, Housing & Debt Service, Corporate Debt Cycle & Housing Starts explorer. Zero external chart runtime. */
(() => {
  "use strict";

  const ORDER = ["m1_change", "mises", "usd_purchasing_power", "housing_debt", "debt_cycle", "real_estate_cycle"];
  const STD_RANGES = [
    ["10y", "10Y", 10],
    ["20y", "20Y", 20],
    ["40y", "40Y", 40],
    ["all", "All", null],
  ];
  const MISES_WINDOWS = [
    ["1y", "1Y"],
    ["5y", "5Y"],
    ["10y", "10Y"],
    ["max", "Max"],
  ];
  const ALLOWED_SOURCE_HOSTS = new Set(["fred.stlouisfed.org", "msindex.net"]);
  const QUANTILE_KEYS = ["p5", "p10", "p50", "p75", "p90", "p95"];

  const isFiniteNum = value => typeof value === "number" && Number.isFinite(value);
  const validDate = value =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  const validUrl = value => {
    try {
      const u = new URL(value);
      return u.protocol === "https:" && ALLOWED_SOURCE_HOSTS.has(u.hostname);
    } catch {
      return false;
    }
  };
  const ascendingDates = arr =>
    Array.isArray(arr) && arr.length >= 2 && arr.length <= 20000 && arr.every((d, i) => validDate(d) && (!i || d > arr[i - 1]));
  const validQuantiles = q => {
    if (!q || typeof q !== "object" || Array.isArray(q)) return false;
    const vals = QUANTILE_KEYS.map(k => q[k]);
    return vals.every(isFiniteNum) && vals.every((v, i) => !i || v >= vals[i - 1]);
  };
  const validPct = v => v === null || (isFiniteNum(v) && v >= 0 && v <= 100);

  function validateEntry(key, entry) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    if (entry.id !== key) return false;
    if (typeof entry.name !== "string" || !entry.name.trim()) return false;
    if (typeof entry.short_name !== "string" || !entry.short_name.trim()) return false;
    if (typeof entry.source_id !== "string" || !entry.source_id.trim()) return false;
    if (typeof entry.unit !== "string") return false;
    if (!Number.isInteger(entry.decimals) || entry.decimals < 0 || entry.decimals > 4) return false;
    if (!["monthly", "quarterly", "annual", "irregular"].includes(entry.frequency)) return false;
    if (!validUrl(entry.source_url)) return false;
    if (!validDate(entry.history_start) || !validDate(entry.as_of)) return false;
    if (!Number.isInteger(entry.observations) || entry.observations < 2) return false;

    if (key === "m1_change") {
      if (entry.chart_style !== "m1_adjusted" || !isFiniteNum(entry.latest) || !validPct(entry.percentile)) return false;
      if (!isFiniteNum(entry.min) || !isFiniteNum(entry.max) || !validDate(entry.min_date) || !validDate(entry.max_date)) return false;
      if (!(entry.latest_ma === null || isFiniteNum(entry.latest_ma))) return false;
      if (!ascendingDates(entry.dates) || entry.dates[entry.dates.length - 1] !== entry.as_of) return false;
      if (!Array.isArray(entry.values) || entry.values.length !== entry.dates.length) return false;
      if (!Array.isArray(entry.ma10) || entry.ma10.length !== entry.dates.length) return false;
      if (!entry.ma10.every(v => v === null || isFiniteNum(v))) return false;
      if (!validQuantiles(entry.quantiles)) return false;
      const ex = entry.excluded_window;
      if (!ex || typeof ex !== "object" || !validDate(ex.start) || !validDate(ex.end) || ex.start > ex.end || !Number.isInteger(ex.count) || ex.count < 1 || !isFiniteNum(ex.raw_peak_pct)) return false;
      if (typeof ex.reason !== "string" || !ex.reason.trim()) return false;
      // Allow null strictly inside excluded_window
      return entry.values.every((v, i) => {
        const d = entry.dates[i];
        const inEx = d >= ex.start && d <= ex.end;
        return inEx ? v === null : isFiniteNum(v);
      });
    }

    if (key === "mises") {
      if (entry.chart_style !== "mises" || !isFiniteNum(entry.latest) || !validPct(entry.percentile)) return false;
      if (!entry.windows || typeof entry.windows !== "object") return false;
      return ["1y", "5y", "10y", "max"].every(wk => {
        const w = entry.windows[wk];
        if (!w || typeof w !== "object" || typeof w.label !== "string" || !w.label.trim()) return false;
        if (!validDate(w.start) || !validDate(w.end)) return false;
        if (!Number.isInteger(w.count) || w.count < 2 || !isFiniteNum(w.percentile) || w.percentile < 0 || w.percentile > 100) return false;
        if (![w.q25, w.median, w.q75].every(isFiniteNum) || w.q25 > w.median || w.median > w.q75) return false;
        if (!ascendingDates(w.dates) || w.count !== w.dates.length || !Array.isArray(w.values) || w.values.length !== w.dates.length) return false;
        return w.values.every(v => isFiniteNum(v) && v > 0);
      });
    }

    if (key === "usd_purchasing_power") {
      if (entry.chart_style !== "usd_depreciation") return false;
      if (!ascendingDates(entry.dates) || entry.dates[entry.dates.length - 1] !== entry.as_of) return false;
      const len = entry.dates.length;
      const arrKeys = ["value_5y", "value_10y", "value_20y", "depr_5y_pct", "depr_10y_pct", "depr_20y_pct"];
      return arrKeys.every(k =>
        Array.isArray(entry[k]) && entry[k].length === len &&
        entry[k].every(v => v === null || isFiniteNum(v)) &&
        entry[k].some(isFiniteNum)
      ) && [
        entry.latest_5y, entry.latest_10y, entry.latest_20y,
        entry.depr_5y, entry.depr_10y, entry.depr_20y,
        entry.worst_20y_value, entry.worst_20y_depr_pct,
      ].every(isFiniteNum) && validDate(entry.worst_20y_date);
    }

    if (key === "housing_debt") {
      if (entry.chart_style !== "housing_debt" || !isFiniteNum(entry.latest) || !validPct(entry.percentile)) return false;
      const checkHpi = sub =>
        sub && validUrl(sub.source_url) &&
        validDate(sub.history_start) && validDate(sub.as_of) &&
        ascendingDates(sub.dates) && sub.dates[sub.dates.length - 1] === sub.as_of &&
        Array.isArray(sub.values) && sub.values.length === sub.dates.length && sub.values.every(isFiniteNum) &&
        Array.isArray(sub.ma100) && sub.ma100.length === sub.dates.length && sub.ma100.every(v => v === null || isFiniteNum(v)) &&
        Array.isArray(sub.ma200) && sub.ma200.length === sub.dates.length && sub.ma200.every(v => v === null || isFiniteNum(v)) &&
        (sub.latest_ma100 === null || isFiniteNum(sub.latest_ma100)) &&
        (sub.latest_ma200 === null || isFiniteNum(sub.latest_ma200)) &&
        isFiniteNum(sub.latest) && validPct(sub.percentile);
      const ds = entry.debt_service;
      return checkHpi(entry.fhfa) && checkHpi(entry.case_shiller) &&
        ds && validUrl(ds.source_url) &&
        validDate(ds.history_start) && validDate(ds.as_of) &&
        ascendingDates(ds.dates) && ds.dates[ds.dates.length - 1] === ds.as_of &&
        Array.isArray(ds.values) && ds.values.length === ds.dates.length && ds.values.every(isFiniteNum) &&
        isFiniteNum(ds.latest) && validPct(ds.percentile) &&
        isFiniteNum(ds.peak_value) && validDate(ds.peak_date);
    }

    // Standard line entries: debt_cycle, real_estate_cycle
    if (entry.chart_style !== "line" || !isFiniteNum(entry.latest) || !validPct(entry.percentile)) return false;
    if (!(entry.latest_ma === null || isFiniteNum(entry.latest_ma))) return false;
    if (!ascendingDates(entry.dates) || entry.dates[entry.dates.length - 1] !== entry.as_of) return false;
    if (!Array.isArray(entry.values) || entry.values.length !== entry.dates.length || !entry.values.every(isFiniteNum)) return false;
    if (!Array.isArray(entry.ma10) || entry.ma10.length !== entry.dates.length || !entry.ma10.every(v => v === null || isFiniteNum(v))) return false;
    return validQuantiles(entry.quantiles);
  }

  function validate(data) {
    if (!data || typeof data !== "object" || data.schema_version !== 1) return false;
    if (!validDate(data.as_of) || !data.series || typeof data.series !== "object" || Array.isArray(data.series)) return false;
    return ORDER.every(key => validateEntry(key, data.series[key]));
  }

  function formatValue(value, unit = "", decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    const dec = Number.isInteger(decimals) && decimals >= 0 && decimals <= 4 ? decimals : 2;
    const num = value.toLocaleString("en-GB", { minimumFractionDigits: dec, maximumFractionDigits: dec });
    if (unit === "$") return `$${num}`;
    return unit ? `${num}${unit}` : num;
  }

  function formatDateLabel(day) {
    if (!validDate(day)) return "—";
    return new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }

  function formatMonthYear(day) {
    if (!validDate(day)) return "—";
    return new Date(day).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  }

  function ordinalPct(value) {
    if (!isFiniteNum(value)) return "—";
    const n = Math.round(value);
    const mod100 = n % 100;
    const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
    return `${n}${suffix} pct`;
  }

  function formatM1Readout(dateStr, val, ma, excludedWindow) {
    const inEx = excludedWindow && dateStr >= excludedWindow.start && dateStr <= excludedWindow.end;
    if (inEx || val === null) {
      return `${formatMonthYear(dateStr)} · Excluded (May 2020 Fed M1 redefinition · Reg D break)`;
    }
    const parts = [formatMonthYear(dateStr), `Real M1 YoY ${val >= 0 ? "+" : ""}${val.toFixed(2)}%`];
    parts.push(isFiniteNum(ma) ? `10m MA ${ma >= 0 ? "+" : ""}${ma.toFixed(2)}%` : "10m MA —");
    return parts.join(" · ");
  }

  function matchQuarterlyDebtService(dsPts, targetMs) {
    if (!Array.isArray(dsPts) || !Number.isFinite(targetMs)) return null;
    const targetDate = new Date(targetMs);
    const targetYear = targetDate.getUTCFullYear();
    const targetQuarter = Math.floor(targetDate.getUTCMonth() / 3);
    let bestTime = -Infinity;
    let bestVal = null;
    for (const pt of dsPts) {
      if (!Array.isArray(pt) || !Number.isFinite(pt[0]) || !isFiniteNum(pt[1])) continue;
      if (pt[0] > targetMs) continue;
      const d = new Date(pt[0]);
      if (d.getUTCFullYear() !== targetYear || Math.floor(d.getUTCMonth() / 3) !== targetQuarter) continue;
      if (pt[0] >= bestTime) {
        bestTime = pt[0];
        bestVal = pt[1];
      }
    }
    return bestVal;
  }

  function filterRange(dates, arraysMap, years) {
    const len = dates.length;
    let start = 0;
    if (years && len > 0) {
      const end = new Date(Date.parse(dates[len - 1]));
      end.setUTCFullYear(end.getUTCFullYear() - years);
      const cutoff = end.getTime();
      start = dates.findIndex(d => Date.parse(d) >= cutoff);
      if (start < 0) start = 0;
      if (len - start < 2) start = Math.max(0, len - 2);
    }
    const out = { dates: dates.slice(start) };
    Object.entries(arraysMap).forEach(([k, arr]) => {
      out[k] = Array.isArray(arr) ? arr.slice(start) : null;
    });
    return out;
  }

  function spanYears(startStr, endStr) {
    if (!validDate(startStr) || !validDate(endStr)) return 0;
    return (Date.parse(endStr) - Date.parse(startStr)) / (365.25 * 86400000);
  }

  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function svgNode(tag, attrs, text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function mountExplorer(root, content, data) {
    const state = {
      active: ORDER[0],
      range: "all",
      misesWindow: "max",
      usdMode: "value",
      hpiSource: "case_shiller",
      showMa: true,
      showBands: true,
      showHpiMa: true,
    };

    const hashMatch = (typeof location !== "undefined" ? location.hash : "").match(/^#struct-([a-z0-9_]+)$/);
    if (hashMatch && ORDER.includes(hashMatch[1])) state.active = hashMatch[1];

    let plotObserver = null;

    function drawXAxisTicks(svg, times, left, right, height, x) {
      const spanT = times[times.length - 1] - times[0] || 1;
      const xTicks = (right - left) < 480 ? 3 : 6;
      const showMonth = spanT < 4.5 * 365.25 * 86400000;
      for (let i = 0; i < xTicks; i++) {
        const t = times[0] + (spanT * i) / (xTicks - 1);
        const d = new Date(t);
        const label = showMonth
          ? d.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })
          : String(d.getUTCFullYear());
        svg.append(svgNode("text", { x: x(t), y: height - 6, "text-anchor": i === 0 ? "start" : i === xTicks - 1 ? "end" : "middle" }, label));
      }
    }

    function bindCursor(svg, times, left, right, width, showFn) {
      const last = times.length - 1;
      const spanT = times[last] - times[0] || 1;
      let selected = last;
      svg.addEventListener("pointermove", event => {
        const bounds = svg.getBoundingClientRect();
        const px = ((event.clientX - bounds.left) / (bounds.width || 1)) * width;
        const targetT = times[0] + ((px - left) / (right - left || 1)) * spanT;
        let lo = 0, hi = last;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (times[mid] < targetT) lo = mid + 1; else hi = mid;
        }
        selected = lo && Math.abs(times[lo - 1] - targetT) < Math.abs(times[lo] - targetT) ? lo - 1 : lo;
        showFn(selected);
      });
      svg.addEventListener("keydown", event => {
        const next = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: last }[event.key];
        if (next !== undefined) {
          event.preventDefault();
          selected = Math.max(0, Math.min(last, next));
          showFn(selected);
        }
      });
      showFn(last);
    }

    function makeSegPath(times, values, x, y) {
      let d = "", connected = false;
      values.forEach((v, i) => {
        if (!isFiniteNum(v)) { connected = false; return; }
        d += `${connected ? "L" : "M"}${x(times[i]).toFixed(1)},${y(v).toFixed(1)}`;
        connected = true;
      });
      return d;
    }

    function render() {
      if (plotObserver) { plotObserver.disconnect(); plotObserver = null; }
      const entry = data.series[state.active];
      content.replaceChildren();

      // Toolbar
      const toolbar = node("div", "comm-toolbar sc-toolbar");
      const tablist = node("div", "comm-tabs");
      tablist.setAttribute("role", "tablist");
      tablist.setAttribute("aria-label", "Select structural cycle or valuation chart");
      ORDER.forEach(key => {
        const item = data.series[key];
        const btn = node("button", `comm-pill${key === state.active ? " active" : ""}`, item.short_name);
        btn.type = "button";
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(key === state.active));
        btn.dataset.struct = key;
        btn.addEventListener("click", () => { if (state.active !== key) { state.active = key; render(); } });
        tablist.append(btn);
      });

      const rightControls = node("div", "comm-controls-right");
      if (state.active === "mises") {
        const winGrp = node("div", "comm-ranges");
        winGrp.setAttribute("role", "group");
        winGrp.setAttribute("aria-label", "Mises window");
        MISES_WINDOWS.forEach(([wk, lbl]) => {
          const btn = node("button", `comm-pill comm-pill-sm${state.misesWindow === wk ? " active" : ""}`, lbl);
          btn.type = "button";
          btn.dataset.window = wk;
          btn.setAttribute("aria-pressed", String(state.misesWindow === wk));
          btn.addEventListener("click", () => { if (state.misesWindow !== wk) { state.misesWindow = wk; render(); } });
          winGrp.append(btn);
        });
        const bandsBtn = node("button", `comm-pill comm-pill-sm${state.showBands ? " active" : ""}`, "P25/50/75");
        bandsBtn.type = "button";
        bandsBtn.setAttribute("aria-pressed", String(state.showBands));
        bandsBtn.addEventListener("click", () => { state.showBands = !state.showBands; render(); });
        rightControls.append(winGrp, bandsBtn);
      } else {
        const spanStart = state.active === "housing_debt" ? entry[state.hpiSource].history_start : entry.history_start;
        const spanEnd = state.active === "housing_debt" ? entry[state.hpiSource].as_of : entry.as_of;
        const sy = spanYears(spanStart, spanEnd);
        if (state.range !== "all") {
          const spec = STD_RANGES.find(([id]) => id === state.range);
          if (!spec || (spec[2] !== null && sy <= spec[2] + 0.5)) state.range = "all";
        }
        const ranges = node("div", "comm-ranges");
        ranges.setAttribute("role", "group");
        ranges.setAttribute("aria-label", "Timeframe");
        STD_RANGES.forEach(([id, label, yrs]) => {
          const disabled = yrs !== null && sy <= yrs + 0.5;
          const btn = node("button", `comm-pill comm-pill-sm${state.range === id ? " active" : ""}`, label);
          btn.type = "button";
          btn.dataset.range = id;
          btn.disabled = disabled;
          btn.setAttribute("aria-pressed", String(state.range === id));
          if (!disabled) btn.addEventListener("click", () => { if (state.range !== id) { state.range = id; render(); } });
          ranges.append(btn);
        });
        rightControls.append(ranges);

        const toggles = node("div", "comm-toggles");
        if (state.active === "usd_purchasing_power") {
          [["value", "Value of $1"], ["depr", "Depreciation %"]].forEach(([mode, lbl]) => {
            const btn = node("button", `comm-pill comm-pill-sm${state.usdMode === mode ? " active" : ""}`, lbl);
            btn.type = "button";
            btn.dataset.usdMode = mode;
            btn.setAttribute("aria-pressed", String(state.usdMode === mode));
            btn.addEventListener("click", () => { if (state.usdMode !== mode) { state.usdMode = mode; render(); } });
            toggles.append(btn);
          });
        } else if (state.active === "housing_debt") {
          [["case_shiller", "Case-Shiller"], ["fhfa", "FHFA HPI"]].forEach(([src, lbl]) => {
            const btn = node("button", `comm-pill comm-pill-sm${state.hpiSource === src ? " active" : ""}`, lbl);
            btn.type = "button";
            btn.dataset.hpi = src;
            btn.setAttribute("aria-pressed", String(state.hpiSource === src));
            btn.addEventListener("click", () => { if (state.hpiSource !== src) { state.hpiSource = src; render(); } });
            toggles.append(btn);
          });
          const maBtn = node("button", `comm-pill comm-pill-sm${state.showHpiMa ? " active" : ""}`, "100/200 MA");
          maBtn.type = "button";
          maBtn.setAttribute("aria-pressed", String(state.showHpiMa));
          maBtn.addEventListener("click", () => { state.showHpiMa = !state.showHpiMa; render(); });
          toggles.append(maBtn);
        } else {
          const maBtn = node("button", `comm-pill comm-pill-sm${state.showMa ? " active" : ""}`, "10-obs MA");
          maBtn.type = "button";
          maBtn.setAttribute("aria-pressed", String(state.showMa));
          maBtn.addEventListener("click", () => { state.showMa = !state.showMa; render(); });
          const bBtn = node("button", `comm-pill comm-pill-sm${state.showBands ? " active" : ""}`, "P10/50/90");
          bBtn.type = "button";
          bBtn.setAttribute("aria-pressed", String(state.showBands));
          bBtn.addEventListener("click", () => { state.showBands = !state.showBands; render(); });
          toggles.append(maBtn, bBtn);
        }
        rightControls.append(toggles);
      }

      toolbar.append(tablist, rightControls);
      content.append(toolbar);

      // 4 KPI Cards
      const kpis = node("div", "fx-values sc-kpis");
      const kpi = (lbl, val, detail) => {
        const c = node("article", "macro-summary-card");
        c.append(node("div", "macro-summary-label", lbl), node("div", "macro-summary-value", val), node("div", "macro-summary-detail", detail));
        return c;
      };
      if (state.active === "m1_change") {
        const ex = entry.excluded_window;
        kpis.append(
          kpi("Real M1 YoY", `${entry.latest >= 0 ? "+" : ""}${entry.latest.toFixed(2)}%`, formatMonthYear(entry.as_of)),
          kpi("Historical rank", ordinalPct(entry.percentile), `${entry.observations} clean obs (excl. Reg D)`),
          kpi("Clean range", `${entry.min.toFixed(1)}% to ${entry.max >= 0 ? "+" : ""}${entry.max.toFixed(1)}%`, `P50: ${entry.quantiles.p50.toFixed(2)}%`),
          kpi("Excluded outlier", `${ex.count} months`, `Peak raw +${ex.raw_peak_pct.toFixed(1)}% (Reg D break)`)
        );
      } else if (state.active === "mises") {
        const w = entry.windows[state.misesWindow];
        kpis.append(
          kpi("Latest index", entry.latest.toFixed(3), formatDateLabel(entry.as_of)),
          kpi(`${w.label} rank`, ordinalPct(w.percentile), `${w.count} obs since ${w.start.slice(0, 4)}`),
          kpi(`${w.label} median`, w.median.toFixed(3), `IQR: ${w.q25.toFixed(3)}–${w.q75.toFixed(3)}`),
          kpi("Max history", ordinalPct(entry.percentile), `${entry.observations} obs since 1900`)
        );
      } else if (state.active === "usd_purchasing_power") {
        kpis.append(
          kpi("$1 from 5Y ago", formatValue(entry.latest_5y, "$", 2), `−${entry.depr_5y.toFixed(1)}% erosion`),
          kpi("$1 from 10Y ago", formatValue(entry.latest_10y, "$", 2), `−${entry.depr_10y.toFixed(1)}% erosion`),
          kpi("$1 from 20Y ago", formatValue(entry.latest_20y, "$", 2), `−${entry.depr_20y.toFixed(1)}% erosion`),
          kpi("Worst 20Y erosion", formatValue(entry.worst_20y_value, "$", 2), `−${entry.worst_20y_depr_pct.toFixed(1)}% (${entry.worst_20y_date.slice(0, 4)})`)
        );
      } else if (state.active === "housing_debt") {
        const hpi = entry[state.hpiSource];
        const ds = entry.debt_service;
        const vs200 = isFiniteNum(hpi.latest_ma200) && hpi.latest_ma200 > 0 ? ((hpi.latest / hpi.latest_ma200 - 1) * 100) : null;
        kpis.append(
          kpi(state.hpiSource === "fhfa" ? "FHFA HPI" : "Case-Shiller", hpi.latest.toFixed(1), formatMonthYear(hpi.as_of)),
          kpi("vs 200-obs MA", vs200 !== null ? `${vs200 >= 0 ? "+" : ""}${vs200.toFixed(1)}%` : "—", `200 MA: ${isFiniteNum(hpi.latest_ma200) ? hpi.latest_ma200.toFixed(1) : "—"}`),
          kpi("Debt service", `${ds.latest.toFixed(2)}%`, `of income · ${formatMonthYear(ds.as_of)}`),
          kpi("DSR rank & peak", ordinalPct(ds.percentile), `Peak ${ds.peak_value.toFixed(2)}% (${ds.peak_date.slice(0, 4)})`)
        );
      } else {
        kpis.append(
          kpi(entry.short_name, formatValue(entry.latest, entry.unit, entry.decimals), formatMonthYear(entry.as_of)),
          kpi("Historical rank", ordinalPct(entry.percentile), `${entry.observations} obs since ${entry.history_start.slice(0, 4)}`),
          kpi("Median (P50)", formatValue(entry.quantiles.p50, entry.unit, entry.decimals), `P10–P90: ${formatValue(entry.quantiles.p10, entry.unit, entry.decimals)} to ${formatValue(entry.quantiles.p90, entry.unit, entry.decimals)}`),
          kpi("10-obs MA", formatValue(entry.latest_ma, entry.unit, entry.decimals), `As of ${formatDateLabel(entry.as_of)}`)
        );
      }
      content.append(kpis);

      // Chart container
      const figure = node("figure", "fx-chart sc-chart");
      figure.dataset.zoomKey = "sc-main";
      figure.append(node("h3", "", entry.name));
      if (entry.description) figure.append(node("p", "ms-chart-desc", entry.description));

      const legend = node("div", "comm-legend sc-legend");
      if (state.active === "m1_change") {
        legend.append(node("span", "sc-lg-val", "Real M1 YoY (%)"));
        if (state.showMa) legend.append(node("span", "sc-lg-ma", "10-month MA"));
        if (state.showBands) legend.append(node("span", "comm-lg-bands", "P10 / P50 / P90"));
        legend.append(node("span", "sc-lg-excl", "Reg D break excluded"));
      } else if (state.active === "mises") {
        legend.append(node("span", "sc-lg-val", "Published sample"));
        if (state.showBands) legend.append(node("span", "comm-lg-bands", "P25 / Median / P75"));
      } else if (state.active === "usd_purchasing_power") {
        legend.append(node("span", "sc-lg-5y", "5-year horizon"), node("span", "sc-lg-10y", "10-year horizon"), node("span", "sc-lg-20y", "20-year horizon"));
      } else if (state.active === "housing_debt") {
        legend.append(node("span", "sc-lg-val", state.hpiSource === "fhfa" ? "FHFA HPI" : "Case-Shiller HPI"));
        if (state.showHpiMa) {
          legend.append(node("span", "sc-lg-ma100", "100-obs MA"), node("span", "sc-lg-ma200", "200-obs MA"));
        }
        legend.append(node("span", "sc-lg-dsr", "Debt service %"));
      } else {
        legend.append(node("span", "sc-lg-val", entry.short_name));
        if (state.showMa) legend.append(node("span", "sc-lg-ma", "10-obs MA"));
        if (state.showBands) legend.append(node("span", "comm-lg-bands", "P10 / P50 / P90"));
      }
      figure.append(legend);

      const plot = node("div", "sc-plot");
      const readout = node("p", "fx-readout sc-readout");
      readout.setAttribute("aria-live", "polite");
      figure.append(plot, readout);
      content.append(figure);

      const yrs = state.range === "all" ? null : (STD_RANGES.find(([id]) => id === state.range) || [])[2];

      function drawSvg() {
        const width = Math.max(270, plot.clientWidth || 900);
        const left = width < 600 ? 50 : 62;
        const right = width < 600 ? width - 16 : width - 52;
        const top = 16;

        if (state.active === "m1_change") {
          const height = width < 600 ? 265 : 320;
          const bottom = height - 30;
          const s = filterRange(entry.dates, { values: entry.values, ma10: entry.ma10 }, yrs);
          const times = s.dates.map(Date.parse);
          const spanT = times[times.length - 1] - times[0] || 1;
          const x = t => left + ((t - times[0]) / spanT) * (right - left);

          const nums = [];
          s.values.forEach(v => { if (isFiniteNum(v)) nums.push(v); });
          if (state.showMa) s.ma10.forEach(v => { if (isFiniteNum(v)) nums.push(v); });
          if (state.showBands) [entry.quantiles.p10, entry.quantiles.p50, entry.quantiles.p90].forEach(v => nums.push(v));
          const minR = Math.min(0, ...nums), maxR = Math.max(0, ...nums);
          const pad = (maxR - minR || 10) * 0.1;
          const yMin = minR - pad, yMax = maxR + pad;
          const y = v => bottom - ((v - yMin) / (yMax - yMin || 1)) * (bottom - top);

          const svg = svgNode("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", tabindex: "0", "aria-label": "COVID/Regulation D adjusted Real M1 YoY chart." });
          const defs = svgNode("defs", {});
          const clip = svgNode("clipPath", { id: "sc-clip-m1" });
          clip.append(svgNode("rect", { x: left, y: top - 2, width: Math.max(1, right - left), height: Math.max(1, bottom - top + 4) }));
          defs.append(clip);
          svg.append(defs);

          for (let i = 0; i <= 4; i++) {
            const v = yMin + (i * (yMax - yMin)) / 4;
            const py = y(v);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
            svg.append(svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, `${v.toFixed(0)}%`));
          }
          if (yMin < 0 && yMax > 0) svg.append(svgNode("line", { x1: left, x2: right, y1: y(0), y2: y(0), class: "ri-zero" }));

          // Excluded May 2020–Apr 2021 Reg D band
          const exStart = Date.parse(entry.excluded_window.start);
          const exEnd = Date.parse(entry.excluded_window.end);
          if (exEnd >= times[0] && exStart <= times[times.length - 1]) {
            const bx1 = Math.max(left, x(exStart));
            const bx2 = Math.min(right, x(exEnd));
            const bw = Math.max(6, bx2 - bx1);
            svg.append(
              svgNode("rect", { x: bx1.toFixed(1), y: top, width: bw.toFixed(1), height: bottom - top, class: "sc-excl-band" }),
              svgNode("line", { x1: bx1.toFixed(1), x2: bx1.toFixed(1), y1: top, y2: bottom, class: "sc-excl-edge" }),
              svgNode("line", { x1: (bx1 + bw).toFixed(1), x2: (bx1 + bw).toFixed(1), y1: top, y2: bottom, class: "sc-excl-edge" })
            );
            if (width >= 520) {
              svg.append(svgNode("text", { x: bx1 + bw / 2, y: top + 12, "text-anchor": "middle", class: "sc-excl-lbl" }, "Reg D break"));
            }
          }

          if (state.showBands) {
            [["P90", entry.quantiles.p90], ["P50", entry.quantiles.p50], ["P10", entry.quantiles.p10]].forEach(([lbl, val]) => {
              if (val < yMin || val > yMax) return;
              const py = y(val);
              svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "comm-qline" }));
              if (width >= 600) svg.append(svgNode("text", { x: right + 6, y: py + 3.5, class: "comm-qlabel" }, lbl));
            });
          }

          const pG = svgNode("g", { "clip-path": "url(#sc-clip-m1)" });
          const valD = makeSegPath(times, s.values, x, y);
          if (valD) pG.append(svgNode("path", { d: valD, class: "fx-path sc-val-line" }));
          if (state.showMa) {
            const maD = makeSegPath(times, s.ma10, x, y);
            if (maD) pG.append(svgNode("path", { d: maD, class: "fx-path sc-ma-line" }));
          }
          svg.append(pG);
          drawXAxisTicks(svg, times, left, right, height, x);

          const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
          const dotV = svgNode("circle", { r: "4", class: "gb-dot gb-dot-val" });
          svg.append(cursor, dotV);
          plot.replaceChildren(svg);
          bindCursor(svg, times, left, right, width, idx => {
            const px = x(times[idx]);
            const v = s.values[idx];
            cursor.setAttribute("x1", px); cursor.setAttribute("x2", px);
            if (isFiniteNum(v)) { dotV.setAttribute("cx", px); dotV.setAttribute("cy", y(v)); dotV.removeAttribute("visibility"); }
            else dotV.setAttribute("visibility", "hidden");
            readout.textContent = formatM1Readout(s.dates[idx], v, s.ma10[idx], entry.excluded_window);
          });
          return;
        }

        if (state.active === "mises") {
          const w = entry.windows[state.misesWindow];
          const height = width < 600 ? 255 : 310;
          const bottom = height - 30;
          const times = w.dates.map(Date.parse);
          const spanT = times[times.length - 1] - times[0] || 1;
          const x = t => left + ((t - times[0]) / spanT) * (right - left);
          const nums = [...w.values, ...(state.showBands ? [w.q25, w.median, w.q75] : [])];
          const minR = Math.min(...nums), maxR = Math.max(...nums);
          const pad = (maxR - minR || 0.2) * 0.12;
          const yMin = Math.max(0, minR - pad), yMax = maxR + pad;
          const y = v => bottom - ((v - yMin) / (yMax - yMin || 1)) * (bottom - top);

          const svg = svgNode("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", tabindex: "0", "aria-label": `Mises Stationarity Index (${w.label}).` });
          for (let i = 0; i <= 4; i++) {
            const v = yMin + (i * (yMax - yMin)) / 4;
            const py = y(v);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
            svg.append(svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, v.toFixed(2)));
          }
          if (state.showBands) {
            [["P75", w.q75], ["P50", w.median], ["P25", w.q25]].forEach(([lbl, val]) => {
              const py = y(val);
              svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "comm-qline" }));
              if (width >= 600) svg.append(svgNode("text", { x: right + 6, y: py + 3.5, class: "comm-qlabel" }, lbl));
            });
          }
          svg.append(svgNode("path", { d: makeSegPath(times, w.values, x, y), class: "fx-path sc-val-line" }));
          drawXAxisTicks(svg, times, left, right, height, x);

          const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
          const dotV = svgNode("circle", { r: "4", class: "gb-dot gb-dot-val" });
          svg.append(cursor, dotV);
          plot.replaceChildren(svg);
          bindCursor(svg, times, left, right, width, idx => {
            const px = x(times[idx]);
            cursor.setAttribute("x1", px); cursor.setAttribute("x2", px);
            dotV.setAttribute("cx", px); dotV.setAttribute("cy", y(w.values[idx]));
            readout.textContent = `${formatDateLabel(w.dates[idx])} · Index ${w.values[idx].toFixed(3)} · ${w.label} window (${w.count} obs)`;
          });
          return;
        }

        if (state.active === "usd_purchasing_power") {
          const height = width < 600 ? 260 : 315;
          const bottom = height - 30;
          const isVal = state.usdMode === "value";
          const s = filterRange(entry.dates, {
            a: isVal ? entry.value_5y : entry.depr_5y_pct,
            b: isVal ? entry.value_10y : entry.depr_10y_pct,
            c: isVal ? entry.value_20y : entry.depr_20y_pct,
          }, yrs);
          const times = s.dates.map(Date.parse);
          const spanT = times[times.length - 1] - times[0] || 1;
          const x = t => left + ((t - times[0]) / spanT) * (right - left);
          const allN = [...s.a, ...s.b, ...s.c].filter(isFiniteNum);
          if (isVal) allN.push(1.0);
          const minR = isVal ? Math.max(0, Math.min(...allN) - 0.05) : Math.min(0, Math.min(...allN) - 2);
          const maxR = isVal ? Math.max(1.03, Math.max(...allN) + 0.02) : Math.max(...allN) + 5;
          const y = v => bottom - ((v - minR) / (maxR - minR || 1)) * (bottom - top);

          const svg = svgNode("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", tabindex: "0", "aria-label": "USD purchasing power erosion over 5, 10 and 20 years." });
          for (let i = 0; i <= 4; i++) {
            const v = minR + (i * (maxR - minR)) / 4;
            const py = y(v);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
            svg.append(svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, isVal ? `$${v.toFixed(2)}` : `${v.toFixed(0)}%`));
          }
          if (isVal) svg.append(svgNode("line", { x1: left, x2: right, y1: y(1.0), y2: y(1.0), class: "comm-qline" }));
          else if (minR < 0 && maxR > 0) svg.append(svgNode("line", { x1: left, x2: right, y1: y(0), y2: y(0), class: "ri-zero" }));
          [["a", "sc-usd-5y"], ["b", "sc-usd-10y"], ["c", "sc-usd-20y"]].forEach(([k, cls]) => {
            const d = makeSegPath(times, s[k], x, y);
            if (d) svg.append(svgNode("path", { d, class: `fx-path ${cls}` }));
          });
          drawXAxisTicks(svg, times, left, right, height, x);

          const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
          svg.append(cursor);
          plot.replaceChildren(svg);
          bindCursor(svg, times, left, right, width, idx => {
            const px = x(times[idx]);
            cursor.setAttribute("x1", px); cursor.setAttribute("x2", px);
            const fmt = v => !isFiniteNum(v) ? "—" : isVal ? `$${v.toFixed(2)}` : `${v.toFixed(1)}%`;
            readout.textContent = `${s.dates[idx].slice(0, 4)} · 5Y: ${fmt(s.a[idx])} · 10Y: ${fmt(s.b[idx])} · 20Y: ${fmt(s.c[idx])}`;
          });
          return;
        }

        if (state.active === "housing_debt") {
          const hpi = entry[state.hpiSource];
          const ds = entry.debt_service;
          const height = width < 600 ? 335 : 395;
          const top1 = 16, bot1 = width < 600 ? 200 : 240;
          const top2 = bot1 + 26, bot2 = height - 30;
          const sHpi = filterRange(hpi.dates, { values: hpi.values, ma100: hpi.ma100, ma200: hpi.ma200 }, yrs);
          const times = sHpi.dates.map(Date.parse);
          const minT = times[0], maxT = times[times.length - 1];
          const spanT = maxT - minT || 1;
          const x = t => left + ((t - minT) / spanT) * (right - left);

          const hNums = [...sHpi.values, ...(state.showHpiMa ? [...sHpi.ma100, ...sHpi.ma200].filter(isFiniteNum) : [])];
          const hMin = Math.min(...hNums), hMax = Math.max(...hNums);
          const hPad = (hMax - hMin || 10) * 0.08;
          const y1 = v => bot1 - ((v - (hMin - hPad)) / ((hMax + hPad) - (hMin - hPad) || 1)) * (bot1 - top1);

          const dsPts = ds.dates.map((d, i) => [Date.parse(d), ds.values[i], d]).filter(p => p[0] >= minT && p[0] <= maxT);
          const dVals = dsPts.map(p => p[1]);
          const dMin = dVals.length ? Math.min(...dVals) - 0.5 : 8;
          const dMax = dVals.length ? Math.max(...dVals) + 0.5 : 16;
          const y2 = v => bot2 - ((v - dMin) / (dMax - dMin || 1)) * (bot2 - top2);

          const svg = svgNode("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", tabindex: "0", "aria-label": "House prices and household debt service ratio." });
          for (let i = 0; i <= 4; i++) {
            const v = (hMin - hPad) + (i * ((hMax + hPad) - (hMin - hPad))) / 4;
            const py = y1(v);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
            svg.append(svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, v.toFixed(0)));
          }
          svg.append(svgNode("path", { d: makeSegPath(times, sHpi.values, x, y1), class: "fx-path sc-val-line" }));
          if (state.showHpiMa) {
            const d100 = makeSegPath(times, sHpi.ma100, x, y1);
            const d200 = makeSegPath(times, sHpi.ma200, x, y1);
            if (d100) svg.append(svgNode("path", { d: d100, class: "fx-path sc-ma100" }));
            if (d200) svg.append(svgNode("path", { d: d200, class: "fx-path sc-ma200" }));
          }

          svg.append(svgNode("text", { x: left, y: top2 - 8, class: "gb-sub-title" }, "Household debt service (% of income)"));
          [dMin + 0.5, (dMin + dMax) / 2, dMax - 0.5].forEach(v => {
            const py = y2(v);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
            svg.append(svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, `${v.toFixed(0)}%`));
          });
          if (dsPts.length >= 2) {
            const dsD = dsPts.map((p, i) => `${i === 0 ? "M" : "L"}${x(p[0]).toFixed(1)},${y2(p[1]).toFixed(1)}`).join("");
            svg.append(svgNode("path", { d: dsD, class: "fx-path sc-dsr-line" }));
          }
          drawXAxisTicks(svg, times, left, right, height, x);

          const c1 = svgNode("line", { x1: right, x2: right, y1: top1, y2: bot1, class: "fx-cursor" });
          const c2 = svgNode("line", { x1: right, x2: right, y1: top2, y2: bot2, class: "fx-cursor" });
          svg.append(c1, c2);
          plot.replaceChildren(svg);
          bindCursor(svg, times, left, right, width, idx => {
            const t = times[idx], px = x(t);
            c1.setAttribute("x1", px); c1.setAttribute("x2", px);
            c2.setAttribute("x1", px); c2.setAttribute("x2", px);
            const matchedDs = matchQuarterlyDebtService(dsPts, t);
            const dsTxt = isFiniteNum(matchedDs) ? `${matchedDs.toFixed(2)}%` : "—";
            const parts = [formatMonthYear(sHpi.dates[idx]), `${state.hpiSource === "fhfa" ? "FHFA" : "Case-Shiller"} ${sHpi.values[idx].toFixed(1)}`];
            if (state.showHpiMa && isFiniteNum(sHpi.ma200[idx])) parts.push(`200 MA ${sHpi.ma200[idx].toFixed(1)}`);
            parts.push(`Debt service ${dsTxt}`);
            readout.textContent = parts.join(" · ");
          });
          return;
        }

        // Standard line: debt_cycle & real_estate_cycle
        const height = width < 600 ? 255 : 310;
        const bottom = height - 30;
        const s = filterRange(entry.dates, { values: entry.values, ma10: entry.ma10 }, yrs);
        const times = s.dates.map(Date.parse);
        const spanT = times[times.length - 1] - times[0] || 1;
        const x = t => left + ((t - times[0]) / spanT) * (right - left);
        const nums = [...s.values];
        if (state.showMa) s.ma10.forEach(v => { if (isFiniteNum(v)) nums.push(v); });
        if (state.showBands) [entry.quantiles.p10, entry.quantiles.p50, entry.quantiles.p90].forEach(v => nums.push(v));
        const minR = Math.min(...nums), maxR = Math.max(...nums);
        const pad = (maxR - minR || 1) * 0.08;
        const yMin = Math.max(0, minR - pad), yMax = maxR + pad;
        const y = v => bottom - ((v - yMin) / (yMax - yMin || 1)) * (bottom - top);

        const svg = svgNode("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", tabindex: "0", "aria-label": entry.name });
        for (let i = 0; i <= 4; i++) {
          const v = yMin + (i * (yMax - yMin)) / 4;
          const py = y(v);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
          svg.append(svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, formatValue(v, entry.unit === "%" ? "%" : "", entry.decimals === 2 ? 1 : 0)));
        }
        if (state.showBands) {
          [["P90", entry.quantiles.p90], ["P50", entry.quantiles.p50], ["P10", entry.quantiles.p10]].forEach(([lbl, val]) => {
            if (val < yMin || val > yMax) return;
            const py = y(val);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "comm-qline" }));
            if (width >= 600) svg.append(svgNode("text", { x: right + 6, y: py + 3.5, class: "comm-qlabel" }, lbl));
          });
        }
        svg.append(svgNode("path", { d: makeSegPath(times, s.values, x, y), class: "fx-path sc-val-line" }));
        if (state.showMa) {
          const maD = makeSegPath(times, s.ma10, x, y);
          if (maD) svg.append(svgNode("path", { d: maD, class: "fx-path sc-ma-line" }));
        }
        drawXAxisTicks(svg, times, left, right, height, x);

        const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
        const dotV = svgNode("circle", { r: "4", class: "gb-dot gb-dot-val" });
        svg.append(cursor, dotV);
        plot.replaceChildren(svg);
        bindCursor(svg, times, left, right, width, idx => {
          const px = x(times[idx]);
          cursor.setAttribute("x1", px); cursor.setAttribute("x2", px);
          dotV.setAttribute("cx", px); dotV.setAttribute("cy", y(s.values[idx]));
          const parts = [formatMonthYear(s.dates[idx]), `${entry.short_name} ${formatValue(s.values[idx], entry.unit, entry.decimals)}`];
          if (state.showMa && isFiniteNum(s.ma10[idx])) parts.push(`10-obs MA ${formatValue(s.ma10[idx], entry.unit, entry.decimals)}`);
          readout.textContent = parts.join(" · ");
        });
      }

      drawSvg();
      if (typeof ResizeObserver !== "undefined") {
        let prevW = plot.clientWidth;
        plotObserver = new ResizeObserver(() => {
          if (Math.abs(plot.clientWidth - prevW) > 2) { prevW = plot.clientWidth; drawSvg(); }
        });
        plotObserver.observe(plot);
      }

      // Mises 4-window summary box
      if (state.active === "mises") {
        const box = node("div", "sc-mises-box");
        box.append(node("h3", "comm-table-title", "Where the latest reading sits"));
        const mWrap = node("div", "fx-table-wrap");
        const mTbl = node("table", "ms-zweig-table");
        const mh = node("thead"), mhr = node("tr");
        ["Window", "Starts", "Observations", "Latest pct.", "25th pct.", "Median", "75th pct."].forEach(lbl => {
          const th = node("th", "", lbl); th.scope = "col"; mhr.append(th);
        });
        mh.append(mhr);
        const mb = node("tbody");
        ["1y", "5y", "10y", "max"].forEach(wk => {
          const w = entry.windows[wk];
          const tr = node("tr");
          if (wk === state.misesWindow) tr.dataset.active = "true";
          tr.append(
            node("th", "", w.label),
            node("td", "", w.start),
            node("td", "", String(w.count)),
            node("td", "fx-rank", isFiniteNum(w.percentile) ? `${w.percentile.toFixed(1)}%` : "—"),
            node("td", "", w.q25.toFixed(3)),
            node("td", "", w.median.toFixed(3)),
            node("td", "", w.q75.toFixed(3))
          );
          mb.append(tr);
        });
        mTbl.append(mh, mb);
        mWrap.append(mTbl);
        box.append(mWrap);
        content.append(box);
      }

      // Clickable 6-indicator comparison table
      content.append(node("h3", "comm-table-title", "All 6 structural cycle & valuation series"));
      const wrap = node("div", "fx-table-wrap");
      wrap.tabIndex = 0;
      wrap.setAttribute("role", "region");
      wrap.setAttribute("aria-label", "Structural cycles, money supply and valuation summary table");
      const table = node("table", "comm-table sc-table");
      const thead = node("thead"), hr = node("tr");
      ["Indicator", "Latest", "History Pct", "Observations", "Start", "As of"].forEach(lbl => {
        const th = node("th", "", lbl); th.scope = "col"; hr.append(th);
      });
      thead.append(hr);
      const tbody = node("tbody");
      ORDER.forEach(key => {
        const item = data.series[key];
        const tr = node("tr");
        tr.tabIndex = 0;
        tr.dataset.struct = key;
        if (key === state.active) tr.dataset.active = "true";
        const sel = () => { if (state.active !== key) { state.active = key; render(); } };
        tr.addEventListener("click", sel);
        tr.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sel(); } });
        const latestStr = key === "m1_change"
          ? `${item.latest >= 0 ? "+" : ""}${item.latest.toFixed(2)}%`
          : key === "usd_purchasing_power"
            ? `$${item.latest_20y.toFixed(2)} (20Y)`
            : formatValue(item.latest, item.unit, item.decimals);
        tr.append(
          node("th", "", item.short_name),
          node("td", "", latestStr),
          node("td", "fx-rank", isFiniteNum(item.percentile) ? ordinalPct(item.percentile) : "—"),
          node("td", "", item.observations.toLocaleString("en-GB")),
          node("td", "", item.history_start.slice(0, 4)),
          node("td", "", formatDateLabel(item.as_of))
        );
        tbody.append(tr);
      });
      table.append(thead, tbody);
      wrap.append(table);
      content.append(wrap);

      // Methodology & Sources
      const details = node("details", "fx-details");
      details.append(
        node("summary", "", "Methodology, M1 Reg D adjustment & sources"),
        node("p", "", data.methodology || "Public FRED and msindex.net series."),
        node("p", "", "Descriptive market history only; not investment advice.")
      );
      const ul = node("ul");
      ORDER.forEach(key => {
        const item = data.series[key];
        const li = node("li");
        const a = node("a", "", `${item.name} (${item.source_id})`);
        a.href = item.source_url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        li.append(a, document.createTextNode(` · ${item.observations.toLocaleString("en-GB")} obs (${item.history_start.slice(0, 4)}–${item.as_of.slice(0, 4)})`));
        ul.append(li);
      });
      details.append(ul);
      content.append(details);
    }

    render();

    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("hashchange", () => {
        const m = (typeof location !== "undefined" ? location.hash : "").match(/^#struct-([a-z0-9_]+)$/);
        if (m && ORDER.includes(m[1]) && state.active !== m[1]) {
          state.active = m[1];
          render();
        }
      });
    }

    window.selectStructuralCycleChart = (slug, { scroll = true } = {}) => {
      if (!ORDER.includes(slug)) return false;
      state.active = slug;
      render();
      if (scroll && typeof root.scrollIntoView === "function") {
        root.scrollIntoView({ behavior: "smooth", block: "start" });
        if (typeof history !== "undefined" && history.replaceState) history.replaceState(null, "", `#struct-${slug}`);
      }
      return true;
    };
  }

  if (typeof module !== "undefined") {
    module.exports = { validate, filterRange, formatValue, formatM1Readout, matchQuarterlyDebtService };
  }
  if (typeof document === "undefined") return;

  const root = document.getElementById("structural-cycles-macro");
  const content = document.getElementById("sc-content");
  const status = document.getElementById("sc-status");
  if (!root || !content || !status) return;

  (async () => {
    try {
      const response = await fetch("data/macro_structural_cycles.json", { cache: "no-store" });
      if (!response.ok) throw new Error("Unavailable structural cycle data");
      const data = await response.json();
      if (!validate(data)) throw new Error("Invalid structural cycle data");
      const age = Math.floor((Date.now() - Date.parse(data.as_of)) / 86400000);
      root.dataset.state = age > 45 ? "stale" : "current";
      status.textContent = `As of ${formatDateLabel(data.as_of)} · ${ORDER.length} series`;
      mountExplorer(root, content, data);
    } catch {
      content.replaceChildren();
      root.dataset.state = "unavailable";
      status.textContent = "Structural cycle and valuation data are unavailable.";
    }
  })();
})();
