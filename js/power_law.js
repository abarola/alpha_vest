/* Interactive Clenow 12-1 Buffered Momentum explorer, lightbox, and scroll-to-top
 * for power_law.html. Reads public data/clenow_momentum.json (schema v1) and keeps
 * the original 2 static PNG cards visible on fetch/schema error or without JS.
 */
(() => {
  "use strict";

  const DATA_URL = "data/clenow_momentum.json";
  const NS = "http://www.w3.org/2000/svg";
  const TABLE_DEFAULT_LIMIT = 25;

  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const normKey = (raw) => String(raw || "").trim().toUpperCase();
  const altKey = (raw) => normKey(raw).replace(/\./g, "-");

  const LENSES = {
    clenowScore: {
      key: "clenowScore",
      label: "Clenow score",
      field: "clenowScore",
      axisLabel: "Clenow 12–1 score (annualized log-slope × R²)",
      fmt: (v) => (isNum(v) ? v.toFixed(2) : "—"),
      signed: false,
    },
    mom12_1Pct: {
      key: "mom12_1Pct",
      label: "12–1M return",
      field: "mom12_1Pct",
      axisLabel: "12–1 month cumulative return (%)",
      fmt: (v) => (isNum(v) ? `${v > 0 ? "+" : ""}${v.toFixed(1)}%` : "—"),
      signed: true,
    },
    rSquared: {
      key: "rSquared",
      label: "Trend R²",
      field: "rSquared",
      axisLabel: "Log-price regression R² (trend smoothness, 0 to 1)",
      fmt: (v) => (isNum(v) ? v.toFixed(2) : "—"),
      signed: false,
    },
    ret1mPct: {
      key: "ret1mPct",
      label: "1M skipped",
      field: "ret1mPct",
      axisLabel: "Most recent 21-session return skipped by 12–1 score (%)",
      fmt: (v) => (isNum(v) ? `${v > 0 ? "+" : ""}${v.toFixed(1)}%` : "—"),
      signed: true,
    },
  };

  const BENCH_COLORS = {
    strategy: "var(--accent, #6cd6c4)",
    "CSSPX.MI": "var(--text, #e6edf3)",
    VTI: "var(--warn-strong, #f0a957)",
    "SWDA.MI": "var(--cool-strong, #8ea8c3)",
  };
  const FALLBACK_COLORS = ["var(--purple, #c39bd3)", "var(--cool, #7ec4cf)", "var(--orange, #e59866)", "var(--chart-muted, #95a5a6)"];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v));
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function fmtDate(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Not available";
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }

  function fmtPct(v, signed = true, digits = 1) {
    if (!isNum(v)) return "—";
    const sign = signed && v > 0 ? "+" : "";
    return `${sign}${v.toFixed(digits)}%`;
  }

  function fmtNum(v, digits = 2) {
    return isNum(v) ? v.toFixed(digits) : "—";
  }

  function fmtZone(zone) {
    if (zone === "BUY_TOP_N") return { label: "Buy Top 12", short: "Buy", tone: "buy" };
    if (zone === "HOLD_BUFFER") return { label: "Hold buffer", short: "Hold", tone: "hold" };
    return { label: "Below buffer", short: "Below", tone: "exit" };
  }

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

  function safeDetailsUrl(url, ticker) {
    if (typeof url === "string" && (/^\/?stocks\/[A-Z0-9._-]+(?:\.html)?$/.test(url) || /^\/?stock-details(?:\.html)?\?symbol=[A-Z0-9._:-]+$/.test(url))) {
      return `/${url.replace(/^\/+/, "").replace(/\.html(?=$|[?#])/, "")}`;
    }
    return `/stock-details?symbol=${encodeURIComponent(`${ticker}:US`)}`;
  }

  function safeSignalsUrl(url, ticker) {
    if (typeof url === "string" && /^\/?(?:index\.html)?\?ticker=[A-Z0-9._-]+#portfolio$/.test(url)) {
      return `/${url.replace(/^\/+/, "").replace(/^index\.html(?=\?)/, "")}`;
    }
    return `/?ticker=${encodeURIComponent(ticker)}#portfolio`;
  }

  function validatePayload(data) {
    if (!data || data.schemaVersion !== 1 || !Array.isArray(data.stocks) || !data.stocks.length) {
      throw new Error("Invalid Clenow momentum payload");
    }
    return data;
  }

  function buildTakeawayText(data) {
    const stocks = data.stocks;
    const params = data.params || {};
    const targetN = isNum(params.targetN) ? params.targetN : 12;
    const holdBuffer = isNum(params.holdBuffer) ? params.holdBuffer : 50;
    const buyCutoff = stocks.find((s) => s.rank === targetN);
    const holdCutoff = stocks.find((s) => s.rank === holdBuffer);
    const leader = stocks[0];
    const parts = [];
    if (leader) {
      parts.push(
        `${leader.ticker} leads ${stocks.length} public US equities with a Clenow score of ${fmtNum(leader.clenowScore, 2)} (R² ${fmtNum(leader.rSquared, 2)}, 12–1M ${fmtPct(leader.mom12_1Pct)}).`
      );
    }
    if (buyCutoff) {
      parts.push(
        `Top-${targetN} buy cutoff sits at ${fmtNum(buyCutoff.clenowScore, 2)} (${buyCutoff.ticker})${holdCutoff ? `, while the Top-${holdBuffer} hold buffer extends down to ${fmtNum(holdCutoff.clenowScore, 2)} (${holdCutoff.ticker})` : ""}.`
      );
    }
    return parts.join(" ");
  }

  function mountBacktestModule(parent, bt, currency, params) {
    const series = bt?.series;
    const dates = Array.isArray(series?.dates) ? series.dates : [];
    if (dates.length < 2 || !Array.isArray(series?.strategy?.nav)) return;

    const benchmarks = Array.isArray(bt.benchmarks) ? bt.benchmarks : [];
    const bmSeriesMap = series.benchmarks || {};
    const summary = bt.summary || {};

    const seriesDefs = [
      { key: "strategy", label: "Clenow 12–1", color: BENCH_COLORS.strategy, nav: series.strategy.nav, dd: series.strategy.dd || [] },
      ...Object.keys(bmSeriesMap).map((ticker, idx) => ({
        key: ticker,
        label: ticker,
        color: BENCH_COLORS[ticker] || FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
        nav: bmSeriesMap[ticker]?.nav || [],
        dd: bmSeriesMap[ticker]?.dd || [],
      })),
    ];

    const btState = {
      logScale: true,
      visible: new Set(seriesDefs.map((s) => s.key)),
      hoverIdx: dates.length - 1,
    };

    const panel = el("div", "pl-bt-panel");
    const head = el("div", "pl-bt-head");
    const headText = el("div");
    headText.append(
      el("h3", "pl-bt-title", "Buffered Clenow 12–1 Backtest Diagnostics"),
      el(
        "p",
        "pl-bt-sub",
        `After-tax ongoing ${currency} wealth (normalized to 1.0× at start) and daily drawdowns vs. buy-and-hold benchmarks (${fmtDate(summary.startDate)} – ${fmtDate(summary.endDate)}).`
      )
    );

    const scaleSwitch = el("div", "vm-switch pl-scale-switch");
    scaleSwitch.setAttribute("role", "group");
    scaleSwitch.setAttribute("aria-label", "Equity curve scale");
    const logBtn = el("button", "", "Log scale");
    logBtn.type = "button";
    const linBtn = el("button", "", "Linear scale");
    linBtn.type = "button";
    scaleSwitch.append(logBtn, linBtn);
    head.append(headText, scaleSwitch);

    const toggleRow = el("div", "pl-bt-series-toggles");
    toggleRow.setAttribute("role", "group");
    toggleRow.setAttribute("aria-label", "Toggle visible series");
    const toggleBtns = seriesDefs.map((s) => {
      const btn = el("button", "preset-btn si-chip pl-series-chip");
      btn.type = "button";
      btn.dataset.series = s.key;
      const swatch = el("i", "pl-series-swatch");
      swatch.style.background = s.color;
      btn.append(swatch, document.createTextNode(s.label));
      btn.addEventListener("click", () => {
        if (btState.visible.has(s.key)) {
          if (btState.visible.size <= 1) return;
          btState.visible.delete(s.key);
        } else {
          btState.visible.add(s.key);
        }
        syncToggles();
        drawBt();
        updateReadout();
      });
      toggleRow.append(btn);
      return btn;
    });

    const readout = el("div", "chart-readout pl-bt-readout");
    readout.setAttribute("aria-live", "polite");

    const svgWrap = el("div", "vm-chart pl-bt-svg-wrap");
    const svg = svgEl("svg", {
      role: "img",
      tabindex: "0",
      "aria-label": "Interactive Clenow 12-1 backtest equity curve and drawdown chart. Move pointer or use left and right arrow keys to inspect dates.",
    });
    svgWrap.append(svg);

    // Comparison table
    const tableWrap = el("div", "table-container pl-bt-table-wrap");
    const cmpTable = el("table", "pl-bt-table");
    const thead = document.createElement("thead");
    const htr = document.createElement("tr");
    ["Series", "Pre-tax CAGR", "After-tax Liq. CAGR", "Tax drag", "Sharpe", "Max DD"].forEach((lbl) => {
      htr.append(el("th", "", lbl));
    });
    thead.append(htr);
    const tbody = document.createElement("tbody");

    const addCmpRow = (label, color, pre, after, drag, sharpe, mdd, isStrat = false) => {
      const tr = document.createElement("tr");
      if (isStrat) tr.classList.add("pl-bt-row-strat");
      const nameTd = document.createElement("td");
      const dot = el("i", "pl-series-swatch");
      dot.style.background = color;
      nameTd.append(dot, el("strong", "", label));
      tr.append(
        nameTd,
        el("td", "si-td-num", fmtPct(pre, false, 2)),
        el("td", "si-td-num", fmtPct(after, false, 2)),
        el("td", "si-td-num", isNum(drag) ? `${drag.toFixed(2)} pp` : "—"),
        el("td", "si-td-num", fmtNum(sharpe, 2)),
        el("td", "si-td-num pl-neg", fmtPct(mdd, false, 2))
      );
      tbody.append(tr);
    };

    addCmpRow(
      `Clenow 12–1 (N=${summary.targetN ?? params.targetN ?? 12}, Buf ${summary.holdBuffer ?? params.holdBuffer ?? 50})`,
      BENCH_COLORS.strategy,
      summary.pretaxCagrPct,
      summary.aftertaxLiqCagrPct,
      summary.taxDragPp,
      summary.dailySharpeAftertax,
      summary.dailyMaxDdPct,
      true
    );
    benchmarks.forEach((bm, idx) => {
      addCmpRow(
        `${bm.ticker} (B&H)`,
        BENCH_COLORS[bm.ticker] || FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
        bm.pretaxCagrPct,
        bm.aftertaxLiqCagrPct,
        bm.taxDragPp,
        bm.dailySharpe,
        bm.dailyMaxDdPct
      );
    });
    cmpTable.append(thead, tbody);
    tableWrap.append(cmpTable);

    const execStats = el("p", "pl-bt-stats");
    const statParts = [];
    if (summary.cadence) statParts.push(`Cadence: ${summary.cadence.replace("_", " ")}`);
    if (isNum(summary.annTurnoverPct)) statParts.push(`Turnover: ${summary.annTurnoverPct.toFixed(1)}%/yr`);
    if (isNum(summary.approxOrdersPerYr)) statParts.push(`~${summary.approxOrdersPerYr.toFixed(1)} orders/yr`);
    if (isNum(summary.avgHoldYears)) statParts.push(`Avg hold: ${summary.avgHoldYears.toFixed(2)} yrs`);
    if (isNum(params?.costBpsOneWay)) statParts.push(`Cost: ${params.costBpsOneWay.toFixed(0)} bps/side`);
    if (isNum(params?.taxRatePct)) statParts.push(`CGT: ${params.taxRatePct.toFixed(0)}%`);
    execStats.textContent = statParts.join(" · ");

    const caveat = el(
      "p",
      "pl-bt-caveat",
      summary.survivorshipWarning ||
        "Local price caches reflect surviving constituents and carry survivorship bias. Treat historical CAGRs as upper-bound diagnostics."
    );

    panel.append(head, toggleRow, readout, svgWrap, tableWrap, execStats, caveat);

    // Collapsible rebalance periods table
    if (Array.isArray(bt.periods) && bt.periods.length) {
      const details = el("details", "rankings-guide pl-periods-details");
      details.append(el("summary", "", `Rebalance tranche log (${bt.periods.length} periods)`));
      const pWrap = el("div", "table-container pl-periods-wrap");
      const pTable = document.createElement("table");
      const pHead = document.createElement("thead");
      const pHtr = document.createElement("tr");
      ["Signal date", "Entry", "Exit", "Tranche", "Held", "Sold", "Bought", "Period return"].forEach((lbl) => {
        pHtr.append(el("th", "", lbl));
      });
      pHead.append(pHtr);
      const pBody = document.createElement("tbody");
      bt.periods.forEach((pr) => {
        const tr = document.createElement("tr");
        const retCls = isNum(pr.periodReturnPct) ? (pr.periodReturnPct >= 0 ? "si-td-num pl-pos" : "si-td-num pl-neg") : "si-td-num";
        tr.append(
          el("td", "si-td-num", fmtDate(pr.signalDate)),
          el("td", "si-td-num", fmtDate(pr.entryDate)),
          el("td", "si-td-num", fmtDate(pr.exitDate)),
          el("td", "", String(pr.tranche || "—").replace(/_/g, " ")),
          el("td", "si-td-num", isNum(pr.nHeld) ? String(pr.nHeld) : "—"),
          el("td", "si-td-num", isNum(pr.nSold) ? String(pr.nSold) : "—"),
          el("td", "si-td-num", isNum(pr.nBought) ? String(pr.nBought) : "—"),
          el("td", retCls, fmtPct(pr.periodReturnPct, true, 1))
        );
        pBody.append(tr);
      });
      pTable.append(pHead, pBody);
      pWrap.append(pTable);
      details.append(pWrap);
      panel.append(details);
    }

    parent.append(panel);

    function syncToggles() {
      logBtn.setAttribute("aria-pressed", String(btState.logScale));
      linBtn.setAttribute("aria-pressed", String(!btState.logScale));
      toggleBtns.forEach((btn) => {
        const active = btState.visible.has(btn.dataset.series);
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
    }

    function updateReadout() {
      const idx = Math.max(0, Math.min(dates.length - 1, btState.hoverIdx));
      readout.replaceChildren();
      readout.append(el("strong", "", fmtDate(dates[idx])));
      seriesDefs.forEach((s) => {
        if (!btState.visible.has(s.key)) return;
        const navVal = s.nav[idx];
        const ddVal = s.dd[idx];
        const sep = el("span", "pl-readout-item");
        const dot = el("i", "pl-series-swatch");
        dot.style.background = s.color;
        const multTxt = isNum(navVal) ? `${navVal.toFixed(2)}× (${navVal >= 1 ? "+" : ""}${((navVal - 1) * 100).toFixed(0)}%)` : "—";
        const ddTxt = isNum(ddVal) ? `DD ${ddVal.toFixed(1)}%` : "DD —";
        sep.append(dot, document.createTextNode(`${s.label}: ${multTxt}, ${ddTxt}`));
        readout.append(sep);
      });
    }

    let plotBounds = { left: 56, right: 20, w: 600 };

    function drawBt() {
      const width = Math.max(320, Math.round(svgWrap.clientWidth || 780));
      const narrow = width < 520;
      const height = narrow ? 350 : 410;
      const leftPad = narrow ? 46 : 58;
      const rightPad = narrow ? 14 : 22;
      const plotW = Math.max(120, width - leftPad - rightPad);
      plotBounds = { left: leftPad, right: rightPad, w: plotW };

      const topY1 = 22;
      const topH = narrow ? 185 : 228;
      const topY2 = topY1 + topH;
      const botY1 = topY2 + 34;
      const botH = narrow ? 80 : 96;
      const botY2 = botY1 + botH;

      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      svg.replaceChildren();

      const activeDefs = seriesDefs.filter((s) => btState.visible.has(s.key));
      const navVals = [];
      const ddVals = [0];
      activeDefs.forEach((s) => {
        s.nav.forEach((v) => { if (isNum(v) && v > 0) navVals.push(v); });
        s.dd.forEach((v) => { if (isNum(v)) ddVals.push(v); });
      });

      const minNav = Math.min(...navVals, 0.7);
      const maxNav = Math.max(...navVals, 1.5);
      const navPadMin = btState.logScale ? minNav * 0.9 : Math.max(0, minNav - (maxNav - minNav) * 0.08);
      const navPadMax = btState.logScale ? maxNav * 1.12 : maxNav * 1.06;

      const xPos = (i) => leftPad + (i / Math.max(1, dates.length - 1)) * plotW;
      const yNav = (v) => {
        if (btState.logScale) {
          const lMin = Math.log(Math.max(1e-4, navPadMin));
          const lMax = Math.log(Math.max(navPadMin * 1.01, navPadMax));
          return topY2 - ((Math.log(Math.max(1e-4, v)) - lMin) / (lMax - lMin)) * topH;
        }
        return topY2 - ((v - navPadMin) / Math.max(1e-4, navPadMax - navPadMin)) * topH;
      };

      const minDd = Math.min(...ddVals, -10);
      const ddFloor = Math.floor(minDd / 10) * 10;
      const yDd = (v) => botY1 + ((0 - v) / Math.max(1, 0 - ddFloor)) * botH;

      // Top panel title + grid
      svg.append(svgEl("text", { x: leftPad, y: 13, class: "vm-axis-title" }, `Growth of 1.0× (${btState.logScale ? "log scale" : "linear scale"})`));
      const navTicks = btState.logScale
        ? [0.5, 1, 2, 5, 10, 20, 50].filter((t) => t >= navPadMin * 0.95 && t <= navPadMax * 1.05)
        : Array.from({ length: 5 }, (_, k) => navPadMin + ((navPadMax - navPadMin) * k) / 4);
      const usedNavTicks = navTicks.length >= 2 ? navTicks : [navPadMin, navPadMax];
      usedNavTicks.forEach((t) => {
        const py = yNav(t);
        if (py < topY1 - 4 || py > topY2 + 4) return;
        svg.append(
          svgEl("line", { x1: leftPad, y1: py.toFixed(1), x2: leftPad + plotW, y2: py.toFixed(1), class: "vm-grid" }),
          svgEl("text", { x: leftPad - 6, y: (py + 3.5).toFixed(1), "text-anchor": "end", class: "vm-axis-label" }, t >= 10 ? `${t.toFixed(0)}×` : `${t.toFixed(1)}×`)
        );
      });
      svg.append(svgEl("line", { x1: leftPad, y1: topY2, x2: leftPad + plotW, y2: topY2, class: "chart-axis-spine" }));

      // Bottom drawdown panel title + grid
      svg.append(svgEl("text", { x: leftPad, y: botY1 - 8, class: "vm-axis-title" }, "Drawdown (%)"));
      const ddTicks = [0, ddFloor / 2, ddFloor];
      ddTicks.forEach((t) => {
        const py = yDd(t);
        svg.append(
          svgEl("line", { x1: leftPad, y1: py.toFixed(1), x2: leftPad + plotW, y2: py.toFixed(1), class: t === 0 ? "chart-axis-spine" : "vm-grid" }),
          svgEl("text", { x: leftPad - 6, y: (py + 3.5).toFixed(1), "text-anchor": "end", class: "vm-axis-label" }, `${Math.round(t)}%`)
        );
      });

      // X-axis year ticks
      const seenYears = new Set();
      const yearStep = narrow ? 2 : 1;
      dates.forEach((dStr, i) => {
        const yr = Number(dStr.slice(0, 4));
        if (!Number.isFinite(yr) || seenYears.has(yr)) return;
        seenYears.add(yr);
        if (seenYears.size % yearStep !== 1 && i !== dates.length - 1) return;
        const px = xPos(i);
        svg.append(
          svgEl("line", { x1: px.toFixed(1), y1: topY1, x2: px.toFixed(1), y2: topY2, class: "pl-bt-vgrid" }),
          svgEl("text", { x: px.toFixed(1), y: botY2 + 18, "text-anchor": "middle", class: "vm-axis-label" }, String(yr))
        );
      });

      // Build polyline path strings (gap-safe)
      const buildPath = (vals, yFn) => {
        let d = "";
        let penDown = false;
        for (let i = 0; i < vals.length; i += 1) {
          const v = vals[i];
          if (!isNum(v) || (yFn === yNav && v <= 0)) {
            penDown = false;
            continue;
          }
          const cmd = penDown ? "L" : "M";
          d += `${cmd}${xPos(i).toFixed(1)},${yFn(v).toFixed(1)}`;
          penDown = true;
        }
        return d;
      };

      // Strategy drawdown area fill
      const strat = activeDefs.find((s) => s.key === "strategy");
      if (strat && strat.dd.length) {
        const pts = [];
        for (let i = 0; i < strat.dd.length; i += 1) {
          if (isNum(strat.dd[i])) pts.push(`${xPos(i).toFixed(1)},${yDd(strat.dd[i]).toFixed(1)}`);
        }
        if (pts.length >= 2) {
          const zeroY = yDd(0).toFixed(1);
          const areaD = `M${xPos(0).toFixed(1)},${zeroY}L${pts.join("L")}L${xPos(dates.length - 1).toFixed(1)},${zeroY}Z`;
          svg.append(svgEl("path", { d: areaD, fill: "var(--accent-soft, rgba(108, 214, 196, 0.14))" }));
        }
      }

      // Draw curves (benchmarks first so strategy sits cleanly on top)
      [...activeDefs].reverse().forEach((s) => {
        const isStrat = s.key === "strategy";
        const navD = buildPath(s.nav, yNav);
        if (navD) {
          svg.append(svgEl("path", {
            d: navD,
            fill: "none",
            stroke: s.color,
            "stroke-width": isStrat ? "2.3" : "1.5",
            "stroke-dasharray": isStrat ? "none" : "5 3",
            "stroke-linejoin": "round",
            opacity: isStrat ? "1" : "0.82",
          }));
        }
        const ddD = buildPath(s.dd, yDd);
        if (ddD) {
          svg.append(svgEl("path", {
            d: ddD,
            fill: "none",
            stroke: s.color,
            "stroke-width": isStrat ? "1.6" : "1.1",
            "stroke-dasharray": isStrat ? "none" : "4 3",
            opacity: isStrat ? "0.95" : "0.68",
          }));
        }
      });

      // Crosshair scrubber
      const idx = Math.max(0, Math.min(dates.length - 1, btState.hoverIdx));
      const hx = xPos(idx);
      svg.append(svgEl("line", { x1: hx.toFixed(1), y1: topY1, x2: hx.toFixed(1), y2: botY2, class: "pl-bt-scrub" }));
      activeDefs.forEach((s) => {
        const nv = s.nav[idx];
        const dv = s.dd[idx];
        if (isNum(nv) && nv > 0) {
          svg.append(svgEl("circle", { cx: hx.toFixed(1), cy: yNav(nv).toFixed(1), r: s.key === "strategy" ? "4.5" : "3.2", fill: s.color, stroke: "var(--bg, #10161a)", "stroke-width": "1.2" }));
        }
        if (isNum(dv)) {
          svg.append(svgEl("circle", { cx: hx.toFixed(1), cy: yDd(dv).toFixed(1), r: s.key === "strategy" ? "3.8" : "2.6", fill: s.color, stroke: "var(--bg, #10161a)", "stroke-width": "1.2" }));
        }
      });
    }

    function scrubFromClientX(clientX) {
      const rect = svg.getBoundingClientRect();
      const viewWidth = plotBounds.left + plotBounds.w + plotBounds.right;
      const svgX = ((clientX - rect.left) / Math.max(1, rect.width)) * viewWidth;
      const ratio = (svgX - plotBounds.left) / Math.max(1, plotBounds.w);
      const nextIdx = Math.max(0, Math.min(dates.length - 1, Math.round(ratio * (dates.length - 1))));
      if (nextIdx !== btState.hoverIdx) {
        btState.hoverIdx = nextIdx;
        drawBt();
        updateReadout();
      }
    }

    logBtn.addEventListener("click", () => {
      if (btState.logScale) return;
      btState.logScale = true;
      syncToggles();
      drawBt();
    });
    linBtn.addEventListener("click", () => {
      if (!btState.logScale) return;
      btState.logScale = false;
      syncToggles();
      drawBt();
    });
    svg.addEventListener("pointermove", (ev) => scrubFromClientX(ev.clientX));
    svg.addEventListener("pointerdown", (ev) => scrubFromClientX(ev.clientX));
    svg.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        btState.hoverIdx = Math.max(0, btState.hoverIdx - 1);
        drawBt();
        updateReadout();
      } else if (ev.key === "ArrowRight") {
        ev.preventDefault();
        btState.hoverIdx = Math.min(dates.length - 1, btState.hoverIdx + 1);
        drawBt();
        updateReadout();
      }
    });

    syncToggles();
    updateReadout();
    drawBt();
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => drawBt()).observe(svgWrap);
    } else {
      window.addEventListener("resize", () => drawBt());
    }
  }

  function renderExplorer(root, data) {
    const stocks = data.stocks;
    const params = data.params || {};
    const counts = data.counts || {};
    const currency = data.currency || "EUR";
    const targetN = isNum(params.targetN) ? params.targetN : 12;
    const holdBuffer = isNum(params.holdBuffer) ? params.holdBuffer : 50;
    const buyCount = isNum(counts.buyZone) ? counts.buyZone : stocks.filter((s) => s.zone === "BUY_TOP_N").length;
    const holdCount = isNum(counts.holdBuffer) ? counts.holdBuffer : stocks.filter((s) => s.zone === "HOLD_BUFFER").length;
    const totalCount = isNum(counts.total) ? counts.total : stocks.length;

    const state = {
      lens: "clenowScore",
      filter: "all",
      query: "",
      limit: 20,
      expandedTable: false,
      selectedTicker: stocks[0]?.ticker || null,
      tableSort: { field: "rank", asc: true },
    };

    root.replaceChildren();

    // 1. Summary banner + 4 KPI cards
    const summaryBand = el("div", "si-summary-band pl-summary-band");
    const banner = el("div", "macro-weather-banner si-takeaway-banner");
    banner.dataset.tone = "good";
    banner.append(
      el("span", "macro-weather-badge", "Clenow 12–1"),
      el("p", "macro-weather-text", buildTakeawayText(data))
    );

    const kpiGrid = el("div", "pl-kpi-grid");
    const addKpi = (label, value, meta) => {
      const card = el("article", "si-kpi-card");
      card.append(el("span", "si-kpi-label", label), el("strong", "si-kpi-val", value), el("small", "si-kpi-meta", meta));
      kpiGrid.append(card);
    };
    const buyCutoff = stocks.find((s) => s.rank === targetN);
    const btSum = data.backtest?.summary;
    addKpi(
      `Buy zone (Top ${targetN})`,
      `${buyCount} stocks`,
      buyCutoff ? `Cutoff score ${fmtNum(buyCutoff.clenowScore, 2)} (${buyCutoff.ticker})` : "Active target sleeve"
    );
    addKpi(
      `Hold buffer (${targetN + 1}–${holdBuffer})`,
      `${holdCount} stocks`,
      "Retained without taxable trim"
    );
    addKpi(
      "After-tax liq. CAGR",
      btSum && isNum(btSum.aftertaxLiqCagrPct) ? `${btSum.aftertaxLiqCagrPct.toFixed(1)}%` : "—",
      btSum && isNum(btSum.dailyMaxDdPct) ? `Max DD ${btSum.dailyMaxDdPct.toFixed(1)}% · survivorship caveat` : "Backtest unavailable"
    );
    addKpi(
      "Latest snapshot",
      fmtDate(data.asOf),
      `${totalCount} public US equities (${currency})`
    );
    summaryBand.append(banner, kpiGrid);

    // 2. Ranking screener controls
    const controls = el("div", "si-controls");
    const lensRow = el("div", "si-lens-row");
    const lensSwitch = el("div", "vm-switch si-lens-switch");
    lensSwitch.setAttribute("role", "group");
    lensSwitch.setAttribute("aria-label", "Ranking metric");
    const lensButtons = Object.values(LENSES).map((lens) => {
      const btn = el("button", "", lens.label);
      btn.type = "button";
      btn.dataset.lens = lens.key;
      btn.setAttribute("aria-pressed", String(lens.key === state.lens));
      btn.addEventListener("click", () => {
        if (state.lens === lens.key) return;
        state.lens = lens.key;
        state.tableSort = lens.key === "clenowScore" ? { field: "rank", asc: true } : { field: lens.key, asc: false };
        update();
      });
      lensSwitch.append(btn);
      return btn;
    });

    const limitSwitch = el("div", "vm-switch si-limit-switch");
    limitSwitch.setAttribute("role", "group");
    limitSwitch.setAttribute("aria-label", "Chart bar count");
    const limitButtons = [12, 20, 50].map((lim) => {
      const btn = el("button", "", `Top ${lim}`);
      btn.type = "button";
      btn.dataset.limit = String(lim);
      btn.setAttribute("aria-pressed", String(lim === state.limit));
      btn.addEventListener("click", () => {
        if (state.limit === lim) return;
        state.limit = lim;
        update();
      });
      limitSwitch.append(btn);
      return btn;
    });
    lensRow.append(lensSwitch, limitSwitch);

    const lensDesc = el("p", "si-lens-desc", LENSES[state.lens].axisLabel);

    const filterRow = el("div", "si-filter-row");
    const filterGroup = el("div", "si-filter-chips");
    filterGroup.setAttribute("role", "group");
    filterGroup.setAttribute("aria-label", "Zone and quality filters");
    const filterDefs = [
      { key: "all", label: `All (${totalCount})` },
      { key: "buy", label: `Buy Top ${targetN}` },
      { key: "hold", label: `Hold Buffer (${targetN + 1}–${holdBuffer})` },
      { key: "pullback", label: "Pullback in Top 50 (1M < 0)" },
      { key: "smooth", label: "Smooth (R² ≥ 0.80)" },
    ];
    const filterButtons = filterDefs.map((f) => {
      const btn = el("button", "preset-btn si-chip", f.label);
      btn.type = "button";
      btn.dataset.filter = f.key;
      btn.setAttribute("aria-pressed", String(f.key === state.filter));
      btn.addEventListener("click", () => {
        state.filter = f.key;
        update();
      });
      filterGroup.append(btn);
      return btn;
    });

    const searchWrap = el("div", "si-search-wrap pl-search-wrap");
    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.id = "pl-clenow-search";
    searchInput.placeholder = `Search ticker across all ${totalCount} stocks…`;
    searchInput.setAttribute("aria-label", "Search Clenow 12-1 stocks by ticker");
    const clearSearchBtn = el("button", "dossier-clear-btn pl-clear-btn", "Clear");
    clearSearchBtn.type = "button";
    clearSearchBtn.hidden = true;
    searchInput.addEventListener("input", () => {
      state.query = searchInput.value.trim();
      clearSearchBtn.hidden = !state.query;
      update();
    });
    clearSearchBtn.addEventListener("click", () => {
      searchInput.value = "";
      state.query = "";
      clearSearchBtn.hidden = true;
      update();
      searchInput.focus();
    });
    searchWrap.append(searchInput, clearSearchBtn);

    filterRow.append(filterGroup, searchWrap);
    controls.append(lensRow, lensDesc, filterRow);

    // 3. Split Chart + Sticky Detail Sidebar
    const readout = el("div", "chart-readout si-readout");
    readout.setAttribute("aria-live", "polite");

    const layout = el("div", "si-layout");
    const chartCol = el("div", "si-chart-col");
    const legend = el("div", "si-chart-legend");
    legend.innerHTML =
      `<span><i class="pl-swatch pl-swatch--buy"></i>Buy Top ${targetN}</span>` +
      `<span><i class="pl-swatch pl-swatch--hold"></i>Hold buffer (${targetN + 1}–${holdBuffer})</span>` +
      `<span><i class="pl-swatch pl-swatch--exit"></i>Below buffer</span>` +
      '<span class="si-legend-hint">Click any bar to inspect details</span>';
    const chartBox = el("div", "vm-chart si-chart-box");
    const svg = svgEl("svg", { role: "img", "aria-label": "Clenow 12-1 momentum horizontal bar chart" });
    chartBox.append(svg);
    chartCol.append(legend, chartBox);

    const detailCol = el("aside", "si-detail");
    detailCol.setAttribute("aria-label", "Selected stock Clenow breakdown");
    layout.append(chartCol, detailCol);

    // 4. Full-universe sortable table
    const tableSection = el("div", "si-table-section");
    const tableHeadRow = el("div", "si-table-header");
    const tableTitle = el("h3", "si-table-title", "Full Clenow 12–1 ranking");
    const tableMeta = el("div", "pl-table-meta");
    const tableCount = el("span", "si-table-count");
    const expandBtn = el("button", "ieg-expand-btn");
    expandBtn.type = "button";
    expandBtn.addEventListener("click", () => {
      state.expandedTable = !state.expandedTable;
      renderTable(currentFiltered);
    });
    tableMeta.append(tableCount, expandBtn);
    tableHeadRow.append(tableTitle, tableMeta);

    const tableWrap = el("div", "table-container si-table-wrap");
    const table = document.createElement("table");
    table.id = "pl-clenow-table";
    const thead = document.createElement("thead");
    const headerTr = document.createElement("tr");
    const cols = [
      { key: "rank", label: "#" },
      { key: "ticker", label: "Ticker" },
      { key: "zone", label: "Zone" },
      { key: "clenowScore", label: "Clenow score" },
      { key: "annSlopePct", label: "Slope" },
      { key: "rSquared", label: "R²" },
      { key: "mom12_1Pct", label: "12–1M" },
      { key: "ret1mPct", label: "1M" },
      { key: "annVolPct", label: "Ann. vol" },
      { key: "signals", label: "Risk signals", sortable: false },
    ];
    const thEls = cols.map((col) => {
      const th = document.createElement("th");
      th.textContent = col.label;
      if (col.sortable !== false) {
        th.classList.add("sortable");
        th.dataset.col = col.key;
        th.addEventListener("click", () => {
          if (state.tableSort.field === col.key) {
            state.tableSort.asc = !state.tableSort.asc;
          } else {
            state.tableSort.field = col.key;
            state.tableSort.asc = col.key === "rank" || col.key === "ticker" || col.key === "zone";
          }
          renderTable(currentFiltered);
        });
      }
      headerTr.append(th);
      return th;
    });
    thead.append(headerTr);
    const tbody = document.createElement("tbody");
    table.append(thead, tbody);
    tableWrap.append(table);
    tableSection.append(tableHeadRow, tableWrap);

    root.append(summaryBand, controls, readout, layout, tableSection);

    // 5. Interactive Backtest Module
    if (data.backtest) {
      mountBacktestModule(root, data.backtest, currency, params);
    }

    let currentFiltered = [];

    function getFiltered() {
      const q = normKey(state.query);
      const qAlt = altKey(q);
      let list = [...stocks];
      if (state.filter === "buy") list = list.filter((s) => s.zone === "BUY_TOP_N");
      else if (state.filter === "hold") list = list.filter((s) => s.zone === "HOLD_BUFFER");
      else if (state.filter === "pullback") list = list.filter((s) => s.rank <= holdBuffer && isNum(s.ret1mPct) && s.ret1mPct < 0);
      else if (state.filter === "smooth") list = list.filter((s) => isNum(s.rSquared) && s.rSquared >= 0.8);

      if (q) {
        list = list.filter((s) => s.ticker.includes(q) || altKey(s.ticker).includes(qAlt));
      }

      const lens = LENSES[state.lens];
      if (state.lens === "clenowScore") {
        list.sort((a, b) => a.rank - b.rank);
      } else {
        list.sort((a, b) => {
          const av = a[lens.field];
          const bv = b[lens.field];
          if (!isNum(av) && !isNum(bv)) return a.rank - b.rank;
          if (!isNum(av)) return 1;
          if (!isNum(bv)) return -1;
          return bv - av || a.rank - b.rank;
        });
      }
      return list;
    }

    function updateReadout(stock) {
      readout.replaceChildren();
      if (!stock) {
        readout.textContent = "No matching stocks. Clear search or switch filters.";
        return;
      }
      const z = fmtZone(stock.zone);
      readout.append(
        el("strong", "", stock.ticker),
        document.createTextNode(
          ` · #${stock.rank}/${totalCount} (${z.label}) · Score ${fmtNum(stock.clenowScore, 2)} · R² ${fmtNum(stock.rSquared, 2)} · 12–1M ${fmtPct(stock.mom12_1Pct)} · 1M ${fmtPct(stock.ret1mPct)}`
        )
      );
    }

    function renderDetail(stock) {
      detailCol.replaceChildren();
      if (!stock) {
        detailCol.append(el("p", "si-empty-note", "Select a stock bar or table row to inspect its Clenow trend profile."));
        return;
      }
      const z = fmtZone(stock.zone);
      const head = el("div", "si-detail-head");
      const titleRow = el("div", "si-detail-title-row");
      titleRow.append(el("h3", "", stock.ticker));
      const badge = el("span", `pl-zone-badge pl-zone-badge--${z.tone}`, z.label);
      titleRow.append(badge);
      head.append(titleRow);
      head.append(el("p", "si-detail-company", `Rank #${stock.rank} of ${totalCount} public US equities`));

      const ranks = el("div", "si-detail-ranks");
      const addBox = (lbl, val, sub, active) => {
        const box = el("div", `si-rank-box${active ? " is-active" : ""}`);
        box.append(el("span", "", lbl), el("strong", "", val), el("small", "", sub));
        ranks.append(box);
      };
      addBox("Clenow score", fmtNum(stock.clenowScore, 2), `Rank #${stock.rank}`, state.lens === "clenowScore");
      addBox("Trend R²", fmtNum(stock.rSquared, 2), isNum(stock.rSquared) && stock.rSquared >= 0.8 ? "Smooth trend" : "Choppy trend", state.lens === "rSquared");
      addBox("12–1M ret", fmtPct(stock.mom12_1Pct, true, 0), `1M skip ${fmtPct(stock.ret1mPct, true, 0)}`, state.lens === "mom12_1Pct" || state.lens === "ret1mPct");

      const ruleNote = el("div", "si-detail-activity");
      if (stock.zone === "BUY_TOP_N") {
        ruleNote.dataset.tone = "good";
        ruleNote.textContent = `Inside Top-${targetN} buy zone: eligible to fill open portfolio slots (max ${isNum(params.maxWeightCapPct) ? `${params.maxWeightCapPct.toFixed(0)}%` : "16%"} soft cap).`;
      } else if (stock.zone === "HOLD_BUFFER") {
        ruleNote.dataset.tone = "neutral";
        ruleNote.textContent = `Inside Top-${holdBuffer} hold buffer: existing holdings stay invested without triggering taxable turnover.`;
      } else {
        ruleNote.dataset.tone = "bad";
        ruleNote.textContent = `Outside Top-${holdBuffer} buffer: not targeted for new buys; exiting holdings rotate out at rebalance.`;
      }

      const actions = el("div", "si-detail-actions");
      const sigLink = el("a", "si-action-primary", "Portfolio risk signals →");
      sigLink.href = safeSignalsUrl(stock.signalsUrl, stock.ticker);
      const fundLink = el("a", "si-action-secondary", "Fundamentals →");
      fundLink.href = safeDetailsUrl(stock.detailsUrl, stock.ticker);
      actions.append(sigLink, fundLink);

      const dl = document.createElement("dl");
      dl.className = "pl-detail-dl";
      [
        ["Annualized log slope", fmtPct(stock.annSlopePct, true, 1)],
        ["Skipped 1M return", fmtPct(stock.ret1mPct, true, 1)],
        ["Annualized volatility", fmtPct(stock.annVolPct, false, 1)],
        [`Last price (${currency})`, isNum(stock.lastPrice) ? stock.lastPrice.toFixed(2) : "—"],
        ["Price date", fmtDate(stock.endDate)],
      ].forEach(([k, v]) => {
        const wrap = document.createElement("div");
        wrap.append(el("dt", "", k), el("dd", "", v));
        dl.append(wrap);
      });

      detailCol.append(head, ranks, ruleNote, actions, dl);
    }

    function drawChart(list) {
      const lens = LENSES[state.lens];
      const shown = list.slice(0, state.limit);
      const width = chartBox.clientWidth || 720;
      const narrow = width < 480;
      const rowH = 29;
      const topPad = 24;
      const bottomPad = 34;
      const leftPad = narrow ? 58 : 70;
      const rightPad = narrow ? 62 : 96;

      if (!shown.length) {
        svg.setAttribute("viewBox", `0 0 ${width} 140`);
        svg.replaceChildren(
          svgEl("text", { x: width / 2, y: 74, "text-anchor": "middle", class: "vm-axis-title" }, "No stocks match this filter.")
        );
        return;
      }

      const height = topPad + shown.length * rowH + bottomPad;
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      svg.replaceChildren();

      const vals = shown.map((s) => (isNum(s[lens.field]) ? s[lens.field] : 0));
      const minVal = Math.min(0, ...vals);
      const maxVal = Math.max(0.01, ...vals);
      const span = Math.max(1e-6, maxVal - minVal);
      const plotW = Math.max(100, width - leftPad - rightPad);
      const xPos = (v) => leftPad + ((v - minVal) / span) * plotW;
      const zeroX = xPos(0);

      svg.append(svgEl("text", { x: leftPad, y: 14, class: "vm-axis-title" }, lens.axisLabel));

      const bottomY = topPad + shown.length * rowH;
      for (let i = 0; i <= 4; i += 1) {
        const tv = minVal + (span * i) / 4;
        const px = xPos(tv);
        svg.append(
          svgEl("line", { x1: px.toFixed(1), y1: topPad, x2: px.toFixed(1), y2: bottomY, class: Math.abs(tv) < 1e-6 ? "chart-axis-spine" : "vm-grid" }),
          svgEl("text", { x: px.toFixed(1), y: bottomY + 18, "text-anchor": "middle", class: "vm-axis-label" }, lens.key === "rSquared" || lens.key === "clenowScore" ? tv.toFixed(1) : `${Math.round(tv)}%`)
        );
      }
      if (minVal < 0) {
        svg.append(svgEl("line", { x1: zeroX.toFixed(1), y1: topPad, x2: zeroX.toFixed(1), y2: bottomY, class: "chart-axis-spine" }));
      }
      svg.append(svgEl("line", { x1: leftPad, y1: bottomY, x2: leftPad + plotW, y2: bottomY, class: "chart-axis-spine" }));

      const showBuyLine =
        state.lens === "clenowScore" &&
        state.filter === "all" &&
        !state.query &&
        shown.length > targetN &&
        shown[targetN - 1]?.rank === targetN;

      shown.forEach((stock, idx) => {
        const y = topPad + idx * rowH;
        const rawVal = stock[lens.field];
        const v = isNum(rawVal) ? rawVal : 0;
        const x1 = Math.min(zeroX, xPos(v));
        const x2 = Math.max(zeroX, xPos(v));
        const barW = Math.max(2.5, x2 - x1);
        const z = fmtZone(stock.zone);
        const isSelected = stock.ticker === state.selectedTicker;

        const g = svgEl("g", {
          class: `si-bar-row${isSelected ? " is-selected" : ""}`,
          tabindex: "0",
          role: "button",
          "aria-label": `${stock.ticker}: rank #${stock.rank}, ${lens.label} ${lens.fmt(rawVal)}, ${z.label}`,
        });

        g.append(svgEl("rect", { x: 0, y: y + 1, width, height: rowH - 2, rx: 4, class: "si-row-hit" }));
        g.append(svgEl("text", { x: leftPad - 8, y: y + rowH * 0.66, "text-anchor": "end", class: "si-bar-ticker" }, stock.ticker));
        g.append(svgEl("rect", { x: x1.toFixed(1), y: y + 5, width: barW.toFixed(1), height: rowH - 10, rx: 3, class: `si-bar pl-bar--${z.tone}` }));

        const valLabel = narrow ? lens.fmt(rawVal) : `${lens.fmt(rawVal)} · #${stock.rank}`;
        const lblX = v >= 0 ? Math.min(width - rightPad + 6, x2 + 6) : Math.max(leftPad + 4, zeroX + 6);
        g.append(svgEl("text", { x: lblX.toFixed(1), y: y + rowH * 0.66, class: "si-bar-val" }, valLabel));

        const selectThis = () => {
          state.selectedTicker = stock.ticker;
          updateReadout(stock);
          renderDetail(stock);
          svg.querySelectorAll(".si-bar-row").forEach((r) => r.classList.remove("is-selected"));
          g.classList.add("is-selected");
          tbody.querySelectorAll("tr").forEach((tr) => tr.classList.toggle("is-selected", tr.dataset.ticker === stock.ticker));
        };
        g.addEventListener("mouseenter", () => updateReadout(stock));
        g.addEventListener("click", selectThis);
        g.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            selectThis();
          }
        });
        svg.append(g);

        if (showBuyLine && idx === targetN - 1) {
          const ly = y + rowH;
          svg.append(
            svgEl("line", { x1: leftPad, y1: ly, x2: width - 8, y2: ly, class: "pl-cutoff-line" }),
            svgEl("text", { x: width - 10, y: ly - 4, "text-anchor": "end", class: "pl-cutoff-label" }, `Top ${targetN} buy cutoff`)
          );
        }
      });
    }

    function renderTable(list) {
      const sortField = state.tableSort.field;
      const dir = state.tableSort.asc ? 1 : -1;

      thEls.forEach((th) => {
        if (!th.dataset.col) return;
        if (th.dataset.col === sortField) {
          th.dataset.sort = state.tableSort.asc ? "asc" : "desc";
          th.setAttribute("aria-sort", state.tableSort.asc ? "ascending" : "descending");
        } else {
          delete th.dataset.sort;
          th.setAttribute("aria-sort", "none");
        }
      });

      const sorted = [...list].sort((a, b) => {
        const av = a[sortField];
        const bv = b[sortField];
        if (typeof av === "string" || typeof bv === "string") {
          return dir * String(av || "").localeCompare(String(bv || "")) || a.rank - b.rank;
        }
        const aOk = isNum(av);
        const bOk = isNum(bv);
        if (!aOk && !bOk) return a.rank - b.rank;
        if (!aOk) return 1;
        if (!bOk) return -1;
        return dir * (av - bv) || a.rank - b.rank;
      });

      const autoExpand = state.expandedTable || Boolean(state.query) || state.filter !== "all" || sorted.length <= TABLE_DEFAULT_LIMIT;
      const visible = autoExpand ? sorted : sorted.slice(0, TABLE_DEFAULT_LIMIT);
      tableCount.textContent = `Showing ${visible.length} of ${sorted.length} stocks`;
      expandBtn.hidden = Boolean(state.query) || state.filter !== "all" || sorted.length <= TABLE_DEFAULT_LIMIT;
      expandBtn.textContent = state.expandedTable ? `Show top ${TABLE_DEFAULT_LIMIT}` : `Show all ${sorted.length}`;

      tbody.replaceChildren();
      if (!visible.length) {
        const tr = document.createElement("tr");
        const td = el("td", "", "No stocks match the current filter.");
        td.colSpan = cols.length;
        tr.append(td);
        tbody.append(tr);
        return;
      }

      const frag = document.createDocumentFragment();
      visible.forEach((stock) => {
        const tr = document.createElement("tr");
        tr.dataset.ticker = stock.ticker;
        if (stock.ticker === state.selectedTicker) tr.classList.add("is-selected");

        const z = fmtZone(stock.zone);
        const rankTd = el("td", "si-td-num", `#${stock.rank}`);
        const stockTd = el("td", "si-td-stock");
        const link = el("a", "si-ticker-link", stock.ticker);
        link.href = safeDetailsUrl(stock.detailsUrl, stock.ticker);
        stockTd.append(link);

        const zoneTd = document.createElement("td");
        zoneTd.append(el("span", `pl-zone-badge pl-zone-badge--${z.tone}`, z.short));

        const ret1mCls = isNum(stock.ret1mPct) ? (stock.ret1mPct >= 0 ? "si-td-num pl-pos" : "si-td-num pl-neg") : "si-td-num";
        const momCls = isNum(stock.mom12_1Pct) ? (stock.mom12_1Pct >= 0 ? "si-td-num pl-pos" : "si-td-num pl-neg") : "si-td-num";

        const sigTd = document.createElement("td");
        const sigLink = el("a", "rank-signals-link", "Signals →");
        sigLink.href = safeSignalsUrl(stock.signalsUrl, stock.ticker);
        sigTd.append(sigLink);

        tr.append(
          rankTd,
          stockTd,
          zoneTd,
          el("td", "si-td-num", fmtNum(stock.clenowScore, 2)),
          el("td", "si-td-num", fmtPct(stock.annSlopePct, true, 0)),
          el("td", "si-td-num", fmtNum(stock.rSquared, 2)),
          el("td", momCls, fmtPct(stock.mom12_1Pct, true, 1)),
          el("td", ret1mCls, fmtPct(stock.ret1mPct, true, 1)),
          el("td", "si-td-num", fmtPct(stock.annVolPct, false, 1)),
          sigTd
        );

        tr.addEventListener("click", (ev) => {
          if (ev.target.closest("a, button")) return;
          state.selectedTicker = stock.ticker;
          updateReadout(stock);
          renderDetail(stock);
          drawChart(currentFiltered);
          tbody.querySelectorAll("tr").forEach((r) => r.classList.toggle("is-selected", r === tr));
        });
        frag.append(tr);
      });
      tbody.append(frag);
    }

    function update() {
      lensButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lens === state.lens)));
      limitButtons.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.limit) === state.limit)));
      filterButtons.forEach((b) => {
        const active = b.dataset.filter === state.filter;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      lensDesc.textContent = LENSES[state.lens].axisLabel;

      currentFiltered = getFiltered();
      if (!currentFiltered.some((s) => s.ticker === state.selectedTicker)) {
        state.selectedTicker = currentFiltered[0]?.ticker || null;
      }
      const selected = currentFiltered.find((s) => s.ticker === state.selectedTicker) || null;
      updateReadout(selected);
      renderDetail(selected);
      drawChart(currentFiltered);
      renderTable(currentFiltered);
    }

    // Apply ?ticker=<SYM> deep-link if present
    const requested = readRequestedTicker();
    if (requested) {
      const reqKey = normKey(requested);
      const reqAlt = altKey(requested);
      const match = stocks.find((s) => s.ticker === reqKey || altKey(s.ticker) === reqAlt);
      if (match) {
        state.selectedTicker = match.ticker;
        if (match.rank > 50) {
          state.query = match.ticker;
          searchInput.value = match.ticker;
          clearSearchBtn.hidden = false;
        } else if (match.rank > state.limit) {
          state.limit = 50;
        }
      }
    }

    update();
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => drawChart(currentFiltered)).observe(chartBox);
    } else {
      window.addEventListener("resize", () => drawChart(currentFiltered));
    }
  }

  async function initClenowExplorer() {
    const appRoot = document.getElementById("pl-clenow-app");
    const staticGallery = document.getElementById("pl-clenow");
    const legacyDetails = document.getElementById("pl-clenow-legacy");
    if (!appRoot) return;

    try {
      const resp = await fetch(DATA_URL, { cache: "no-cache" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = validatePayload(await resp.json());
      renderExplorer(appRoot, data);
      if (staticGallery && legacyDetails) {
        legacyDetails.append(staticGallery);
        legacyDetails.hidden = false;
      }
    } catch (_err) {
      appRoot.replaceChildren();
      appRoot.hidden = true;
      if (staticGallery) staticGallery.hidden = false;
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const lb = document.getElementById("lightbox");
    const lbImg = document.getElementById("lightbox-img");
    const lbCaption = document.getElementById("lightbox-caption");
    const lbClose = lb?.querySelector(".lightbox-close");

    function openLightbox(src, caption) {
      if (!lb || !lbImg) return;
      lbImg.src = src;
      lbImg.alt = caption || "Enlarged chart";
      if (lbCaption) lbCaption.textContent = caption || "";
      lb.classList.add("open");
      lb.setAttribute("aria-hidden", "false");
    }

    function closeLightbox() {
      if (!lb || !lbImg) return;
      lb.classList.remove("open");
      lb.setAttribute("aria-hidden", "true");
      lbImg.src = "";
      lbImg.alt = "";
      if (lbCaption) lbCaption.textContent = "";
    }

    function triggerFromImage(img) {
      if (!img || !img.closest(".image-card")) return;
      const caption =
        img.dataset.caption ||
        img.closest("figure")?.querySelector("h3, figcaption")?.textContent?.trim() ||
        img.alt ||
        "";
      openLightbox(img.src, caption);
    }

    if (lb) {
      lbClose?.addEventListener("click", closeLightbox);
      lb.addEventListener("click", (event) => {
        if (event.target === lb) closeLightbox();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && lb.classList.contains("open")) closeLightbox();
      });

      document.querySelector("main")?.addEventListener("click", (event) => {
        const img = event.target.closest(".image-card img");
        if (img) triggerFromImage(img);
      });

      document.querySelector("main")?.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const img = event.target.closest(".image-card img");
        if (!img) return;
        event.preventDefault();
        triggerFromImage(img);
      });
    }

    const scrollTopBtn = document.querySelector(".scroll-to-top");
    if (scrollTopBtn) {
      const toggleScrollBtn = () => {
        scrollTopBtn.classList.toggle("visible", window.scrollY > 400);
      };
      window.addEventListener("scroll", toggleScrollBtn, { passive: true });
      toggleScrollBtn();
      scrollTopBtn.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    initClenowExplorer();
  });
})();
