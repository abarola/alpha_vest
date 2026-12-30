/* Interactive 4-regime Price Momentum Trend Map & Screener. Zero external dependencies. */
(() => {
  const panel = document.getElementById("momentum");
  if (!panel) return;
  const offlineData = document.getElementById("momentum-data");
  const SVG_NS = "http://www.w3.org/2000/svg";
  const count = (n) => Number.isSafeInteger(n) && n >= 0;
  const validDay = (d) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().startsWith(d);
  const fmtDate = (d) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  const fmtGap = (x) => {
    if (!Number.isFinite(x)) return "—";
    if (Math.abs(x) < 0.05 && x !== 0) return `${x > 0 ? "+" : "−"}<0.05%`;
    return `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(1)}%`;
  };
  const daysBetween = (olderIso, newerIso) => {
    const a = Date.parse(`${olderIso}T00:00:00Z`);
    const b = Date.parse(`${newerIso}T00:00:00Z`);
    return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : 0;
  };
  const svgNode = (tag, attrs = {}, text) => {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    if (text != null) el.textContent = text;
    return el;
  };
  function node(tag, name, text) {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  const REGIMES = [
    {
      id: "uptrend",
      label: "Uptrend",
      short: "Uptrend (3/3)",
      sub: "Price > 100D > 200D",
      color: "var(--accent, #6cd6c4)",
      tone: "pos",
    },
    {
      id: "pullback",
      label: "Pullback in uptrend",
      short: "Pullback in uptrend",
      sub: "100D > 200D · dipped < 100D",
      color: "var(--cool-strong, #7ab8d9)",
      tone: "accent",
    },
    {
      id: "recovery",
      label: "Early recovery",
      short: "Early recovery",
      sub: "Price > 100D · 100D ≤ 200D",
      color: "var(--warn-strong, #e8b85a)",
      tone: "warn",
    },
    {
      id: "downtrend",
      label: "Downtrend",
      short: "Downtrend (0/3)",
      sub: "Price ≤ 100D ≤ 200D",
      color: "var(--bad-strong, #e07b7b)",
      tone: "neg",
    },
  ];
  const REGIME_MAP = new Map(REGIMES.map((r) => [r.id, r]));

  function classifyRegime(gaps) {
    const aboveShort = gaps[0] > 0;
    const trendUp = gaps[2] > 0;
    if (trendUp && aboveShort) return "uptrend";
    if (trendUp && !aboveShort) return "pullback";
    if (!trendUp && aboveShort) return "recovery";
    return "downtrend";
  }

  function stretchTag(gapShort) {
    if (gapShort >= 20) return "Extended (≥ +20% vs 100D)";
    if (gapShort <= -20) return "Deeply stretched (≤ −20% vs 100D)";
    if (gapShort >= 0) return "Above 100D MA";
    return "Below 100D MA";
  }

  // Allowlisted tracked research rows. Recompute every comparison from
  // signed gaps and fall back to aggregate overview on inconsistent coverage.
  function trackedRows({ tracked, latest, older, groups }, total) {
    if (!Array.isArray(tracked) || tracked.length !== total) return null;
    const seen = new Set();
    const rows = [];
    let olderCount = 0;
    for (const item of tracked) {
      const { ticker, gaps, day = latest } = item || {};
      if (
        typeof ticker !== "string" ||
        !/^[a-z0-9.^=-]{1,20}$/i.test(ticker) ||
        seen.has(ticker) ||
        !Array.isArray(gaps) ||
        gaps.length !== 3 ||
        !gaps.every(Number.isFinite) ||
        !validDay(day) ||
        day > latest
      ) {
        return null;
      }
      if (day < latest) olderCount++;
      seen.add(ticker);
      const signals = gaps.map(Math.sign);
      rows.push({
        name: ticker,
        day,
        gaps,
        signals,
        score: signals.filter((n) => n > 0).length,
        regime: classifyRegime(gaps),
      });
    }
    if (olderCount !== older) return null;
    for (const group of groups) {
      const members = rows.filter((r) => r.score === group.score);
      if (
        members.length !== group.count ||
        group.above.some(
          (n, i) =>
            members.filter((r) => r.signals[i] > 0).length !== n ||
            members.filter((r) => r.signals[i] === 0).length !== group.ties[i]
        )
      ) {
        return null;
      }
    }
    return rows;
  }

  function normalizeOfflineAssets(assets) {
    return (assets || []).map((a) => ({
      ...a,
      regime: classifyRegime(a.gaps),
    }));
  }

  function buildMiniTrendMapSvg(rows) {
    const svg = svgNode("svg", {
      viewBox: "0 0 320 200",
      class: "rpe-mini-svg",
      "aria-hidden": "true",
      focusable: "false",
    });
    svg.append(svgNode("rect", { x: 0, y: 0, width: 320, height: 200, fill: "var(--chart-bg, #121a20)" }));
    const pad = { l: 28, r: 16, t: 22, b: 26 };
    const xMin = -18;
    const xMax = 24;
    const yMin = -42;
    const yMax = 45;
    const xPos = (v) =>
      pad.l + (Math.max(0, Math.min(1, (v - xMin) / (xMax - xMin))) * (320 - pad.l - pad.r));
    const yPos = (v) =>
      pad.t + ((1 - Math.max(0, Math.min(1, (v - yMin) / (yMax - yMin)))) * (200 - pad.t - pad.b));
    const x0 = xPos(0);
    const y0 = yPos(0);

    // Subtle shaded Pullback-in-uptrend quadrant (bottom-right)
    svg.append(
      svgNode("rect", {
        x: x0.toFixed(1),
        y: y0.toFixed(1),
        width: Math.max(0, 320 - pad.r - x0).toFixed(1),
        height: Math.max(0, 200 - pad.b - y0).toFixed(1),
        fill: "var(--cool-soft, rgba(122, 184, 217, 0.13))",
      })
    );
    // Subtle shaded Uptrend quadrant (top-right)
    svg.append(
      svgNode("rect", {
        x: x0.toFixed(1),
        y: pad.t,
        width: Math.max(0, 320 - pad.r - x0).toFixed(1),
        height: Math.max(0, y0 - pad.t).toFixed(1),
        fill: "var(--accent-soft, rgba(108, 214, 196, 0.09))",
      })
    );

    // Axis spines & 0% crosshairs
    svg.append(svgNode("line", { x1: pad.l, x2: pad.l, y1: pad.t, y2: 200 - pad.b, stroke: "var(--chart-axis, #3a505b)", "stroke-width": 1 }));
    svg.append(svgNode("line", { x1: pad.l, x2: 320 - pad.r, y1: 200 - pad.b, y2: 200 - pad.b, stroke: "var(--chart-axis, #3a505b)", "stroke-width": 1 }));
    svg.append(svgNode("line", { x1: x0.toFixed(1), x2: x0.toFixed(1), y1: pad.t, y2: 200 - pad.b, stroke: "var(--chart-zero, #607c8a)", "stroke-width": 1.1 }));
    svg.append(svgNode("line", { x1: pad.l, x2: 320 - pad.r, y1: y0.toFixed(1), y2: y0.toFixed(1), stroke: "var(--chart-zero, #607c8a)", "stroke-width": 1.1 }));
    svg.append(svgNode("text", { x: pad.l - 4, y: (y0 + 3).toFixed(1), "text-anchor": "end", fill: "var(--text-muted, #8aa0ab)", "font-size": "7.5", "font-family": "ui-monospace, monospace" }, "0%"));
    svg.append(svgNode("text", { x: x0.toFixed(1), y: 200 - pad.b + 10, "text-anchor": "middle", fill: "var(--text-muted, #8aa0ab)", "font-size": "7.5", "font-family": "ui-monospace, monospace" }, "0%"));

    rows.forEach((row) => {
      const reg = REGIME_MAP.get(row.regime);
      svg.append(
        svgNode("circle", {
          cx: xPos(row.gaps[2]).toFixed(1),
          cy: yPos(row.gaps[0]).toFixed(1),
          r: row.regime === "pullback" || row.regime === "uptrend" ? 3.2 : 2.8,
          fill: reg.color,
          "fill-opacity": "0.92",
        })
      );
    });

    svg.append(svgNode("text", { x: 320 - pad.r - 4, y: pad.t + 10, "text-anchor": "end", fill: "var(--accent, #6cd6c4)", "font-size": "8", "font-family": "system-ui, sans-serif", "font-weight": "600" }, "Uptrend"));
    svg.append(svgNode("text", { x: 320 - pad.r - 4, y: 200 - pad.b - 5, "text-anchor": "end", fill: "var(--cool-strong, #7ab8d9)", "font-size": "8", "font-family": "system-ui, sans-serif", "font-weight": "600" }, "Pullback"));
    svg.append(svgNode("text", { x: pad.l + 4, y: pad.t + 10, fill: "var(--warn-strong, #e8b85a)", "font-size": "7.5", "font-family": "system-ui, sans-serif", "font-weight": "600" }, "Recovery"));
    svg.append(svgNode("text", { x: pad.l + 4, y: 200 - pad.b - 5, fill: "var(--bad-strong, #e07b7b)", "font-size": "7.5", "font-family": "system-ui, sans-serif", "font-weight": "600" }, "Downtrend"));
    svg.append(svgNode("text", { x: pad.l, y: 14, fill: "var(--text-secondary, #9eb3bd)", "font-size": "8", "font-family": "system-ui, sans-serif" }, "Price vs 100D ↑"));
    svg.append(svgNode("text", { x: 320 - pad.r, y: 196, "text-anchor": "end", fill: "var(--text-secondary, #9eb3bd)", "font-size": "8", "font-family": "system-ui, sans-serif" }, "100D vs 200D →"));
    return svg;
  }

  function upgradePreviewCard(rows) {
    if (offlineData) return;
    const open = document.querySelector('#gallery-portfolio .chart-preview-open[aria-label*="Price momentum across tracked assets"]');
    const preview = open?.closest(".chart-preview");
    if (!preview) return;
    const thumb = preview.querySelector(".chart-preview-thumb");
    if (thumb) {
      thumb.dataset.surface = "dark";
      delete thumb.dataset.crop;
      thumb.replaceChildren(buildMiniTrendMapSvg(rows));
    }
    const counts = Object.fromEntries(REGIMES.map((r) => [r.id, rows.filter((x) => x.regime === r.id).length]));
    preview.querySelector(".vm-preview-summary")?.remove();
    const summary = document.createElement("span");
    summary.className = "vm-preview-summary";
    summary.textContent = `${counts.uptrend} uptrend · ${counts.pullback} pullbacks in uptrend · ${counts.recovery} early recovery · ${counts.downtrend} downtrend.`;
    const anchor = preview.querySelector(".chart-preview-footer") || preview.querySelector(".chart-preview-prompt");
    anchor?.before(summary);
    const prompt = preview.querySelector(".chart-preview-prompt");
    if (prompt) {
      prompt.removeAttribute("aria-hidden");
      prompt.textContent = "Interactive →";
    }
  }

  let focusController = null;

  function renderAggregateFallback(data) {
    const { groups, latest, report, short, long } = data;
    const total = groups.reduce((s, g) => s + g.count, 0);
    const labels = ["Strong negative", "Negative", "Positive", "Strong positive"];
    panel.replaceChildren();
    panel.append(
      node("p", "mom-meta", `${total} tracked assets · Latest prices ${fmtDate(latest)} · Report ${fmtDate(report)}`)
    );
    const cards = node("div", "mom-cards");
    groups.forEach((g) => {
      const box = node("div", "mom-agg-card");
      box.dataset.score = g.score;
      box.append(
        node("span", "", `${g.score}/3 · ${labels[g.score]}`),
        node("strong", "", `${((100 * g.count) / total).toFixed(1)}%`),
        node("small", "", `${g.count} of ${total} (${short}D / ${long}D)`)
      );
      cards.append(box);
    });
    panel.append(cards);
    panel.closest("figure")?.classList.add("mom-ready");
  }

  function renderInteractive(data, tickers) {
    const { latest, report, short, long } = data;
    const total = tickers.length;
    const counts = Object.fromEntries(
      REGIMES.map((r) => [r.id, tickers.filter((t) => t.regime === r.id).length])
    );

    // Most common non-latest equity close day (e.g. Friday close when BTC traded Sunday)
    const olderDays = tickers.map((t) => t.day).filter((d) => d < latest);
    const equityDay = olderDays.length ? olderDays.sort()[Math.floor(olderDays.length / 2)] : null;
    const dateContext = equityDay && equityDay !== latest
      ? `Latest close ${fmtDate(latest)} (equities ${fmtDate(equityDay)})`
      : `Latest close ${fmtDate(latest)}`;

    let view = "map"; // "map" | "table"
    let regimeFilter = "all"; // "all" | "uptrend" | "pullback" | "recovery" | "downtrend"
    let searchTerm = "";
    let selected = null;
    let hovered = null;
    let sortKey = "gapShort"; // "name" | "regime" | "gapShort" | "gapLong" | "gapSlope" | "day"
    let sortDir = "asc";
    let lastWidth = 0;

    const explorer = document.createElement("div");
    explorer.className = "valuation-explorer rpe-explorer cd-explorer mom-explorer";
    explorer.innerHTML = `
      <div class="vm-header">
        <div class="vm-headline">
          <p class="vm-summary"></p>
          <p class="vm-reference"></p>
        </div>
        <div class="vm-controls rpe-controls">
          <div class="vm-segmented" role="group" aria-label="Momentum view">
            <button type="button" data-view="map" aria-pressed="true">Trend map</button>
            <button type="button" data-view="table" aria-pressed="false">Screener table</button>
          </div>
          <label class="rpe-search">
            <span class="sr-only">Filter ticker</span>
            <input id="mom-search" type="search" placeholder="Filter ticker…" autocomplete="off" />
          </label>
        </div>
      </div>
      <div class="mom-regime-cards" role="group" aria-label="Filter by trend regime"></div>
      <div class="mom-bar" aria-hidden="true"></div>
      <div class="vm-body mom-body">
        <div class="vm-stage">
          <div class="mom-map-panel">
            <div class="chart-readout" aria-live="polite"></div>
            <div class="vm-chart mom-chart" role="group" aria-label="Price momentum four-quadrant trend map"></div>
            <div class="vm-legend" aria-hidden="true">
              <span><i class="vm-swatch" style="background:var(--accent, #6cd6c4)"></i>Uptrend (3/3)</span>
              <span><i class="vm-swatch" style="background:var(--cool-strong, #7ab8d9)"></i>Pullback in uptrend</span>
              <span><i class="vm-swatch" style="background:var(--warn-strong, #e8b85a)"></i>Early recovery</span>
              <span><i class="vm-swatch" style="background:var(--bad-strong, #e07b7b)"></i>Downtrend (0/3)</span>
              <span><i class="chart-line-swatch chart-line-swatch--10"></i>±20% stretch guides</span>
            </div>
            <p class="vm-hint">Right of 0% means rising long-term trend (${short}D &gt; ${long}D). Bottom-right highlights pullbacks inside intact uptrends; top-left marks early reversals reclaiming ${short}D.</p>
          </div>
          <div class="mom-table-panel vm-table-wrap" hidden role="region" aria-label="Price momentum table" tabindex="0">
            <table class="vm-table">
              <thead>
                <tr>
                  <th scope="col"><button type="button" data-sort="name">Ticker</button></th>
                  <th scope="col"><button type="button" data-sort="regime">Regime</button></th>
                  <th scope="col"><button type="button" data-sort="gapShort" aria-sort="ascending">Price vs ${short}D</button></th>
                  <th scope="col"><button type="button" data-sort="gapLong">Price vs ${long}D</button></th>
                  <th scope="col"><button type="button" data-sort="gapSlope">${short}D vs ${long}D</button></th>
                  <th scope="col"><button type="button" data-sort="day">Close</button></th>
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
    const searchInput = explorer.querySelector("#mom-search");
    const cardsEl = explorer.querySelector(".mom-regime-cards");
    const barEl = explorer.querySelector(".mom-bar");
    const mapPanel = explorer.querySelector(".mom-map-panel");
    const tablePanel = explorer.querySelector(".mom-table-panel");
    const readoutEl = explorer.querySelector(".chart-readout");
    const chartEl = explorer.querySelector(".mom-chart");
    const tbody = explorer.querySelector("tbody");
    const detailEl = explorer.querySelector(".vm-detail");

    summaryEl.textContent = `${counts.uptrend} of ${total} assets in uptrend · ${counts.pullback} pulling back inside uptrends · ${counts.recovery} early recovery · ${counts.downtrend} downtrend.`;
    refEl.textContent = `${short}D / ${long}D moving-average regime map · ${dateContext} · Report ${fmtDate(report)}${offlineData ? "" : " · Research & watchlist names (inclusion does not indicate ownership)"}.`;

    REGIMES.forEach((reg) => {
      const n = counts[reg.id];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mom-regime-card";
      btn.dataset.regime = reg.id;
      btn.setAttribute("aria-pressed", "false");
      btn.disabled = n === 0;
      const top = node("span", "mom-rc-title", reg.short);
      const val = node("strong", "mom-rc-val", `${n}`);
      const pct = node("span", "mom-rc-pct", `${((100 * n) / total).toFixed(0)}%`);
      const head = node("div", "mom-rc-num");
      head.append(val, pct);
      const sub = node("small", "mom-rc-sub", reg.sub);
      btn.append(top, head, sub);
      btn.addEventListener("click", () => {
        regimeFilter = regimeFilter === reg.id ? "all" : reg.id;
        updateRegimeButtons();
        drawMap();
        renderTable();
      });
      cardsEl.append(btn);

      if (n > 0) {
        const slice = node("i");
        slice.dataset.regime = reg.id;
        slice.style.flexGrow = String(n);
        barEl.append(slice);
      }
    });

    function updateRegimeButtons() {
      cardsEl.querySelectorAll(".mom-regime-card").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.regime === regimeFilter));
      });
    }

    function visibleRows() {
      const q = searchTerm.trim().toUpperCase();
      return tickers.filter((r) => {
        if (regimeFilter !== "all" && r.regime !== regimeFilter) return false;
        if (q && !r.name.toUpperCase().includes(q)) return false;
        return true;
      });
    }

    function updateReadout() {
      const target = hovered || selected;
      readoutEl.replaceChildren();
      if (!target) {
        const span = document.createElement("span");
        span.textContent = `Click a regime card above to filter, or hover any dot to inspect ${short}D / ${long}D moving-average gaps.`;
        readoutEl.append(span);
        return;
      }
      const reg = REGIME_MAP.get(target.regime);
      const strong = document.createElement("strong");
      strong.textContent = target.name;
      const meta = document.createElement("span");
      meta.textContent = `${reg.label} (${target.score}/3) · vs ${short}D ${fmtGap(target.gaps[0])} · vs ${long}D ${fmtGap(target.gaps[1])} · ${short}D/${long}D ${fmtGap(target.gaps[2])}`;
      readoutEl.append(strong, meta);
    }

    function renderDetail() {
      detailEl.replaceChildren();
      if (!selected) {
        const eyebrow = node("span", "vm-eyebrow", "How to use this map");
        const h4 = node("h4", "", `${counts.pullback} pullbacks in uptrends`);
        const p = node(
          "p",
          "",
          `Start with bottom-right (Pullback in uptrend) for dip entries inside rising ${short}D/${long}D trends, or top-left (Early recovery) for turnaround candidates reclaiming ${short}D. Click any dot or row for details.`
        );
        detailEl.append(eyebrow, h4, p);
        const dl = document.createElement("dl");
        [
          ["Uptrend (3/3)", `${counts.uptrend} of ${total}`],
          ["Pullback in uptrend", `${counts.pullback} of ${total}`],
          ["Early recovery", `${counts.recovery} of ${total}`],
          ["Downtrend (0/3)", `${counts.downtrend} of ${total}`],
          ["Extended (≥ +20% vs 100D)", String(tickers.filter((t) => t.gaps[0] >= 20).length)],
          ["Oversold (≤ −20% vs 100D)", String(tickers.filter((t) => t.gaps[0] <= -20).length)],
        ].forEach(([k, v]) => {
          const wrap = document.createElement("div");
          wrap.append(node("dt", "", k), node("dd", "", v));
          dl.append(wrap);
        });
        detailEl.append(dl);
        updateReadout();
        return;
      }

      const reg = REGIME_MAP.get(selected.regime);
      const eyebrow = node("span", "vm-eyebrow", `${reg.label} · ${selected.score}/3`);
      const h4 = node("h4", "", selected.name);
      let descText = "";
      if (selected.regime === "uptrend") {
        descText =
          selected.gaps[0] >= 20
            ? `Strong uptrend (${fmtGap(selected.gaps[0])} above ${short}D), currently stretched beyond +20% — monitor for consolidation before chasing.`
            : `Healthy uptrend with price ${fmtGap(selected.gaps[0])} above ${short}D and ${short}D ${fmtGap(selected.gaps[2])} above ${long}D.`;
      } else if (selected.regime === "pullback") {
        descText = `Long-term trend remains intact (${short}D ${fmtGap(selected.gaps[2])} above ${long}D), while price pulled back ${fmtGap(selected.gaps[0])} below its ${short}D average.`;
      } else if (selected.regime === "recovery") {
        descText = `Price already reclaimed ${short}D (${fmtGap(selected.gaps[0])}) while ${short}D remains ${fmtGap(selected.gaps[2])} below ${long}D — early turnaround structure.`;
      } else {
        descText = `Full downtrend: price sits ${fmtGap(selected.gaps[0])} below ${short}D and ${fmtGap(selected.gaps[1])} below ${long}D with negative MA slope.`;
      }
      const p = node("p", "", descText);
      detailEl.append(eyebrow, h4, p);

      const staleDays = daysBetween(selected.day, latest);
      const dl = document.createElement("dl");
      [
        [`Price vs ${short}D MA`, fmtGap(selected.gaps[0])],
        [`Price vs ${long}D MA`, fmtGap(selected.gaps[1])],
        [`${short}D vs ${long}D MA`, fmtGap(selected.gaps[2])],
        ["Stretch status", stretchTag(selected.gaps[0])],
        ["Observed close", fmtDate(selected.day) + (staleDays > 4 ? ` (${staleDays}d lag)` : "")],
      ].forEach(([k, v]) => {
        const wrap = document.createElement("div");
        wrap.append(node("dt", "", k), node("dd", "", v));
        dl.append(wrap);
      });
      detailEl.append(dl);

      if (!offlineData) {
        const actions = node("div", "vm-detail-actions");
        const dossierBtn = node("button", "vm-dossier-link", "All 11 signals ↑");
        dossierBtn.type = "button";
        dossierBtn.addEventListener("click", () => {
          window.dispatchEvent(new CustomEvent("bayesdemon:open-dossier", { detail: { ticker: selected.name } }));
        });
        actions.append(dossierBtn);
        detailEl.append(actions);
      }
      updateReadout();
    }

    function drawMap() {
      if (view !== "map") return;
      const width = Math.max(300, Math.round(chartEl.clientWidth || 640));
      lastWidth = width;
      const height = width < 460 ? 370 : 440;
      const box = { left: 56, right: width - 68, top: 36, bottom: height - 56 };

      const allX = tickers.map((r) => r.gaps[2]);
      const allY = tickers.map((r) => r.gaps[0]);
      const xMin = Math.min(-18, Math.floor((Math.min(...allX) - 2) / 5) * 5);
      const xMax = Math.max(24, Math.ceil((Math.max(...allX) + 2) / 5) * 5);
      const yMin = Math.min(-40, Math.floor((Math.min(...allY) - 4) / 10) * 10);
      const yMax = Math.max(40, Math.ceil((Math.max(...allY) + 4) / 10) * 10);

      const x = (v) => box.left + ((v - xMin) / Math.max(1, xMax - xMin)) * (box.right - box.left);
      const y = (v) => box.bottom - ((v - yMin) / Math.max(1, yMax - yMin)) * (box.bottom - box.top);

      const svg = svgNode("svg", {
        viewBox: `0 0 ${width} ${height}`,
        role: "group",
        "aria-label": `Four-quadrant price momentum map comparing ${short}D vs ${long}D slope with price vs ${short}D stretch`,
      });

      const x0 = x(0);
      const y0 = y(0);

      // Subtle quadrant fills (Uptrend top-right + Pullback bottom-right)
      svg.append(
        svgNode("rect", {
          x: x0,
          y: box.top,
          width: Math.max(0, box.right - x0),
          height: Math.max(0, y0 - box.top),
          fill: "var(--accent-soft, rgba(108, 214, 196, 0.06))",
          "pointer-events": "none",
        })
      );
      svg.append(
        svgNode("rect", {
          x: x0,
          y: y0,
          width: Math.max(0, box.right - x0),
          height: Math.max(0, box.bottom - y0),
          fill: "var(--cool-soft, rgba(122, 184, 217, 0.09))",
          "pointer-events": "none",
        })
      );

      // Y gridlines + ±20% stretch guides
      const yStep = yMax - yMin > 90 ? 20 : 10;
      for (let t = Math.ceil(yMin / yStep) * yStep; t <= yMax; t += yStep) {
        const py = y(t);
        const isStretch = t === 20 || t === -20;
        svg.append(
          svgNode("line", {
            x1: box.left,
            x2: box.right,
            y1: py,
            y2: py,
            class: t === 0 ? "chart-zero-line" : isStretch ? "chart-hurdle-10" : "vm-grid",
          })
        );
        svg.append(svgNode("line", { x1: box.left - 4, x2: box.left, y1: py, y2: py, class: "chart-axis-spine" }));
        svg.append(
          svgNode(
            "text",
            {
              x: box.left - 8,
              y: py + 4,
              "text-anchor": "end",
              class: isStretch ? "chart-axis-10" : "vm-axis-label",
            },
            `${t > 0 ? "+" : ""}${t}%`
          )
        );
        if (isStretch) {
          svg.append(
            svgNode(
              "text",
              { x: box.right + 6, y: py + 4, class: "chart-hurdle-label-10" },
              t === 20 ? "Extended" : "Oversold"
            )
          );
        }
      }

      // X gridlines
      const xStep = width < 440 || xMax - xMin > 45 ? 10 : 5;
      for (let t = Math.ceil(xMin / xStep) * xStep; t <= xMax; t += xStep) {
        const px = x(t);
        svg.append(
          svgNode("line", {
            x1: px,
            x2: px,
            y1: box.top,
            y2: box.bottom,
            class: t === 0 ? "chart-zero-line" : "vm-grid",
          })
        );
        svg.append(svgNode("line", { x1: px, x2: px, y1: box.bottom, y2: box.bottom + 5, class: "chart-axis-spine" }));
        svg.append(
          svgNode(
            "text",
            { x: px, y: box.bottom + 19, "text-anchor": "middle", class: "vm-axis-label" },
            `${t > 0 ? "+" : ""}${t}%`
          )
        );
      }

      // Axis spines
      svg.append(svgNode("line", { x1: box.left, x2: box.left, y1: box.top, y2: box.bottom, class: "chart-axis-spine" }));
      svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: box.bottom, y2: box.bottom, class: "chart-axis-spine" }));

      // Quadrant corner labels
      const compact = width < 430;
      svg.append(svgNode("text", { x: box.right - 8, y: box.top + 16, "text-anchor": "end", class: "rpe-zone-label" }, compact ? "Uptrend" : "Uptrend (3/3)"));
      svg.append(svgNode("text", { x: box.right - 8, y: box.bottom - 10, "text-anchor": "end", class: "mom-zone-pullback" }, compact ? "Pullback" : "Pullback in uptrend"));
      svg.append(svgNode("text", { x: box.left + 8, y: box.top + 16, class: "mom-zone-recovery" }, compact ? "Recovery" : "Early recovery"));
      svg.append(svgNode("text", { x: box.left + 8, y: box.bottom - 10, class: "mom-zone-down" }, compact ? "Downtrend" : "Downtrend (0/3)"));

      // Axis titles
      svg.append(svgNode("text", { x: box.left, y: 18, class: "vm-axis-title" }, `Price vs. ${short}D MA (%) ↑`));
      svg.append(
        svgNode(
          "text",
          { x: (box.left + box.right) / 2, y: height - 11, "text-anchor": "middle", class: "vm-axis-title" },
          width < 430
            ? `← Bear · ${short}D vs ${long}D (%) · Bull →`
            : `← Downtrend slope · ${short}D vs. ${long}D MA (%) · Uptrend slope →`
        )
      );

      const rows = visibleRows();
      const ordered = [...rows].sort((a, b) => Number(a === selected) - Number(b === selected));

      // Collision-free direct labels prioritizing selected + biggest movers / pullbacks
      const placedBoxes = [
        { x1: box.right - 115, y1: box.top + 2, x2: box.right - 2, y2: box.top + 22 },
        { x1: box.right - 138, y1: box.bottom - 24, x2: box.right - 2, y2: box.bottom - 2 },
        { x1: box.left + 2, y1: box.top + 2, x2: box.left + 104, y2: box.top + 22 },
        { x1: box.left + 2, y1: box.bottom - 24, x2: box.left + 116, y2: box.bottom - 2 },
      ];
      const priority = [...rows].sort(
        (a, b) =>
          (b === selected) - (a === selected) ||
          Math.hypot(b.gaps[0], b.gaps[2]) - Math.hypot(a.gaps[0], a.gaps[2])
      );
      const labeled = new Map();
      const maxAuto = rows.length <= 20 ? 18 : 14;
      let autoCount = 0;

      priority.forEach((row) => {
        const isSel = row === selected;
        if (!isSel && autoCount >= maxAuto) return;
        const cx = x(row.gaps[2]);
        const cy = y(row.gaps[0]);
        const labelW = row.name.length * 6.8 + 8;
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
          const collides = !isSel && placedBoxes.some((b) => !(bx2 < b.x1 || bx1 > b.x2 || by2 < b.y1 || by1 > b.y2));
          if (!collides) {
            placedBoxes.push({ x1: bx1 - 2, y1: by1 - 1, x2: bx2 + 2, y2: by2 + 1 });
            labeled.set(row.name, { x: lx, y: ly, anchor: o.anchor });
            if (!isSel) autoCount += 1;
            break;
          }
        }
      });

      ordered.forEach((row) => {
        const isSel = row === selected;
        const reg = REGIME_MAP.get(row.regime);
        const cx = x(row.gaps[2]);
        const cy = y(row.gaps[0]);
        const g = svgNode("g", {
          class: "vm-point",
          tabindex: "0",
          role: "button",
          "data-ticker": row.name,
          "aria-pressed": String(isSel),
          "aria-label": `${row.name}: ${reg.label}, price vs ${short}D ${fmtGap(row.gaps[0])}, ${short}D vs ${long}D ${fmtGap(row.gaps[2])}.`,
        });
        g.append(svgNode("circle", { cx, cy, r: 12, fill: "transparent" }));
        g.append(
          svgNode("circle", {
            cx,
            cy,
            r: isSel ? 7.6 : 5.2,
            class: "vm-dot",
            fill: reg.color,
            opacity: selected && !isSel ? 0.35 : 0.95,
          })
        );
        if (labeled.has(row.name)) {
          const pos = labeled.get(row.name);
          g.append(
            svgNode(
              "text",
              {
                x: pos.x,
                y: pos.y,
                "text-anchor": pos.anchor,
                class: isSel ? "vm-point-label vm-point-label--active" : "vm-point-label",
              },
              row.name
            )
          );
        }
        g.addEventListener("mouseenter", () => {
          hovered = row;
          updateReadout();
        });
        g.addEventListener("mouseleave", () => {
          hovered = null;
          updateReadout();
        });
        g.addEventListener("focus", () => {
          hovered = row;
          updateReadout();
        });
        g.addEventListener("blur", () => {
          hovered = null;
          updateReadout();
        });
        g.addEventListener("click", () => selectTicker(row.name, true));
        g.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            selectTicker(row.name, true);
          }
        });
        svg.append(g);
      });

      if (!rows.length) {
        svg.append(
          svgNode(
            "text",
            { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, "text-anchor": "middle", class: "vm-axis-title" },
            "No assets match the current filter."
          )
        );
      }

      chartEl.replaceChildren(svg);
    }

    function renderTable() {
      const orderIdx = { pullback: 0, recovery: 1, uptrend: 2, downtrend: 3 };
      const rows = [...visibleRows()].sort((a, b) => {
        let cmp = 0;
        if (sortKey === "name") cmp = a.name.localeCompare(b.name);
        else if (sortKey === "regime") cmp = orderIdx[a.regime] - orderIdx[b.regime] || a.gaps[0] - b.gaps[0];
        else if (sortKey === "gapShort") cmp = a.gaps[0] - b.gaps[0];
        else if (sortKey === "gapLong") cmp = a.gaps[1] - b.gaps[1];
        else if (sortKey === "gapSlope") cmp = a.gaps[2] - b.gaps[2];
        else if (sortKey === "day") cmp = a.day.localeCompare(b.day);
        return sortDir === "asc" ? cmp : -cmp;
      });

      tbody.replaceChildren();
      if (!rows.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 6;
        td.textContent = "No assets match the current filter.";
        tr.append(td);
        tbody.append(tr);
        return;
      }

      rows.forEach((row) => {
        const reg = REGIME_MAP.get(row.regime);
        const tr = document.createElement("tr");
        tr.dataset.ticker = row.name;
        tr.dataset.selected = String(row === selected);

        const tdT = document.createElement("td");
        const btn = node("button", "vm-table-company", row.name);
        btn.type = "button";
        btn.setAttribute("aria-pressed", String(row === selected));
        btn.addEventListener("click", () => selectTicker(row.name, false));
        tdT.append(btn);
        tr.append(tdT);

        const tdReg = document.createElement("td");
        const pill = node("span", "mom-regime-pill", reg.label);
        pill.dataset.regime = row.regime;
        tdReg.append(pill);
        tr.append(tdReg);

        row.gaps.forEach((g) => {
          const td = document.createElement("td");
          const heat = node("span", "mom-heat", fmtGap(g));
          heat.dataset.sign = String(Math.sign(g));
          heat.style.setProperty("--intensity", (0.09 + 0.24 * Math.min(Math.abs(g) / 25, 1)).toFixed(3));
          td.append(heat);
          tr.append(td);
        });

        const tdDay = document.createElement("td");
        tdDay.className = "rpe-muted";
        tdDay.textContent = fmtDate(row.day);
        tr.append(tdDay);

        tbody.append(tr);
      });
    }

    function selectTicker(name, restoreFocus = false) {
      const want = String(name || "").trim().toUpperCase();
      selected =
        tickers.find((r) => r.name.toUpperCase() === want) ||
        tickers.find((r) => r.name.toUpperCase().replace(/\./g, "-") === want.replace(/\./g, "-")) ||
        null;
      if (selected && regimeFilter !== "all" && selected.regime !== regimeFilter) {
        regimeFilter = "all";
        updateRegimeButtons();
      }
      renderDetail();
      drawMap();
      renderTable();
      if (restoreFocus && selected && view === "map") {
        chartEl.querySelector(`.vm-point[data-ticker="${CSS.escape(selected.name)}"]`)?.focus({ preventScroll: true });
      }
    }

    searchInput.addEventListener("input", () => {
      searchTerm = searchInput.value;
      const m = visibleRows();
      if (m.length === 1) selected = m[0];
      renderDetail();
      drawMap();
      renderTable();
    });

    explorer.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        view = btn.dataset.view;
        mapPanel.hidden = view !== "map";
        tablePanel.hidden = view !== "table";
        explorer.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        if (view === "map") drawMap();
      });
    });

    explorer.querySelectorAll("thead button[data-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.sort;
        if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
        else {
          sortKey = key;
          sortDir = key === "name" || key === "regime" ? "asc" : "desc";
        }
        explorer.querySelectorAll("thead button[data-sort]").forEach((b) => {
          if (b === btn) b.setAttribute("aria-sort", sortDir === "asc" ? "ascending" : "descending");
          else b.removeAttribute("aria-sort");
        });
        renderTable();
      });
    });

    panel.replaceChildren(explorer);
    panel.closest("figure")?.classList.add("mom-ready");

    renderDetail();
    renderTable();
    drawMap();
    upgradePreviewCard(tickers);

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => {
        if (view === "map" && Math.round(chartEl.clientWidth) !== lastWidth) drawMap();
      }).observe(chartEl);
    } else {
      window.addEventListener("resize", drawMap);
    }

    focusController = {
      focusTicker(ticker) {
        searchTerm = "";
        searchInput.value = "";
        regimeFilter = "all";
        updateRegimeButtons();
        selectTicker(ticker, false);
      },
    };
  }

  function render(data) {
    const { groups, latest, report, short, long, older } = data;
    if (
      data.version !== 1 ||
      !validDay(latest) ||
      !validDay(report) ||
      !count(short) ||
      !count(long) ||
      !short ||
      short >= long ||
      groups.length !== 4 ||
      !groups.every(
        (g, i) =>
          g.score === i &&
          count(g.count) &&
          g.above.length === 3 &&
          g.ties.length === 3 &&
          g.above.every((n, k) => count(n) && count(g.ties[k]) && n + g.ties[k] <= g.count) &&
          g.above.reduce((a, b) => a + b, 0) === i * g.count
      )
    ) {
      throw Error("Invalid snapshot");
    }
    const total = groups.reduce((sum, g) => sum + g.count, 0);
    if (!total || !count(older) || older >= total || (!offlineData && "assets" in data)) {
      throw Error("Invalid coverage");
    }
    const tickers = offlineData ? normalizeOfflineAssets(data.assets) : trackedRows(data, total);
    if (tickers && tickers.length) renderInteractive(data, tickers);
    else renderAggregateFallback(data);
  }

  // The private preview is available only on the two local origins.
  function attachPrivatePreview() {
    const preview = "http://127.0.0.1:8793";
    if (![preview, "http://127.0.0.1:56360"].includes(location.origin)) return;
    const frame = node("iframe");
    frame.title = "Private price momentum";
    frame.sandbox = "allow-scripts";
    frame.referrerPolicy = "origin";
    frame.style.cssText = "width:100%;height:1px;display:block;border:0;opacity:0";
    frame.src = preview + "/private-momentum";
    const status = node("p", "mom-note", "Connecting to private ticker details…");
    const timer = setTimeout(() => {
      status.textContent = "Ticker details are offline. Start python3 Portfolio_analysis/serve_private_preview.py and reload.";
    }, 3500);
    window.addEventListener("message", (event) => {
      if (event.source !== frame.contentWindow || event.origin !== "null") return;
      const height = event.data?.momentumHeight;
      if (!Number.isInteger(height) || height <= 2 || height >= 10000) return;
      clearTimeout(timer);
      for (const child of [...panel.children]) if (child !== frame) child.remove();
      frame.style.height = height + "px";
      frame.style.opacity = "1";
      panel.closest("figure")?.classList.add("mom-ready");
    });
    panel.prepend(frame, status);
  }

  window.addEventListener("bayesdemon:focus-ticker", (event) => {
    const detail = event.detail || {};
    if (detail.cardId && detail.cardId !== "chart-stock_momentum_dashboard") return;
    if (focusController && detail.ticker) focusController.focusTicker(detail.ticker);
  });

  async function load() {
    if (offlineData) {
      return render(JSON.parse(offlineData.textContent));
    }
    try {
      const response = await fetch("data/momentum.json?v=20261212f", { cache: "no-cache" });
      if (!response.ok) throw Error("Missing snapshot");
      render(await response.json());
    } catch {
      panel.closest("figure")?.classList.remove("mom-ready");
      panel.replaceChildren();
    }
    attachPrivatePreview();
  }

  if (window.onFirstSectionOpen && !offlineData) window.onFirstSectionOpen("portfolio", load);
  else load();
})();
