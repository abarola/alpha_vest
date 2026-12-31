/**
 * BayesDemon front-end script
 * - Enhances pre-rendered image galleries (captions + explainers)
 * - Lightbox
 * - Rank and portfolio tables (JSON-driven)
 * - Optional table filters and sorting
 * - Scroll-to-top button
 * - Optional image refresh via manifest (cache busting only when files change)
 */
(function () {
  function parseFiniteNumber(value) {
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : null;
    }
    if (typeof value === "string") {
      if (value.trim() === "") return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    }
    return null;
  }

  function formatPercent(value) {
    const number = parseFiniteNumber(value);
    return number === null ? "--" : `${(number * 100).toFixed(2)}%`;
  }

  function extractPolicyMetrics(payload) {
    if (!payload || typeof payload !== "object") return {};
    const source =
      payload.metrics && typeof payload.metrics === "object"
        ? payload.metrics
        : payload;
    return {
      cagr: source.cagr,
      annualized_volatility: source.annualized_volatility,
      max_drawdown: source.max_drawdown,
    };
  }

  function hasPolicyMetrics(metrics) {
    return Boolean(
      metrics &&
        ["cagr", "annualized_volatility", "max_drawdown"].some(
          (key) => parseFiniteNumber(metrics[key]) !== null
        )
    );
  }

  function matchesPolicyIdentity(expected, candidate) {
    if (!expected || !candidate || typeof candidate !== "object") return true;
    const expectedSig =
      typeof expected.policy_signature === "string"
        ? expected.policy_signature.trim()
        : "";
    const candidateSig =
      typeof candidate.policy_signature === "string"
        ? candidate.policy_signature.trim()
        : "";
    if (expectedSig && candidateSig) {
      return expectedSig === candidateSig;
    }
    const expectedName =
      typeof expected.policy_name === "string"
        ? expected.policy_name.trim()
        : "";
    const candidateName =
      typeof candidate.policy_name === "string"
        ? candidate.policy_name.trim()
        : "";
    if (expectedName && candidateName) {
      return expectedName === candidateName;
    }
    return true;
  }

  function formatCurrency(value) {
    const number = parseFiniteNumber(value);
    if (number === null) return "--";
    return number.toLocaleString(undefined, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 2,
    });
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      parseFiniteNumber,
      formatPercent,
      extractPolicyMetrics,
      hasPolicyMetrics,
      matchesPolicyIdentity,
      formatCurrency,
    };
  }

  if (typeof document === "undefined") return;

