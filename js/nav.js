// Progressive enhancement for the canonical shared site header,
// Walker-style Command Center (desktop keyboard + mobile thumb sheet), and keyboard grammar.
(() => {
  const STORAGE_KEYS = {
    density: "bd-density",
    width: "bd-width",
    recent: "bd-recent",
  };
  const MAX_RECENT = 5;

  const safeGet = (key) => {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  };
  const safeSet = (key, val) => {
    try {
      if (!window.localStorage) return;
      if (val === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, val);
    } catch {
      // Ignore storage quota or private-browsing errors.
    }
  };

  // Apply persisted workspace preferences immediately to avoid layout shift.
  if (safeGet(STORAGE_KEYS.density) === "compact") {
    document.documentElement.dataset.density = "compact";
  }
  if (safeGet(STORAGE_KEYS.width) === "wide") {
    document.documentElement.dataset.width = "wide";
  }

  document.addEventListener("DOMContentLoaded", () => {
    const header = document.querySelector(".main-header");
    const menuBtn = header?.querySelector(".menu-toggle");
    const nav = document.getElementById("primary-nav");
    if (!header || !menuBtn || !nav) return;

    const brandAnchor = header.querySelector(".brand a");
    const siteIndex = new URL(brandAnchor.href);
    const siteRootUrl = new URL("./", siteIndex);
    const pathKey = (url) => url.pathname.replace(/(index)?[.]html$/, "");
    const onHome = pathKey(location) === pathKey(siteIndex);
    const resolveSiteUrl = (relPath) => new URL(relPath, siteRootUrl).href;

    const mobile = window.matchMedia("(max-width: 768px)");
    const coarsePointer = window.matchMedia("(hover: none) and (pointer: coarse)");
    const toggles = Array.from(nav.querySelectorAll(".dropdown-toggle"));

    const closeDropdowns = () => {
      toggles.forEach((button) => {
        button.setAttribute("aria-expanded", "false");
        button.closest(".has-dropdown").classList.remove("open");
      });
    };
    const closeMenu = () => {
      nav.classList.remove("open");
      menuBtn.setAttribute("aria-expanded", "false");
      menuBtn.textContent = "☰";
      closeDropdowns();
    };

    menuBtn.addEventListener("click", () => {
      const opening = menuBtn.getAttribute("aria-expanded") !== "true";
      closeMenu();
      if (opening) {
        nav.classList.add("open");
        menuBtn.setAttribute("aria-expanded", "true");
        menuBtn.textContent = "✕";
      }
    });

    toggles.forEach((button) => {
      button.addEventListener("click", () => {
        const opening = button.getAttribute("aria-expanded") !== "true";
        closeDropdowns();
        if (opening) {
          button.setAttribute("aria-expanded", "true");
          button.closest(".has-dropdown").classList.add("open");
        }
      });
      button.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowDown") return;
        event.preventDefault();
        closeDropdowns();
        button.setAttribute("aria-expanded", "true");
        button.closest(".has-dropdown").classList.add("open");
        button.nextElementSibling.querySelector("a")?.focus();
      });
    });

    nav.addEventListener("click", (event) => {
      if (!event.target.closest("a")) return;
      closeMenu();
      if (mobile.matches) menuBtn.focus();
    });
    document.addEventListener("click", (event) => {
      if (!header.contains(event.target)) closeMenu();
    });
    header.addEventListener("focusout", (event) => {
      if (!header.contains(event.relatedTarget)) closeMenu();
    });
    mobile.addEventListener("change", closeMenu);

    const updateCurrent = () => {
      const section = document.getElementById(location.hash.slice(1))?.closest("main > [id]");
      const hash = location.hash === "#market-movers" ? location.hash : "#" + (section?.id || "overview");
      nav.querySelectorAll("a").forEach((link) => {
        const current = onHome
          ? link.hash === hash
          : !link.hash && pathKey(link) === pathKey(location);
        if (current) {
          link.setAttribute("aria-current", onHome ? "location" : "page");
        } else {
          link.removeAttribute("aria-current");
        }
      });
      const stock = location.pathname.includes("/stocks/") || pathKey(location).endsWith("/stock-details");
      const sector = location.pathname.includes("/sectors/");
      const vcFund = location.pathname.includes("/vc-funds/");
      toggles.forEach((button) => {
        const menu = button.nextElementSibling;
        button.classList.toggle(
          "is-current",
          Boolean(menu.querySelector("[aria-current]")) ||
            (stock && menu.id === "stocks-nav") ||
            (sector && menu.id === "markets-nav") ||
            (vcFund && menu.id === "research-nav")
        );
      });
    };
    updateCurrent();
    window.addEventListener("hashchange", updateCurrent);

    const updateHeaderHeight = () => {
      document.documentElement.style.setProperty("--header-height", `${header.offsetHeight}px`);
    };
    updateHeaderHeight();
    if (typeof ResizeObserver === "function") new ResizeObserver(updateHeaderHeight).observe(header);

    // === Recent visits (public URLs only, capped at 5) ===
    const relativeToSiteRoot = (urlStr) => {
      try {
        const u = new URL(urlStr, location.href);
        const rootPath = siteRootUrl.pathname.endsWith("/") ? siteRootUrl.pathname : `${siteRootUrl.pathname}/`;
        let rel = u.pathname;
        if (rel.startsWith(rootPath)) rel = rel.slice(rootPath.length);
        else rel = rel.replace(/^\/+/, "");
        return rel || "index.html";
      } catch {
        return "index.html";
      }
    };

    const loadRecent = () => {
      const raw = safeGet(STORAGE_KEYS.recent);
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((r) => r && typeof r.href === "string" && typeof r.label === "string").slice(0, MAX_RECENT);
      } catch {
        return [];
      }
    };

    const saveRecent = (items) => {
      safeSet(STORAGE_KEYS.recent, JSON.stringify(items.slice(0, MAX_RECENT)));
    };

    const recordCurrentVisit = () => {
      const rel = relativeToSiteRoot(location.href);
      const low = rel.toLowerCase();
      const normPath = low.replace(/\/+$/, "").replace(/\.html$/, "");
      if (
        document.querySelector(".error-404-section") ||
        normPath === "404" ||
        normPath.endsWith("/404") ||
        normPath === "stock-details" ||
        normPath.endsWith("/stock-details")
      ) {
        return;
      }

      const body = document.body;
      let entry = null;
      const stockSym = body.getAttribute("data-stock-symbol");
      const sectorName = body.getAttribute("data-sector-name");
      const vcFund = body.getAttribute("data-vc-fund");
      if (stockSym) {
        const ticker = stockSym.split(":", 1)[0].trim().toUpperCase();
        const company = (body.getAttribute("data-company-name") || "").trim();
        entry = { kind: "Stock", label: ticker, sub: company || "Stock scorecard", href: rel, ticker };
      } else if (sectorName) {
        entry = { kind: "Sector", label: sectorName.trim(), sub: "Sector valuation", href: rel, ticker: "" };
      } else if (vcFund) {
        entry = { kind: "VC", label: vcFund.trim(), sub: "VC portfolio", href: rel, ticker: "" };
      } else if (onHome) {
        entry = { kind: "Tool", label: "Overview", sub: "Home dashboard", href: "index.html", ticker: "" };
      } else {
        const cleanTitle = (document.title || "").split(" | ")[0].split(" — ")[0].trim();
        if (cleanTitle) {
          entry = { kind: "Tool", label: cleanTitle, sub: "", href: rel, ticker: "" };
        }
      }
      if (!entry) return;
      const norm = (s) => s.replace(/(index)?\.html$/i, "").replace(/\/+$/, "");
      const existing = loadRecent().filter((r) => norm(r.href) !== norm(entry.href));
      existing.unshift(entry);
      saveRecent(existing);
    };
    recordCurrentVisit();

    // === OSD Toast (chord prefix & action confirmations) ===
    let osdEl = null;
    let osdTimer = null;
    const showOsd = (message, durationMs = 1500) => {
      if (!osdEl) {
        osdEl = document.createElement("div");
        osdEl.className = "cmdk-osd";
        osdEl.setAttribute("role", "status");
        osdEl.setAttribute("aria-live", "polite");
        osdEl.hidden = true;
        document.body.append(osdEl);
      }
      osdEl.textContent = message;
      osdEl.hidden = false;
      if (osdTimer) clearTimeout(osdTimer);
      osdTimer = setTimeout(() => {
        if (osdEl) osdEl.hidden = true;
      }, durationMs);
    };

    // === Copy helper with textarea fallback ===
    const copyText = (text) => {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
      }
      return fallbackCopy(text);
    };
    const fallbackCopy = (text) => {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.className = "sr-only";
        document.body.append(ta);
        ta.select();
        const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
        ta.remove();
        return ok ? Promise.resolve() : Promise.reject(new Error("copy failed"));
      } catch (err) {
        return Promise.reject(err);
      }
    };

    // === Workspace mode toggles ===
    const isCompact = () => document.documentElement.dataset.density === "compact";
    const isWide = () => document.documentElement.dataset.width === "wide";
    const toggleDensity = () => {
      const next = !isCompact();
      if (next) {
        document.documentElement.dataset.density = "compact";
        safeSet(STORAGE_KEYS.density, "compact");
      } else {
        delete document.documentElement.dataset.density;
        safeSet(STORAGE_KEYS.density, null);
      }
      showOsd(`Compact density: ${next ? "ON" : "OFF"}`);
    };
    const toggleWide = () => {
      if (window.innerWidth < 1280) return;
      const next = !isWide();
      if (next) {
        document.documentElement.dataset.width = "wide";
        safeSet(STORAGE_KEYS.width, "wide");
      } else {
        delete document.documentElement.dataset.width;
        safeSet(STORAGE_KEYS.width, null);
      }
      showOsd(`Wide workspace: ${next ? "ON" : "OFF"}`);
    };

    // === Dynamic "On this page" section discovery ===
    const EXCLUDED_SECTION_IDS = new Set([
      "template-notice",
      "ticker-results",
      "stock-charts-status",
      "current-portfolio-status",
    ]);
    const collectPageSections = () => {
      const main = document.querySelector("main") || document.body;
      const candidates = main.querySelectorAll("section[id], #overview, section > h2[id], section > h3[id]");
      const seenIds = new Set();
      const seenLabels = new Set();
      const sections = [];
      candidates.forEach((node) => {
        if (sections.length >= 12) return;
        const isHeading = node.tagName === "H2" || node.tagName === "H3";
        if (isHeading && node.parentElement && node.parentElement.id) return;
        const id = node.id;
        if (!id || EXCLUDED_SECTION_IDS.has(id) || seenIds.has(id)) return;
        if (node.closest("[hidden]") || node.hasAttribute("hidden")) return;
        let label = "";
        if (id === "overview") {
          label = "Overview";
        } else if (isHeading) {
          label = node.textContent || "";
        } else {
          const h = node.querySelector("h2, h3");
          if (h) label = h.textContent || "";
        }
        label = label.replace(/[↓↑→←↗⌄›]/g, "").replace(/\s+/g, " ").trim();
        if (!label || label.length > 60) return;
        const normLabel = label.toLowerCase();
        if (seenLabels.has(normLabel)) return;
        seenIds.add(id);
        seenLabels.add(normLabel);
        sections.push({
          kind: "Section",
          label,
          sub: `#${id}`,
          href: `#${id}`,
          ticker: "",
          search: `${label} ${id}`.toLowerCase(),
        });
      });
      return sections;
    };

    // === Context-aware & global Actions ===
    const buildStockBrief = () => {
      const stockSym = document.body.getAttribute("data-stock-symbol") || "";
      const baseSym = stockSym.split(":", 1)[0].trim().toUpperCase();
      const company = (document.body.getAttribute("data-company-name") || baseSym).trim();
      const period = (document.getElementById("stock-period")?.textContent || "").trim();
      const summary = (document.querySelector(".stock-executive-summary p")?.textContent || "").trim();
      const signals = Array.from(document.querySelectorAll(".stock-signal-strip a"))
        .map((a) => (a.textContent || "").trim())
        .filter(Boolean);
      const lines = [`${company} (${baseSym})${period ? ` — ${period}` : ""}`];
      if (summary) lines.push(summary);
      if (signals.length) lines.push(`Signals: ${signals.join(" · ")}`);
      lines.push(location.href);
      return lines.join("\n");
    };

    const collectActions = () => {
      const actions = [];
      const stockSym = document.body.getAttribute("data-stock-symbol");
      if (stockSym) {
        const baseSym = stockSym.split(":", 1)[0].trim().toUpperCase();
        const sigLink = document.getElementById("stock-signals-link");
        const sigHref = sigLink?.getAttribute("href") || resolveSiteUrl(`index.html?ticker=${encodeURIComponent(baseSym)}#portfolio`);
        actions.push({
          kind: "Action",
          label: `Open live risk signals for ${baseSym}`,
          sub: "11-tile risk & valuation dossier",
          href: sigHref,
          ticker: baseSym,
          search: `risk signals dossier ${baseSym} portfolio`.toLowerCase(),
        });
        const sectorLink = document.querySelector(".stock-sector-eyebrow a");
        if (sectorLink) {
          const secName = (sectorLink.textContent || "sector").trim();
          actions.push({
            kind: "Action",
            label: `Open ${secName} valuation`,
            sub: "GICS sector P/E history & peers",
            href: sectorLink.href,
            ticker: "",
            search: `sector valuation pe ${secName}`.toLowerCase(),
          });
        }
        actions.push({
          kind: "Action",
          label: "Copy scorecard brief",
          sub: "Plain-text public summary for notes",
          run: () => copyText(buildStockBrief()).then(() => showOsd("Scorecard brief copied ✓"), () => showOsd("Copy unavailable")),
          search: "copy scorecard brief summary markdown notes share".toLowerCase(),
        });
      }

      actions.push({
        kind: "Action",
        label: `Compact density: ${isCompact() ? "On" : "Off"}`,
        sub: coarsePointer.matches ? "Tighter tables & cards for smaller screens" : "Tighter tables & cards · shortcut d",
        run: toggleDensity,
        search: "compact density spacing tight rows table view d".toLowerCase(),
      });

      if (window.innerWidth >= 1280) {
        actions.push({
          kind: "Action",
          label: `Wide workspace: ${isWide() ? "On" : "Off"}`,
          sub: "Expand layout width to 1520px · shortcut f",
          run: toggleWide,
          search: "wide workspace focus expand width layout f".toLowerCase(),
        });
      }

      actions.push({
        kind: "Action",
        label: "Copy page link",
        sub: "Copy current URL to clipboard",
        run: () => copyText(location.href).then(() => showOsd("Page link copied ✓"), () => showOsd("Copy unavailable")),
        search: "copy link url share clipboard".toLowerCase(),
      });

      if (!coarsePointer.matches) {
        actions.push({
          kind: "Action",
          label: "Keyboard shortcuts",
          sub: "Open shortcut cheat sheet · ?",
          run: () => {
            closeSearch();
            openKeys();
          },
          search: "keyboard shortcuts hotkeys help cheatsheet ?".toLowerCase(),
        });
      }

      actions.push({
        kind: "Action",
        label: "Scroll to top",
        sub: "Jump back to page header",
        run: () => window.scrollTo({ top: 0, behavior: "smooth" }),
        search: "scroll top header home jump".toLowerCase(),
      });

      return actions;
    };

    // === Walker-style Command Center state ===
    const MODES = [
      { id: "all", label: "All", prefix: "" },
      { id: "stocks", label: "Stocks", prefix: "$" },
      { id: "sectors", label: "Sectors", prefix: "#" },
      { id: "glossary", label: "Glossary", prefix: "?" },
      { id: "actions", label: "Actions", prefix: ">" },
      { id: "sections", label: "Page", prefix: "@" },
    ];
    const PREFIX_MAP = {
      "$": "stocks",
      "#": "sectors",
      "?": "glossary",
      ">": "actions",
      "@": "sections",
    };
    const getPlaceholder = (mode) => {
      if (mode === "stocks") {
        const count = searchItems ? searchItems.filter((i) => i.kind === "Stock").length : 0;
        return count > 0
          ? `Filter ${count} SEC stock scorecards by ticker or name…`
          : "Filter SEC stock scorecards by ticker or name…";
      }
      if (mode === "sectors") return "Filter GICS sectors or ETFs (XLK, XLE…)";
      if (mode === "glossary") return "Look up investing terms (ROIC, WACC, CUSUM…)";
      if (mode === "actions") return "Run a quick action or toggle workspace mode…";
      if (mode === "sections") return "Jump to a section on this page…";
      return "Search stocks, terms, or actions…";
    };

    let searchDataPromise = null;
    let searchItems = null;
    let searchLoadFailed = false;
    let glossaryItems = [];
    let activeMode = "all";
    let backdrop = null;
    let searchInput = null;
    let listEl = null;
    let modeBtns = [];
    let lastTrigger = null;
    let activeIdx = 0;
    let selectableEntries = []; // [{ item, el }]

    // Shortcuts modal state
    let keysBackdrop = null;
    let lastKeysTrigger = null;

    const isTypingElement = (el) => {
      if (!el) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    };

    function jumpToSection(href) {
      const id = href.replace(/^#/, "");
      closeSearch({ restoreFocus: false });
      const target = id ? document.getElementById(id) : null;
      if (window.location.hash !== href) {
        try {
          window.location.hash = href;
        } catch {
          // Ignore restricted hash updates in test stubs.
        }
      }
      if (target && typeof target.scrollIntoView === "function") {
        target.scrollIntoView({ behavior: "smooth" });
      }
    }

    function trapFocus(container, event) {
      if (event.key !== "Tab" || !container) return;
      const focusable = Array.from(
        container.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')
      ).filter((el) => !el.disabled && !el.hidden && !el.closest("[hidden]"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const cur = document.activeElement;
      if (event.shiftKey) {
        if (cur === first || !focusable.includes(cur)) {
          event.preventDefault();
          last.focus();
        }
      } else if (cur === last || !focusable.includes(cur)) {
        event.preventDefault();
        first.focus();
      }
    }

    function loadSearchIndex() {
      if (searchItems) return Promise.resolve(searchItems);
      if (!searchDataPromise) {
        searchLoadFailed = false;
        searchDataPromise = fetch(resolveSiteUrl("data/search_index.json"), { cache: "no-cache" })
          .then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
          })
          .then((data) => {
            if (!data || typeof data !== "object") throw new Error("Invalid index payload");
            const items = [];
            for (const s of data.stocks || []) {
              const ticker = String(s.t || "").toUpperCase();
              items.push({
                kind: "Stock",
                label: ticker,
                sub: [s.n, s.s].filter(Boolean).join(" · "),
                href: resolveSiteUrl(s.u),
                signalsHref: resolveSiteUrl(`index.html?ticker=${encodeURIComponent(ticker)}#portfolio`),
                ticker,
                search: `${s.t || ""} ${s.n || ""} ${s.s || ""}`.toLowerCase(),
              });
            }
            for (const sec of data.sectors || []) {
              items.push({
                kind: "Sector",
                label: sec.t,
                sub: [sec.e ? `${sec.e} ETF` : "", sec.p ? `${sec.p}× P/E` : ""].filter(Boolean).join(" · "),
                href: resolveSiteUrl(sec.u),
                ticker: String(sec.e || "").toUpperCase(),
                search: `${sec.t || ""} ${sec.e || ""} sector valuation pe`.toLowerCase(),
              });
            }
            for (const vf of data.vc || []) {
              items.push({
                kind: "VC",
                label: vf.t,
                sub: vf.c ? `${vf.c} tracked companies` : "Venture capital portfolio",
                href: resolveSiteUrl(vf.u),
                ticker: "",
                search: `${vf.t || ""} venture capital vc portfolio`.toLowerCase(),
              });
            }
            for (const pg of data.pages || []) {
              items.push({
                kind: "Tool",
                label: pg.t,
                sub: pg.d || "",
                href: resolveSiteUrl(pg.u),
                ticker: "",
                search: `${pg.t || ""} ${pg.d || ""}`.toLowerCase(),
              });
            }
            glossaryItems = (data.glossary || []).map((g) => ({
              kind: "Glossary",
              label: g.t,
              sub: "",
              def: g.d || "",
              href: resolveSiteUrl(g.u || `glossary.html#${g.id}`),
              ticker: "",
              search: `${g.t || ""} ${g.id || ""} ${g.d || ""}`.toLowerCase(),
            }));
            searchItems = items;
            searchLoadFailed = false;
            if (searchInput && activeMode === "stocks") {
              searchInput.placeholder = getPlaceholder("stocks");
            }
            return items;
          })
          .catch(() => {
            searchLoadFailed = true;
            searchDataPromise = null;
            return null;
          });
      }
      return searchDataPromise;
    }

    function setMode(nextMode, clearQuery = false) {
      activeMode = nextMode;
      if (clearQuery && searchInput) searchInput.value = "";
      if (searchInput) {
        searchInput.placeholder = getPlaceholder(activeMode);
      }
      modeBtns.forEach((btn) => {
        const selected = btn.dataset.mode === activeMode;
        btn.setAttribute("aria-selected", String(selected));
        btn.classList.toggle("is-active", selected);
      });
      activeIdx = 0;
      renderResults();
    }

    function scoreItem(item, q, qUpper) {
      let score = 0;
      const isTickerEntity = item.kind === "Stock" || item.kind === "Sector";
      if (isTickerEntity && item.ticker && item.ticker === qUpper) score = 1000;
      else if (isTickerEntity && item.ticker && item.ticker.startsWith(qUpper)) score = 700 - item.ticker.length;
      else if (item.label.toLowerCase() === q) score = 900;
      else if (item.label.toLowerCase().startsWith(q)) score = 500;
      else if ((item.search || "").includes(q)) score = 200;
      if (score > 0) {
        if (item.kind === "Stock" && item.ticker === qUpper) score += 40;
        else if (item.kind === "Tool") score += 25;
        else if (item.kind === "Sector") score += 15;
        else if (item.kind === "VC") score += 10;
        else if (item.kind === "Action") score += 12;
      }
      return score;
    }

    function appendGroupHeader(title, rightAction) {
      const li = document.createElement("li");
      li.className = "cmdk-group-head";
      li.setAttribute("role", "presentation");
      const span = document.createElement("span");
      span.textContent = title;
      li.append(span);
      if (rightAction) li.append(rightAction);
      listEl.append(li);
    }

    function appendSelectableItem(item) {
      const idx = selectableEntries.length;
      const li = document.createElement("li");
      li.className = "cmdk-row";
      li.setAttribute("role", "option");
      li.id = `cmdk-opt-${idx}`;
      li.setAttribute("aria-selected", "false");

      const isAction = typeof item.run === "function";
      const mainEl = document.createElement(isAction ? "button" : "a");
      mainEl.className = isAction ? "cmdk-item cmdk-item--action" : "cmdk-item";
      if (item.kind === "Glossary") mainEl.classList.add("cmdk-item--glossary");
      if (isAction) {
        mainEl.type = "button";
        mainEl.addEventListener("click", () => {
          closeSearch();
          item.run();
        });
      } else {
        mainEl.href = item.href;
        mainEl.addEventListener("click", (ev) => {
          if (item.href && item.href.startsWith("#")) {
            ev.preventDefault();
            jumpToSection(item.href);
          }
        });
      }

      const copy = document.createElement("span");
      copy.className = "cmdk-item-copy";
      const title = document.createElement("strong");
      title.textContent = item.label;
      copy.append(title);
      if (item.def) {
        const def = document.createElement("span");
        def.className = "cmdk-glossary-def";
        def.textContent = item.def;
        copy.append(def);
      } else if (item.sub) {
        const sub = document.createElement("small");
        sub.textContent = item.sub;
        copy.append(sub);
      }

      const badge = document.createElement("span");
      badge.className = `cmdk-badge cmdk-badge--${item.kind.toLowerCase()}`;
      badge.textContent = item.kind;
      mainEl.append(copy, badge);
      mainEl.addEventListener("mouseenter", () => {
        activeIdx = idx;
        updateActiveHighlight();
      });
      li.append(mainEl);

      // Dual-action Stock row: compact Signals ↗ secondary link.
      if (item.kind === "Stock" && item.signalsHref) {
        const sec = document.createElement("a");
        sec.className = "cmdk-row-action";
        sec.href = item.signalsHref;
        sec.textContent = "Signals ↗";
        sec.setAttribute("aria-label", `Open live risk signals for ${item.ticker || item.label}`);
        li.append(sec);
      }

      listEl.append(li);
      selectableEntries.push({ item, li, mainEl });
    }

    function updateActiveHighlight() {
      selectableEntries.forEach((entry, idx) => {
        const active = idx === activeIdx;
        entry.li.setAttribute("aria-selected", String(active));
        entry.mainEl.classList.toggle("is-active", active);
        if (active && typeof entry.li.scrollIntoView === "function") {
          entry.li.scrollIntoView({ block: "nearest" });
        }
      });
      if (searchInput) {
        const cur = selectableEntries[activeIdx];
        if (cur && cur.li.id) searchInput.setAttribute("aria-activedescendant", cur.li.id);
        else searchInput.removeAttribute("aria-activedescendant");
      }
    }

    function appendNotice(text) {
      const li = document.createElement("li");
      li.className = "cmdk-empty cmdk-notice";
      li.setAttribute("role", "status");
      li.textContent = text;
      listEl.append(li);
    }

    function renderResults() {
      if (!listEl || !searchInput) return;
      const qRaw = searchInput.value.trim();
      const q = qRaw.toLowerCase();
      const qUpper = q.toUpperCase();
      selectableEntries = [];
      listEl.replaceChildren();

      const needsIndex = ["stocks", "sectors", "glossary"].includes(activeMode);
      if (needsIndex && !searchItems) {
        appendNotice(
          searchLoadFailed
            ? "Search index temporarily unavailable — reopen to retry. Local Actions & Page sections still work."
            : "Loading search index…"
        );
        updateActiveHighlight();
        return;
      }

      const items = searchItems || [];
      if (activeMode === "actions") {
        const pool = collectActions();
        const matches = q
          ? pool.filter((a) => scoreItem(a, q, qUpper) > 0)
          : pool;
        if (!matches.length) {
          const empty = document.createElement("li");
          empty.className = "cmdk-empty";
          empty.textContent = `No actions matching “${qRaw}”.`;
          listEl.append(empty);
          return;
        }
        matches.forEach(appendSelectableItem);
      } else if (activeMode === "sections") {
        const pool = collectPageSections();
        const matches = q ? pool.filter((s) => s.search.includes(q)) : pool;
        if (!matches.length) {
          const empty = document.createElement("li");
          empty.className = "cmdk-empty";
          empty.textContent = q ? `No page sections matching “${qRaw}”.` : "No sections found on this page.";
          listEl.append(empty);
          return;
        }
        matches.forEach(appendSelectableItem);
      } else if (activeMode === "glossary") {
        const matches = q
          ? glossaryItems
              .map((g) => ({ item: g, score: scoreItem(g, q, qUpper) }))
              .filter((x) => x.score > 0)
              .sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label))
              .map((x) => x.item)
          : glossaryItems;
        if (!matches.length) {
          const empty = document.createElement("li");
          empty.className = "cmdk-empty";
          empty.textContent = `No glossary terms matching “${qRaw}”.`;
          listEl.append(empty);
          return;
        }
        matches.forEach(appendSelectableItem);
      } else if (activeMode === "stocks" || activeMode === "sectors") {
        const wantKind = activeMode === "stocks" ? "Stock" : "Sector";
        const pool = items.filter((i) => i.kind === wantKind);
        const matches = q
          ? pool
              .map((i) => ({ item: i, score: scoreItem(i, q, qUpper) }))
              .filter((x) => x.score > 0)
              .sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label))
              .slice(0, 15)
              .map((x) => x.item)
          : pool.slice(0, wantKind === "Sector" ? 12 : 10);
        if (!matches.length) {
          const empty = document.createElement("li");
          empty.className = "cmdk-empty";
          empty.textContent = `No ${activeMode} matching “${qRaw}”.`;
          listEl.append(empty);
          return;
        }
        matches.forEach(appendSelectableItem);
      } else if (!q) {
        // Zero-typing empty state: Recent + On this page + top Tools/Sectors.
        const recents = loadRecent();
        if (recents.length) {
          const clearBtn = document.createElement("button");
          clearBtn.type = "button";
          clearBtn.className = "cmdk-clear-btn";
          clearBtn.textContent = "Clear";
          clearBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            saveRecent([]);
            renderResults();
          });
          appendGroupHeader("Recent", clearBtn);
          recents.forEach((r) => {
            appendSelectableItem({
              kind: r.kind || "Tool",
              label: r.label,
              sub: r.sub || "",
              href: resolveSiteUrl(r.href),
              signalsHref: r.kind === "Stock" && r.ticker
                ? resolveSiteUrl(`index.html?ticker=${encodeURIComponent(r.ticker)}#portfolio`)
                : "",
              ticker: r.ticker || "",
            });
          });
        }
        const sections = collectPageSections();
        if (sections.length >= 2) {
          appendGroupHeader("On this page");
          sections.slice(0, 9).forEach(appendSelectableItem);
        }
        const tools = items.filter((i) => i.kind === "Tool").slice(0, 6);
        if (tools.length) {
          appendGroupHeader("Dashboards & tools");
          tools.forEach(appendSelectableItem);
        } else if (searchLoadFailed) {
          appendNotice("Search index temporarily unavailable — local Recents, Page sections & Actions still work.");
        } else if (!searchItems) {
          appendNotice("Loading search index…");
        }
      } else {
        // Unified search across items + glossary + actions + sections (local works even if index failed).
        if (searchLoadFailed) {
          appendNotice("Search index unavailable — showing local Actions & Page sections.");
        }
        const scored = [];
        for (const item of [...items, ...glossaryItems, ...collectActions(), ...collectPageSections()]) {
          const sc = scoreItem(item, q, qUpper);
          if (sc > 0) scored.push({ item, score: sc });
        }
        scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
        const top = scored.slice(0, 14).map((x) => x.item);
        if (!top.length) {
          if (!searchItems && !searchLoadFailed) {
            appendNotice("Loading search index…");
          } else {
            const empty = document.createElement("li");
            empty.className = "cmdk-empty";
            empty.textContent = `No matches for “${qRaw}”.`;
            listEl.append(empty);
          }
          updateActiveHighlight();
          return;
        }
        top.forEach(appendSelectableItem);
      }

      activeIdx = Math.min(activeIdx, Math.max(0, selectableEntries.length - 1));
      updateActiveHighlight();
    }

    // Mobile keyboard-aware visualViewport sizing.
    const syncVisualViewport = () => {
      if (!backdrop || backdrop.hidden) return;
      const vv = window.visualViewport;
      if (mobile.matches && vv) {
        backdrop.style.setProperty("--cmdk-vh", `${Math.round(vv.height)}px`);
        backdrop.style.setProperty("--cmdk-top", `${Math.round(vv.offsetTop)}px`);
      } else {
        backdrop.style.removeProperty("--cmdk-vh");
        backdrop.style.removeProperty("--cmdk-top");
      }
    };

    function ensureDialog() {
      if (backdrop) return;
      backdrop = document.createElement("div");
      backdrop.className = "cmdk-backdrop";
      backdrop.hidden = true;
      backdrop.setAttribute("role", "dialog");
      backdrop.setAttribute("aria-modal", "true");
      backdrop.setAttribute("aria-label", "Command center");

      const dialog = document.createElement("div");
      dialog.className = "cmdk-dialog";

      const bar = document.createElement("div");
      bar.className = "cmdk-bar";
      searchInput = document.createElement("input");
      searchInput.type = "search";
      searchInput.className = "cmdk-input";
      searchInput.placeholder = getPlaceholder("all");
      searchInput.setAttribute("role", "combobox");
      searchInput.setAttribute("aria-autocomplete", "list");
      searchInput.setAttribute("aria-expanded", "true");
      searchInput.setAttribute("aria-label", "Search BayesDemon");
      searchInput.setAttribute("aria-controls", "cmdk-results");
      searchInput.autocomplete = "off";
      searchInput.setAttribute("autocorrect", "off");
      searchInput.setAttribute("autocapitalize", "off");
      searchInput.setAttribute("spellcheck", "false");
      searchInput.setAttribute("enterkeyhint", "go");

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "cmdk-close";
      closeBtn.textContent = coarsePointer.matches ? "Close" : "Esc";
      closeBtn.setAttribute("aria-label", "Close command center");
      closeBtn.addEventListener("click", closeSearch);
      bar.append(searchInput, closeBtn);

      const modesBar = document.createElement("div");
      modesBar.className = "cmdk-modes";
      modesBar.setAttribute("role", "tablist");
      modesBar.setAttribute("aria-label", "Search scope");
      modeBtns = MODES.map((m) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cmdk-mode-btn";
        btn.dataset.mode = m.id;
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(m.id === activeMode));
        const lbl = document.createElement("span");
        lbl.textContent = m.label;
        btn.append(lbl);
        if (m.prefix) {
          const pre = document.createElement("kbd");
          pre.className = "cmdk-mode-prefix";
          pre.setAttribute("aria-hidden", "true");
          pre.textContent = m.prefix;
          btn.append(pre);
        }
        btn.addEventListener("click", () => {
          setMode(m.id);
          searchInput.focus();
        });
        modesBar.append(btn);
        return btn;
      });

      listEl = document.createElement("ul");
      listEl.id = "cmdk-results";
      listEl.className = "cmdk-list";
      listEl.setAttribute("role", "listbox");

      const hint = document.createElement("div");
      hint.className = "cmdk-hint";
      hint.textContent = "↑↓ navigate · ↵ open · ⌥↵ signals · > actions · ? glossary · Esc close";

      dialog.append(bar, modesBar, listEl, hint);
      backdrop.append(dialog);
      document.body.append(backdrop);

      backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop) closeSearch();
      });
      backdrop.addEventListener("keydown", (event) => trapFocus(dialog, event));

      searchInput.addEventListener("input", () => {
        const val = searchInput.value;
        if (activeMode === "all" && val.length >= 1 && Object.prototype.hasOwnProperty.call(PREFIX_MAP, val[0])) {
          const mapped = PREFIX_MAP[val[0]];
          searchInput.value = val.slice(1).replace(/^\s+/, "");
          setMode(mapped);
          return;
        }
        activeIdx = 0;
        renderResults();
      });

      searchInput.addEventListener("keydown", (event) => {
        if (event.key === "Backspace" && searchInput.value === "" && activeMode !== "all") {
          event.preventDefault();
          setMode("all");
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          if (selectableEntries.length) {
            activeIdx = (activeIdx + 1) % selectableEntries.length;
            updateActiveHighlight();
          }
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          if (selectableEntries.length) {
            activeIdx = (activeIdx - 1 + selectableEntries.length) % selectableEntries.length;
            updateActiveHighlight();
          }
        } else if (event.key === "Enter") {
          const active = selectableEntries[activeIdx];
          if (!active) return;
          event.preventDefault();
          if (event.altKey && active.item.signalsHref) {
            window.location.assign(active.item.signalsHref);
          } else if (typeof active.item.run === "function") {
            closeSearch();
            active.item.run();
          } else if (active.item.href) {
            if (active.item.href.startsWith("#")) {
              jumpToSection(active.item.href);
            } else {
              window.location.assign(active.item.href);
            }
          }
        } else if (event.key === "Escape") {
          event.preventDefault();
          closeSearch();
        }
      });

      if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", syncVisualViewport);
        window.visualViewport.addEventListener("scroll", syncVisualViewport);
      }
    }

    function openSearch(trigger, mode = "all") {
      closeKeys();
      lastTrigger = trigger || document.activeElement;
      closeMenu();
      ensureDialog();
      backdrop.hidden = false;
      document.documentElement.classList.add("cmdk-open");
      setMode(mode, true);
      syncVisualViewport();
      searchInput.focus();
      loadSearchIndex().then(() => {
        if (!backdrop.hidden) renderResults();
      });
    }

    function closeSearch(opts = {}) {
      if (!backdrop || backdrop.hidden) return;
      const restoreFocus = opts.restoreFocus !== false;
      if (searchInput && typeof searchInput.blur === "function") searchInput.blur();
      if (document.activeElement && backdrop.contains?.(document.activeElement) && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
      }
      backdrop.hidden = true;
      if (!keysBackdrop || keysBackdrop.hidden) {
        document.documentElement.classList.remove("cmdk-open");
      }
      if (restoreFocus && lastTrigger && lastTrigger !== document.body && typeof lastTrigger.focus === "function") {
        lastTrigger.focus();
      }
    }

    // === Desktop Keyboard Shortcuts Overlay ('?') ===
    const SHORTCUT_GROUPS = [
      {
        title: "Command Center",
        rows: [
          ["⌘K / Ctrl+K / /", "Open command center"],
          [">", "Open Actions mode"],
          ["$ / # / ? / @", "Filter stocks, sectors, glossary, page sections"],
          ["Alt + Enter", "Open stock live risk signals directly"],
        ],
      },
      {
        title: "Navigation chords (g + key)",
        rows: [
          ["g h", "Overview"],
          ["g r", "Stock rankings"],
          ["g s", "Sector monitor"],
          ["g m", "Macro dashboard"],
          ["g d", "S&P 500 drawdown"],
          ["g p", "Power law & Clenow 12–1"],
          ["g i", "Superinvestors 13F"],
          ["g t", "Tax drag calculator"],
          ["g g", "Glossary"],
        ],
      },
      {
        title: "Workspace",
        rows: [
          ["d", "Toggle compact density"],
          ["f", "Toggle wide workspace (≥1280px)"],
          ["?", "Toggle this shortcut guide"],
          ["Esc", "Close active modal"],
        ],
      },
    ];

    function ensureKeysModal() {
      if (keysBackdrop) return;
      keysBackdrop = document.createElement("div");
      keysBackdrop.className = "cmdk-keys-backdrop";
      keysBackdrop.hidden = true;
      keysBackdrop.setAttribute("role", "dialog");
      keysBackdrop.setAttribute("aria-modal", "true");
      keysBackdrop.setAttribute("aria-label", "Keyboard shortcuts");

      const dialog = document.createElement("div");
      dialog.className = "cmdk-keys-dialog";

      const head = document.createElement("div");
      head.className = "cmdk-keys-head";
      const h2 = document.createElement("h2");
      h2.textContent = "Keyboard shortcuts";
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "cmdk-close";
      closeBtn.textContent = "Esc";
      closeBtn.setAttribute("aria-label", "Close keyboard shortcuts");
      closeBtn.addEventListener("click", closeKeys);
      head.append(h2, closeBtn);

      const grid = document.createElement("div");
      grid.className = "cmdk-keys-grid";
      SHORTCUT_GROUPS.forEach((group) => {
        const sec = document.createElement("section");
        const h3 = document.createElement("h3");
        h3.textContent = group.title;
        const dl = document.createElement("dl");
        group.rows.forEach(([keyLabel, desc]) => {
          const row = document.createElement("div");
          const dt = document.createElement("dt");
          const kbd = document.createElement("kbd");
          kbd.textContent = keyLabel;
          dt.append(kbd);
          const dd = document.createElement("dd");
          dd.textContent = desc;
          row.append(dt, dd);
          dl.append(row);
        });
        sec.append(h3, dl);
        grid.append(sec);
      });

      const foot = document.createElement("div");
      foot.className = "cmdk-keys-foot";
      const glBtn = document.createElement("button");
      glBtn.type = "button";
      glBtn.className = "cmdk-keys-link";
      glBtn.textContent = "Browse investing glossary →";
      glBtn.addEventListener("click", () => {
        closeKeys();
        openSearch(document.activeElement, "glossary");
      });
      foot.append(glBtn);

      dialog.append(head, grid, foot);
      keysBackdrop.append(dialog);
      document.body.append(keysBackdrop);

      keysBackdrop.addEventListener("click", (event) => {
        if (event.target === keysBackdrop) closeKeys();
      });
      keysBackdrop.addEventListener("keydown", (event) => trapFocus(dialog, event));
    }

    function openKeys(trigger) {
      closeSearch();
      lastKeysTrigger = trigger || document.activeElement;
      ensureKeysModal();
      keysBackdrop.hidden = false;
      document.documentElement.classList.add("cmdk-open");
      keysBackdrop.querySelector(".cmdk-close")?.focus();
    }

    function closeKeys() {
      if (!keysBackdrop || keysBackdrop.hidden) return;
      if (document.activeElement && keysBackdrop.contains?.(document.activeElement) && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
      }
      keysBackdrop.hidden = true;
      if (!backdrop || backdrop.hidden) {
        document.documentElement.classList.remove("cmdk-open");
      }
      if (lastKeysTrigger && lastKeysTrigger !== document.body && typeof lastKeysTrigger.focus === "function") {
        lastKeysTrigger.focus();
      }
    }

    // === Mobile Thumb-Zone Quick-Launch FAB ===
    const fab = document.createElement("button");
    fab.type = "button";
    fab.className = "cmdk-mobile-fab";
    fab.setAttribute("aria-label", "Open command center");
    fab.setAttribute("aria-haspopup", "dialog");
    fab.textContent = "⌕";
    fab.addEventListener("click", () => openSearch(fab));
    document.body.append(fab);

    // === Global click & keyboard listeners ===
    document.addEventListener("click", (event) => {
      const trigger = event.target.closest?.(".nav-search-trigger, [data-open-search]");
      if (!trigger) return;
      event.preventDefault();
      openSearch(trigger);
    });

    const CHORD_ROUTES = {
      h: "index.html",
      r: "stock-rankings.html",
      s: "sector-monitor.html",
      m: "macro.html",
      d: "sp500-drawdown.html",
      p: "power_law.html",
      i: "superinvestors.html",
      t: "tax-drag-calculator.html",
      g: "glossary.html",
    };
    let chordArmed = false;
    let chordTimer = null;
    const clearChord = () => {
      chordArmed = false;
      if (chordTimer) {
        clearTimeout(chordTimer);
        chordTimer = null;
      }
      if (osdEl && osdEl.textContent === "g …") {
        osdEl.hidden = true;
      }
    };

    document.addEventListener("keydown", (event) => {
      // Escape closes topmost open UI layer.
      if (event.key === "Escape") {
        if (keysBackdrop && !keysBackdrop.hidden) {
          event.preventDefault();
          closeKeys();
          return;
        }
        if (backdrop && !backdrop.hidden) {
          event.preventDefault();
          closeSearch();
          return;
        }
        const openDropdown = toggles.find((button) => button.getAttribute("aria-expanded") === "true");
        if (openDropdown) {
          closeDropdowns();
          openDropdown.focus();
        } else if (nav.classList.contains("open")) {
          closeMenu();
          menuBtn.focus();
        }
        clearChord();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        clearChord();
        if (backdrop && !backdrop.hidden) closeSearch();
        else openSearch(document.activeElement, "all");
        return;
      }

      if (isTypingElement(document.activeElement) || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      if (backdrop && !backdrop.hidden) return;
      if (keysBackdrop && !keysBackdrop.hidden) {
        if (event.key === "?") {
          event.preventDefault();
          closeKeys();
        }
        return;
      }

      const key = event.key;
      if (chordArmed) {
        if (key === "Shift" || key === "Control" || key === "Alt" || key === "Meta") {
          return;
        }
        const lower = key.toLowerCase();
        clearChord();
        if (Object.prototype.hasOwnProperty.call(CHORD_ROUTES, lower)) {
          event.preventDefault();
          window.location.assign(resolveSiteUrl(CHORD_ROUTES[lower]));
        }
        return;
      }

      if (key === "/") {
        event.preventDefault();
        openSearch(document.activeElement, "all");
      } else if (key === ">") {
        event.preventDefault();
        openSearch(document.activeElement, "actions");
      } else if (key === "?") {
        event.preventDefault();
        openKeys(document.activeElement);
      } else if (key === "d") {
        event.preventDefault();
        toggleDensity();
      } else if (key === "f") {
        if (window.innerWidth >= 1280) {
          event.preventDefault();
          toggleWide();
        }
      } else if (key === "g") {
        chordArmed = true;
        showOsd("g …", 1200);
        if (chordTimer) clearTimeout(chordTimer);
        chordTimer = setTimeout(clearChord, 1200);
      }
    });
  });
})();
