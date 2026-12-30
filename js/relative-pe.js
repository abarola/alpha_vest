/* Progressive enhancement for Relative P/E vs. 5Y EPS Growth. Zero external chart dependencies. */
(() => {
  const CARD_ID = "chart-relative_pe_analysis";
  const DATA_URL = "data/relative_pe.json";
  const GARP_GROWTH_MIN = 10;
  const HIGH_GROWTH_MIN = 15;
  const FOCUS_Y_MIN = -40;
  const FOCUS_Y_MAX = 80;

  const isFiniteNum = (v) => typeof v === "number" && Number.isFinite(v);
  const fmtMultiple = (v) => (isFiniteNum(v) ? `${v.toFixed(2)}×` : "Not available");
  const fmtPe = (v) => (isFiniteNum(v) ? `${v.toFixed(1)}×` : "Not available");
  const fmtPct = (v) => (isFiniteNum(v) ? `${v >= 0 ? "+" : ""}${v.toFixed(1)}%` : "Not available");
  const fmtPeg = (v) => (isFiniteNum(v) ? v.toFixed(2) : "Not available");
  const fmtDate = (iso) => {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "unavailable";
    const d = new Date(`${iso}T00:00:00Z`);
    if (!Number.isFinite(d.getTime()) || !d.toISOString().startsWith(iso)) return "unavailable";
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  };

  const svgNode = (tag, attrs = {}, text) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    if (text != null) el.textContent = text;
    return el;
  };

  const isGarp = (row) => row.relativePe < 1 && isFiniteNum(row.epsGrowth5y) && row.epsGrowth5y >= GARP_GROWTH_MIN;
  const isBelowSpy = (row) => row.relativePe < 1;
  const isHighGrowth = (row) => isFiniteNum(row.epsGrowth5y) && row.epsGrowth5y >= HIGH_GROWTH_MIN;

  function buildMiniPreviewSvg(plottable) {
    const w = 320;
    const h = 200;
    const box = { left: 26, right: w - 14, top: 14, bottom: h - 22 };
    const xMin = Math.log10(0.25);
    const xMax = Math.log10(Math.max(8, ...plottable.map((r) => r.relativePe)) * 1.15);
    const x = (v) => box.left + ((Math.log10(v) - xMin) / (xMax - xMin)) * (box.right - box.left);
    const y = (v) => {
      const clamped = Math.max(FOCUS_Y_MIN, Math.min(FOCUS_Y_MAX, v));
      return box.bottom - ((clamped - FOCUS_Y_MIN) / (FOCUS_Y_MAX - FOCUS_Y_MIN)) * (box.bottom - box.top);
    };
    const svg = svgNode("svg", {
      viewBox: `0 0 ${w} ${h}`,
      class: "rpe-mini-svg",
      "aria-hidden": "true",
      focusable: "false",
    });
    const x1 = x(1);
    const y10 = y(GARP_GROWTH_MIN);
    const y0 = y(0);
    // Shaded GARP sweet-spot quadrant
    svg.append(svgNode("rect", {
      x: box.left,
      y: box.top,
      width: Math.max(0, x1 - box.left),
      height: Math.max(0, y10 - box.top),
      fill: "var(--good-bg, #13382f)",
      opacity: 0.85,
    }));
    // Reference lines: 1.0x S&P 500 vertical, 0% and 10% horizontal
    svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: y0, y2: y0, stroke: "var(--chart-grid, #2d4550)", "stroke-width": 1 }));
    svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: y10, y2: y10, stroke: "var(--accent-line, #3b5f5c)", "stroke-width": 1, "stroke-dasharray": "3 3" }));
    svg.append(svgNode("line", { x1: x1, x2: x1, y1: box.top, y2: box.bottom, stroke: "var(--accent, #6cd6c4)", "stroke-width": 1.2, "stroke-dasharray": "4 3" }));
    svg.append(svgNode("text", { x: x1 + 4, y: box.top + 10, fill: "var(--accent, #6cd6c4)", "font-size": 9, "font-weight": 600 }, "1× S&P"));
    svg.append(svgNode("text", { x: box.left + 4, y: box.top + 10, fill: "var(--good, #8be0ce)", "font-size": 8.5, "font-weight": 600 }, "GARP zone"));
    svg.append(svgNode("text", { x: box.right, y: h - 7, "text-anchor": "end", fill: "var(--text-muted, #8ca3aa)", "font-size": 8.5 }, "Relative P/E (log) →"));
    svg.append(svgNode("text", { x: box.left - 4, y: y0 + 3, "text-anchor": "end", fill: "var(--text-muted, #8ca3aa)", "font-size": 8 }, "0%"));

    plottable.forEach((row) => {
      const garp = isGarp(row);
      const neg = row.epsGrowth5y < 0;
      const fill = garp ? "var(--accent, #6cd6c4)" : neg ? "var(--bad-strong, #e07b7b)" : "var(--chart-muted, #8098a5)";
      svg.append(svgNode("circle", {
        cx: x(row.relativePe).toFixed(1),
        cy: y(row.epsGrowth5y).toFixed(1),
        r: garp ? 3.2 : 2.3,
        fill,
        opacity: garp ? 0.95 : 0.72,
      }));
    });
    return svg;
  }

  function mount(card, data) {
    const rows = data.companies;
    const spyPe = data.benchmark.pe;
    const plottable = rows.filter((r) => isFiniteNum(r.epsGrowth5y));
    const missingEpsCount = rows.length - plottable.length;
    const garpCount = plottable.filter(isGarp).length;
    const belowSpyCount = rows.filter(isBelowSpy).length;

    let selected = null;
    let hovered = null;
    let view = "chart";
    let filter = "all";
    let yMode = "focused";
    let searchTerm = "";
    let sortKey = "relativePe";
    let sortDir = "asc";
    let lastWidth = 0;

    const matchesFilter = (row) => {
      if (filter === "garp") return isGarp(row);
      if (filter === "below") return isBelowSpy(row);
      if (filter === "growth") return isHighGrowth(row);
      return true;
    };

    const explorer = document.createElement("div");
    explorer.className = "rpe-explorer";
    explorer.innerHTML = `
      <div class="vm-insight rpe-insight">
        <strong></strong>
        <p></p>
      </div>
      <div class="rpe-toolbar">
        <div class="rpe-filters" role="group" aria-label="Filter companies">
          <button type="button" data-filter="all" aria-pressed="true">All (${rows.length})</button>
          <button type="button" data-filter="garp" aria-pressed="false">GARP sweet spot (${garpCount})</button>
          <button type="button" data-filter="below" aria-pressed="false">Below S&amp;P P/E (${belowSpyCount})</button>
          <button type="button" data-filter="growth" aria-pressed="false">Growth ≥15%</button>
        </div>
        <div class="rpe-right-controls">
          <div class="vm-switch rpe-ymode" role="group" aria-label="Growth axis scale">
            <button type="button" data-ymode="focused" aria-pressed="true">Focused Y</button>
            <button type="button" data-ymode="full" aria-pressed="false">Full range</button>
          </div>
          <div class="vm-switch" role="group" aria-label="Display view">
            <button type="button" data-view="chart" aria-pressed="true" aria-controls="rpe-chart-panel">Quadrant</button>
            <button type="button" data-view="table" aria-pressed="false" aria-controls="rpe-table-panel">Data table</button>
          </div>
        </div>
      </div>
      <div class="rpe-search-row">
        <label class="vm-picker" for="rpe-company">Jump to a company
          <select id="rpe-company"><option value="">All tracked companies</option></select>
        </label>
        <label class="vm-picker rpe-search-box" for="rpe-search">Filter ticker
          <input id="rpe-search" type="search" placeholder="e.g. GOOGL, MSFT, NVDA" autocomplete="off" />
        </label>
      </div>
      <div class="vm-layout">
        <div class="vm-plot">
          <div id="rpe-chart-panel">
            <div class="chart-readout" aria-live="polite"></div>
            <div class="vm-chart rpe-chart"></div>
            <div class="vm-legend">
              <span><i class="vm-swatch" aria-hidden="true"></i>GARP sweet spot (&lt;1× S&amp;P P/E &amp; ≥10% growth)</span>
              <span><i class="vm-swatch other" aria-hidden="true"></i>Positive growth</span>
              <span><i class="vm-swatch rpe-swatch-neg" aria-hidden="true"></i>Negative growth</span>
              <span><i class="vm-swatch rpe-swatch-pin" aria-hidden="true"></i>Clipped outlier (click for exact value)</span>
            </div>
            <p class="vm-hint">Horizontal axis uses a logarithmic scale so extreme multiples never compress normal valuations. Click any dot or select a company to inspect exact metrics.</p>
          </div>
          <div id="rpe-table-panel" hidden class="vm-table-wrap" role="region" aria-label="Relative P/E and EPS growth table" tabindex="0">
            <table>
              <caption>Click column headings to sort; select any ticker for details.</caption>
              <thead>
                <tr>
                  <th scope="col"><button type="button" data-sort="ticker">Ticker</button></th>
                  <th scope="col"><button type="button" data-sort="pe">Trailing P/E</button></th>
                  <th scope="col"><button type="button" data-sort="relativePe" aria-sort="ascending">Rel. P/E</button></th>
                  <th scope="col"><button type="button" data-sort="epsGrowth5y">5Y EPS Growth</button></th>
                  <th scope="col"><button type="button" data-sort="peg">Implied PEG</button></th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </div>
        <aside class="vm-detail rpe-detail" aria-label="Company details" aria-live="polite" aria-atomic="true"></aside>
      </div>
      <p class="vm-footnote"></p>
      <details class="vm-method"><summary>Definitions &amp; source</summary>
        <p><strong>Relative P/E</strong> divides each company’s trailing price-to-earnings ratio by the S&amp;P 500 benchmark (SPY trailing P/E ${fmtPe(spyPe)}). Values below 1.00× trade at a discount to the index; values above 1.00× trade at a premium.</p>
        <p><strong>5-year average EPS growth</strong> comes from the local fundamental financial-statement dashboard. Extreme cyclical or base-effect readings are pinned at the top/bottom edge in <em>Focused Y</em> mode so the main −40% to +80% band stays legible; switch to <em>Full range</em> to view all unclipped points.</p>
        <p><strong>Implied PEG</strong> divides trailing P/E by 5-year average EPS growth (in percentage points) only when growth is strictly positive. Missing or negative growth is reported as <em>Not available</em>, never zero.</p>
        <p><strong>GARP sweet spot</strong> highlights companies below 1.00× relative P/E with at least 10% five-year average EPS growth. It is a comparative screen, not an investment recommendation.</p>
        <a href="images/portfolio_performance/relative_pe_analysis.png" target="_blank" rel="noopener">View original static chart ↗</a>
      </details>
    `;

    explorer.querySelector(".rpe-insight strong").textContent =
      `${garpCount} of ${plottable.length} companies with 5-year EPS history combine a discount to the S&P 500 P/E (<1.0×) with ≥10% average EPS growth.`;
    explorer.querySelector(".rpe-insight p").textContent =
      `Benchmark: SPY trailing P/E ${fmtPe(spyPe)} · Left of the dashed vertical line is cheaper than the index; higher on the vertical axis is faster 5-year earnings growth.`;

    explorer.querySelector(".vm-footnote").textContent =
      `Data as of ${fmtDate(data.asOf)} · ${rows.length} companies with positive trailing P/E` +
      (missingEpsCount ? ` · ${missingEpsCount} without 5Y EPS growth (shown in Data table)` : "") +
      `. Comparative screen for research; trailing multiples can be distorted by one-off earnings.`;

    const picker = explorer.querySelector("#rpe-company");
    [...rows].sort((a, b) => a.ticker.localeCompare(b.ticker)).forEach((row) => {
      const opt = document.createElement("option");
      opt.value = row.ticker;
      opt.textContent = `${row.ticker} (${fmtMultiple(row.relativePe)} · ${isFiniteNum(row.epsGrowth5y) ? fmtPct(row.epsGrowth5y) : "n/a"})`;
      picker.append(opt);
    });

    const searchInput = explorer.querySelector("#rpe-search");
    const detail = explorer.querySelector(".rpe-detail");
    const readoutEl = explorer.querySelector(".chart-readout");
    const chartEl = explorer.querySelector(".rpe-chart");
    const tbody = explorer.querySelector("tbody");
    const yModeGroup = explorer.querySelector(".rpe-ymode");

    function visibleRows() {
      const term = searchTerm.trim().toUpperCase();
      return rows.filter((row) => matchesFilter(row) && (!term || row.ticker.includes(term)));
    }

    function updateReadout() {
      const target = hovered || selected;
      readoutEl.replaceChildren();
      if (!target) {
        const span = document.createElement("span");
        span.textContent = `Benchmark: SPY ${fmtPe(spyPe)} (1.00×) · GARP sweet spot: <1.0× P/E & ≥10% growth · Hover or click any dot.`;
        readoutEl.append(span);
        return;
      }
      const strong = document.createElement("strong");
      strong.textContent = target.ticker;
      const meta = document.createElement("span");
      meta.textContent = `P/E ${fmtPe(target.pe)} (${fmtMultiple(target.relativePe)} SPY) · 5Y EPS ${fmtPct(target.epsGrowth5y)} · PEG ${fmtPeg(target.peg)}${isGarp(target) ? " · GARP sweet spot" : ""}`;
      readoutEl.append(strong, meta);
    }

    function showDetails() {
      detail.replaceChildren();
      const eyebrow = document.createElement("p");
      eyebrow.className = "vm-eyebrow";
      eyebrow.textContent = selected ? "Company in focus" : "How to read the quadrant";
      const heading = document.createElement("h4");
      heading.textContent = selected ? selected.ticker : `SPY benchmark · ${fmtPe(spyPe)}`;
      const desc = document.createElement("p");
      if (selected) {
        const discount = selected.relativePe < 1
          ? `${((1 - selected.relativePe) * 100).toFixed(0)}% cheaper than the S&P 500`
          : selected.relativePe > 1
            ? `${((selected.relativePe - 1) * 100).toFixed(0)}% richer than the S&P 500`
            : "in line with the S&P 500";
        const growthDesc = isFiniteNum(selected.epsGrowth5y)
          ? `with ${fmtPct(selected.epsGrowth5y)} 5Y average EPS growth`
          : "without a 5Y EPS growth figure in the fundamental dashboard";
        desc.textContent = `Trades ${discount}, ${growthDesc}.`;
      } else {
        desc.textContent = "Top-left is the GARP sweet spot: faster historical earnings growth at a lower P/E multiple than the S&P 500. Select any dot or row to inspect exact figures.";
      }

      const dl = document.createElement("dl");
      const pairs = selected
        ? [
            ["Trailing P/E", fmtPe(selected.pe)],
            ["Relative P/E vs. SPY", fmtMultiple(selected.relativePe)],
            ["5Y avg EPS growth", fmtPct(selected.epsGrowth5y)],
            ["Implied PEG (P/E ÷ growth)", fmtPeg(selected.peg)],
            ["Quadrant status", isGarp(selected) ? "GARP sweet spot" : isBelowSpy(selected) ? "Below S&P 500 P/E" : "Above S&P 500 P/E"],
          ]
        : [
            ["S&P 500 (SPY) P/E", fmtPe(spyPe)],
            ["Companies below 1.0× S&P", `${belowSpyCount} of ${rows.length}`],
            ["In GARP sweet spot", `${garpCount} of ${plottable.length}`],
            ["Data as of", fmtDate(data.asOf)],
          ];

      pairs.forEach(([label, val]) => {
        const group = document.createElement("div");
        const dt = document.createElement("dt");
        const dd = document.createElement("dd");
        dt.textContent = label;
        dd.textContent = val;
        group.append(dt, dd);
        dl.append(group);
      });
      detail.append(eyebrow, heading, desc, dl);

      if (selected) {
        const actions = document.createElement("div");
        actions.className = "vm-detail-actions";
        if (selected.detailsUrl && /^\/?stocks\/[A-Z0-9._-]+(?:\.html)?$/.test(selected.detailsUrl)) {
          const link = document.createElement("a");
          link.href = `/${selected.detailsUrl.replace(/^\/+/, "").replace(/\.html$/, "")}`;
          link.textContent = "Explore fundamentals →";
          actions.append(link);
        }
        const dossierBtn = document.createElement("button");
        dossierBtn.type = "button";
        dossierBtn.className = "vm-dossier-link";
        dossierBtn.textContent = "All 11 signals ↑";
        dossierBtn.addEventListener("click", () => {
          window.dispatchEvent(new CustomEvent("bayesdemon:open-dossier", { detail: { ticker: selected.ticker } }));
        });
        actions.append(dossierBtn);
        detail.append(actions);
      }
      updateReadout();
    }

    function drawChart() {
      const width = Math.round(chartEl.clientWidth);
      if (width < 120 || view !== "chart") return;
      lastWidth = width;
      const height = width < 460 ? 380 : 445;
      const box = { left: 56, right: width - 68, top: 44, bottom: height - 58 };

      const active = visibleRows();
      const plotRows = active.filter((r) => isFiniteNum(r.epsGrowth5y));
      const allX = plottable.map((r) => r.relativePe);
      const xMinLog = Math.log10(Math.min(0.25, ...allX) * 0.9);
      const xMaxLog = Math.log10(Math.max(4, ...allX) * 1.15);

      let yMin = FOCUS_Y_MIN;
      let yMax = FOCUS_Y_MAX;
      if (yMode === "full" && plottable.length) {
        const ys = plottable.map((r) => r.epsGrowth5y);
        yMin = Math.floor(Math.min(-20, ...ys) / 50) * 50;
        yMax = Math.ceil(Math.max(50, ...ys) / 50) * 50;
      }

      const x = (val) => box.left + ((Math.log10(val) - xMinLog) / (xMaxLog - xMinLog)) * (box.right - box.left);
      const y = (val) => box.bottom - ((val - yMin) / (yMax - yMin)) * (box.bottom - box.top);

      const svg = svgNode("svg", {
        viewBox: `0 0 ${width} ${height}`,
        role: "group",
        "aria-labelledby": "rpe-svg-title rpe-svg-desc",
      });
      svg.append(svgNode("title", { id: "rpe-svg-title" }, "Relative P/E versus 5-year average EPS growth"));
      svg.append(svgNode("desc", { id: "rpe-svg-desc" }, "Each point is a tracked company. Horizontal axis is trailing P/E divided by SPY P/E on a logarithmic scale. Vertical axis is 5-year average EPS growth. The shaded top-left region shows companies cheaper than the S&P 500 with at least 10% EPS growth."));

      const xBench = x(1);
      const yGarp = y(GARP_GROWTH_MIN);
      const yZero = y(0);

      // Shaded GARP quadrant (left of 1.0x, above 10%)
      if (xBench > box.left && yGarp > box.top) {
        svg.append(svgNode("rect", {
          x: box.left,
          y: box.top,
          width: Math.min(box.right, xBench) - box.left,
          height: Math.min(box.bottom, yGarp) - box.top,
          fill: "var(--good-bg, #13382f)",
          opacity: 0.72,
        }));
      }

      // Horizontal Y grid
      const yTicks = yMode === "focused"
        ? [-40, -20, 0, 10, 20, 40, 60, 80]
        : (() => {
            const span = yMax - yMin;
            const step = span > 600 ? 200 : span > 300 ? 100 : 50;
            const out = [];
            for (let t = Math.ceil(yMin / step) * step; t <= yMax; t += step) out.push(t);
            if (!out.includes(0)) out.push(0);
            return out.sort((a, b) => a - b);
          })();

      yTicks.forEach((tick) => {
        const py = y(tick);
        if (py < box.top - 1 || py > box.bottom + 1) return;
        svg.append(svgNode("line", {
          x1: box.left,
          x2: box.right,
          y1: py,
          y2: py,
          class: tick === 0 ? "chart-zero-line" : tick === GARP_GROWTH_MIN ? "chart-hurdle-10" : "vm-grid",
        }));
        svg.append(svgNode("line", { x1: box.left - 4, x2: box.left, y1: py, y2: py, class: "chart-axis-spine" }));
        if (tick !== GARP_GROWTH_MIN || yMode === "focused") {
          svg.append(svgNode("text", {
            x: box.left - 8,
            y: py + 4,
            "text-anchor": "end",
            class: tick === GARP_GROWTH_MIN ? "chart-axis-10" : "vm-axis-label",
          }, `${tick}%`));
        }
        if (tick === GARP_GROWTH_MIN) {
          svg.append(svgNode("text", {
            x: box.right + 6,
            y: py + 4,
            class: "chart-hurdle-label-10",
          }, "10% min"));
        }
      });

      // Vertical log-scale X grid
      const xTicks = [0.25, 0.5, 1, 2, 5, 10, 20, 40].filter((t) => {
        const lt = Math.log10(t);
        return lt >= xMinLog && lt <= xMaxLog;
      });
      xTicks.forEach((tick) => {
        const px = x(tick);
        svg.append(svgNode("line", {
          x1: px,
          x2: px,
          y1: box.top,
          y2: box.bottom,
          class: tick === 1 ? "rpe-bench-line" : "vm-grid",
        }));
        svg.append(svgNode("line", { x1: px, x2: px, y1: box.bottom, y2: box.bottom + 5, class: "chart-axis-spine" }));
        svg.append(svgNode("text", {
          x: px,
          y: box.bottom + 20,
          "text-anchor": "middle",
          class: tick === 1 ? "rpe-bench-label" : "vm-axis-label",
        }, tick === 1 ? "1× SPY" : `${tick}×`));
      });

      // Axis spines & inline benchmark callout
      svg.append(svgNode("line", { x1: box.left, x2: box.left, y1: box.top, y2: box.bottom, class: "chart-axis-spine" }));
      svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: box.bottom, y2: box.bottom, class: "chart-axis-spine" }));
      if (xBench >= box.left && xBench <= box.right) {
        svg.append(svgNode("text", { x: xBench, y: box.top - 7, "text-anchor": "middle", class: "chart-ref-text" }, `1× SPY (${fmtPe(spyPe)})`));
      }

      // Axis titles & quadrant caption
      svg.append(svgNode("text", { x: box.left, y: 18, class: "vm-axis-title" }, "5Y avg EPS growth (%) ↑"));
      svg.append(svgNode("text", { x: box.left + 8, y: box.top + 16, class: "rpe-zone-label" }, "GARP sweet spot"));
      svg.append(svgNode("text", { x: (box.left + box.right) / 2, y: height - 12, "text-anchor": "middle", class: "vm-axis-title" }, width < 430 ? "← Cheaper · Relative P/E (log) · Richer →" : "← Cheaper than S&P 500 · Relative P/E (log scale) · Richer →"));

      // Plot points (paint GARP above normal, selected last)
      const ordered = [...plotRows].sort((a, b) => {
        const sA = a === selected ? 2 : isGarp(a) ? 1 : 0;
        const sB = b === selected ? 2 : isGarp(b) ? 1 : 0;
        return sA - sB;
      });

      // Collision-avoided direct labels for standout GARP stocks + selected ticker
      const placedBoxes = [
        { x1: box.left + 4, y1: box.top + 2, x2: box.left + 116, y2: box.top + 22 },
      ];
      const labelCandidates = [...plotRows]
        .filter((r) => r === selected || isGarp(r) || plotRows.length <= 16)
        .sort((a, b) => (b === selected) - (a === selected) || (a.peg ?? 999) - (b.peg ?? 999));
      const labeled = new Map();
      const maxAutoLabels = plotRows.length <= 18 ? 16 : 10;
      let autoCount = 0;

      labelCandidates.forEach((row) => {
        const isSel = row === selected;
        if (!isSel && autoCount >= maxAutoLabels) return;
        const clippedHigh = yMode === "focused" && row.epsGrowth5y > yMax;
        const clippedLow = yMode === "focused" && row.epsGrowth5y < yMin;
        const cx = x(row.relativePe);
        const cy = clippedHigh ? box.top + 5 : clippedLow ? box.bottom - 5 : y(row.epsGrowth5y);
        const labelW = row.ticker.length * 7.0 + 8;
        const labelH = 14;
        const offsets = clippedHigh
          ? [{ dx: 9, dy: 13, anchor: "start" }, { dx: -9, dy: 13, anchor: "end" }]
          : clippedLow
            ? [{ dx: 9, dy: -8, anchor: "start" }, { dx: -9, dy: -8, anchor: "end" }]
            : [{ dx: 9, dy: -6, anchor: "start" }, { dx: -9, dy: -6, anchor: "end" }, { dx: 9, dy: 12, anchor: "start" }, { dx: -9, dy: 12, anchor: "end" }];
        for (const o of offsets) {
          const lx = cx + o.dx;
          const ly = cy + o.dy;
          const bx1 = o.anchor === "start" ? lx : lx - labelW;
          const bx2 = bx1 + labelW;
          const by1 = ly - labelH + 3;
          const by2 = ly + 3;
          if (bx1 < box.left + 2 || bx2 > box.right - 2 || by1 < box.top + 2 || by2 > box.bottom - 2) continue;
          const collides = !isSel && placedBoxes.some((b) => !(bx2 < b.x1 || bx1 > b.x2 || by2 < b.y1 || by1 > b.y2));
          if (!collides) {
            placedBoxes.push({ x1: bx1 - 2, y1: by1 - 1, x2: bx2 + 2, y2: by2 + 1 });
            labeled.set(row.ticker, { x: lx, y: ly, anchor: o.anchor });
            if (!isSel) autoCount += 1;
            break;
          }
        }
      });

      ordered.forEach((row) => {
        const isSel = row === selected;
        const clippedHigh = yMode === "focused" && row.epsGrowth5y > yMax;
        const clippedLow = yMode === "focused" && row.epsGrowth5y < yMin;
        const clipped = clippedHigh || clippedLow;
        const cx = x(row.relativePe);
        const cy = clippedHigh ? box.top + 5 : clippedLow ? box.bottom - 5 : y(row.epsGrowth5y);
        const garp = isGarp(row);
        const neg = row.epsGrowth5y < 0;
        const fill = garp ? "var(--accent, #6cd6c4)" : neg ? "var(--bad-strong, #e07b7b)" : "var(--chart-muted, #8098a5)";
        const opacity = selected && !isSel ? 0.35 : 0.95;

        const g = svgNode("g", {
          class: "vm-point rpe-point",
          tabindex: "0",
          role: "button",
          "data-ticker": row.ticker,
          "aria-pressed": String(isSel),
          "aria-label": `${row.ticker}: trailing P/E ${fmtPe(row.pe)}, relative P/E ${fmtMultiple(row.relativePe)}, 5-year EPS growth ${fmtPct(row.epsGrowth5y)}.`,
        });
        g.append(svgNode("circle", { cx, cy, r: 12, fill: "transparent" }));
        if (clipped) {
          // Diamond pin for clipped outliers
          const r = isSel ? 7 : 5.2;
          g.append(svgNode("polygon", {
            points: `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`,
            class: "vm-dot",
            fill,
            stroke: "var(--text, #f1f6f4)",
            "stroke-width": isSel ? 2.2 : 1,
            opacity,
          }));
        } else {
          g.append(svgNode("circle", {
            cx,
            cy,
            r: isSel ? 7.5 : garp ? 5.5 : 4.5,
            class: "vm-dot",
            fill,
            opacity,
          }));
        }
        if (labeled.has(row.ticker)) {
          const pos = labeled.get(row.ticker);
          g.append(svgNode("text", {
            x: pos.x,
            y: pos.y,
            "text-anchor": pos.anchor,
            class: isSel ? "vm-point-label vm-point-label--active" : "vm-point-label",
          }, row.ticker));
        }
        g.addEventListener("mouseenter", () => { hovered = row; updateReadout(); });
        g.addEventListener("mouseleave", () => { hovered = null; updateReadout(); });
        g.addEventListener("focus", () => { hovered = row; updateReadout(); });
        g.addEventListener("blur", () => { hovered = null; updateReadout(); });
        g.addEventListener("click", () => selectTicker(row.ticker, true));
        g.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            selectTicker(row.ticker, true);
          }
        });
        svg.append(g);
      });

      if (!plotRows.length) {
        svg.append(svgNode("text", {
          x: width / 2,
          y: height / 2,
          "text-anchor": "middle",
          class: "vm-axis-title",
        }, "No companies match the current filter."));
      }

      chartEl.replaceChildren(svg);
    }

    function renderTable() {
      const list = [...visibleRows()];
      list.sort((a, b) => {
        if (sortKey === "ticker") {
          return sortDir === "asc" ? a.ticker.localeCompare(b.ticker) : b.ticker.localeCompare(a.ticker);
        }
        const av = a[sortKey];
        const bv = b[sortKey];
        const aOk = isFiniteNum(av);
        const bOk = isFiniteNum(bv);
        // Always sort missing values last (L003: never coerce null to 0).
        if (!aOk && !bOk) return a.ticker.localeCompare(b.ticker);
        if (!aOk) return 1;
        if (!bOk) return -1;
        return sortDir === "asc" ? av - bv : bv - av;
      });

      tbody.replaceChildren();
      if (!list.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 5;
        td.textContent = "No companies match the current filter.";
        tr.append(td);
        tbody.append(tr);
        return;
      }

      list.forEach((row) => {
        const tr = document.createElement("tr");
        tr.dataset.ticker = row.ticker;
        tr.dataset.selected = String(row === selected);
        if (isGarp(row)) tr.dataset.garp = "true";

        const tdName = document.createElement("td");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "vm-table-company";
        btn.textContent = row.ticker;
        btn.setAttribute("aria-pressed", String(row === selected));
        btn.addEventListener("click", () => selectTicker(row.ticker));
        tdName.append(btn);
        tr.append(tdName);

        [fmtPe(row.pe), fmtMultiple(row.relativePe), fmtPct(row.epsGrowth5y), fmtPeg(row.peg)].forEach((val, idx) => {
          const td = document.createElement("td");
          td.textContent = val;
          if (idx === 2 && isFiniteNum(row.epsGrowth5y)) {
            td.className = row.epsGrowth5y >= GARP_GROWTH_MIN ? "rpe-pos" : row.epsGrowth5y < 0 ? "rpe-neg" : "";
          }
          if (val === "Not available") td.classList.add("rpe-muted");
          tr.append(td);
        });
        tbody.append(tr);
      });
    }

    function selectTicker(ticker, restoreFocus = false) {
      selected = rows.find((r) => r.ticker === ticker) || null;
      picker.value = selected?.ticker || "";
      showDetails();
      renderTable();
      drawChart();
      if (restoreFocus && selected) {
        Array.from(chartEl.querySelectorAll(".rpe-point"))
          .find((pt) => pt.dataset.ticker === selected.ticker)
          ?.focus({ preventScroll: true });
      }
    }

    explorer.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        filter = btn.dataset.filter;
        explorer.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        drawChart();
        renderTable();
      });
    });

    explorer.querySelectorAll("[data-ymode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        yMode = btn.dataset.ymode;
        explorer.querySelectorAll("[data-ymode]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        drawChart();
      });
    });

    explorer.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        view = btn.dataset.view;
        explorer.querySelector("#rpe-chart-panel").hidden = view !== "chart";
        explorer.querySelector("#rpe-table-panel").hidden = view !== "table";
        yModeGroup.hidden = view !== "chart";
        explorer.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        drawChart();
      });
    });

    explorer.querySelectorAll("thead button[data-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.sort;
        if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
        else {
          sortKey = key;
          sortDir = key === "epsGrowth5y" ? "desc" : "asc";
        }
        explorer.querySelectorAll("thead button[data-sort]").forEach((b) => {
          if (b === btn) b.setAttribute("aria-sort", sortDir === "asc" ? "ascending" : "descending");
          else b.removeAttribute("aria-sort");
        });
        renderTable();
      });
    });

    picker.addEventListener("change", () => selectTicker(picker.value));
    searchInput.addEventListener("input", () => {
      searchTerm = searchInput.value;
      const matches = visibleRows();
      if (matches.length === 1) selected = matches[0];
      showDetails();
      drawChart();
      renderTable();
    });

    // Mount into the chart card (preserving .chart-reader-caption & freshness!)
    card.querySelector(".chart-reader-frame").before(explorer);
    card.classList.add("rpe-enhanced");
    const captionH3 = card.querySelector(".chart-reader-caption h3");
    const captionP = card.querySelector(".chart-reader-caption p");
    if (captionH3) captionH3.textContent = "Relative P/E vs. 5-year EPS growth";
    if (captionP) captionP.textContent = "Compare each stock’s valuation multiple against the S&P 500 alongside five-year earnings growth.";

    showDetails();
    renderTable();
    drawChart();

    window.addEventListener("bayesdemon:focus-ticker", (event) => {
      const detail = event.detail || {};
      if (detail.cardId && detail.cardId !== CARD_ID) return;
      const want = String(detail.ticker || "").trim().toUpperCase();
      if (!want) return;
      const match = rows.find((r) => r.ticker.toUpperCase() === want || r.ticker.toUpperCase().replace(/\./g, "-") === want.replace(/\./g, "-"));
      if (!match) return;
      filter = "all";
      searchTerm = "";
      searchInput.value = "";
      explorer.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === "all")));
      selectTicker(match.ticker, false);
    });

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => {
        if (Math.round(chartEl.clientWidth) !== lastWidth) drawChart();
      }).observe(chartEl);
    } else {
      window.addEventListener("resize", drawChart);
    }

    // Upgrade the gallery preview card with a crisp dark mini-quadrant SVG + live summary
    const previewOpen = document.querySelector('#gallery-portfolio .chart-preview-open[aria-label*="Valuation relative to earnings history"]');
    const preview = previewOpen?.closest(".chart-preview");
    if (preview) {
      const thumb = preview.querySelector(".chart-preview-thumb");
      if (thumb) {
        thumb.dataset.surface = "dark";
        delete thumb.dataset.crop;
        thumb.replaceChildren(buildMiniPreviewSvg(plottable));
      }
      const summary = document.createElement("span");
      summary.className = "vm-preview-summary";
      summary.textContent = `${garpCount} of ${plottable.length} companies trade below S&P 500 P/E with ≥10% 5Y growth.`;
      const anchor = preview.querySelector(".chart-preview-footer") || preview.querySelector(".chart-preview-prompt");
      anchor?.before(summary);
      const prompt = preview.querySelector(".chart-preview-prompt");
      if (prompt) {
        prompt.removeAttribute("aria-hidden");
        prompt.textContent = "Interactive →";
      }
    }
  }

  async function load() {
    const card = document.getElementById(CARD_ID);
    if (!card?.querySelector(".chart-reader-frame")) return;
    try {
      const response = await fetch(DATA_URL, { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (
        data?.schemaVersion !== 1 ||
        !isFiniteNum(data?.benchmark?.pe) ||
        data.benchmark.pe <= 0 ||
        !Array.isArray(data.companies) ||
        !data.companies.length ||
        data.companies.some(
          (row) =>
            typeof row?.ticker !== "string" ||
            !isFiniteNum(row.pe) ||
            row.pe <= 0 ||
            !isFiniteNum(row.relativePe) ||
            row.relativePe <= 0
        )
      ) {
        throw new Error("Invalid relative P/E payload");
      }
      mount(card, data);
    } catch (err) {
      // Keep the static PNG and reading notes cleanly usable on failure.
      card.classList.remove("rpe-enhanced");
      card.querySelector(".rpe-explorer")?.remove();
      console.warn("Interactive Relative P/E explorer unavailable; using static chart.", err);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (window.onFirstSectionOpen) window.onFirstSectionOpen("portfolio", load);
    else load();
  });
})();
