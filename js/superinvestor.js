/* Interactive dark Superinvestor Holdings Consensus Screener.
   Reads public Dataroma 13F data from data/superinvestors.json (schema v1)
   with graceful fallback to the 3 static PNG charts on fetch/schema error. */
(() => {
  "use strict";

  const DATA_URL = "data/superinvestors.json";
  const DEFAULT_IMAGES = [
    "top_stocks_superinvestors_count.png",
    "top_stocks_superinvestors_weighted_top_position.png",
    "top_stocks_superinvestors_weighted_portfolio_value.png",
  ];
  const NS = "http://www.w3.org/2000/svg";

  const LENSES = {
    count: {
      key: "count",
      label: "Most widely held",
      shortLabel: "Widely held",
      rankField: "countRank",
      valueField: "count",
      description: "Equal vote per superinvestor holding the stock in their Top 10.",
      format: (v) => `${v} funds`,
      compact: (v) => `${v}`,
      axisLabel: "Superinvestors holding in Top 10",
    },
    topPosition: {
      key: "topPosition",
      label: "Top-position conviction",
      shortLabel: "Conviction",
      rankField: "topPositionRank",
      valueField: "topPositionScore",
      description: "Weights #1 holding = 10 pts down to #10 = 1 pt to highlight highest-conviction bets.",
      format: (v) => `${v} pts`,
      compact: (v) => `${v}`,
      axisLabel: "Top-position conviction score (10 pts for #1 → 1 pt for #10)",
    },
    portfolioValue: {
      key: "portfolioValue",
      label: "Portfolio-value weighted",
      shortLabel: "Value-weighted",
      rankField: "portfolioValueRank",
      valueField: "portfolioValueScore",
      description: "Weights position rank by each manager's share of total tracked capital.",
      format: (v) => (typeof v === "number" ? v.toFixed(2) : "—"),
      compact: (v) => (typeof v === "number" ? v.toFixed(2) : "—"),
      axisLabel: "Capital-weighted conviction score",
    },
  };

  function safeDetailsUrl(url, ticker) {
    if (
      typeof url === "string" &&
      (/^\/?stocks\/[A-Z0-9._-]+(?:\.html)?$/.test(url) ||
        /^\/?stock-details(?:\.html)?\?symbol=[A-Z0-9._:-]+$/.test(url))
    ) {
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

  function formatDate(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Date unavailable";
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }

  function formatUsdCompact(usd) {
    if (typeof usd !== "number" || !Number.isFinite(usd) || usd <= 0) return "—";
    if (usd >= 1e12) return `$${(usd / 1e12).toFixed(2)}T`;
    if (usd >= 1e9) return `$${(usd / 1e9).toFixed(1)}B`;
    if (usd >= 1e6) return `$${(usd / 1e6).toFixed(0)}M`;
    return `$${Math.round(usd).toLocaleString("en-US")}`;
  }

  function toTitle(filename) {
    return filename
      .replace(/\.png$/i, "")
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function mountStaticImages(container) {
    if (!container || container.dataset.mounted === "1") return;
    container.dataset.mounted = "1";
    const folder = container.dataset.folder || "images/superinvestors";
    container.replaceChildren();
    const frag = document.createDocumentFragment();
    DEFAULT_IMAGES.forEach((file, idx) => {
      const card = el("div", "image-card");
      const figure = el("figure");
      const img = document.createElement("img");
      img.src = `${folder}/${file}`;
      img.alt = toTitle(file);
      img.loading = "lazy";
      img.decoding = "async";
      img.fetchPriority = idx < 2 ? "high" : "low";
      img.tabIndex = 0;
      img.dataset.caption = toTitle(file);
      const caption = el("figcaption", "", toTitle(file));
      figure.append(img, caption);
      card.append(figure);
      frag.append(card);
    });
    container.append(frag);
    window.ChartReader?.mount(container);
    wireLightbox(container);
  }

  function wireLightbox(container) {
    const backdrop = document.getElementById("lightbox");
    const imgEl = document.getElementById("lightbox-img");
    const captionEl = document.getElementById("lightbox-caption");
    const closeBtn = backdrop?.querySelector(".lightbox-close");
    if (!backdrop || !imgEl) return;

    const open = (src, caption = "") => {
      imgEl.src = src;
      imgEl.alt = caption;
      if (captionEl) captionEl.textContent = caption;
      backdrop.classList.add("open");
      backdrop.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
    };

    const close = () => {
      backdrop.classList.remove("open");
      backdrop.setAttribute("aria-hidden", "true");
      document.body.style.overflow = "";
      imgEl.src = "";
    };

    container.addEventListener("click", (e) => {
      const target = e.target;
      if (target && target.tagName === "IMG" && target.closest(".image-card")) {
        open(target.src, target.alt || "");
      }
    });
    container.addEventListener("keydown", (e) => {
      const t = e.target;
      if ((e.key === "Enter" || e.key === " ") && t?.tagName === "IMG") {
        e.preventDefault();
        open(t.src, t.alt || "");
      }
    });
    if (!backdrop.dataset.wired) {
      backdrop.dataset.wired = "1";
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) close();
      });
      closeBtn?.addEventListener("click", close);
      window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") close();
      });
    }
  }

  function validatePayload(data) {
    if (!data || data.schemaVersion !== 1 || !Array.isArray(data.stocks) || !data.stocks.length) {
      throw new Error("Invalid superinvestors payload");
    }
    if (!Number.isInteger(data.investorCount) || data.investorCount <= 0) {
      throw new Error("Invalid investorCount");
    }
    return data;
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

  function buildTakeawayText(data) {
    const stocks = data.stocks;
    const byCount = [...stocks].sort((a, b) => a.countRank - b.countRank);
    const byConv = [...stocks].sort((a, b) => a.topPositionRank - b.topPositionRank);
    const byPv = [...stocks].sort((a, b) => a.portfolioValueRank - b.portfolioValueRank);
    const topCount = byCount[0];
    const topConv = byConv[0];
    const topPv = byPv[0];

    const parts = [];
    if (topCount) {
      const sameConv = topConv && topConv.ticker === topCount.ticker;
      parts.push(
        sameConv
          ? `Across ${data.investorCount} superinvestors (${formatUsdCompact(data.totalPortfolioValueUsd)} tracked), ${topCount.ticker} leads both breadth (${topCount.count} Top-10 holdings) and conviction (#1 score)`
          : `Across ${data.investorCount} superinvestors (${formatUsdCompact(data.totalPortfolioValueUsd)} tracked), ${topCount.ticker} is most widely held (${topCount.count} funds) while ${topConv?.ticker || topCount.ticker} leads conviction`
      );
    }
    if (topPv && (!topCount || topPv.ticker !== topCount.ticker)) {
      parts[0] += `, whereas ${topPv.ticker} leads dollar-weighted concentration.`;
    } else if (parts[0]) {
      parts[0] += ".";
    }
    const overlap = stocks.filter((s) => s.inAllThreeTop15).length;
    if (overlap > 0) {
      parts.push(`${overlap} stocks sit inside the Top 15 across all three lenses.`);
    }
    return parts.join(" ");
  }

  function renderScreener(root, data) {
    const stocks = data.stocks;
    const state = {
      lens: "count",
      filter: "all",
      query: "",
      limit: 15,
      selectedTicker: stocks[0]?.ticker || null,
      tableSort: { field: "lensRank", asc: true },
    };

    root.replaceChildren();

    // 1. Live plain-English consensus banner + 3 KPI cards
    const summaryBand = el("div", "si-summary-band");
    const banner = el("div", "macro-weather-banner si-takeaway-banner");
    banner.dataset.tone = "good";
    banner.append(
      el("span", "macro-weather-badge", "13F Consensus"),
      el("p", "macro-weather-text", buildTakeawayText(data))
    );

    const kpiGrid = el("div", "si-kpi-grid");
    const addKpi = (label, value, meta) => {
      const card = el("article", "si-kpi-card");
      card.append(el("span", "si-kpi-label", label), el("strong", "si-kpi-val", value), el("small", "si-kpi-meta", meta));
      kpiGrid.append(card);
    };
    const overlapCount = stocks.filter((s) => s.inAllThreeTop15).length;
    const firstBetCount = stocks.filter((s) => s.numFirstPositions > 0).length;
    addKpi("Superinvestors tracked", String(data.investorCount), `${formatUsdCompact(data.totalPortfolioValueUsd)} combined equity value`);
    addKpi("All-3 Top-15 overlap", `${overlapCount} stocks`, `${firstBetCount} stocks held as a #1 bet`);
    addKpi(
      "Latest Dataroma snapshot",
      formatDate(data.asOf),
      data.latestActivityPeriod ? `${data.latestActivityPeriod} buy/sell filings included` : "Public 13F Top-10 holdings"
    );
    summaryBand.append(banner, kpiGrid);

    // 2. Controls bar (3 lenses, filter pills, search, bar limit)
    const controls = el("div", "si-controls");

    const lensRow = el("div", "si-lens-row");
    const lensSwitch = el("div", "vm-switch si-lens-switch");
    lensSwitch.setAttribute("role", "group");
    lensSwitch.setAttribute("aria-label", "Ranking lens");
    const lensButtons = Object.values(LENSES).map((lens) => {
      const btn = el("button", "", lens.label);
      btn.type = "button";
      btn.dataset.lens = lens.key;
      btn.setAttribute("aria-pressed", String(lens.key === state.lens));
      btn.addEventListener("click", () => {
        if (state.lens === lens.key) return;
        state.lens = lens.key;
        state.tableSort = { field: "lensRank", asc: true };
        update();
      });
      lensSwitch.append(btn);
      return btn;
    });

    const limitSwitch = el("div", "vm-switch si-limit-switch");
    limitSwitch.setAttribute("role", "group");
    limitSwitch.setAttribute("aria-label", "Chart bar count");
    const limitButtons = [15, 30, 50].map((lim) => {
      const btn = el("button", "", lim === 50 ? "All 50" : `Top ${lim}`);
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

    const lensDesc = el("p", "si-lens-desc", LENSES[state.lens].description);

    const filterRow = el("div", "si-filter-row");
    const filterGroup = el("div", "si-filter-chips");
    filterGroup.setAttribute("role", "group");
    filterGroup.setAttribute("aria-label", "Quick filters");
    const netBuyCount = stocks.filter((s) => s.recentBuys > s.recentSells).length;
    const filterDefs = [
      { key: "all", label: "All Top 50" },
      { key: "overlap", label: `Top 15 in all 3 (${overlapCount})` },
      { key: "first", label: `#1 bets (${firstBetCount})` },
      { key: "netbuy", label: `Net buying (${netBuyCount})` },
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

    const searchWrap = el("div", "si-search-wrap");
    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.id = "si-search";
    searchInput.placeholder = "Search ticker, company, or manager…";
    searchInput.setAttribute("aria-label", "Search superinvestor stocks by ticker, company, or manager");
    searchInput.addEventListener("input", () => {
      state.query = searchInput.value.trim();
      update();
    });
    searchWrap.append(searchInput);

    filterRow.append(filterGroup, searchWrap);
    controls.append(lensRow, lensDesc, filterRow);

    // 3. Split Chart + Sticky Detail Sidebar
    const readout = el("div", "chart-readout si-readout");
    readout.setAttribute("aria-live", "polite");

    const layout = el("div", "si-layout");
    const chartCol = el("div", "si-chart-col");
    const legend = el("div", "si-chart-legend");
    legend.innerHTML =
      '<span><i class="si-swatch si-swatch--consensus"></i>Top 15 in all 3 lenses</span>' +
      '<span><i class="si-swatch si-swatch--standard"></i>Top 50 in active lens</span>' +
      '<span class="si-legend-hint">Click any bar to inspect its superinvestor holders</span>';
    const chartBox = el("div", "vm-chart si-chart-box");
    const svg = svgEl("svg", { role: "img", "aria-label": "Superinvestor consensus horizontal bar chart" });
    chartBox.append(svg);
    chartCol.append(legend, chartBox);

    const detailCol = el("aside", "si-detail");
    detailCol.setAttribute("aria-label", "Selected stock superinvestor breakdown");
    layout.append(chartCol, detailCol);

    // 4. Sortable Screener Table
    const tableSection = el("div", "si-table-section");
    const tableHeadRow = el("div", "si-table-header");
    const tableTitle = el("h2", "si-table-title", "Consensus screener table");
    const tableCount = el("span", "si-table-count");
    tableHeadRow.append(tableTitle, tableCount);

    const tableWrap = el("div", "table-container si-table-wrap");
    const table = el("table");
    table.id = "si-screener-table";
    const thead = document.createElement("thead");
    const headerTr = document.createElement("tr");
    const cols = [
      { key: "lensRank", label: "#" },
      { key: "ticker", label: "Stock" },
      { key: "count", label: "Widely held" },
      { key: "topPositionScore", label: "Conviction" },
      { key: "portfolioValueScore", label: "Value score" },
      { key: "numFirstPositions", label: "#1 bets" },
      { key: "netActivity", label: data.latestActivityPeriod ? `${data.latestActivityPeriod} 13F` : "13F activity" },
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
            state.tableSort.asc = col.key === "lensRank" || col.key === "ticker";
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

    // 5. Methodology explainer
    const method = el("details", "rankings-guide si-method");
    method.append(
      el("summary", "", "How the three superinvestor rankings work"),
      (() => {
        const grid = el("div", "rankings-guide-grid");
        grid.innerHTML =
          "<p><strong>Most widely held:</strong> Counts how many tracked superinvestors hold the stock inside their Top 10 positions. Equal weight per manager.</p>" +
          "<p><strong>Top-position conviction:</strong> Awards 10 points for a manager's #1 holding down to 1 point for #10, surfacing concentrated high-conviction bets.</p>" +
          "<p><strong>Portfolio-value weighted:</strong> Multiplies position rank weight by each manager's share of total tracked equity capital, highlighting where institutional scale concentrates.</p>";
        return grid;
      })()
    );

    root.append(summaryBand, controls, readout, layout, tableSection, method);

    let currentFiltered = [];

    function getFiltered() {
      const lens = LENSES[state.lens];
      const q = state.query.toLowerCase();
      // Start with the active lens's Top 50 (unless user is searching across all exported stocks)
      let list = q
        ? [...stocks]
        : stocks.filter((s) => s[lens.rankField] <= data.topLimit);

      if (state.filter === "overlap") list = list.filter((s) => s.inAllThreeTop15);
      else if (state.filter === "first") list = list.filter((s) => s.numFirstPositions > 0);
      else if (state.filter === "netbuy") list = list.filter((s) => s.recentBuys > s.recentSells);

      if (q) {
        list = list.filter((s) => {
          if (s.ticker.toLowerCase().includes(q)) return true;
          if (s.company && s.company.toLowerCase().includes(q)) return true;
          return (s.holders || []).some((h) => h.firm.toLowerCase().includes(q));
        });
      }

      list.sort((a, b) => a[lens.rankField] - b[lens.rankField] || a.ticker.localeCompare(b.ticker));
      return list;
    }

    function updateReadout(stock) {
      readout.replaceChildren();
      if (!stock) {
        readout.textContent = "No matching stocks. Clear search or switch filters.";
        return;
      }
      const actText =
        stock.recentBuys || stock.recentSells
          ? ` · ${data.latestActivityPeriod || "Recent"}: +${stock.recentBuys} buys / −${stock.recentSells} sells`
          : "";
      readout.append(
        el("strong", "", stock.ticker),
        document.createTextNode(
          `${stock.company ? ` ${stock.company}` : ""} · ${stock.count}/${data.investorCount} managers (#${stock.countRank}) · Conviction #${stock.topPositionRank} (${stock.topPositionScore} pts) · Value #${stock.portfolioValueRank} (${stock.portfolioValueScore.toFixed(2)})${actText}`
        )
      );
    }

    function renderDetail(stock) {
      detailCol.replaceChildren();
      if (!stock) {
        detailCol.append(el("p", "si-empty-note", "Select a stock bar or table row to inspect its superinvestor holders."));
        return;
      }

      const head = el("div", "si-detail-head");
      const titleRow = el("div", "si-detail-title-row");
      titleRow.append(el("h3", "", stock.ticker));
      if (stock.inAllThreeTop15) {
        titleRow.append(el("span", "si-badge si-badge--good", "Top 15 in all 3"));
      }
      if (stock.numFirstPositions > 0) {
        titleRow.append(
          el("span", "si-badge si-badge--warn", `#1 bet at ${stock.numFirstPositions} ${stock.numFirstPositions === 1 ? "fund" : "funds"}`)
        );
      }
      head.append(titleRow);
      if (stock.company) head.append(el("p", "si-detail-company", stock.company));

      // 3 lens metrics
      const ranks = el("div", "si-detail-ranks");
      const addRank = (lbl, rank, val, active) => {
        const box = el("div", `si-rank-box${active ? " is-active" : ""}`);
        box.append(el("span", "", lbl), el("strong", "", `#${rank}`), el("small", "", val));
        ranks.append(box);
      };
      addRank("Widely held", stock.countRank, `${stock.count} of ${data.investorCount} funds`, state.lens === "count");
      addRank("Conviction", stock.topPositionRank, `${stock.topPositionScore} pts`, state.lens === "topPosition");
      addRank("Value-weighted", stock.portfolioValueRank, `${stock.portfolioValueScore.toFixed(2)} score`, state.lens === "portfolioValue");

      // Recent 13F activity
      const activity = el("div", "si-detail-activity");
      const net = stock.recentBuys - stock.recentSells;
      const netTone = net > 0 ? "good" : net < 0 ? "bad" : "muted";
      activity.dataset.tone = netTone;
      const periodLbl = data.latestActivityPeriod || "Latest 13F";
      activity.textContent =
        stock.recentBuys || stock.recentSells
          ? `${periodLbl} filings: ${stock.recentBuys} buy${stock.recentBuys === 1 ? "" : "s"} · ${stock.recentSells} sell${stock.recentSells === 1 ? "" : "s"}`
          : `${periodLbl} filings: no buy/sell activity reported`;

      // Direct action links
      const actions = el("div", "si-detail-actions");
      const fundLink = el("a", "si-action-primary", "Fundamentals →");
      fundLink.href = safeDetailsUrl(stock.detailsUrl, stock.ticker);
      const sigLink = el("a", "si-action-secondary", "Risk signals →");
      sigLink.href = safeSignalsUrl(stock.signalsUrl, stock.ticker);
      actions.append(fundLink, sigLink);

      // Holders list
      const holdersHead = el(
        "h4",
        "si-holders-title",
        `Top-10 superinvestor holders (${stock.holders.length})`
      );
      const holdersList = el("ul", "si-holders-list");
      const q = state.query.toLowerCase();
      stock.holders.forEach((h) => {
        const li = el("li", "si-holder-item");
        if (q && h.firm.toLowerCase().includes(q)) li.classList.add("is-match");
        const slot = el("span", `si-holder-slot${h.slot === 1 ? " is-first" : ""}`, `#${h.slot}`);
        const firm = el("span", "si-holder-firm", h.firm);
        const aum = el("span", "si-holder-aum", h.portfolioValueLabel || formatUsdCompact(h.portfolioValueUsd));
        li.append(slot, firm, aum);
        holdersList.append(li);
      });

      detailCol.append(head, ranks, activity, actions, holdersHead, holdersList);
    }

    function drawChart(list) {
      const lens = LENSES[state.lens];
      const shown = list.slice(0, state.limit);
      const width = chartBox.clientWidth || 720;
      const narrow = width < 480;
      const rowH = 29;
      const topPad = 24;
      const bottomPad = 36;
      const leftPad = narrow ? 62 : 76;
      const rightPad = narrow ? 64 : 88;

      if (!shown.length) {
        svg.setAttribute("viewBox", `0 0 ${width} 140`);
        svg.replaceChildren(
          svgEl("text", { x: width / 2, y: 74, "text-anchor": "middle", class: "vm-axis-title" }, "No superinvestor stocks match this filter.")
        );
        return;
      }

      const height = topPad + shown.length * rowH + bottomPad;
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      svg.replaceChildren();

      const maxVal = Math.max(...shown.map((s) => s[lens.valueField] || 0), 1e-6);
      const plotW = Math.max(100, width - leftPad - rightPad);
      const xPos = (v) => leftPad + (plotW * v) / maxVal;

      // Axis title top-left
      svg.append(
        svgEl("text", { x: leftPad, y: 14, class: "vm-axis-title" }, lens.axisLabel)
      );

      // Vertical grid lines (0, 25%, 50%, 75%, 100%)
      const ticks = 4;
      const bottomY = topPad + shown.length * rowH;
      for (let i = 0; i <= ticks; i++) {
        const val = (maxVal * i) / ticks;
        const px = xPos(val);
        svg.append(
          svgEl("line", {
            x1: px.toFixed(1),
            y1: topPad,
            x2: px.toFixed(1),
            y2: bottomY,
            class: i === 0 ? "chart-axis-spine" : "vm-grid",
          }),
          svgEl(
            "text",
            { x: px.toFixed(1), y: bottomY + 18, "text-anchor": "middle", class: "vm-axis-label" },
            lens.key === "portfolioValue" ? val.toFixed(1) : Math.round(val)
          )
        );
      }
      svg.append(
        svgEl("line", { x1: leftPad, y1: bottomY, x2: leftPad + plotW, y2: bottomY, class: "chart-axis-spine" })
      );

      shown.forEach((stock, idx) => {
        const y = topPad + idx * rowH;
        const val = stock[lens.valueField] || 0;
        const barW = Math.max(3, (plotW * val) / maxVal);
        const isSelected = stock.ticker === state.selectedTicker;

        const g = svgEl("g", {
          class: `si-bar-row${isSelected ? " is-selected" : ""}`,
          tabindex: "0",
          role: "button",
          "aria-label": `${stock.ticker}: ${lens.format(val)}, rank #${stock[lens.rankField]}`,
        });

        // Full-width hit rect
        g.append(
          svgEl("rect", {
            x: 0,
            y: y + 1,
            width,
            height: rowH - 2,
            rx: 4,
            class: "si-row-hit",
          })
        );

        // Ticker label on left
        g.append(
          svgEl(
            "text",
            { x: leftPad - 10, y: y + rowH * 0.66, "text-anchor": "end", class: "si-bar-ticker" },
            stock.ticker
          )
        );

        // Bar
        g.append(
          svgEl("rect", {
            x: leftPad,
            y: y + 5,
            width: barW.toFixed(1),
            height: rowH - 10,
            rx: 3,
            class: stock.inAllThreeTop15 ? "si-bar si-bar--consensus" : "si-bar si-bar--standard",
          })
        );

        // Value label right of bar
        const valLabel =
          stock.numFirstPositions > 0 && !narrow
            ? `${lens.compact(val)} · #1×${stock.numFirstPositions}`
            : lens.compact(val);
        g.append(
          svgEl(
            "text",
            { x: (leftPad + barW + 7).toFixed(1), y: y + rowH * 0.66, class: "si-bar-val" },
            valLabel
          )
        );

        const selectThis = () => {
          state.selectedTicker = stock.ticker;
          updateReadout(stock);
          renderDetail(stock);
          svg.querySelectorAll(".si-bar-row").forEach((r) => r.classList.remove("is-selected"));
          g.classList.add("is-selected");
          tbody.querySelectorAll("tr").forEach((tr) => {
            tr.classList.toggle("is-selected", tr.dataset.ticker === stock.ticker);
          });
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
      });
    }

    function renderTable(list) {
      const lens = LENSES[state.lens];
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
        let av;
        let bv;
        if (sortField === "lensRank") {
          av = a[lens.rankField];
          bv = b[lens.rankField];
        } else if (sortField === "netActivity") {
          av = a.recentBuys - a.recentSells;
          bv = b.recentBuys - b.recentSells;
        } else {
          av = a[sortField];
          bv = b[sortField];
        }
        if (typeof av === "string") return dir * av.localeCompare(bv);
        return dir * ((av ?? 0) - (bv ?? 0)) || a.ticker.localeCompare(b.ticker);
      });

      tableCount.textContent = `Showing ${sorted.length} of ${stocks.length} ranked stocks`;
      tbody.replaceChildren();

      if (!sorted.length) {
        const tr = document.createElement("tr");
        const td = el("td", "", "No stocks match the current filter.");
        td.colSpan = 8;
        tr.append(td);
        tbody.append(tr);
        return;
      }

      const frag = document.createDocumentFragment();
      sorted.forEach((stock) => {
        const tr = document.createElement("tr");
        tr.dataset.ticker = stock.ticker;
        if (stock.ticker === state.selectedTicker) tr.classList.add("is-selected");

        const rankTd = el("td", "si-td-num", `#${stock[lens.rankField]}`);

        const stockTd = el("td", "si-td-stock");
        const link = el("a", "si-ticker-link", stock.ticker);
        link.href = safeDetailsUrl(stock.detailsUrl, stock.ticker);
        stockTd.append(link);
        if (stock.inAllThreeTop15) {
          stockTd.append(el("span", "si-mini-badge", "All 3"));
        }
        if (stock.company) {
          stockTd.append(el("small", "si-company-sub", stock.company));
        }

        const countTd = el("td", "si-td-num", `${stock.count}`);
        const convTd = el("td", "si-td-num", `${stock.topPositionScore}`);
        const pvTd = el("td", "si-td-num", stock.portfolioValueScore.toFixed(2));
        const firstTd = el("td", "si-td-num", stock.numFirstPositions ? `${stock.numFirstPositions}` : "—");

        const actTd = el("td", "si-td-act");
        if (stock.recentBuys || stock.recentSells) {
          const buySpan = el("span", "si-act-buy", `+${stock.recentBuys}`);
          const sep = document.createTextNode(" / ");
          const sellSpan = el("span", "si-act-sell", `−${stock.recentSells}`);
          actTd.append(buySpan, sep, sellSpan);
        } else {
          actTd.textContent = "—";
        }

        const sigTd = el("td");
        const sigLink = el("a", "rank-signals-link", "Signals →");
        sigLink.href = safeSignalsUrl(stock.signalsUrl, stock.ticker);
        sigTd.append(sigLink);

        tr.append(rankTd, stockTd, countTd, convTd, pvTd, firstTd, actTd, sigTd);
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
      lensDesc.textContent = LENSES[state.lens].description;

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

    const requested = readRequestedTicker();
    if (requested) {
      const reqKey = requested.trim().toUpperCase();
      const reqAlt = reqKey.replace(/\./g, "-");
      const match = stocks.find(
        (s) => s.ticker.toUpperCase() === reqKey || s.ticker.toUpperCase().replace(/\./g, "-") === reqAlt
      );
      if (match) {
        state.selectedTicker = match.ticker;
        const rank = match[LENSES[state.lens].rankField];
        if (rank > data.topLimit) {
          state.query = match.ticker;
          searchInput.value = match.ticker;
        } else if (rank > state.limit) {
          state.limit = rank <= 30 ? 30 : 50;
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

  async function init() {
    const screenerRoot = document.getElementById("si-screener");
    const legacyDetails = document.getElementById("si-legacy-details");
    const legacyMetrics = document.getElementById("si-metrics");
    const fallbackBox = document.getElementById("si-fallback");
    const fallbackMetrics = document.getElementById("si-fallback-metrics");

    if (!screenerRoot) {
      if (legacyMetrics) mountStaticImages(legacyMetrics);
      return;
    }

    try {
      const resp = await fetch(DATA_URL, { cache: "no-cache" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = validatePayload(await resp.json());
      renderScreener(screenerRoot, data);
      if (legacyDetails && legacyMetrics) {
        legacyDetails.hidden = false;
        legacyDetails.addEventListener("toggle", () => {
          if (legacyDetails.open) mountStaticImages(legacyMetrics);
        });
      }
    } catch (_err) {
      screenerRoot.hidden = true;
      if (fallbackBox && fallbackMetrics) {
        fallbackBox.hidden = false;
        mountStaticImages(fallbackMetrics);
      } else if (legacyMetrics) {
        mountStaticImages(legacyMetrics);
      }
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