document.addEventListener("DOMContentLoaded", () => {
  initDecisionPath();

  /* ==================== 1. Images (static HTML, JS enhances behavior) ==================== */

  function filenameToCaption(name) {
    return String(name || "")
      .replace(/\.\w+$/, "")
      .replace(/[_-]+/g, " ")
      .trim();
  }

  function ensureCaption(fig, img) {
    let cap = fig.querySelector("figcaption");
    if (!cap) {
      cap = document.createElement("figcaption");
      fig.appendChild(cap);
    }
    const capText = cap.textContent ? cap.textContent.trim() : "";
    if (!capText) {
      const altText = img.alt ? img.alt.trim() : "";
      cap.textContent = altText || filenameToCaption(img.getAttribute("src"));
    }
  }

  function markStaticExplainer(fig) {
    const existing = fig.querySelector("details.chart-explainer");
    if (existing) fig.classList.add("has-explainer");
  }

  function enhancePreRenderedGalleries() {
    const figures = Array.from(document.querySelectorAll("figure.image-card"));
    figures.forEach((fig, idx) => {
      const img = fig.querySelector("img");
      if (!img) return;

      // Ensure accessibility + consistent behavior
      const altText = img.alt ? img.alt.trim() : "";
      if (!altText)
        img.alt = filenameToCaption(img.getAttribute("src"));
      img.tabIndex = img.tabIndex >= 0 ? img.tabIndex : 0;

      // Performance defaults (keep your explicit HTML attributes if already present)
      if (!img.loading) img.loading = "lazy";
      img.decoding = img.decoding || "async";
      img.fetchPriority = idx < 2 ? "high" : "low";

      // Used by lightbox open
      img.dataset.caption = img.dataset.caption || img.alt;

      ensureCaption(fig, img);
      markStaticExplainer(fig);
    });

    // Mobile collapse logic per gallery (exclude figures that have an explainer)
    const isMobile = window.matchMedia("(max-width: 768px)").matches;
    if (!isMobile) return;

    const collapseLimit = 4;
    const galleries = Array.from(document.querySelectorAll(".image-section"));

    galleries.forEach((gallery) => {
      if (gallery.classList.contains("chart-reader")) return;
      const figs = Array.from(gallery.querySelectorAll("figure.image-card"));
      const plainFigures = figs.filter(
        (f) => !f.classList.contains("has-explainer")
      );

      // Remove any prior state
      plainFigures.forEach((f) => f.classList.remove("hidden-mobile"));
      const existingBtn = gallery.querySelector(".show-more-btn");
      if (existingBtn) existingBtn.remove();

      if (plainFigures.length <= collapseLimit) return;

      plainFigures
        .slice(collapseLimit)
        .forEach((f) => f.classList.add("hidden-mobile"));

      const btn = document.createElement("button");
      btn.className = "show-more-btn";
      btn.textContent = `Show ${plainFigures.length - collapseLimit} more`;
      btn.addEventListener("click", () => {
        plainFigures.forEach((f) => f.classList.remove("hidden-mobile"));
        btn.remove();
      });
      gallery.appendChild(btn);
    });
  }

  enhancePreRenderedGalleries();

  /* ==================== 1b. Lightbox ==================== */
  const lightbox = initLightbox();

  document.addEventListener("click", (e) => {
    const img = e.target;
    if (img && img.tagName === "IMG" && img.closest(".image-card")) {
      lightbox.open(img.src, img.dataset.caption || img.alt || "");
    }
  });

  document.addEventListener("keydown", (e) => {
    const activeEl = document.activeElement;
    if (
      (e.key === "Enter" || e.key === " ") &&
      activeEl &&
      activeEl.tagName === "IMG" &&
      activeEl.closest(".image-card")
    ) {
      e.preventDefault();
      const img = activeEl;
      lightbox.open(img.src, img.dataset.caption || img.alt || "");
    }
  });

  function initLightbox() {
    let backdrop = document.querySelector(".lightbox-backdrop");
    if (!backdrop) {
      backdrop = document.createElement("div");
      backdrop.className = "lightbox-backdrop";
      backdrop.setAttribute("role", "dialog");
      backdrop.setAttribute("aria-modal", "true");
      backdrop.innerHTML = `
        <button class="lightbox-close" aria-label="Close">×</button>
        <div class="lightbox-stage">
          <img class="lightbox-image" alt="" />
        </div>
        <div class="lightbox-controls" aria-label="Image zoom controls">
          <button type="button" class="lightbox-zoom-out" aria-label="Zoom out">−</button>
          <span class="lightbox-zoom-level" aria-live="polite">100%</span>
          <button type="button" class="lightbox-zoom-in" aria-label="Zoom in">+</button>
          <button type="button" class="lightbox-zoom-reset">Reset</button>
        </div>
        <div class="lightbox-caption"></div>
      `;
      document.body.appendChild(backdrop);
    }

    let imgEl = backdrop.querySelector(".lightbox-image");
    let stage = backdrop.querySelector(".lightbox-stage");
    if (!stage) {
      stage = document.createElement("div");
      stage.className = "lightbox-stage";
      imgEl.parentNode.insertBefore(stage, imgEl);
      stage.appendChild(imgEl);
    }

    let controls = backdrop.querySelector(".lightbox-controls");
    if (!controls) {
      controls = document.createElement("div");
      controls.className = "lightbox-controls";
      controls.setAttribute("aria-label", "Image zoom controls");
      controls.innerHTML = `
        <button type="button" class="lightbox-zoom-out" aria-label="Zoom out">−</button>
        <span class="lightbox-zoom-level" aria-live="polite">100%</span>
        <button type="button" class="lightbox-zoom-in" aria-label="Zoom in">+</button>
        <button type="button" class="lightbox-zoom-reset">Reset</button>
      `;
      backdrop.appendChild(controls);
    }

    const capEl = backdrop.querySelector(".lightbox-caption");
    const closeBtn = backdrop.querySelector(".lightbox-close");
    const zoomOutBtn = backdrop.querySelector(".lightbox-zoom-out");
    const zoomInBtn = backdrop.querySelector(".lightbox-zoom-in");
    const resetBtn = backdrop.querySelector(".lightbox-zoom-reset");
    const zoomLevel = backdrop.querySelector(".lightbox-zoom-level");

    const minScale = 1;
    const maxScale = 5;
    const scaleStep = 0.5;
    let scale = minScale;
    let translateX = 0;
    let translateY = 0;
    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;

    const renderTransform = () => {
      imgEl.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;
      zoomLevel.textContent = `${Math.round(scale * 100)}%`;
      zoomOutBtn.disabled = scale <= minScale;
      zoomInBtn.disabled = scale >= maxScale;
      stage.classList.toggle("is-zoomed", scale > minScale);
    };

    const resetZoom = () => {
      scale = minScale;
      translateX = 0;
      translateY = 0;
      renderTransform();
    };

    const setScale = (nextScale) => {
      scale = Math.min(maxScale, Math.max(minScale, nextScale));
      if (scale === minScale) {
        translateX = 0;
        translateY = 0;
      }
      renderTransform();
    };

    const open = (src, caption = "") => {
      if (!src) return;
      resetZoom();
      imgEl.src = src;
      imgEl.alt = caption;
      capEl.textContent = caption;
      backdrop.classList.add("open");
      document.body.style.overflow = "hidden";
      closeBtn.focus();
    };

    const close = () => {
      backdrop.classList.remove("open");
      document.body.style.overflow = "";
      imgEl.src = "";
      imgEl.alt = "";
      resetZoom();
    };

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    closeBtn.addEventListener("click", close);
    zoomOutBtn.addEventListener("click", () => setScale(scale - scaleStep));
    zoomInBtn.addEventListener("click", () => setScale(scale + scaleStep));
    resetBtn.addEventListener("click", resetZoom);

    stage.addEventListener(
      "wheel",
      (e) => {
        if (!backdrop.classList.contains("open")) return;
        e.preventDefault();
        setScale(scale + (e.deltaY < 0 ? scaleStep : -scaleStep));
      },
      { passive: false }
    );

    stage.addEventListener("pointerdown", (e) => {
      if (scale <= minScale) return;
      dragging = true;
      dragStartX = e.clientX - translateX;
      dragStartY = e.clientY - translateY;
      stage.classList.add("is-dragging");
      stage.setPointerCapture(e.pointerId);
    });

    stage.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      translateX = e.clientX - dragStartX;
      translateY = e.clientY - dragStartY;
      renderTransform();
    });

    const stopDragging = (e) => {
      if (!dragging) return;
      dragging = false;
      stage.classList.remove("is-dragging");
      if (stage.hasPointerCapture(e.pointerId)) {
        stage.releasePointerCapture(e.pointerId);
      }
    };
    stage.addEventListener("pointerup", stopDragging);
    stage.addEventListener("pointercancel", stopDragging);

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
      if (!backdrop.classList.contains("open")) return;
      if (e.key === "+" || e.key === "=") setScale(scale + scaleStep);
      if (e.key === "-" || e.key === "_") setScale(scale - scaleStep);
      if (e.key === "0") resetZoom();
    });

    return { open, close };
  }

  function normalizeSymbol(symbol) {
    return String(symbol || "")
      .trim()
      .toUpperCase();
  }

  function sanitizeSymbolForPath(symbol) {
    return normalizeSymbol(symbol)
      .replace(/[:/\\\s]+/g, "-")
      .replace(/[^A-Z0-9._-]/g, "");
  }

  function showTableLoadError(tableId, message) {
    const table = document.getElementById(tableId);
    if (!table) return;
    const container = table.closest(".table-container");
    if (!container) return;

    let notice = container.querySelector(".table-error");
    if (!notice) {
      notice = document.createElement("div");
      notice.className = "table-error";
      container.insertBefore(notice, table);
    }
    notice.textContent = message;
  }

  async function loadPrerenderedStockPages() {
    const safeSymbols = new Set();
    try {
      const resp = await fetch("sitemap.xml", { cache: "no-store" });
      if (!resp.ok) return safeSymbols;
      const xml = await resp.text();
      const matches = xml.matchAll(/<loc>\s*https?:\/\/[^<\s]+\/stocks\/([A-Za-z0-9._-]+?)(?:\.html)?\s*<\/loc>/gi);
      for (const match of matches) {
        if (match && match[1]) safeSymbols.add(match[1].toUpperCase());
      }
    } catch (_err) {
      // Keep graceful fallback to stock-details route.
    }
    return safeSymbols;
  }

  function stockDetailsHref(symbol, pages) {
    const normalized = normalizeSymbol(symbol);
    const safe = sanitizeSymbolForPath(normalized);
    return pages.has(safe)
      ? `/stocks/${safe}`
      : `/stock-details?symbol=${encodeURIComponent(normalized)}`;
  }

  async function loadPolicyMetricsFallback(expectedPolicy) {
    try {
      const resp = await fetch("rank_companies/current_policy_metrics.json", {
        cache: "no-store",
      });
      if (!resp.ok) return {};
      const payload = await resp.json();
      if (!matchesPolicyIdentity(expectedPolicy, payload)) return {};
      return extractPolicyMetrics(payload);
    } catch (_err) {
      return {};
    }
  }

  function updatePolicyMetricCards(metrics) {
    const fields = [
      ["current-policy-cagr", "cagr"],
      ["current-policy-volatility", "annualized_volatility"],
      ["current-policy-max-drawdown", "max_drawdown"],
    ];
    fields.forEach(([elementId, metricKey]) => {
      const element = document.getElementById(elementId);
      if (element) element.textContent = formatPercent(metrics?.[metricKey]);
    });
  }

  function formatDate(value) {
    if (!value) return "--";
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  async function initCurrentHoldings(stockPages) {
    const status = document.getElementById("current-portfolio-status");
    const table = document.getElementById("current-holdings-table");
    if (!table) return;

    const tbody = table.querySelector("tbody");
    try {
      const resp = await fetch("rank_companies/current_holdings.json", {
        cache: "no-store",
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const holdings = Array.isArray(data.holdings) ? data.holdings : [];
      const prerenderedSafeSymbols = await stockPages;

      document.getElementById("current-rebalance-date").textContent = formatDate(
        data.current_rebalance_date
      );
      document.getElementById("current-data-date").textContent = `Data as of ${formatDate(
        data.data_as_of_date
      )}`;
      document.getElementById("current-stock-exposure").textContent = formatPercent(
        data.stock_exposure
      );
      document.getElementById("current-cash-weight").textContent = `Cash ${formatPercent(
        data.cash_weight
      )}`;
      document.getElementById("current-holding-count").textContent =
        data.holding_count ?? holdings.length;
      document.getElementById("current-target-weight-sum").textContent =
        `Target sum ${formatPercent(data.target_weight_sum)}`;
      document.getElementById("current-policy-name").textContent =
        data.policy_name || "--";
      document.getElementById("current-policy-signature").textContent =
        data.policy_signature || "--";
      let policyMetrics = extractPolicyMetrics(data.policy_metrics);
      if (!hasPolicyMetrics(policyMetrics)) {
        policyMetrics = await loadPolicyMetricsFallback({
          policy_signature: data.policy_signature,
          policy_name: data.policy_name,
        });
      }
      updatePolicyMetricCards(policyMetrics);

      tbody.innerHTML = "";
      holdings.forEach((row) => {
        const tr = document.createElement("tr");
        const symbol = normalizeSymbol(row.symbol || `${row.symbol_yf}:US`);
        const href = stockDetailsHref(symbol, prerenderedSafeSymbols);

        const parsedWeight = parseFiniteNumber(row.target_weight);
        const weightPercent =
          parsedWeight === null
            ? 0
            : Math.max(0, Math.min(100, parsedWeight * 100));
        const cells = [
          row.rank ?? "--",
          "symbol",
          "target_weight",
          row.rank_value ?? "--",
          formatDate(row.current_price_date),
          formatCurrency(row.current_price),
        ];
        cells.forEach((value) => {
          const td = document.createElement("td");
          if (value === "symbol") {
            const link = document.createElement("a");
            link.href = href;
            link.textContent = row.symbol_yf || symbol;
            td.appendChild(link);
          } else if (value === "target_weight") {
            const wrapper = document.createElement("div");
            wrapper.className = "target-weight-cell";
            const label = document.createElement("span");
            label.textContent = formatPercent(row.target_weight);
            const bar = document.createElement("span");
            bar.className = "target-weight-bar";
            const fill = document.createElement("span");
            fill.style.width = `${weightPercent}%`;
            bar.appendChild(fill);
            wrapper.append(label, bar);
            td.appendChild(wrapper);
          } else {
            td.textContent = value;
          }
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });

      if (status) {
        status.textContent = `Updated ${formatDate(data.generated_at?.slice(0, 10))}`;
        status.classList.add("is-loaded");
      }
      makeSortable("current-holdings-table");
    } catch (err) {
      console.error("Unable to load current holdings:", err);
      if (status) {
        status.textContent = "Model targets are unavailable.";
        status.classList.add("is-error");
      }
      showTableLoadError(
        "current-holdings-table",
        "Refresh the page to try again."
      );
    }
  }

  function initDecisionPath() {
    const links = Array.from(document.querySelectorAll(".decision-step"));
    if (!links.length) return;

    const sections = links
      .map((link) => {
        const href = link.getAttribute("href");
        if (!href || !href.startsWith("#")) return null;
        const target = document.querySelector(href);
        return target && target.id ? target : null;
      })
      .filter(Boolean);

    if (!sections.length) return;

    const setActive = (id) => {
      links.forEach((link) => {
        const isActive = link.getAttribute("href") === `#${id}`;
        link.classList.toggle("active", isActive);
        if (isActive) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    };

    setActive(sections[0].id);

    if (typeof window.IntersectionObserver !== "function") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActive(entry.target.id);
          }
        });
      },
      {
        root: null,
        rootMargin: "-35% 0px -55% 0px",
        threshold: 0,
      }
    );

    sections.forEach((section) => observer.observe(section));
  }

  /* ==================== 2. build the ranking table ==================== */
  if (typeof window.fetch !== "function") {
    showTableLoadError(
      "current-holdings-table",
      "Your browser is too old to load model targets. Please update it."
    );
    showTableLoadError(
      "rank-table",
      "Your browser is too old to load ranking data. Please update it."
    );
  } else {
    const stockPages = () => {
      if (!window.__bayesDemonPrerenderedStocks) {
        window.__bayesDemonPrerenderedStocks = loadPrerenderedStockPages();
      }
      return window.__bayesDemonPrerenderedStocks;
    };
    if (window.onFirstSectionOpen) {
      window.onFirstSectionOpen("current-portfolio", () => initCurrentHoldings(stockPages()));
      window.onFirstSectionOpen("rankings", () => initRankings(stockPages()));
    } else {
      if (document.getElementById("current-holdings-table")) initCurrentHoldings(stockPages());
      if (document.getElementById("rank-table")) initRankings(stockPages());
    }
  }

  async function initRankings(stockPages) {
    try {
      const resp = await fetch("rank_companies/rank_companies.json", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const rows = await resp.json();
      if (!Array.isArray(rows) || !rows.length) throw new Error("Missing rankings");
      updateRankingsTrustStrip(rows);
      const pages = await stockPages;

      const table = document.getElementById("rank-table");
      if (!table) return;
      const theadTr = table.querySelector("thead tr");
      const tbody = table.querySelector("tbody");
      theadTr.replaceChildren();
      tbody.replaceChildren();

      const colHints = {
        Elo_Rank: "Pairwise financial strength rank (#1 is strongest)",
        TOPSIS_Rank: "Multi-factor distance-to-ideal rank (#1 is strongest)",
        Ensemble_Rank: "Combined Elo + TOPSIS consensus rank (#1 is strongest)",
      };
      const cols = Object.keys(rows[0]).filter((key) => key !== "ranking_generated_on");
      cols.forEach((col) => {
        const th = document.createElement("th");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = col === "symbol" ? "Symbol" : col.replace(/_Rank$/, "").replace(/_/g, " ");
        button.setAttribute("aria-label", col.replace(/_/g, " "));
        if (colHints[col]) button.title = colHints[col];
        th.appendChild(button);
        theadTr.appendChild(th);
      });
      const sigTh = document.createElement("th");
      sigTh.textContent = "Risk signals";
      sigTh.dataset.sortDisabled = "true";
      theadTr.appendChild(sigTh);

      const entries = rows.map((row) => {
        const tr = document.createElement("tr");

        cols.forEach((col) => {
          const td = document.createElement("td");
          if (col.toLowerCase() === "symbol") {
            const link = document.createElement("a");
            link.href = stockDetailsHref(row[col], pages);
            link.textContent = row[col];
            td.appendChild(link);
            td.dataset.symbol = row[col];
          } else {
            td.textContent = row[col];
          }
          tr.appendChild(td);
        });

        const baseSym = normalizeSymbol(row.symbol).split(":")[0];
        const sigTd = document.createElement("td");
        if (baseSym) {
          const sigLink = document.createElement("a");
          sigLink.className = "rank-signals-link";
          sigLink.href = `/?ticker=${encodeURIComponent(baseSym)}#portfolio`;
          sigLink.textContent = "Signals →";
          sigLink.setAttribute("aria-label", `View risk signals for ${baseSym}`);
          if (document.getElementById("portfolio")) {
            sigLink.addEventListener("click", (ev) => {
              ev.preventDefault();
              const nextUrl = new URL(location.href);
              nextUrl.searchParams.set("ticker", baseSym);
              history.replaceState({}, "", nextUrl.toString());
              window.dispatchEvent(new CustomEvent("bayesdemon:open-dossier", { detail: { ticker: baseSym } }));
              if (location.hash === "#portfolio") {
                window.dispatchEvent(new HashChangeEvent("hashchange"));
              } else {
                location.hash = "#portfolio";
              }
            });
          }
          sigTd.appendChild(sigLink);
        }
        tr.appendChild(sigTd);

        tbody.appendChild(tr);
        return {
          row: tr,
          symbol: normalizeSymbol(row.symbol),
          rank: row.Elo_Rank,
          href: tr.querySelector("a").href,
        };
      });

      makeSortable("rank-table");
      initRankingView(table, entries);
    } catch (err) {
      console.error("Unable to load rank table:", err);
      updateRankingsTrustStrip([]);
      document.dispatchEvent(new CustomEvent("rankings-ready"));
      showTableLoadError(
        "rank-table",
        "Unable to load ranking data on this device/network."
      );
    }
  }

  /* ==================== 4. Optional: table filter & sorting helpers ==================== */
  function initRankingView(table, entries) {
    const input = document.getElementById("rank-filter");
    const presets = [...document.querySelectorAll(".ranking-quick-actions .preset-btn")];
    const headers = [...table.querySelectorAll("thead th")];
    const key = `bayesdemon:rankings:${new URL("index.html", location.href).pathname}`;
    const limits = { top10: 10, top25: 25, top50: 50 };
    const defaultPreset = entries.length > 100 ? "top50" : "";
    let preset = defaultPreset;

    function findMatches(term) {
      // Ignore exchange suffixes unless the search includes one.
      return entries.filter(({ symbol }) => {
        const ticker = term.includes(":") ? symbol : symbol.split(":")[0];
        return ticker.includes(term);
      });
    }

    function filterRows() {
      const term = normalizeSymbol(input.value);
      const limit = limits[preset];
      const matches = preset === "all"
        ? entries
        : limit
          ? entries.filter(({ rank }) => Number.isFinite(rank) && rank > 0 && rank <= limit)
          : findMatches(term);
      const selected = new Set(matches);
      for (const entry of entries) {
        const visible = selected.has(entry);
        entry.row.style.display = visible ? "" : "none";
        entry.row.querySelector("[data-symbol]").classList.toggle("highlight-match", visible && !!term);
      }
      for (const button of presets) {
        const active = button.dataset.preset === preset;
        button.classList.toggle("active", active);
        if (button.dataset.preset !== "reset") button.setAttribute("aria-pressed", String(active));
      }
      updateFilterCount(table, matches.length, entries.length);
    }

    function save() {
      const sortColumn = headers.findIndex((header) => header.dataset.sort);
      const state = {
        query: input.value,
        preset,
        sortColumn,
        sortDirection: headers[sortColumn]?.dataset.sort || "",
      };
      try { sessionStorage.setItem(key, JSON.stringify(state)); } catch (_) { /* Storage is optional. */ }
    }

    if (input) input.disabled = false;
    const searchForm = input?.closest("form");
    const submitBtn = searchForm?.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = false;
    if (searchForm && !document.getElementById("overview")) {
      searchForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const term = normalizeSymbol(input.value);
        if (!term) {
          input.focus();
          return;
        }
        const matches = findMatches(term);
        const exact = matches.find(({ symbol }) => symbol === term || symbol.split(":")[0] === term);
        if (matches.length === 1) window.location.assign(matches[0].href);
        else if (exact) window.location.assign(exact.href);
        else filterRows();
      });
    }

    // Older saved views include visibleSymbols, which can reflect an inverted sort.
    // Always derive the selection from the loaded ranks.
    try {
      const state = JSON.parse(sessionStorage.getItem(key) || "null");
      if (typeof state?.query === "string" && state.preset !== "reset") {
        input.value = state.query;
        if (input.value) {
          preset = "";
        } else if (state.preset === "all" || Object.hasOwn(limits, state.preset)) {
          preset = state.preset;
        }
        const header = headers[state.sortColumn];
        if (header && ["asc", "desc"].includes(state.sortDirection)) {
          header.click();
          if (state.sortDirection === "desc") header.click();
        }
      }
    } catch (_) { /* Ignore unavailable storage or an obsolete saved view. */ }
    filterRows();

    input.addEventListener("input", () => {
      preset = "";
      filterRows();
      save();
    });
    for (const button of presets) {
      button.addEventListener("click", () => {
        input.value = "";
        preset = button.dataset.preset;
        if (preset === "reset") {
          preset = defaultPreset;
          table.tBodies[0].replaceChildren(...entries.map((entry) => entry.row));
          clearSort(headers);
        }
        filterRows();
        save();
      });
    }
    table.tHead.addEventListener("click", save);
    document.dispatchEvent(new CustomEvent("rankings-ready", { detail: findMatches }));
    if (location.hash === "#rankings") {
      requestAnimationFrame(() => document.getElementById("rankings").scrollIntoView({ behavior: "instant" }));
    }
  }

  function updateRankingsTrustStrip(rows) {
    const updatedAtEl = document.getElementById("rankings-updated-at");
    const universeEl = document.getElementById("rankings-universe-size");

    if (universeEl) {
      universeEl.textContent = rows.length ? `${rows.length} companies` : "Unavailable";
    }
    if (updatedAtEl) {
      const day = rows[0]?.ranking_generated_on;
      const valid = typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)
        && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day
        && rows.every((row) => row.ranking_generated_on === day);
      updatedAtEl.textContent = valid ? formatDate(day) : "Unavailable";
    }
  }

  function updateFilterCount(table, visible, total) {
    let counter = table.parentElement.querySelector(".filter-count");
    if (!counter) {
      counter = document.createElement("div");
      counter.className = "filter-count";
      table.parentElement.insertBefore(counter, table);
    }

    if (visible < total) {
      counter.textContent = `Showing ${visible} of ${total} rows`;
      counter.style.display = "block";
    } else {
      counter.style.display = "none";
    }
  }

  function clearSort(headers) {
    for (const header of headers) {
      delete header.dataset.sort;
      header.setAttribute("aria-sort", "none");
    }
  }

  function makeSortable(tableId) {
    const table = document.getElementById(tableId);
    if (!table) return;
    const ths = table.querySelectorAll("thead th");
    ths.forEach((th, idx) => {
      if (th.dataset.sortDisabled === "true") return;
      th.classList.add("sortable");
      th.setAttribute("role", "columnheader");
      th.setAttribute("aria-sort", "none");
      th.addEventListener("click", () => {
        const tbody = table.querySelector("tbody");
        const rows = Array.from(tbody.querySelectorAll("tr"));
        const asc = th.dataset.sort !== "asc";
        rows.sort((a, b) => {
          const A = a.children[idx] ? a.children[idx].innerText : "";
          const B = b.children[idx] ? b.children[idx].innerText : "";
          const nA = parseFloat(A.replace(/[%,$]/g, ""));
          const nB = parseFloat(B.replace(/[%,$]/g, ""));
          if (!isNaN(nA) && !isNaN(nB)) return asc ? nA - nB : nB - nA;
          return asc ? A.localeCompare(B) : B.localeCompare(A);
        });
        clearSort(ths);
        th.dataset.sort = asc ? "asc" : "desc";
        th.setAttribute("aria-sort", asc ? "ascending" : "descending");
        rows.forEach((r) => tbody.appendChild(r));
      });
    });
  }

  /* ==================== 5. Scroll-to-top behavior ==================== */
  const toTopBtn = document.querySelector(".scroll-to-top");
  if (toTopBtn) {
    const toggleBtn = () => {
      if (window.scrollY > 600) toTopBtn.classList.add("visible");
      else toTopBtn.classList.remove("visible");
    };
    window.addEventListener("scroll", toggleBtn, { passive: true });
    toggleBtn();
    toTopBtn.addEventListener("click", () =>
      window.scrollTo({ top: 0, behavior: "smooth" })
    );
  }
});
})();
