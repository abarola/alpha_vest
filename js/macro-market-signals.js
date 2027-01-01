/* Public-market interactive 10Y-3M spread, HY OAS, VIX, ERP & Bank Prime Rate explorer. Zero external chart runtime. */
(() => {
  "use strict";

  const ORDER = ["treasury_spread", "hy_spread", "vix", "equity_rp", "prime_rate"];
  const TIMEFRAMES = [
    ["1y", "1Y", 1],
    ["3y", "3Y", 3],
    ["5y", "5Y", 5],
    ["10y", "10Y", 10],
    ["all", "All", null],
  ];
  const ALLOWED_SOURCE_HOSTS = new Set(["fred.stlouisfed.org"]);
  const QUANTILE_KEYS = ["p5", "p10", "p50", "p75", "p90", "p95"];

  const isFiniteNum = value => typeof value === "number" && Number.isFinite(value);
  const validDate = value =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;

  function validateSignal(key, entry) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    if (entry.id !== key) return false;
    if (typeof entry.name !== "string" || !entry.name.trim()) return false;
    if (typeof entry.short_name !== "string" || !entry.short_name.trim()) return false;
    if (typeof entry.fred_id !== "string" || !entry.fred_id.trim()) return false;
    if (typeof entry.unit !== "string") return false;
    if (!Number.isInteger(entry.decimals) || entry.decimals < 0 || entry.decimals > 4) return false;
    if (!["line", "step"].includes(entry.chart_style)) return false;
    if (!validDate(entry.history_start) || !validDate(entry.as_of)) return false;
    if (!Number.isInteger(entry.observations) || entry.observations < 2) return false;
    if (!isFiniteNum(entry.latest)) return false;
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
    if (!entry.values.every(isFiniteNum)) return false;
    if (Math.abs(entry.values[entry.values.length - 1] - entry.latest) > 1e-4) return false;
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
    if (key === "prime_rate") {
      if (!Array.isArray(entry.recent_moves)) return false;
      if (!entry.recent_moves.every(m => m && typeof m === "object" && validDate(m.date) && isFiniteNum(m.move_bp) && isFiniteNum(m.new_rate))) {
        return false;
      }
    }
    return true;
  }

  function validate(data) {
    if (!data || typeof data !== "object" || data.schema_version !== 1) return false;
    if (!validDate(data.as_of)) return false;
    if (!data.signals || typeof data.signals !== "object" || Array.isArray(data.signals)) return false;
    return ORDER.every(key => validateSignal(key, data.signals[key]));
  }

  function formatSignalValue(value, unit = "", decimals = 2) {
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

  function filterSignalRange(entry, rangeId) {
    const spec = TIMEFRAMES.find(([id]) => id === rangeId);
    const years = spec ? spec[2] : null;
    const maArr = Array.isArray(entry.ma10) ? entry.ma10 : null;
    if (!years || !entry.dates.length) {
      return { dates: entry.dates, values: entry.values, ma10: maArr };
    }
    const endDate = new Date(Date.parse(entry.dates[entry.dates.length - 1]));
    endDate.setUTCFullYear(endDate.getUTCFullYear() - years);
    const cutoffMs = endDate.getTime();
    let start = entry.dates.findIndex(d => Date.parse(d) >= cutoffMs);
    if (start < 0) start = 0;
    if (entry.dates.length - start < 2) start = Math.max(0, entry.dates.length - 2);
    return {
      dates: entry.dates.slice(start),
      values: entry.values.slice(start),
      ma10: maArr ? maArr.slice(start) : null,
    };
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

  function isAlertSignal(entry) {
    if (entry.id === "vix" && isFiniteNum(entry.percentile) && entry.percentile > 90) return "Top 10% fear";
    if (entry.id === "hy_spread" && isFiniteNum(entry.percentile) && entry.percentile > 90) return "Top 10% stress";
    if (entry.id === "treasury_spread" && isFiniteNum(entry.latest) && entry.latest < 0) return "Inverted curve";
    return "";
  }

  function mountExplorer(root, content, data) {
    const state = {
      active: ORDER[0],
      range: "all",
      showMa: true,
      showBands: true,
    };

    const hashMatch = (typeof location !== "undefined" ? location.hash : "").match(/^#signal-([a-z0-9_]+)$/);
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

    function renderZweigPanel(entry) {
      const box = node("div", "ms-zweig-box");
      const head = node("div", "ms-zweig-head");
      head.append(
        node("h3", "", "Last five rate changes"),
        node("span", "macro-summary-meta", "100 bp = 1.00 percentage point")
      );
      box.append(head);

      const moves = Array.isArray(entry.recent_moves) ? entry.recent_moves : [];
      if (!moves.length) {
        box.append(node("p", "fx-note", "No rate changes observed."));
        return box;
      }

      const wrap = node("div", "fx-table-wrap ms-zweig-wrap");
      const table = node("table", "ms-zweig-table");
      const thead = node("thead");
      const hr = node("tr");
      ["Date", "Move", "New rate"].forEach(label => {
        const th = node("th", "", label);
        th.scope = "col";
        hr.append(th);
      });
      thead.append(hr);

      const tbody = node("tbody");
      moves.forEach(m => {
        const tr = node("tr");
        const isHike = m.move_bp > 0;
        const moveTxt = `${isHike ? "+" : ""}${Math.round(m.move_bp)} bp`;
        tr.append(
          node("th", "", formatDateLabel(m.date)),
          node("td", isHike ? "ms-move-hike" : "ms-move-cut", moveTxt),
          node("td", "", formatSignalValue(m.new_rate, "%", 2))
        );
        tbody.append(tr);
      });
      table.append(thead, tbody);
      wrap.append(table);
      box.append(
        wrap,
        node("p", "fx-note", "Martin Zweig tracked prime-rate direction in Winning on Wall Street: successive hikes tighten business credit costs while cuts ease them.")
      );
      return box;
    }

    function render() {
      if (plotObserver) {
        plotObserver.disconnect();
        plotObserver = null;
      }
      const entry = data.signals[state.active];
      ensureValidRange(entry);
      const sliced = filterSignalRange(entry, state.range);
      const spanYrs = seriesSpanYears(entry);
      const isStep = entry.chart_style === "step";
      const hasMa = !isStep && Array.isArray(sliced.ma10);

      content.replaceChildren();

      // Toolbar: 5 indicator tabs + range pills + overlays
      const toolbar = node("div", "comm-toolbar ms-toolbar");
      const tablist = node("div", "comm-tabs");
      tablist.setAttribute("role", "tablist");
      tablist.setAttribute("aria-label", "Select macro indicator");
      ORDER.forEach(key => {
        const item = data.signals[key];
        const btn = node("button", `comm-pill${key === state.active ? " active" : ""}`, item.short_name);
        btn.type = "button";
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(key === state.active));
        btn.dataset.signal = key;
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
      if (!isStep) {
        const maBtn = node("button", `comm-pill comm-pill-sm${state.showMa ? " active" : ""}`, "10-obs MA");
        maBtn.type = "button";
        maBtn.dataset.overlay = "ma10";
        maBtn.setAttribute("aria-pressed", String(state.showMa));
        maBtn.addEventListener("click", () => {
          state.showMa = !state.showMa;
          render();
        });
        toggles.append(maBtn);
      }
      const bandsBtn = node("button", `comm-pill comm-pill-sm${state.showBands ? " active" : ""}`, "P10/50/90");
      bandsBtn.type = "button";
      bandsBtn.dataset.overlay = "bands";
      bandsBtn.setAttribute("aria-pressed", String(state.showBands));
      bandsBtn.addEventListener("click", () => {
        state.showBands = !state.showBands;
        render();
      });
      toggles.append(bandsBtn);

      rightControls.append(ranges, toggles);
      toolbar.append(tablist, rightControls);
      content.append(toolbar);

      // 4 KPI summary cards
      const [, bandLabel] = regimeBand(entry.percentile);
      const alertText = isAlertSignal(entry);
      const kpis = node("div", "fx-values ms-kpis");

      const cLatest = node("article", "macro-summary-card");
      cLatest.append(
        node("div", "macro-summary-label", entry.short_name),
        node("div", "macro-summary-value", formatSignalValue(entry.latest, entry.unit, entry.decimals)),
        node("div", "macro-summary-detail", formatDateLabel(entry.as_of))
      );

      const cRank = node("article", `macro-summary-card${alertText ? " ms-card-alert" : ""}`);
      cRank.append(
        node("div", "macro-summary-label", "Historical rank"),
        node("div", "macro-summary-value", isFiniteNum(entry.percentile) ? ordinalPct(entry.percentile) : "—"),
        node("div", `macro-summary-detail${alertText ? " comm-neg" : ""}`, alertText || `${bandLabel} · since ${formatDateLabel(entry.history_start)}`)
      );

      if (isStep) {
        const moves = Array.isArray(entry.recent_moves) ? entry.recent_moves : [];
        const latestMove = moves[0] || null;
        const cMove = node("article", "macro-summary-card");
        const moveVal = latestMove ? `${latestMove.move_bp > 0 ? "+" : ""}${Math.round(latestMove.move_bp)} bp` : "—";
        const moveCls = latestMove ? (latestMove.move_bp > 0 ? "ms-move-hike" : "ms-move-cut") : "";
        cMove.append(
          node("div", "macro-summary-label", "Latest move"),
          node("div", `macro-summary-value ${moveCls}`.trim(), moveVal),
          node("div", "macro-summary-detail", latestMove ? formatDateLabel(latestMove.date) : "No recent moves")
        );

        const hikes = moves.filter(m => m.move_bp > 0).length;
        const cuts = moves.filter(m => m.move_bp < 0).length;
        const netBp = moves.reduce((sum, m) => sum + m.move_bp, 0);
        const cCycle = node("article", "macro-summary-card");
        cCycle.append(
          node("div", "macro-summary-label", "Last 5 moves"),
          node("div", "macro-summary-value", `${netBp > 0 ? "+" : ""}${Math.round(netBp)} bp`),
          node("div", "macro-summary-detail", `${hikes} ${hikes === 1 ? "hike" : "hikes"} · ${cuts} ${cuts === 1 ? "cut" : "cuts"}`)
        );
        kpis.append(cLatest, cRank, cMove, cCycle);
      } else {
        const cMed = node("article", "macro-summary-card");
        cMed.append(
          node("div", "macro-summary-label", "Median (P50)"),
          node("div", "macro-summary-value", formatSignalValue(entry.quantiles.p50, entry.unit, entry.decimals)),
          node(
            "div",
            "macro-summary-detail",
            `P10–P90: ${formatSignalValue(entry.quantiles.p10, entry.unit, entry.decimals)} to ${formatSignalValue(entry.quantiles.p90, entry.unit, entry.decimals)}`
          )
        );

        const diff = isFiniteNum(entry.latest_ma) ? entry.latest - entry.latest_ma : null;
        const cMa = node("article", "macro-summary-card");
        cMa.append(
          node("div", "macro-summary-label", "10-obs MA"),
          node("div", "macro-summary-value", formatSignalValue(entry.latest_ma, entry.unit, entry.decimals)),
          node("div", "macro-summary-detail", isFiniteNum(diff) ? `${formatSignedDelta(diff, entry.unit, entry.decimals)} vs MA` : "Insufficient history")
        );
        kpis.append(cLatest, cRank, cMed, cMa);
      }
      content.append(kpis);

      // Interactive SVG Chart
      const figure = node("figure", "fx-chart ms-chart");
      figure.dataset.zoomKey = "ms-main";
      figure.append(node("h3", "", entry.name));
      if (entry.description) {
        figure.append(node("p", "ms-chart-desc", entry.description));
      }

      const legend = node("div", "comm-legend ms-legend");
      legend.append(node("span", "ms-lg-val", entry.short_name));
      if (hasMa && state.showMa) legend.append(node("span", "ms-lg-ma", "10-obs MA"));
      if (state.showBands) legend.append(node("span", "comm-lg-bands", "P10 / P50 / P90 bands"));
      figure.append(legend);

      const plot = node("div", "ms-plot");
      figure.append(plot);

      const readout = node("p", "fx-readout ms-readout");
      readout.setAttribute("aria-live", "polite");
      figure.append(readout);
      content.append(figure);

      const times = sliced.dates.map(Date.parse);
      const last = times.length - 1;
      let selected = last;

      function drawSvg() {
        const width = Math.max(270, plot.clientWidth || 900);
        const height = width < 600 ? 255 : 310;
        const left = width < 600 ? 52 : 64;
        const right = width < 600 ? width - 16 : width - 52;
        const top = 16;
        const bottom = height - 30;
        const spanT = times[last] - times[0] || 1;
        const x = t => left + ((t - times[0]) / spanT) * (right - left);

        const allVals = [...sliced.values];
        if (hasMa && state.showMa) {
          sliced.ma10.forEach(v => { if (isFiniteNum(v)) allVals.push(v); });
        }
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

        const svg = svgNode("svg", {
          viewBox: `0 0 ${width} ${height}`,
          role: "img",
          tabindex: "0",
          "aria-label": `${entry.name}. Use mouse or arrow keys to inspect historical values.`,
        });
        const gradId = `ms-fill-${entry.id}`;
        const defs = svgNode("defs", {});
        const grad = svgNode("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
        grad.append(
          svgNode("stop", { offset: "0%", "stop-color": "var(--accent, #6cd6c4)", "stop-opacity": "0.14" }),
          svgNode("stop", { offset: "100%", "stop-color": "var(--accent, #6cd6c4)", "stop-opacity": "0" })
        );
        defs.append(grad);
        svg.append(defs);
        svg.append(
          svgNode("title", {}, `${entry.name}: ${sliced.dates[0]} to ${sliced.dates[last]}`),
          svgNode("desc", {}, `Interactive FRED ${entry.fred_id} chart with historical quantile bands.`)
        );

        // Grid & Y ticks
        for (let i = 0; i <= 4; i++) {
          const v = yMin + (i * (yMax - yMin)) / 4;
          const py = y(v);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
          const tickDec = entry.unit === " bp" ? 0 : Math.abs(yMax - yMin) < 1 ? 2 : 1;
          const tickTxt = v.toLocaleString("en-GB", { minimumFractionDigits: tickDec, maximumFractionDigits: tickDec });
          svg.append(
            svgNode(
              "text",
              { x: left - 8, y: py + 4, "text-anchor": "end" },
              entry.unit === "%" ? `${tickTxt}%` : tickTxt
            )
          );
        }

        // Dashed 0 line when negative values are present
        if (yMin < 0 && yMax > 0) {
          const py0 = y(0);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py0, y2: py0, class: "ri-zero" }));
        }

        // X ticks — switch to Mon YY whenever plotted span < 4.5 years to avoid duplicate year labels
        const xTicks = width < 550 ? 3 : 6;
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

        // Historical quantile bands (P10 / P50 / P90)
        if (state.showBands) {
          [
            ["P90", entry.quantiles.p90, "comm-q80"],
            ["P50", entry.quantiles.p50, "comm-q50"],
            ["P10", entry.quantiles.p10, "comm-q20"],
          ].forEach(([lbl, val, cls]) => {
            if (!isFiniteNum(val) || val < yMin || val > yMax) return;
            const py = y(val);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: `comm-qline ${cls}` }));
            if (width >= 600) {
              svg.append(svgNode("text", { x: right + 6, y: py + 3.5, class: `comm-qlabel ${cls}` }, lbl));
            }
          });
        }

        // Build main series path (step-post for Prime Rate, polyline for others)
        let mainPath = "";
        if (isStep) {
          for (let i = 0; i <= last; i++) {
            const px = x(times[i]).toFixed(1);
            const py = y(sliced.values[i]).toFixed(1);
            if (i === 0) mainPath = `M${px},${py}`;
            else mainPath += `H${px}V${py}`;
          }
        } else {
          mainPath = sliced.values.map((v, i) => `${i === 0 ? "M" : "L"}${x(times[i]).toFixed(1)},${y(v).toFixed(1)}`).join("");
        }

        // Subtle area fill for line series (anchored at 0 if in range, else bottom)
        if (!isStep) {
          const baseVal = yMin < 0 && yMax > 0 ? 0 : yMin;
          const pyBase = y(baseVal).toFixed(1);
          const areaPath = `${mainPath}L${x(times[last]).toFixed(1)},${pyBase}L${x(times[0]).toFixed(1)},${pyBase}Z`;
          svg.append(svgNode("path", { d: areaPath, fill: `url(#${gradId})` }));
        }
        svg.append(svgNode("path", { d: mainPath, class: `fx-path ms-val-line${isStep ? " ms-step-line" : ""}` }));

        if (hasMa && state.showMa) {
          let maPath = "";
          let connected = false;
          sliced.ma10.forEach((v, i) => {
            if (!isFiniteNum(v)) { connected = false; return; }
            maPath += `${connected ? "L" : "M"}${x(times[i]).toFixed(1)},${y(v).toFixed(1)}`;
            connected = true;
          });
          if (maPath) svg.append(svgNode("path", { d: maPath, class: "fx-path ms-ma-line" }));
        }

        // Cursor & dots
        const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
        const dotVal = svgNode("circle", { r: "4", class: "ms-dot ms-dot-val" });
        const dotMa = svgNode("circle", { r: "3.5", class: "ms-dot ms-dot-ma" });
        svg.append(cursor, dotMa, dotVal);

        function show(index) {
          selected = Math.max(0, Math.min(last, index));
          const px = x(times[selected]);
          const val = sliced.values[selected];
          const ma = hasMa ? sliced.ma10[selected] : null;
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
            formatDateLabel(sliced.dates[selected]),
            `${entry.short_name} ${formatSignalValue(val, entry.unit, entry.decimals)}`,
          ];
          if (hasMa && state.showMa) {
            parts.push(isFiniteNum(ma) ? `10-obs MA ${formatSignalValue(ma, entry.unit, entry.decimals)}` : "10-obs MA —");
          }
          if (entry.id === "treasury_spread" && val < 0) parts.push("Inverted curve");
          if (entry.id === "equity_rp" && val < 0) parts.push("Negative cushion");
          readout.textContent = parts.join(" · ");
        }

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
          show(lo && Math.abs(times[lo - 1] - targetT) < Math.abs(times[lo] - targetT) ? lo - 1 : lo);
        });
        svg.addEventListener("keydown", event => {
          const next = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: last }[event.key];
          if (next !== undefined) {
            event.preventDefault();
            show(next);
          }
        });

        plot.replaceChildren(svg);
        show(selected);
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

      // Martin Zweig last-5-moves card on Bank Prime Rate
      if (isStep) {
        content.append(renderZweigPanel(entry));
      }

      // Clickable 5-indicator comparison table
      content.append(node("h3", "comm-table-title", "All 5 indicators · historical percentiles & ranges"));
      const wrap = node("div", "fx-table-wrap");
      wrap.tabIndex = 0;
      wrap.setAttribute("role", "region");
      wrap.setAttribute("aria-label", "Market risk, credit spreads and prime rate summary table");
      const table = node("table", "comm-table ms-table");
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
        const item = data.signals[key];
        const tr = node("tr");
        tr.tabIndex = 0;
        tr.dataset.signal = key;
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
        tr.append(
          node("th", "", item.short_name),
          node("td", "", formatSignalValue(item.latest, item.unit, item.decimals)),
          node("td", "", item.latest_ma !== null ? formatSignalValue(item.latest_ma, item.unit, item.decimals) : "—"),
          node("td", "", formatSignalValue(item.quantiles.p10, item.unit, item.decimals)),
          node("td", "", formatSignalValue(item.quantiles.p50, item.unit, item.decimals)),
          node("td", "", formatSignalValue(item.quantiles.p90, item.unit, item.decimals)),
          node("td", "fx-rank", isFiniteNum(item.percentile) ? ordinalPct(item.percentile) : "—"),
          node("td", "", formatDateLabel(item.as_of))
        );
        tbody.append(tr);
      });
      table.append(thead, tbody);
      wrap.append(table);
      content.append(wrap);

      // Methodology & FRED sources
      const details = node("details", "fx-details");
      details.append(
        node("summary", "", "Quantile methodology & FRED sources"),
        node(
          "p",
          "",
          data.methodology ||
            "Summary statistics and historical percentiles use the full native FRED series matching the Macro Snapshot cards."
        ),
        node("p", "", "Descriptive market history only; not investment advice.")
      );
      const list = node("ul");
      ORDER.forEach(key => {
        const item = data.signals[key];
        const li = node("li");
        const link = node("a", "", `${item.name} (${item.fred_id})`);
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
        const m = (typeof location !== "undefined" ? location.hash : "").match(/^#signal-([a-z0-9_]+)$/);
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

    window.selectMarketSignalChart = (slug, { scroll = true } = {}) => {
      if (!ORDER.includes(slug)) return false;
      state.active = slug;
      render();
      if (scroll && typeof root.scrollIntoView === "function") {
        root.scrollIntoView({ behavior: "smooth", block: "start" });
        if (typeof history !== "undefined" && history.replaceState) {
          history.replaceState(null, "", `#signal-${slug}`);
        }
      }
      return true;
    };
  }

  if (typeof module !== "undefined") {
    module.exports = { validate, formatSignalValue, filterSignalRange, regimeBand };
  }
  if (typeof document === "undefined") return;

  const root = document.getElementById("market-signals-macro");
  const content = document.getElementById("ms-content");
  const status = document.getElementById("ms-status");
  if (!root || !content || !status) return;

  (async () => {
    try {
      const response = await fetch("data/macro_market_signals.json", { cache: "no-store" });
      if (!response.ok) throw new Error("Unavailable market signal data");
      const data = await response.json();
      if (!validate(data)) throw new Error("Invalid market signal data");
      const age = Math.floor((Date.now() - Date.parse(data.as_of)) / 86400000);
      root.dataset.state = age > 14 ? "stale" : "current";
      status.textContent = `As of ${formatDateLabel(data.as_of)} · ${ORDER.length} indicators`;
      mountExplorer(root, content, data);
    } catch {
      content.replaceChildren();
      root.dataset.state = "unavailable";
      status.textContent = "Market risk and credit data are unavailable.";
    }
  })();
})();
