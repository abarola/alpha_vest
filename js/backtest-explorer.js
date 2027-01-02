(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const DATA_URL = "data/backtest_offsets.json";
  const ROOT_ID = "bt-explorer-root";

  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

  function fmtPct(v, decimals = 1, signed = false) {
    const n = num(v);
    if (n === null) return "—";
    const pct = n * 100;
    const abs = Math.abs(pct);
    const body = `${abs.toFixed(decimals)}%`;
    if (pct < -1e-9) return `−${body}`;
    if (signed && pct > 1e-9) return `+${body}`;
    return body;
  }

  function fmtPp(v, decimals = 1) {
    const n = num(v);
    if (n === null) return "—";
    const pp = n * 100;
    const abs = Math.abs(pp).toFixed(decimals);
    if (pp > 1e-9) return `+${abs} pp`;
    if (pp < -1e-9) return `−${abs} pp`;
    return `0.0 pp`;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (attrs[k] !== null && attrs[k] !== undefined) {
          node.setAttribute(k, String(attrs[k]));
        }
      });
    }
    return node;
  }

  function buildPath(pts, xOf, yOf) {
    let d = "";
    let penDown = false;
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      if (!p || p.y === null || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        penDown = false;
        continue;
      }
      const cmd = penDown ? "L" : "M";
      d += `${cmd}${xOf(p.x).toFixed(1)},${yOf(p.y).toFixed(1)}`;
      penDown = true;
    }
    return d;
  }

  function buildBandPath(upperPts, lowerPts, xOf, yOf) {
    const up = upperPts.filter((p) => p && p.y !== null && Number.isFinite(p.x) && Number.isFinite(p.y));
    const lo = lowerPts.filter((p) => p && p.y !== null && Number.isFinite(p.x) && Number.isFinite(p.y));
    if (up.length < 2 || lo.length < 2) return "";
    let d = `M${xOf(up[0].x).toFixed(1)},${yOf(up[0].y).toFixed(1)}`;
    for (let i = 1; i < up.length; i += 1) {
      d += `L${xOf(up[i].x).toFixed(1)},${yOf(up[i].y).toFixed(1)}`;
    }
    for (let i = lo.length - 1; i >= 0; i -= 1) {
      d += `L${xOf(lo[i].x).toFixed(1)},${yOf(lo[i].y).toFixed(1)}`;
    }
    return `${d}Z`;
  }

  function pickNiceTicks(minV, maxV, targetCount) {
    if (!Number.isFinite(minV) || !Number.isFinite(maxV) || maxV <= minV) {
      return [0];
    }
    const span = maxV - minV;
    const rawStep = span / Math.max(2, targetCount);
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    let step = mag;
    if (norm > 5) step = 10 * mag;
    else if (norm > 2) step = 5 * mag;
    else if (norm > 1) step = 2 * mag;
    const start = Math.ceil(minV / step) * step;
    const ticks = [];
    for (let v = start; v <= maxV + step * 1e-6; v += step) {
      ticks.push(Math.abs(v) < 1e-10 ? 0 : v);
    }
    return ticks;
  }

  function initExplorer(root, data) {
    if (!root || !data || data.schemaVersion !== 1 || !Array.isArray(data.offsets) || !data.offsets.length) {
      return null;
    }

    const state = {
      calendar: "all", // "all" or numeric offset 1..8
      metric: "cum", // "cum" or "excess"
      horizon: 50, // 50, 150, or Infinity
      series: {
        elo: true,
        topsis: true,
        ens: true,
        base: true,
      },
      cursorRank: 10,
    };

    const wrap = el("div", "bt-explorer");

    // 1. Headline KPI Strip
    const kpiGrid = el("div", "bt-kpi-grid");
    const h10 = data.headline && data.headline.rank10;
    const h20 = data.headline && data.headline.rank20;
    const kpis = [
      {
        label: "Top-10 Elo Median",
        val: h10 ? fmtPct(h10.eloMed, 1) : "—",
        cls: "is-accent",
        meta: h10
          ? `${fmtPp(h10.eloSpread)} vs base · ${h10.eloWins}/${h10.nOffsets} offsets beat`
          : "Rank threshold 10",
      },
      {
        label: "Top-10 Ensemble Median",
        val: h10 ? fmtPct(h10.ensMed, 1) : "—",
        cls: h10 && num(h10.ensSpread) !== null && h10.ensSpread > 0 ? "is-good" : "",
        meta: h10
          ? `${fmtPp(h10.ensSpread)} vs base · ${h10.ensWins}/${h10.nOffsets} offsets beat`
          : "Combined Elo + TOPSIS",
      },
      {
        label: "Top-20 Elo Median",
        val: h20 ? fmtPct(h20.eloMed, 1) : "—",
        cls: h20 && num(h20.eloSpread) !== null && h20.eloSpread > 0 ? "is-good" : "",
        meta: h20
          ? `${fmtPp(h20.eloSpread)} vs base · ${h20.eloWins}/${h20.nOffsets} offsets beat`
          : "Matches live sizing",
      },
      {
        label: "Rebalance Calendars",
        val: `${data.offsetCount} offsets`,
        cls: "",
        meta: data.asOf
          ? `As of ${data.asOf} · Ranks 1–${data.maxUniverse || "—"}`
          : `Ranks 1–${data.maxUniverse || "—"}`,
      },
    ];
    kpis.forEach((k) => {
      const card = el("article", "bt-kpi-card");
      card.append(
        el("span", "bt-kpi-label", k.label),
        el("strong", `bt-kpi-val ${k.cls}`.trim(), k.val),
        el("span", "bt-kpi-meta", k.meta)
      );
      kpiGrid.append(card);
    });

    // 2. Accessible Toolbar (role="toolbar", aria-pressed toggles)
    const toolbar = el("div", "bt-toolbar");
    toolbar.setAttribute("role", "toolbar");
    toolbar.setAttribute("aria-label", "Backtest explorer controls");
    toolbar.setAttribute("aria-controls", "bt-chart-card");

    const calGroup = el("div", "bt-control-group");
    calGroup.setAttribute("role", "group");
    calGroup.setAttribute("aria-label", "Rebalance calendar");
    calGroup.append(el("span", "bt-group-label", "Offset"));

    const calButtons = [];
    const makeCalBtn = (label, value) => {
      const btn = el("button", "bt-btn", label);
      btn.type = "button";
      btn.dataset.cal = String(value);
      btn.setAttribute("aria-pressed", String(state.calendar === value));
      btn.addEventListener("click", () => {
        state.calendar = value;
        syncControls();
        renderChart();
        renderTableSelection();
      });
      calButtons.push(btn);
      return btn;
    };
    calGroup.append(makeCalBtn("All 8", "all"));
    data.offsets.forEach((o) => {
      calGroup.append(makeCalBtn(String(o.offset), o.offset));
    });

    const sep1 = el("span", "bt-sep");
    sep1.setAttribute("role", "separator");
    sep1.setAttribute("aria-orientation", "vertical");

    const metricGroup = el("div", "bt-control-group");
    metricGroup.setAttribute("role", "group");
    metricGroup.setAttribute("aria-label", "Metric display");
    const metricButtons = [];
    [
      ["cum", "Cumulative %"],
      ["excess", "Excess pp"],
    ].forEach(([val, lbl]) => {
      const btn = el("button", "bt-btn", lbl);
      btn.type = "button";
      btn.dataset.metric = val;
      btn.setAttribute("aria-pressed", String(state.metric === val));
      btn.addEventListener("click", () => {
        state.metric = val;
        syncControls();
        renderChart();
      });
      metricButtons.push(btn);
      metricGroup.append(btn);
    });

    const sep2 = el("span", "bt-sep");
    sep2.setAttribute("role", "separator");
    sep2.setAttribute("aria-orientation", "vertical");

    const horizonGroup = el("div", "bt-control-group");
    horizonGroup.setAttribute("role", "group");
    horizonGroup.setAttribute("aria-label", "Rank horizon");
    const horizonButtons = [];
    [
      [50, "Top 50"],
      [150, "Top 150"],
      [Infinity, "Full"],
    ].forEach(([val, lbl]) => {
      const btn = el("button", "bt-btn", lbl);
      btn.type = "button";
      btn.dataset.horizon = val === Infinity ? "all" : String(val);
      btn.setAttribute("aria-pressed", String(state.horizon === val));
      btn.addEventListener("click", () => {
        state.horizon = val;
        if (val !== Infinity && state.cursorRank > val) {
          state.cursorRank = val;
        }
        syncControls();
        renderChart();
      });
      horizonButtons.push(btn);
      horizonGroup.append(btn);
    });

    const sep3 = el("span", "bt-sep");
    sep3.setAttribute("role", "separator");
    sep3.setAttribute("aria-orientation", "vertical");

    const seriesGroup = el("div", "bt-control-group");
    seriesGroup.setAttribute("role", "group");
    seriesGroup.setAttribute("aria-label", "Series visibility");
    const seriesButtons = [];
    [
      ["elo", "Elo", "bt-swatch--elo"],
      ["topsis", "TOPSIS", "bt-swatch--topsis"],
      ["ens", "Ensemble", "bt-swatch--ens"],
      ["base", "Baseline", "bt-swatch--base"],
    ].forEach(([key, lbl, swCls]) => {
      const btn = el("button", "bt-btn");
      btn.type = "button";
      btn.dataset.series = key;
      btn.setAttribute("aria-pressed", String(state.series[key]));
      btn.append(el("span", `bt-swatch ${swCls}`), document.createTextNode(lbl));
      btn.addEventListener("click", () => {
        state.series[key] = !state.series[key];
        syncControls();
        renderChart();
      });
      seriesButtons.push(btn);
      seriesGroup.append(btn);
    });

    toolbar.append(calGroup, sep1, metricGroup, sep2, horizonGroup, sep3, seriesGroup);

    // 3. Interactive Chart Card (compatible with Focus-Zoom 'z')
    const chartCard = el("figure", "bt-chart-card chart-card");
    chartCard.id = "bt-chart-card";
    const chartHead = el("div", "bt-chart-head");
    const chartTitle = el("h3", "bt-chart-title", "All 8 Staggered Offsets — Median & IQR Band");
    const chartSub = el("p", "bt-chart-sub", "Hover chart or press ← / → to inspect rank thresholds");
    chartHead.append(chartTitle, chartSub);

    const readout = el("div", "bt-readout");
    readout.setAttribute("aria-live", "polite");

    const svgWrap = el("div", "bt-svg-wrap");
    const svg = svgEl("svg", {
      class: "bt-svg",
      viewBox: "0 0 860 380",
      role: "img",
      tabindex: "0",
      "aria-label": "Elo, TOPSIS, and Ensemble cumulative return by rank threshold",
    });
    svgWrap.append(svg);

    const legend = el("div", "bt-legend");
    [
      ["bt-swatch--elo", "Elo"],
      ["bt-swatch--topsis", "TOPSIS"],
      ["bt-swatch--ens", "Ensemble"],
      ["bt-swatch--base", "Overall Avg Baseline"],
    ].forEach(([sw, lbl]) => {
      const item = el("span", "bt-legend-item");
      item.append(el("span", `bt-swatch ${sw}`), document.createTextNode(lbl));
      legend.append(item);
    });

    chartCard.append(chartHead, readout, svgWrap, legend);

    // 4. Cross-Offset Summary Table
    const tableCard = el("div", "bt-table-card");
    const tableHead = el("div", "bt-table-head");
    tableHead.append(
      el("h3", null, "Cross-Offset Robustness Table"),
      el("span", "bt-table-hint", "Click any row to isolate that calendar in the chart")
    );
    const tableContainer = el("div", "table-container bt-table-wrap");
    tableContainer.tabIndex = 0;
    tableContainer.setAttribute("role", "region");
    tableContainer.setAttribute("aria-label", "Cross-Offset Robustness Table");
    const table = el("table", "bt-summary-table");
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    [
      "Calendar",
      "Elo @5",
      "Elo @10",
      "TOPSIS @10",
      "Ens @10",
      "Elo @20",
      "Baseline",
      "Top-10 Spread",
      "Beat Base?",
    ].forEach((hdr) => {
      const th = document.createElement("th");
      th.setAttribute("scope", "col");
      th.textContent = hdr;
      headRow.append(th);
    });
    thead.append(headRow);
    const tbody = document.createElement("tbody");
    const tableRows = [];

    const makeSummaryRow = (key, label, elo5, elo10, top10, ens10, elo20, base, isMedian, explicitSpread) => {
      const tr = el("tr", `bt-summary-row${isMedian ? " is-median" : ""}`);
      tr.dataset.cal = String(key);
      tr.tabIndex = 0;
      const spread = explicitSpread !== undefined
        ? num(explicitSpread)
        : (num(elo10) !== null && num(base) !== null ? elo10 - base : null);
      const beat = spread !== null ? (spread > 0 ? "Yes" : "No") : "—";
      const cells = [
        { text: fmtPct(elo5, 1), cls: "" },
        { text: fmtPct(elo10, 1), cls: "" },
        { text: fmtPct(top10, 1), cls: "" },
        { text: fmtPct(ens10, 1), cls: "" },
        { text: fmtPct(elo20, 1), cls: "" },
        { text: fmtPct(base, 1), cls: "bt-muted" },
        {
          text: fmtPp(spread, 1),
          cls: spread === null ? "bt-muted" : spread > 0 ? "bt-pos" : "bt-neg",
        },
        {
          text: beat,
          cls: beat === "Yes" ? "bt-pos" : beat === "No" ? "bt-neg" : "bt-muted",
        },
      ];
      const thRow = document.createElement("th");
      thRow.setAttribute("scope", "row");
      thRow.textContent = label;
      tr.append(thRow);
      cells.forEach((c) => {
        const td = el("td", c.cls, c.text);
        tr.append(td);
      });
      const activate = () => {
        state.calendar = key;
        syncControls();
        renderChart();
        renderTableSelection();
      };
      tr.addEventListener("click", activate);
      tr.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          activate();
        }
      });
      tableRows.push(tr);
      return tr;
    };

    data.offsets.forEach((o) => {
      tbody.append(
        makeSummaryRow(
          o.offset,
          `Offset ${o.offset}`,
          o.eloAt5,
          o.eloAt10,
          o.topsisAt10,
          o.ensembleAt10,
          o.eloAt20,
          o.overallAvg,
          false
        )
      );
    });

    const h5 = data.headline && data.headline.rank5;
    tbody.append(
      makeSummaryRow(
        "all",
        `Median (All ${data.offsetCount})`,
        h5 ? h5.eloMed : null,
        h10 ? h10.eloMed : null,
        h10 ? h10.topsisMed : null,
        h10 ? h10.ensMed : null,
        h20 ? h20.eloMed : null,
        h10 ? h10.baseMed : null,
        true,
        h10 ? h10.eloSpread : null
      )
    );
    table.append(thead, tbody);
    tableContainer.append(table);
    const tableShell = el("div", "bt-table-shell");
    tableShell.append(tableContainer);
    const syncTableScrollHint = () => {
      const sw = tableContainer.scrollWidth;
      const cw = tableContainer.clientWidth;
      const sl = tableContainer.scrollLeft || 0;
      if (typeof sw === "number" && typeof cw === "number" && sw - cw - sl > 2) {
        tableShell.dataset.scrollRight = "1";
      } else {
        tableShell.dataset.scrollRight = "0";
      }
    };
    tableContainer.addEventListener("scroll", syncTableScrollHint, { passive: true });
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("resize", syncTableScrollHint, { passive: true });
    }
    tableCard.append(tableHead, tableShell);

    wrap.append(kpiGrid, toolbar, chartCard, tableCard);
    root.replaceChildren(wrap);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(syncTableScrollHint);
    } else {
      syncTableScrollHint();
    }

    // Chart geometry state for pointer/keyboard crosshair
    const PAD = { left: 60, right: 24, top: 24, bottom: 42 };
    const W = 860;
    const H = 380;
    const PW = W - PAD.left - PAD.right;
    const PH = H - PAD.top - PAD.bottom;
    let activePoints = [];
    let currentXOf = (r) => PAD.left;
    let currentYOf = (v) => PAD.top;

    function syncControls() {
      calButtons.forEach((b) => {
        const match = b.dataset.cal === String(state.calendar);
        b.setAttribute("aria-pressed", String(match));
      });
      metricButtons.forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.metric === state.metric));
      });
      horizonButtons.forEach((b) => {
        const hVal = state.horizon === Infinity ? "all" : String(state.horizon);
        b.setAttribute("aria-pressed", String(b.dataset.horizon === hVal));
      });
      seriesButtons.forEach((b) => {
        b.setAttribute("aria-pressed", String(Boolean(state.series[b.dataset.series])));
      });
    }

    function renderTableSelection() {
      tableRows.forEach((tr) => {
        tr.classList.toggle("is-active", tr.dataset.cal === String(state.calendar));
      });
    }

    function getActiveData() {
      const maxR = state.horizon;
      const isExcess = state.metric === "excess";
      const valDiff = (v, b) => {
        const nv = num(v);
        if (nv === null) return null;
        if (!isExcess) return nv;
        const nb = num(b);
        return nb === null ? null : nv - nb;
      };

      if (state.calendar === "all") {
        const pts = (data.aggregate || [])
          .filter((row) => row.r <= maxR)
          .map((row) => ({
            r: row.r,
            elo: isExcess ? num(row.dEloMed) : num(row.eloMed),
            eloP25: isExcess ? num(row.dEloP25) : num(row.eloP25),
            eloP75: isExcess ? num(row.dEloP75) : num(row.eloP75),
            topsis: isExcess ? num(row.dTopsisMed) : num(row.topsisMed),
            topsisP25: isExcess ? num(row.dTopsisP25) : num(row.topsisP25),
            topsisP75: isExcess ? num(row.dTopsisP75) : num(row.topsisP75),
            ens: isExcess ? num(row.dEnsMed) : num(row.ensMed),
            ensP25: isExcess ? num(row.dEnsP25) : num(row.ensP25),
            ensP75: isExcess ? num(row.dEnsP75) : num(row.ensP75),
            base: isExcess ? 0 : num(row.baseMed),
            eloRaw: num(row.eloMed),
            topsisRaw: num(row.topsisMed),
            ensRaw: num(row.ensMed),
            baseRaw: num(row.baseMed),
            dEloMed: num(row.dEloMed),
            wins: row.eloWins,
            nOffsets: row.nOffsets,
          }));
        return { pts, offsetObj: null };
      }

      const offsetObj = data.offsets.find((o) => o.offset === Number(state.calendar)) || data.offsets[0];
      const pts = (offsetObj.points || [])
        .filter((row) => row.r <= maxR)
        .map((row) => ({
          r: row.r,
          elo: valDiff(row.elo, row.base),
          topsis: valDiff(row.topsis, row.base),
          ens: valDiff(row.ens, row.base),
          base: isExcess ? 0 : num(row.base),
          eloRaw: num(row.elo),
          topsisRaw: num(row.topsis),
          ensRaw: num(row.ens),
          baseRaw: num(row.base),
        }));
      return { pts, offsetObj };
    }

    function updateReadout(pt) {
      readout.replaceChildren();
      if (!pt) {
        readout.textContent = "No data points in selected horizon.";
        return;
      }
      const spread = state.calendar === "all" && num(pt.dEloMed) !== null
        ? pt.dEloMed
        : (pt.eloRaw !== null && pt.baseRaw !== null ? pt.eloRaw - pt.baseRaw : null);
      const spreadSpan = el("span", spread === null ? "" : spread >= 0 ? "bt-readout-pos" : "bt-readout-neg");
      spreadSpan.textContent = `Spread: ${fmtPp(spread, 1)}`;
      readout.append(
        el("strong", null, `Rank ${pt.r}`),
        el("span", "bt-readout-elo", `Elo ${fmtPct(pt.eloRaw, 1)}`),
        el("span", "bt-readout-topsis", `TOPSIS ${fmtPct(pt.topsisRaw, 1)}`),
        el("span", "bt-readout-ens", `Ens ${fmtPct(pt.ensRaw, 1)}`),
        el("span", null, `Base ${fmtPct(pt.baseRaw, 1)}`),
        spreadSpan
      );
      if (state.calendar === "all" && Number.isFinite(pt.wins) && Number.isFinite(pt.nOffsets)) {
        readout.append(el("span", "bt-muted", `(${pt.wins}/${pt.nOffsets} offsets > base)`));
      }
    }

    let cursorLayer = null;
    function updateCursor(rank) {
      if (!cursorLayer || !activePoints.length) return;
      let best = activePoints[0];
      let bestDist = Math.abs(best.r - rank);
      for (let i = 1; i < activePoints.length; i += 1) {
        const d = Math.abs(activePoints[i].r - rank);
        if (d < bestDist) {
          bestDist = d;
          best = activePoints[i];
        }
      }
      state.cursorRank = best.r;
      cursorLayer.replaceChildren();
      const cx = currentXOf(best.r);
      cursorLayer.append(
        svgEl("line", {
          class: "bt-cursor-line",
          x1: cx.toFixed(1),
          x2: cx.toFixed(1),
          y1: PAD.top,
          y2: H - PAD.bottom,
        })
      );
      [
        ["elo", "bt-cursor-dot-elo"],
        ["topsis", "bt-cursor-dot-topsis"],
        ["ens", "bt-cursor-dot-ens"],
      ].forEach(([key, cls]) => {
        if (!state.series[key] || best[key] === null) return;
        cursorLayer.append(
          svgEl("circle", {
            class: cls,
            cx: cx.toFixed(1),
            cy: currentYOf(best[key]).toFixed(1),
            r: 4,
          })
        );
      });
      updateReadout(best);
    }

    function renderChart() {
      const { pts, offsetObj } = getActiveData();
      activePoints = pts;
      svg.replaceChildren();

      const metricTitle = state.metric === "excess" ? "Excess Return vs Baseline (pp)" : "Cumulative Return (%)";
      const scopeTitle = state.calendar === "all"
        ? `All ${data.offsetCount} Staggered Offsets — Median & IQR`
        : `Offset ${offsetObj.offset} — Rebalance Calendar`;
      chartTitle.textContent = `${scopeTitle} · ${metricTitle}`;

      svg.append(
        svgEl("title", null),
        svgEl("desc", null)
      );
      svg.firstChild.textContent = `${scopeTitle}: ${metricTitle} by Rank Threshold`;
      svg.childNodes[1].textContent = "Interactive backtest curve comparing Elo, TOPSIS, Ensemble, and overall average return baseline.";

      if (!pts.length) {
        updateReadout(null);
        return;
      }

      const xMin = pts[0].r;
      const xMax = Math.max(xMin + 1, pts[pts.length - 1].r);
      const yVals = [];
      pts.forEach((p) => {
        if (state.series.elo && p.elo !== null) yVals.push(p.elo);
        if (state.series.topsis && p.topsis !== null) yVals.push(p.topsis);
        if (state.series.ens && p.ens !== null) yVals.push(p.ens);
        if (state.series.base && p.base !== null) yVals.push(p.base);
        if (state.calendar === "all") {
          if (state.series.elo) {
            if (p.eloP25 !== null) yVals.push(p.eloP25);
            if (p.eloP75 !== null) yVals.push(p.eloP75);
          } else if (state.series.ens) {
            if (p.ensP25 !== null) yVals.push(p.ensP25);
            if (p.ensP75 !== null) yVals.push(p.ensP75);
          } else if (state.series.topsis) {
            if (p.topsisP25 !== null) yVals.push(p.topsisP25);
            if (p.topsisP75 !== null) yVals.push(p.topsisP75);
          }
        }
      });
      if (state.metric === "excess") yVals.push(0);
      if (!yVals.length) yVals.push(0, 0.2);

      let yMin = Math.min(...yVals);
      let yMax = Math.max(...yVals);
      if (yMax - yMin < 0.02) {
        yMin -= 0.05;
        yMax += 0.05;
      }
      const padSpan = (yMax - yMin) * 0.08;
      yMin -= padSpan;
      yMax += padSpan;

      const xOf = (r) => PAD.left + ((r - xMin) / (xMax - xMin)) * PW;
      const yOf = (v) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * PH;
      currentXOf = xOf;
      currentYOf = yOf;

      // Y grid + ticks
      const yTicks = pickNiceTicks(yMin, yMax, 6);
      yTicks.forEach((tv) => {
        const py = yOf(tv);
        const isZero = Math.abs(tv) < 1e-10;
        svg.append(
          svgEl("line", {
            class: isZero ? "bt-svg-zero" : "bt-svg-grid",
            x1: PAD.left,
            x2: W - PAD.right,
            y1: py.toFixed(1),
            y2: py.toFixed(1),
          })
        );
        const t = svgEl("text", {
          class: "bt-svg-tick",
          x: PAD.left - 8,
          y: (py + 4).toFixed(1),
          "text-anchor": "end",
        });
        t.textContent = state.metric === "excess" ? fmtPp(tv, 0).replace(" pp", "") : fmtPct(tv, 0);
        svg.append(t);
      });

      // Vertical rank markers at 5, 10, 20
      [5, 10, 20, 50].forEach((mr) => {
        if (mr < xMin || mr > xMax) return;
        const px = xOf(mr);
        svg.append(
          svgEl("line", {
            class: "bt-svg-ref",
            x1: px.toFixed(1),
            x2: px.toFixed(1),
            y1: PAD.top,
            y2: H - PAD.bottom,
          })
        );
        const lbl = svgEl("text", {
          class: "bt-svg-ref-label",
          x: (px + 4).toFixed(1),
          y: PAD.top + 11,
        });
        lbl.textContent = `R${mr}`;
        svg.append(lbl);
      });

      // X ticks
      const xTickStep = xMax <= 55 ? 10 : xMax <= 160 ? 25 : 200;
      const xTicks = [xMin];
      for (let xr = Math.ceil(xMin / xTickStep) * xTickStep; xr < xMax; xr += xTickStep) {
        if (xr - xTicks[xTicks.length - 1] >= xTickStep * 0.4) xTicks.push(xr);
      }
      if (xMax - xTicks[xTicks.length - 1] >= xTickStep * 0.25) xTicks.push(xMax);
      xTicks.forEach((xr) => {
        const t = svgEl("text", {
          class: "bt-svg-tick",
          x: xOf(xr).toFixed(1),
          y: H - 16,
          "text-anchor": "middle",
        });
        t.textContent = String(xr);
        svg.append(t);
      });

      const axisTitle = svgEl("text", {
        class: "bt-svg-tick",
        x: (PAD.left + PW / 2).toFixed(1),
        y: H - 3,
        "text-anchor": "middle",
      });
      axisTitle.textContent = "Rank Threshold";
      svg.append(axisTitle);

      // Clip curves/bands strictly inside the plot box so spaghetti outliers never bleed over axes
      const defs = svgEl("defs");
      const clipPath = svgEl("clipPath", { id: "bt-plot-clip" });
      clipPath.append(svgEl("rect", { x: PAD.left, y: PAD.top, width: PW, height: PH }));
      defs.append(clipPath);
      svg.append(defs);
      const plotLayer = svgEl("g", { "clip-path": "url(#bt-plot-clip)" });
      svg.append(plotLayer);

      // All-8 spaghetti + primary IQR band
      if (state.calendar === "all") {
        const maxR = state.horizon;
        const isExcess = state.metric === "excess";
        if (state.series.elo) {
          data.offsets.forEach((o) => {
            const sp = (o.points || [])
              .filter((r) => r.r <= maxR)
              .map((r) => ({
                x: r.r,
                y: r.elo === null ? null : isExcess ? (r.base === null ? null : r.elo - r.base) : r.elo,
              }));
            const d = buildPath(sp, xOf, yOf);
            if (d) plotLayer.append(svgEl("path", { class: "bt-line-spaghetti", d }));
          });
          const bandD = buildBandPath(
            pts.map((p) => ({ x: p.r, y: p.eloP75 })),
            pts.map((p) => ({ x: p.r, y: p.eloP25 })),
            xOf,
            yOf
          );
          if (bandD) plotLayer.append(svgEl("path", { class: "bt-band-elo", d: bandD }));
        } else if (state.series.ens) {
          const bandD = buildBandPath(
            pts.map((p) => ({ x: p.r, y: p.ensP75 })),
            pts.map((p) => ({ x: p.r, y: p.ensP25 })),
            xOf,
            yOf
          );
          if (bandD) plotLayer.append(svgEl("path", { class: "bt-band-ens", d: bandD }));
        } else if (state.series.topsis) {
          const bandD = buildBandPath(
            pts.map((p) => ({ x: p.r, y: p.topsisP75 })),
            pts.map((p) => ({ x: p.r, y: p.topsisP25 })),
            xOf,
            yOf
          );
          if (bandD) plotLayer.append(svgEl("path", { class: "bt-band-topsis", d: bandD }));
        }
      }

      // Baseline reference curve
      if (state.series.base) {
        const baseD = buildPath(pts.map((p) => ({ x: p.r, y: p.base })), xOf, yOf);
        if (baseD) plotLayer.append(svgEl("path", { class: "bt-line-base", d: baseD }));
      }

      // Primary series curves
      [
        ["topsis", "bt-line-topsis"],
        ["ens", "bt-line-ens"],
        ["elo", "bt-line-elo"],
      ].forEach(([key, cls]) => {
        if (!state.series[key]) return;
        const d = buildPath(pts.map((p) => ({ x: p.r, y: p[key] })), xOf, yOf);
        if (d) plotLayer.append(svgEl("path", { class: cls, d }));
      });

      cursorLayer = svgEl("g", { class: "bt-cursor-layer", "aria-hidden": "true" });
      svg.append(cursorLayer);
      updateCursor(state.cursorRank);
    }

    // Pointer + keyboard crosshair interaction
    const rankFromClientX = (clientX) => {
      const rect = svg.getBoundingClientRect();
      if (!rect || !rect.width || !activePoints.length) return state.cursorRank;
      const svgX = ((clientX - rect.left) / rect.width) * W;
      const ratio = Math.max(0, Math.min(1, (svgX - PAD.left) / PW));
      const xMin = activePoints[0].r;
      const xMax = activePoints[activePoints.length - 1].r;
      return xMin + ratio * (xMax - xMin);
    };

    svg.addEventListener("pointermove", (ev) => {
      updateCursor(rankFromClientX(ev.clientX));
    });
    svg.addEventListener("pointerdown", (ev) => {
      updateCursor(rankFromClientX(ev.clientX));
    });
    svg.addEventListener("keydown", (ev) => {
      if (!activePoints.length) return;
      const curIdx = activePoints.findIndex((p) => p.r === state.cursorRank);
      const baseIdx = curIdx >= 0 ? curIdx : 0;
      if (ev.key === "ArrowRight") {
        ev.preventDefault();
        const next = activePoints[Math.min(activePoints.length - 1, baseIdx + 1)];
        updateCursor(next.r);
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        const prev = activePoints[Math.max(0, baseIdx - 1)];
        updateCursor(prev.r);
      } else if (ev.key === "Home") {
        ev.preventDefault();
        updateCursor(activePoints[0].r);
      } else if (ev.key === "End") {
        ev.preventDefault();
        updateCursor(activePoints[activePoints.length - 1].r);
      }
    });

    renderTableSelection();
    renderChart();
    return { state, renderChart, updateCursor };
  }

  function boot() {
    const root = document.getElementById(ROOT_ID);
    if (!root || typeof fetch !== "function") return;
    fetch(DATA_URL, { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) initExplorer(root, data);
      })
      .catch(() => {
        // Keep SSR snapshot visible if fetch fails offline.
      });
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { initExplorer, fmtPct, fmtPp, buildPath, buildBandPath, pickNiceTicks };
  } else if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
