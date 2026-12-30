/* Interactive explorers for CAGR vs. drawdown, VTI distance, composite score, and historical drawdown context.
   Enhances 8 static Matplotlib cards from data/cagr_drawdown.json; falls back cleanly to static PNGs on error. */
(() => {
  const DATA_URL = "data/cagr_drawdown.json";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const DEFAULT_LIMIT = 15;

  const HORIZONS = {
    avg: { key: "avg", short: "Long-run", cagrKey: "cagrAvg", distKey: "distAvg", vtiKey: "cagrAvg" },
    "5y": { key: "5y", short: "5Y", cagrKey: "cagr5y", distKey: "dist5y", vtiKey: "cagr5y" },
    "2y": { key: "2y", short: "2Y", cagrKey: "cagr2y", distKey: "dist2y", vtiKey: "cagr2y" },
  };

  const CARD_CONFIGS = [
    {
      id: "long-run-return-drawdown",
      mode: "scatter",
      horizon: "avg",
      previewLabel: null, // data-preview="link" shortcut card
      title: "Long-run return and drawdown context",
      lead: "Compare average compound annual return against historical drawdown quantile. Lower drawdown quantile marks a deeper pullback relative to each stock’s own history.",
    },
    {
      id: "chart-bubble_chart_CAGR_5Y_invquant_dd",
      mode: "scatter",
      horizon: "5y",
      previewLabel: "5-year returns and drawdown context",
      title: "5-year return and drawdown context",
      lead: "Compare five-year annualized return against current drawdown quantile relative to VTI.",
    },
    {
      id: "chart-bubble_chart_CAGR_2Y_invquant_dd",
      mode: "scatter",
      horizon: "2y",
      previewLabel: "2-year returns and drawdown context",
      title: "2-year return and drawdown context",
      lead: "Compare two-year annualized return against current drawdown quantile relative to VTI.",
    },
    {
      id: "chart-distance_chart_Euclidean_Distances_from_VTI_Average_CAGR_vs_invquant_dd",
      mode: "distance",
      horizon: "avg",
      previewLabel: "Distance from VTI: average returns",
      title: "Distance from VTI · long-run returns",
      lead: "Stocks outperforming VTI on long-run CAGR while sitting in a deeper relative drawdown, ranked by Euclidean distance from VTI.",
    },
    {
      id: "chart-distance_chart_Euclidean_Distances_from_VTI_CAGR_5Y_vs_invquant_dd",
      mode: "distance",
      horizon: "5y",
      previewLabel: "Distance from VTI: 5-year returns",
      title: "Distance from VTI · 5-year returns",
      lead: "Stocks outperforming VTI on 5-year CAGR while sitting in a deeper relative drawdown, ranked by Euclidean distance from VTI.",
    },
    {
      id: "chart-distance_chart_Euclidean_Distances_from_VTI_CAGR_2Y_vs_invquant_dd",
      mode: "distance",
      horizon: "2y",
      previewLabel: "Distance from VTI: 2-year returns",
      title: "Distance from VTI · 2-year returns",
      lead: "Stocks outperforming VTI on 2-year CAGR while sitting in a deeper relative drawdown, ranked by Euclidean distance from VTI.",
    },
    {
      id: "chart-composite_indicator_analysis",
      mode: "composite",
      horizon: "avg",
      previewLabel: "Combined portfolio signals",
      title: "Combined return-and-drawdown signal",
      lead: "Multi-horizon composite score rewarding stocks that consistently appear in the VTI opportunity zone across long-run, 5-year, and 2-year windows.",
    },
    {
      id: "chart-inverse_quantile_dd",
      mode: "drawdown",
      horizon: "avg",
      previewLabel: "Current drawdown in historical context",
      title: "Current drawdown in historical context",
      lead: "Where today’s drawdown sits inside each stock’s own historical distribution. Values near 0 mark unusually deep drawdowns; values near 100 sit near all-time highs.",
    },
  ];

  const isNum = (v) => typeof v === "number" && Number.isFinite(v);

  function fmtPct(v, signed = true) {
    if (!isNum(v)) return "Not available";
    const sign = signed && v > 0 ? "+" : "";
    return `${sign}${v.toFixed(1)}%`;
  }

  function fmtNum(v, digits = 1) {
    if (!isNum(v)) return "Not available";
    return v.toFixed(digits);
  }

  function fmtIsoDate(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }

  function svgNode(tag, attrs = {}, text = "") {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    if (text) el.textContent = text;
    return el;
  }

  function normTicker(t) {
    return String(t || "").trim().toUpperCase();
  }

  function findByTicker(companies, ticker) {
    const want = normTicker(ticker);
    if (!want) return null;
    const alt = want.replace(/\./g, "-");
    return (
      companies.find((c) => normTicker(c.ticker) === want) ||
      companies.find((c) => normTicker(c.ticker).replace(/\./g, "-") === alt) ||
      null
    );
  }

  function drawdownBand(q) {
    if (!isNum(q)) return { label: "Not available", tone: "muted" };
    if (q < 25) return { label: "Deep drawdown", tone: "pos" };
    if (q < 50) return { label: "Moderate pullback", tone: "accent" };
    if (q <= 80) return { label: "Mild pullback", tone: "muted" };
    return { label: "Near high", tone: "neg" };
  }

  function isOpportunity(company, horizonKey, benchmark) {
    const h = HORIZONS[horizonKey];
    const cagr = company[h.cagrKey];
    const vtiCagr = benchmark?.[h.vtiKey];
    const vtiDd = benchmark?.invquantDd;
    return (
      company.ticker !== "VTI" &&
      isNum(cagr) &&
      isNum(company.invquantDd) &&
      isNum(vtiCagr) &&
      isNum(vtiDd) &&
      cagr > vtiCagr &&
      company.invquantDd < vtiDd
    );
  }

  function makeDetailsLink(url) {
    if (!url || !/^\/?stocks\/[A-Z0-9._-]+(?:\.html)?$/.test(url)) return null;
    const a = document.createElement("a");
    a.href = `/${url.replace(/^\/+/, "").replace(/\.html$/, "")}`;
    a.textContent = "Explore fundamentals →";
    return a;
  }

  function appendDetailActions(container, ticker, detailsUrl) {
    if (!ticker || ticker === "VTI") return;
    const actions = document.createElement("div");
    actions.className = "vm-detail-actions";
    const link = makeDetailsLink(detailsUrl);
    if (link) actions.append(link);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "vm-dossier-link";
    btn.textContent = "All 11 signals ↑";
    btn.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("bayesdemon:open-dossier", { detail: { ticker } }));
    });
    actions.append(btn);
    container.append(actions);
  }

  function appendDl(container, pairs) {
    const dl = document.createElement("dl");
    pairs.forEach(([k, v]) => {
      const wrap = document.createElement("div");
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = k;
      dd.textContent = v;
      wrap.append(dt, dd);
      dl.append(wrap);
    });
    container.append(dl);
  }

  // ---- Mini dark SVG previews for the gallery cards ----

  function buildMiniScatterSvg(companies, horizonKey, benchmark) {
    const h = HORIZONS[horizonKey];
    const svg = svgNode("svg", { viewBox: "0 0 320 200", class: "rpe-mini-svg", "aria-hidden": "true" });
    svg.append(svgNode("rect", { x: 0, y: 0, width: 320, height: 200, fill: "var(--chart-bg, #121a20)" }));
    const pad = { l: 32, r: 16, t: 20, b: 26 };
    const xMin = -10;
    const xMax = 65;
    const xPos = (v) => pad.l + (Math.max(0, Math.min(1, (v - xMin) / (xMax - xMin))) * (320 - pad.l - pad.r));
    const yPos = (v) => pad.t + ((1 - Math.max(0, Math.min(100, v)) / 100) * (200 - pad.t - pad.b));
    const vtiCagr = benchmark?.[h.vtiKey];
    const vtiDd = benchmark?.invquantDd;
    const vx = isNum(vtiCagr) ? xPos(vtiCagr) : xPos(15);
    const vy = isNum(vtiDd) ? yPos(vtiDd) : yPos(65);
    // Shaded bottom-right opportunity zone
    svg.append(svgNode("rect", {
      x: vx.toFixed(1),
      y: vy.toFixed(1),
      width: Math.max(0, 320 - pad.r - vx).toFixed(1),
      height: Math.max(0, 200 - pad.b - vy).toFixed(1),
      fill: "var(--accent-soft, rgba(108, 214, 196, 0.12))",
    }));
    // Axis spines
    svg.append(svgNode("line", { x1: pad.l, x2: pad.l, y1: pad.t, y2: 200 - pad.b, stroke: "var(--chart-axis, #3a505b)", "stroke-width": 1 }));
    svg.append(svgNode("line", { x1: pad.l, x2: 320 - pad.r, y1: 200 - pad.b, y2: 200 - pad.b, stroke: "var(--chart-axis, #3a505b)", "stroke-width": 1 }));
    // VTI dashed crosshairs
    svg.append(svgNode("line", { x1: vx.toFixed(1), x2: vx.toFixed(1), y1: pad.t, y2: 200 - pad.b, stroke: "var(--warn-strong, #f0c869)", "stroke-dasharray": "3 3", "stroke-opacity": "0.7" }));
    svg.append(svgNode("line", { x1: pad.l, x2: 320 - pad.r, y1: vy.toFixed(1), y2: vy.toFixed(1), stroke: "var(--warn-strong, #f0c869)", "stroke-dasharray": "3 3", "stroke-opacity": "0.7" }));
    // Exact VTI X and Y axis values
    if (isNum(vtiDd)) {
      svg.append(svgNode("line", { x1: pad.l - 3, x2: pad.l, y1: vy.toFixed(1), y2: vy.toFixed(1), stroke: "var(--warn-strong, #f0c869)", "stroke-width": 1.2 }));
      svg.append(svgNode("text", { x: pad.l - 5, y: (vy + 3).toFixed(1), "text-anchor": "end", fill: "var(--warn-strong, #f0c869)", "font-size": "7.8", "font-family": "ui-monospace, monospace", "font-weight": "700" }, vtiDd.toFixed(1)));
    }
    if (isNum(vtiCagr)) {
      svg.append(svgNode("line", { x1: vx.toFixed(1), x2: vx.toFixed(1), y1: 200 - pad.b, y2: 200 - pad.b + 3, stroke: "var(--warn-strong, #f0c869)", "stroke-width": 1.2 }));
      svg.append(svgNode("text", { x: vx.toFixed(1), y: 200 - pad.b + 12, "text-anchor": "middle", fill: "var(--warn-strong, #f0c869)", "font-size": "7.8", "font-family": "ui-monospace, monospace", "font-weight": "700" }, `${vtiCagr.toFixed(1)}%`));
    }
    svg.append(svgNode("text", { x: pad.l - 5, y: 200 - pad.b + 3, "text-anchor": "end", fill: "var(--chart-muted, #6f8794)", "font-size": "7", "font-family": "ui-monospace, monospace" }, "0"));
    svg.append(svgNode("text", { x: pad.l - 5, y: pad.t + 4, "text-anchor": "end", fill: "var(--chart-muted, #6f8794)", "font-size": "7", "font-family": "ui-monospace, monospace" }, "100"));
    companies.forEach((c) => {
      const cagr = c[h.cagrKey];
      if (!isNum(cagr) || !isNum(c.invquantDd)) return;
      const opp = isOpportunity(c, horizonKey, benchmark);
      const isVti = c.ticker === "VTI";
      svg.append(svgNode("circle", {
        cx: xPos(cagr).toFixed(1),
        cy: yPos(c.invquantDd).toFixed(1),
        r: isVti ? 4.4 : opp ? 3.4 : 2.5,
        fill: isVti ? "var(--warn-strong, #f0c869)" : opp ? "var(--accent, #6cd6c4)" : "var(--chart-muted, #78909c)",
        "fill-opacity": isVti ? "1" : opp ? "0.95" : "0.62",
      }));
    });
    svg.append(svgNode("text", { x: 320 - pad.r - 4, y: 200 - pad.b - 6, "text-anchor": "end", fill: "var(--accent, #6cd6c4)", "font-size": "8.5", "font-family": "system-ui, sans-serif", "font-weight": "600" }, "Opportunity zone"));
    svg.append(svgNode("text", { x: pad.l, y: 13, fill: "var(--text-secondary, #9eb3bd)", "font-size": "8", "font-family": "system-ui, sans-serif" }, `${h.short} CAGR vs. drawdown (VTI)`));
    svg.append(svgNode("text", { x: 320 - pad.r, y: 196, "text-anchor": "end", fill: "var(--text-secondary, #9eb3bd)", "font-size": "7.5", "font-family": "system-ui, sans-serif" }, "CAGR (%) →"));
    return svg;
  }

  function buildMiniBarsSvg(items, { valueKey, maxVal, colorFn, title, subtitle }) {
    const svg = svgNode("svg", { viewBox: "0 0 320 200", class: "rpe-mini-svg", "aria-hidden": "true" });
    svg.append(svgNode("rect", { x: 0, y: 0, width: 320, height: 200, fill: "var(--chart-bg, #121a20)" }));
    svg.append(svgNode("text", { x: 14, y: 18, fill: "var(--text-secondary, #9eb3bd)", "font-size": "8.5", "font-family": "system-ui, sans-serif", "font-weight": "600" }, title));
    if (subtitle) {
      svg.append(svgNode("text", { x: 306, y: 18, "text-anchor": "end", fill: "var(--accent, #6cd6c4)", "font-size": "8.5", "font-family": "system-ui, sans-serif" }, subtitle));
    }
    const top = items.slice(0, 8);
    const barLeft = 64;
    const barMaxW = 210;
    const rowH = 19;
    const startY = 32;
    const denom = maxVal > 0 ? maxVal : 1;
    top.forEach((row, i) => {
      const y = startY + i * rowH;
      const val = row[valueKey];
      const w = Math.max(4, Math.min(barMaxW, (Math.max(0, val) / denom) * barMaxW));
      svg.append(svgNode("text", { x: 14, y: y + 11, fill: "var(--text, #dbe5ea)", "font-size": "9.5", "font-family": "ui-monospace, monospace", "font-weight": "600" }, row.ticker));
      svg.append(svgNode("rect", { x: barLeft, y: y + 3, width: barMaxW, height: 10, rx: 2.5, fill: "var(--chart-grid, rgba(158, 179, 189, 0.12))" }));
      svg.append(svgNode("rect", { x: barLeft, y: y + 3, width: w, height: 10, rx: 2.5, fill: colorFn(row) }));
      svg.append(svgNode("text", { x: 306, y: y + 11, "text-anchor": "end", fill: "var(--text-secondary, #9eb3bd)", "font-size": "8.5", "font-family": "ui-monospace, monospace" }, fmtNum(val, 1)));
    });
    return svg;
  }

  function upgradePreview(previewLabel, miniSvg, summaryText) {
    if (!previewLabel) return;
    const open = document.querySelector(`#gallery-portfolio .chart-preview-open[aria-label*="${CSS.escape(previewLabel)}"]`);
    const preview = open?.closest(".chart-preview");
    if (!preview) return;
    const thumb = preview.querySelector(".chart-preview-thumb");
    if (thumb && miniSvg) {
      thumb.dataset.surface = "dark";
      delete thumb.dataset.crop;
      thumb.replaceChildren(miniSvg);
    }
    preview.querySelector(".vm-preview-summary")?.remove();
    const summary = document.createElement("span");
    summary.className = "vm-preview-summary";
    summary.textContent = summaryText;
    const anchor = preview.querySelector(".chart-preview-footer") || preview.querySelector(".chart-preview-prompt");
    anchor?.before(summary);
    const prompt = preview.querySelector(".chart-preview-prompt");
    if (prompt) {
      prompt.removeAttribute("aria-hidden");
      prompt.textContent = "Interactive →";
    }
  }

  // ---- Mode 1: Interactive Return vs. Drawdown Scatter ----

  function mountScatter(card, cfg, data, registry) {
    const companies = data.companies;
    const benchmark = data.benchmark;
    let horizon = cfg.horizon;
    let view = "chart";
    let filter = "all"; // "all" | "opportunity" | "outperform"
    let xMode = "focused"; // "focused" | "full"
    let selected = null;
    let hovered = null;
    let sortKey = "dist";
    let sortDir = "desc";
    let lastWidth = 0;

    const explorer = document.createElement("div");
    explorer.className = "valuation-explorer rpe-explorer cd-explorer";
    const idPrefix = `cd-${cfg.id}`;

    const asOfText = fmtIsoDate(data.asOf);
    explorer.innerHTML = `
      <div class="vm-header">
        <div class="vm-headline">
          <p class="vm-summary"></p>
          <p class="vm-reference"></p>
        </div>
        <div class="vm-controls rpe-controls">
          <div class="vm-segmented" role="group" aria-label="Return horizon">
            <button type="button" data-horizon="avg" aria-pressed="false">Long-run</button>
            <button type="button" data-horizon="5y" aria-pressed="false">5Y</button>
            <button type="button" data-horizon="2y" aria-pressed="false">2Y</button>
          </div>
          <label class="vm-picker">
            <span>Company</span>
            <select id="${idPrefix}-picker"><option value="">Overview</option></select>
          </label>
          <div class="vm-segmented" role="group" aria-label="Display mode">
            <button type="button" data-view="chart" aria-pressed="true">Chart</button>
            <button type="button" data-view="table" aria-pressed="false">Data table</button>
          </div>
        </div>
      </div>
      <div class="rpe-toolbar">
        <div class="rpe-filters" role="group" aria-label="Filter companies">
          <button type="button" data-filter="all" aria-pressed="true">All</button>
          <button type="button" data-filter="opportunity" aria-pressed="false">Opportunity zone</button>
          <button type="button" data-filter="outperform" aria-pressed="false">CAGR &gt; VTI</button>
        </div>
        <div class="vm-segmented rpe-scale-toggle" role="group" aria-label="CAGR axis range">
          <button type="button" data-xmode="focused" aria-pressed="true">Focused X</button>
          <button type="button" data-xmode="full" aria-pressed="false">Full range</button>
        </div>
      </div>
      <div class="vm-body">
        <div class="vm-stage">
          <div class="cd-chart-panel">
            <div class="chart-readout" aria-live="polite"></div>
            <div class="vm-chart" role="group" aria-label="Return versus drawdown scatter plot"></div>
            <div class="vm-legend" aria-hidden="true">
              <span><i class="vm-swatch vm-swatch-match"></i> Opportunity zone (CAGR &gt; VTI &amp; deeper drawdown)</span>
              <span><i class="vm-swatch cd-swatch-vti"></i> VTI benchmark</span>
              <span><i class="vm-swatch vm-swatch-other"></i> Other stocks</span>
              <span class="rpe-clip-legend" hidden>◆ Outlier pinned to axis edge</span>
            </div>
          </div>
          <div class="cd-table-panel vm-table-wrap" hidden>
            <table class="vm-table">
              <thead>
                <tr>
                  <th scope="col"><button type="button" data-sort="ticker">Ticker</button></th>
                  <th scope="col"><button type="button" data-sort="cagr" class="cd-col-cagr">CAGR</button></th>
                  <th scope="col"><button type="button" data-sort="invquantDd">Drawdown qtl</button></th>
                  <th scope="col"><button type="button" data-sort="dist" aria-sort="descending">VTI dist.</button></th>
                  <th scope="col"><button type="button" data-sort="compositeRank">Composite</button></th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </div>
        <aside class="vm-detail" aria-live="polite"></aside>
      </div>
    `;

    const summaryEl = explorer.querySelector(".vm-summary");
    const refEl = explorer.querySelector(".vm-reference");
    const picker = explorer.querySelector(`#${idPrefix}-picker`);
    const chartPanel = explorer.querySelector(".cd-chart-panel");
    const tablePanel = explorer.querySelector(".cd-table-panel");
    const readoutEl = explorer.querySelector(".chart-readout");
    const chartEl = explorer.querySelector(".vm-chart");
    const tbody = explorer.querySelector("tbody");
    const detailEl = explorer.querySelector(".vm-detail");
    const clipLegend = explorer.querySelector(".rpe-clip-legend");
    const colCagrEl = explorer.querySelector(".cd-col-cagr");

    companies.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.ticker;
      opt.textContent = c.ticker;
      picker.append(opt);
    });

    function plottableRows() {
      const h = HORIZONS[horizon];
      return companies.filter((c) => isNum(c[h.cagrKey]) && isNum(c.invquantDd));
    }

    function visibleRows() {
      const h = HORIZONS[horizon];
      const vtiCagr = benchmark?.[h.vtiKey];
      return plottableRows().filter((c) => {
        if (c.ticker === "VTI") return true;
        if (filter === "opportunity") return isOpportunity(c, horizon, benchmark);
        if (filter === "outperform") return isNum(vtiCagr) && c[h.cagrKey] > vtiCagr;
        return true;
      });
    }

    function updateHeader() {
      const h = HORIZONS[horizon];
      const rows = plottableRows();
      const oppCount = rows.filter((c) => isOpportunity(c, horizon, benchmark)).length;
      const nonBench = rows.filter((c) => c.ticker !== "VTI").length;
      summaryEl.textContent = `${oppCount} of ${nonBench} stocks sit in the ${h.short.toLowerCase()} opportunity zone (higher CAGR & deeper drawdown than VTI).`;
      const vtiCagr = benchmark?.[h.vtiKey];
      const vtiDd = benchmark?.invquantDd;
      refEl.textContent = `VTI benchmark: ${fmtPct(vtiCagr, false)} ${h.short} CAGR · ${fmtNum(vtiDd, 1)} drawdown quantile${asOfText ? ` · Data as of ${asOfText}` : ""}.`;
      colCagrEl.textContent = `${h.short} CAGR`;
      explorer.querySelectorAll("[data-horizon]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.horizon === horizon)));
      explorer.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === filter)));
      explorer.querySelectorAll("[data-xmode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.xmode === xMode)));
    }

    function updateReadout() {
      const h = HORIZONS[horizon];
      const target = hovered || selected;
      readoutEl.replaceChildren();
      if (!target) {
        const span = document.createElement("span");
        span.textContent = `VTI benchmark: ${fmtPct(benchmark?.[h.vtiKey], false)} ${h.short} CAGR · ${fmtNum(benchmark?.invquantDd, 1)} drawdown qtl · Hover or click any dot.`;
        readoutEl.append(span);
        return;
      }
      const strong = document.createElement("strong");
      strong.textContent = target.ticker;
      const meta = document.createElement("span");
      const opp = isOpportunity(target, horizon, benchmark);
      meta.textContent = `${h.short} CAGR ${fmtPct(target[h.cagrKey], false)} · Drawdown qtl ${fmtNum(target.invquantDd, 1)}/100 · VTI dist ${isNum(target[h.distKey]) ? fmtNum(target[h.distKey], 1) : "Outside"}${opp ? " · Opportunity zone" : ""}`;
      readoutEl.append(strong, meta);
    }

    function renderDetail() {
      detailEl.replaceChildren();
      const h = HORIZONS[horizon];
      if (!selected) {
        const oppCount = plottableRows().filter((c) => isOpportunity(c, horizon, benchmark)).length;
        const eyebrow = document.createElement("span");
        eyebrow.className = "vm-eyebrow";
        eyebrow.textContent = "Portfolio context";
        const heading = document.createElement("h4");
        heading.textContent = `${oppCount} stocks in the ${h.short} opportunity zone`;
        const p = document.createElement("p");
        p.textContent = "Select any dot or choose a ticker above to compare long-run, 5-year, and 2-year compounding against current drawdown depth.";
        detailEl.append(eyebrow, heading, p);
        appendDl(detailEl, [
          ["VTI CAGR", fmtPct(benchmark?.[h.vtiKey], false)],
          ["VTI drawdown qtl", fmtNum(benchmark?.invquantDd, 1)],
          ["Covered stocks", String(plottableRows().length)],
        ]);
        updateReadout();
        return;
      }

      const opp = isOpportunity(selected, horizon, benchmark);
      const ddBand = drawdownBand(selected.invquantDd);
      const eyebrow = document.createElement("span");
      eyebrow.className = "vm-eyebrow";
      eyebrow.textContent = selected.ticker === "VTI"
        ? "Benchmark reference"
        : opp
          ? `${h.short} opportunity zone`
          : ddBand.label;
      const heading = document.createElement("h4");
      heading.textContent = selected.ticker;
      const p = document.createElement("p");
      if (selected.ticker === "VTI") {
        p.textContent = "Broad U.S. equity market reference point used to define the opportunity quadrant and Euclidean distance rankings.";
      } else if (opp) {
        p.textContent = `Outperforms VTI on ${h.short.toLowerCase()} CAGR while trading at a deeper historical drawdown quantile (${fmtNum(selected.invquantDd, 1)} vs. VTI ${fmtNum(benchmark?.invquantDd, 1)}).`;
      } else {
        p.textContent = `Currently outside the ${h.short.toLowerCase()} opportunity quadrant. Compare its multi-horizon compounding and drawdown quantile below.`;
      }
      detailEl.append(eyebrow, heading, p);
      appendDl(detailEl, [
        ["Long-run CAGR", fmtPct(selected.cagrAvg, false)],
        ["5Y CAGR", fmtPct(selected.cagr5y, false)],
        ["2Y CAGR", fmtPct(selected.cagr2y, false)],
        ["Drawdown quantile", `${fmtNum(selected.invquantDd, 1)} / 100`],
        [`${h.short} VTI distance`, isNum(selected[h.distKey]) ? fmtNum(selected[h.distKey], 1) : "Outside zone"],
        ["Composite rank", isNum(selected.compositeRank) ? `#${selected.compositeRank} (${selected.presenceCount}/3)` : "Not ranked"],
      ]);
      appendDetailActions(detailEl, selected.ticker, selected.detailsUrl);
      updateReadout();
    }

    function drawChart() {
      if (view !== "chart") return;
      const width = Math.max(300, Math.round(chartEl.clientWidth || 640));
      lastWidth = width;
      const height = width < 480 ? 345 : 405;
      const box = { left: 56, right: width - 66, top: 42, bottom: height - 54 };
      const h = HORIZONS[horizon];
      const rows = visibleRows();

      const cagrVals = rows.map((r) => r[h.cagrKey]).filter(isNum);
      let xMin = -10;
      let xMax = 65;
      if (xMode === "full" && cagrVals.length) {
        xMin = Math.min(-10, Math.floor(Math.min(...cagrVals) / 10) * 10);
        xMax = Math.max(40, Math.ceil(Math.max(...cagrVals) / 10) * 10);
      } else if (cagrVals.length) {
        xMin = Math.max(-25, Math.min(-10, Math.floor(Math.min(...cagrVals) / 10) * 10));
        const highVals = cagrVals.filter((v) => v <= 85);
        xMax = Math.max(45, Math.min(85, Math.ceil(((highVals.length ? Math.max(...highVals) : 65) + 5) / 10) * 10));
      }

      const xScale = (v) => box.left + ((v - xMin) / Math.max(1, xMax - xMin)) * (box.right - box.left);
      const yScale = (v) => box.top + ((100 - Math.max(0, Math.min(100, v))) / 100) * (box.bottom - box.top);

      const svg = svgNode("svg", {
        viewBox: `0 0 ${width} ${height}`,
        role: "img",
        "aria-label": `${h.short} CAGR versus historical drawdown quantile scatter plot`,
      });

      // Shaded opportunity quadrant (CAGR > VTI, invquantDd < VTI)
      const vtiCagr = benchmark?.[h.vtiKey];
      const vtiDd = benchmark?.invquantDd;
      const hasVtiX = isNum(vtiCagr) && vtiCagr >= xMin && vtiCagr <= xMax;
      const vx = hasVtiX ? xScale(vtiCagr) : null;
      const vy = isNum(vtiDd) ? yScale(vtiDd) : null;
      if (isNum(vtiCagr) && isNum(vtiDd)) {
        const clampedVx = Math.max(box.left, Math.min(box.right, xScale(vtiCagr)));
        svg.append(svgNode("rect", {
          x: clampedVx,
          y: vy,
          width: Math.max(0, box.right - clampedVx),
          height: Math.max(0, box.bottom - vy),
          class: "rpe-sweet-spot",
          "pointer-events": "none",
        }));
        svg.append(svgNode("text", {
          x: box.right - 8,
          y: box.bottom - 10,
          "text-anchor": "end",
          class: "rpe-zone-label",
        }, "Opportunity zone"));
      }

      // Horizontal grid lines (0, 25, 50, 75, 100)
      [0, 25, 50, 75, 100].forEach((tick) => {
        const py = yScale(tick);
        svg.append(svgNode("line", {
          x1: box.left,
          x2: box.right,
          y1: py,
          y2: py,
          class: tick === 25 ? "chart-hurdle-10" : "vm-grid",
        }));
        svg.append(svgNode("line", { x1: box.left - 4, x2: box.left, y1: py, y2: py, class: "chart-axis-spine" }));
        if (vy === null || Math.abs(py - vy) >= 15) {
          svg.append(svgNode("text", { x: box.left - 8, y: py + 4, "text-anchor": "end", class: tick === 25 ? "chart-axis-10" : "vm-axis-label" }, String(tick)));
        }
        if (tick === 25) {
          svg.append(svgNode("text", { x: box.right + 6, y: py + 4, class: "chart-hurdle-label-10" }, "Deep <25"));
        }
      });

      // Vertical grid lines
      const step = xMax - xMin > 140 ? 50 : xMax - xMin > 80 || width < 440 ? 20 : 10;
      for (let t = Math.ceil(xMin / step) * step; t <= xMax; t += step) {
        const px = xScale(t);
        svg.append(svgNode("line", { x1: px, x2: px, y1: box.top, y2: box.bottom, class: t === 0 ? "chart-zero-line" : "vm-grid" }));
        svg.append(svgNode("line", { x1: px, x2: px, y1: box.bottom, y2: box.bottom + 5, class: "chart-axis-spine" }));
        if (vx === null || Math.abs(px - vx) >= 36) {
          svg.append(svgNode("text", { x: px, y: box.bottom + 19, "text-anchor": "middle", class: "vm-axis-label" }, `${t}%`));
        }
      }

      // Axis spines
      svg.append(svgNode("line", { x1: box.left, x2: box.left, y1: box.top, y2: box.bottom, class: "chart-axis-spine" }));
      svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: box.bottom, y2: box.bottom, class: "chart-axis-spine" }));

      // VTI crosshairs + highlighted index values directly on BOTH X and Y axes
      if (vx !== null) {
        svg.append(svgNode("line", { x1: vx, x2: vx, y1: box.top, y2: box.bottom, class: "vm-ref-line" }));
        svg.append(svgNode("line", { x1: vx, x2: vx, y1: box.bottom, y2: box.bottom + 6, class: "cd-vti-axis-tick" }));
        svg.append(svgNode("text", { x: vx, y: box.bottom + 19, "text-anchor": "middle", class: "cd-vti-axis-label" }, `${vtiCagr.toFixed(1)}%`));
        svg.append(svgNode("text", { x: vx, y: box.top - 7, "text-anchor": "middle", class: "cd-vti-axis-label" }, `VTI ${vtiCagr.toFixed(1)}%`));
      }
      if (vy !== null) {
        svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: vy, y2: vy, class: "vm-ref-line" }));
        svg.append(svgNode("line", { x1: box.left - 6, x2: box.left, y1: vy, y2: vy, class: "cd-vti-axis-tick" }));
        svg.append(svgNode("text", { x: box.left - 8, y: vy + 4, "text-anchor": "end", class: "cd-vti-axis-label" }, vtiDd.toFixed(1)));
        svg.append(svgNode("text", { x: box.right + 6, y: vy + 4, class: "cd-vti-axis-label" }, `VTI ${vtiDd.toFixed(1)}`));
      }

      svg.append(svgNode("text", { x: box.left, y: 17, class: "vm-axis-title" }, "Drawdown quantile (0 = deepest, 100 = ATH) ↑"));
      svg.append(svgNode("text", { x: (box.left + box.right) / 2, y: height - 11, "text-anchor": "middle", class: "vm-axis-title" }, width < 430 ? `← Lower · ${h.short} CAGR (%) · Higher →` : `← Lower return · ${h.short} CAGR (%) · Higher return →`));

      let clippedCount = 0;
      const ordered = [...rows].sort((a, b) => {
        const rA = a === selected ? 3 : a.ticker === "VTI" ? 2 : isOpportunity(a, horizon, benchmark) ? 1 : 0;
        const rB = b === selected ? 3 : b.ticker === "VTI" ? 2 : isOpportunity(b, horizon, benchmark) ? 1 : 0;
        return rA - rB;
      });

      // Collision-free direct labels for VTI, selected, and top opportunity-zone tickers
      const placedBoxes = [
        { x1: box.right - 122, y1: box.bottom - 22, x2: box.right - 2, y2: box.bottom - 2 },
      ];
      const labelPriority = [...rows]
        .filter((r) => r === selected || r.ticker === "VTI" || isOpportunity(r, horizon, benchmark))
        .sort((a, b) => (b === selected) - (a === selected) || (b.ticker === "VTI") - (a.ticker === "VTI") || (b[h.distKey] ?? -1) - (a[h.distKey] ?? -1));
      const labeled = new Map();
      const maxAuto = rows.length <= 24 ? 14 : 9;
      let autoCount = 0;

      labelPriority.forEach((row) => {
        const mustLabel = row === selected || row.ticker === "VTI";
        if (!mustLabel && autoCount >= maxAuto) return;
        const rawX = row[h.cagrKey];
        const clippedRight = xMode === "focused" && rawX > xMax;
        const clippedLeft = xMode === "focused" && rawX < xMin;
        const cx = clippedRight ? box.right - 5 : clippedLeft ? box.left + 5 : xScale(rawX);
        const cy = yScale(row.invquantDd);
        const labelW = row.ticker.length * 7.0 + 8;
        const labelH = 14;
        const offsets = [
          { dx: 9, dy: -6, anchor: "start" },
          { dx: -9, dy: -6, anchor: "end" },
          { dx: 9, dy: 12, anchor: "start" },
          { dx: -9, dy: 12, anchor: "end" },
        ];
        for (const o of offsets) {
          const lx = cx + o.dx;
          const ly = cy + o.dy;
          const bx1 = o.anchor === "start" ? lx : lx - labelW;
          const bx2 = bx1 + labelW;
          const by1 = ly - labelH + 3;
          const by2 = ly + 3;
          if (bx1 < box.left + 2 || bx2 > box.right - 2 || by1 < box.top + 2 || by2 > box.bottom - 2) continue;
          const collides = !mustLabel && placedBoxes.some((b) => !(bx2 < b.x1 || bx1 > b.x2 || by2 < b.y1 || by1 > b.y2));
          if (!collides) {
            placedBoxes.push({ x1: bx1 - 2, y1: by1 - 1, x2: bx2 + 2, y2: by2 + 1 });
            labeled.set(row.ticker, { x: lx, y: ly, anchor: o.anchor });
            if (!mustLabel) autoCount += 1;
            break;
          }
        }
      });

      ordered.forEach((row) => {
        const isSel = row === selected;
        const isVti = row.ticker === "VTI";
        const opp = isOpportunity(row, horizon, benchmark);
        const rawX = row[h.cagrKey];
        const clippedRight = xMode === "focused" && rawX > xMax;
        const clippedLeft = xMode === "focused" && rawX < xMin;
        const clipped = clippedRight || clippedLeft;
        if (clipped) clippedCount += 1;

        const cx = clippedRight ? box.right - 5 : clippedLeft ? box.left + 5 : xScale(rawX);
        const cy = yScale(row.invquantDd);
        const fill = isVti ? "var(--warn-strong, #f0c869)" : opp ? "var(--accent, #6cd6c4)" : "var(--chart-muted, #8098a5)";
        const opacity = selected && !isSel && !isVti ? 0.34 : 0.95;

        const g = svgNode("g", {
          class: "vm-point rpe-point",
          tabindex: "0",
          role: "button",
          "data-ticker": row.ticker,
          "aria-pressed": String(isSel),
          "aria-label": `${row.ticker}: ${h.short} CAGR ${fmtPct(rawX, false)}, drawdown quantile ${fmtNum(row.invquantDd, 1)}.`,
        });
        g.append(svgNode("circle", { cx, cy, r: 12, fill: "transparent" }));
        if (clipped) {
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
            r: isSel ? 7.5 : isVti ? 6.5 : opp ? 5.2 : 4.2,
            class: "vm-dot",
            fill,
            stroke: isSel || isVti ? "var(--text, #f1f6f4)" : "none",
            "stroke-width": isSel ? 2 : isVti ? 1.4 : 0,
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

      clipLegend.hidden = clippedCount === 0;
      chartEl.replaceChildren(svg);
    }

    function renderTable() {
      const h = HORIZONS[horizon];
      const rows = [...visibleRows()].sort((a, b) => {
        if (sortKey === "ticker") {
          return sortDir === "asc" ? a.ticker.localeCompare(b.ticker) : b.ticker.localeCompare(a.ticker);
        }
        const av = sortKey === "cagr" ? a[h.cagrKey] : sortKey === "dist" ? a[h.distKey] : a[sortKey];
        const bv = sortKey === "cagr" ? b[h.cagrKey] : sortKey === "dist" ? b[h.distKey] : b[sortKey];
        const aOk = isNum(av);
        const bOk = isNum(bv);
        if (!aOk && !bOk) return a.ticker.localeCompare(b.ticker);
        if (!aOk) return 1;
        if (!bOk) return -1;
        return sortDir === "asc" ? av - bv : bv - av;
      });
      tbody.replaceChildren();
      rows.forEach((row) => {
        const tr = document.createElement("tr");
        tr.dataset.ticker = row.ticker;
        tr.dataset.selected = String(row === selected);
        const tdT = document.createElement("td");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "vm-table-company";
        btn.textContent = row.ticker;
        btn.setAttribute("aria-pressed", String(row === selected));
        btn.addEventListener("click", () => selectTicker(row.ticker, false));
        tdT.append(btn);
        tr.append(tdT);
        [
          fmtPct(row[h.cagrKey], false),
          fmtNum(row.invquantDd, 1),
          isNum(row[h.distKey]) ? fmtNum(row[h.distKey], 1) : "—",
          isNum(row.compositeRank) ? `#${row.compositeRank}` : "—",
        ].forEach((val) => {
          const td = document.createElement("td");
          td.textContent = val;
          tr.append(td);
        });
        tbody.append(tr);
      });
    }

    function selectTicker(ticker, fromSvg = false) {
      selected = findByTicker(companies, ticker);
      if (selected && filter !== "all" && !visibleRows().includes(selected)) {
        filter = "all";
        updateHeader();
      }
      picker.value = selected?.ticker || "";
      renderDetail();
      renderTable();
      drawChart();
      if (fromSvg && selected) {
        chartEl.querySelector(`.vm-point[data-ticker="${CSS.escape(selected.ticker)}"]`)?.focus({ preventScroll: true });
      }
    }

    explorer.querySelectorAll("thead button[data-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.sort;
        if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
        else {
          sortKey = key;
          sortDir = key === "ticker" || key === "invquantDd" || key === "compositeRank" ? "asc" : "desc";
        }
        explorer.querySelectorAll("thead button[data-sort]").forEach((b) => {
          if (b === btn) b.setAttribute("aria-sort", sortDir === "asc" ? "ascending" : "descending");
          else b.removeAttribute("aria-sort");
        });
        renderTable();
      });
    });

    picker.addEventListener("change", () => selectTicker(picker.value));
    explorer.querySelectorAll("[data-horizon]").forEach((btn) => {
      btn.addEventListener("click", () => {
        horizon = btn.dataset.horizon;
        updateHeader();
        renderDetail();
        renderTable();
        drawChart();
      });
    });
    explorer.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        filter = btn.dataset.filter;
        updateHeader();
        renderTable();
        drawChart();
      });
    });
    explorer.querySelectorAll("[data-xmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        xMode = btn.dataset.xmode;
        updateHeader();
        drawChart();
      });
    });
    explorer.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        view = btn.dataset.view;
        chartPanel.hidden = view !== "chart";
        tablePanel.hidden = view !== "table";
        explorer.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        if (view === "chart") drawChart();
      });
    });

    card.querySelector(".chart-reader-frame").before(explorer);
    card.classList.add("cd-enhanced");
    const capH3 = card.querySelector(".chart-reader-caption h3");
    const capP = card.querySelector(".chart-reader-caption p");
    if (capH3) capH3.textContent = cfg.title;
    if (capP) capP.textContent = cfg.lead;

    updateHeader();
    renderDetail();
    renderTable();
    drawChart();

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => {
        if (view === "chart" && Math.round(chartEl.clientWidth) !== lastWidth) drawChart();
      }).observe(chartEl);
    } else {
      window.addEventListener("resize", drawChart);
    }

    const oppCount = plottableRows().filter((c) => isOpportunity(c, cfg.horizon, benchmark)).length;
    upgradePreview(
      cfg.previewLabel,
      buildMiniScatterSvg(companies, cfg.horizon, benchmark),
      `${oppCount} stocks sit in the ${HORIZONS[cfg.horizon].short.toLowerCase()} opportunity zone vs. VTI.`
    );

    registry.set(cfg.id, {
      focusTicker(ticker) {
        selectTicker(ticker, false);
      },
    });
  }

  // ---- Mode 2: Interactive Ranked Bar Screeners (Distance / Composite / Drawdown) ----

  function mountRankedScreener(card, cfg, data, registry) {
    const companies = data.companies;
    const benchmark = data.benchmark;
    let horizon = cfg.horizon;
    let consistencyFilter = "all"; // for composite: "all" | "3" | "2" | "1"
    let ddFilter = "all"; // for drawdown: "all" | "deep" | "moderate" | "high"
    let searchTerm = "";
    let expanded = false;
    let selected = null;

    const explorer = document.createElement("div");
    explorer.className = "valuation-explorer ieg-explorer cd-explorer";
    const idPrefix = `cd-${cfg.id}`;
    const asOfText = fmtIsoDate(data.asOf);

    let extraControlsHtml = "";
    if (cfg.mode === "distance") {
      extraControlsHtml = `
        <div class="vm-segmented" role="group" aria-label="Return horizon">
          <button type="button" data-horizon="avg" aria-pressed="false">Long-run</button>
          <button type="button" data-horizon="5y" aria-pressed="false">5Y</button>
          <button type="button" data-horizon="2y" aria-pressed="false">2Y</button>
        </div>
      `;
    } else if (cfg.mode === "composite") {
      extraControlsHtml = `
        <div class="rpe-filters" role="group" aria-label="Horizon consistency">
          <button type="button" data-cons="all" aria-pressed="true">All</button>
          <button type="button" data-cons="3" aria-pressed="false">3/3 horizons</button>
          <button type="button" data-cons="2" aria-pressed="false">2/3</button>
          <button type="button" data-cons="1" aria-pressed="false">1/3</button>
        </div>
      `;
    } else if (cfg.mode === "drawdown") {
      extraControlsHtml = `
        <div class="rpe-filters" role="group" aria-label="Drawdown band">
          <button type="button" data-dd="all" aria-pressed="true">All</button>
          <button type="button" data-dd="deep" aria-pressed="false">Deep &lt;25</button>
          <button type="button" data-dd="moderate" aria-pressed="false">Moderate 25–50</button>
          <button type="button" data-dd="high" aria-pressed="false">Near high &gt;80</button>
        </div>
      `;
    }

    const colHeaders = cfg.mode === "distance"
      ? ["Ticker", "Distance from VTI", "CAGR", "Drawdown qtl"]
      : cfg.mode === "composite"
        ? ["Ticker", "Composite score", "Consistency", "Drawdown qtl"]
        : ["Ticker", "Drawdown quantile (0–100)", "Band", "Long-run CAGR"];

    explorer.innerHTML = `
      <div class="vm-header">
        <div class="vm-headline">
          <p class="vm-summary"></p>
          <p class="vm-reference"></p>
        </div>
        <div class="vm-controls rpe-controls">
          ${extraControlsHtml}
          <label class="rpe-search">
            <span class="sr-only">Filter ticker</span>
            <input id="${idPrefix}-search" type="search" placeholder="Filter ticker…" autocomplete="off" />
          </label>
        </div>
      </div>
      <div class="vm-body">
        <div class="vm-stage">
          <div class="ieg-table-header">
            <span class="cd-count"></span>
            <button type="button" class="cd-expand-btn ieg-expand-btn"></button>
          </div>
          <div class="vm-table-wrap">
            <table class="vm-table ieg-table">
              <thead>
                <tr>
                  <th scope="col">${colHeaders[0]}</th>
                  <th scope="col">${colHeaders[1]}</th>
                  <th scope="col">${colHeaders[2]}</th>
                  <th scope="col">${colHeaders[3]}</th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </div>
        <aside class="vm-detail" aria-live="polite"></aside>
      </div>
    `;

    const summaryEl = explorer.querySelector(".vm-summary");
    const refEl = explorer.querySelector(".vm-reference");
    const searchInput = explorer.querySelector(`#${idPrefix}-search`);
    const countEl = explorer.querySelector(".cd-count");
    const expandBtn = explorer.querySelector(".cd-expand-btn");
    const tbody = explorer.querySelector("tbody");
    const detailEl = explorer.querySelector(".vm-detail");

    function baseRows() {
      if (cfg.mode === "distance") {
        const dk = HORIZONS[horizon].distKey;
        return companies
          .filter((c) => isNum(c[dk]))
          .sort((a, b) => b[dk] - a[dk]);
      }
      if (cfg.mode === "composite") {
        return companies
          .filter((c) => isNum(c.compositeScore))
          .sort((a, b) => (a.compositeRank ?? 9999) - (b.compositeRank ?? 9999));
      }
      return companies
        .filter((c) => isNum(c.invquantDd))
        .sort((a, b) => a.invquantDd - b.invquantDd);
    }

    function filteredRows() {
      const q = normTicker(searchTerm);
      return baseRows().filter((c) => {
        if (q && !normTicker(c.ticker).includes(q)) return false;
        if (cfg.mode === "composite" && consistencyFilter !== "all") {
          return String(c.presenceCount) === consistencyFilter;
        }
        if (cfg.mode === "drawdown") {
          if (ddFilter === "deep") return c.invquantDd < 25;
          if (ddFilter === "moderate") return c.invquantDd >= 25 && c.invquantDd < 50;
          if (ddFilter === "high") return c.invquantDd > 80;
        }
        return true;
      });
    }

    function updateHeader() {
      const all = baseRows();
      if (cfg.mode === "distance") {
        const h = HORIZONS[horizon];
        summaryEl.textContent = `${all.length} stocks rank inside the ${h.short.toLowerCase()} VTI opportunity quadrant.`;
        refEl.textContent = `Higher Euclidean distance combines stronger ${h.short} CAGR and deeper drawdown vs. VTI (${fmtPct(benchmark?.[h.vtiKey], false)}, qtl ${fmtNum(benchmark?.invquantDd, 1)})${asOfText ? ` · Data as of ${asOfText}` : ""}.`;
        explorer.querySelectorAll("[data-horizon]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.horizon === horizon)));
      } else if (cfg.mode === "composite") {
        const consistent3 = all.filter((c) => c.presenceCount === 3).length;
        summaryEl.textContent = `${all.length} ranked stocks · ${consistent3} appear across all 3 return horizons (1.6× consistency multiplier).`;
        refEl.textContent = `Combines VTI distances across long-run, 5Y, and 2Y windows${asOfText ? ` · Data as of ${asOfText}` : ""}.`;
        explorer.querySelectorAll("[data-cons]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cons === consistencyFilter)));
      } else {
        const deep = all.filter((c) => c.invquantDd < 25).length;
        summaryEl.textContent = `${deep} of ${all.length} stocks currently sit in their deepest historical drawdown quartile (<25).`;
        refEl.textContent = `Scale 0 (deepest) → 100 (ATH) · Dotted tick = 25 (deep) · Gold tick = VTI ${fmtNum(benchmark?.invquantDd, 1)}${asOfText ? ` · Data as of ${asOfText}` : ""}.`;
        explorer.querySelectorAll("[data-dd]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dd === ddFilter)));
      }
    }

    function renderDetail() {
      detailEl.replaceChildren();
      const target = selected || filteredRows()[0] || null;
      if (!target) {
        const p = document.createElement("p");
        p.textContent = "No companies match the current filter.";
        detailEl.append(p);
        return;
      }

      const eyebrow = document.createElement("span");
      eyebrow.className = "vm-eyebrow";
      const heading = document.createElement("h4");
      heading.textContent = target.ticker;
      const desc = document.createElement("p");

      if (cfg.mode === "distance") {
        const h = HORIZONS[horizon];
        const dist = target[h.distKey];
        eyebrow.textContent = isNum(dist) ? `${h.short} distance from VTI` : `Outside ${h.short} zone`;
        desc.textContent = isNum(dist)
          ? `Distance ${fmtNum(dist, 1)} from VTI (${fmtPct(target[h.cagrKey], false)} CAGR vs. VTI ${fmtPct(benchmark?.[h.vtiKey], false)}; drawdown quantile ${fmtNum(target.invquantDd, 1)} vs. ${fmtNum(benchmark?.invquantDd, 1)}).`
          : `${target.ticker} is outside the ${h.short.toLowerCase()} VTI opportunity quadrant (either CAGR ≤ VTI or drawdown shallower than VTI).`;
        detailEl.append(eyebrow, heading, desc);
        appendDl(detailEl, [
          ["Long-run distance", isNum(target.distAvg) ? fmtNum(target.distAvg, 1) : "Outside zone"],
          ["5Y distance", isNum(target.dist5y) ? fmtNum(target.dist5y, 1) : "Outside zone"],
          ["2Y distance", isNum(target.dist2y) ? fmtNum(target.dist2y, 1) : "Outside zone"],
          ["Drawdown quantile", `${fmtNum(target.invquantDd, 1)} / 100`],
          ["Composite rank", isNum(target.compositeRank) ? `#${target.compositeRank} (${target.presenceCount}/3)` : "Not ranked"],
        ]);
      } else if (cfg.mode === "composite") {
        eyebrow.textContent = isNum(target.compositeRank)
          ? `Composite rank #${target.compositeRank} · ${target.presenceCount}/3 horizons`
          : "Not ranked in composite";
        desc.textContent = isNum(target.compositeScore)
          ? `Composite score ${fmtNum(target.compositeScore, 1)}, appearing in ${target.presenceCount} of 3 VTI opportunity windows.`
          : `${target.ticker} does not currently sit in any VTI opportunity quadrant across long-run, 5-year, or 2-year windows.`;
        detailEl.append(eyebrow, heading, desc);
        appendDl(detailEl, [
          ["Composite score", fmtNum(target.compositeScore, 1)],
          ["Horizon consistency", isNum(target.presenceCount) ? `${target.presenceCount} of 3` : "0 of 3"],
          ["Long-run distance", isNum(target.distAvg) ? fmtNum(target.distAvg, 1) : "Outside zone"],
          ["5Y distance", isNum(target.dist5y) ? fmtNum(target.dist5y, 1) : "Outside zone"],
          ["2Y distance", isNum(target.dist2y) ? fmtNum(target.dist2y, 1) : "Outside zone"],
          ["Drawdown quantile", `${fmtNum(target.invquantDd, 1)} / 100`],
        ]);
      } else {
        const band = drawdownBand(target.invquantDd);
        eyebrow.textContent = band.label;
        desc.textContent = isNum(target.invquantDd)
          ? `Drawdown quantile ${fmtNum(target.invquantDd, 1)} / 100. Today’s drawdown is deeper than ${(100 - target.invquantDd).toFixed(0)}% of ${target.ticker}’s own historical trading days.`
          : "Historical drawdown quantile is unavailable for this ticker.";
        detailEl.append(eyebrow, heading, desc);
        appendDl(detailEl, [
          ["Drawdown quantile", `${fmtNum(target.invquantDd, 1)} / 100`],
          ["VTI benchmark", `${fmtNum(benchmark?.invquantDd, 1)} / 100`],
          ["Long-run CAGR", fmtPct(target.cagrAvg, false)],
          ["5Y CAGR", fmtPct(target.cagr5y, false)],
          ["2Y CAGR", fmtPct(target.cagr2y, false)],
          ["Composite rank", isNum(target.compositeRank) ? `#${target.compositeRank} (${target.presenceCount}/3)` : "Not ranked"],
        ]);
      }

      appendDetailActions(detailEl, target.ticker, target.detailsUrl);
    }

    function renderTable() {
      const rows = filteredRows();
      if (!selected && rows.length) selected = rows[0];
      const showAll = expanded || searchTerm.trim().length > 0 || rows.length <= DEFAULT_LIMIT;
      const visible = showAll ? rows : rows.slice(0, DEFAULT_LIMIT);
      countEl.textContent = `Showing ${visible.length} of ${rows.length} ${rows.length === 1 ? "company" : "companies"}`;
      expandBtn.hidden = searchTerm.trim().length > 0 || rows.length <= DEFAULT_LIMIT;
      expandBtn.textContent = expanded ? `Show top ${DEFAULT_LIMIT}` : `Show all ${rows.length}`;

      tbody.replaceChildren();
      if (!visible.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 4;
        td.textContent = "No companies match the current filter.";
        tr.append(td);
        tbody.append(tr);
        return;
      }

      const h = HORIZONS[horizon];
      const maxVal = cfg.mode === "distance"
        ? Math.max(10, ...rows.map((r) => Math.min(100, r[h.distKey] || 0)))
        : cfg.mode === "composite"
          ? Math.max(20, ...rows.map((r) => Math.min(160, r.compositeScore || 0)))
          : 100;

      visible.forEach((row) => {
        const tr = document.createElement("tr");
        tr.dataset.ticker = row.ticker;
        tr.dataset.selected = String(row === selected);

        const tdT = document.createElement("td");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "vm-table-company";
        btn.textContent = row.ticker;
        btn.setAttribute("aria-pressed", String(row === selected));
        btn.addEventListener("click", () => {
          selected = row;
          renderTable();
          renderDetail();
        });
        tdT.append(btn);
        tr.append(tdT);

        // Bar cell
        const tdBar = document.createElement("td");
        const barWrap = document.createElement("div");
        barWrap.className = "cd-bar-cell";
        const track = document.createElement("span");
        track.className = "cd-bar-track";
        const fill = document.createElement("span");
        fill.className = "cd-bar-fill";
        const valSpan = document.createElement("span");
        valSpan.className = "cd-bar-val";

        if (cfg.mode === "distance") {
          const v = row[h.distKey];
          const pct = Math.min(100, Math.max(4, (v / maxVal) * 100));
          fill.style.width = `${pct.toFixed(1)}%`;
          fill.dataset.tone = v >= 50 ? "pos" : "accent";
          valSpan.textContent = fmtNum(v, 1);
        } else if (cfg.mode === "composite") {
          const v = row.compositeScore;
          const pct = Math.min(100, Math.max(4, (v / maxVal) * 100));
          fill.style.width = `${pct.toFixed(1)}%`;
          fill.dataset.tone = row.presenceCount === 3 ? "pos" : row.presenceCount === 2 ? "accent" : "muted";
          valSpan.textContent = fmtNum(v, 1);
        } else {
          const v = row.invquantDd;
          fill.style.width = `${Math.max(2, Math.min(100, v)).toFixed(1)}%`;
          fill.dataset.tone = drawdownBand(v).tone;
          valSpan.textContent = fmtNum(v, 1);
          const deepMark = document.createElement("span");
          deepMark.className = "cd-bar-ref";
          deepMark.style.left = "25%";
          deepMark.title = "Deep drawdown threshold (25)";
          track.append(deepMark);
          if (isNum(benchmark?.invquantDd)) {
            const vtiMark = document.createElement("span");
            vtiMark.className = "cd-bar-vti";
            vtiMark.style.left = `${benchmark.invquantDd.toFixed(1)}%`;
            vtiMark.title = `VTI: ${fmtNum(benchmark.invquantDd, 1)}`;
            track.append(vtiMark);
          }
        }
        track.append(fill);
        barWrap.append(track, valSpan);
        tdBar.append(barWrap);
        tr.append(tdBar);

        const td3 = document.createElement("td");
        const td4 = document.createElement("td");
        if (cfg.mode === "distance") {
          td3.textContent = fmtPct(row[h.cagrKey], false);
          td4.textContent = fmtNum(row.invquantDd, 1);
        } else if (cfg.mode === "composite") {
          const badge = document.createElement("span");
          badge.className = "cd-cons-pill";
          badge.dataset.count = String(row.presenceCount || 0);
          badge.textContent = `${row.presenceCount}/3`;
          td3.append(badge);
          td4.textContent = fmtNum(row.invquantDd, 1);
        } else {
          const b = drawdownBand(row.invquantDd);
          const badge = document.createElement("span");
          badge.className = "cd-band-pill";
          badge.dataset.tone = b.tone;
          badge.textContent = b.label;
          td3.append(badge);
          td4.textContent = fmtPct(row.cagrAvg, false);
        }
        tr.append(td3, td4);
        tbody.append(tr);
      });
    }

    searchInput.addEventListener("input", () => {
      searchTerm = searchInput.value;
      const matches = filteredRows();
      if (matches.length === 1) selected = matches[0];
      renderTable();
      renderDetail();
    });

    expandBtn.addEventListener("click", () => {
      expanded = !expanded;
      renderTable();
    });

    explorer.querySelectorAll("[data-horizon]").forEach((btn) => {
      btn.addEventListener("click", () => {
        horizon = btn.dataset.horizon;
        updateHeader();
        renderTable();
        renderDetail();
      });
    });

    explorer.querySelectorAll("[data-cons]").forEach((btn) => {
      btn.addEventListener("click", () => {
        consistencyFilter = btn.dataset.cons;
        updateHeader();
        renderTable();
        renderDetail();
      });
    });

    explorer.querySelectorAll("[data-dd]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ddFilter = btn.dataset.dd;
        updateHeader();
        renderTable();
        renderDetail();
      });
    });

    card.querySelector(".chart-reader-frame").before(explorer);
    card.classList.add("cd-enhanced");
    const capH3 = card.querySelector(".chart-reader-caption h3");
    const capP = card.querySelector(".chart-reader-caption p");
    if (capH3) capH3.textContent = cfg.title;
    if (capP) capP.textContent = cfg.lead;

    updateHeader();
    renderTable();
    renderDetail();

    // Upgrade gallery preview card with dark mini bar SVG + live summary
    const allBase = baseRows();
    if (cfg.mode === "distance") {
      const h = HORIZONS[cfg.horizon];
      const topMax = Math.max(10, ...allBase.slice(0, 8).map((r) => Math.min(120, r[h.distKey] || 0)));
      upgradePreview(
        cfg.previewLabel,
        buildMiniBarsSvg(allBase, {
          valueKey: h.distKey,
          maxVal: topMax,
          colorFn: () => "var(--accent, #6cd6c4)",
          title: `Top ${h.short} distances from VTI`,
          subtitle: `${allBase.length} ranked`,
        }),
        `${allBase.length} stocks outperform VTI with deeper drawdown on ${h.short.toLowerCase()} returns.`
      );
    } else if (cfg.mode === "composite") {
      const consistent3 = allBase.filter((c) => c.presenceCount === 3).length;
      const topMax = Math.max(20, ...allBase.slice(0, 8).map((r) => Math.min(160, r.compositeScore || 0)));
      upgradePreview(
        cfg.previewLabel,
        buildMiniBarsSvg(allBase, {
          valueKey: "compositeScore",
          maxVal: topMax,
          colorFn: (r) => (r.presenceCount === 3 ? "var(--accent, #6cd6c4)" : r.presenceCount === 2 ? "var(--cool-strong, #7ab8d9)" : "var(--chart-muted, #8098a5)"),
          title: "Top composite scores",
          subtitle: `${consistent3} in 3/3`,
        }),
        `${consistent3} stocks score consistently across all 3 return horizons.`
      );
    } else {
      const deepCount = allBase.filter((c) => c.invquantDd < 25).length;
      upgradePreview(
        cfg.previewLabel,
        buildMiniBarsSvg(allBase, {
          valueKey: "invquantDd",
          maxVal: 100,
          colorFn: (r) => (r.invquantDd < 25 ? "var(--accent, #6cd6c4)" : r.invquantDd < 50 ? "var(--cool-strong, #7ab8d9)" : "var(--orange, #e09b7b)"),
          title: "Deepest historical drawdowns",
          subtitle: `${deepCount} below 25`,
        }),
        `${deepCount} of ${allBase.length} stocks trade in their deepest historical drawdown quartile.`
      );
    }

    registry.set(cfg.id, {
      focusTicker(ticker) {
        const hit = findByTicker(companies, ticker);
        if (!hit) return;
        selected = hit;
        consistencyFilter = "all";
        ddFilter = "all";
        const inBase = baseRows().includes(hit);
        searchTerm = inBase ? hit.ticker : "";
        searchInput.value = searchTerm;
        expanded = true;
        updateHeader();
        renderTable();
        renderDetail();
      },
    });
  }

  async function load() {
    const mountable = CARD_CONFIGS.map((cfg) => ({ cfg, card: document.getElementById(cfg.id) }))
      .filter(({ card }) => card?.querySelector(".chart-reader-frame"));
    if (!mountable.length) return;

    try {
      const response = await fetch(DATA_URL, { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (
        data?.schemaVersion !== 1 ||
        !Array.isArray(data.companies) ||
        !data.companies.length ||
        data.companies.some((c) => typeof c?.ticker !== "string")
      ) {
        throw new Error("Invalid cagr_drawdown payload");
      }

      const registry = new Map();
      mountable.forEach(({ cfg, card }) => {
        if (cfg.mode === "scatter") mountScatter(card, cfg, data, registry);
        else mountRankedScreener(card, cfg, data, registry);
      });

      window.addEventListener("bayesdemon:focus-ticker", (event) => {
        const { cardId, ticker } = event.detail || {};
        if (!ticker) return;
        if (cardId && registry.has(cardId)) {
          registry.get(cardId).focusTicker(ticker);
        }
      });
    } catch (err) {
      mountable.forEach(({ card }) => {
        card.classList.remove("cd-enhanced");
        card.querySelector(".cd-explorer")?.remove();
      });
      console.warn("Interactive CAGR/drawdown explorers unavailable; using static charts.", err);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (window.onFirstSectionOpen) window.onFirstSectionOpen("portfolio", load);
    else load();
  });
})();
