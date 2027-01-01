/* Public-market interactive Unemployment, ISM PMI, NYSE Volume Breadth, Copper/Gold & Gold Vol explorer. Zero external chart runtime. */
(() => {
  "use strict";

  const ORDER = ["unemployment", "ism", "nyse_volume_ratio", "copper_gold_ratio", "gold_vol"];
  const TIMEFRAMES = [
    ["1y", "1Y", 1],
    ["3y", "3Y", 3],
    ["5y", "5Y", 5],
    ["10y", "10Y", 10],
    ["20y", "20Y", 20],
    ["all", "All", null],
  ];
  const ALLOWED_SOURCE_HOSTS = new Set([
    "fred.stlouisfed.org",
    "fr.investing.com",
    "www.tradingview.com",
    "finance.yahoo.com",
  ]);
  const QUANTILE_KEYS = ["p5", "p10", "p50", "p75", "p90", "p95"];
  const BREADTH_BANDS = [
    ["Above 9", "Extreme upside participation"],
    ["3–9", "Strong bullish participation"],
    ["Above 1 to below 3", "Positive participation"],
    ["1", "Neutral"],
    ["0.33 to below 1", "Negative participation"],
    ["0.11 to below 0.33", "Strong bearish participation"],
    ["Below 0.11", "Extreme downside participation"],
  ];

  const isFiniteNum = value => typeof value === "number" && Number.isFinite(value);
  const validDate = value =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;

  function breadthBandLabel(value) {
    if (!isFiniteNum(value) || value < 0) return "Unavailable";
    if (value > 9) return "Extreme upside participation";
    if (value >= 3) return "Strong bullish participation";
    if (value > 1) return "Positive participation";
    if (value === 1) return "Neutral";
    if (value >= 0.33) return "Negative participation";
    if (value >= 0.11) return "Strong bearish participation";
    return "Extreme downside participation";
  }

  function validateEntry(key, entry) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    if (entry.id !== key) return false;
    if (typeof entry.name !== "string" || !entry.name.trim()) return false;
    if (typeof entry.short_name !== "string" || !entry.short_name.trim()) return false;
    if (typeof entry.source_id !== "string" || !entry.source_id.trim()) return false;
    if (typeof entry.unit !== "string") return false;
    if (!Number.isInteger(entry.decimals) || entry.decimals < 0 || entry.decimals > 4) return false;
    if (!["daily", "monthly"].includes(entry.frequency)) return false;
    if (!["line", "ism", "breadth_log"].includes(entry.chart_style)) return false;
    if (!["linear", "log"].includes(entry.scale)) return false;
    if (!validDate(entry.history_start) || !validDate(entry.as_of)) return false;
    if (!Number.isInteger(entry.observations) || entry.observations < 2) return false;
    try {
      const url = new URL(entry.source_url);
      if (url.protocol !== "https:" || !ALLOWED_SOURCE_HOSTS.has(url.hostname)) return false;
    } catch {
      return false;
    }
    if (!Array.isArray(entry.dates) || entry.dates.length < 2 || entry.dates.length > 20000) return false;
    if (!entry.dates.every((d, i) => validDate(d) && (!i || d > entry.dates[i - 1]))) return false;
    if (entry.dates[entry.dates.length - 1] !== entry.as_of) return false;
    if (!Array.isArray(entry.values) || entry.values.length !== entry.dates.length) return false;
    if (entry.percentile !== null && (!isFiniteNum(entry.percentile) || entry.percentile < 0 || entry.percentile > 100)) return false;

    if (entry.chart_style === "breadth_log") {
      if (entry.scale !== "log") return false;
      if (!entry.values.every(v => v === null || (isFiniteNum(v) && v > 0))) return false;
      if (entry.latest !== null && (!isFiniteNum(entry.latest) || entry.latest < 0)) return false;
      if (!Array.isArray(entry.thresholds) || !entry.thresholds.length || !entry.thresholds.every(v => isFiniteNum(v) && v > 0)) return false;
      if (!Array.isArray(entry.uvol_series) || entry.uvol_series.length !== entry.dates.length || !entry.uvol_series.every(v => isFiniteNum(v) && v >= 0)) return false;
      if (!Array.isArray(entry.dvol_series) || entry.dvol_series.length !== entry.dates.length || !entry.dvol_series.every(v => isFiniteNum(v) && v >= 0)) return false;
      if (!Array.isArray(entry.statuses) || entry.statuses.length !== entry.dates.length || !entry.statuses.every(s => typeof s === "string")) return false;
      if (!isFiniteNum(entry.uvol) || entry.uvol < 0 || !isFiniteNum(entry.dvol) || entry.dvol < 0 || typeof entry.status !== "string" || typeof entry.interpretation !== "string") return false;
    } else {
      if (entry.scale !== "linear") return false;
      if (!isFiniteNum(entry.latest)) return false;
      if (!entry.values.every(isFiniteNum)) return false;
      if (Math.abs(entry.values[entry.values.length - 1] - entry.latest) > 1e-4) return false;
    }

    if (entry.ma10 !== null) {
      if (!Array.isArray(entry.ma10) || entry.ma10.length !== entry.dates.length) return false;
      if (!entry.ma10.every(v => v === null || isFiniteNum(v))) return false;
    }

    if (!entry.quantiles || typeof entry.quantiles !== "object" || Array.isArray(entry.quantiles)) return false;
    const qVals = QUANTILE_KEYS.map(q => entry.quantiles[q]);
    if (!qVals.every(isFiniteNum)) return false;
    for (let i = 1; i < qVals.length; i++) {
      if (qVals[i] < qVals[i - 1]) return false;
    }

    if (entry.chart_style === "ism") {
      if (!isFiniteNum(entry.threshold)) return false;
      if (!Array.isArray(entry.monthly_change) || entry.monthly_change.length !== entry.dates.length) return false;
      if (!entry.monthly_change.every(v => v === null || isFiniteNum(v))) return false;
      if (!Array.isArray(entry.change_ma3) || entry.change_ma3.length !== entry.dates.length) return false;
      if (!entry.change_ma3.every(v => v === null || isFiniteNum(v))) return false;
      if (entry.reference_periods !== undefined) {
        if (
          !Array.isArray(entry.reference_periods) ||
          entry.reference_periods.length !== entry.dates.length ||
          !entry.reference_periods.every(r => r === null || typeof r === "string")
        ) return false;
      }
    }
    return true;
  }

  function validate(data) {
    if (!data || typeof data !== "object" || data.schema_version !== 1) return false;
    if (!validDate(data.as_of)) return false;
    if (!data.series || typeof data.series !== "object" || Array.isArray(data.series)) return false;
    return ORDER.every(key => validateEntry(key, data.series[key]));
  }

  function formatCycleValue(value, unit = "", decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    const dec = Number.isInteger(decimals) && decimals >= 0 && decimals <= 4 ? decimals : 2;
    const formatted = value.toLocaleString("en-GB", {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec,
    });
    if (!unit) return formatted;
    return `${formatted}${unit}`;
  }

  function formatSignedDelta(value, unit = "", decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    const dec = Number.isInteger(decimals) && decimals >= 0 && decimals <= 4 ? decimals : 2;
    if (Math.abs(value) < Math.pow(10, -dec) / 2) {
      return `${(0).toFixed(dec)}${unit}`;
    }
    const sign = value > 0 ? "+" : "";
    return `${sign}${value.toFixed(dec)}${unit}`;
  }

  function formatInt(value) {
    if (!isFiniteNum(value)) return "—";
    return Math.round(value).toLocaleString("en-GB");
  }

  function formatDateLabel(day) {
    if (!validDate(day)) return "—";
    return new Date(day).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function ordinalPct(value) {
    if (!isFiniteNum(value)) return "—";
    const n = Math.round(value);
    const mod100 = n % 100;
    const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
    return `${n}${suffix} pct`;
  }

  function regimeBand(pct) {
    if (!isFiniteNum(pct)) return ["unavailable", "Unranked"];
    if (pct < 10) return ["very-low", "Very low"];
    if (pct < 20) return ["low", "Low"];
    if (pct > 90) return ["very-high", "Very high"];
    if (pct > 80) return ["high", "High"];
    return ["typical", "Typical"];
  }

  function seriesSpanYears(entry) {
    if (!entry || !validDate(entry.history_start) || !validDate(entry.as_of)) return 0;
    return (Date.parse(entry.as_of) - Date.parse(entry.history_start)) / (365.25 * 86400000);
  }

  function filterCycleRange(entry, rangeId) {
    const spec = TIMEFRAMES.find(([id]) => id === rangeId);
    const years = spec ? spec[2] : null;
    const len = entry.dates.length;
    let start = 0;
    if (years && len > 0) {
      const endDate = new Date(Date.parse(entry.dates[len - 1]));
      endDate.setUTCFullYear(endDate.getUTCFullYear() - years);
      const cutoffMs = endDate.getTime();
      start = entry.dates.findIndex(d => Date.parse(d) >= cutoffMs);
      if (start < 0) start = 0;
      if (len - start < 2) start = Math.max(0, len - 2);
    }
    return {
      dates: entry.dates.slice(start),
      values: entry.values.slice(start),
      ma10: Array.isArray(entry.ma10) ? entry.ma10.slice(start) : null,
      monthly_change: Array.isArray(entry.monthly_change) ? entry.monthly_change.slice(start) : null,
      change_ma3: Array.isArray(entry.change_ma3) ? entry.change_ma3.slice(start) : null,
      reference_periods: Array.isArray(entry.reference_periods) ? entry.reference_periods.slice(start) : null,
      uvol_series: Array.isArray(entry.uvol_series) ? entry.uvol_series.slice(start) : null,
      dvol_series: Array.isArray(entry.dvol_series) ? entry.dvol_series.slice(start) : null,
      statuses: Array.isArray(entry.statuses) ? entry.statuses.slice(start) : null,
    };
  }

  function formatBreadthHeadline(status, latest) {
    if (status === "zero_declining_volume") return "∞×";
    if (status === "zero_total_volume" || !isFiniteNum(latest)) return "Undefined";
    return formatCycleValue(latest, "×", 2);
  }

  function formatBreadthPointReadout(dateStr, status, val, uv, dv) {
    const effectiveVal = status === "ok" && val === null && uv === 0 && dv > 0 ? 0 : val;
    const vrTxt = formatBreadthHeadline(status, effectiveVal);
    const bandTxt =
      status === "zero_declining_volume"
        ? "Extreme upside participation"
        : status === "zero_total_volume"
          ? "Unavailable"
          : breadthBandLabel(effectiveVal);
    return `${formatDateLabel(dateStr)} · VR ${vrTxt} · ${bandTxt} · UVOL ${formatInt(uv)} / DVOL ${formatInt(dv)}`;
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
      showMa: true,
      showBands: true,
      showThresholds: true,
    };

    const hashMatch = (typeof location !== "undefined" ? location.hash : "").match(/^#cycle-([a-z0-9_]+)$/);
    if (hashMatch && ORDER.includes(hashMatch[1])) {
      state.active = hashMatch[1];
    }

    let plotObserver = null;

    function ensureValidRange(entry) {
      if (state.range === "all") return;
      const spec = TIMEFRAMES.find(([id]) => id === state.range);
      if (!spec || (spec[2] !== null && seriesSpanYears(entry) <= spec[2] + 0.05)) {
        state.range = "all";
      }
    }

    function drawXAxisTicks(svg, times, left, right, height, x) {
      const spanT = times[times.length - 1] - times[0] || 1;
      const width = right - left;
      const xTicks = width < 480 ? 3 : 6;
      const showMonth = spanT < 4.5 * 365.25 * 86400000;
      for (let i = 0; i < xTicks; i++) {
        const t = times[0] + (spanT * i) / (xTicks - 1);
        const d = new Date(t);
        const label = showMonth
          ? d.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })
          : String(d.getUTCFullYear());
        svg.append(
          svgNode(
            "text",
            { x: x(t), y: height - 6, "text-anchor": i === 0 ? "start" : i === xTicks - 1 ? "end" : "middle" },
            label
          )
        );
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
        let lo = 0;
        let hi = last;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (times[mid] < targetT) lo = mid + 1;
          else hi = mid;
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

    function renderBreadthBandsPanel() {
      const box = node("div", "gb-bands-box");
      const head = node("div", "ms-zweig-head");
      head.append(
        node("h3", "", "Illustrative participation bands"),
        node("span", "macro-summary-meta", "Not calibrated trading signals")
      );
      box.append(head);

      const grid = node("div", "gb-bands-grid");
      BREADTH_BANDS.forEach(([rangeTxt, labelTxt]) => {
        const chip = node("div", "gb-band-chip");
        chip.append(node("strong", "", rangeTxt), node("span", "", labelTxt));
        grid.append(chip);
      });
      box.append(
        grid,
        node(
          "p",
          "fx-note",
          "Daily USI:UVOL / USI:DVOL via TradingView · NYSE breadth, not a single security's up/down volume. Current New York date excluded. Zero/infinite ratios are omitted from the log line and retained in stats."
        )
      );
      return box;
    }

    function render() {
      if (plotObserver) {
        plotObserver.disconnect();
        plotObserver = null;
      }
      const entry = data.series[state.active];
      ensureValidRange(entry);
      const sliced = filterCycleRange(entry, state.range);
      const spanYrs = seriesSpanYears(entry);
      const isIsm = entry.chart_style === "ism";
      const isBreadth = entry.chart_style === "breadth_log";
      const isLine = entry.chart_style === "line";
      const hasMa = isLine && Array.isArray(sliced.ma10);

      content.replaceChildren();

      // Toolbar
      const toolbar = node("div", "comm-toolbar gb-toolbar");
      const tablist = node("div", "comm-tabs");
      tablist.setAttribute("role", "tablist");
      tablist.setAttribute("aria-label", "Select growth, breadth or cycle indicator");
      ORDER.forEach(key => {
        const item = data.series[key];
        const btn = node("button", `comm-pill${key === state.active ? " active" : ""}`, item.short_name);
        btn.type = "button";
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(key === state.active));
        btn.dataset.cycle = key;
        btn.addEventListener("click", () => {
          if (state.active === key) return;
          state.active = key;
          render();
        });
        tablist.append(btn);
      });

      const rightControls = node("div", "comm-controls-right");
      const ranges = node("div", "comm-ranges");
      ranges.setAttribute("role", "group");
      ranges.setAttribute("aria-label", "Timeframe");
      TIMEFRAMES.forEach(([id, label, years]) => {
        const disabled = years !== null && spanYrs <= years + 0.05;
        const btn = node("button", `comm-pill comm-pill-sm${state.range === id ? " active" : ""}`, label);
        btn.type = "button";
        btn.dataset.range = id;
        btn.disabled = disabled;
        btn.setAttribute("aria-pressed", String(state.range === id));
        if (!disabled) {
          btn.addEventListener("click", () => {
            if (state.range === id) return;
            state.range = id;
            render();
          });
        }
        ranges.append(btn);
      });

      const toggles = node("div", "comm-toggles");
      toggles.setAttribute("role", "group");
      toggles.setAttribute("aria-label", "Chart overlays");
      if (isLine) {
        const maBtn = node("button", `comm-pill comm-pill-sm${state.showMa ? " active" : ""}`, "10-obs MA");
        maBtn.type = "button";
        maBtn.dataset.overlay = "ma10";
        maBtn.setAttribute("aria-pressed", String(state.showMa));
        maBtn.addEventListener("click", () => { state.showMa = !state.showMa; render(); });
        toggles.append(maBtn);
      }
      if (isBreadth) {
        const thrBtn = node("button", `comm-pill comm-pill-sm${state.showThresholds ? " active" : ""}`, "Thresholds");
        thrBtn.type = "button";
        thrBtn.dataset.overlay = "thresholds";
        thrBtn.setAttribute("aria-pressed", String(state.showThresholds));
        thrBtn.addEventListener("click", () => { state.showThresholds = !state.showThresholds; render(); });
        toggles.append(thrBtn);
      } else {
        const bandsLabel = isIsm ? "P10/P90" : "P10/50/90";
        const bandsBtn = node("button", `comm-pill comm-pill-sm${state.showBands ? " active" : ""}`, bandsLabel);
        bandsBtn.type = "button";
        bandsBtn.dataset.overlay = "bands";
        bandsBtn.setAttribute("aria-pressed", String(state.showBands));
        bandsBtn.addEventListener("click", () => { state.showBands = !state.showBands; render(); });
        toggles.append(bandsBtn);
      }

      rightControls.append(ranges, toggles);
      toolbar.append(tablist, rightControls);
      content.append(toolbar);

      // 4 KPI summary cards
      const [, bandLabel] = regimeBand(entry.percentile);
      const kpis = node("div", "fx-values gb-kpis");

      if (isIsm) {
        const contracting = entry.latest < entry.threshold;
        const cLatest = node("article", "macro-summary-card");
        cLatest.append(
          node("div", "macro-summary-label", entry.short_name),
          node("div", "macro-summary-value", formatCycleValue(entry.latest, "", 1)),
          node("div", "macro-summary-detail", entry.reference_period ? `Ref ${entry.reference_period} · ${formatDateLabel(entry.as_of)}` : formatDateLabel(entry.as_of))
        );

        const cRegime = node("article", `macro-summary-card${contracting ? " ms-card-alert" : ""}`);
        cRegime.append(
          node("div", "macro-summary-label", "Regime & rank"),
          node("div", "macro-summary-value", isFiniteNum(entry.percentile) ? ordinalPct(entry.percentile) : "—"),
          node("div", `macro-summary-detail${contracting ? " comm-neg" : ""}`, contracting ? "Below 50 · Contraction" : `Expansion (>= 50) · since ${entry.history_start.slice(0, 4)}`)
        );

        const cMed = node("article", "macro-summary-card");
        cMed.append(
          node("div", "macro-summary-label", "Median (P50)"),
          node("div", "macro-summary-value", formatCycleValue(entry.quantiles.p50, "", 1)),
          node("div", "macro-summary-detail", `P10–P90: ${formatCycleValue(entry.quantiles.p10, "", 1)} to ${formatCycleValue(entry.quantiles.p90, "", 1)}`)
        );

        const cChg = node("article", "macro-summary-card");
        cChg.append(
          node("div", "macro-summary-label", "Monthly change"),
          node("div", "macro-summary-value", formatSignedDelta(entry.latest_change, "", 1)),
          node("div", "macro-summary-detail", isFiniteNum(entry.latest_change_ma3) ? `3m avg ${formatSignedDelta(entry.latest_change_ma3, "", 2)}` : "Insufficient history")
        );
        kpis.append(cLatest, cRegime, cMed, cChg);
      } else if (isBreadth) {
        const cLatest = node("article", "macro-summary-card");
        cLatest.append(
          node("div", "macro-summary-label", "Latest VR"),
          node("div", "macro-summary-value", formatBreadthHeadline(entry.status, entry.latest)),
          node("div", "macro-summary-detail", formatDateLabel(entry.as_of))
        );

        const cPart = node("article", "macro-summary-card");
        cPart.append(
          node("div", "macro-summary-label", "Participation"),
          node("div", "macro-summary-value", isFiniteNum(entry.percentile) ? ordinalPct(entry.percentile) : "—"),
          node("div", "macro-summary-detail", entry.interpretation)
        );

        const cUvol = node("article", "macro-summary-card");
        cUvol.append(
          node("div", "macro-summary-label", "Advancing (UVOL)"),
          node("div", "macro-summary-value", formatInt(entry.uvol)),
          node("div", "macro-summary-detail", "NYSE up-volume shares")
        );

        const cDvol = node("article", "macro-summary-card");
        cDvol.append(
          node("div", "macro-summary-label", "Declining (DVOL)"),
          node("div", "macro-summary-value", formatInt(entry.dvol)),
          node("div", "macro-summary-detail", "NYSE down-volume shares")
        );
        kpis.append(cLatest, cPart, cUvol, cDvol);
      } else {
        const cLatest = node("article", "macro-summary-card");
        cLatest.append(
          node("div", "macro-summary-label", entry.short_name),
          node("div", "macro-summary-value", formatCycleValue(entry.latest, entry.unit, entry.decimals)),
          node("div", "macro-summary-detail", formatDateLabel(entry.as_of))
        );

        const cRank = node("article", "macro-summary-card");
        cRank.append(
          node("div", "macro-summary-label", "Historical rank"),
          node("div", "macro-summary-value", isFiniteNum(entry.percentile) ? ordinalPct(entry.percentile) : "—"),
          node("div", "macro-summary-detail", `${bandLabel} · since ${formatDateLabel(entry.history_start)}`)
        );

        const cMed = node("article", "macro-summary-card");
        cMed.append(
          node("div", "macro-summary-label", "Median (P50)"),
          node("div", "macro-summary-value", formatCycleValue(entry.quantiles.p50, entry.unit, entry.decimals)),
          node("div", "macro-summary-detail", `P10–P90: ${formatCycleValue(entry.quantiles.p10, entry.unit, entry.decimals)} to ${formatCycleValue(entry.quantiles.p90, entry.unit, entry.decimals)}`)
        );

        const diff = isFiniteNum(entry.latest_ma) ? entry.latest - entry.latest_ma : null;
        const cMa = node("article", "macro-summary-card");
        cMa.append(
          node("div", "macro-summary-label", "10-obs MA"),
          node("div", "macro-summary-value", formatCycleValue(entry.latest_ma, entry.unit, entry.decimals)),
          node("div", "macro-summary-detail", isFiniteNum(diff) ? `${formatSignedDelta(diff, entry.unit, entry.decimals)} vs MA` : "Insufficient history")
        );
        kpis.append(cLatest, cRank, cMed, cMa);
      }
      content.append(kpis);

      // Interactive SVG Chart
      const figure = node("figure", "fx-chart gb-chart");
      figure.dataset.zoomKey = "gb-main";
      figure.append(node("h3", "", entry.name));
      if (entry.description) {
        figure.append(node("p", "ms-chart-desc", entry.description));
      }

      const legend = node("div", "comm-legend gb-legend");
      if (isIsm) {
        legend.append(
          node("span", "gb-lg-val", "ISM PMI"),
          node("span", "gb-lg-thr", "50 threshold"),
          node("span", "gb-lg-ma3", "3-month avg change")
        );
        if (state.showBands) legend.append(node("span", "comm-lg-bands", "P10 / P90"));
      } else if (isBreadth) {
        legend.append(node("span", "gb-lg-val", "VR = UVOL / DVOL (log scale)"));
        if (state.showThresholds) legend.append(node("span", "comm-lg-bands", "0.11 / 0.33 / 1 / 3 / 9×"));
      } else {
        legend.append(node("span", "gb-lg-val", entry.short_name));
        if (hasMa && state.showMa) legend.append(node("span", "gb-lg-ma", "10-obs MA"));
        if (state.showBands) legend.append(node("span", "comm-lg-bands", "P10 / P50 / P90 bands"));
      }
      figure.append(legend);

      const plot = node("div", "gb-plot");
      figure.append(plot);

      const readout = node("p", "fx-readout gb-readout");
      readout.setAttribute("aria-live", "polite");
      figure.append(readout);
      content.append(figure);

      const times = sliced.dates.map(Date.parse);
      const last = times.length - 1;

      function drawSvg() {
        const width = Math.max(270, plot.clientWidth || 900);
        const left = width < 600 ? 48 : 60;
        const right = width < 600 ? width - 16 : width - 52;
        const spanT = times[last] - times[0] || 1;
        const x = t => left + ((t - times[0]) / spanT) * (right - left);

        if (isIsm) {
          drawIsmSvg(width, left, right, x);
        } else if (isBreadth) {
          drawBreadthSvg(width, left, right, x);
        } else {
          drawLineSvg(width, left, right, x);
        }
      }

      function drawLineSvg(width, left, right, x) {
        const height = width < 600 ? 255 : 310;
        const top = 16;
        const bottom = height - 30;

        const allVals = [...sliced.values];
        if (hasMa && state.showMa) sliced.ma10.forEach(v => { if (isFiniteNum(v)) allVals.push(v); });
        if (state.showBands) {
          [entry.quantiles.p10, entry.quantiles.p50, entry.quantiles.p90].forEach(v => {
            if (isFiniteNum(v)) allVals.push(v);
          });
        }
        const minRaw = Math.min(...allVals);
        const maxRaw = Math.max(...allVals);
        const pad = (maxRaw - minRaw || Math.abs(maxRaw) || 1) * 0.08;
        const yMin = minRaw < 0 ? minRaw - pad : Math.max(0, minRaw - pad);
        const yMax = maxRaw + pad;
        const y = v => bottom - ((v - yMin) / (yMax - yMin || 1)) * (bottom - top);

        const clipId = `gb-clip-${entry.id}`;
        const gradId = `gb-fill-${entry.id}`;
        const svg = svgNode("svg", {
          viewBox: `0 0 ${width} ${height}`,
          role: "img",
          tabindex: "0",
          "aria-label": `${entry.name}. Use mouse or arrow keys to inspect historical values.`,
        });
        const defs = svgNode("defs", {});
        const clip = svgNode("clipPath", { id: clipId });
        clip.append(svgNode("rect", { x: left, y: top - 2, width: Math.max(1, right - left), height: Math.max(1, bottom - top + 4) }));
        const grad = svgNode("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
        grad.append(
          svgNode("stop", { offset: "0%", "stop-color": "var(--accent, #6cd6c4)", "stop-opacity": "0.14" }),
          svgNode("stop", { offset: "100%", "stop-color": "var(--accent, #6cd6c4)", "stop-opacity": "0" })
        );
        defs.append(clip, grad);
        svg.append(
          defs,
          svgNode("title", {}, `${entry.name}: ${sliced.dates[0]} to ${sliced.dates[last]}`),
          svgNode("desc", {}, `Interactive ${entry.source_id} chart with historical quantile bands.`)
        );

        for (let i = 0; i <= 4; i++) {
          const v = yMin + (i * (yMax - yMin)) / 4;
          const py = y(v);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
          const tickDec = Math.abs(yMax - yMin) < 1 ? 2 : 1;
          const tickTxt = v.toLocaleString("en-GB", { minimumFractionDigits: tickDec, maximumFractionDigits: tickDec });
          svg.append(svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, entry.unit === "%" ? `${tickTxt}%` : tickTxt));
        }

        drawXAxisTicks(svg, times, left, right, height, x);

        if (state.showBands) {
          [
            ["P90", entry.quantiles.p90, "comm-q80"],
            ["P50", entry.quantiles.p50, "comm-q50"],
            ["P10", entry.quantiles.p10, "comm-q20"],
          ].forEach(([lbl, val, cls]) => {
            if (!isFiniteNum(val) || val < yMin || val > yMax) return;
            const py = y(val);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: `comm-qline ${cls}` }));
            if (width >= 600) svg.append(svgNode("text", { x: right + 6, y: py + 3.5, class: `comm-qlabel ${cls}` }, lbl));
          });
        }

        const plotG = svgNode("g", { "clip-path": `url(#${clipId})` });
        const mainPath = sliced.values.map((v, i) => `${i === 0 ? "M" : "L"}${x(times[i]).toFixed(1)},${y(v).toFixed(1)}`).join("");
        const pyBase = y(yMin).toFixed(1);
        plotG.append(
          svgNode("path", { d: `${mainPath}L${x(times[last]).toFixed(1)},${pyBase}L${x(times[0]).toFixed(1)},${pyBase}Z`, fill: `url(#${gradId})` }),
          svgNode("path", { d: mainPath, class: "fx-path gb-val-line" })
        );
        if (hasMa && state.showMa) {
          let maPath = "";
          let connected = false;
          sliced.ma10.forEach((v, i) => {
            if (!isFiniteNum(v)) { connected = false; return; }
            maPath += `${connected ? "L" : "M"}${x(times[i]).toFixed(1)},${y(v).toFixed(1)}`;
            connected = true;
          });
          if (maPath) plotG.append(svgNode("path", { d: maPath, class: "fx-path gb-ma-line" }));
        }
        svg.append(plotG);

        const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
        const dotVal = svgNode("circle", { r: "4", class: "gb-dot gb-dot-val" });
        const dotMa = svgNode("circle", { r: "3.5", class: "gb-dot gb-dot-ma" });
        svg.append(cursor, dotMa, dotVal);

        plot.replaceChildren(svg);
        bindCursor(svg, times, left, right, width, index => {
          const px = x(times[index]);
          const val = sliced.values[index];
          const ma = hasMa ? sliced.ma10[index] : null;
          cursor.setAttribute("x1", px);
          cursor.setAttribute("x2", px);
          dotVal.setAttribute("cx", px);
          dotVal.setAttribute("cy", y(val));
          if (hasMa && state.showMa && isFiniteNum(ma)) {
            dotMa.setAttribute("cx", px);
            dotMa.setAttribute("cy", y(ma));
            dotMa.removeAttribute("visibility");
          } else {
            dotMa.setAttribute("visibility", "hidden");
          }
          const parts = [
            formatDateLabel(sliced.dates[index]),
            `${entry.short_name} ${formatCycleValue(val, entry.unit, entry.decimals)}`,
          ];
          if (hasMa && state.showMa) {
            parts.push(isFiniteNum(ma) ? `10-obs MA ${formatCycleValue(ma, entry.unit, entry.decimals)}` : "10-obs MA —");
          }
          readout.textContent = parts.join(" · ");
        });
      }

      function drawIsmSvg(width, left, right, x) {
        const height = width < 600 ? 330 : 390;
        const top1 = 16;
        const bottom1 = width < 600 ? 200 : 240;
        const top2 = bottom1 + 24;
        const bottom2 = height - 30;

        const levelVals = [...sliced.values, entry.threshold];
        if (state.showBands) levelVals.push(entry.quantiles.p10, entry.quantiles.p90);
        const lMinRaw = Math.min(...levelVals);
        const lMaxRaw = Math.max(...levelVals);
        const lPad = (lMaxRaw - lMinRaw || 10) * 0.09;
        const yMin1 = lMinRaw - lPad;
        const yMax1 = lMaxRaw + lPad;
        const y1 = v => bottom1 - ((v - yMin1) / (yMax1 - yMin1 || 1)) * (bottom1 - top1);

        const chgVals = [0];
        sliced.monthly_change.forEach(v => { if (isFiniteNum(v)) chgVals.push(v); });
        sliced.change_ma3.forEach(v => { if (isFiniteNum(v)) chgVals.push(v); });
        const cAbs = Math.max(1, ...chgVals.map(Math.abs)) * 1.15;
        const y2 = v => bottom2 - ((v + cAbs) / (2 * cAbs)) * (bottom2 - top2);

        const clip1 = "gb-clip-ism-1";
        const clip2 = "gb-clip-ism-2";
        const svg = svgNode("svg", {
          viewBox: `0 0 ${width} ${height}`,
          role: "img",
          tabindex: "0",
          "aria-label": "US ISM Manufacturing PMI level and monthly change. Use mouse or arrow keys to inspect.",
        });
        const defs = svgNode("defs", {});
        const cp1 = svgNode("clipPath", { id: clip1 });
        cp1.append(svgNode("rect", { x: left, y: top1 - 2, width: Math.max(1, right - left), height: Math.max(1, bottom1 - top1 + 4) }));
        const cp2 = svgNode("clipPath", { id: clip2 });
        cp2.append(svgNode("rect", { x: left, y: top2 - 2, width: Math.max(1, right - left), height: Math.max(1, bottom2 - top2 + 4) }));
        defs.append(cp1, cp2);
        svg.append(
          defs,
          svgNode("title", {}, `US ISM Manufacturing PMI: ${sliced.dates[0]} to ${sliced.dates[last]}`),
          svgNode("desc", {}, "2-panel PMI level with 50 expansion threshold and monthly change bars with 3-month moving average.")
        );

        // Panel 1 grid & labels
        for (let i = 0; i <= 4; i++) {
          const v = yMin1 + (i * (yMax1 - yMin1)) / 4;
          const py = y1(v);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
          svg.append(svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, v.toFixed(0)));
        }
        // 50 expansion/contraction threshold
        const py50 = y1(entry.threshold);
        svg.append(svgNode("line", { x1: left, x2: right, y1: py50, y2: py50, class: "gb-threshold-50" }));
        if (width >= 600) {
          svg.append(svgNode("text", { x: right + 6, y: py50 + 3.5, class: "gb-threshold-lbl" }, "50"));
        }
        // Optional P10/P90
        if (state.showBands) {
          [["P90", entry.quantiles.p90, "comm-q80"], ["P10", entry.quantiles.p10, "comm-q20"]].forEach(([lbl, val, cls]) => {
            if (!isFiniteNum(val) || val < yMin1 || val > yMax1) return;
            const py = y1(val);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: `comm-qline ${cls}` }));
            if (width >= 600) svg.append(svgNode("text", { x: right + 6, y: py + 3.5, class: `comm-qlabel ${cls}` }, lbl));
          });
        }

        const p1G = svgNode("g", { "clip-path": `url(#${clip1})` });
        const levelPath = sliced.values.map((v, i) => `${i === 0 ? "M" : "L"}${x(times[i]).toFixed(1)},${y1(v).toFixed(1)}`).join("");
        p1G.append(svgNode("path", { d: levelPath, class: "fx-path gb-val-line" }));
        svg.append(p1G);

        // Panel 2 label, grid, 0 line, bars & 3m avg
        svg.append(svgNode("text", { x: left, y: top2 - 8, class: "gb-sub-title" }, "Monthly change (pts) & 3m avg"));
        const py0 = y2(0);
        svg.append(svgNode("line", { x1: left, x2: right, y1: y2(cAbs * 0.75), y2: y2(cAbs * 0.75), class: "fx-grid" }));
        svg.append(svgNode("line", { x1: left, x2: right, y1: y2(-cAbs * 0.75), y2: y2(-cAbs * 0.75), class: "fx-grid" }));
        svg.append(svgNode("line", { x1: left, x2: right, y1: py0, y2: py0, class: "ri-zero" }));
        svg.append(
          svgNode("text", { x: left - 8, y: y2(cAbs * 0.75) + 4, "text-anchor": "end" }, `+${(cAbs * 0.75).toFixed(0)}`),
          svgNode("text", { x: left - 8, y: py0 + 4, "text-anchor": "end" }, "0"),
          svgNode("text", { x: left - 8, y: y2(-cAbs * 0.75) + 4, "text-anchor": "end" }, `${(-cAbs * 0.75).toFixed(0)}`)
        );

        const barW = Math.max(1.5, Math.min(8, ((right - left) / Math.max(10, times.length)) * 0.72));
        const p2G = svgNode("g", { "clip-path": `url(#${clip2})` });
        sliced.monthly_change.forEach((v, i) => {
          if (!isFiniteNum(v) || v === 0) return;
          const bx = x(times[i]) - barW / 2;
          const by = v > 0 ? y2(v) : py0;
          const bh = Math.max(1, Math.abs(y2(v) - py0));
          p2G.append(svgNode("rect", { x: bx.toFixed(1), y: by.toFixed(1), width: barW.toFixed(1), height: bh.toFixed(1), class: v >= 0 ? "gb-bar-pos" : "gb-bar-neg" }));
        });
        let ma3Path = "";
        let connected = false;
        sliced.change_ma3.forEach((v, i) => {
          if (!isFiniteNum(v)) { connected = false; return; }
          ma3Path += `${connected ? "L" : "M"}${x(times[i]).toFixed(1)},${y2(v).toFixed(1)}`;
          connected = true;
        });
        if (ma3Path) p2G.append(svgNode("path", { d: ma3Path, class: "fx-path gb-chg-ma3" }));
        svg.append(p2G);

        drawXAxisTicks(svg, times, left, right, height, x);

        const cursor1 = svgNode("line", { x1: right, x2: right, y1: top1, y2: bottom1, class: "fx-cursor" });
        const cursor2 = svgNode("line", { x1: right, x2: right, y1: top2, y2: bottom2, class: "fx-cursor" });
        const dotVal = svgNode("circle", { r: "4", class: "gb-dot gb-dot-val" });
        svg.append(cursor1, cursor2, dotVal);

        plot.replaceChildren(svg);
        bindCursor(svg, times, left, right, width, index => {
          const px = x(times[index]);
          const val = sliced.values[index];
          const chg = sliced.monthly_change[index];
          const ma3 = sliced.change_ma3[index];
          const refP = sliced.reference_periods ? sliced.reference_periods[index] : null;
          cursor1.setAttribute("x1", px);
          cursor1.setAttribute("x2", px);
          cursor2.setAttribute("x1", px);
          cursor2.setAttribute("x2", px);
          dotVal.setAttribute("cx", px);
          dotVal.setAttribute("cy", y1(val));
          const parts = [
            refP ? `${formatDateLabel(sliced.dates[index])} (ref ${refP})` : formatDateLabel(sliced.dates[index]),
            `PMI ${formatCycleValue(val, "", 1)} (${val < entry.threshold ? "Contraction" : "Expansion"})`,
          ];
          if (isFiniteNum(chg)) parts.push(`MoM ${formatSignedDelta(chg, "", 1)}`);
          if (isFiniteNum(ma3)) parts.push(`3m avg ${formatSignedDelta(ma3, "", 2)}`);
          readout.textContent = parts.join(" · ");
        });
      }

      function drawBreadthSvg(width, left, right, x) {
        const height = width < 600 ? 270 : 325;
        const top = 16;
        const bottom = height - 30;

        const posVals = sliced.values.filter(v => isFiniteNum(v) && v > 0);
        const minPos = posVals.length ? Math.min(...posVals) : 0.08;
        const maxPos = posVals.length ? Math.max(...posVals) : 12;
        const logMin = Math.log10(Math.min(0.08, minPos * 0.7));
        const logMax = Math.log10(Math.max(12, maxPos * 1.25));
        const y = v => bottom - ((Math.log10(v) - logMin) / (logMax - logMin || 1)) * (bottom - top);

        const clipId = "gb-clip-breadth";
        const svg = svgNode("svg", {
          viewBox: `0 0 ${width} ${height}`,
          role: "img",
          tabindex: "0",
          "aria-label": "NYSE advance/decline volume ratio on logarithmic scale. Use mouse or arrow keys to inspect.",
        });
        const defs = svgNode("defs", {});
        const cp = svgNode("clipPath", { id: clipId });
        cp.append(svgNode("rect", { x: left, y: top - 2, width: Math.max(1, right - left), height: Math.max(1, bottom - top + 4) }));
        defs.append(cp);
        svg.append(
          defs,
          svgNode("title", {}, `NYSE Advance/Decline Volume Ratio: ${sliced.dates[0]} to ${sliced.dates[last]}`),
          svgNode("desc", {}, "Log-scale daily ratio of advancing to declining NYSE volume with illustrative participation thresholds.")
        );

        // Log Y ticks & threshold lines at 0.11, 0.33, 1, 3, 9
        entry.thresholds.forEach(t => {
          const py = y(t);
          if (py < top - 2 || py > bottom + 2) return;
          const lbl = t >= 1 ? String(t) : t.toFixed(2);
          svg.append(svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, lbl));
          if (state.showThresholds) {
            const cls = t === 1 ? "gb-breadth-mid" : "gb-breadth-band";
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: cls }));
            if (width >= 600) {
              svg.append(svgNode("text", { x: right + 6, y: py + 3.5, class: "comm-qlabel" }, `${lbl}×`));
            }
          } else {
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
          }
        });

        drawXAxisTicks(svg, times, left, right, height, x);

        // Polyline breaking cleanly across null (0 / inf / NaN) points
        const plotG = svgNode("g", { "clip-path": `url(#${clipId})` });
        let vrPath = "";
        let connected = false;
        const isolatedPoints = [];
        sliced.values.forEach((v, i) => {
          if (!isFiniteNum(v) || v <= 0) { connected = false; return; }
          const px = x(times[i]);
          const py = y(v);
          vrPath += `${connected ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`;
          const prevPos = i > 0 && isFiniteNum(sliced.values[i - 1]) && sliced.values[i - 1] > 0;
          const nextPos = i < sliced.values.length - 1 && isFiniteNum(sliced.values[i + 1]) && sliced.values[i + 1] > 0;
          if (!prevPos && !nextPos) isolatedPoints.push([px, py]);
          connected = true;
        });
        if (vrPath) plotG.append(svgNode("path", { d: vrPath, class: "fx-path gb-val-line gb-breadth-line" }));
        isolatedPoints.forEach(([px, py]) => {
          plotG.append(svgNode("circle", { cx: px.toFixed(1), cy: py.toFixed(1), r: "1.8", class: "gb-dot-val gb-breadth-isolated" }));
        });
        svg.append(plotG);

        const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
        const dotVal = svgNode("circle", { r: "4", class: "gb-dot gb-dot-val" });
        svg.append(cursor, dotVal);

        plot.replaceChildren(svg);
        bindCursor(svg, times, left, right, width, index => {
          const px = x(times[index]);
          const val = sliced.values[index];
          const status = sliced.statuses[index];
          const uv = sliced.uvol_series[index];
          const dv = sliced.dvol_series[index];
          cursor.setAttribute("x1", px);
          cursor.setAttribute("x2", px);
          if (isFiniteNum(val) && val > 0) {
            dotVal.setAttribute("cx", px);
            dotVal.setAttribute("cy", y(val));
            dotVal.removeAttribute("visibility");
          } else {
            dotVal.setAttribute("visibility", "hidden");
          }
          readout.textContent = formatBreadthPointReadout(sliced.dates[index], status, val, uv, dv);
        });
      }

      drawSvg();
      if (typeof ResizeObserver !== "undefined") {
        let prevWidth = plot.clientWidth;
        plotObserver = new ResizeObserver(() => {
          if (Math.abs(plot.clientWidth - prevWidth) > 2) {
            prevWidth = plot.clientWidth;
            drawSvg();
          }
        });
        plotObserver.observe(plot);
      }

      if (isBreadth) {
        content.append(renderBreadthBandsPanel());
      }

      // Clickable 5-indicator comparison table
      content.append(node("h3", "comm-table-title", "All 5 indicators · historical percentiles & ranges"));
      const wrap = node("div", "fx-table-wrap");
      wrap.tabIndex = 0;
      wrap.setAttribute("role", "region");
      wrap.setAttribute("aria-label", "Growth, breadth and macro cycle summary table");
      const table = node("table", "comm-table gb-table");
      const thead = node("thead");
      const hr = node("tr");
      ["Indicator", "Latest", "10-Obs MA", "P10", "Median", "P90", "History Pct", "As of"].forEach(label => {
        const th = node("th", "", label);
        th.scope = "col";
        hr.append(th);
      });
      thead.append(hr);

      const tbody = node("tbody");
      ORDER.forEach(key => {
        const item = data.series[key];
        const tr = node("tr");
        tr.tabIndex = 0;
        tr.dataset.cycle = key;
        if (key === state.active) tr.dataset.active = "true";
        const selectRow = () => {
          if (state.active === key) return;
          state.active = key;
          render();
        };
        tr.addEventListener("click", selectRow);
        tr.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            selectRow();
          }
        });
        const latestTxt = item.chart_style === "breadth_log"
          ? formatBreadthHeadline(item.status, item.latest)
          : formatCycleValue(item.latest, item.unit, item.decimals);
        tr.append(
          node("th", "", item.short_name),
          node("td", "", latestTxt),
          node("td", "", item.latest_ma !== null ? formatCycleValue(item.latest_ma, item.unit, item.decimals) : "—"),
          node("td", "", formatCycleValue(item.quantiles.p10, item.unit, item.decimals)),
          node("td", "", formatCycleValue(item.quantiles.p50, item.unit, item.decimals)),
          node("td", "", formatCycleValue(item.quantiles.p90, item.unit, item.decimals)),
          node("td", "fx-rank", isFiniteNum(item.percentile) ? ordinalPct(item.percentile) : "—"),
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
        node("summary", "", "Quantile methodology & public data sources"),
        node(
          "p",
          "",
          data.methodology ||
            "Summary statistics and historical percentiles use the full native series matching the Macro Snapshot cards."
        ),
        node("p", "", "Descriptive market history only; not investment advice.")
      );
      const list = node("ul");
      ORDER.forEach(key => {
        const item = data.series[key];
        const li = node("li");
        const link = node("a", "", `${item.name} (${item.source_id})`);
        link.href = item.source_url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        li.append(
          link,
          document.createTextNode(
            ` · ${item.observations.toLocaleString("en-GB")} obs (${formatDateLabel(item.history_start)} – ${formatDateLabel(item.as_of)})`
          )
        );
        list.append(li);
      });
      details.append(list);
      content.append(details);
    }

    render();

    if (hashMatch && ORDER.includes(hashMatch[1]) && typeof root.scrollIntoView === "function") {
      const initialHash = typeof location !== "undefined" ? location.hash : "";
      let cancelled = false;
      let timerId = null;
      let ro = null;
      const align = () => {
        if (cancelled) return;
        if (typeof location !== "undefined" && location.hash !== initialHash) {
          cleanup();
          return;
        }
        root.scrollIntoView({ behavior: "instant", block: "start" });
      };
      const cleanup = () => {
        if (cancelled) return;
        cancelled = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        if (ro) {
          ro.disconnect();
          ro = null;
        }
        if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
          window.removeEventListener("wheel", cleanup);
          window.removeEventListener("touchstart", cleanup);
          window.removeEventListener("pointerdown", cleanup);
          window.removeEventListener("keydown", cleanup);
          window.removeEventListener("hashchange", cleanup);
        }
      };
      align();
      if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        window.addEventListener("wheel", cleanup, { passive: true });
        window.addEventListener("touchstart", cleanup, { passive: true });
        window.addEventListener("pointerdown", cleanup, { passive: true });
        window.addEventListener("keydown", cleanup);
        window.addEventListener("hashchange", cleanup);
        if (typeof ResizeObserver === "function") {
          const watchEl = document.querySelector("main") || document.body;
          if (watchEl) {
            ro = new ResizeObserver(align);
            ro.observe(watchEl);
          }
        }
        timerId = setTimeout(cleanup, 2000);
      }
    }

    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("hashchange", () => {
        const m = (typeof location !== "undefined" ? location.hash : "").match(/^#cycle-([a-z0-9_]+)$/);
        if (m && ORDER.includes(m[1])) {
          if (state.active !== m[1]) {
            state.active = m[1];
            render();
          }
          if (typeof root.scrollIntoView === "function") {
            root.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
      });
    }

    window.selectGrowthBreadthChart = (slug, { scroll = true } = {}) => {
      if (!ORDER.includes(slug)) return false;
      state.active = slug;
      render();
      if (scroll && typeof root.scrollIntoView === "function") {
        root.scrollIntoView({ behavior: "smooth", block: "start" });
        if (typeof history !== "undefined" && history.replaceState) {
          history.replaceState(null, "", `#cycle-${slug}`);
        }
      }
      return true;
    };
  }

  if (typeof module !== "undefined") {
    module.exports = {
      validate,
      formatCycleValue,
      filterCycleRange,
      regimeBand,
      breadthBandLabel,
      formatBreadthHeadline,
      formatBreadthPointReadout,
    };
  }
  if (typeof document === "undefined") return;

  const root = document.getElementById("growth-breadth-macro");
  const content = document.getElementById("gb-content");
  const status = document.getElementById("gb-status");
  if (!root || !content || !status) return;

  (async () => {
    try {
      const response = await fetch("data/macro_growth_breadth.json", { cache: "no-store" });
      if (!response.ok) throw new Error("Unavailable growth and breadth data");
      const data = await response.json();
      if (!validate(data)) throw new Error("Invalid growth and breadth data");
      const age = Math.floor((Date.now() - Date.parse(data.as_of)) / 86400000);
      root.dataset.state = age > 14 ? "stale" : "current";
      status.textContent = `As of ${formatDateLabel(data.as_of)} · ${ORDER.length} indicators`;
      mountExplorer(root, content, data);
    } catch {
      content.replaceChildren();
      root.dataset.state = "unavailable";
      status.textContent = "Growth, breadth and cycle data are unavailable.";
    }
  })();
})();
