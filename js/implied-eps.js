/* Progressive enhancement for Implied EPS Growth & Normalized P/E Screener. Zero external dependencies. */
(() => {
  const CARD_IDS = ["earnings-opportunities", "chart-implied_eps_growth_comparison"];
  const DATA_URL = "data/implied_eps_growth.json";
  const DEFAULT_LIMIT = 15;
  const BAR_CAP = 0.6; // Cap visual bar fill at +/-60% so extreme 1Y reversion outliers stay readable

  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const fmtPct = (v, signed = true) =>
    isNum(v) ? `${signed && v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%` : "Not available";
  const fmtPe = (v) => (isNum(v) ? `${v.toFixed(1)}×` : "n/a");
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

  function getGap(company, horizon, basis) {
    const h = company.horizons?.[String(horizon)];
    if (!h) return null;
    const val = basis === "normalized" ? h.normalizedGap : h.currentGap;
    return isNum(val) ? val : null;
  }

  function getRequired(company, horizon, basis) {
    const h = company.horizons?.[String(horizon)];
    if (!h) return null;
    const val = basis === "normalized" ? h.reqNormalized : h.reqCurrent;
    return isNum(val) ? val : null;
  }

  function buildMiniPreviewSvg(companies, defaultHorizon) {
    const w = 320;
    const h = 200;
    const ranked = companies
      .map((c) => ({ ticker: c.ticker, gap: getGap(c, defaultHorizon, "normalized") }))
      .filter((r) => isNum(r.gap))
      .sort((a, b) => a.gap - b.gap);
    // Show top 6 most favorable + 2 slightly demanding for visual contrast around 0%
    const favorable = ranked.filter((r) => r.gap < 0).slice(0, 6);
    const demanding = ranked.filter((r) => r.gap >= 0).slice(0, 2);
    const sample = [...favorable, ...demanding].slice(0, 8);

    const svg = svgNode("svg", {
      viewBox: `0 0 ${w} ${h}`,
      class: "rpe-mini-svg",
      "aria-hidden": "true",
      focusable: "false",
    });

    const zeroX = 212;
    const leftEdge = 54;
    const rightEdge = w - 48;
    const rowTop = 26;
    const rowStep = 20;

    svg.append(svgNode("text", { x: 10, y: 15, fill: "var(--text-muted, #8ca3aa)", "font-size": 8.5, "font-weight": 600 }, `${defaultHorizon}Y normalized-P/E gap (lower = better)`));
    svg.append(svgNode("line", {
      x1: zeroX,
      x2: zeroX,
      y1: rowTop - 4,
      y2: rowTop + sample.length * rowStep - 4,
      stroke: "var(--chart-axis, #42636d)",
      "stroke-width": 1.1,
      "stroke-dasharray": "3 3",
    }));
    svg.append(svgNode("text", { x: zeroX, y: h - 7, "text-anchor": "middle", fill: "var(--text-muted, #8ca3aa)", "font-size": 8 }, "0%"));
    svg.append(svgNode("text", { x: leftEdge, y: h - 7, fill: "var(--good, #7de0b7)", "font-size": 8 }, "← Favorable"));

    const maxAbs = Math.max(0.35, ...sample.map((r) => Math.min(BAR_CAP, Math.abs(r.gap))));
    sample.forEach((row, idx) => {
      const y = rowTop + idx * rowStep;
      const clamped = Math.min(BAR_CAP, Math.abs(row.gap));
      const isFav = row.gap < 0;
      const span = isFav ? zeroX - leftEdge - 4 : rightEdge - zeroX - 4;
      const barW = Math.max(3, (clamped / maxAbs) * span);
      const bx = isFav ? zeroX - barW : zeroX;

      svg.append(svgNode("text", { x: 10, y: y + 10, fill: "var(--text, #e6f0f2)", "font-size": 9, "font-weight": 600 }, row.ticker));
      svg.append(svgNode("rect", {
        x: bx.toFixed(1),
        y: y + 2,
        width: barW.toFixed(1),
        height: 10,
        rx: 2,
        fill: isFav ? "var(--accent, #6cd6c4)" : "var(--bad-strong, #e07b7b)",
        opacity: isFav ? 0.9 : 0.8,
      }));
      svg.append(svgNode("text", {
        x: w - 8,
        y: y + 10,
        "text-anchor": "end",
        fill: isFav ? "var(--good, #7de0b7)" : "var(--bad, #f29b9b)",
        "font-size": 8.5,
        "font-weight": 600,
      }, `${row.gap > 0 ? "+" : ""}${(row.gap * 100).toFixed(0)}%`));
    });
    return svg;
  }

  function mount(card, data) {
    const companies = data.companies;
    const assumptions = data.assumptions || {};
    const horizons = Array.isArray(assumptions.horizons) && assumptions.horizons.length
      ? assumptions.horizons.map(Number).filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => a - b)
      : [1, 3, 5];
    const reqRetPct = isNum(assumptions.requiredReturn) ? `${(assumptions.requiredReturn * 100).toFixed(0)}%` : "15%";
    const multPct = isNum(assumptions.growthMultiplier) ? `${(assumptions.growthMultiplier * 100).toFixed(0)}%` : "75%";
    const maxBenchPct = isNum(assumptions.maxGrowthBenchmark) ? `${(assumptions.maxGrowthBenchmark * 100).toFixed(0)}%` : "40%";
    const maxNormPe = isNum(assumptions.maxNormalizedPe) ? `${assumptions.maxNormalizedPe.toFixed(0)}×` : "40×";

    let horizon = horizons[horizons.length - 1];
    let basis = "normalized";
    let filter = "all";
    let searchTerm = "";
    let expanded = false;
    let selected = null;

    const explorer = document.createElement("div");
    explorer.className = "ieg-explorer";
    explorer.innerHTML = `
      <div class="vm-insight ieg-insight">
        <strong></strong>
        <p></p>
      </div>
      <div class="ieg-toolbar">
        <div class="ieg-switches">
          <div class="vm-switch ieg-horizon" role="group" aria-label="Projection horizon">
            ${horizons.map((h) => `<button type="button" data-horizon="${h}" aria-pressed="${h === horizon}">${h}Y</button>`).join("")}
          </div>
          <div class="vm-switch ieg-basis" role="group" aria-label="Exit valuation basis">
            <button type="button" data-basis="normalized" aria-pressed="true">Normalized P/E</button>
            <button type="button" data-basis="current" aria-pressed="false">Current P/E</button>
          </div>
        </div>
        <div class="rpe-filters ieg-filters" role="group" aria-label="Filter by demand gap">
          <button type="button" data-filter="all" aria-pressed="true">All (${companies.length})</button>
          <button type="button" data-filter="favorable" aria-pressed="false">Favorable (&lt;0%)</button>
          <button type="button" data-filter="demanding" aria-pressed="false">Demanding (&gt;0%)</button>
        </div>
      </div>
      <div class="ieg-search-row">
        <label class="vm-picker rpe-search-box" for="ieg-search">Filter ticker
          <input id="ieg-search" type="search" placeholder="e.g. PDD, LULU, NVO, MSFT" autocomplete="off" />
        </label>
        <span class="ieg-count" aria-live="polite"></span>
      </div>
      <div class="vm-layout ieg-layout">
        <div class="vm-plot">
          <div class="vm-table-wrap ieg-table-wrap" role="region" aria-label="Earnings growth demand gap ranking" tabindex="0">
            <table class="ieg-table">
              <caption>Sorted from least demanding (most negative gap) to most demanding. Click any row for all horizons.</caption>
              <thead>
                <tr>
                  <th scope="col">Ticker</th>
                  <th scope="col" class="ieg-col-bar">Growth-demand gap <span class="ieg-bar-scale">← Favorable · 0% · Demanding →</span></th>
                  <th scope="col">Required</th>
                  <th scope="col">Benchmark</th>
                  <th scope="col">Current → Norm. P/E</th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
          <div class="ieg-table-footer">
            <button type="button" class="market-movers-expand ieg-expand" hidden></button>
          </div>
        </div>
        <aside class="vm-detail ieg-detail" aria-label="Company scenario breakdown" aria-live="polite" aria-atomic="true"></aside>
      </div>
      <p class="vm-footnote"></p>
      <details class="vm-method"><summary>Definitions &amp; source</summary>
        <p><strong>Growth-demand gap</strong> subtracts the company’s conservative historical EPS benchmark (${multPct} of historical EPS CAGR, capped at ${maxBenchPct}) from the annual EPS growth required to earn ${reqRetPct}/yr over the chosen horizon. A negative gap means historical growth exceeded what the valuation requires.</p>
        <p><strong>Normalized P/E</strong> assumes valuation reverts to each company’s 5-year median P/E (capped at ${maxNormPe}) by the end of the horizon. <strong>Current P/E</strong> assumes today’s multiple holds constant (so required EPS growth equals ${reqRetPct}/yr).</p>
        <p><strong>Asterisk (*)</strong> marks companies where strict 5-year CAGR was unavailable and a positive-period fallback EPS benchmark was used. Missing figures are shown as <em>Not available</em>, never zero.</p>
        <a href="images/portfolio_performance/implied_eps_growth_comparison.png" target="_blank" rel="noopener">View original static chart ↗</a>
      </details>
    `;

    const insightStrong = explorer.querySelector(".ieg-insight strong");
    const insightP = explorer.querySelector(".ieg-insight p");
    const countEl = explorer.querySelector(".ieg-count");
    const tbody = explorer.querySelector("tbody");
    const expandBtn = explorer.querySelector(".ieg-expand");
    const detail = explorer.querySelector(".ieg-detail");
    const searchInput = explorer.querySelector("#ieg-search");
    const favFilterBtn = explorer.querySelector('button[data-filter="favorable"]');
    const demFilterBtn = explorer.querySelector('button[data-filter="demanding"]');

    explorer.querySelector(".vm-footnote").textContent =
      `Data as of ${fmtDate(data.asOf)} · Target return ${reqRetPct}/yr · Benchmark ${multPct} of historical EPS CAGR (cap ${maxBenchPct}) · Normalized P/E cap ${maxNormPe}. Comparative screen only; historical growth may not persist.`;

    function rankedRows() {
      const term = searchTerm.trim().toUpperCase();
      return companies
        .map((company) => ({
          company,
          gap: getGap(company, horizon, basis),
          req: getRequired(company, horizon, basis),
        }))
        .filter(({ company, gap }) => {
          if (term && !company.ticker.includes(term)) return false;
          if (filter === "favorable") return isNum(gap) && gap < 0;
          if (filter === "demanding") return isNum(gap) && gap >= 0;
          return true;
        })
        .sort((a, b) => {
          const aOk = isNum(a.gap);
          const bOk = isNum(b.gap);
          if (!aOk && !bOk) return a.company.ticker.localeCompare(b.company.ticker);
          if (!aOk) return 1;
          if (!bOk) return -1;
          return a.gap - b.gap || a.company.ticker.localeCompare(b.company.ticker);
        });
    }

    function updateSummary() {
      const scored = companies
        .map((c) => getGap(c, horizon, basis))
        .filter(isNum);
      const favCount = scored.filter((g) => g < 0).length;
      const demCount = scored.length - favCount;
      const basisLabel = basis === "normalized" ? "normalized P/E" : "current P/E";
      insightStrong.textContent = `${favCount} of ${scored.length} companies with comparable history beat the ${reqRetPct} annual return hurdle over ${horizon} ${horizon === 1 ? "year" : "years"} (${basisLabel}).`;
      insightP.textContent = basis === "normalized"
        ? `Includes multiple expansion or compression toward each company’s 5-year median P/E (capped at ${maxNormPe}). Negative gaps are less demanding.`
        : `Assumes today’s P/E multiple stays unchanged (${reqRetPct} required EPS growth). Negative gaps mean the ${multPct}-haircut EPS benchmark exceeds ${reqRetPct}.`;
      favFilterBtn.textContent = `Favorable (${favCount})`;
      demFilterBtn.textContent = `Demanding (${demCount})`;
    }

    function renderDetail() {
      detail.replaceChildren();
      const eyebrow = document.createElement("p");
      eyebrow.className = "vm-eyebrow";
      const heading = document.createElement("h4");
      const desc = document.createElement("p");

      if (!selected) {
        const scored = companies.map((c) => getGap(c, horizon, basis)).filter(isNum);
        const favCount = scored.filter((g) => g < 0).length;
        eyebrow.textContent = "Scenario overview";
        heading.textContent = `${horizon}Y · ${basis === "normalized" ? "Normalized P/E" : "Current P/E"}`;
        desc.textContent = "Select any company row to compare 1-, 3-, and 5-year demand gaps alongside its valuation reversion burden.";
        const dl = document.createElement("dl");
        [
          ["Favorable (<0% gap)", `${favCount} of ${scored.length}`],
          ["Target annual return", reqRetPct],
          ["EPS growth haircut", `${multPct} (cap ${maxBenchPct})`],
          ["Normalized P/E cap", maxNormPe],
          ["Data as of", fmtDate(data.asOf)],
        ].forEach(([k, v]) => {
          const wrap = document.createElement("div");
          const dt = document.createElement("dt");
          const dd = document.createElement("dd");
          dt.textContent = k;
          dd.textContent = v;
          wrap.append(dt, dd);
          dl.append(wrap);
        });
        detail.append(eyebrow, heading, desc, dl);
        return;
      }

      const activeGap = getGap(selected, horizon, basis);
      eyebrow.textContent = isNum(activeGap)
        ? activeGap < 0 ? "Favorable demand gap" : "Demanding hurdle"
        : "Benchmark unavailable";
      heading.textContent = selected.isFallback ? `${selected.ticker} *` : selected.ticker;
      desc.textContent = isNum(activeGap)
        ? activeGap < 0
          ? `Historical EPS benchmark exceeds the ${horizon}Y requirement by ${Math.abs(activeGap * 100).toFixed(1)} percentage points (${basis === "normalized" ? "normalized" : "current"} P/E).`
          : `Requires ${Math.abs(activeGap * 100).toFixed(1)} percentage points more EPS growth per year than its haircut historical benchmark (${horizon}Y, ${basis} P/E).`
        : "Comparable historical EPS or normalized P/E data is unavailable for this scenario.";

      // Multi-horizon mini comparison table
      const mini = document.createElement("div");
      mini.className = "ieg-horizon-grid";
      const headRow = document.createElement("div");
      headRow.className = "ieg-horizon-row ieg-horizon-head";
      ["Horizon", "Norm. gap", "Curr. gap"].forEach((lbl) => {
        const s = document.createElement("span");
        s.textContent = lbl;
        headRow.append(s);
      });
      mini.append(headRow);
      horizons.forEach((h) => {
        const rowEl = document.createElement("div");
        rowEl.className = "ieg-horizon-row";
        if (h === horizon) rowEl.dataset.active = "true";
        const gNorm = getGap(selected, h, "normalized");
        const gCur = getGap(selected, h, "current");
        const c1 = document.createElement("span");
        c1.textContent = `${h}Y`;
        const c2 = document.createElement("span");
        c2.textContent = fmtPct(gNorm);
        if (isNum(gNorm)) c2.className = gNorm < 0 ? "rpe-pos" : "rpe-neg";
        const c3 = document.createElement("span");
        c3.textContent = fmtPct(gCur);
        if (isNum(gCur)) c3.className = gCur < 0 ? "rpe-pos" : "rpe-neg";
        rowEl.append(c1, c2, c3);
        mini.append(rowEl);
      });

      const dl = document.createElement("dl");
      const revBurden = selected.horizons?.[String(horizon)]?.reversionBurden;
      [
        ["Current P/E", fmtPe(selected.currentPe)],
        ["Normalized P/E used", isNum(selected.normalizedPe) ? `${fmtPe(selected.normalizedPe)}${selected.peCapApplied ? " (capped)" : ""}` : "Not available"],
        ["5Y median P/E", isNum(selected.medianPe) ? fmtPe(selected.medianPe) : "Not available"],
        ["EPS growth benchmark", fmtPct(selected.growthBenchmark, false)],
        [`${horizon}Y reversion burden`, fmtPct(revBurden)],
      ].forEach(([k, v]) => {
        const wrap = document.createElement("div");
        const dt = document.createElement("dt");
        const dd = document.createElement("dd");
        dt.textContent = k;
        dd.textContent = v;
        wrap.append(dt, dd);
        dl.append(wrap);
      });

      detail.append(eyebrow, heading, desc, mini, dl);
      if (selected.growthStatus) {
        const note = document.createElement("p");
        note.className = "vm-period";
        note.textContent = selected.growthStatus;
        detail.append(note);
      }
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

    function renderTable() {
      const all = rankedRows();
      const showAll = expanded || searchTerm.trim().length > 0 || all.length <= DEFAULT_LIMIT;
      const visible = showAll ? all : all.slice(0, DEFAULT_LIMIT);
      countEl.textContent = all.length === companies.length
        ? `Showing ${visible.length} of ${all.length} companies`
        : `${all.length} matching ${all.length === 1 ? "company" : "companies"}`;

      tbody.replaceChildren();
      if (!visible.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 5;
        td.textContent = "No companies match the current filter.";
        tr.append(td);
        tbody.append(tr);
      } else {
        visible.forEach(({ company, gap, req }) => {
          const tr = document.createElement("tr");
          tr.dataset.ticker = company.ticker;
          tr.dataset.selected = String(company === selected);

          const tdTicker = document.createElement("td");
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "vm-table-company";
          btn.textContent = company.isFallback ? `${company.ticker}*` : company.ticker;
          if (company.isFallback) btn.title = "Positive-period fallback EPS growth benchmark";
          btn.setAttribute("aria-pressed", String(company === selected));
          btn.addEventListener("click", () => {
            selected = company;
            renderTable();
            renderDetail();
          });
          tdTicker.append(btn);

          const tdBar = document.createElement("td");
          tdBar.className = "ieg-bar-cell";
          if (isNum(gap)) {
            const wrap = document.createElement("div");
            wrap.className = "ieg-bar-wrap";
            const track = document.createElement("span");
            track.className = "ieg-track";
            track.setAttribute("aria-hidden", "true");
            const fill = document.createElement("span");
            const pctWidth = Math.min(50, (Math.min(BAR_CAP, Math.abs(gap)) / BAR_CAP) * 50);
            fill.className = `ieg-fill ${gap < 0 ? "ieg-fill--fav" : "ieg-fill--dem"}`;
            fill.style.width = `${Math.max(2, pctWidth).toFixed(1)}%`;
            if (gap < 0) fill.style.right = "50%";
            else fill.style.left = "50%";
            track.append(fill);
            const val = document.createElement("span");
            val.className = `ieg-gap-val ${gap < 0 ? "rpe-pos" : "rpe-neg"}`;
            val.textContent = fmtPct(gap);
            wrap.append(track, val);
            tdBar.append(wrap);
          } else {
            tdBar.classList.add("rpe-muted");
            tdBar.textContent = "Not available";
          }

          const tdReq = document.createElement("td");
          tdReq.textContent = fmtPct(req, false);
          if (!isNum(req)) tdReq.classList.add("rpe-muted");

          const tdBench = document.createElement("td");
          tdBench.textContent = fmtPct(company.growthBenchmark, false);
          if (!isNum(company.growthBenchmark)) tdBench.classList.add("rpe-muted");

          const tdPe = document.createElement("td");
          tdPe.className = "ieg-pe-cell";
          tdPe.textContent = `${fmtPe(company.currentPe)} → ${fmtPe(company.normalizedPe)}`;

          tr.append(tdTicker, tdBar, tdReq, tdBench, tdPe);
          tbody.append(tr);
        });
      }

      if (all.length > DEFAULT_LIMIT && !searchTerm.trim()) {
        expandBtn.hidden = false;
        expandBtn.textContent = expanded ? `Show top ${DEFAULT_LIMIT}` : `Show all ${all.length} companies`;
        expandBtn.setAttribute("aria-expanded", String(expanded));
      } else {
        expandBtn.hidden = true;
      }
    }

    explorer.querySelectorAll("[data-horizon]").forEach((btn) => {
      btn.addEventListener("click", () => {
        horizon = Number(btn.dataset.horizon);
        explorer.querySelectorAll("[data-horizon]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        updateSummary();
        renderTable();
        renderDetail();
      });
    });

    explorer.querySelectorAll("[data-basis]").forEach((btn) => {
      btn.addEventListener("click", () => {
        basis = btn.dataset.basis;
        explorer.querySelectorAll("[data-basis]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        updateSummary();
        renderTable();
        renderDetail();
      });
    });

    explorer.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        filter = btn.dataset.filter;
        explorer.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        renderTable();
      });
    });

    searchInput.addEventListener("input", () => {
      searchTerm = searchInput.value;
      const matches = rankedRows();
      if (matches.length === 1) selected = matches[0].company;
      renderTable();
      renderDetail();
    });

    expandBtn.addEventListener("click", () => {
      expanded = !expanded;
      renderTable();
    });

    // Mount into the chart card (preserving .chart-reader-caption & freshness!)
    card.querySelector(".chart-reader-frame").before(explorer);
    card.classList.add("ieg-enhanced");
    const captionH3 = card.querySelector(".chart-reader-caption h3");
    const captionP = card.querySelector(".chart-reader-caption p");
    if (captionH3) captionH3.textContent = "Earnings growth priced into valuations";
    if (captionP) captionP.textContent = `Compare the EPS growth required for a ${reqRetPct} annual return against each company’s conservative historical growth benchmark.`;

    updateSummary();
    renderTable();
    renderDetail();

    window.addEventListener("bayesdemon:focus-ticker", (event) => {
      const detail = event.detail || {};
      if (detail.cardId && detail.cardId !== card.id) return;
      const want = String(detail.ticker || "").trim().toUpperCase();
      if (!want) return;
      const match = companies.find((c) => c.ticker.toUpperCase() === want || c.ticker.toUpperCase().replace(/\./g, "-") === want.replace(/\./g, "-"));
      if (!match) return;
      selected = match;
      searchTerm = match.ticker;
      searchInput.value = match.ticker;
      expanded = true;
      updateSummary();
      renderTable();
      renderDetail();
    });

    // Upgrade the gallery preview card with dark mini diverging-bar SVG + live summary
    const previewOpen = document.querySelector('#gallery-portfolio .chart-preview-open[aria-label*="Earnings growth priced into valuations"]');
    const preview = previewOpen?.closest(".chart-preview");
    if (preview) {
      const thumb = preview.querySelector(".chart-preview-thumb");
      if (thumb) {
        thumb.dataset.surface = "dark";
        delete thumb.dataset.crop;
        thumb.replaceChildren(buildMiniPreviewSvg(companies, horizon));
      }
      const scored5 = companies.map((c) => getGap(c, horizon, "normalized")).filter(isNum);
      const fav5 = scored5.filter((g) => g < 0).length;
      const summary = document.createElement("span");
      summary.className = "vm-preview-summary";
      summary.textContent = `${fav5} of ${scored5.length} companies beat the ${reqRetPct} hurdle over ${horizon}Y at normalized P/E.`;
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
    const card = CARD_IDS.map((id) => document.getElementById(id)).find(Boolean);
    if (!card?.querySelector(".chart-reader-frame")) return;
    try {
      const response = await fetch(DATA_URL, { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (
        data?.schemaVersion !== 1 ||
        !Array.isArray(data.companies) ||
        !data.companies.length ||
        data.companies.some((c) => typeof c?.ticker !== "string" || !c.horizons || typeof c.horizons !== "object")
      ) {
        throw new Error("Invalid implied EPS growth payload");
      }
      mount(card, data);
    } catch (err) {
      card.classList.remove("ieg-enhanced");
      card.querySelector(".ieg-explorer")?.remove();
      console.warn("Interactive Implied EPS screener unavailable; using static chart.", err);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (window.onFirstSectionOpen) window.onFirstSectionOpen("portfolio", load);
    else load();
  });
})();
