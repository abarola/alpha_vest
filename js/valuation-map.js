/* Progressive enhancement for Free Cash Flow Yield vs. Valuation. Zero external chart dependencies. */
(() => {
  const cardId = "chart-portfolio_company_valuation_map_yahoo_ttm";
  const FOCUS_X_MAX = 100;
  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const percent = (value) => (isNum(value) ? `${(value * 100).toFixed(1)}%` : "Not available");
  const multiple = (value) => (isNum(value) ? `${value.toFixed(1)}×` : "Not available");
  const deltaPp = (value) => (isNum(value) ? `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)} pp` : "Not available");
  const date = (value) => value ? new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).format(new Date(value)) : "Not available";
  const svgNode = (tag, attributes = {}, content) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
    if (content != null) node.textContent = content;
    return node;
  };

  function buildMiniPreviewSvg(rows, reference, matches) {
    const svg = svgNode("svg", { viewBox: "0 0 320 200", class: "rpe-mini-svg", "aria-hidden": "true" });
    svg.append(svgNode("rect", { x: 0, y: 0, width: 320, height: 200, fill: "var(--chart-bg, #121a20)" }));
    const pad = { l: 32, r: 16, t: 22, b: 28 };
    const xMin = Math.log10(0.45);
    const xMax = Math.log10(FOCUS_X_MAX * 1.15);
    const yVals = [...rows.map((r) => r.fcfYield * 100), reference.fcfYield * 100];
    const yMin = Math.min(-5, Math.floor(Math.min(...yVals) / 5) * 5);
    const yMax = Math.max(18, Math.ceil(Math.max(...yVals) / 5) * 5);
    const xPos = (v) => pad.l + ((Math.log10(Math.min(FOCUS_X_MAX, Math.max(0.45, v))) - xMin) / (xMax - xMin)) * (320 - pad.l - pad.r);
    const yPos = (v) => pad.t + ((yMax - v) / Math.max(1, yMax - yMin)) * (200 - pad.t - pad.b);

    const rx = Math.max(pad.l, Math.min(320 - pad.r, xPos(reference.priceToBook)));
    const ry = Math.max(pad.t, Math.min(200 - pad.b, yPos(reference.fcfYield * 100)));
    const y0 = yPos(0);

    // Shaded top-left sweet spot (higher FCF yield & lower P/TBV)
    svg.append(svgNode("rect", {
      x: pad.l,
      y: pad.t,
      width: Math.max(0, rx - pad.l),
      height: Math.max(0, ry - pad.t),
      fill: "var(--accent-soft, rgba(108, 214, 196, 0.13))",
    }));

    // Y ticks: 0% and 10%
    [0, 10].forEach((tick) => {
      const py = yPos(tick);
      if (py < pad.t || py > 200 - pad.b) return;
      svg.append(svgNode("line", {
        x1: pad.l,
        x2: 320 - pad.r,
        y1: py.toFixed(1),
        y2: py.toFixed(1),
        stroke: tick === 0 ? "var(--chart-axis, #48606d)" : "var(--chart-grid, rgba(158, 179, 189, 0.14))",
        "stroke-width": 1,
      }));
      svg.append(svgNode("text", { x: pad.l - 4, y: (py + 3).toFixed(1), "text-anchor": "end", fill: "var(--text-muted, #8aa0ab)", "font-size": "7.5", "font-family": "ui-monospace, monospace" }, `${tick}%`));
    });

    // X ticks: 1x, 10x, 100x
    [1, 10, 100].forEach((tick) => {
      const px = xPos(tick);
      svg.append(svgNode("line", { x1: px.toFixed(1), x2: px.toFixed(1), y1: pad.t, y2: 200 - pad.b, stroke: "var(--chart-grid, rgba(158, 179, 189, 0.12))", "stroke-width": 1 }));
      svg.append(svgNode("text", { x: px.toFixed(1), y: 200 - pad.b + 10, "text-anchor": "middle", fill: "var(--text-muted, #8aa0ab)", "font-size": "7.5", "font-family": "ui-monospace, monospace" }, `${tick}×`));
    });

    // Axis spines
    svg.append(svgNode("line", { x1: pad.l, x2: pad.l, y1: pad.t, y2: 200 - pad.b, stroke: "var(--chart-axis, #3a505b)", "stroke-width": 1 }));
    svg.append(svgNode("line", { x1: pad.l, x2: 320 - pad.r, y1: 200 - pad.b, y2: 200 - pad.b, stroke: "var(--chart-axis, #3a505b)", "stroke-width": 1 }));

    // Reference dashed crosshairs with inline values
    svg.append(svgNode("line", { x1: rx.toFixed(1), x2: rx.toFixed(1), y1: pad.t, y2: 200 - pad.b, stroke: "var(--accent, #6cd6c4)", "stroke-dasharray": "3 3", "stroke-opacity": "0.7" }));
    svg.append(svgNode("line", { x1: pad.l, x2: 320 - pad.r, y1: ry.toFixed(1), y2: ry.toFixed(1), stroke: "var(--accent, #6cd6c4)", "stroke-dasharray": "3 3", "stroke-opacity": "0.7" }));

    rows.forEach((row) => {
      const ok = matches(row);
      const neg = row.fcfYield < 0;
      const cx = xPos(row.priceToBook);
      const cy = Math.max(pad.t + 2, Math.min(200 - pad.b - 2, yPos(row.fcfYield * 100)));
      svg.append(svgNode("circle", {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: ok ? 3.5 : 2.5,
        fill: ok ? "var(--accent, #6cd6c4)" : neg ? "var(--bad-strong, #e07b7b)" : "var(--chart-muted, #78909c)",
        "fill-opacity": ok ? "0.95" : "0.72",
      }));
    });

    svg.append(svgNode("text", { x: pad.l + 4, y: pad.t + 10, fill: "var(--accent, #6cd6c4)", "font-size": "8.5", "font-family": "system-ui, sans-serif", "font-weight": "600" }, "Sweet spot"));
    svg.append(svgNode("text", { x: pad.l, y: 14, fill: "var(--text-secondary, #9eb3bd)", "font-size": "8", "font-family": "system-ui, sans-serif" }, "FCF yield ↑"));
    svg.append(svgNode("text", { x: 320 - pad.r, y: 196, "text-anchor": "end", fill: "var(--text-secondary, #9eb3bd)", "font-size": "8", "font-family": "system-ui, sans-serif" }, "P/TBV (log scale) →"));
    if (y0 < 200 - pad.b - 6 && y0 > pad.t + 6) {
      svg.append(svgNode("text", { x: 320 - pad.r - 2, y: (ry - 3).toFixed(1), "text-anchor": "end", fill: "var(--accent, #6cd6c4)", "font-size": "7.5", "font-family": "ui-monospace, monospace" }, `Ref ${(reference.fcfYield * 100).toFixed(1)}%`));
    }
    return svg;
  }

  function mount(card, data) {
    const rows = data.companies;
    const reference = data.reference;
    const matches = (row) => row.fcfYield > reference.fcfYield && row.priceToBook < reference.priceToBook;
    const improving = (row) => isNum(row.changeVsMedian) && row.changeVsMedian > 0;
    const highFcf = (row) => row.fcfYield >= 0.1;

    const matchingCount = rows.filter(matches).length;
    const improvingCount = rows.filter(improving).length;
    const highFcfCount = rows.filter(highFcf).length;

    let selected = null;
    let hovered = null;
    let view = "chart";
    let filter = "all"; // "all" | "both" | "fcf10" | "improving"
    let xMode = "focused"; // "focused" | "full"
    let searchTerm = "";
    let sortKey = "fcfYield";
    let sortDir = "desc";
    let lastWidth = 0;

    const explorer = document.createElement("div");
    explorer.className = "valuation-explorer rpe-explorer";
    explorer.innerHTML = `
      <div class="vm-insight">
        <strong></strong>
        <p></p>
      </div>
      <div class="rpe-toolbar">
        <div class="rpe-filters" role="group" aria-label="Filter companies">
          <button type="button" data-filter="all" aria-pressed="true">All (${rows.length})</button>
          <button type="button" data-filter="both" aria-pressed="false">Sweet spot (${matchingCount})</button>
          <button type="button" data-filter="fcf10" aria-pressed="false">FCF ≥ 10% (${highFcfCount})</button>
          <button type="button" data-filter="improving" aria-pressed="false">Improving vs. 5Y (${improvingCount})</button>
        </div>
        <div class="rpe-right-controls">
          <div class="vm-switch vm-xmode" role="group" aria-label="Valuation multiple axis range">
            <button type="button" data-xmode="focused" aria-pressed="true">Focused X (≤100×)</button>
            <button type="button" data-xmode="full" aria-pressed="false">Full range</button>
          </div>
          <div class="vm-switch" role="group" aria-label="Valuation view">
            <button type="button" data-view="chart" aria-pressed="true" aria-controls="vm-chart-panel">Chart</button>
            <button type="button" data-view="table" aria-pressed="false" aria-controls="vm-table-panel">Data table</button>
          </div>
        </div>
      </div>
      <div class="rpe-search-row">
        <label class="vm-picker" for="vm-company">Jump to a company
          <select id="vm-company"><option value="">Research overview</option></select>
        </label>
        <label class="vm-picker rpe-search-box" for="vm-search">Filter ticker
          <input id="vm-search" type="search" placeholder="e.g. GOOGL, MSFT, UBER" autocomplete="off" />
        </label>
      </div>
      <div class="vm-layout">
        <div class="vm-plot">
          <div id="vm-chart-panel">
            <div class="chart-readout" aria-live="polite"></div>
            <div class="vm-chart"></div>
            <div class="vm-legend">
              <span><i class="vm-swatch" aria-hidden="true"></i>Sweet spot (&gt;${(reference.fcfYield * 100).toFixed(1)}% FCF &amp; &lt;${reference.priceToBook.toFixed(1)}× P/TBV)</span>
              <span><i class="vm-swatch other" aria-hidden="true"></i>Other positive FCF</span>
              <span><i class="vm-swatch rpe-swatch-neg" aria-hidden="true"></i>Negative FCF yield</span>
              <span class="vm-clip-legend" hidden><i class="vm-swatch rpe-swatch-pin" aria-hidden="true"></i>&gt;100× P/TBV pinned to edge</span>
            </div>
            <p class="vm-hint">Horizontal axis uses a logarithmic scale (each step doubles/multiplies valuation). Hover or select any point for exact figures.</p>
          </div>
          <div id="vm-table-panel" hidden class="vm-table-wrap" role="region" aria-label="Valuation data" tabindex="0">
            <table>
              <caption>Click column headings to sort; select any company for details.</caption>
              <thead>
                <tr>
                  <th scope="col"><button type="button" data-sort="ticker">Company</button></th>
                  <th scope="col"><button type="button" data-sort="fcfYield" aria-sort="descending">FCF yield</button></th>
                  <th scope="col"><button type="button" data-sort="priceToBook">P / TBV</button></th>
                  <th scope="col"><button type="button" data-sort="changeVsMedian">vs. 5Y med</button></th>
                  <th scope="col">Sweet spot</th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </div>
        <aside class="vm-detail" aria-label="Selection details" aria-live="polite" aria-atomic="true"></aside>
      </div>
      <p class="vm-footnote"></p>
      <details class="vm-method"><summary>Definitions &amp; source</summary>
        <p><strong>Cash-flow yield</strong> is the last 12 months of free cash flow divided by market value. A higher yield means more cash generated relative to the share price; it is not a forecast return.</p>
        <p><strong>Price / tangible book</strong> compares market value with book equity after subtracting intangible assets. The horizontal axis uses a logarithmic scale: 1× to 10× is the same distance as 10× to 100×. <em>Focused X</em> pins extreme asset-light multiples above 100× at the right edge so core valuations stay legible; switch to <em>Full range</em> to plot all unclipped values.</p>
        <p><strong>The shaded sweet spot</strong> combines a cash-flow yield above the portfolio reference (${percent(reference.fcfYield)}) with a price / tangible book multiple below it (${multiple(reference.priceToBook)}).</p>
        <p>Plotted companies span the tracked research universe (uniform markers, no personal weights exported). Cash flow can be cyclical, and tangible book is less informative for asset-light businesses. Compare businesses in context before drawing a valuation conclusion. Companies without positive price / tangible book or available cash-flow yield cannot be plotted.</p>
        <p>Source: Yahoo Finance trailing-12-month cash flow, financials database, and portfolio-weighted reference thresholds. The retrieval date refers to cash-flow data; reporting periods vary by company.</p>
        <a href="images/portfolio_performance/portfolio_company_valuation_map_yahoo_ttm.png" target="_blank" rel="noopener">View original chart ↗</a>
      </details>`;

    explorer.querySelector(".vm-insight strong").textContent = `${matchingCount} of ${rows.length} research companies improve both portfolio refs: FCF yield above ${percent(reference.fcfYield)} and P/TBV below ${multiple(reference.priceToBook)}.`;
    explorer.querySelector(".vm-insight p").textContent = `Dashed lines mark portfolio-weighted FCF yield and P/TBV benchmarks. Top-left highlights candidates that lift cash-flow yield while lowering tangible-book valuation.`;

    const picker = explorer.querySelector("#vm-company");
    [...rows].sort((a, b) => a.ticker.localeCompare(b.ticker)).forEach((row) => {
      const option = document.createElement("option");
      option.value = row.ticker;
      option.textContent = `${row.ticker} (${percent(row.fcfYield)} · ${multiple(row.priceToBook)})`;
      picker.append(option);
    });

    const retrievedDates = rows.map((row) => row.retrievedAt?.slice(0, 10)).filter(Boolean).sort();
    const retrieval = retrievedDates.length ? (retrievedDates[0] === retrievedDates.at(-1)
      ? date(retrievedDates[0]) : `${date(retrievedDates[0])}–${date(retrievedDates.at(-1))}`) : "unavailable";
    explorer.querySelector(".vm-footnote").textContent = `Cash-flow data retrieved ${retrieval} · ${rows.length} companies shown${data.excludedCount ? ` · ${data.excludedCount} excluded: missing yield or non-positive valuation multiple` : ""}. These comparisons support research; they do not establish that a company is undervalued.`;

    const searchInput = explorer.querySelector("#vm-search");
    const detail = explorer.querySelector(".vm-detail");
    const readoutEl = explorer.querySelector(".chart-readout");
    const chart = explorer.querySelector(".vm-chart");
    const tbody = explorer.querySelector("tbody");
    const clipLegend = explorer.querySelector(".vm-clip-legend");
    const xModeGroup = explorer.querySelector(".vm-xmode");

    function visibleRows() {
      const term = searchTerm.trim().toUpperCase();
      return rows.filter((row) => {
        if (term && !row.ticker.toUpperCase().includes(term)) return false;
        if (filter === "both") return matches(row);
        if (filter === "fcf10") return highFcf(row);
        if (filter === "improving") return improving(row);
        return true;
      });
    }

    function updateReadout() {
      const target = hovered || selected;
      readoutEl.replaceChildren();
      if (!target) {
        const span = document.createElement("span");
        span.textContent = `Portfolio references: ${percent(reference.fcfYield)} FCF yield · ${multiple(reference.priceToBook)} P/TBV · Hover or click any dot to inspect.`;
        readoutEl.append(span);
        return;
      }
      const strong = document.createElement("strong");
      strong.textContent = target.ticker;
      const meta = document.createElement("span");
      const status = matches(target) ? "Sweet spot" : target.fcfYield < 0 ? "Negative FCF" : target.fcfYield > reference.fcfYield ? "High FCF yield" : target.priceToBook < reference.priceToBook ? "Lower P/TBV" : "Outside sweet spot";
      meta.textContent = `FCF yield ${percent(target.fcfYield)} · P/TBV ${multiple(target.priceToBook)} · vs. 5Y med ${deltaPp(target.changeVsMedian)} · ${status}`;
      readoutEl.append(strong, meta);
    }

    function showDetails() {
      detail.replaceChildren();
      const eyebrow = document.createElement("p");
      eyebrow.className = "vm-eyebrow";
      eyebrow.textContent = selected ? (matches(selected) ? "Sweet spot · Meets both tests" : "Company in focus") : "Start with the references";
      const heading = document.createElement("h4");
      heading.textContent = selected?.ticker || "Research overview";
      const description = document.createElement("p");
      description.textContent = selected
        ? `Cash-flow yield is ${selected.fcfYield > reference.fcfYield ? "above" : selected.fcfYield < reference.fcfYield ? "below" : "at"} the ${percent(reference.fcfYield)} portfolio reference; P/TBV is ${selected.priceToBook < reference.priceToBook ? "below" : selected.priceToBook > reference.priceToBook ? "above" : "at"} ${multiple(reference.priceToBook)}.`
        : "Top-left is the sweet spot: higher free cash flow yield at a lower tangible-book multiple than the portfolio-weighted reference. Select any dot or row to inspect.";
      const metrics = document.createElement("dl");
      const impactText = selected
        ? (matches(selected)
            ? "Improves both FCF yield & P/TBV"
            : selected.fcfYield > reference.fcfYield
              ? "Improves FCF yield only"
              : selected.priceToBook < reference.priceToBook
                ? "Improves P/TBV only"
                : "Below both portfolio refs")
        : "";
      const values = selected ? [
        ["TTM FCF yield", percent(selected.fcfYield)],
        ["Price / tangible book", multiple(selected.priceToBook)],
        ["Yield vs. 5-year median", deltaPp(selected.changeVsMedian)],
        isNum(selected.weight)
          ? ["Weight in covered companies", percent(selected.weight)]
          : ["Portfolio impact", impactText],
      ] : [
        ["Portfolio ref. FCF yield", percent(reference.fcfYield)],
        ["Portfolio ref. P / TBV", multiple(reference.priceToBook)],
        ["In sweet spot", `${matchingCount} of ${rows.length}`],
        ["FCF yield ≥ 10%", `${highFcfCount} of ${rows.length}`],
      ];
      values.forEach(([label, value]) => {
        const group = document.createElement("div");
        const dt = document.createElement("dt");
        const dd = document.createElement("dd");
        dt.textContent = label;
        dd.textContent = value;
        group.append(dt, dd);
        metrics.append(group);
      });
      detail.append(eyebrow, heading, description, metrics);
      if (selected) {
        const period = document.createElement("p");
        period.className = "vm-period";
        period.textContent = `12-month period ending ${date(selected.periodEnd)}.`;
        detail.append(period);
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

    function draw() {
      const width = Math.round(chart.clientWidth);
      if (width < 120 || view !== "chart") return;
      lastWidth = width;
      const height = width < 460 ? 380 : 445;
      const box = { left: 56, right: width - 64, top: 44, bottom: height - 62 };
      const plotRows = visibleRows();

      const minVal = Math.min(0.5, ...rows.map((r) => r.priceToBook), reference.priceToBook);
      const maxVal = Math.max(100, ...rows.map((r) => r.priceToBook), reference.priceToBook);
      const xMinLog = Math.log10(minVal * 0.85);
      const xMaxLog = xMode === "focused"
        ? Math.log10(FOCUS_X_MAX * 1.18)
        : Math.log10(maxVal * 1.2);

      const yAll = [...rows.map((r) => r.fcfYield * 100), reference.fcfYield * 100];
      const yMin = Math.min(-5, Math.floor((Math.min(...yAll) - 1) / 5) * 5);
      const yMax = Math.max(20, Math.ceil((Math.max(...yAll) + 1.5) / 5) * 5);

      const x = (value) => box.left + ((Math.log10(value) - xMinLog) / (xMaxLog - xMinLog)) * (box.right - box.left);
      const y = (value) => box.bottom - ((value - yMin) / (yMax - yMin)) * (box.bottom - box.top);

      const svg = svgNode("svg", { viewBox: `0 0 ${width} ${height}`, role: "group", "aria-labelledby": "vm-svg-title vm-svg-desc" });
      svg.append(svgNode("title", { id: "vm-svg-title" }, "Free cash flow yield versus price to tangible book value"));
      svg.append(svgNode("desc", { id: "vm-svg-desc" }, "Each point is a company. Higher free cash flow yields sit above; lower price-to-tangible-book multiples sit to the left on a logarithmic scale. The shaded top-left quadrant marks companies exceeding both portfolio reference levels."));

      const refX = Math.max(box.left, Math.min(box.right, x(reference.priceToBook)));
      const refY = Math.max(box.top, Math.min(box.bottom, y(reference.fcfYield * 100)));

      // Shaded top-left sweet spot
      svg.append(svgNode("rect", {
        x: box.left,
        y: box.top,
        width: Math.max(0, refX - box.left),
        height: Math.max(0, refY - box.top),
        fill: "var(--good-bg, #13382f)",
        opacity: 0.72,
        "pointer-events": "none",
      }));

      // Y-axis gridlines & labels
      const yStep = yMax - yMin > 35 ? 10 : 5;
      for (let tick = yMin; tick <= yMax; tick += yStep) {
        const py = y(tick);
        svg.append(svgNode("line", {
          x1: box.left,
          x2: box.right,
          y1: py,
          y2: py,
          class: tick === 0 ? "chart-zero-line" : "vm-grid",
        }));
        svg.append(svgNode("line", { x1: box.left - 4, x2: box.left, y1: py, y2: py, class: "chart-axis-spine" }));
        svg.append(svgNode("text", { x: box.left - 8, y: py + 4, "text-anchor": "end", class: "vm-axis-label" }, `${tick}%`));
      }

      // X-axis log gridlines & crisp intermediate ticks
      const candidateTicks = xMode === "focused"
        ? (width < 460 ? [0.5, 1, 2, 5, 10, 20, 50, 100] : [0.5, 1, 2, 5, 10, 20, 50, 100])
        : (width < 480 ? [0.5, 1, 5, 10, 50, 100, 500, 1000] : [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]);
      const xTicks = candidateTicks.filter((t) => {
        const lt = Math.log10(t);
        return lt >= xMinLog + 0.01 && lt <= xMaxLog - 0.01;
      });
      let lastLabelPx = -999;
      xTicks.forEach((tick) => {
        const px = x(tick);
        svg.append(svgNode("line", { x1: px, x2: px, y1: box.top, y2: box.bottom, class: "vm-grid" }));
        svg.append(svgNode("line", { x1: px, x2: px, y1: box.bottom, y2: box.bottom + 5, class: "chart-axis-spine" }));
        if (px - lastLabelPx >= 34) {
          svg.append(svgNode("text", { x: px, y: box.bottom + 20, "text-anchor": "middle", class: "vm-axis-label" }, `${tick}×`));
          lastLabelPx = px;
        }
      });

      // Axis spines
      svg.append(svgNode("line", { x1: box.left, x2: box.left, y1: box.top, y2: box.bottom, class: "chart-axis-spine" }));
      svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: box.bottom, y2: box.bottom, class: "chart-axis-spine" }));

      // Dashed portfolio reference crosshairs + direct inline callout values
      svg.append(svgNode("line", { x1: refX, x2: refX, y1: box.top, y2: box.bottom, class: "rpe-bench-line" }));
      svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: refY, y2: refY, class: "rpe-bench-line" }));
      svg.append(svgNode("text", { x: refX, y: box.top - 7, "text-anchor": "middle", class: "chart-ref-text" }, `Ref ${reference.priceToBook.toFixed(1)}×`));
      svg.append(svgNode("text", { x: box.right + 6, y: refY + 4, class: "chart-ref-text" }, `Ref ${(reference.fcfYield * 100).toFixed(1)}%`));

      // Axis titles & quadrant caption
      svg.append(svgNode("text", { x: box.left, y: 18, class: "vm-axis-title" }, "TTM Free Cash Flow Yield (%) ↑"));
      svg.append(svgNode("text", { x: box.left + 8, y: box.top + 16, class: "rpe-zone-label" }, "Sweet spot"));
      svg.append(svgNode("text", { x: (box.left + box.right) / 2, y: height - 14, "text-anchor": "middle", class: "vm-axis-title" }, width < 430 ? "← Cheaper · P/TBV (log) · Richer →" : "← Cheaper · Price / Tangible Book (log scale) · Richer →"));

      // Plot points (paint sweet spot above normal, selected last)
      let clippedCount = 0;
      const ordered = [...plotRows].sort((a, b) => {
        const sA = a === selected ? 2 : matches(a) ? 1 : 0;
        const sB = b === selected ? 2 : matches(b) ? 1 : 0;
        return sA - sB;
      });

      // Compute collision-free direct labels for selected + sweet spot tickers
      const placedBoxes = [
        // Reserve quadrant label box
        { x1: box.left + 4, y1: box.top + 2, x2: box.left + 92, y2: box.top + 22 },
      ];
      const labelPriority = [...plotRows]
        .sort((a, b) => (b === selected) - (a === selected) || (matches(b) - matches(a)) || (b.fcfYield - a.fcfYield));
      const labeledTickers = new Set();
      const labelCoords = new Map();
      const maxAutoLabels = plotRows.length <= 20 ? 16 : 12;
      let autoCount = 0;

      labelPriority.forEach((row) => {
        const isSel = row === selected;
        if (!isSel && autoCount >= maxAutoLabels) return;
        const shouldTry = isSel || matches(row) || row.fcfYield < 0 || plotRows.length <= 16;
        if (!shouldTry) return;
        const clipped = xMode === "focused" && row.priceToBook > FOCUS_X_MAX;
        const cx = clipped ? box.right - 5 : x(row.priceToBook);
        const cy = y(row.fcfYield * 100);
        const labelW = row.ticker.length * 7.2 + 8;
        const labelH = 14;
        const candidates = [
          { dx: 10, dy: -6, anchor: "start" },
          { dx: -10, dy: -6, anchor: "end" },
          { dx: 10, dy: 12, anchor: "start" },
          { dx: -10, dy: 12, anchor: "end" },
          { dx: 0, dy: -12, anchor: "middle" },
        ];
        for (const c of candidates) {
          const lx = cx + c.dx;
          const ly = cy + c.dy;
          const bx1 = c.anchor === "start" ? lx : c.anchor === "end" ? lx - labelW : lx - labelW / 2;
          const bx2 = bx1 + labelW;
          const by1 = ly - labelH + 3;
          const by2 = ly + 3;
          if (bx1 < box.left + 2 || bx2 > box.right - 2 || by1 < box.top + 2 || by2 > box.bottom - 2) continue;
          const collides = !isSel && placedBoxes.some((b) => !(bx2 < b.x1 || bx1 > b.x2 || by2 < b.y1 || by1 > b.y2));
          if (!collides) {
            placedBoxes.push({ x1: bx1 - 2, y1: by1 - 1, x2: bx2 + 2, y2: by2 + 1 });
            labeledTickers.add(row.ticker);
            labelCoords.set(row.ticker, { x: lx, y: ly, anchor: c.anchor });
            if (!isSel) autoCount += 1;
            break;
          }
        }
      });

      ordered.forEach((row) => {
        const active = row === selected;
        const clipped = xMode === "focused" && row.priceToBook > FOCUS_X_MAX;
        if (clipped) clippedCount += 1;
        const cx = clipped ? box.right - 5 : x(row.priceToBook);
        const cy = y(row.fcfYield * 100);
        const ok = matches(row);
        const neg = row.fcfYield < 0;
        const fill = ok ? "var(--accent, #6cd6c4)" : neg ? "var(--bad-strong, #e07b7b)" : "var(--chart-muted, #8098a5)";
        const opacity = selected && !active ? 0.36 : 0.95;

        const group = svgNode("g", {
          class: "vm-point",
          tabindex: "0",
          role: "button",
          "data-ticker": row.ticker,
          "aria-pressed": String(active),
          "aria-label": `${row.ticker}: free cash flow yield ${percent(row.fcfYield)}, price to tangible book ${multiple(row.priceToBook)}. ${ok ? "In sweet spot." : "Outside sweet spot."}`,
        });
        group.append(svgNode("circle", { cx, cy, r: 13, fill: "transparent" }));
        if (clipped) {
          const r = active ? 7.2 : 5.4;
          group.append(svgNode("polygon", {
            points: `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`,
            class: "vm-dot",
            fill,
            stroke: "var(--text, #f1f6f4)",
            "stroke-width": active ? 2.2 : 1.1,
            opacity,
          }));
        } else {
          group.append(svgNode("circle", {
            cx,
            cy,
            r: active ? 7.8 : ok ? 5.6 : 4.6,
            class: "vm-dot",
            fill,
            opacity,
          }));
        }

        if (labeledTickers.has(row.ticker)) {
          const pos = labelCoords.get(row.ticker);
          group.append(svgNode("text", {
            x: pos.x,
            y: pos.y,
            "text-anchor": pos.anchor,
            class: active ? "vm-point-label vm-point-label--active" : "vm-point-label",
          }, row.ticker));
        }

        group.addEventListener("mouseenter", () => { hovered = row; updateReadout(); });
        group.addEventListener("mouseleave", () => { hovered = null; updateReadout(); });
        group.addEventListener("focus", () => { hovered = row; updateReadout(); });
        group.addEventListener("blur", () => { hovered = null; updateReadout(); });
        group.addEventListener("click", () => choose(row.ticker, true));
        group.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); choose(row.ticker, true); }
        });
        svg.append(group);
      });

      if (!plotRows.length) {
        svg.append(svgNode("text", { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, "text-anchor": "middle", class: "vm-axis-title" }, "No companies match the current filter."));
      }

      clipLegend.hidden = clippedCount === 0;
      const prevStrip = chart.querySelector(":scope > .bd-zoom-strip");
      chart.replaceChildren(...(prevStrip ? [prevStrip, svg] : [svg]));
    }

    function renderTable() {
      const list = [...visibleRows()].sort((a, b) => {
        if (sortKey === "ticker") {
          return sortDir === "asc" ? a.ticker.localeCompare(b.ticker) : b.ticker.localeCompare(a.ticker);
        }
        const av = a[sortKey];
        const bv = b[sortKey];
        const aOk = isNum(av);
        const bOk = isNum(bv);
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
        const nameCell = document.createElement("td");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "vm-table-company";
        button.textContent = row.ticker;
        button.setAttribute("aria-pressed", String(row === selected));
        button.addEventListener("click", () => choose(row.ticker));
        nameCell.append(button);
        tr.append(nameCell);

        const cells = [
          { text: percent(row.fcfYield), cls: row.fcfYield >= reference.fcfYield ? "rpe-pos" : row.fcfYield < 0 ? "rpe-neg" : "" },
          { text: multiple(row.priceToBook), cls: "" },
          { text: deltaPp(row.changeVsMedian), cls: isNum(row.changeVsMedian) ? (row.changeVsMedian > 0 ? "rpe-pos" : row.changeVsMedian < 0 ? "rpe-neg" : "") : "rpe-muted" },
          { text: matches(row) ? "Yes" : "No", cls: matches(row) ? "rpe-pos" : "rpe-muted" },
        ];
        cells.forEach(({ text, cls }) => {
          const td = document.createElement("td");
          if (cls) td.className = cls;
          td.textContent = text;
          tr.append(td);
        });
        tbody.append(tr);
      });
    }

    function choose(ticker, restoreFocus = false) {
      selected = rows.find((row) => row.ticker === ticker) || null;
      if (selected && filter !== "all" && !visibleRows().includes(selected)) {
        filter = "all";
        explorer.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === "all")));
      }
      picker.value = selected?.ticker || "";
      showDetails();
      renderTable();
      draw();
      if (restoreFocus && selected) {
        Array.from(chart.querySelectorAll(".vm-point")).find((point) => point.dataset.ticker === selected.ticker)?.focus({ preventScroll: true });
      }
    }

    picker.addEventListener("change", () => choose(picker.value));

    searchInput.addEventListener("input", () => {
      searchTerm = searchInput.value;
      const matchesList = visibleRows();
      if (matchesList.length === 1) selected = matchesList[0];
      showDetails();
      draw();
      renderTable();
    });

    explorer.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        filter = btn.dataset.filter;
        explorer.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        draw();
        renderTable();
      });
    });

    explorer.querySelectorAll("[data-xmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        xMode = btn.dataset.xmode;
        explorer.querySelectorAll("[data-xmode]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        draw();
      });
    });

    explorer.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => {
      view = button.dataset.view;
      explorer.querySelector("#vm-chart-panel").hidden = view !== "chart";
      explorer.querySelector("#vm-table-panel").hidden = view !== "table";
      xModeGroup.hidden = view !== "chart";
      explorer.querySelectorAll("[data-view]").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
      draw();
    }));

    explorer.querySelectorAll("thead button[data-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.sort;
        if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
        else {
          sortKey = key;
          sortDir = key === "priceToBook" || key === "ticker" ? "asc" : "desc";
        }
        explorer.querySelectorAll("thead button[data-sort]").forEach((b) => {
          if (b === btn) b.setAttribute("aria-sort", sortDir === "asc" ? "ascending" : "descending");
          else b.removeAttribute("aria-sort");
        });
        renderTable();
      });
    });

    card.querySelector(".chart-reader-frame").before(explorer);
    card.classList.add("valuation-enhanced");
    card.querySelector(".chart-reader-caption h3").textContent = "Free cash flow yield vs. valuation";
    card.querySelector(".chart-reader-caption p").textContent = "Compare trailing-12-month free cash flow yield against price to tangible book value (log scale) relative to portfolio references.";
    choose("");

    window.addEventListener("bayesdemon:focus-ticker", (event) => {
      const evDetail = event.detail || {};
      if (evDetail.cardId && evDetail.cardId !== cardId) return;
      const want = String(evDetail.ticker || "").trim().toUpperCase();
      if (!want) return;
      const match = rows.find((r) => r.ticker.toUpperCase() === want || r.ticker.toUpperCase().replace(/\./g, "-") === want.replace(/\./g, "-"));
      if (match) {
        searchTerm = "";
        searchInput.value = "";
        choose(match.ticker);
      }
    });

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => { if (Math.round(chart.clientWidth) !== lastWidth) draw(); }).observe(chart);
    } else {
      window.addEventListener("resize", draw);
      new MutationObserver(draw).observe(card, { attributes: true, attributeFilter: ["hidden"] });
    }

    const previewOpen = document.querySelector('#gallery-portfolio .chart-preview-open[aria-label*="Free cash flow yield vs. valuation"]');
    const preview = previewOpen?.closest(".chart-preview") || document.querySelector("#gallery-portfolio .chart-preview");
    if (preview) {
      const thumb = preview.querySelector(".chart-preview-thumb");
      if (thumb) {
        thumb.dataset.surface = "dark";
        delete thumb.dataset.crop;
        thumb.replaceChildren(buildMiniPreviewSvg(rows, reference, matches));
      }
      preview.querySelector(".vm-preview-summary")?.remove();
      const summary = document.createElement("span");
      summary.className = "vm-preview-summary";
      summary.textContent = `${matchingCount} of ${rows.length} companies sit in the sweet spot (>${(reference.fcfYield * 100).toFixed(1)}% FCF & <${reference.priceToBook.toFixed(1)}× P/TBV).`;
      const anchor = preview.querySelector(".chart-preview-footer") || preview.querySelector(".chart-preview-prompt");
      anchor.before(summary);
      const prompt = preview.querySelector(".chart-preview-prompt");
      if (prompt) {
        prompt.removeAttribute("aria-hidden");
        prompt.textContent = "Interactive →";
      }
    }
  }

  async function load() {
    const card = document.getElementById(cardId);
    if (!card?.querySelector(".chart-reader-frame")) return;
    try {
      const response = await fetch("data/valuation-map.json", { cache: "no-cache" });
      if (!response.ok) throw new Error("Valuation data unavailable");
      const data = await response.json();
      if (data.schemaVersion !== 1 || !Array.isArray(data.companies) || !data.companies.length ||
          !Number.isFinite(data.reference?.priceToBook) || data.reference.priceToBook <= 0 ||
          !Number.isFinite(data.reference?.fcfYield) || data.companies.some((row) =>
            typeof row.ticker !== "string" || !Number.isFinite(row.priceToBook) || row.priceToBook <= 0 || !Number.isFinite(row.fcfYield))) {
        throw new Error("Invalid valuation data");
      }
      mount(card, data);
    } catch (error) {
      // Keep the existing image and reading notes fully usable when data is unavailable.
      card.classList.remove("valuation-enhanced");
      card.querySelector(".valuation-explorer")?.remove();
      console.warn("Interactive valuation map unavailable; using original chart.", error);
    }
  }
  document.addEventListener("DOMContentLoaded", () => {
    if (window.onFirstSectionOpen) window.onFirstSectionOpen("portfolio", load);
    else load();
  });
})();
