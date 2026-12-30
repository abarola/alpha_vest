/* Interactive explorers for the final 4 portfolio cards:
   1. Profitability & cost of capital: ROIC, ROE & WACC (data/roic_roe_wacc.json)
   2. The climb back to an all-time high (data/ath_recovery.json)
   3. Potential entry signals (data/oversold_signals.json)
   4. Oversold strategy performance (data/oversold_signals.json)
   Lazy-loaded on #portfolio open; falls back cleanly to static PNGs on error. */
(() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const DEFAULT_LIMIT = 15;

  const isNum = (v) => typeof v === "number" && Number.isFinite(v);
  const normTicker = (t) => String(t || "").trim().toUpperCase();

  function fmtRatioPct(v, signed = true) {
    if (!isNum(v)) return "Not available";
    const pct = v * 100;
    const sign = signed && pct > 0 ? "+" : "";
    return `${sign}${pct.toFixed(1)}%`;
  }

  function fmtNum(v, digits = 1) {
    return isNum(v) ? v.toFixed(digits) : "Not available";
  }

  function fmtIsoDate(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Not available";
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return "Not available";
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }

  function daysSinceIso(iso, refIso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const d = Date.parse(`${iso}T00:00:00Z`);
    const ref = typeof refIso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(refIso)
      ? Date.parse(`${refIso}T00:00:00Z`)
      : Date.now();
    if (!Number.isFinite(d) || !Number.isFinite(ref)) return null;
    return Math.max(0, Math.round((ref - d) / 86400000));
  }

  function svgNode(tag, attrs = {}, text = "") {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    if (text) el.textContent = text;
    return el;
  }

  function findByTicker(list, ticker) {
    const want = normTicker(ticker);
    if (!want) return null;
    const alt = want.replace(/\./g, "-");
    return (
      list.find((c) => normTicker(c.ticker) === want) ||
      list.find((c) => normTicker(c.ticker).replace(/\./g, "-") === alt) ||
      null
    );
  }

  function makeDetailsLink(url) {
    if (!url || !/^\/?stocks\/[A-Z0-9._-]+(?:\.html)?$/.test(url)) return null;
    const a = document.createElement("a");
    a.href = `/${url.replace(/^\/+/, "").replace(/\.html$/, "")}`;
    a.textContent = "Explore fundamentals →";
    return a;
  }

  function makeDossierButton(ticker) {
    if (!ticker) return null;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "vm-dossier-link";
    btn.textContent = "All 11 signals ↑";
    btn.addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("bayesdemon:open-dossier", { detail: { ticker } }));
    });
    return btn;
  }

  function appendDetailActions(container, ticker, detailsUrl) {
    const actions = document.createElement("div");
    actions.className = "vm-detail-actions";
    const link = makeDetailsLink(detailsUrl);
    const dossierBtn = makeDossierButton(ticker);
    if (link) actions.append(link);
    if (dossierBtn) actions.append(dossierBtn);
    if (actions.childElementCount) container.append(actions);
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

  // ---- Mini dark SVG preview builders ----

  function buildMiniHorizontalBars(items, { valueFn, labelFn, maxVal, colorFn, title, subtitle }) {
    const svg = svgNode("svg", { viewBox: "0 0 320 200", class: "rpe-mini-svg", "aria-hidden": "true" });
    svg.append(svgNode("rect", { x: 0, y: 0, width: 320, height: 200, fill: "var(--chart-bg, #121a20)" }));
    svg.append(svgNode("text", { x: 14, y: 18, fill: "var(--text-secondary, #9eb3bd)", "font-size": "8.5", "font-family": "system-ui, sans-serif", "font-weight": "600" }, title));
    if (subtitle) {
      svg.append(svgNode("text", { x: 306, y: 18, "text-anchor": "end", fill: "var(--accent, #6cd6c4)", "font-size": "8.5", "font-family": "system-ui, sans-serif" }, subtitle));
    }
    const top = items.slice(0, 8);
    const barLeft = 64;
    const barMaxW = 196;
    const rowH = 19;
    const startY = 32;
    const denom = maxVal > 0 ? maxVal : 1;
    top.forEach((row, i) => {
      const y = startY + i * rowH;
      const val = valueFn(row);
      const w = Math.max(4, Math.min(barMaxW, (Math.abs(val) / denom) * barMaxW));
      svg.append(svgNode("text", { x: 14, y: y + 11, fill: "var(--text, #dbe5ea)", "font-size": "9.5", "font-family": "ui-monospace, monospace", "font-weight": "600" }, row.ticker));
      svg.append(svgNode("rect", { x: barLeft, y: y + 3, width: barMaxW, height: 10, rx: 2.5, fill: "var(--chart-grid, rgba(158, 179, 189, 0.12))" }));
      svg.append(svgNode("rect", { x: barLeft, y: y + 3, width: w, height: 10, rx: 2.5, fill: colorFn(row) }));
      svg.append(svgNode("text", { x: 306, y: y + 11, "text-anchor": "end", fill: "var(--text-secondary, #9eb3bd)", "font-size": "8.5", "font-family": "ui-monospace, monospace" }, labelFn(row)));
    });
    return svg;
  }

  function cagrTierColor(cagr) {
    if (!isNum(cagr)) return "var(--chart-muted, #8098a5)";
    if (cagr >= 0.2) return "var(--accent, #6cd6c4)";
    if (cagr >= 0.1) return "var(--cool-strong, #7ab8d9)";
    if (cagr >= 0) return "var(--chart-muted, #8098a5)";
    return "var(--bad-strong, #e07b7b)";
  }

  function buildMiniYearlyBars(yearly) {
    const svg = svgNode("svg", { viewBox: "0 0 320 200", class: "rpe-mini-svg", "aria-hidden": "true" });
    svg.append(svgNode("rect", { x: 0, y: 0, width: 320, height: 200, fill: "var(--chart-bg, #121a20)" }));
    const rows = yearly.filter((r) => isNum(r.cagr));
    if (!rows.length) return svg;
    const ge20 = rows.filter((r) => r.cagr >= 0.2).length;
    svg.append(svgNode("text", { x: 14, y: 17, fill: "var(--text-secondary, #9eb3bd)", "font-size": "8.5", "font-family": "system-ui, sans-serif", "font-weight": "600" }, `Yearly CAGR (${rows[0].year}–${rows[rows.length - 1].year})`));
    svg.append(svgNode("text", { x: 306, y: 17, "text-anchor": "end", fill: "var(--accent, #6cd6c4)", "font-size": "8.5", "font-family": "ui-monospace, monospace", "font-weight": "600" }, `${ge20}/${rows.length} ≥ 20%`));

    const pad = { l: 14, r: 34, t: 28, b: 24 };
    const vals = rows.map((r) => r.cagr * 100);
    const yMax = Math.max(35, Math.ceil(Math.max(...vals, 25) / 5) * 5);
    const yMin = Math.min(0, Math.floor(Math.min(...vals, 0) / 5) * 5);
    const yPos = (v) => pad.t + ((yMax - v) / Math.max(1, yMax - yMin)) * (200 - pad.t - pad.b);
    const zeroY = yPos(0);

    // 10% and 20% dotted hurdle lines in preview
    [
      { val: 10, color: "var(--warn-strong, #e8b85a)", label: "10%" },
      { val: 20, color: "var(--accent, #6cd6c4)", label: "20%" },
    ].forEach(({ val, color, label }) => {
      const py = yPos(val);
      svg.append(svgNode("line", {
        x1: pad.l,
        x2: 320 - pad.r,
        y1: py.toFixed(1),
        y2: py.toFixed(1),
        stroke: color,
        "stroke-width": 1,
        "stroke-dasharray": "2.5 3",
        "stroke-opacity": 0.85,
      }));
      svg.append(svgNode("text", {
        x: 320 - pad.r + 4,
        y: (py + 3).toFixed(1),
        fill: color,
        "font-size": "7.5",
        "font-family": "ui-monospace, monospace",
        "font-weight": "700",
      }, label));
    });

    svg.append(svgNode("line", { x1: pad.l, x2: 320 - pad.r, y1: zeroY.toFixed(1), y2: zeroY.toFixed(1), stroke: "var(--chart-axis, #48606d)", "stroke-width": 1 }));
    const step = (320 - pad.l - pad.r) / rows.length;
    const bw = Math.max(3, step * 0.68);
    rows.forEach((r, i) => {
      const pct = r.cagr * 100;
      const py = yPos(pct);
      const x = pad.l + i * step + (step - bw) / 2;
      const y = pct >= 0 ? py : zeroY;
      const h = Math.max(2, Math.abs(py - zeroY));
      svg.append(svgNode("rect", {
        x: x.toFixed(1),
        y: y.toFixed(1),
        width: bw.toFixed(1),
        height: h.toFixed(1),
        rx: 1.5,
        fill: cagrTierColor(r.cagr),
        "fill-opacity": 0.92,
      }));
    });
    svg.append(svgNode("text", { x: pad.l, y: 190, fill: "var(--chart-muted, #8098a5)", "font-size": "8", "font-family": "ui-monospace, monospace" }, String(rows[0].year)));
    svg.append(svgNode("text", { x: 320 - pad.r, y: 190, "text-anchor": "end", fill: "var(--chart-muted, #8098a5)", "font-size": "8", "font-family": "ui-monospace, monospace" }, String(rows[rows.length - 1].year)));
    return svg;
  }

  function buildMiniSignalsList(recent) {
    const svg = svgNode("svg", { viewBox: "0 0 320 200", class: "rpe-mini-svg", "aria-hidden": "true" });
    svg.append(svgNode("rect", { x: 0, y: 0, width: 320, height: 200, fill: "var(--chart-bg, #121a20)" }));
    svg.append(svgNode("text", { x: 14, y: 18, fill: "var(--text-secondary, #9eb3bd)", "font-size": "8.5", "font-family": "system-ui, sans-serif", "font-weight": "600" }, "Latest oversold triggers"));
    svg.append(svgNode("text", { x: 306, y: 18, "text-anchor": "end", fill: "var(--accent, #6cd6c4)", "font-size": "8.5", "font-family": "system-ui, sans-serif" }, "5Y CAGR (EUR)"));
    recent.slice(0, 7).forEach((row, i) => {
      const y = 38 + i * 22;
      svg.append(svgNode("line", { x1: 14, x2: 306, y1: y - 10, y2: y - 10, stroke: "var(--chart-grid, rgba(158, 179, 189, 0.12))" }));
      svg.append(svgNode("text", { x: 14, y: y + 4, fill: "var(--text, #e6f0ee)", "font-size": "9.5", "font-family": "ui-monospace, monospace", "font-weight": "700" }, row.ticker));
      svg.append(svgNode("text", { x: 96, y: y + 4, fill: "var(--text-muted, #8aa0ab)", "font-size": "8.5", "font-family": "ui-monospace, monospace" }, row.date || "—"));
      const cagrTxt = isNum(row.cagr5yEur) ? `${row.cagr5yEur > 0 ? "+" : ""}${(row.cagr5yEur * 100).toFixed(1)}%` : "—";
      svg.append(svgNode("text", {
        x: 306,
        y: y + 4,
        "text-anchor": "end",
        fill: isNum(row.cagr5yEur) ? (row.cagr5yEur >= 0 ? "var(--accent, #6cd6c4)" : "var(--bad-strong, #e07b7b)") : "var(--chart-muted, #8098a5)",
        "font-size": "9",
        "font-family": "ui-monospace, monospace",
        "font-weight": "600",
      }, cagrTxt));
    });
    return svg;
  }

  // ---- Explorer 1: ROIC, ROE & WACC ----

  function formatProfitabilityStatus(status, metricLabel = "Metric") {
    if (status === "nonpositive_ic") return `${metricLabel} not meaningful (negative invested capital)`;
    if (status === "near_zero_ic") return `${metricLabel} not meaningful (near-zero invested capital)`;
    if (status === "nonpositive_equity") return `${metricLabel} not meaningful (negative equity)`;
    return "Not available";
  }

  function isNotMeaningfulStatus(status) {
    return status === "nonpositive_ic" || status === "near_zero_ic" || status === "nonpositive_equity";
  }

  function mountRoicExplorer(card, data, registry) {
    const companies = data.companies;
    let metric = "spread"; // "spread" | "roe"
    let filter = "all"; // "all" | "above" | "below"
    let searchTerm = "";
    let expanded = false;
    let selected = companies[0] || null;
    const asOfText = fmtIsoDate(data.asOf);

    const explorer = document.createElement("div");
    explorer.className = "valuation-explorer ieg-explorer cd-explorer";
    explorer.innerHTML = `
      <div class="vm-header">
        <div class="vm-headline">
          <p class="vm-summary"></p>
          <p class="vm-reference"></p>
        </div>
        <div class="vm-controls rpe-controls">
          <div class="vm-segmented" role="group" aria-label="Profitability view">
            <button type="button" data-metric="spread" aria-pressed="true">ROIC vs. WACC</button>
            <button type="button" data-metric="roe" aria-pressed="false">ROE</button>
          </div>
          <label class="rpe-search">
            <span class="sr-only">Filter ticker</span>
            <input id="roic-search" type="search" placeholder="Filter ticker…" autocomplete="off" />
          </label>
        </div>
      </div>
      <div class="rpe-toolbar">
        <div class="rpe-filters" role="group" aria-label="Filter by value creation">
          <button type="button" data-filter="all" aria-pressed="true">All</button>
          <button type="button" data-filter="above" aria-pressed="false">ROIC &gt; WACC</button>
          <button type="button" data-filter="roic20" aria-pressed="false">ROIC ≥ 20%</button>
          <button type="button" data-filter="below" aria-pressed="false">ROIC ≤ WACC</button>
        </div>
        <span class="cd-scale-note">Ticks mark 0% and +20% spread hurdle</span>
      </div>
      <div class="vm-body">
        <div class="vm-stage">
          <div class="ieg-table-header">
            <span class="cd-count"></span>
            <button type="button" class="ieg-expand-btn"></button>
          </div>
          <div class="vm-table-wrap">
            <table class="vm-table ieg-table">
              <thead>
                <tr>
                  <th scope="col">Ticker</th>
                  <th scope="col" class="roic-col-bar">ROIC − WACC spread</th>
                  <th scope="col">ROIC</th>
                  <th scope="col">WACC</th>
                  <th scope="col">ROE</th>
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
    const searchInput = explorer.querySelector("#roic-search");
    const countEl = explorer.querySelector(".cd-count");
    const expandBtn = explorer.querySelector(".ieg-expand-btn");
    const colBarEl = explorer.querySelector(".roic-col-bar");
    const tbody = explorer.querySelector("tbody");
    const detailEl = explorer.querySelector(".vm-detail");

    function filteredRows() {
      const q = normTicker(searchTerm);
      const list = companies.filter((c) => {
        if (q && !normTicker(c.ticker).includes(q)) return false;
        if (filter === "above") return c.aboveWacc === true;
        if (filter === "roic20") return isNum(c.roic) && c.roic >= 0.2;
        if (filter === "below") return c.aboveWacc === false;
        return true;
      });
      return list.sort((a, b) => {
        const av = metric === "spread" ? a.spread : a.roe;
        const bv = metric === "spread" ? b.spread : b.roe;
        if (!isNum(av) && !isNum(bv)) return a.ticker.localeCompare(b.ticker);
        if (!isNum(av)) return 1;
        if (!isNum(bv)) return -1;
        return bv - av;
      });
    }

    function updateHeader() {
      const validSpread = companies.filter((c) => isNum(c.spread));
      const creators = validSpread.filter((c) => c.aboveWacc === true).length;
      summaryEl.textContent = `${creators} of ${validSpread.length} covered companies earn ROIC above their estimated WACC.`;
      refEl.textContent = `Annual statement ROIC & ROE compared against WACC snapshot${asOfText !== "Not available" ? ` (${asOfText})` : ""}. Positive spread indicates value creation above financing cost.`;
      colBarEl.textContent = metric === "spread" ? "ROIC − WACC spread" : "Return on equity (ROE)";
      explorer.querySelectorAll("[data-metric]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.metric === metric)));
      explorer.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === filter)));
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
      const roicNm = !isNum(target.roic) && isNotMeaningfulStatus(target.roicStatus);
      const fyNum = target.fiscalYear || target.roicFiscalYear || target.roeFiscalYear;
      const fyLabel = fyNum ? `FY${fyNum}` : "latest fiscal year";
      eyebrow.textContent = target.aboveWacc === true
        ? "Value creator · ROIC > WACC"
        : target.aboveWacc === false
          ? "Below cost of capital"
          : roicNm
            ? "Capital-light / N/M ROIC"
            : "Incomplete ROIC/WACC";
      const h4 = document.createElement("h4");
      h4.textContent = target.ticker;
      const p = document.createElement("p");
      if (isNum(target.spread)) {
        p.textContent = `Earns ${fmtRatioPct(target.roic, false)} ROIC against ${fmtRatioPct(target.wacc, false)} WACC (${fmtRatioPct(target.spread)} excess spread).`;
      } else if (target.roicStatus === "nonpositive_ic") {
        p.textContent = `ROIC is not meaningful in ${fyLabel} due to negative net invested capital (capital-light business / share buybacks).`;
      } else if (target.roicStatus === "near_zero_ic") {
        p.textContent = `ROIC is not meaningful in ${fyLabel} due to near-zero net invested capital (<5% of assets and <15% of gross capital).`;
      } else {
        p.textContent = "One or more profitability inputs are missing in the latest annual filing snapshot.";
      }
      detailEl.append(eyebrow, h4, p);
      const roicText = isNum(target.roic)
        ? fmtRatioPct(target.roic, false)
        : isNotMeaningfulStatus(target.roicStatus)
          ? formatProfitabilityStatus(target.roicStatus, "ROIC").replace(/^ROIC /, "")
          : "Not available";
      const roeText = isNum(target.roe)
        ? fmtRatioPct(target.roe, false)
        : isNotMeaningfulStatus(target.roeStatus)
          ? formatProfitabilityStatus(target.roeStatus, "ROE").replace(/^ROE /, "")
          : "Not available";
      appendDl(detailEl, [
        ["ROIC", roicText],
        ["WACC", fmtRatioPct(target.wacc, false)],
        ["ROIC − WACC spread", isNum(target.spread) ? fmtRatioPct(target.spread) : (roicNm ? "N/M" : "Not available")],
        ["ROE", roeText],
        ["Cost of equity", fmtRatioPct(target.costOfEquity, false)],
        ["Beta", fmtNum(target.beta, 2)],
        ["Fiscal year", fyNum ? `FY${fyNum}` : "Not available"],
      ]);
      appendDetailActions(detailEl, target.ticker, target.detailsUrl);
    }

    function renderTable() {
      const rows = filteredRows();
      const showAll = expanded || searchTerm.trim().length > 0 || rows.length <= DEFAULT_LIMIT;
      const visible = showAll ? rows : rows.slice(0, DEFAULT_LIMIT);
      countEl.textContent = `Showing ${visible.length} of ${rows.length} ${rows.length === 1 ? "company" : "companies"}`;
      expandBtn.hidden = searchTerm.trim().length > 0 || rows.length <= DEFAULT_LIMIT;
      expandBtn.textContent = expanded ? `Show top ${DEFAULT_LIMIT}` : `Show all ${rows.length}`;

      tbody.replaceChildren();
      if (!visible.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 5;
        td.textContent = "No companies match the current filter.";
        tr.append(td);
        tbody.append(tr);
        return;
      }

      const cap = metric === "spread" ? 0.65 : 1.0;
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

        // Diverging bar cell
        const tdBar = document.createElement("td");
        const rawVal = metric === "spread" ? row.spread : row.roe;
        if (isNum(rawVal)) {
          const wrap = document.createElement("div");
          wrap.className = "ieg-bar-wrap";
          const track = document.createElement("span");
          track.className = "ieg-track";
          const fill = document.createElement("span");
          fill.className = `ieg-fill ${rawVal >= 0 ? "ieg-fill--fav" : "ieg-fill--dem"}`;
          const mag = Math.min(50, (Math.abs(rawVal) / cap) * 50);
          if (rawVal >= 0) {
            fill.style.left = "50%";
            fill.style.width = `${Math.max(2, mag).toFixed(1)}%`;
          } else {
            fill.style.left = `${(50 - Math.max(2, mag)).toFixed(1)}%`;
            fill.style.width = `${Math.max(2, mag).toFixed(1)}%`;
          }
          track.append(fill);
          const ref20 = document.createElement("span");
          ref20.className = "cd-bar-ref";
          ref20.style.left = `${(50 + (0.2 / cap) * 50).toFixed(1)}%`;
          ref20.title = "+20% hurdle";
          track.append(ref20);
          const lbl = document.createElement("span");
          lbl.className = `ieg-gap-val ${rawVal >= 0 ? "rpe-pos" : "rpe-neg"}`;
          lbl.textContent = fmtRatioPct(rawVal);
          wrap.append(track, lbl);
          tdBar.append(wrap);
        } else {
          tdBar.className = "rpe-muted";
          tdBar.textContent = "—";
        }
        tr.append(tdBar);

        const roicCellNm = !isNum(row.roic) && isNotMeaningfulStatus(row.roicStatus);
        const roeCellNm = !isNum(row.roe) && isNotMeaningfulStatus(row.roeStatus);
        [
          {
            txt: isNum(row.roic) ? fmtRatioPct(row.roic, false) : (roicCellNm ? "N/M" : "—"),
            title: roicCellNm ? formatProfitabilityStatus(row.roicStatus, "ROIC") : "",
            muted: !isNum(row.roic),
          },
          {
            txt: isNum(row.wacc) ? fmtRatioPct(row.wacc, false) : "—",
            title: "",
            muted: !isNum(row.wacc),
          },
          {
            txt: isNum(row.roe) ? fmtRatioPct(row.roe, false) : (roeCellNm ? "N/M" : "—"),
            title: roeCellNm ? formatProfitabilityStatus(row.roeStatus, "ROE") : "",
            muted: !isNum(row.roe),
          },
        ].forEach(({ txt, title, muted }) => {
          const td = document.createElement("td");
          td.textContent = txt;
          if (title) td.title = title;
          if (muted) td.className = "rpe-muted";
          tr.append(td);
        });
        tbody.append(tr);
      });
    }

    searchInput.addEventListener("input", () => {
      searchTerm = searchInput.value;
      const m = filteredRows();
      if (m.length === 1) selected = m[0];
      renderTable();
      renderDetail();
    });
    expandBtn.addEventListener("click", () => { expanded = !expanded; renderTable(); });
    explorer.querySelectorAll("[data-metric]").forEach((b) => b.addEventListener("click", () => {
      metric = b.dataset.metric;
      updateHeader();
      renderTable();
    }));
    explorer.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
      filter = b.dataset.filter;
      updateHeader();
      renderTable();
      renderDetail();
    }));

    card.querySelector(".chart-reader-frame").before(explorer);
    card.classList.add("cd-enhanced");
    const capH3 = card.querySelector(".chart-reader-caption h3");
    const capP = card.querySelector(".chart-reader-caption p");
    if (capH3) capH3.textContent = "Profitability and the cost of capital";
    if (capP) capP.textContent = "Compare return on invested capital (ROIC) against WACC and return on equity (ROE) across covered companies.";

    updateHeader();
    renderTable();
    renderDetail();

    const validSpread = companies.filter((c) => isNum(c.spread));
    const creators = validSpread.filter((c) => c.aboveWacc === true).length;
    upgradePreview(
      "Profitability and the cost of capital",
      buildMiniHorizontalBars(validSpread, {
        valueFn: (r) => r.spread,
        labelFn: (r) => fmtRatioPct(r.spread),
        maxVal: Math.max(0.4, ...validSpread.slice(0, 8).map((r) => Math.abs(r.spread))),
        colorFn: (r) => (r.spread >= 0 ? "var(--accent, #6cd6c4)" : "var(--bad-strong, #e07b7b)"),
        title: "Top ROIC − WACC spreads",
        subtitle: `${creators}/${validSpread.length} > WACC`,
      }),
      `${creators} of ${validSpread.length} companies earn ROIC above their cost of capital.`
    );

    registry.set(card.id, {
      focusTicker(ticker) {
        const hit = findByTicker(companies, ticker);
        if (!hit) return;
        selected = hit;
        filter = "all";
        searchTerm = hit.ticker;
        searchInput.value = hit.ticker;
        expanded = true;
        updateHeader();
        renderTable();
        renderDetail();
      },
    });
  }

  // ---- Explorer 2: Climb Back to All-Time High ----

  function mountAthExplorer(card, data, registry) {
    const companies = data.companies;
    let metric = "returnToAth"; // "returnToAth" | "maxTuwYears" | "expectedAnnualReturn"
    let filter = "all"; // "all" | "deep" | "moderate" | "near"
    let searchTerm = "";
    let expanded = false;
    let selected = companies[0] || null;
    const asOfText = fmtIsoDate(data.asOf);

    const explorer = document.createElement("div");
    explorer.className = "valuation-explorer ieg-explorer cd-explorer";
    explorer.innerHTML = `
      <div class="vm-header">
        <div class="vm-headline">
          <p class="vm-summary"></p>
          <p class="vm-reference"></p>
        </div>
        <div class="vm-controls rpe-controls">
          <div class="vm-segmented" role="group" aria-label="Recovery metric">
            <button type="button" data-metric="returnToAth" aria-pressed="true">Gain to ATH</button>
            <button type="button" data-metric="maxTuwYears" aria-pressed="false">Recovery yrs</button>
            <button type="button" data-metric="expectedAnnualReturn" aria-pressed="false">Implied / yr</button>
          </div>
          <label class="rpe-search">
            <span class="sr-only">Filter ticker</span>
            <input id="ath-search" type="search" placeholder="Filter ticker…" autocomplete="off" />
          </label>
        </div>
      </div>
      <div class="rpe-toolbar">
        <div class="rpe-filters" role="group" aria-label="Filter by climb size">
          <button type="button" data-filter="all" aria-pressed="true">All</button>
          <button type="button" data-filter="deep" aria-pressed="false">&gt;25% climb</button>
          <button type="button" data-filter="moderate" aria-pressed="false">5–25% climb</button>
          <button type="button" data-filter="near" aria-pressed="false">Near ATH (&lt;5%)</button>
        </div>
        <span class="cd-scale-note ath-scale-note">Dashed tick marks +25% climb threshold</span>
      </div>
      <div class="vm-body">
        <div class="vm-stage">
          <div class="ieg-table-header">
            <span class="cd-count"></span>
            <button type="button" class="ieg-expand-btn"></button>
          </div>
          <div class="vm-table-wrap">
            <table class="vm-table ieg-table">
              <thead>
                <tr>
                  <th scope="col">Ticker</th>
                  <th scope="col" class="ath-col-bar">Gain needed to ATH</th>
                  <th scope="col">Drawdown</th>
                  <th scope="col">1.25× max TUW</th>
                  <th scope="col">Implied / yr</th>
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
    const searchInput = explorer.querySelector("#ath-search");
    const countEl = explorer.querySelector(".cd-count");
    const expandBtn = explorer.querySelector(".ieg-expand-btn");
    const colBarEl = explorer.querySelector(".ath-col-bar");
    const scaleNoteEl = explorer.querySelector(".ath-scale-note");
    const tbody = explorer.querySelector("tbody");
    const detailEl = explorer.querySelector(".vm-detail");

    function filteredRows() {
      const q = normTicker(searchTerm);
      const list = companies.filter((c) => {
        if (q && !normTicker(c.ticker).includes(q)) return false;
        if (filter === "deep") return isNum(c.returnToAth) && c.returnToAth > 0.25;
        if (filter === "moderate") return isNum(c.returnToAth) && c.returnToAth >= 0.05 && c.returnToAth <= 0.25;
        if (filter === "near") return isNum(c.returnToAth) && c.returnToAth < 0.05;
        return true;
      });
      return list.sort((a, b) => {
        const av = a[metric];
        const bv = b[metric];
        if (!isNum(av) && !isNum(bv)) return a.ticker.localeCompare(b.ticker);
        if (!isNum(av)) return 1;
        if (!isNum(bv)) return -1;
        return bv - av;
      });
    }

    function updateHeader() {
      const valid = companies.filter((c) => isNum(c.returnToAth));
      const deep = valid.filter((c) => c.returnToAth > 0.25).length;
      const near = valid.filter((c) => c.returnToAth < 0.05).length;
      summaryEl.textContent = `${deep} of ${valid.length} stocks need >25% to regain their all-time high; ${near} sit within 5% of peak.`;
      refEl.textContent = `Recovery horizon uses 1.25× each stock’s longest historical underwater episode${asOfText !== "Not available" ? ` · Data as of ${asOfText}` : ""}. Arithmetic only, not a return forecast.`;
      colBarEl.textContent = metric === "returnToAth"
        ? "Gain needed to ATH"
        : metric === "maxTuwYears"
          ? "1.25× max time underwater (yrs)"
          : "Implied annual return to ATH";
      if (scaleNoteEl) {
        scaleNoteEl.textContent = metric === "returnToAth"
          ? "Dashed tick marks +25% climb threshold (scale 0–300%)"
          : metric === "maxTuwYears"
            ? "Dashed tick marks 5-year recovery horizon (scale 0–15y)"
            : "Dashed tick marks 15%/yr return hurdle (scale 0–40%)";
      }
      explorer.querySelectorAll("[data-metric]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.metric === metric)));
      explorer.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === filter)));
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
      eyebrow.textContent = isNum(target.returnToAth)
        ? (target.returnToAth > 0.25 ? "Deep climb to ATH" : target.returnToAth < 0.05 ? "Near all-time high" : "Moderate pullback")
        : "Recovery data unavailable";
      const h4 = document.createElement("h4");
      h4.textContent = target.ticker;
      const p = document.createElement("p");
      p.textContent = isNum(target.returnToAth)
        ? `Down ${fmtRatioPct(target.currentDrawdown, false)} from peak, requiring a ${fmtRatioPct(target.returnToAth)} rally to match its all-time high.`
        : "Recovery arithmetic is unavailable for this ticker.";
      detailEl.append(eyebrow, h4, p);
      appendDl(detailEl, [
        ["Gain required to ATH", fmtRatioPct(target.returnToAth)],
        ["Current drawdown", fmtRatioPct(target.currentDrawdown, false)],
        ["Days underwater now", isNum(target.currentTuwDays) ? `${target.currentTuwDays} days` : "Not available"],
        ["1.25× max historical TUW", isNum(target.maxTuwYears) ? `${target.maxTuwYears.toFixed(1)} yrs` : "Not available"],
        ["Implied annual return", fmtRatioPct(target.expectedAnnualReturn)],
        ["Deepest historical DD", fmtRatioPct(target.maxHistoricalDrawdown, false)],
        ["Drawdown quantile", isNum(target.invquantDd) ? `${target.invquantDd.toFixed(1)} / 100` : "Not available"],
      ]);
      appendDetailActions(detailEl, target.ticker, target.detailsUrl);
    }

    function renderTable() {
      const rows = filteredRows();
      const showAll = expanded || searchTerm.trim().length > 0 || rows.length <= DEFAULT_LIMIT;
      const visible = showAll ? rows : rows.slice(0, DEFAULT_LIMIT);
      countEl.textContent = `Showing ${visible.length} of ${rows.length} ${rows.length === 1 ? "company" : "companies"}`;
      expandBtn.hidden = searchTerm.trim().length > 0 || rows.length <= DEFAULT_LIMIT;
      expandBtn.textContent = expanded ? `Show top ${DEFAULT_LIMIT}` : `Show all ${rows.length}`;

      tbody.replaceChildren();
      if (!visible.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 5;
        td.textContent = "No companies match the current filter.";
        tr.append(td);
        tbody.append(tr);
        return;
      }

      const cap = metric === "returnToAth" ? 3.0 : metric === "maxTuwYears" ? 15 : 0.4;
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

        const tdBar = document.createElement("td");
        const v = row[metric];
        if (isNum(v)) {
          const wrap = document.createElement("div");
          wrap.className = "cd-bar-cell";
          const track = document.createElement("span");
          track.className = "cd-bar-track";
          const fill = document.createElement("span");
          fill.className = "cd-bar-fill";
          fill.style.width = `${Math.max(2, Math.min(100, (Math.max(0, v) / cap) * 100)).toFixed(1)}%`;
          fill.dataset.tone = metric === "expectedAnnualReturn"
            ? (v >= 0.15 ? "pos" : "accent")
            : metric === "returnToAth"
              ? (v > 0.25 ? "pos" : v >= 0.05 ? "accent" : "muted")
              : "accent";
          track.append(fill);
          const refVal = metric === "returnToAth" ? 0.25 : metric === "maxTuwYears" ? 5 : 0.15;
          const refMark = document.createElement("span");
          refMark.className = "cd-bar-ref";
          refMark.style.left = `${((refVal / cap) * 100).toFixed(1)}%`;
          refMark.title = metric === "returnToAth" ? "+25% climb" : metric === "maxTuwYears" ? "5y horizon" : "15%/yr hurdle";
          track.append(refMark);
          const lbl = document.createElement("span");
          lbl.className = "cd-bar-val";
          lbl.textContent = metric === "maxTuwYears" ? `${v.toFixed(1)}y` : fmtRatioPct(v, metric !== "returnToAth");
          wrap.append(track, lbl);
          tdBar.append(wrap);
        } else {
          tdBar.className = "rpe-muted";
          tdBar.textContent = "—";
        }
        tr.append(tdBar);

        [
          isNum(row.currentDrawdown) ? fmtRatioPct(row.currentDrawdown, false) : "—",
          isNum(row.maxTuwYears) ? `${row.maxTuwYears.toFixed(1)}y` : "—",
          isNum(row.expectedAnnualReturn) ? fmtRatioPct(row.expectedAnnualReturn) : "—",
        ].forEach((txt) => {
          const td = document.createElement("td");
          td.textContent = txt;
          tr.append(td);
        });
        tbody.append(tr);
      });
    }

    searchInput.addEventListener("input", () => {
      searchTerm = searchInput.value;
      const m = filteredRows();
      if (m.length === 1) selected = m[0];
      renderTable();
      renderDetail();
    });
    expandBtn.addEventListener("click", () => { expanded = !expanded; renderTable(); });
    explorer.querySelectorAll("[data-metric]").forEach((b) => b.addEventListener("click", () => {
      metric = b.dataset.metric;
      updateHeader();
      renderTable();
    }));
    explorer.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
      filter = b.dataset.filter;
      updateHeader();
      renderTable();
      renderDetail();
    }));

    card.querySelector(".chart-reader-frame").before(explorer);
    card.classList.add("cd-enhanced");
    const capH3 = card.querySelector(".chart-reader-caption h3");
    const capP = card.querySelector(".chart-reader-caption p");
    if (capH3) capH3.textContent = "The climb back to an all-time high";
    if (capP) capP.textContent = "Compare the gain required to regain each stock’s previous peak alongside conservative historical recovery times.";

    updateHeader();
    renderTable();
    renderDetail();

    const valid = companies.filter((c) => isNum(c.returnToAth));
    const deep = valid.filter((c) => c.returnToAth > 0.25).length;
    upgradePreview(
      "The climb back to an all-time high",
      buildMiniHorizontalBars(valid, {
        valueFn: (r) => Math.log10(1 + Math.max(0, r.returnToAth) * 10),
        labelFn: (r) => `+${(r.returnToAth * 100).toFixed(0)}%`,
        maxVal: Math.max(1.5, ...valid.slice(0, 8).map((r) => Math.log10(1 + Math.max(0, r.returnToAth) * 10))),
        colorFn: (r) => (r.returnToAth > 0.25 ? "var(--accent, #6cd6c4)" : "var(--cool-strong, #7ab8d9)"),
        title: "Largest climbs to all-time high (log bars)",
        subtitle: `${deep} need >25%`,
      }),
      `${deep} of ${valid.length} stocks require >25% upside to reclaim their previous peak.`
    );

    registry.set(card.id, {
      focusTicker(ticker) {
        const hit = findByTicker(companies, ticker);
        if (!hit) return;
        selected = hit;
        filter = "all";
        searchTerm = hit.ticker;
        searchInput.value = hit.ticker;
        expanded = true;
        updateHeader();
        renderTable();
        renderDetail();
      },
    });
  }

  // ---- Explorer 3: Potential Entry Signals (Oversold Screener) ----

  function mountOversoldSignalsExplorer(card, data, registry) {
    const recent = data.recentSignals || [];
    const byTicker = data.byTicker || [];
    let mode = "recent"; // "recent" | "byTicker"
    let filter = "all"; // "all" | "30d" | "elo100"
    let searchTerm = "";
    let expanded = false;
    let selectedTicker = recent[0]?.ticker || byTicker[0]?.ticker || null;
    const asOfText = fmtIsoDate(data.asOf);

    const explorer = document.createElement("div");
    explorer.className = "valuation-explorer ieg-explorer cd-explorer";
    explorer.innerHTML = `
      <div class="vm-header">
        <div class="vm-headline">
          <p class="vm-summary"></p>
          <p class="vm-reference"></p>
        </div>
        <div class="vm-controls rpe-controls">
          <div class="vm-segmented" role="group" aria-label="Signal view">
            <button type="button" data-mode="recent" aria-pressed="true">Recent 50</button>
            <button type="button" data-mode="byTicker" aria-pressed="false">By ticker (${byTicker.length})</button>
          </div>
          <label class="rpe-search">
            <span class="sr-only">Filter ticker</span>
            <input id="os-signals-search" type="search" placeholder="Filter ticker…" autocomplete="off" />
          </label>
        </div>
      </div>
      <div class="rpe-toolbar">
        <div class="rpe-filters" role="group" aria-label="Filter signals">
          <button type="button" data-filter="all" aria-pressed="true">All</button>
          <button type="button" data-filter="30d" aria-pressed="false">Last 30 days</button>
          <button type="button" data-filter="cagr15" aria-pressed="false">Compounders (5Y ≥15%)</button>
          <button type="button" data-filter="elo100" aria-pressed="false">Elo rank ≤ 100</button>
        </div>
      </div>
      <div class="vm-body">
        <div class="vm-stage">
          <div class="ieg-table-header">
            <span class="cd-count"></span>
            <button type="button" class="ieg-expand-btn"></button>
          </div>
          <div class="vm-table-wrap">
            <table class="vm-table ieg-table">
              <thead>
                <tr>
                  <th scope="col">Ticker</th>
                  <th scope="col">Signal date</th>
                  <th scope="col" class="os-col-3">Signal price</th>
                  <th scope="col">5Y CAGR (EUR)</th>
                  <th scope="col">Elo rank</th>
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
    const searchInput = explorer.querySelector("#os-signals-search");
    const countEl = explorer.querySelector(".cd-count");
    const expandBtn = explorer.querySelector(".ieg-expand-btn");
    const col3El = explorer.querySelector(".os-col-3");
    const tbody = explorer.querySelector("tbody");
    const detailEl = explorer.querySelector(".vm-detail");

    function currentRows() {
      const q = normTicker(searchTerm);
      const base = mode === "recent" ? recent : byTicker;
      return base.filter((row) => {
        if (q && !normTicker(row.ticker).includes(q)) return false;
        const dt = mode === "recent" ? row.date : row.latestDate;
        if (filter === "30d") {
          const age = daysSinceIso(dt, data.asOf);
          return age !== null && age <= 30;
        }
        if (filter === "cagr15") return isNum(row.cagr5yEur) && row.cagr5yEur >= 0.15;
        if (filter === "elo100") return isNum(row.eloRank) && row.eloRank <= 100;
        return true;
      });
    }

    function updateHeader() {
      const recent30 = byTicker.filter((r) => {
        const age = daysSinceIso(r.latestDate, data.asOf);
        return age !== null && age <= 30;
      }).length;
      summaryEl.textContent = `${recent30} stocks triggered an oversold entry signal in the past 30 days (${byTicker.length} tickers tracked historically).`;
      refEl.textContent = `CUSUM left-tail downside screen${asOfText !== "Not available" ? ` · Updated ${asOfText}` : ""}. Treat triggers as research prompts rather than automatic buys.`;
      col3El.textContent = mode === "recent" ? "Signal price" : "Total triggers";
      explorer.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
      explorer.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === filter)));
    }

    function renderDetail() {
      detailEl.replaceChildren();
      const summary = findByTicker(byTicker, selectedTicker);
      const recentRow = recent.find((r) => normTicker(r.ticker) === normTicker(selectedTicker)) || null;
      const target = summary || recentRow;
      if (!target) {
        const p = document.createElement("p");
        p.textContent = "Select a signal row to inspect historical trigger context.";
        detailEl.append(p);
        return;
      }
      const latestDt = summary?.latestDate || recentRow?.date;
      const age = daysSinceIso(latestDt, data.asOf);
      const eyebrow = document.createElement("span");
      eyebrow.className = "vm-eyebrow";
      eyebrow.textContent = age !== null && age <= 30 ? `Recent trigger · ${age}d ago` : "Historical oversold profile";
      const h4 = document.createElement("h4");
      h4.textContent = target.ticker;
      const p = document.createElement("p");
      p.textContent = summary
        ? `Triggered ${summary.signalCount} historical oversold ${summary.signalCount === 1 ? "signal" : "signals"}, most recently on ${fmtIsoDate(latestDt)}.`
        : `Oversold trigger recorded on ${fmtIsoDate(latestDt)}.`;
      detailEl.append(eyebrow, h4, p);
      appendDl(detailEl, [
        ["Latest signal date", fmtIsoDate(latestDt)],
        ["Signal price", isNum(summary?.latestPrice ?? recentRow?.price) ? fmtNum(summary?.latestPrice ?? recentRow?.price, 2) : "Not available"],
        ["Historical triggers", isNum(summary?.signalCount) ? String(summary.signalCount) : "Not available"],
        ["5Y CAGR (EUR)", fmtRatioPct(summary?.cagr5yEur ?? recentRow?.cagr5yEur)],
        ["Avg log cum. return", isNum(summary?.avgCumReturn ?? recentRow?.avgCumReturn) ? fmtNum(summary?.avgCumReturn ?? recentRow?.avgCumReturn, 2) : "Not available"],
        ["Elo rank", isNum(summary?.eloRank ?? recentRow?.eloRank) ? `#${summary?.eloRank ?? recentRow?.eloRank}` : "Not ranked"],
      ]);
      appendDetailActions(detailEl, target.ticker, summary?.detailsUrl || recentRow?.detailsUrl);
    }

    function renderTable() {
      const rows = currentRows();
      const showAll = expanded || searchTerm.trim().length > 0 || rows.length <= DEFAULT_LIMIT;
      const visible = showAll ? rows : rows.slice(0, DEFAULT_LIMIT);
      countEl.textContent = `Showing ${visible.length} of ${rows.length} ${mode === "recent" ? "signals" : "tickers"}`;
      expandBtn.hidden = searchTerm.trim().length > 0 || rows.length <= DEFAULT_LIMIT;
      expandBtn.textContent = expanded ? `Show top ${DEFAULT_LIMIT}` : `Show all ${rows.length}`;

      tbody.replaceChildren();
      if (!visible.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 5;
        td.textContent = "No signals match the current filter.";
        tr.append(td);
        tbody.append(tr);
        return;
      }

      visible.forEach((row) => {
        const tr = document.createElement("tr");
        const isSel = normTicker(row.ticker) === normTicker(selectedTicker);
        tr.dataset.ticker = row.ticker;
        tr.dataset.selected = String(isSel);

        const tdT = document.createElement("td");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "vm-table-company";
        btn.textContent = row.ticker;
        btn.setAttribute("aria-pressed", String(isSel));
        btn.addEventListener("click", () => {
          selectedTicker = row.ticker;
          renderTable();
          renderDetail();
        });
        tdT.append(btn);
        tr.append(tdT);

        const dt = mode === "recent" ? row.date : row.latestDate;
        const age = daysSinceIso(dt, data.asOf);
        const tdDate = document.createElement("td");
        tdDate.textContent = fmtIsoDate(dt);
        if (age !== null && age <= 30) {
          const pill = document.createElement("span");
          pill.className = "os-recency-pill";
          pill.textContent = age === 0 ? "Today" : `${age}d`;
          tdDate.append(" ", pill);
        }
        tr.append(tdDate);

        const td3 = document.createElement("td");
        td3.textContent = mode === "recent"
          ? (isNum(row.price) ? row.price.toFixed(2) : "—")
          : (isNum(row.signalCount) ? String(row.signalCount) : "—");
        tr.append(td3);

        const tdCagr = document.createElement("td");
        if (isNum(row.cagr5yEur)) {
          tdCagr.className = row.cagr5yEur >= 0 ? "rpe-pos" : "rpe-neg";
          tdCagr.textContent = fmtRatioPct(row.cagr5yEur);
        } else {
          tdCagr.className = "rpe-muted";
          tdCagr.textContent = "—";
        }
        tr.append(tdCagr);

        const tdElo = document.createElement("td");
        tdElo.textContent = isNum(row.eloRank) ? `#${row.eloRank}` : "—";
        tr.append(tdElo);
        tbody.append(tr);
      });
    }

    searchInput.addEventListener("input", () => {
      searchTerm = searchInput.value;
      const m = currentRows();
      if (m.length === 1) selectedTicker = m[0].ticker;
      renderTable();
      renderDetail();
    });
    expandBtn.addEventListener("click", () => { expanded = !expanded; renderTable(); });
    explorer.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
      mode = b.dataset.mode;
      updateHeader();
      renderTable();
      renderDetail();
    }));
    explorer.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
      filter = b.dataset.filter;
      updateHeader();
      renderTable();
      renderDetail();
    }));

    card.querySelector(".chart-reader-frame").before(explorer);
    card.classList.add("cd-enhanced");
    const capH3 = card.querySelector(".chart-reader-caption h3");
    const capP = card.querySelector(".chart-reader-caption p");
    if (capH3) capH3.textContent = "Potential entry signals";
    if (capP) capP.textContent = "Rule-based CUSUM oversold triggers ranked chronologically, paired with 5-year EUR CAGR and Elo rank.";

    updateHeader();
    renderTable();
    renderDetail();

    const recent30 = byTicker.filter((r) => {
      const age = daysSinceIso(r.latestDate, data.asOf);
      return age !== null && age <= 30;
    }).length;
    upgradePreview(
      "Potential entry signals",
      buildMiniSignalsList(recent),
      `${recent30} stocks triggered an oversold signal in the last 30 days.`
    );

    registry.set(card.id, {
      focusTicker(ticker) {
        const hit = findByTicker(byTicker, ticker);
        if (!hit) return;
        selectedTicker = hit.ticker;
        mode = "byTicker";
        filter = "all";
        searchTerm = hit.ticker;
        searchInput.value = hit.ticker;
        expanded = true;
        updateHeader();
        renderTable();
        renderDetail();
      },
    });
  }

  // ---- Explorer 4: Oversold Strategy Yearly Performance ----

  function mountOversoldPerformanceExplorer(card, data) {
    const yearly = data.yearly || [];
    if (!yearly.length) return;
    let view = "cagr"; // "cagr" | "multiple" | "table"
    let selectedYear = yearly[yearly.length - 1];
    let hoveredYear = null;
    let sortKey = "year";
    let sortDir = "desc";
    let lastWidth = 0;
    const asOfText = fmtIsoDate(data.asOf);

    const explorer = document.createElement("div");
    explorer.className = "valuation-explorer rpe-explorer cd-explorer";
    explorer.innerHTML = `
      <div class="vm-header">
        <div class="vm-headline">
          <p class="vm-summary"></p>
          <p class="vm-reference"></p>
        </div>
        <div class="vm-controls rpe-controls">
          <div class="vm-segmented" role="group" aria-label="Performance view">
            <button type="button" data-view="cagr" aria-pressed="true">Yearly CAGR</button>
            <button type="button" data-view="multiple" aria-pressed="false">Return multiple (×)</button>
            <button type="button" data-view="table" aria-pressed="false">Data table</button>
          </div>
        </div>
      </div>
      <div class="vm-body">
        <div class="vm-stage">
          <div class="os-chart-panel">
            <div class="chart-readout" aria-live="polite"></div>
            <div class="vm-chart" role="group" aria-label="Oversold strategy yearly performance chart"></div>
            <div class="vm-legend os-legend" aria-hidden="true"></div>
            <p class="vm-hint os-partial-note"></p>
          </div>
          <div class="os-table-panel vm-table-wrap" hidden>
            <table class="vm-table">
              <thead>
                <tr>
                  <th scope="col"><button type="button" data-sort="year" aria-sort="descending">Cohort year</button></th>
                  <th scope="col"><button type="button" data-sort="investment">Signals</button></th>
                  <th scope="col"><button type="button" data-sort="finalCap">Final cap</button></th>
                  <th scope="col"><button type="button" data-sort="multiple">Multiple</button></th>
                  <th scope="col"><button type="button" data-sort="cagr">Annualized CAGR</button></th>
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
    const chartPanel = explorer.querySelector(".os-chart-panel");
    const tablePanel = explorer.querySelector(".os-table-panel");
    const readoutEl = explorer.querySelector(".chart-readout");
    const chartEl = explorer.querySelector(".vm-chart");
    const legendEl = explorer.querySelector(".os-legend");
    const partialNoteEl = explorer.querySelector(".os-partial-note");
    const tbody = explorer.querySelector("tbody");
    const detailEl = explorer.querySelector(".vm-detail");

    const cagrs = yearly.map((y) => y.cagr).filter(isNum).sort((a, b) => a - b);
    const medCagr = cagrs.length ? cagrs[Math.floor(cagrs.length / 2)] : null;
    const ge10 = cagrs.filter((v) => v >= 0.1).length;
    const ge20 = cagrs.filter((v) => v >= 0.2).length;
    const partialYears = yearly.filter((y) => isNum(y.yearsElapsed) && y.yearsElapsed < 1);
    summaryEl.textContent = `${ge20} of ${cagrs.length} cohorts beat 20% CAGR · ${ge10} of ${cagrs.length} beat 10% · Median ${fmtRatioPct(medCagr)}.`;
    refEl.textContent = `1 unit invested per oversold trigger held to latest close (${yearly[0].year}–${yearly[yearly.length - 1].year}) · Dotted lines mark 10% and 20% compounding hurdles${asOfText !== "Not available" ? ` · Updated ${asOfText}` : ""}.`;
    partialNoteEl.textContent = partialYears.length
      ? `† ${partialYears.map((y) => `${y.year} (${y.yearsElapsed.toFixed(1)}y)`).join(", ")}: sub-1-year partial cohort shown unannualized. Click any bar to lock details.`
      : "Click any bar or use arrow keys to inspect exact cohort outcomes.";

    function updateReadout() {
      const y = hoveredYear || selectedYear;
      if (!y) {
        readoutEl.textContent = "Hover or click a cohort bar to inspect exact figures.";
        return;
      }
      const isPartial = isNum(y.yearsElapsed) && y.yearsElapsed < 1;
      const tier = isNum(y.cagr)
        ? (y.cagr >= 0.2 ? "≥ 20% hurdle" : y.cagr >= 0.1 ? "10–20% band" : y.cagr >= 0 ? "< 10%" : "Negative")
        : "N/A";
      readoutEl.replaceChildren();
      const strong = document.createElement("strong");
      strong.textContent = `${y.year}${isPartial ? "†" : ""}`;
      const meta = document.createElement("span");
      meta.textContent = `CAGR ${fmtRatioPct(y.cagr)} (${tier}) · Multiple ${isNum(y.multiple) ? `${y.multiple.toFixed(2)}×` : "—"} · ${fmtNum(y.investment, 0)} signals → ${fmtNum(y.finalCap, 1)} units · ${fmtNum(y.yearsElapsed, 1)} yrs`;
      readoutEl.append(strong, meta);
    }

    function updateLegend() {
      legendEl.replaceChildren();
      const items = view === "cagr"
        ? [
            ["vm-swatch vm-swatch-match", "≥ 20% CAGR"],
            ["vm-swatch os-swatch-mid", "10–20% CAGR"],
            ["vm-swatch vm-swatch-other", "0–10% CAGR"],
            ["vm-swatch rpe-swatch-neg", "< 0% CAGR"],
            ["chart-line-swatch chart-line-swatch--10", "10% hurdle"],
            ["chart-line-swatch chart-line-swatch--20", "20% target"],
          ]
        : [
            ["vm-swatch vm-swatch-match", "≥ 10× return"],
            ["vm-swatch os-swatch-mid", "2×–10× return"],
            ["vm-swatch vm-swatch-other", "1×–2× return"],
            ["vm-swatch rpe-swatch-neg", "< 1× (below cost)"],
            ["chart-line-swatch chart-line-swatch--10", "5× & 20× guides"],
          ];
      items.forEach(([cls, text]) => {
        const span = document.createElement("span");
        const icon = document.createElement("i");
        icon.className = cls;
        span.append(icon, text);
        legendEl.append(span);
      });
    }

    function renderDetail() {
      detailEl.replaceChildren();
      const y = selectedYear;
      if (!y) return;
      const isPartial = isNum(y.yearsElapsed) && y.yearsElapsed < 1;
      const eyebrow = document.createElement("span");
      eyebrow.className = "vm-eyebrow";
      eyebrow.textContent = isNum(y.cagr)
        ? `Cohort ${y.year} · ${y.cagr >= 0.2 ? "Beats 20% hurdle" : y.cagr >= 0.1 ? "Beats 10% hurdle" : y.cagr >= 0 ? "Below 10% hurdle" : "Negative return"}`
        : `Cohort ${y.year}`;
      const h4 = document.createElement("h4");
      h4.textContent = isNum(y.cagr) ? `${fmtRatioPct(y.cagr)} CAGR` : String(y.year);
      const p = document.createElement("p");
      p.textContent = `Investing 1 unit per oversold trigger in ${y.year} deployed ${fmtNum(y.investment, 0)} units and reached ${fmtNum(y.finalCap, 1)} units (${isNum(y.multiple) ? `${y.multiple.toFixed(2)}×` : "—"}) over ${fmtNum(y.yearsElapsed, 1)} elapsed years${isPartial ? " (partial year, unannualized)" : ""}.`;
      detailEl.append(eyebrow, h4, p);
      appendDl(detailEl, [
        ["Annualized CAGR", fmtRatioPct(y.cagr)],
        ["vs. 10% / 20% hurdles", isNum(y.cagr) ? `${fmtRatioPct(y.cagr - 0.1)} / ${fmtRatioPct(y.cagr - 0.2)}` : "Not available"],
        ["Return multiple", isNum(y.multiple) ? `${y.multiple.toFixed(2)}×` : "Not available"],
        ["Signals (invested)", fmtNum(y.investment, 0)],
        ["Final capital", fmtNum(y.finalCap, 1)],
        ["Elapsed years", isNum(y.yearsElapsed) ? `${y.yearsElapsed.toFixed(2)} yrs` : "Not available"],
      ]);
      updateReadout();
    }

    function drawChart() {
      if (view === "table") return;
      const width = Math.max(300, Math.round(chartEl.clientWidth || 640));
      lastWidth = width;
      const height = width < 480 ? 320 : 370;
      const box = { left: 54, right: width - 78, top: 30, bottom: height - 50 };
      const svg = svgNode("svg", {
        viewBox: `0 0 ${width} ${height}`,
        role: "img",
        "aria-label": view === "cagr" ? "Yearly CAGR of oversold strategy cohorts with 10% and 20% dotted hurdle lines" : "Log-scale return multiple of oversold strategy cohorts",
      });

      const n = yearly.length;
      const slot = (box.right - box.left) / n;

      if (view === "cagr") {
        const vals = yearly.map((y) => (isNum(y.cagr) ? y.cagr * 100 : 0));
        const yMax = Math.max(35, Math.ceil((Math.max(...vals, 25) + 3) / 5) * 5);
        const yMin = Math.min(0, Math.floor(Math.min(...vals, 0) / 5) * 5);
        const yScale = (v) => box.top + ((yMax - v) / Math.max(1, yMax - yMin)) * (box.bottom - box.top);

        // Gridlines every 10%
        const step = yMax - yMin > 80 ? 20 : 10;
        for (let t = Math.ceil(yMin / step) * step; t <= yMax; t += step) {
          const py = yScale(t);
          if (t === 10 || t === 20) {
            svg.append(svgNode("text", { x: box.left - 8, y: py + 4, "text-anchor": "end", class: t === 20 ? "chart-axis-20" : "chart-axis-10" }, `${t}%`));
          } else {
            svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: py, y2: py, class: t === 0 ? "chart-zero-line" : "vm-grid" }));
            svg.append(svgNode("text", { x: box.left - 8, y: py + 4, "text-anchor": "end", class: "vm-axis-label" }, `${t}%`));
          }
        }

        // Axis spines
        svg.append(svgNode("line", { x1: box.left, x2: box.left, y1: box.top, y2: box.bottom, class: "chart-axis-spine" }));
        svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: box.bottom, y2: box.bottom, class: "chart-axis-spine" }));
        svg.append(svgNode("text", { x: box.left, y: 16, class: "vm-axis-title" }, "Annualized CAGR (%) ↑"));
        svg.append(svgNode("text", { x: (box.left + box.right) / 2, y: height - 10, "text-anchor": "middle", class: "vm-axis-title" }, "Entry cohort year →"));

        const zeroY = yScale(0);
        const bw = Math.max(4, slot * 0.68);
        yearly.forEach((row, i) => {
          const v = isNum(row.cagr) ? row.cagr * 100 : 0;
          const x = box.left + i * slot + (slot - bw) / 2;
          const py = yScale(v);
          const y = v >= 0 ? py : zeroY;
          const h = Math.max(2, Math.abs(py - zeroY));
          const isSel = row === selectedYear;
          const isPartial = isNum(row.yearsElapsed) && row.yearsElapsed < 1;
          const g = svgNode("g", {
            class: "vm-point",
            tabindex: "0",
            role: "button",
            "aria-pressed": String(isSel),
            "aria-label": `${row.year}: CAGR ${fmtRatioPct(row.cagr)}, multiple ${isNum(row.multiple) ? `${row.multiple.toFixed(2)}×` : "unavailable"}, ${row.investment} signals.`,
          });
          // Generous transparent hit column for smooth hover/click
          g.append(svgNode("rect", { x: box.left + i * slot, y: box.top, width: slot, height: box.bottom - box.top, fill: "transparent" }));
          g.append(svgNode("rect", {
            x,
            y,
            width: bw,
            height: h,
            rx: 2,
            fill: cagrTierColor(row.cagr),
            opacity: selectedYear && !isSel ? 0.68 : 1,
            stroke: isSel ? "var(--text, #f1f6f4)" : "none",
            "stroke-width": isSel ? 1.8 : 0,
          }));
          if (isSel) {
            g.append(svgNode("text", {
              x: x + bw / 2,
              y: Math.max(box.top + 11, y - 6),
              "text-anchor": "middle",
              class: "os-bar-val",
            }, `${v.toFixed(1)}%${isPartial ? "†" : ""}`));
          } else if (isPartial) {
            svg.append(svgNode("text", {
              x: x + bw / 2,
              y: Math.max(box.top + 10, y - 4),
              "text-anchor": "middle",
              class: "vm-axis-label",
            }, "†"));
          }
          const tickStep = width < 520 ? 5 : 3;
          if ((i % tickStep === 0 && n - 1 - i >= 2) || i === n - 1) {
            svg.append(svgNode("line", { x1: x + bw / 2, x2: x + bw / 2, y1: box.bottom, y2: box.bottom + 4, class: "chart-axis-spine" }));
            svg.append(svgNode("text", { x: x + bw / 2, y: box.bottom + 18, "text-anchor": "middle", class: "vm-axis-label" }, String(row.year)));
          }
          g.addEventListener("mouseenter", () => { hoveredYear = row; updateReadout(); });
          g.addEventListener("mouseleave", () => { hoveredYear = null; updateReadout(); });
          g.addEventListener("focus", () => { hoveredYear = row; updateReadout(); });
          g.addEventListener("blur", () => { hoveredYear = null; updateReadout(); });
          g.addEventListener("click", () => { selectedYear = row; renderDetail(); renderTable(); drawChart(); });
          g.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter" || ev.key === " ") {
              ev.preventDefault();
              selectedYear = row;
              renderDetail();
              renderTable();
              drawChart();
            }
          });
          svg.append(g);
        });

        // Draw 10% and 20% dotted hurdle lines ON TOP of bars so they stay unmistakable across every cohort
        [
          { val: 10, cls: "chart-hurdle-10", lblCls: "chart-hurdle-label-10", text: "10% hurdle" },
          { val: 20, cls: "chart-hurdle-20", lblCls: "chart-hurdle-label-20", text: "20% target" },
        ].forEach(({ val, cls, lblCls, text }) => {
          if (val < yMin || val > yMax) return;
          const py = yScale(val);
          svg.append(svgNode("line", {
            x1: box.left,
            x2: box.right,
            y1: py,
            y2: py,
            class: cls,
            "pointer-events": "none",
          }));
          svg.append(svgNode("text", {
            x: box.right + 6,
            y: py + 4,
            class: lblCls,
          }, text));
        });
      } else {
        // Log-scale Return Multiple (x) view so older 100x cohorts don't crush recent 1.1x–5x cohorts
        const mults = yearly.map((y) => (isNum(y.multiple) && y.multiple > 0 ? y.multiple : 1));
        const yMinLog = Math.log10(Math.min(0.5, ...mults));
        const yMaxLog = Math.log10(Math.max(120, ...mults) * 1.15);
        const yScale = (v) => {
          const lv = Math.log10(Math.max(0.25, v));
          return box.top + ((yMaxLog - lv) / Math.max(0.5, yMaxLog - yMinLog)) * (box.bottom - box.top);
        };

        const ticks = [0.5, 1, 2, 5, 10, 20, 50, 100].filter((t) => Math.log10(t) >= yMinLog - 0.01 && Math.log10(t) <= yMaxLog + 0.01);
        ticks.forEach((t) => {
          const py = yScale(t);
          const isGuide = t === 5 || t === 20;
          svg.append(svgNode("line", {
            x1: box.left,
            x2: box.right,
            y1: py,
            y2: py,
            class: t === 1 ? "chart-zero-line" : isGuide ? "chart-hurdle-10" : "vm-grid",
          }));
          svg.append(svgNode("text", { x: box.left - 8, y: py + 4, "text-anchor": "end", class: "vm-axis-label" }, `${t}×`));
          if (t === 1 || isGuide) {
            svg.append(svgNode("text", {
              x: box.right + 6,
              y: py + 4,
              class: t === 1 ? "vm-axis-label" : "chart-hurdle-label-10",
            }, t === 1 ? "1× cost" : `${t}×`));
          }
        });

        svg.append(svgNode("line", { x1: box.left, x2: box.left, y1: box.top, y2: box.bottom, class: "chart-axis-spine" }));
        svg.append(svgNode("line", { x1: box.left, x2: box.right, y1: box.bottom, y2: box.bottom, class: "chart-axis-spine" }));
        svg.append(svgNode("text", { x: box.left, y: 16, class: "vm-axis-title" }, "Terminal Return Multiple (log scale) ↑"));
        svg.append(svgNode("text", { x: (box.left + box.right) / 2, y: height - 10, "text-anchor": "middle", class: "vm-axis-title" }, "Entry cohort year →"));

        const oneY = yScale(1);
        const bw = Math.max(4, slot * 0.68);
        yearly.forEach((row, i) => {
          const m = isNum(row.multiple) && row.multiple > 0 ? row.multiple : 1;
          const x = box.left + i * slot + (slot - bw) / 2;
          const py = yScale(m);
          const y = m >= 1 ? py : oneY;
          const h = Math.max(2, Math.abs(py - oneY));
          const isSel = row === selectedYear;
          const fill = m >= 10 ? "var(--accent, #6cd6c4)" : m >= 2 ? "var(--cool-strong, #7ab8d9)" : m >= 1 ? "var(--chart-muted, #8098a5)" : "var(--bad-strong, #e07b7b)";
          const g = svgNode("g", {
            class: "vm-point",
            tabindex: "0",
            role: "button",
            "aria-pressed": String(isSel),
            "aria-label": `${row.year}: ${m.toFixed(2)}× return multiple (${row.investment} signals to ${fmtNum(row.finalCap, 1)} units).`,
          });
          g.append(svgNode("rect", { x: box.left + i * slot, y: box.top, width: slot, height: box.bottom - box.top, fill: "transparent" }));
          g.append(svgNode("rect", {
            x,
            y,
            width: bw,
            height: h,
            rx: 2,
            fill,
            opacity: selectedYear && !isSel ? 0.68 : 1,
            stroke: isSel ? "var(--text, #f1f6f4)" : "none",
            "stroke-width": isSel ? 1.8 : 0,
          }));
          if (isSel) {
            g.append(svgNode("text", {
              x: x + bw / 2,
              y: Math.max(box.top + 11, y - 6),
              "text-anchor": "middle",
              class: "os-bar-val",
            }, `${m >= 10 ? m.toFixed(0) : m.toFixed(1)}×`));
          }
          const tickStep = width < 520 ? 5 : 3;
          if ((i % tickStep === 0 && n - 1 - i >= 2) || i === n - 1) {
            svg.append(svgNode("line", { x1: x + bw / 2, x2: x + bw / 2, y1: box.bottom, y2: box.bottom + 4, class: "chart-axis-spine" }));
            svg.append(svgNode("text", { x: x + bw / 2, y: box.bottom + 18, "text-anchor": "middle", class: "vm-axis-label" }, String(row.year)));
          }
          g.addEventListener("mouseenter", () => { hoveredYear = row; updateReadout(); });
          g.addEventListener("mouseleave", () => { hoveredYear = null; updateReadout(); });
          g.addEventListener("focus", () => { hoveredYear = row; updateReadout(); });
          g.addEventListener("blur", () => { hoveredYear = null; updateReadout(); });
          g.addEventListener("click", () => { selectedYear = row; renderDetail(); renderTable(); drawChart(); });
          g.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter" || ev.key === " ") {
              ev.preventDefault();
              selectedYear = row;
              renderDetail();
              renderTable();
              drawChart();
            }
          });
          svg.append(g);
        });
      }

      chartEl.replaceChildren(svg);
    }

    function renderTable() {
      tbody.replaceChildren();
      const sorted = [...yearly].sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        const aOk = isNum(av);
        const bOk = isNum(bv);
        if (!aOk && !bOk) return b.year - a.year;
        if (!aOk) return 1;
        if (!bOk) return -1;
        return sortDir === "asc" ? av - bv : bv - av;
      });
      sorted.forEach((row) => {
        const tr = document.createElement("tr");
        tr.dataset.selected = String(row === selectedYear);
        const tdY = document.createElement("td");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "vm-table-company";
        btn.textContent = isNum(row.yearsElapsed) && row.yearsElapsed < 1 ? `${row.year}†` : String(row.year);
        btn.setAttribute("aria-pressed", String(row === selectedYear));
        btn.addEventListener("click", () => { selectedYear = row; renderDetail(); renderTable(); });
        tdY.append(btn);
        tr.append(tdY);
        [
          fmtNum(row.investment, 0),
          fmtNum(row.finalCap, 1),
          isNum(row.multiple) ? `${row.multiple.toFixed(2)}×` : "—",
          fmtRatioPct(row.cagr),
        ].forEach((txt, idx) => {
          const td = document.createElement("td");
          if (idx === 3 && isNum(row.cagr)) {
            td.className = row.cagr >= 0.2 ? "rpe-pos" : row.cagr < 0 ? "rpe-neg" : "";
          }
          td.textContent = txt;
          tr.append(td);
        });
        tbody.append(tr);
      });
    }

    explorer.querySelectorAll("thead button[data-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.sort;
        if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
        else {
          sortKey = key;
          sortDir = "desc";
        }
        explorer.querySelectorAll("thead button[data-sort]").forEach((b) => {
          if (b === btn) b.setAttribute("aria-sort", sortDir === "asc" ? "ascending" : "descending");
          else b.removeAttribute("aria-sort");
        });
        renderTable();
      });
    });

    explorer.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        view = btn.dataset.view;
        chartPanel.hidden = view === "table";
        tablePanel.hidden = view !== "table";
        explorer.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        updateLegend();
        drawChart();
      });
    });

    card.querySelector(".chart-reader-frame").before(explorer);
    card.classList.add("cd-enhanced");
    const capH3 = card.querySelector(".chart-reader-caption h3");
    const capP = card.querySelector(".chart-reader-caption p");
    if (capH3) capH3.textContent = "Oversold strategy performance";
    if (capP) capP.textContent = "Annual cohort outcomes from deploying 1 unit on each CUSUM oversold trigger through the latest close, benchmarked against 10% and 20% compounding hurdles.";

    updateLegend();
    renderDetail();
    renderTable();
    drawChart();

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => {
        if (view !== "table" && Math.round(chartEl.clientWidth) !== lastWidth) drawChart();
      }).observe(chartEl);
    } else {
      window.addEventListener("resize", drawChart);
    }

    upgradePreview(
      "Oversold strategy performance",
      buildMiniYearlyBars(yearly),
      `${ge20} of ${cagrs.length} cohorts beat 20% CAGR · ${ge10}/${cagrs.length} beat 10% · Median ${fmtRatioPct(medCagr)}.`
    );
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function load() {
    const registry = new Map();
    const roicCard = document.getElementById("chart-portfolio_company_roic_roe_wacc_dashboard");
    const athCard = document.getElementById("chart-return_required_for_all_time_high");
    const sigCard = document.getElementById("chart-potential_buying_signals");
    const perfCard = document.getElementById("chart-performance_oversold_strategy");

    await Promise.allSettled([
      (async () => {
        if (!roicCard?.querySelector(".chart-reader-frame")) return;
        try {
          const data = await fetchJson("data/roic_roe_wacc.json");
          if (data?.schemaVersion !== 1 || !Array.isArray(data.companies) || !data.companies.length) {
            throw new Error("Invalid roic_roe_wacc payload");
          }
          mountRoicExplorer(roicCard, data, registry);
        } catch (err) {
          roicCard.classList.remove("cd-enhanced");
          roicCard.querySelector(".cd-explorer")?.remove();
          console.warn("Interactive ROIC/WACC explorer unavailable; using static chart.", err);
        }
      })(),
      (async () => {
        if (!athCard?.querySelector(".chart-reader-frame")) return;
        try {
          const data = await fetchJson("data/ath_recovery.json");
          if (data?.schemaVersion !== 1 || !Array.isArray(data.companies) || !data.companies.length) {
            throw new Error("Invalid ath_recovery payload");
          }
          mountAthExplorer(athCard, data, registry);
        } catch (err) {
          athCard.classList.remove("cd-enhanced");
          athCard.querySelector(".cd-explorer")?.remove();
          console.warn("Interactive Climb-to-ATH explorer unavailable; using static chart.", err);
        }
      })(),
      (async () => {
        if (!sigCard?.querySelector(".chart-reader-frame") && !perfCard?.querySelector(".chart-reader-frame")) return;
        try {
          const data = await fetchJson("data/oversold_signals.json");
          if (data?.schemaVersion !== 1 || !Array.isArray(data.recentSignals) || !Array.isArray(data.yearly)) {
            throw new Error("Invalid oversold_signals payload");
          }
          if (sigCard?.querySelector(".chart-reader-frame")) mountOversoldSignalsExplorer(sigCard, data, registry);
          if (perfCard?.querySelector(".chart-reader-frame")) mountOversoldPerformanceExplorer(perfCard, data);
        } catch (err) {
          [sigCard, perfCard].forEach((c) => {
            c?.classList.remove("cd-enhanced");
            c?.querySelector(".cd-explorer")?.remove();
          });
          console.warn("Interactive Oversold explorers unavailable; using static charts.", err);
        }
      })(),
    ]);

    window.addEventListener("bayesdemon:focus-ticker", (event) => {
      const { cardId, ticker } = event.detail || {};
      if (!ticker || !cardId) return;
      if (registry.has(cardId)) registry.get(cardId).focusTicker(ticker);
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (window.onFirstSectionOpen) window.onFirstSectionOpen("portfolio", load);
    else load();
  });
})();
