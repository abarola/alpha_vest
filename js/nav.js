// Progressive enhancement for the canonical shared site header,
// Walker-style Command Center, Macro Vitals (D086), and keyboard grammar.
(() => {
  const STORAGE_KEYS = {
    theme: "bd-theme",
    density: "bd-density",
    width: "bd-width",
    recent: "bd-recent",
    workspace: "bd-workspace-v1",
    vitals: "bd-vitals",
  };
  const MAX_RECENT = 8;

  const THEMES = [
    {
      id: "teal",
      label: "Abyssal Teal",
      short: "Teal",
      desc: "Default signature dark slate-teal palette",
      keywords: "default signature dark slate teal",
      bg: "#091318",
      line: "#233840",
      accent: "#7de0b7",
      ink: "#f1f6f4",
    },
    {
      id: "obsidian",
      label: "Matte Obsidian",
      short: "Obsidian",
      desc: "OLED matte black with crisp quant signals",
      keywords: "oled matte black dark obsidian night high contrast",
      bg: "#0a0a0c",
      line: "#27272f",
      accent: "#4ee1b8",
      ink: "#f4f4f6",
    },
    {
      id: "tokyo",
      label: "Tokyo Quant",
      short: "Tokyo",
      desc: "Slate indigo with electric blue & mint accents",
      keywords: "tokyo night slate indigo blue mint dark",
      bg: "#111521",
      line: "#29324a",
      accent: "#7aa2f7",
      ink: "#edf1fc",
    },
    {
      id: "paper",
      label: "Editorial Paper (Light)",
      short: "Paper",
      desc: "Warm daylight high-contrast print palette",
      keywords: "light paper editorial daylight bright print outdoor warm",
      bg: "#f6f4ef",
      line: "#b9b1a1",
      accent: "#0d7a6a",
      ink: "#132026",
    },
  ];
  const findTheme = (id) => THEMES.find((t) => t.id === id) || THEMES[0];
  const initialFaviconEl = document.querySelector?.('link[rel="icon"]');
  const initialFaviconHref = initialFaviconEl ? (initialFaviconEl.getAttribute?.("href") || "") : "";

  const buildFaviconDataUri = (t) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect x="2" y="2" width="60" height="60" rx="14" fill="${t.bg}" stroke="${t.line}" stroke-width="2.5"/><path d="M13 43 C21 42, 26 32, 33 27 C39 22.5, 44 20.5, 51 15" fill="none" stroke="${t.accent}" stroke-width="4" stroke-linecap="round"/><circle cx="51" cy="15" r="3.6" fill="${t.accent}"/><path d="M14 48 H50" fill="none" stroke="${t.line}" stroke-width="2" stroke-linecap="round"/><text x="14" y="31" font-family="Georgia, serif" font-weight="700" font-size="22" fill="${t.ink}">B</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  };

  const applyThemeMeta = (themeObj) => {
    const metaTheme = document.querySelector?.('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", themeObj.bg);
    const iconEl = document.querySelector?.('link[rel="icon"]');
    if (iconEl) {
      if (themeObj.id === "teal" && initialFaviconHref) {
        iconEl.setAttribute("href", initialFaviconHref);
      } else {
        iconEl.setAttribute("href", buildFaviconDataUri(themeObj));
      }
    }
  };

  let storageAvailable = true;
  const safeGet = (key) => {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch {
      storageAvailable = false;
      return null;
    }
  };
  const safeSet = (key, val) => {
    try {
      if (!window.localStorage) {
        storageAvailable = false;
        return;
      }
      if (val === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, val);
    } catch {
      storageAvailable = false;
      // Ignore storage quota or private-browsing errors.
    }
  };

  // Apply persisted workspace preferences immediately to avoid layout shift / FOUC.
  const storedTheme = safeGet(STORAGE_KEYS.theme);
  const bootTheme = THEMES.find((t) => t.id === storedTheme && t.id !== "teal");
  if (bootTheme) {
    document.documentElement.dataset.theme = bootTheme.id;
    applyThemeMeta(bootTheme);
  } else {
    delete document.documentElement.dataset.theme;
    applyThemeMeta(THEMES[0]);
  }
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
    const pathKey = (url) => {
      try {
        const pn = url && typeof url.pathname === "string"
          ? url.pathname
          : new URL(url?.href || "", location.href).pathname;
        return pn.replace(/(index)?[.]html$/, "");
      } catch {
        return "";
      }
    };
    const onHome = pathKey(location) === pathKey(siteIndex);
    const normPath = (u) => pathKey(u).replace(/\/+$/, "");
    const onMacroPage = Boolean(document.body.classList?.contains("macro-page"))
      || normPath(location) === normPath(new URL("macro.html", siteRootUrl))
      || /\/macro$/i.test(normPath(location));
    const resolveSiteUrl = (relPath) => new URL(relPath, siteRootUrl).href;
    let closeVitalsPopover = () => {};
    let toggleVitalsBar = () => {};
    let isVitalsEnabled = () => false;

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
        return rel ? `/${rel}` : "/";
      } catch {
        return "/";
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
      const normPath = low.replace(/^\/+/, "").replace(/\/+$/, "").replace(/\.html$/, "");
      if (
        document.querySelector(".error-404-section") ||
        normPath === "404" ||
        normPath.endsWith("/404") ||
        normPath === "stock-details" ||
        normPath.endsWith("/stock-details") ||
        normPath === "workspace" ||
        normPath.endsWith("/workspace")
      ) {
        return;
      }

      const body = document.body;
      let entry = null;
      let qs = null;
      try { qs = new URLSearchParams(location.search || ""); } catch { qs = null; }
      const stockSym = body.getAttribute("data-stock-symbol");
      const sectorName = body.getAttribute("data-sector-name");
      const vcFund = body.getAttribute("data-vc-fund");
      if (stockSym) {
        const ticker = stockSym.split(":", 1)[0].trim().toUpperCase();
        const company = (body.getAttribute("data-company-name") || "").trim();
        entry = { kind: "Stock", label: ticker, sub: company || "Stock scorecard", href: rel, ticker };
      } else if (normPath === "compare" && qs && qs.get("a") && qs.get("b")) {
        const a = qs.get("a").split(":", 1)[0].trim().toUpperCase();
        const b = qs.get("b").split(":", 1)[0].trim().toUpperCase();
        entry = { kind: "Compare", label: `${a} vs ${b}`, sub: "Side-by-side comparison", href: `/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`, ticker: a };
      } else if (normPath === "expectations" && qs && qs.get("ticker")) {
        const t = qs.get("ticker").split(":", 1)[0].trim().toUpperCase();
        entry = { kind: "Tool", label: `${t} · Reverse-DCF`, sub: "Market expectations", href: `/expectations?ticker=${encodeURIComponent(t)}`, ticker: t };
      } else if (normPath === "return-anatomy" && qs && qs.get("ticker")) {
        const t = qs.get("ticker").split(":", 1)[0].trim().toUpperCase();
        entry = { kind: "Tool", label: `${t} · Return Anatomy`, sub: "10Y TSR drivers", href: `/return-anatomy?ticker=${encodeURIComponent(t)}`, ticker: t };
      } else if (normPath === "earnings-calendar" && qs && qs.get("ticker")) {
        const t = qs.get("ticker").split(":", 1)[0].trim().toUpperCase();
        entry = { kind: "Tool", label: `${t} · Earnings`, sub: "Earnings calendar", href: `/earnings-calendar?ticker=${encodeURIComponent(t)}`, ticker: t };
      } else if (onHome && qs && qs.get("ticker") && location.hash === "#portfolio") {
        const t = qs.get("ticker").split(":", 1)[0].trim().toUpperCase();
        entry = { kind: "Tool", label: `${t} · Risk Signals`, sub: "Portfolio risk dossier", href: `/?ticker=${encodeURIComponent(t)}#portfolio`, ticker: t };
      } else if (sectorName) {
        entry = { kind: "Sector", label: sectorName.trim(), sub: "Sector valuation", href: rel, ticker: "" };
      } else if (vcFund) {
        entry = { kind: "VC", label: vcFund.trim(), sub: "VC portfolio", href: rel, ticker: "" };
      } else if (onHome) {
        entry = { kind: "Tool", label: "Overview", sub: "Home dashboard", href: "/#overview", ticker: "" };
      } else {
        const cleanTitle = (document.title || "").split(" | ")[0].split(" — ")[0].trim();
        if (cleanTitle) {
          entry = { kind: "Tool", label: cleanTitle, sub: "", href: rel, ticker: "" };
        }
      }
      if (!entry) return;
      const norm = (s) => {
        try {
          const u = new URL(s, siteRootUrl);
          return `${u.pathname.replace(/^\/+/, "").replace(/(index)?\.html$/i, "").replace(/\/+$/, "")}${u.search}${u.hash}`;
        } catch {
          return s.replace(/^\/+/, "").replace(/(index)?\.html$/i, "").replace(/\/+$/, "");
        }
      };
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

    // === Workspace mode toggles + discoverable header/mobile controls ===
    const SVG_NS = "http://www.w3.org/2000/svg";
    const makeWsIcon = (kind) => {
      if (typeof document.createElementNS !== "function") {
        const span = document.createElement("span");
        span.setAttribute("aria-hidden", "true");
        const fallback = {
          density: "≡",
          wide: "↔",
          outline: "☰",
          copy: "⧉",
          check: "✓",
          link: "#",
          table: "⊞",
          expand: "⤢",
        };
        span.textContent = fallback[kind] || "·";
        return span;
      }
      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("width", kind === "link" || kind === "check" || kind === "copy" || kind === "table" || kind === "expand" ? "14" : "16");
      svg.setAttribute("height", kind === "link" || kind === "check" || kind === "copy" || kind === "table" || kind === "expand" ? "14" : "16");
      svg.setAttribute("viewBox", "0 0 16 16");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.5");
      svg.setAttribute("stroke-linecap", "square");
      svg.setAttribute("aria-hidden", "true");
      const addPath = (d) => {
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("d", d);
        svg.append(p);
      };
      if (kind === "density") {
        addPath("M2.5 4h11M2.5 6.7h11M2.5 9.3h11M2.5 12h11");
      } else if (kind === "wide") {
        addPath("M5.5 5L2.5 8l3 3M10.5 5l3 3-3 3M2.5 8h11");
      } else if (kind === "outline") {
        addPath("M2.5 4h1.2M6 4h7.5M2.5 8h1.2M6 8h5.5M2.5 12h1.2M6 12h6.5");
      } else if (kind === "copy") {
        addPath("M5.5 5.5h8v8h-8zM3 10.5H2.5v-8h8V3");
      } else if (kind === "check") {
        addPath("M3 8.5l3.2 3.2L13 4.8");
      } else if (kind === "link") {
        addPath("M6.5 9.5l3-3M5 7L3.5 8.5a2.1 2.1 0 003 3L8 10M11 9l1.5-1.5a2.1 2.1 0 00-3-3L8 6");
      } else if (kind === "table") {
        addPath("M2.5 3h11v10h-11zM2.5 6.5h11M6.5 6.5V13");
      } else if (kind === "expand") {
        addPath("M10 2.5h3.5V6M13.5 2.5L9.2 6.8M6 13.5H2.5V10M2.5 13.5l4.3-4.3");
      } else if (kind === "star") {
        addPath("M8 2.2l1.76 3.57 3.94.57-2.85 2.78.67 3.93L8 11.2l-3.52 1.85.67-3.93-2.85-2.78 3.94-.57L8 2.2z");
      }
      return svg;
    };

    // === BayesDemon Workspace Shared State, Materiality & Query Engine (D084) ===
    const WS_STORAGE_KEY = STORAGE_KEYS.workspace;
    const WS_VALID_OPS = new Set(["<", "<=", ">", ">=", "="]);
    const WS_FILTER_FIELDS = {
      roic: { prop: "roic", label: "ROIC", unit: "%", higherBetter: true },
      imp: { prop: "imp10y", label: "Implied 10Y", unit: "%", higherBetter: false },
      imp10y: { prop: "imp10y", label: "Implied 10Y", unit: "%", higherBetter: false },
      fcf: { prop: "fcfYld", label: "FCF yield", unit: "%", higherBetter: true },
      fcfyld: { prop: "fcfYld", label: "FCF yield", unit: "%", higherBetter: true },
      ey: { prop: "ey", label: "Earnings yield", unit: "%", higherBetter: true },
      dd: { prop: "dd52w", label: "52W DD", unit: "%", isDrawdown: true },
      drawdown: { prop: "dd52w", label: "52W DD", unit: "%", isDrawdown: true },
      dd52w: { prop: "dd52w", label: "52W DD", unit: "%", isDrawdown: true },
      elo: { prop: "elo", label: "Elo", unit: "", higherBetter: false },
      ens: { prop: "ens", label: "Ensemble", unit: "", higherBetter: false },
      ensemble: { prop: "ens", label: "Ensemble", unit: "", higherBetter: false },
      pe: { prop: "pe", label: "P/E", unit: "×", higherBetter: false },
      ma200: { prop: "ma200", label: "vs 200-DMA", unit: "%", higherBetter: true },
      vsma200: { prop: "ma200", label: "vs 200-DMA", unit: "%", higherBetter: true },
    };

    const wsNormTicker = (raw) => {
      const s = String(raw || "").trim().toUpperCase();
      if (!s) return "";
      const base = s.includes(":") ? s.split(":", 1)[0].trim() : s;
      return /^[A-Z0-9._-]{1,12}$/.test(base) ? base : "";
    };
    const wsIsFinite = (v) => typeof v === "number" && Number.isFinite(v);
    const wsDaysBetween = (fromIso, toIso) => {
      if (typeof fromIso !== "string" || typeof toIso !== "string") return null;
      const t1 = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
      const t2 = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
      if (!Number.isFinite(t1) || !Number.isFinite(t2)) return null;
      return Math.round((t2 - t1) / 86400000);
    };
    const wsDefaultState = () => ({
      version: 1,
      starred: [],
      meta: {},
      baseline: { reviewedAt: null, stocks: {} },
      prefs: { defaultHome: false, stripDismissedAsOf: null },
    });
    const wsSanitizeTrigger = (tr) => {
      if (!tr || typeof tr !== "object") return null;
      const fieldRaw = String(tr.field || "").toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(WS_FILTER_FIELDS, fieldRaw)) return null;
      const field = WS_FILTER_FIELDS[fieldRaw].prop;
      const op = String(tr.op || "");
      if (!WS_VALID_OPS.has(op)) return null;
      const value = Number(tr.value);
      if (!Number.isFinite(value)) return null;
      const id = String(tr.id || `${field}_${op}_${value}_${Math.random().toString(36).slice(2, 6)}`).slice(0, 48);
      return { id, field, op, value };
    };
    const wsCleanStr = (val, maxLen) => (typeof val === "string" && val.length ? val.slice(0, maxLen) : null);
    const wsSnapshotStock = (s) => {
      if (!s || typeof s !== "object" || Array.isArray(s)) return null;
      return {
        imp10y: wsIsFinite(s.imp10y) ? s.imp10y : null,
        regime: wsCleanStr(s.regime, 40),
        fcfYld: wsIsFinite(s.fcfYld) ? s.fcfYld : null,
        ey: wsIsFinite(s.ey) ? s.ey : null,
        roic: wsIsFinite(s.roic) ? s.roic : null,
        fy: Number.isInteger(s.fy) ? s.fy : null,
        ma200: wsIsFinite(s.ma200) ? s.ma200 : null,
        dd52w: wsIsFinite(s.dd52w) ? s.dd52w : null,
        cusum: wsCleanStr(s.cusum, 24),
        clenowZone: wsCleanStr(s.clenowZone, 32),
        elo: Number.isInteger(s.elo) ? s.elo : null,
        ens: Number.isInteger(s.ens) ? s.ens : null,
      };
    };
    const wsSanitizeState = (raw) => {
      const out = wsDefaultState();
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
      const seen = new Set();
      if (Array.isArray(raw.starred)) {
        for (const item of raw.starred) {
          const t = wsNormTicker(item);
          if (t && !seen.has(t)) {
            seen.add(t);
            out.starred.push(t);
          }
        }
      }
      if (raw.meta && typeof raw.meta === "object" && !Array.isArray(raw.meta)) {
        for (const [k, v] of Object.entries(raw.meta)) {
          const t = wsNormTicker(k);
          if (!t || !v || typeof v !== "object" || Array.isArray(v)) continue;
          const bucket = v.bucket === "core" ? "core" : "watchlist";
          const note = typeof v.note === "string" ? v.note.slice(0, 280) : "";
          const addedAt = typeof v.addedAt === "string" ? v.addedAt.slice(0, 10) : null;
          const triggers = Array.isArray(v.triggers)
            ? v.triggers.map(wsSanitizeTrigger).filter(Boolean).slice(0, 12)
            : [];
          out.meta[t] = { bucket, note, triggers, addedAt };
        }
      }
      if (raw.baseline && typeof raw.baseline === "object" && !Array.isArray(raw.baseline)) {
        out.baseline.reviewedAt = typeof raw.baseline.reviewedAt === "string" ? raw.baseline.reviewedAt.slice(0, 10) : null;
        if (raw.baseline.stocks && typeof raw.baseline.stocks === "object" && !Array.isArray(raw.baseline.stocks)) {
          for (const [k, v] of Object.entries(raw.baseline.stocks)) {
            const t = wsNormTicker(k);
            if (!t) continue;
            const snap = wsSnapshotStock(v);
            if (snap) out.baseline.stocks[t] = snap;
          }
        }
      }
      if (raw.prefs && typeof raw.prefs === "object" && !Array.isArray(raw.prefs)) {
        out.prefs.defaultHome = Boolean(raw.prefs.defaultHome);
        out.prefs.stripDismissedAsOf = typeof raw.prefs.stripDismissedAsOf === "string" ? raw.prefs.stripDismissedAsOf.slice(0, 10) : null;
      }
      return out;
    };
    let wsMemoryState = null;
    const wsLoadState = () => {
      if (!storageAvailable && wsMemoryState) {
        return wsSanitizeState(wsMemoryState);
      }
      const raw = safeGet(WS_STORAGE_KEY);
      if (!raw) {
        return !storageAvailable && wsMemoryState
          ? wsSanitizeState(wsMemoryState)
          : wsDefaultState();
      }
      try {
        return wsSanitizeState(JSON.parse(raw));
      } catch {
        return wsDefaultState();
      }
    };
    const wsCompare = (left, op, right) => {
      if (!wsIsFinite(left) || !wsIsFinite(right)) return false;
      if (op === "<") return left < right;
      if (op === "<=") return left <= right;
      if (op === ">") return left > right;
      if (op === ">=") return left >= right;
      if (op === "=") return Math.abs(left - right) < 1e-6;
      return false;
    };
    const wsEvalField = (stock, prop, op, targetVal) => {
      if (!stock || typeof stock !== "object") return false;
      const rawVal = stock[prop];
      if (!wsIsFinite(rawVal)) return false;
      if (prop === "dd52w") {
        // Intuitive drawdown comparison: positive target ("dd > 25") checks depth >= 25%;
        // 0 and negative targets compare directly on the negative dd52w scale ("dd < 0").
        if (targetVal > 0) return wsCompare(-rawVal, op, targetVal);
        return wsCompare(rawVal, op, targetVal);
      }
      return wsCompare(rawVal, op, targetVal);
    };
    const wsEvaluateTriggers = (stock, triggers) => {
      if (!stock || !Array.isArray(triggers) || !triggers.length) return [];
      const hits = [];
      for (const tr of triggers) {
        if (!tr || !tr.field || !WS_VALID_OPS.has(tr.op) || !wsIsFinite(tr.value)) continue;
        if (wsEvalField(stock, tr.field, tr.op, tr.value)) {
          const meta = WS_FILTER_FIELDS[tr.field.toLowerCase()] || { label: tr.field, unit: "" };
          const cur = stock[tr.field];
          const curStr = meta.unit ? `${cur}${meta.unit}` : `${cur}`;
          const tgtStr = meta.unit ? `${tr.value}${meta.unit}` : `${tr.value}`;
          hits.push({
            trigger: tr,
            label: `${meta.label} ${curStr} (${tr.op} ${tgtStr})`,
          });
        }
      }
      return hits;
    };
    const wsComputeMaterialChanges = (feed, state) => {
      if (!feed || !Array.isArray(feed.stocks) || !state || !Array.isArray(state.starred) || !state.starred.length) {
        return [];
      }
      const byTicker = new Map();
      for (const s of feed.stocks) {
        if (s && s.t) byTicker.set(wsNormTicker(s.t), s);
      }
      const asOf = typeof feed.asOf === "string" ? feed.asOf : null;
      const baseStocks = (state.baseline && state.baseline.stocks) || {};
      const changes = [];
      const pushChange = (item) => changes.push(item);

      for (const rawT of state.starred) {
        const t = wsNormTicker(rawT);
        const s = byTicker.get(t);
        if (!s) continue;
        const meta = (state.meta && state.meta[t]) || {};
        const base = Object.prototype.hasOwnProperty.call(baseStocks, t) ? baseStocks[t] : null;
        const pd = s.pubDelta || null;
        const since = base ? (state.baseline.reviewedAt || asOf) : (pd?.since || asOf);
        const src = base ? "personal" : "public";
        const slugUrl = s.u || `/stocks/${encodeURIComponent(t)}-US`;
        const expUrl = `/expectations?ticker=${encodeURIComponent(t)}`;
        const riskUrl = `/?ticker=${encodeURIComponent(t)}#portfolio`;
        const earnUrl = `/earnings-calendar?ticker=${encodeURIComponent(t)}`;

        // 1. User triggers (highest priority)
        const hits = wsEvaluateTriggers(s, meta.triggers || []);
        for (const h of hits) {
          pushChange({
            ticker: t,
            priority: 1,
            kind: "trigger",
            badge: "Trigger",
            tone: "positive",
            text: `Trigger hit: ${h.label}`,
            since: asOf,
            source: "personal",
            href: (h.trigger.field === "imp10y" || h.trigger.field === "pe") ? expUrl
              : (h.trigger.field === "dd52w" || h.trigger.field === "ma200") ? riskUrl : slugUrl,
          });
        }

        // 2. Valuation / Expectations shifts (Quiet by Default: imp10y >= 1.5pp, regime flip, fcf/ey >= 0.5pp)
        const impD = base && wsIsFinite(s.imp10y) && wsIsFinite(base.imp10y)
          ? Number((s.imp10y - base.imp10y).toFixed(1))
          : (!base && pd && wsIsFinite(pd.imp10yD) ? pd.imp10yD : null);
        if (impD !== null && Math.abs(impD) >= 1.5) {
          const prevImp = base ? base.imp10y : Number((s.imp10y - impD).toFixed(1));
          pushChange({
            ticker: t,
            priority: 2,
            kind: "valuation",
            badge: "Valuation",
            tone: impD < 0 ? "positive" : "warn",
            text: `Implied 10Y EPS moved ${prevImp}% → ${s.imp10y}% (${impD > 0 ? "+" : ""}${impD} pp)`,
            since,
            source: src,
            href: expUrl,
          });
        }
        const regPrev = base ? base.regime : (pd ? pd.regPrev : null);
        if (regPrev && s.regime && regPrev !== s.regime) {
          pushChange({
            ticker: t,
            priority: 2,
            kind: "valuation",
            badge: "Regime",
            tone: s.regime === "Low-Bar Quality" ? "positive" : "info",
            text: `Expectations regime: ${regPrev} → ${s.regime}`,
            since,
            source: src,
            href: expUrl,
          });
        }
        const fcfD = base && wsIsFinite(s.fcfYld) && wsIsFinite(base.fcfYld)
          ? Number((s.fcfYld - base.fcfYld).toFixed(2))
          : (!base && pd && wsIsFinite(pd.fcfYldD) ? pd.fcfYldD : null);
        if (fcfD !== null && Math.abs(fcfD) >= 0.5) {
          const prevF = base ? base.fcfYld : Number((s.fcfYld - fcfD).toFixed(2));
          pushChange({
            ticker: t,
            priority: 2,
            kind: "valuation",
            badge: "Valuation",
            tone: fcfD > 0 ? "positive" : "warn",
            text: `FCF yield moved ${prevF}% → ${s.fcfYld}% (${fcfD > 0 ? "+" : ""}${fcfD} pp)`,
            since,
            source: src,
            href: slugUrl,
          });
        } else {
          const eyD = base && wsIsFinite(s.ey) && wsIsFinite(base.ey)
            ? Number((s.ey - base.ey).toFixed(2))
            : (!base && pd && wsIsFinite(pd.eyD) ? pd.eyD : null);
          if (eyD !== null && Math.abs(eyD) >= 0.5) {
            const prevE = base ? base.ey : Number((s.ey - eyD).toFixed(2));
            pushChange({
              ticker: t,
              priority: 2,
              kind: "valuation",
              badge: "Valuation",
              tone: eyD > 0 ? "positive" : "warn",
              text: `Earnings yield moved ${prevE}% → ${s.ey}% (${eyD > 0 ? "+" : ""}${eyD} pp)`,
              since,
              source: src,
              href: slugUrl,
            });
          }
        }

        // 3. Catalysts & Filings (earnings <= 14d, new annual 10-K + |ΔROIC| >= 1.5pp)
        if (s.earn && s.earn.d && asOf) {
          const dEarn = wsDaysBetween(asOf, s.earn.d);
          if (dEarn !== null && dEarn >= 0 && dEarn <= 14) {
            const tm = s.earn.tm && s.earn.tm !== "tbd" ? ` ${s.earn.tm.toUpperCase()}` : "";
            const bar = wsIsFinite(s.imp10y) ? ` · Imp. 10Y ${s.imp10y}%` : "";
            pushChange({
              ticker: t,
              priority: 3,
              kind: "catalyst",
              badge: "Earnings",
              tone: "info",
              text: `${dEarn === 0 ? "Reports today" : `Reports in ${dEarn}d`} (${s.earn.d}${tm})${bar}`,
              since: s.earn.st === "confirmed" ? "Confirmed" : "Estimated",
              source: "public",
              href: earnUrl,
            });
          }
        }
        const isNewFy = (base && Number.isInteger(s.fy) && Number.isInteger(base.fy) && s.fy > base.fy)
          || (!base && pd && pd.newFy);
        if (isNewFy) {
          const roicD = base && wsIsFinite(s.roic) && wsIsFinite(base.roic)
            ? Number((s.roic - base.roic).toFixed(1))
            : (!base && pd && wsIsFinite(pd.roicD) ? pd.roicD : null);
          const roicTxt = roicD !== null && Math.abs(roicD) >= 1.5
            ? ` · ROIC ${roicD > 0 ? "+" : ""}${roicD} pp`
            : "";
          pushChange({
            ticker: t,
            priority: 3,
            kind: "catalyst",
            badge: "Filing",
            tone: "info",
            text: `New FY${s.fy} annual 10-K ingested${roicTxt}`,
            since,
            source: src,
            href: slugUrl,
          });
        } else {
          const roicD = base && wsIsFinite(s.roic) && wsIsFinite(base.roic)
            ? Number((s.roic - base.roic).toFixed(1))
            : (!base && pd && wsIsFinite(pd.roicD) ? pd.roicD : null);
          if (roicD !== null && Math.abs(roicD) >= 1.5) {
            pushChange({
              ticker: t,
              priority: 3,
              kind: "quality",
              badge: "Quality",
              tone: roicD > 0 ? "positive" : "warn",
              text: `ROIC shifted ${roicD > 0 ? "+" : ""}${roicD} pp (now ${s.roic}%)`,
              since,
              source: src,
              href: slugUrl,
            });
          }
        }

        // 4. Risk & Trend Regime Flips (200-DMA cross, CUSUM, 52W DD <= -20%, Clenow zone)
        if (base && wsIsFinite(s.ma200) && wsIsFinite(base.ma200)) {
          if (base.ma200 >= 0 && s.ma200 < 0) {
            pushChange({
              ticker: t,
              priority: 4,
              kind: "risk",
              badge: "Risk",
              tone: "danger",
              text: `Crossed below 200-DMA (${base.ma200}% → ${s.ma200}%)`,
              since,
              source: "personal",
              href: riskUrl,
            });
          } else if (base.ma200 <= 0 && s.ma200 > 0) {
            pushChange({
              ticker: t,
              priority: 4,
              kind: "risk",
              badge: "Trend",
              tone: "positive",
              text: `Reclaimed 200-DMA (${base.ma200}% → +${s.ma200}%)`,
              since,
              source: "personal",
              href: riskUrl,
            });
          }
        } else if (!base && s.ma200X && s.ma200X.d && asOf) {
          const dCross = wsDaysBetween(s.ma200X.d, asOf);
          if (dCross !== null && dCross >= 0 && dCross <= 14) {
            pushChange({
              ticker: t,
              priority: 4,
              kind: "risk",
              badge: s.ma200X.dir === "below" ? "Risk" : "Trend",
              tone: s.ma200X.dir === "below" ? "danger" : "positive",
              text: `Crossed ${s.ma200X.dir} 200-DMA on ${s.ma200X.d} (now ${s.ma200 > 0 ? "+" : ""}${s.ma200}%)`,
              since: s.ma200X.d,
              source: "public",
              href: riskUrl,
            });
          }
        }
        const cusumDays = s.cusum && asOf ? wsDaysBetween(s.cusum, asOf) : null;
        if (base && s.cusum && s.cusum !== base.cusum && cusumDays !== null && cusumDays >= 0 && cusumDays <= 30) {
          pushChange({
            ticker: t,
            priority: 4,
            kind: "risk",
            badge: "CUSUM",
            tone: "warn",
            text: `New CUSUM left-tail oversold signal (${s.cusum})`,
            since: s.cusum,
            source: "personal",
            href: riskUrl,
          });
        } else if (!base && s.cusum && cusumDays !== null && cusumDays >= 0 && cusumDays <= 21) {
          pushChange({
            ticker: t,
            priority: 4,
            kind: "risk",
            badge: "CUSUM",
            tone: "warn",
            text: `Recent CUSUM oversold signal (${s.cusum})`,
            since: s.cusum,
            source: "public",
            href: riskUrl,
          });
        }
        if (wsIsFinite(s.dd52w) && s.dd52w <= -20) {
          const newlyDeep = !base || !wsIsFinite(base.dd52w) || base.dd52w > -20;
          if (newlyDeep) {
            pushChange({
              ticker: t,
              priority: 4,
              kind: "risk",
              badge: "Drawdown",
              tone: "danger",
              text: `52W drawdown at ${s.dd52w}% from high`,
              since,
              source: src,
              href: riskUrl,
            });
          }
        }
        const prevCl = base ? base.clenowZone : (pd ? pd.clenowPrev : null);
        if (prevCl && s.clenowZone && prevCl !== s.clenowZone) {
          pushChange({
            ticker: t,
            priority: 4,
            kind: "risk",
            badge: "Momentum",
            tone: s.clenowZone === "BUY_TOP_N" ? "positive" : "warn",
            text: `Clenow zone: ${prevCl} → ${s.clenowZone}`,
            since,
            source: src,
            href: "/power_law",
          });
        }

        // 5. Ranking shifts (|Δ Elo| >= 5 or |Δ Ens| >= 5 or Top-10 cross)
        const eloD = base && Number.isInteger(s.elo) && Number.isInteger(base.elo)
          ? s.elo - base.elo
          : (!base && pd && Number.isInteger(pd.eloD) ? pd.eloD : null);
        const prevElo = eloD !== null && Number.isInteger(s.elo) ? s.elo - eloD : null;
        if (eloD !== null && prevElo !== null) {
          const top10Cross = (prevElo > 10 && s.elo <= 10) || (prevElo <= 10 && s.elo > 10);
          if (top10Cross || Math.abs(eloD) >= 5) {
            const improved = eloD < 0;
            pushChange({
              ticker: t,
              priority: 5,
              kind: "ranking",
              badge: "Ranking",
              tone: improved ? "positive" : "warn",
              text: top10Cross
                ? `${s.elo <= 10 ? "Entered" : "Exited"} Elo Top 10 (#${prevElo} → #${s.elo})`
                : `Elo rank #${prevElo} → #${s.elo} (${improved ? "↑" : "↓"}${Math.abs(eloD)})`,
              since,
              source: src,
              href: "/stock-rankings",
            });
          }
        }
        const ensD = base && Number.isInteger(s.ens) && Number.isInteger(base.ens)
          ? s.ens - base.ens
          : (!base && pd && Number.isInteger(pd.ensD) ? pd.ensD : null);
        const prevEns = ensD !== null && Number.isInteger(s.ens) ? s.ens - ensD : null;
        if (ensD !== null && prevEns !== null) {
          const top10Ens = (prevEns > 10 && s.ens <= 10) || (prevEns <= 10 && s.ens > 10);
          if (top10Ens || Math.abs(ensD) >= 5) {
            const improvedEns = ensD < 0;
            pushChange({
              ticker: t,
              priority: 5,
              kind: "ranking",
              badge: "Ranking",
              tone: improvedEns ? "positive" : "warn",
              text: top10Ens
                ? `${s.ens <= 10 ? "Entered" : "Exited"} Ensemble Top 10 (#${prevEns} → #${s.ens})`
                : `Ensemble rank #${prevEns} → #${s.ens} (${improvedEns ? "↑" : "↓"}${Math.abs(ensD)})`,
              since,
              source: src,
              href: "/stock-rankings",
            });
          }
        }
      }

      changes.sort((a, b) => a.priority - b.priority || a.ticker.localeCompare(b.ticker));
      return changes;
    };

    const wsParseFilterQuery = (raw) => {
      const m = String(raw || "").trim().match(/^(w:\s*)?([a-z0-9_]+)\s*(<=|>=|<|>|=)\s*(-?\d+(?:\.\d+)?)\s*%?$/i);
      if (!m) return null;
      const key = m[2].toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(WS_FILTER_FIELDS, key)) return null;
      const meta = WS_FILTER_FIELDS[key];
      const op = m[3];
      const value = Number(m[4]);
      if (!Number.isFinite(value)) return null;
      return {
        scopedWorkspace: Boolean(m[1]),
        fieldKey: key,
        prop: meta.prop,
        label: meta.label,
        unit: meta.unit,
        op,
        value,
      };
    };

    const wsRunFilterQuery = (feed, state, parsed, defaultWorkspaceScope) => {
      if (!feed || !Array.isArray(feed.stocks) || !parsed) return [];
      const useWs = parsed.scopedWorkspace || Boolean(defaultWorkspaceScope && state && state.starred.length);
      const starSet = new Set((state && Array.isArray(state.starred) ? state.starred : []).map(wsNormTicker));
      const pool = useWs ? feed.stocks.filter((s) => starSet.has(wsNormTicker(s.t))) : feed.stocks;
      const hits = pool.filter((s) => wsEvalField(s, parsed.prop, parsed.op, parsed.value));
      const meta = WS_FILTER_FIELDS[parsed.fieldKey] || {};
      hits.sort((a, b) => {
        const va = a[parsed.prop];
        const vb = b[parsed.prop];
        if (!wsIsFinite(va) && !wsIsFinite(vb)) return 0;
        if (!wsIsFinite(va)) return 1;
        if (!wsIsFinite(vb)) return -1;
        if (meta.isDrawdown) return va - vb;
        return meta.higherBetter ? vb - va : va - vb;
      });
      return hits;
    };

    let wsFeedPromise = null;
    let wsFeedCache = null;
    let wsFeedLoadFailed = false;
    const wsLoadFeed = () => {
      if (wsFeedCache) return Promise.resolve(wsFeedCache);
      if (!wsFeedPromise) {
        wsFeedLoadFailed = false;
        const url = resolveSiteUrl("/data/workspace_feed.json");
        wsFeedPromise = fetch(url, { cache: "no-store" })
          .then((resp) => {
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            return resp.json();
          })
          .then((data) => {
            if (!data || !Array.isArray(data.stocks)) throw new Error("Invalid workspace_feed.json");
            wsFeedCache = data;
            wsFeedLoadFailed = false;
            return data;
          })
          .catch(() => {
            wsFeedPromise = null;
            wsFeedLoadFailed = true;
            return null;
          });
      }
      return wsFeedPromise;
    };

    const wsEmitChange = (next) => {
      if (typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
        window.dispatchEvent(new CustomEvent("bayesdemon:workspace-change", { detail: next }));
      }
    };
    const wsSaveState = (next) => {
      const clean = wsSanitizeState(next);
      wsMemoryState = clean;
      safeSet(WS_STORAGE_KEY, JSON.stringify(clean));
      wsEmitChange(clean);
      return clean;
    };
    const wsIsStarred = (ticker) => {
      const t = wsNormTicker(ticker);
      return Boolean(t && wsLoadState().starred.includes(t));
    };
    const wsAddStar = (ticker, opts = {}) => {
      const t = wsNormTicker(ticker);
      if (!t) return wsLoadState();
      const st = wsLoadState();
      if (!st.starred.includes(t)) st.starred.push(t);
      if (!st.meta[t]) {
        st.meta[t] = {
          bucket: opts.bucket === "core" ? "core" : "watchlist",
          note: "",
          triggers: [],
          addedAt: new Date().toISOString().slice(0, 10),
        };
      } else if (opts.bucket === "core" || opts.bucket === "watchlist") {
        st.meta[t].bucket = opts.bucket;
      }
      return wsSaveState(st);
    };
    const wsRemoveStar = (ticker) => {
      const t = wsNormTicker(ticker);
      const st = wsLoadState();
      if (!t) return st;
      st.starred = st.starred.filter((x) => x !== t);
      return wsSaveState(st);
    };
    const wsToggleStar = (ticker, opts = {}) => {
      const t = wsNormTicker(ticker);
      if (!t) return { starred: false, state: wsLoadState() };
      if (wsIsStarred(t)) {
        return { starred: false, state: wsRemoveStar(t) };
      }
      return { starred: true, state: wsAddStar(t, opts) };
    };
    const wsMarkReviewed = (feed, state) => {
      const st = wsSanitizeState(state || wsLoadState());
      if (!feed || !Array.isArray(feed.stocks)) return st;
      const byT = new Map();
      for (const s of feed.stocks) {
        if (s && s.t) byT.set(wsNormTicker(s.t), s);
      }
      const nextStocks = {};
      for (const t of st.starred) {
        const s = byT.get(wsNormTicker(t));
        if (s) nextStocks[wsNormTicker(t)] = wsSnapshotStock(s);
      }
      st.baseline = {
        reviewedAt: feed.asOf || new Date().toISOString().slice(0, 10),
        stocks: nextStocks,
      };
      return wsSaveState(st);
    };

    const WS_MAX_SYNC_TOKEN_LEN = 32768;
    const wsEncodeBase64Url = (str) => {
      const bytes = new TextEncoder().encode(str);
      let bin = "";
      for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    };
    const wsDecodeBase64Url = (token) => {
      if (typeof token !== "string" || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
      const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
      const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
      const bin = atob(b64 + pad);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    };
    const wsEncodeSyncPayload = (rawState) => {
      const st = wsSanitizeState(rawState);
      if (!st.starred.length) return null;
      const meta = {};
      for (const t of st.starred) {
        const m = st.meta[t];
        if (!m) continue;
        const compact = {};
        if (m.bucket === "core") compact.b = "c";
        if (m.note) compact.n = m.note;
        if (Array.isArray(m.triggers) && m.triggers.length) {
          compact.t = m.triggers.map((tr) => [tr.field, tr.op, tr.value]);
        }
        if (m.addedAt) compact.a = m.addedAt;
        if (Object.keys(compact).length) meta[t] = compact;
      }
      const prefs = {};
      if (st.prefs?.defaultHome) prefs.h = 1;
      const payload = { v: 1, s: st.starred };
      if (Object.keys(meta).length) payload.m = meta;
      if (Object.keys(prefs).length) payload.p = prefs;
      if (st.baseline?.reviewedAt) {
        const bStocks = {};
        for (const t of st.starred) {
          const bs = st.baseline.stocks?.[t];
          if (bs && typeof bs === "object") bStocks[t] = bs;
        }
        payload.b = Object.keys(bStocks).length
          ? { r: st.baseline.reviewedAt, s: bStocks }
          : { r: st.baseline.reviewedAt };
      }
      let token = wsEncodeBase64Url(JSON.stringify(payload));
      if (token.length > 6000 && payload.b && payload.b.s) {
        payload.b = { r: payload.b.r };
        token = wsEncodeBase64Url(JSON.stringify(payload));
      }
      if (token.length > WS_MAX_SYNC_TOKEN_LEN) return null;
      return token;
    };
    const wsDecodeSyncPayload = (token) => {
      if (typeof token !== "string" || !token || token.length > WS_MAX_SYNC_TOKEN_LEN) return null;
      let parsed = null;
      try {
        const text = wsDecodeBase64Url(token);
        if (!text) return null;
        parsed = JSON.parse(text);
      } catch {
        return null;
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      const collectStarred = (arr) => {
        const seen = new Set();
        const list = [];
        for (const item of arr) {
          const t = wsNormTicker(item);
          if (t && !seen.has(t)) {
            seen.add(t);
            list.push(t);
          }
        }
        return { list, seen };
      };
      let expanded = null;
      if (Array.isArray(parsed.starred)) {
        const { list: starred, seen: starredSet } = collectStarred(parsed.starred);
        if (!starred.length) return null;
        const meta = Object.create(null);
        if (parsed.meta && typeof parsed.meta === "object" && !Array.isArray(parsed.meta)) {
          for (const [k, v] of Object.entries(parsed.meta)) {
            const t = wsNormTicker(k);
            if (!t || !starredSet.has(t) || !v || typeof v !== "object" || Array.isArray(v)) continue;
            meta[t] = v;
          }
        }
        const bStocks = Object.create(null);
        const rawBase = parsed.baseline && typeof parsed.baseline === "object" && !Array.isArray(parsed.baseline)
          ? parsed.baseline
          : null;
        if (rawBase && rawBase.stocks && typeof rawBase.stocks === "object" && !Array.isArray(rawBase.stocks)) {
          for (const [k, v] of Object.entries(rawBase.stocks)) {
            const t = wsNormTicker(k);
            if (!t || !starredSet.has(t)) continue;
            const snap = wsSnapshotStock(v);
            if (snap) bStocks[t] = snap;
          }
        }
        expanded = {
          version: 1,
          starred,
          meta,
          baseline: {
            reviewedAt: rawBase && typeof rawBase.reviewedAt === "string" ? rawBase.reviewedAt : null,
            stocks: bStocks,
          },
          prefs: {
            defaultHome: Boolean(parsed.prefs?.defaultHome),
            stripDismissedAsOf: null,
          },
        };
      } else if (parsed.v === 1 && Array.isArray(parsed.s)) {
        const { list: starred, seen: starredSet } = collectStarred(parsed.s);
        if (!starred.length) return null;
        const meta = Object.create(null);
        if (parsed.m && typeof parsed.m === "object" && !Array.isArray(parsed.m)) {
          for (const [k, v] of Object.entries(parsed.m)) {
            const t = wsNormTicker(k);
            if (!t || !starredSet.has(t) || !v || typeof v !== "object" || Array.isArray(v)) continue;
            const trs = Array.isArray(v.t)
              ? v.t
                  .filter((arr) => Array.isArray(arr) && arr.length === 3)
                  .map(([field, op, value]) => ({ field, op, value }))
              : [];
            meta[t] = {
              bucket: v.b === "c" ? "core" : "watchlist",
              note: typeof v.n === "string" ? v.n : "",
              triggers: trs,
              addedAt: typeof v.a === "string" ? v.a : null,
            };
          }
        }
        const bStocks = Object.create(null);
        const rawBase = parsed.b && typeof parsed.b === "object" && !Array.isArray(parsed.b) ? parsed.b : null;
        if (rawBase && rawBase.s && typeof rawBase.s === "object" && !Array.isArray(rawBase.s)) {
          for (const [k, v] of Object.entries(rawBase.s)) {
            const t = wsNormTicker(k);
            if (!t || !starredSet.has(t)) continue;
            const snap = wsSnapshotStock(v);
            if (snap) bStocks[t] = snap;
          }
        }
        expanded = {
          v: 1,
          starred,
          meta,
          baseline: {
            reviewedAt: rawBase && typeof rawBase.r === "string" ? rawBase.r : null,
            stocks: bStocks,
          },
          prefs: {
            defaultHome: Boolean(parsed.p?.h),
            stripDismissedAsOf: null,
          },
        };
      } else {
        return null;
      }
      const clean = wsSanitizeState(expanded);
      return clean.starred.length ? clean : null;
    };
    const wsMergeStates = (localRaw, incomingRaw) => {
      const local = wsSanitizeState(localRaw);
      const inc = wsSanitizeState(incomingRaw);
      const seen = new Set();
      const starred = [];
      for (const t of [...local.starred, ...inc.starred]) {
        if (!seen.has(t)) {
          seen.add(t);
          starred.push(t);
        }
      }
      const meta = {};
      for (const t of starred) {
        const lm = local.meta[t] || { bucket: "watchlist", note: "", triggers: [], addedAt: null };
        const im = inc.meta[t] || { bucket: "watchlist", note: "", triggers: [], addedAt: null };
        const trigSeen = new Set();
        const triggers = [];
        for (const tr of [...(lm.triggers || []), ...(im.triggers || [])]) {
          const sig = `${tr.field}|${tr.op}|${tr.value}`;
          if (!trigSeen.has(sig) && triggers.length < 12) {
            trigSeen.add(sig);
            triggers.push(tr);
          }
        }
        let addedAt = lm.addedAt || im.addedAt || null;
        if (lm.addedAt && im.addedAt) addedAt = lm.addedAt <= im.addedAt ? lm.addedAt : im.addedAt;
        meta[t] = {
          bucket: lm.bucket === "core" || im.bucket === "core" ? "core" : "watchlist",
          note: lm.note ? lm.note : im.note || "",
          triggers,
          addedAt,
        };
      }
      const hasLocalBase = Boolean(local.baseline?.reviewedAt);
      return wsSanitizeState({
        v: 1,
        starred,
        meta,
        baseline: hasLocalBase ? local.baseline : inc.baseline,
        prefs: local.prefs,
      });
    };

    const STOCK_QUEUE_KEY = "bd-stock-queue-v1";
    const isSafeQueueHref = (href) => {
      if (typeof href !== "string") return false;
      const h = href.trim();
      return (
        /^\/stocks\/[A-Za-z0-9._-]+(?:\.html)?(?:[?#].*)?$/i.test(h) ||
        /^\/stock-details(?:\.html)?\?symbol=[A-Za-z0-9._:%-]+(?:&.*)?$/i.test(h)
      );
    };
    const isSafeReturnUrl = (url) => {
      if (typeof url !== "string") return false;
      const u = url.trim();
      return u.startsWith("/") && !u.startsWith("//") && !/[<>]/.test(u);
    };
    const saveStockQueue = (source, items, returnUrl) => {
      if (!Array.isArray(items) || items.length < 2) return;
      const clean = [];
      const seen = new Set();
      for (let i = 0; i < items.length && clean.length < 200; i += 1) {
        const raw = items[i];
        if (!raw || typeof raw !== "object") continue;
        const t = wsNormTicker(raw.t || "");
        const href = String(raw.href || "").trim();
        if (!t || !isSafeQueueHref(href) || seen.has(t)) continue;
        seen.add(t);
        clean.push({ t, href });
      }
      if (clean.length < 2) return;
      const payload = {
        source: String(source || "List").slice(0, 40),
        returnUrl: isSafeReturnUrl(returnUrl) ? returnUrl.slice(0, 120) : "/stock-rankings",
        items: clean,
      };
      try {
        window.sessionStorage?.setItem(STOCK_QUEUE_KEY, JSON.stringify(payload));
      } catch (_err) {
        // Ignore private browsing / storage quota errors.
      }
    };
    const loadStockQueue = () => {
      try {
        const raw = window.sessionStorage?.getItem(STOCK_QUEUE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) return null;
        const items = parsed.items
          .filter((it) => it && typeof it.t === "string" && isSafeQueueHref(it.href))
          .map((it) => ({ t: wsNormTicker(it.t), href: it.href.trim() }))
          .filter((it) => it.t);
        if (items.length < 2) return null;
        return {
          source: String(parsed.source || "List").slice(0, 40),
          returnUrl: isSafeReturnUrl(parsed.returnUrl) ? parsed.returnUrl : "/stock-rankings",
          items,
        };
      } catch (_err) {
        return null;
      }
    };

    const isUiBusy = () => {
      if (document.documentElement.dataset.bdChordArmed === "1") return true;
      const searchOpen = document.querySelector(".cmdk-backdrop:not([hidden])");
      const keysOpen = document.querySelector(".cmdk-keys-backdrop:not([hidden])");
      const drawerOpen = document.querySelector(".sec-drawer:not([hidden])");
      const zoomOpen = document.querySelector(".bd-zoom-active");
      const vitalsOpen = document.querySelector(".vitals-popover:not([hidden])");
      const lbOpen = document.querySelector(".lightbox-backdrop.open, #lightbox.open");
      const spFsOpen = document.querySelector(".sp500-fs-backdrop:not([hidden])");
      return Boolean(searchOpen || keysOpen || drawerOpen || zoomOpen || vitalsOpen || lbOpen || spFsOpen);
    };

    window.BayesDemonWorkspace = {
      STORAGE_KEY: WS_STORAGE_KEY,
      FILTER_FIELDS: WS_FILTER_FIELDS,
      normTicker: wsNormTicker,
      loadState: wsLoadState,
      saveState: wsSaveState,
      sanitizeState: wsSanitizeState,
      isStarred: wsIsStarred,
      addStar: wsAddStar,
      removeStar: wsRemoveStar,
      toggleStar: wsToggleStar,
      loadFeed: wsLoadFeed,
      evaluateTriggers: wsEvaluateTriggers,
      computeMaterialChanges: wsComputeMaterialChanges,
      markReviewed: wsMarkReviewed,
      parseFilterQuery: wsParseFilterQuery,
      runFilterQuery: wsRunFilterQuery,
      encodeSyncPayload: wsEncodeSyncPayload,
      decodeSyncPayload: wsDecodeSyncPayload,
      mergeStates: wsMergeStates,
      copyText,
      showOsd,
      isUiBusy,
      saveStockQueue,
      loadStockQueue,
    };

    // Opt-in default home redirect (Option 2A): bare "/" ONLY when user enabled defaultHome and has >= 1 star.
    const initWsState = wsLoadState();
    if (
      onHome &&
      !location.hash &&
      !location.search &&
      initWsState.prefs.defaultHome === true &&
      initWsState.starred.length > 0 &&
      typeof window.location.replace === "function"
    ) {
      window.location.replace(resolveSiteUrl("/workspace"));
      return;
    }

    const isCompact = () => document.documentElement.dataset.density === "compact";
    const isWide = () => document.documentElement.dataset.width === "wide";
    const getActiveTheme = () => findTheme(document.documentElement.dataset.theme || "teal");

    const wsControls = document.createElement("div");
    wsControls.className = "nav-ws-controls";
    wsControls.setAttribute("role", "group");
    wsControls.setAttribute("aria-label", "Workspace layout");

    const wsNavLink = document.createElement("a");
    wsNavLink.className = "nav-ws-btn nav-ws-btn--workspace";
    wsNavLink.href = resolveSiteUrl("/workspace");
    wsNavLink.title = "Workspace (g w)";
    wsNavLink.setAttribute("aria-label", "Open Workspace");
    const wsStarIcon = makeWsIcon("star");
    const wsCountSpan = document.createElement("span");
    wsCountSpan.className = "nav-ws-count";
    wsCountSpan.hidden = true;
    const wsDotSpan = document.createElement("span");
    wsDotSpan.className = "nav-ws-dot";
    wsDotSpan.hidden = true;
    wsDotSpan.setAttribute("aria-hidden", "true");
    wsNavLink.append(wsStarIcon, wsCountSpan, wsDotSpan);

    const themeBtn = document.createElement("button");
    themeBtn.type = "button";
    themeBtn.className = "nav-ws-btn nav-ws-btn--theme";
    const themeSwatch = document.createElement("span");
    themeSwatch.className = "nav-ws-theme-swatch";
    themeSwatch.setAttribute("aria-hidden", "true");
    themeBtn.append(themeSwatch);

    const densityBtn = document.createElement("button");
    densityBtn.type = "button";
    densityBtn.className = "nav-ws-btn nav-ws-btn--density";
    densityBtn.title = "Compact density (d)";
    densityBtn.setAttribute("aria-label", "Toggle compact density");
    densityBtn.setAttribute("aria-pressed", "false");
    densityBtn.append(makeWsIcon("density"));

    const wideBtn = document.createElement("button");
    wideBtn.type = "button";
    wideBtn.className = "nav-ws-btn nav-ws-btn--wide";
    wideBtn.title = "Wide focus (f)";
    wideBtn.setAttribute("aria-label", "Toggle wide focus");
    wideBtn.setAttribute("aria-pressed", "false");
    wideBtn.append(makeWsIcon("wide"));

    wsControls.append(wsNavLink, themeBtn, densityBtn, wideBtn);

    const navbarEl = header.querySelector(".navbar");
    const searchTriggerEl = navbarEl?.querySelector(".nav-search-trigger");
    if (navbarEl && typeof navbarEl.insertBefore === "function") {
      if (searchTriggerEl && searchTriggerEl.nextSibling) {
        navbarEl.insertBefore(wsControls, searchTriggerEl.nextSibling);
      } else {
        navbarEl.insertBefore(wsControls, menuBtn);
      }
    } else if (navbarEl) {
      navbarEl.append(wsControls);
    }

    const mobileWsItem = document.createElement("li");
    mobileWsItem.className = "nav-ws-mobile-item";

    const mobileWsLink = document.createElement("a");
    mobileWsLink.className = "nav-ws-mobile-btn nav-ws-mobile-btn--workspace";
    mobileWsLink.href = resolveSiteUrl("/workspace");
    const mobileWsLabel = document.createElement("span");
    mobileWsLabel.textContent = "Workspace";
    const mobileWsState = document.createElement("kbd");
    mobileWsState.className = "nav-ws-mobile-state";
    mobileWsState.textContent = "0";
    mobileWsLink.append(mobileWsLabel, mobileWsState);

    const mobileThemeBtn = document.createElement("button");
    mobileThemeBtn.type = "button";
    mobileThemeBtn.className = "nav-ws-mobile-btn nav-ws-mobile-btn--theme";
    const mobileThemeLabel = document.createElement("span");
    mobileThemeLabel.textContent = "Theme";
    const mobileThemeState = document.createElement("kbd");
    mobileThemeState.className = "nav-ws-mobile-state";
    mobileThemeBtn.append(mobileThemeLabel, mobileThemeState);

    const mobileDensityBtn = document.createElement("button");
    mobileDensityBtn.type = "button";
    mobileDensityBtn.className = "nav-ws-mobile-btn nav-ws-mobile-btn--density";
    mobileDensityBtn.setAttribute("aria-pressed", "false");
    const mobileDensityLabel = document.createElement("span");
    mobileDensityLabel.textContent = "Compact density";
    const mobileDensityState = document.createElement("kbd");
    mobileDensityState.className = "nav-ws-mobile-state";
    mobileDensityState.textContent = "Off";
    mobileDensityBtn.append(mobileDensityLabel, mobileDensityState);
    mobileWsItem.append(mobileWsLink, mobileThemeBtn, mobileDensityBtn);
    nav.append(mobileWsItem);

    const syncWorkspaceButtons = () => {
      const compact = isCompact();
      const wide = isWide();
      const activeTheme = getActiveTheme();
      themeBtn.title = `Theme: ${activeTheme.label} (t)`;
      themeBtn.setAttribute("aria-label", `Cycle theme — current: ${activeTheme.label}`);
      themeBtn.setAttribute("data-theme-current", activeTheme.id);
      mobileThemeState.textContent = activeTheme.short;
      mobileThemeBtn.setAttribute("aria-label", `Cycle theme — current: ${activeTheme.label}`);
      densityBtn.setAttribute("aria-pressed", String(compact));
      densityBtn.classList.toggle("is-active", compact);
      wideBtn.setAttribute("aria-pressed", String(wide));
      wideBtn.classList.toggle("is-active", wide);
      mobileDensityBtn.setAttribute("aria-pressed", String(compact));
      mobileDensityBtn.classList.toggle("is-active", compact);
      mobileDensityState.textContent = compact ? "On" : "Off";
    };
    syncWorkspaceButtons();

    const setTheme = (themeId, { silent = false } = {}) => {
      const target = findTheme(themeId);
      if (target.id === "teal") {
        delete document.documentElement.dataset.theme;
        safeSet(STORAGE_KEYS.theme, null);
      } else {
        document.documentElement.dataset.theme = target.id;
        safeSet(STORAGE_KEYS.theme, target.id);
      }
      applyThemeMeta(target);
      syncWorkspaceButtons();
      if (!silent) showOsd(`Theme: ${target.label}`);
    };
    const cycleTheme = () => {
      const cur = getActiveTheme();
      const idx = THEMES.findIndex((t) => t.id === cur.id);
      const next = THEMES[(idx + 1) % THEMES.length];
      setTheme(next.id);
    };

    const toggleDensity = () => {
      const next = !isCompact();
      if (next) {
        document.documentElement.dataset.density = "compact";
        safeSet(STORAGE_KEYS.density, "compact");
      } else {
        delete document.documentElement.dataset.density;
        safeSet(STORAGE_KEYS.density, null);
      }
      syncWorkspaceButtons();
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
      syncWorkspaceButtons();
      showOsd(`Wide focus: ${next ? "ON" : "OFF"}`);
    };

    themeBtn.addEventListener("click", cycleTheme);
    mobileThemeBtn.addEventListener("click", cycleTheme);
    densityBtn.addEventListener("click", toggleDensity);
    wideBtn.addEventListener("click", toggleWide);
    mobileDensityBtn.addEventListener("click", toggleDensity);

    // === Text helpers (skipping hidden/duplicate/UI-chrome nodes) ===
    const SKIP_TEXT_CLASSES = ["column-short", "sr-only", "visually-hidden", "bd-anchor-copy"];
    const hasSkipClass = (el) =>
      Boolean(el?.classList && SKIP_TEXT_CLASSES.some((c) => el.classList.contains(c)));
    const readCleanText = (node) => {
      if (!node) return "";
      if (node.nodeType === 3) return node.textContent || "";
      if (node.nodeType !== 1) return "";
      if (hasSkipClass(node) || node.getAttribute?.("aria-hidden") === "true") return "";
      const kids = node.childNodes && node.childNodes.length ? node.childNodes : node.children;
      if (kids && kids.length) {
        let out = "";
        for (let i = 0; i < kids.length; i++) {
          const part = readCleanText(kids[i]);
          if (!part) continue;
          if (out && !/[\s(\[]$/.test(out) && !/^[\s,.;:)\]]/.test(part)) {
            out += " ";
          }
          out += part;
        }
        if (
          !out &&
          !node.childNodes &&
          node.children?.every((c) => hasSkipClass(c) || c.getAttribute?.("aria-hidden") === "true")
        ) {
          return node.textContent || "";
        }
        return out;
      }
      return node.textContent || "";
    };
    const normalizeInline = (str) => String(str || "").replace(/[\t\r\n]+/g, " ").replace(/\s+/g, " ").trim();

    // === Dynamic "On this page" section discovery ===
    const EXCLUDED_SECTION_IDS = new Set([
      "template-notice",
      "ticker-results",
      "stock-charts-status",
      "current-portfolio-status",
      "ws-regime-strip",
    ]);
    const collectPageSections = () => {
      const main = document.querySelector("main") || document.body;
      const candidates = main.querySelectorAll("section[id], #overview, #macro-summary, #stock-return-anatomy, #stock-expectations, .sp500-chart-card[id], section > h2[id], section > h3[id], .panel-header > h2[id]");
      const seenIds = new Set();
      const seenLabels = new Set();
      const sections = [];
      candidates.forEach((node) => {
        if (sections.length >= 16) return;
        const isHeading = node.tagName === "H2" || node.tagName === "H3";
        if (isHeading && node.parentElement && node.parentElement.id) return;
        const id = node.id;
        if (!id || EXCLUDED_SECTION_IDS.has(id) || seenIds.has(id)) return;
        if (node.closest?.("[hidden]") || node.hasAttribute("hidden")) return;
        const isHiddenHeading = (h) =>
          !h || h.hidden || h.hasAttribute?.("hidden") || Boolean(h.closest?.("[hidden]")) ||
          Boolean(h.classList?.contains("sr-only")) || Boolean(h.classList?.contains("visually-hidden"));
        const headingEl = isHeading
          ? (isHiddenHeading(node) ? null : node)
          : Array.from(node.querySelectorAll?.("h2, h3") || []).find((h) => !isHiddenHeading(h)) || null;
        if (!headingEl && id !== "overview") return;
        let label = "";
        if (id === "overview") {
          label = "Overview";
        } else if (headingEl) {
          label = readCleanText(headingEl);
        }
        label = label.replace(/[↓↑→←↗⌄›]/g, "").replace(/\s+/g, " ").trim();
        if (!label || label.length > 64) return;
        const normLabel = label.toLowerCase();
        if (seenLabels.has(normLabel)) return;
        seenIds.add(id);
        seenLabels.add(normLabel);
        sections.push({
          kind: "Section",
          id,
          node,
          headingEl: headingEl || null,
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
    const readStockMeta = () => {
      const stockSym = document.body.getAttribute("data-stock-symbol") || "";
      const baseSym = stockSym.split(":", 1)[0].trim().toUpperCase();
      const company = (document.body.getAttribute("data-company-name") || baseSym).trim();
      const period = (document.getElementById("stock-period")?.textContent || "").trim();
      const summary = (document.querySelector(".stock-executive-summary p")?.textContent || "").trim();
      const pillars = Array.from(document.querySelectorAll(".stock-overview-link"))
        .map((card) => {
          const name = normalizeInline(card.querySelector("strong")?.textContent || "");
          const pct = normalizeInline(card.querySelector("[data-pillar-pct]")?.textContent || "");
          return name && pct ? `${name} ${pct}` : "";
        })
        .filter(Boolean);
      const signals = Array.from(document.querySelectorAll(".stock-signal-strip a"))
        .map((a) => normalizeInline(a.textContent || ""))
        .filter(Boolean);
      return { baseSym, company, period, summary, pillars, signals };
    };
    const buildStockBrief = () => {
      const { baseSym, company, period, summary, pillars, signals } = readStockMeta();
      const lines = [`${company} (${baseSym})${period ? ` — ${period}` : ""}`];
      if (summary) lines.push(summary);
      if (pillars.length) lines.push(`Pillars: ${pillars.join(" · ")}`);
      if (signals.length) lines.push(`Signals: ${signals.join(" · ")}`);
      lines.push(location.href);
      return lines.join("\n");
    };
    const buildStockMarkdown = () => {
      const { baseSym, company, period, summary, pillars, signals } = readStockMeta();
      const lines = [`### ${company} (${baseSym})`];
      if (period) lines.push(`- **Period:** ${period}`);
      if (summary) lines.push(`- **Summary:** ${summary}`);
      if (pillars.length) lines.push(`- **Radar percentiles:** ${pillars.join(" · ")}`);
      if (signals.length) lines.push(`- **Signals:** ${signals.join(" · ")}`);
      lines.push(`- **Source:** ${location.href}`);
      return lines.join("\n");
    };

    const collectActions = () => {
      const actions = [];
      const stockSym = document.body.getAttribute("data-stock-symbol");
      if (stockSym) {
        const baseSym = stockSym.split(":", 1)[0].trim().toUpperCase();
        const sigLink = document.getElementById("stock-signals-link");
        const sigHref = sigLink?.getAttribute("href") || resolveSiteUrl(`/?ticker=${encodeURIComponent(baseSym)}#portfolio`);
        actions.push({
          kind: "Action",
          label: `Open live risk signals for ${baseSym}`,
          sub: "11-tile risk & valuation dossier",
          href: sigHref,
          ticker: baseSym,
          search: `risk signals dossier ${baseSym} portfolio`.toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: `Compare ${baseSym} with…`,
          sub: "Side-by-side fundamentals, radar & risk signals",
          href: resolveSiteUrl(`/compare?a=${encodeURIComponent(baseSym)}`),
          ticker: baseSym,
          search: `compare vs peer side by side ${baseSym}`.toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: `Return Anatomy for ${baseSym}`,
          sub: "10Y/5Y/3Y TSR waterfall & multiple shift",
          href: resolveSiteUrl(`/return-anatomy?ticker=${encodeURIComponent(baseSym)}`),
          ticker: baseSym,
          search: `return anatomy tsr drivers waterfall ${baseSym}`.toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: `Market Expectations for ${baseSym}`,
          sub: "Reverse-DCF implied EPS growth vs base rates",
          href: resolveSiteUrl(`/expectations?ticker=${encodeURIComponent(baseSym)}`),
          ticker: baseSym,
          search: `market expectations reverse dcf base rate eps ${baseSym}`.toLowerCase(),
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
          label: `Copy ticker (${baseSym})`,
          sub: "Copy symbol to clipboard",
          run: () => copyText(baseSym).then(() => showOsd(`Copied ticker: ${baseSym} ✓`), () => showOsd("Copy unavailable")),
          search: `copy ticker symbol ${baseSym}`.toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: "Copy scorecard brief",
          sub: "Plain-text public summary for notes",
          run: () => copyText(buildStockBrief()).then(() => showOsd("Scorecard brief copied ✓"), () => showOsd("Copy unavailable")),
          search: "copy scorecard brief summary notes share".toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: "Copy Markdown brief",
          sub: "Structured Markdown block with radar & signals",
          run: () => copyText(buildStockMarkdown()).then(() => showOsd("Markdown brief copied ✓"), () => showOsd("Copy unavailable")),
          search: "copy markdown brief obsidian notion notes share".toLowerCase(),
        });
      }

      if (document.getElementById("cmp-swap")) {
        actions.push({
          kind: "Action",
          label: "Swap Stock A and Stock B",
          sub: "Reverse sides on the comparison view",
          run: () => document.getElementById("cmp-swap")?.click(),
          search: "swap stock a b reverse flip compare".toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: "Copy comparison Markdown",
          sub: "Structured Markdown summary of both stocks",
          run: () => document.getElementById("cmp-copy-md")?.click(),
          search: "copy comparison markdown summary notes export".toLowerCase(),
        });
      }

      if (document.getElementById("ra-horizon-tabs")) {
        actions.push({
          kind: "Action",
          label: "Cycle Return Anatomy horizon (10Y / 5Y / 3Y)",
          sub: "Switch waterfall & leaderboard span",
          run: () => {
            const btns = Array.from(document.querySelectorAll("#ra-horizon-tabs .ra-horizon-btn"));
            if (!btns.length) return;
            const cur = btns.findIndex((b) => b.classList?.contains("is-active") || b.getAttribute?.("aria-selected") === "true");
            btns[(cur + 1) % btns.length].click();
          },
          search: "return anatomy horizon cycle 10y 5y 3y switch".toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: "Download Return Anatomy PNG card",
          sub: "Export current stock waterfall image",
          run: () => document.getElementById("ra-export-png")?.click(),
          search: "download return anatomy png card image export".toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: "Copy Return Anatomy Markdown",
          sub: "Copy current attribution summary",
          run: () => document.getElementById("ra-copy-md")?.click(),
          search: "copy return anatomy markdown summary notes".toLowerCase(),
        });
      }

      if (document.getElementById("exp-horizon-tabs")) {
        actions.push({
          kind: "Action",
          label: "Toggle Expectations horizon (10Y / 5Y)",
          sub: "Switch Reverse-DCF projection window",
          run: () => {
            const btns = Array.from(document.querySelectorAll("#exp-horizon-tabs .exp-horizon-btn"));
            const other = btns.find((b) => !b.classList?.contains("is-active") && b.getAttribute?.("aria-selected") !== "true");
            (other || btns[0])?.click();
          },
          search: "expectations horizon toggle 10y 5y switch".toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: "Reset Reverse-DCF assumptions",
          sub: "Restore default 10% return & Own Med ≤25× exit P/E",
          run: () => document.getElementById("exp-reset-btn")?.click(),
          search: "reset reverse dcf assumptions defaults".toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: "Download Expectations Share Card (PNG)",
          sub: "Export current base-rate histogram image",
          run: () => document.getElementById("exp-export-png")?.click(),
          search: "download expectations share card png image export".toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: "Copy Expectations Markdown",
          sub: "Copy current Reverse-DCF summary",
          run: () => document.getElementById("exp-copy-md")?.click(),
          search: "copy expectations markdown summary notes".toLowerCase(),
        });
      }

      if (document.getElementById("ec-view-tabs")) {
        actions.push({
          kind: "Action",
          label: "Cycle Earnings Calendar view (Agenda / Month / Table)",
          sub: "Switch between agenda, month grid, and all-stocks table",
          run: () => {
            const btns = Array.from(document.querySelectorAll("#ec-view-tabs .ec-view-btn"));
            if (!btns.length) return;
            const cur = btns.findIndex((b) => b.classList?.contains("is-active") || b.getAttribute?.("aria-selected") === "true");
            btns[(cur + 1) % btns.length].click();
          },
          search: "earnings calendar view cycle agenda month grid table switch".toLowerCase(),
        });
        actions.push({
          kind: "Action",
          label: "Reset Earnings Calendar filters",
          sub: "Restore 90D window and clear ticker/sector filters",
          run: () => document.getElementById("ec-reset-btn")?.click(),
          search: "reset earnings calendar filters clear".toLowerCase(),
        });
      }

      if (secDrawer && secDrawerSections.length >= 3) {
        actions.push({
          kind: "Action",
          label: secDrawer.hidden ? "Open page outline drawer" : "Close page outline drawer",
          sub: coarsePointer.matches ? "Jump to any section on this page" : "Toggle collapsible section outline · shortcut o",
          run: () => {
            closeSearch();
            toggleSectionDrawer();
          },
          search: "page outline drawer sections jump toc navigation o".toLowerCase(),
        });
      }

      if (
        activeZoomTarget ||
        collectZoomTargets().length > 0 ||
        document.querySelector(".sp500-chart-card:not([hidden]) .sp500-expand-btn")
      ) {
        actions.push({
          kind: "Action",
          label: activeZoomTarget ? "Close chart focus-zoom" : "Focus-zoom nearest chart",
          sub: coarsePointer.matches ? "Expand chart to fullscreen" : "Maximize chart fullscreen · shortcut z",
          run: () => {
            triggerNearestChartZoom();
          },
          search: "focus zoom expand maximize fullscreen chart svg z".toLowerCase(),
        });
      }

      const curWsState = wsLoadState();
      if (curWsState.starred.length > 0) {
        actions.push({
          kind: "Action",
          label: "Copy Workspace sync link",
          sub: `Encode ${curWsState.starred.length} tracked compan${curWsState.starred.length === 1 ? "y" : "ies"} into a private #sync= URL`,
          run: () => {
            const st = wsLoadState();
            if (!st.starred.length) {
              showOsd("No tracked companies to sync", 2200);
              return;
            }
            const token = wsEncodeSyncPayload(st);
            if (!token) {
              showOsd("Workspace too large for sync link — use Export JSON", 2800);
              return;
            }
            const target = location.protocol === "file:" ? "workspace.html" : "/workspace";
            const url = resolveSiteUrl(`${target}#sync=${token}`);
            copyText(url)
              .then(() => showOsd(`Sync link copied (${st.starred.length})`))
              .catch(() => showOsd("Copy failed — use Sync link button in /workspace", 2400));
          },
          search: "copy workspace sync link transfer export browser edge chrome hash url share".toLowerCase(),
        });
      }

      const activeTheme = getActiveTheme();
      actions.push({
        kind: "Action",
        label: `Cycle theme (${activeTheme.label})`,
        sub: coarsePointer.matches ? "Switch between 4 curated palettes" : "Switch between 4 curated palettes · shortcut t",
        run: cycleTheme,
        search: "cycle theme palette color dark light oled matte obsidian tokyo quant paper editorial t".toLowerCase(),
      });
      THEMES.forEach((t) => {
        const isCurrent = t.id === activeTheme.id;
        actions.push({
          kind: "Action",
          label: `Theme: ${t.label}`,
          sub: isCurrent ? `Active · ${t.desc}` : t.desc,
          run: () => setTheme(t.id),
          search: `theme palette color ${t.id} ${t.label} ${t.keywords}`.toLowerCase(),
        });
      });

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
          label: `Wide focus: ${isWide() ? "On" : "Off"}`,
          sub: "Expand layout width to 1560px · shortcut f",
          run: toggleWide,
          search: "wide workspace focus expand width layout f".toLowerCase(),
        });
      }

      if (!onMacroPage) {
        actions.push({
          kind: "Action",
          label: `Macro vitals: ${isVitalsEnabled() ? "On" : "Off"}`,
          sub: coarsePointer.matches
            ? "Top ribbon with S&P DD, ISM, VIX, Fed, CPI & Brent"
            : "Top ribbon with S&P DD, ISM, VIX, Fed, CPI & Brent · shortcut v",
          run: toggleVitalsBar,
          search: "macro vitals bar ribbon ism vix fed cpi brent oil sp500 drawdown toggle v".toLowerCase(),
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
                signalsHref: resolveSiteUrl(`/?ticker=${encodeURIComponent(ticker)}#portfolio`),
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
              href: resolveSiteUrl(g.u || `/glossary#${g.id}`),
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
      const vsMatch = (activeMode === "all" || activeMode === "stocks")
        ? qRaw.match(/^([A-Za-z0-9._-]{1,10}(?::[A-Za-z]{2})?)\s+(vs\.?|versus|\/|&)\s+([A-Za-z0-9._-]{1,10}(?::[A-Za-z]{2})?)$/i)
        : null;
      const vsItem = vsMatch
        ? (() => {
            const t1 = vsMatch[1].split(":", 1)[0].toUpperCase();
            const t2 = vsMatch[3].split(":", 1)[0].toUpperCase();
            const sep = vsMatch[2].toLowerCase();
            const t1Norm = t1.replace(/\./g, "-");
            const t2Norm = t2.replace(/\./g, "-");
            if (t1Norm === t2Norm) return null;
            const isExplicitVs = sep.startsWith("vs") || sep === "versus";
            if (searchItems && searchItems.length) {
              const tickerSet = new Set();
              for (const it of searchItems) {
                if (it.kind === "Stock" && it.ticker) {
                  const up = it.ticker.toUpperCase();
                  tickerSet.add(up);
                  tickerSet.add(up.replace(/\./g, "-"));
                }
              }
              const h1 = tickerSet.has(t1) || tickerSet.has(t1Norm);
              const h2 = tickerSet.has(t2) || tickerSet.has(t2Norm);
              if (isExplicitVs ? (!h1 && !h2) : (!h1 || !h2)) return null;
            } else if (!isExplicitVs) {
              return null;
            }
            return {
              kind: "Compare",
              label: `${t1} vs ${t2}`,
              sub: "Side-by-side fundamentals, radar & risk signals",
              href: resolveSiteUrl(`/compare?a=${encodeURIComponent(t1)}&b=${encodeURIComponent(t2)}`),
              ticker: t1,
              search: `${t1} vs ${t2}`.toLowerCase(),
            };
          })()
        : null;

      if (vsItem) {
        // Handled alongside extended structured commands below.
      }
      // Extended Omarchy Wave 5 structured ⌘K commands (D084).
      const onWorkspacePage = Boolean(document.body.classList?.contains("workspace-page"));
      const starCmdMatch = (activeMode === "all" || activeMode === "stocks")
        ? qRaw.match(/^([+-]|star|unstar)\s+([A-Za-z0-9._-]{1,12}(?::[A-Za-z]{2})?)$/i)
        : null;
      const starCmdItem = starCmdMatch
        ? (() => {
            const verb = starCmdMatch[1].toLowerCase();
            const isAdd = verb === "+" || verb === "star";
            const tkr = wsNormTicker(starCmdMatch[2]);
            if (!tkr) return null;
            return {
              kind: "Action",
              label: isAdd ? `Add ${tkr} to Workspace` : `Remove ${tkr} from Workspace`,
              sub: isAdd ? "Persist locally in your browser (zero login)" : "Unstar from your local universe",
              ticker: tkr,
              run: () => {
                if (isAdd) {
                  wsAddStar(tkr);
                  showOsd(`★ ${tkr} added to Workspace`);
                } else {
                  wsRemoveStar(tkr);
                  showOsd(`☆ ${tkr} removed from Workspace`);
                }
              },
            };
          })()
        : null;

      const engineCmdMatch = (activeMode === "all" || activeMode === "stocks")
        ? qRaw.match(/^([A-Za-z0-9._-]{1,12}(?::[A-Za-z]{2})?)\s+(dcf|exp|expectations|anatomy|tsr|risk|signals|earnings|cal)$/i)
        : null;
      const engineCmdItem = engineCmdMatch
        ? (() => {
            const tkr = wsNormTicker(engineCmdMatch[1]);
            const cmd = engineCmdMatch[2].toLowerCase();
            if (!tkr) return null;
            if (cmd === "dcf" || cmd === "exp" || cmd === "expectations") {
              return { kind: "Engine", label: `${tkr} · Reverse-DCF`, sub: "Market expectations & base-rate odds", href: resolveSiteUrl(`/expectations?ticker=${encodeURIComponent(tkr)}`), ticker: tkr };
            }
            if (cmd === "anatomy" || cmd === "tsr") {
              return { kind: "Engine", label: `${tkr} · Return Anatomy`, sub: "10Y TSR driver waterfall", href: resolveSiteUrl(`/return-anatomy?ticker=${encodeURIComponent(tkr)}`), ticker: tkr };
            }
            if (cmd === "risk" || cmd === "signals") {
              return { kind: "Engine", label: `${tkr} · Risk Signals`, sub: "Live portfolio risk dossier", href: resolveSiteUrl(`/?ticker=${encodeURIComponent(tkr)}#portfolio`), ticker: tkr };
            }
            return { kind: "Engine", label: `${tkr} · Earnings`, sub: "Upcoming earnings date & estimate", href: resolveSiteUrl(`/earnings-calendar?ticker=${encodeURIComponent(tkr)}`), ticker: tkr };
          })()
        : null;

      const changesCmd = (activeMode === "all" && /^(changes|morning|updates)$/i.test(qRaw));
      const filterParsed = (activeMode === "all" || activeMode === "stocks") ? wsParseFilterQuery(qRaw) : null;

      if (filterParsed) {
        if (!wsFeedCache) {
          if (wsFeedLoadFailed) {
            appendNotice("Metrics feed temporarily unavailable — reopen ⌘K to retry.");
            updateActiveHighlight();
            return;
          }
          appendNotice("Loading metrics for inline screener…");
          wsLoadFeed().then(() => {
            if (backdrop && !backdrop.hidden && searchInput && searchInput.value.trim() === qRaw) {
              renderResults();
            }
          });
          updateActiveHighlight();
          return;
        }
        const wsSt = wsLoadState();
        const hits = wsRunFilterQuery(wsFeedCache, wsSt, filterParsed, onWorkspacePage);
        const scopeLabel = (filterParsed.scopedWorkspace || (onWorkspacePage && wsSt.starred.length))
          ? "Workspace"
          : `All ${wsFeedCache.stocks.length} stocks`;
        appendGroupHeader(`${scopeLabel} · ${filterParsed.label} ${filterParsed.op} ${filterParsed.value}${filterParsed.unit} (${hits.length})`);
        if (!hits.length) {
          appendNotice("No matching companies for this filter.");
          return;
        }
        hits.slice(0, 15).forEach((s) => {
          const val = s[filterParsed.prop];
          const valStr = `${filterParsed.label} ${val}${filterParsed.unit}`;
          const eloStr = Number.isInteger(s.elo) ? ` · Elo #${s.elo}` : "";
          appendSelectableItem({
            kind: "Stock",
            label: s.t,
            sub: `${valStr}${eloStr}${s.n ? ` · ${s.n}` : ""}`,
            href: resolveSiteUrl(s.u || `/stocks/${encodeURIComponent(s.t)}-US`),
            signalsHref: resolveSiteUrl(`/?ticker=${encodeURIComponent(s.t)}#portfolio`),
            ticker: s.t,
          });
        });
        activeIdx = Math.min(activeIdx, Math.max(0, selectableEntries.length - 1));
        updateActiveHighlight();
        return;
      }

      if (starCmdItem || engineCmdItem) {
        if (starCmdItem) appendSelectableItem(starCmdItem);
        if (engineCmdItem) appendSelectableItem(engineCmdItem);
        activeIdx = 0;
        updateActiveHighlight();
        return;
      }
      if (changesCmd) {
        appendSelectableItem({
          kind: "Tool",
          label: "Workspace · Material changes",
          sub: "Open your 60-second morning review",
          href: resolveSiteUrl("/workspace#ws-changes"),
          ticker: "",
        });
        const wsSt = wsLoadState();
        if (wsSt.starred.length > 0 && wsFeedCache) {
          const chs = wsComputeMaterialChanges(wsFeedCache, wsSt);
          chs.slice(0, 3).forEach((ch) => {
            appendSelectableItem({
              kind: ch.badge || "Change",
              label: `${ch.ticker} · ${ch.text}`,
              sub: ch.since ? `Since ${ch.since}` : "",
              href: resolveSiteUrl(ch.href || "/workspace"),
              ticker: ch.ticker,
            });
          });
        } else if (wsSt.starred.length > 0 && !wsFeedCache) {
          wsLoadFeed().then((loaded) => {
            if (loaded && backdrop && !backdrop.hidden && searchInput && searchInput.value.trim() === qRaw) {
              renderResults();
            }
          });
        }
        activeIdx = Math.min(activeIdx, Math.max(0, selectableEntries.length - 1));
        updateActiveHighlight();
        return;
      }

      if (needsIndex && !searchItems && !vsItem) {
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
        if (vsItem) matches.unshift(vsItem);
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
                ? resolveSiteUrl(`/?ticker=${encodeURIComponent(r.ticker)}#portfolio`)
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
        if (vsItem) top.unshift(vsItem);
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
          event.stopPropagation();
          closeSearch();
        }
      });

      if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", syncVisualViewport);
        window.visualViewport.addEventListener("scroll", syncVisualViewport);
      }
    }

    function openSearch(trigger, mode = "all") {
      closeVitalsPopover(false);
      closeKeys();
      wsFeedLoadFailed = false;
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
          ["+ T / T dcf / roic > 20", "Star stock, jump to engine, inline filter"],
          ["Alt + Enter", "Open stock live risk signals directly"],
        ],
      },
      {
        title: "Navigation chords (g + key)",
        rows: [
          ["g w", "Workspace"],
          ["g h", "Overview"],
          ["g r", "Stock rankings"],
          ["g c", "Compare stocks"],
          ["g a", "Return anatomy"],
          ["g e", "Market expectations"],
          ["g n", "Earnings calendar"],
          ["g v", "Market movers"],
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
        title: "Screeners & Stock Cycling",
        rows: [
          ["j / k", "Move active row cursor on screeners"],
          ["s", "Star / unstar active row or current stock"],
          ["x / c", "Pick 2 stocks to compare (c opens /compare)"],
          ["Enter", "Open active screener row"],
          ["[ / ]", "Previous / next stock in queue (or zoomed chart)"],
        ],
      },
      {
        title: "Workspace",
        rows: [
          ["s", "Star / unstar current stock"],
          ["o", "Page outline drawer (↑↓, 1–9, Tab, Enter)"],
          ["z", "Maximize nearest chart (Focus-Zoom)"],
          ["t", "Cycle color theme (4 curated palettes)"],
          ["d", "Toggle compact density"],
          ["f", "Toggle wide focus (≥1280px)"],
          ["v", "Toggle macro vitals bar"],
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
      closeVitalsPopover(false);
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

    // === One-Click Copy Utilities & Collapsible Section Jump Drawer (D071) ===
    const flashTimers = new WeakMap();
    const flashButtonState = (btn, origIcon, labelEl, origText, tempText, ms = 1500) => {
      const prev = flashTimers.get(btn);
      if (prev) clearTimeout(prev);
      btn.classList.add("is-copied");
      const firstChild = btn.children && btn.children[0];
      if (firstChild) {
        const checkIcon = makeWsIcon("check");
        if (typeof firstChild.replaceWith === "function") firstChild.replaceWith(checkIcon);
        else if (labelEl) btn.replaceChildren(checkIcon, labelEl);
        else btn.replaceChildren(checkIcon);
      }
      if (labelEl) labelEl.textContent = tempText;
      const timer = setTimeout(() => {
        btn.classList.remove("is-copied");
        const curFirst = btn.children && btn.children[0];
        if (curFirst) {
          const restoreIcon = makeWsIcon(origIcon);
          if (typeof curFirst.replaceWith === "function") curFirst.replaceWith(restoreIcon);
          else if (labelEl) btn.replaceChildren(restoreIcon, labelEl);
          else btn.replaceChildren(restoreIcon);
        }
        if (labelEl) labelEl.textContent = origText;
        flashTimers.delete(btn);
      }, ms);
      flashTimers.set(btn, timer);
    };

    const serializeTableTsv = (table) => {
      if (!table) return { tsv: "", rowCount: 0 };
      const isRowVisible = (row) => {
        if (!row || row.hidden || row.hasAttribute?.("hidden")) return false;
        const inlineDisp = row.style && typeof row.style === "object"
          ? (row.style.display || (row.style._map ? row.style._map.get("display") : ""))
          : "";
        return inlineDisp !== "none";
      };
      const rowToCells = (row) =>
        Array.from(row.querySelectorAll("th, td"))
          .filter((cell) => {
            const disp = cell.style && typeof cell.style === "object"
              ? (cell.style.display || (cell.style._map ? cell.style._map.get("display") : ""))
              : "";
            return !cell.hidden && !cell.hasAttribute?.("hidden") && disp !== "none";
          })
          .map((cell) => normalizeInline(readCleanText(cell)));

      const lines = [];
      table.querySelectorAll("thead tr").forEach((row) => {
        if (!isRowVisible(row)) return;
        const cells = rowToCells(row);
        if (cells.length) lines.push(cells.join("\t"));
      });
      let bodyRows = 0;
      table.querySelectorAll("tbody tr").forEach((row) => {
        if (!isRowVisible(row)) return;
        const cells = rowToCells(row);
        if (cells.length) {
          lines.push(cells.join("\t"));
          bodyRows++;
        }
      });
      return { tsv: lines.join("\n"), rowCount: bodyRows };
    };

    let stockCycleState = null;

    const enhanceCopyUtilities = () => {
      // A. Stock scorecard quick-copy bar & Compare link (public metadata only)
      const bodySym = document.body.getAttribute("data-stock-symbol") || "";
      const isFallbackDetail = /\/stock-details(?:\.html)?$/i.test(location.pathname || "");
      const querySym = isFallbackDetail ? (new URLSearchParams(location.search || "").get("symbol") || "") : "";
      const stockSym = bodySym || querySym;
      const templateNotice = document.getElementById("template-notice");
      const noticeHidden = !templateNotice || templateNotice.hidden || templateNotice.hasAttribute("hidden");
      if (stockSym && noticeHidden) {
        const headingActions = document.querySelector(".stock-heading-actions");
        const baseSymLink = wsNormTicker(stockSym);
        if (headingActions && baseSymLink && !headingActions.querySelector(".stock-star-btn")) {
          const starBtn = document.createElement("button");
          starBtn.type = "button";
          starBtn.className = "stock-star-btn";
          starBtn.setAttribute("data-star-ticker", baseSymLink);
          const syncStarBtn = () => {
            const on = wsIsStarred(baseSymLink);
            starBtn.setAttribute("aria-pressed", String(on));
            starBtn.classList.toggle("is-starred", on);
            starBtn.textContent = on ? "★ In Workspace" : "☆ Star";
            starBtn.title = on ? "Remove from Workspace (s)" : "Add to Workspace (s)";
          };
          syncStarBtn();
          starBtn.addEventListener("click", () => {
            const res = wsToggleStar(baseSymLink);
            syncStarBtn();
            showOsd(res.starred ? `★ ${baseSymLink} added to Workspace` : `☆ ${baseSymLink} removed from Workspace`);
          });
          window.addEventListener("bayesdemon:workspace-change", syncStarBtn);
          headingActions.append(starBtn);
        }
        if (headingActions && baseSymLink && !headingActions.querySelector(".stock-compare-link")) {
          const cmpLink = document.createElement("a");
          cmpLink.className = "stock-compare-link";
          cmpLink.href = resolveSiteUrl(`/compare?a=${encodeURIComponent(baseSymLink)}`);
          cmpLink.textContent = "Compare →";
          headingActions.append(cmpLink);
        }
        const headingEl = document.querySelector(".stock-heading");
        if (headingEl && baseSymLink && !headingEl.dataset.bdCycleBound) {
          headingEl.dataset.bdCycleBound = "1";
          const resolveCycleState = () => {
            const q = loadStockQueue();
            if (q && q.items.length >= 2) {
              const qi = q.items.findIndex((it) => it.t === baseSymLink);
              if (qi >= 0) {
                const len = q.items.length;
                const prev = q.items[(qi - 1 + len) % len];
                const next = q.items[(qi + 1) % len];
                return {
                  source: q.source,
                  returnUrl: q.returnUrl,
                  index: qi,
                  total: len,
                  prevTicker: prev.t,
                  prevHref: resolveSiteUrl(prev.href),
                  nextTicker: next.t,
                  nextHref: resolveSiteUrl(next.href),
                };
              }
            }
            const starred = wsLoadState().starred || [];
            if (starred.length >= 2) {
              const si = starred.indexOf(baseSymLink);
              if (si >= 0) {
                const len = starred.length;
                const prevT = starred[(si - 1 + len) % len];
                const nextT = starred[(si + 1) % len];
                return {
                  source: "Workspace",
                  returnUrl: resolveSiteUrl("/workspace"),
                  index: si,
                  total: len,
                  prevTicker: prevT,
                  prevHref: resolveSiteUrl(`/stocks/${encodeURIComponent(prevT)}-US`),
                  nextTicker: nextT,
                  nextHref: resolveSiteUrl(`/stocks/${encodeURIComponent(nextT)}-US`),
                };
              }
            }
            return null;
          };
          const renderStockCycleBar = () => {
            const existingBar = headingEl.querySelector(".stock-cycle-bar");
            const cyc = resolveCycleState();
            stockCycleState = cyc;
            if (!cyc) {
              if (existingBar && typeof existingBar.remove === "function") existingBar.remove();
              return;
            }
            const cycleBar = existingBar || document.createElement("nav");
            cycleBar.className = "stock-cycle-bar";
            cycleBar.setAttribute("aria-label", `Cycle stocks in ${cyc.source}`);
            cycleBar.replaceChildren();

            const prevA = document.createElement("a");
            prevA.className = "stock-cycle-btn";
            prevA.href = cyc.prevHref;
            prevA.setAttribute("aria-label", `Previous stock ${cyc.prevTicker}`);
            prevA.title = `Previous stock in ${cyc.source} ([)`;
            const prevKbd = document.createElement("kbd");
            prevKbd.setAttribute("aria-hidden", "true");
            prevKbd.textContent = "[";
            prevA.append(document.createTextNode(`← ${cyc.prevTicker} `), prevKbd);

            const posSpan = document.createElement("span");
            posSpan.className = "stock-cycle-pos";
            const posLink = document.createElement("a");
            posLink.href = cyc.returnUrl;
            posLink.textContent = `${cyc.index + 1} / ${cyc.total} in ${cyc.source}`;
            posSpan.append(posLink);

            const nextA = document.createElement("a");
            nextA.className = "stock-cycle-btn";
            nextA.href = cyc.nextHref;
            nextA.setAttribute("aria-label", `Next stock ${cyc.nextTicker}`);
            nextA.title = `Next stock in ${cyc.source} (])`;
            const nextKbd = document.createElement("kbd");
            nextKbd.setAttribute("aria-hidden", "true");
            nextKbd.textContent = "]";
            nextA.append(nextKbd, document.createTextNode(` ${cyc.nextTicker} →`));

            cycleBar.append(prevA, posSpan, nextA);
            if (!existingBar) {
              if (headingActions && headingActions.nextSibling) {
                headingEl.insertBefore(cycleBar, headingActions.nextSibling);
              } else {
                headingEl.append(cycleBar);
              }
            }
          };
          renderStockCycleBar();
          window.addEventListener("bayesdemon:workspace-change", renderStockCycleBar);
        }
      }
      if (stockSym && noticeHidden && !document.querySelector(".stock-copy-bar")) {
        const heading = document.querySelector(".stock-heading");
        if (heading) {
          const baseSym = stockSym.split(":", 1)[0].trim().toUpperCase();
          const bar = document.createElement("div");
          bar.className = "stock-copy-bar";
          bar.setAttribute("role", "group");
          bar.setAttribute("aria-label", "Quick copy scorecard");

          const makeCopyBtn = (cls, iconKind, text, ariaLabel, getValue, tempText, osdMsg) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `bd-copy-btn ${cls}`;
            btn.setAttribute("aria-label", ariaLabel);
            const icon = makeWsIcon(iconKind);
            const span = document.createElement("span");
            span.textContent = text;
            btn.append(icon, span);
            btn.addEventListener("click", () => {
              const payload = getValue();
              copyText(payload).then(
                () => {
                  flashButtonState(btn, iconKind, span, text, tempText, 1500);
                  showOsd(osdMsg);
                },
                () => showOsd("Copy unavailable")
              );
            });
            return btn;
          };

          bar.append(
            makeCopyBtn(
              "bd-copy-btn--ticker",
              "copy",
              `Copy ${baseSym}`,
              `Copy ticker ${baseSym}`,
              () => baseSym,
              `Copied ${baseSym}`,
              `Copied ticker: ${baseSym} ✓`
            ),
            makeCopyBtn(
              "bd-copy-btn--brief",
              "copy",
              "Copy brief",
              "Copy plain-text scorecard brief",
              buildStockBrief,
              "Copied",
              "Scorecard brief copied ✓"
            ),
            makeCopyBtn(
              "bd-copy-btn--md",
              "copy",
              "Copy Markdown",
              "Copy structured Markdown brief",
              buildStockMarkdown,
              "Copied",
              "Markdown brief copied ✓"
            )
          );

          const periodEl = heading.querySelector(".stock-period");
          if (periodEl && typeof heading.insertBefore === "function") {
            heading.insertBefore(bar, periodEl.nextSibling);
          } else {
            heading.append(bar);
          }
        }
      }

      // B. Section heading copy-anchor buttons
      const sections = collectPageSections();
      sections.forEach((sec) => {
        if (sec.id === "overview" || !sec.headingEl) return;
        const h = sec.headingEl;
        if (h.querySelector(".bd-anchor-copy")) return;
        if (h.classList?.contains("sr-only") || h.classList?.contains("visually-hidden")) return;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bd-anchor-copy";
        btn.title = "Copy link to section";
        btn.setAttribute("aria-label", `Copy link to ${sec.label}`);
        btn.append(makeWsIcon("link"));
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const url = new URL(`#${sec.id}`, location.href).href;
          copyText(url).then(
            () => {
              flashButtonState(btn, "link", null, "", "", 1500);
              showOsd(`Link copied: #${sec.id} ✓`);
            },
            () => showOsd("Copy unavailable")
          );
        });
        h.append(btn);
      });

      // C. Analytical table Copy TSV utility
      const tableWrappers = Array.from(
        document.querySelectorAll(".table-container, #sector-monitor .table-scroll, .fx-table-wrap, .cmp-table-wrap, .cmp-pillar-table-wrap")
      );
      tableWrappers.forEach((wrap) => {
        if (wrap.dataset && wrap.dataset.bdCopyAttached === "1") {
          const prev = wrap.previousElementSibling;
          if (prev && prev.classList?.contains("bd-table-tools")) {
            prev.hidden = Boolean(wrap.hidden) || !wrap.querySelector("table tbody tr");
          }
          return;
        }
        if (wrap.closest?.("[hidden]") || wrap.closest?.(".cmdk-backdrop") || wrap.closest?.(".lightbox-backdrop")) return;
        const table = wrap.querySelector("table");
        if (!table || table.classList?.contains("ticker-table")) return;
        if (!table.querySelector("thead")) return;
        const rowCount = table.querySelectorAll("tbody tr").length;
        if (table.id !== "rank-table" && rowCount < 2) return;
        if (wrap.dataset) wrap.dataset.bdCopyAttached = "1";

        const tools = document.createElement("div");
        tools.className = "bd-table-tools";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bd-table-copy";
        btn.setAttribute("aria-label", "Copy table as tab-separated values");
        const span = document.createElement("span");
        span.textContent = "Copy TSV";
        btn.append(makeWsIcon("table"), span);
        btn.addEventListener("click", () => {
          const liveTable = wrap.querySelector("table");
          if (!liveTable) {
            showOsd("No visible rows to copy");
            return;
          }
          const { tsv, rowCount: visibleCount } = serializeTableTsv(liveTable);
          if (!visibleCount || !tsv) {
            showOsd("No visible rows to copy");
            return;
          }
          copyText(tsv).then(
            () => {
              flashButtonState(btn, "table", span, "Copy TSV", `Copied ${visibleCount} rows`, 1600);
              showOsd(`Copied ${visibleCount} rows (TSV) ✓`);
            },
            () => showOsd("Copy unavailable")
          );
        });
        tools.append(btn);
        if (wrap.parentElement && typeof wrap.parentElement.insertBefore === "function") {
          wrap.parentElement.insertBefore(tools, wrap);
        }
      });
    };

    // Collapsible Section Jump Drawer
    let secDrawerToggle = null;
    let secDrawer = null;
    let secDrawerList = null;
    let secDrawerCurrentEl = null;
    let secDrawerCountEl = null;
    let secDrawerTotalEl = null;
    let secDrawerSections = [];
    let secDrawerSignature = "";
    let secDrawerActiveId = "";
    let secObserver = null;

    const setActiveDrawerSection = (id) => {
      if (!secDrawerSections.length) return;
      const idx = secDrawerSections.findIndex((s) => s.id === id);
      const activeIdxSafe = idx >= 0 ? idx : 0;
      const activeSec = secDrawerSections[activeIdxSafe];
      secDrawerActiveId = activeSec.id;
      if (secDrawerCurrentEl) secDrawerCurrentEl.textContent = activeSec.label;
      if (secDrawerCountEl) secDrawerCountEl.textContent = `${activeIdxSafe + 1}/${secDrawerSections.length}`;
      if (secDrawerToggle) {
        secDrawerToggle.setAttribute(
          "aria-label",
          `Page outline: ${activeSec.label} (${activeIdxSafe + 1} of ${secDrawerSections.length})`
        );
        secDrawerToggle.title = `${activeSec.label} (${activeIdxSafe + 1}/${secDrawerSections.length}) · Press o`;
      }
      if (secDrawerList) {
        secDrawerList.querySelectorAll(".sec-drawer-link").forEach((a) => {
          const isMatch = a.dataset?.secId === activeSec.id || a.getAttribute("data-sec-id") === activeSec.id;
          a.classList.toggle("is-active", isMatch);
          if (isMatch) a.setAttribute("aria-current", "location");
          else a.removeAttribute("aria-current");
        });
      }
    };

    const closeSectionDrawer = (restoreFocus = false) => {
      if (!secDrawer || secDrawer.hidden) return;
      secDrawer.hidden = true;
      document.documentElement.classList.remove("sec-drawer-open");
      if (secDrawerToggle) {
        secDrawerToggle.setAttribute("aria-expanded", "false");
        if (restoreFocus && typeof secDrawerToggle.focus === "function") {
          secDrawerToggle.focus();
        }
      }
    };

    const openSectionDrawer = () => {
      if (!secDrawer || secDrawerSections.length < 3) return;
      secDrawer.hidden = false;
      document.documentElement.classList.add("sec-drawer-open");
      if (secDrawerToggle) secDrawerToggle.setAttribute("aria-expanded", "true");
      const activeLink =
        secDrawerList?.querySelector(".sec-drawer-link.is-active") ||
        secDrawerList?.querySelector(".sec-drawer-link");
      if (activeLink && typeof activeLink.focus === "function") {
        activeLink.focus();
        activeLink.scrollIntoView?.({ block: "nearest" });
      }
    };

    const toggleSectionDrawer = () => {
      if (!secDrawer || secDrawerSections.length < 3) return;
      if (secDrawer.hidden) {
        closeVitalsPopover(false);
        openSectionDrawer();
      } else {
        closeSectionDrawer(true);
      }
    };

    const initOrRefreshSectionDrawer = () => {
      const is404 = Boolean(document.querySelector(".error-404-section"));
      const sections = is404 ? [] : collectPageSections();
      if (is404 || sections.length < 3) {
        closeSectionDrawer(false);
        if (secDrawerToggle) secDrawerToggle.hidden = true;
        if (secObserver) {
          secObserver.disconnect();
          secObserver = null;
        }
        secDrawerSections = [];
        secDrawerSignature = "";
        return;
      }
      if (secDrawerToggle) secDrawerToggle.hidden = false;
      const sig = sections.map((s) => `${s.id}:${s.label}`).join("|");
      if (sig === secDrawerSignature && secDrawer) return;
      secDrawerSections = sections;
      secDrawerSignature = sig;

      if (!secDrawerToggle) {
        secDrawerToggle = document.createElement("button");
        secDrawerToggle.type = "button";
        secDrawerToggle.className = "sec-drawer-toggle";
        secDrawerToggle.setAttribute("aria-expanded", "false");
        secDrawerToggle.setAttribute("aria-controls", "bd-section-drawer");
        secDrawerToggle.setAttribute("aria-label", "Toggle page sections outline");
        secDrawerCurrentEl = document.createElement("span");
        secDrawerCurrentEl.className = "sec-drawer-current";
        secDrawerCountEl = document.createElement("span");
        secDrawerCountEl.className = "sec-drawer-count";
        const kbdEl = document.createElement("kbd");
        kbdEl.className = "sec-drawer-kbd";
        kbdEl.setAttribute("aria-hidden", "true");
        kbdEl.textContent = "o";
        secDrawerToggle.append(makeWsIcon("outline"), secDrawerCurrentEl, secDrawerCountEl, kbdEl);
        secDrawerToggle.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleSectionDrawer();
        });

        secDrawer = document.createElement("nav");
        secDrawer.id = "bd-section-drawer";
        secDrawer.className = "sec-drawer";
        secDrawer.setAttribute("aria-label", "On this page");
        secDrawer.hidden = true;

        const head = document.createElement("div");
        head.className = "sec-drawer-head";
        const eye = document.createElement("span");
        eye.className = "sec-drawer-eyebrow";
        eye.textContent = "On this page";
        secDrawerTotalEl = document.createElement("span");
        secDrawerTotalEl.className = "sec-drawer-total";
        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "sec-drawer-close";
        closeBtn.setAttribute("aria-label", "Close page outline");
        closeBtn.textContent = coarsePointer.matches ? "Close" : "Esc";
        closeBtn.addEventListener("click", () => closeSectionDrawer(true));
        head.append(eye, secDrawerTotalEl, closeBtn);

        secDrawerList = document.createElement("ol");
        secDrawerList.className = "sec-drawer-list";
        const footHint = document.createElement("div");
        footHint.className = "sec-drawer-foot";
        footHint.setAttribute("aria-hidden", "true");
        footHint.textContent = "↑↓ / Tab · 1–9 · Enter";
        secDrawer.append(head, secDrawerList, footHint);

        const navbarForDrawer = header?.querySelector(".navbar");
        const wsCtrlForDrawer = navbarForDrawer?.querySelector(".nav-ws-controls");
        const menuBtnForDrawer = navbarForDrawer?.querySelector(".menu-toggle");
        if (navbarForDrawer && typeof navbarForDrawer.insertBefore === "function") {
          if (wsCtrlForDrawer && wsCtrlForDrawer.nextSibling) {
            navbarForDrawer.insertBefore(secDrawerToggle, wsCtrlForDrawer.nextSibling);
          } else if (menuBtnForDrawer) {
            navbarForDrawer.insertBefore(secDrawerToggle, menuBtnForDrawer);
          } else {
            navbarForDrawer.append(secDrawerToggle);
          }
        } else {
          document.body.append(secDrawerToggle);
        }
        document.body.append(secDrawer);

        document.addEventListener("click", (event) => {
          if (!secDrawer || secDrawer.hidden) return;
          if (!secDrawer.contains(event.target) && !secDrawerToggle.contains(event.target)) {
            closeSectionDrawer(false);
          }
        });
      }

      if (secDrawerTotalEl) secDrawerTotalEl.textContent = `${sections.length} sections`;
      if (secDrawerList) {
        secDrawerList.replaceChildren();
        sections.forEach((sec, idx) => {
          const li = document.createElement("li");
          const a = document.createElement("a");
          a.className = "sec-drawer-link";
          a.href = `#${sec.id}`;
          a.setAttribute("data-sec-id", sec.id);
          a.dataset.secId = sec.id;
          const num = document.createElement("span");
          num.className = "sec-drawer-num";
          num.textContent = String(idx + 1).padStart(2, "0");
          const labelSpan = document.createElement("span");
          labelSpan.className = "sec-drawer-label";
          labelSpan.textContent = sec.label;
          a.append(num, labelSpan);
          a.addEventListener("click", (e) => {
            e.preventDefault();
            setActiveDrawerSection(sec.id);
            const target = document.getElementById(sec.id);
            if (target && typeof target.scrollIntoView === "function") {
              const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
              target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
            }
            try {
              if (typeof history !== "undefined" && typeof history.replaceState === "function") {
                history.replaceState(null, "", `#${sec.id}`);
              }
            } catch {
              // Ignore history restrictions.
            }
            if (target && typeof target.focus === "function") {
              const hadTabIndex = target.hasAttribute?.("tabindex");
              if (!hadTabIndex) {
                target.setAttribute("tabindex", "-1");
                target.addEventListener?.("blur", () => target.removeAttribute("tabindex"), { once: true });
              }
              try {
                target.focus({ preventScroll: true });
              } catch {
                target.focus();
              }
            }
            closeSectionDrawer(false);
          });
          li.append(a);
          secDrawerList.append(li);
        });
      }

      const hashId = (location.hash || "").replace(/^#/, "");
      const initialId = sections.some((s) => s.id === hashId)
        ? hashId
        : (secDrawerActiveId && sections.some((s) => s.id === secDrawerActiveId) ? secDrawerActiveId : sections[0].id);
      setActiveDrawerSection(initialId);

      if (secObserver) {
        secObserver.disconnect();
        secObserver = null;
      }
      if (typeof IntersectionObserver === "function") {
        secObserver = new IntersectionObserver(
          (entries) => {
            const y = window.scrollY || 0;
            const ih = window.innerHeight || 0;
            const sh = document.documentElement.scrollHeight || 0;
            if (secDrawerSections.length >= 2 && sh > ih && y + ih >= sh - 24) {
              setActiveDrawerSection(secDrawerSections[secDrawerSections.length - 1].id);
              return;
            }
            const visible = entries
              .filter((e) => e.isIntersecting)
              .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
            if (visible.length) {
              const id = visible[0].target.id;
              if (id && secDrawerSections.some((s) => s.id === id)) {
                setActiveDrawerSection(id);
              }
            }
          },
          { rootMargin: "-18% 0px -68% 0px", threshold: 0 }
        );
        sections.forEach((sec) => {
          if (sec.node) secObserver.observe(sec.node);
        });
      }
    };

    // === Universal Chart Focus-Zoom (D076 — in-place CSS fixed promotion) ===
    const ZOOM_SELECTORS = [
      ".stock-chart-card",
      "#stock-return-anatomy",
      "#stock-expectations",
      ".stock-radar-card",
      ".cmp-radar-card",
      ".cmp-sub-card",
      ".ra-spotlight-card",
      ".ra-scatter-wrap",
      ".exp-spotlight-card",
      ".exp-scatter-wrap",
      ".corr-chart-wrap",
      ".pe-chart-wrap",
      ".sector-pe-chart-wrap",
      "figure.fx-chart",
      ".uw-card",
      ".vm-chart",
      ".tax-drag-figure",
      ".compounding-figure",
      ".break-even-figure",
      ".bt-chart-card",
    ].join(", ");

    let zoomBackdrop = null;
    let zoomBar = null;
    let zoomTitleEl = null;
    let zoomCountEl = null;
    let zoomPrevBtn = null;
    let zoomNextBtn = null;
    let zoomHintEl = null;
    let zoomCloseBtn = null;
    let activeZoomTarget = null;
    let lastZoomOpener = null;

    const isZoomUiSvg = (svg) =>
      Boolean(
        svg.closest?.(
          ".bd-zoom-strip, .bd-zoom-trigger, .bd-anchor-copy, .bd-copy-btn, .bd-table-copy"
        )
      );

    const hasAnalyticalSvg = (el) => {
      const svgs = Array.from(el.querySelectorAll?.("svg") || []);
      return svgs.some((svg) => {
        if (isZoomUiSvg(svg)) return false;
        const vb = svg.getAttribute?.("viewBox");
        if (vb) return true;
        const w = Number(svg.getAttribute?.("width") || 0);
        return Number.isFinite(w) && w > 24;
      });
    };

    const isElementZeroSized = (el) => {
      if (typeof el.getBoundingClientRect !== "function") return false;
      const r = el.getBoundingClientRect();
      return r.width === 0 && r.height === 0;
    };

    const isInsideMatchedZoomTarget = (el, set, boundary) => {
      let cur = el.parentElement;
      while (cur && cur !== boundary && cur !== document.body) {
        if (set.has(cur)) return true;
        cur = cur.parentElement;
      }
      return false;
    };

    const collectZoomTargets = () => {
      const root = document.querySelector("main") || document.body;
      const raw = Array.from(root.querySelectorAll?.(ZOOM_SELECTORS) || []);
      const rawSet = new Set(raw);
      return raw.filter((el) => {
        if (!el || el.hidden || el.hasAttribute?.("hidden")) return false;
        if (
          el.closest?.(
            "[hidden], .sp500-chart-card, .sp500-fs-backdrop, .cmdk-backdrop, .lightbox-backdrop, button"
          )
        ) {
          return false;
        }
        if (isInsideMatchedZoomTarget(el, rawSet, root)) return false;
        if (!hasAnalyticalSvg(el)) return false;
        if (el !== activeZoomTarget && isElementZeroSized(el)) return false;
        return true;
      });
    };

    const readChartTitle = (target) => {
      if (!target) return "Expanded chart";
      const cap = (s) => (s.length > 80 ? `${s.slice(0, 77)}…` : s);
      // 1. Explicit heading inside chart card (never legend <figcaption>)
      const h = target.querySelector?.("h2, h3, h4, .stock-chart-title, .cmp-sub-title");
      if (h) {
        const txt = normalizeInline(readCleanText(h));
        if (txt) return cap(txt);
      }
      // 2. Compare sub-card (pair ticker label with parent section title)
      if (target.classList?.contains("cmp-sub-card")) {
        const headNode = target.querySelector?.(".cmp-sub-head strong, .cmp-sub-head");
        const symTxt = headNode ? normalizeInline(readCleanText(headNode)) : "";
        const secH = target.closest?.("section")?.querySelector?.("h2, h3");
        const secTxt = secH ? normalizeInline(readCleanText(secH)) : "";
        const combined = [symTxt, secTxt].filter(Boolean).join(" · ");
        if (combined) return cap(combined);
      }
      // 3. Explicit aria-label on target element
      const elLabel = normalizeInline(target.getAttribute?.("aria-label") || "");
      if (elLabel) return cap(elLabel);
      // 4. Direct <title> child of analytical SVG (skip nested <g><title> bar tooltips) or SVG aria-label
      const svgs = Array.from(target.querySelectorAll?.("svg") || []);
      for (const svg of svgs) {
        if (isZoomUiSvg(svg)) continue;
        const directTitle = Array.from(svg.children || []).find(
          (c) => String(c.tagName || "").toLowerCase() === "title"
        );
        if (directTitle) {
          const tt = normalizeInline(directTitle.textContent || "");
          if (tt) return cap(tt);
        }
        const al = normalizeInline(svg.getAttribute?.("aria-label") || "");
        if (al) return cap(al);
      }
      // 5. Nearest ancestor section heading
      const sec = target.closest?.("section");
      const secH = sec?.querySelector?.("h2, h3");
      if (secH) {
        const st = normalizeInline(readCleanText(secH));
        if (st) return cap(st);
      }
      // 6. Non-legend figcaption fallback
      const figCap = target.querySelector?.("figcaption");
      if (
        figCap &&
        !figCap.classList?.contains("stock-radar-legend") &&
        !figCap.classList?.contains("cmp-radar-legend")
      ) {
        const ft = normalizeInline(readCleanText(figCap));
        if (ft) return cap(ft);
      }
      return "Expanded chart";
    };

    const emitZoomResize = () => {
      if (typeof window.dispatchEvent !== "function") return;
      const send = () => {
        try {
          window.dispatchEvent(new Event("resize"));
        } catch {
          // Ignore restricted synthetic Event construction in minimal stubs.
        }
      };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(send);
      else send();
    };

    const ensureZoomChrome = () => {
      if (zoomBackdrop && zoomBar) return;
      zoomBackdrop = document.createElement("div");
      zoomBackdrop.className = "bd-zoom-backdrop";
      zoomBackdrop.hidden = true;
      zoomBackdrop.setAttribute("aria-hidden", "true");
      zoomBackdrop.addEventListener("click", () => closeChartZoom(true));

      zoomBar = document.createElement("div");
      zoomBar.className = "bd-zoom-bar";
      zoomBar.setAttribute("role", "region");
      zoomBar.setAttribute("aria-label", "Chart focus-zoom controls");
      zoomBar.hidden = true;

      const left = document.createElement("div");
      left.className = "bd-zoom-bar-left";
      const eye = document.createElement("span");
      eye.className = "bd-zoom-eyebrow";
      eye.textContent = "Focus";
      zoomTitleEl = document.createElement("span");
      zoomTitleEl.id = "bd-zoom-title";
      zoomTitleEl.className = "bd-zoom-title";
      zoomCountEl = document.createElement("span");
      zoomCountEl.className = "bd-zoom-count";
      zoomCountEl.hidden = true;
      left.append(eye, zoomTitleEl, zoomCountEl);

      const right = document.createElement("div");
      right.className = "bd-zoom-bar-right";
      zoomPrevBtn = document.createElement("button");
      zoomPrevBtn.type = "button";
      zoomPrevBtn.className = "bd-zoom-step";
      zoomPrevBtn.setAttribute("aria-label", "Previous chart");
      zoomPrevBtn.title = "Previous chart ([)";
      zoomPrevBtn.textContent = "‹";
      zoomPrevBtn.hidden = true;
      zoomPrevBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        cycleChartZoom(-1, zoomPrevBtn);
      });

      zoomNextBtn = document.createElement("button");
      zoomNextBtn.type = "button";
      zoomNextBtn.className = "bd-zoom-step";
      zoomNextBtn.setAttribute("aria-label", "Next chart");
      zoomNextBtn.title = "Next chart (])";
      zoomNextBtn.textContent = "›";
      zoomNextBtn.hidden = true;
      zoomNextBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        cycleChartZoom(1, zoomNextBtn);
      });

      zoomHintEl = document.createElement("span");
      zoomHintEl.className = "bd-zoom-hint";
      zoomHintEl.setAttribute("aria-hidden", "true");
      zoomHintEl.textContent = "[ ] switch · Esc / z";

      zoomCloseBtn = document.createElement("button");
      zoomCloseBtn.type = "button";
      zoomCloseBtn.className = "bd-zoom-close";
      zoomCloseBtn.setAttribute("aria-label", "Close chart focus-zoom");
      zoomCloseBtn.textContent = "Close ×";
      zoomCloseBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeChartZoom(true);
      });

      right.append(zoomPrevBtn, zoomNextBtn, zoomHintEl, zoomCloseBtn);
      zoomBar.append(left, right);
      document.body.append(zoomBackdrop, zoomBar);
    };

    const syncZoomBarMeta = (target) => {
      if (!zoomBar) return;
      const targets = collectZoomTargets();
      const idx = targets.indexOf(target);
      const multi = targets.length >= 2 && idx >= 0;
      if (zoomTitleEl) zoomTitleEl.textContent = readChartTitle(target);
      if (zoomCountEl) {
        zoomCountEl.hidden = !multi;
        zoomCountEl.textContent = multi ? `${idx + 1}/${targets.length}` : "";
      }
      if (zoomPrevBtn) zoomPrevBtn.hidden = !multi;
      if (zoomNextBtn) zoomNextBtn.hidden = !multi;
      if (zoomHintEl) zoomHintEl.textContent = multi ? "[ ] switch · Esc / z" : "Esc / z";
    };

    const clearZoomTargetAttrs = (target) => {
      if (!target) return;
      target.classList?.remove("bd-zoom-active");
      target.removeAttribute?.("aria-modal");
      const prevRole = target.dataset?.bdZoomPrevRole;
      if (prevRole) target.setAttribute?.("role", prevRole);
      else target.removeAttribute?.("role");
      if (target.dataset && "bdZoomPrevRole" in target.dataset) {
        delete target.dataset.bdZoomPrevRole;
      }
      const prevLabelledby = target.dataset?.bdZoomPrevLabelledby;
      if (prevLabelledby) target.setAttribute?.("aria-labelledby", prevLabelledby);
      else target.removeAttribute?.("aria-labelledby");
      if (target.dataset && "bdZoomPrevLabelledby" in target.dataset) {
        delete target.dataset.bdZoomPrevLabelledby;
      }
    };

    const closeChartZoom = (restoreFocus = true) => {
      if (!activeZoomTarget) return;
      const prevTarget = activeZoomTarget;
      activeZoomTarget = null;
      clearZoomTargetAttrs(prevTarget);
      document.documentElement.classList.remove("bd-zoom-open");
      if (zoomBackdrop) zoomBackdrop.hidden = true;
      if (zoomBar) zoomBar.hidden = true;
      if (
        restoreFocus &&
        lastZoomOpener &&
        lastZoomOpener.isConnected !== false &&
        typeof lastZoomOpener.focus === "function"
      ) {
        try {
          lastZoomOpener.focus({ preventScroll: true });
        } catch {
          lastZoomOpener.focus();
        }
      }
      lastZoomOpener = null;
      emitZoomResize();
    };

    const openChartZoom = (target, openerBtn = null, keepFocusOn = null) => {
      if (!target) return;
      closeVitalsPopover(false);
      ensureZoomChrome();
      closeSectionDrawer(false);
      if (activeZoomTarget && activeZoomTarget !== target) {
        clearZoomTargetAttrs(activeZoomTarget);
      }
      if (openerBtn) lastZoomOpener = openerBtn;
      activeZoomTarget = target;
      if (target.dataset && !("bdZoomPrevRole" in target.dataset)) {
        target.dataset.bdZoomPrevRole = target.getAttribute?.("role") || "";
      }
      if (target.dataset && !("bdZoomPrevLabelledby" in target.dataset)) {
        target.dataset.bdZoomPrevLabelledby = target.getAttribute?.("aria-labelledby") || "";
      }
      target.setAttribute?.("role", "dialog");
      target.setAttribute?.("aria-modal", "true");
      target.setAttribute?.("aria-labelledby", "bd-zoom-title");
      target.classList?.add("bd-zoom-active");
      document.documentElement.classList.add("bd-zoom-open");
      zoomBackdrop.hidden = false;
      zoomBar.hidden = false;
      syncZoomBarMeta(target);
      const focusTarget = keepFocusOn && !keepFocusOn.hidden ? keepFocusOn : zoomCloseBtn;
      if (focusTarget && typeof focusTarget.focus === "function") {
        try {
          focusTarget.focus({ preventScroll: true });
        } catch {
          focusTarget.focus();
        }
      }
      emitZoomResize();
    };

    const cycleChartZoom = (delta, keepFocusBtn = null) => {
      if (!activeZoomTarget) return;
      const targets = collectZoomTargets();
      if (targets.length < 2) return;
      const idx = targets.indexOf(activeZoomTarget);
      const base = idx >= 0 ? idx : 0;
      const next = ((base + delta) % targets.length + targets.length) % targets.length;
      openChartZoom(targets[next], null, keepFocusBtn);
    };

    const triggerNearestChartZoom = () => {
      if (activeZoomTarget) {
        closeChartZoom(true);
        return true;
      }
      const zoomTargets = collectZoomTargets();
      const sp500Cards = Array.from(document.querySelectorAll(".sp500-chart-card")).filter(
        (card) => !card.hidden && !card.hasAttribute?.("hidden") && Boolean(card.querySelector?.(".sp500-expand-btn"))
      );
      const all = [...zoomTargets, ...sp500Cards];
      if (!all.length) return false;

      const active = document.activeElement;
      let chosen = all.find((el) => active && el.contains?.(active)) || null;
      if (!chosen) {
        const hasRects = typeof all[0].getBoundingClientRect === "function";
        if (hasRects) {
          const ih = window.innerHeight || 800;
          const mid = ih / 2;
          let bestVisible = null;
          let bestVisibleDist = Infinity;
          let bestAny = all[0];
          let bestAnyDist = Infinity;
          for (const el of all) {
            const r = el.getBoundingClientRect();
            const center = (r.top + r.bottom) / 2;
            const dist = Math.abs(center - mid);
            if (dist < bestAnyDist) {
              bestAnyDist = dist;
              bestAny = el;
            }
            if (r.bottom > 0 && r.top < ih && dist < bestVisibleDist) {
              bestVisibleDist = dist;
              bestVisible = el;
            }
          }
          chosen = bestVisible || bestAny;
        } else {
          chosen = all[0];
        }
      }

      if (chosen.classList?.contains("sp500-chart-card")) {
        const spBtn = chosen.querySelector?.(".sp500-expand-btn");
        if (spBtn) {
          spBtn.click();
          return true;
        }
      }
      openChartZoom(chosen, active !== document.body ? active : null);
      return true;
    };

    const enhanceChartZoom = () => {
      if (activeZoomTarget && activeZoomTarget.isConnected === false) {
        const key = activeZoomTarget.dataset?.zoomKey;
        const replacement = key
          ? document.querySelector(`[data-zoom-key="${key}"]`)
          : null;
        if (replacement && replacement.isConnected !== false) {
          clearZoomTargetAttrs(activeZoomTarget);
          openChartZoom(replacement, null, zoomCloseBtn);
        } else {
          closeChartZoom(false);
        }
      }
      const targets = collectZoomTargets();
      targets.forEach((target) => {
        const hasStrip = Array.from(target.children || []).some((c) =>
          c.classList?.contains("bd-zoom-strip")
        );
        if (hasStrip) return;
        const title = readChartTitle(target);
        const strip = document.createElement("div");
        strip.className = "bd-zoom-strip";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bd-zoom-trigger";
        btn.setAttribute("aria-label", `Focus-zoom ${title}`);
        const span = document.createElement("span");
        span.textContent = "Zoom";
        const kbd = document.createElement("kbd");
        kbd.className = "bd-zoom-kbd";
        kbd.setAttribute("aria-hidden", "true");
        kbd.textContent = "z";
        btn.append(makeWsIcon("expand"), span, kbd);
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          openChartZoom(target, btn);
        });
        strip.append(btn);
        if (typeof target.prepend === "function") {
          target.prepend(strip);
        } else if (typeof target.insertBefore === "function") {
          target.insertBefore(strip, target.firstChild || null);
        } else {
          target.append(strip);
        }
      });
      if (activeZoomTarget) {
        if (!lastZoomOpener || lastZoomOpener.isConnected === false) {
          lastZoomOpener = activeZoomTarget.querySelector?.(".bd-zoom-trigger") || null;
        }
        syncZoomBarMeta(activeZoomTarget);
      }
    };

    enhanceCopyUtilities();
    initOrRefreshSectionDrawer();
    enhanceChartZoom();
    const refreshEnhancements = () => {
      enhanceCopyUtilities();
      initOrRefreshSectionDrawer();
      enhanceChartZoom();
    };
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(refreshEnhancements);
    }
    if (typeof window.addEventListener === "function") {
      window.addEventListener("load", refreshEnhancements, { once: true });
      window.addEventListener("hashchange", () => {
        if (activeZoomTarget) closeChartZoom(false);
        const hashId = (location.hash || "").replace(/^#/, "");
        if (hashId && secDrawerSections.some((s) => s.id === hashId)) {
          setActiveDrawerSection(hashId);
        }
      });
      let scrollSpyPending = false;
      window.addEventListener(
        "scroll",
        () => {
          if (scrollSpyPending || !secDrawerSections.length) return;
          scrollSpyPending = true;
          const checkBounds = () => {
            scrollSpyPending = false;
            if (!secDrawerSections.length) return;
            const y = window.scrollY || 0;
            const ih = window.innerHeight || 0;
            const sh = document.documentElement.scrollHeight || 0;
            if (secDrawerSections.length >= 2 && sh > ih && y + ih >= sh - 24) {
              setActiveDrawerSection(secDrawerSections[secDrawerSections.length - 1].id);
            } else if (y <= 12) {
              setActiveDrawerSection(secDrawerSections[0].id);
            }
          };
          if (typeof requestAnimationFrame === "function") requestAnimationFrame(checkBounds);
          else checkBounds();
        },
        { passive: true }
      );
    }
    // Re-sync copy buttons & section drawer when async panels (e.g. sector-monitor.html, sp500-drawdown.html) unhide or inject DOM.
    const mainForWatch = document.querySelector("main");
    if (mainForWatch && typeof MutationObserver === "function") {
      const isOwnInjectedNode = (n) =>
        Boolean(
          n &&
            n.nodeType === 1 &&
            (n.classList?.contains("bd-table-tools") ||
              n.classList?.contains("bd-anchor-copy") ||
              n.classList?.contains("stock-copy-bar") ||
              n.classList?.contains("bd-zoom-strip") ||
              n.classList?.contains("bd-zoom-trigger"))
        );
      let refreshPending = false;
      const scheduleRefresh = (mutations) => {
        if (Array.isArray(mutations) && mutations.length) {
          const relevant = mutations.some((m) => {
            if (m.type === "attributes") return true;
            if (m.type === "childList") {
              const touched = [...(m.addedNodes || []), ...(m.removedNodes || [])];
              return touched.some((n) => !isOwnInjectedNode(n));
            }
            return false;
          });
          if (!relevant) return;
        }
        if (refreshPending) return;
        refreshPending = true;
        const run = () => {
          refreshPending = false;
          refreshEnhancements();
        };
        if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
        else setTimeout(run, 0);
      };
      const hiddenObserver = new MutationObserver(scheduleRefresh);
      hiddenObserver.observe(mainForWatch, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["hidden"],
      });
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
      if (
        activeZoomTarget &&
        event.target.closest?.('a[href^="#"]') &&
        activeZoomTarget.contains?.(event.target)
      ) {
        closeChartZoom(false);
        return;
      }
      const trigger = event.target.closest?.(".nav-search-trigger, [data-open-search]");
      if (!trigger) return;
      event.preventDefault();
      openSearch(trigger);
    });

    // === Workspace Header Pill, Cross-Tab Sync & Homepage Morning Strip (Option 2A, D084) ===
    const renderMorningStrip = (state, feed) => {
      if (!onHome) return;
      const overviewEl = document.getElementById("overview");
      if (!overviewEl) return;
      const existing = overviewEl.querySelector(".ws-morning-strip");
      if (
        !state.starred.length ||
        !feed ||
        state.prefs.stripDismissedAsOf === feed.asOf
      ) {
        if (existing && typeof existing.remove === "function") existing.remove();
        return;
      }
      const chs = wsComputeMaterialChanges(feed, state);
      const nextEarn = chs.find((c) => c.kind === "catalyst" && c.badge === "Earnings");
      const strip = existing || document.createElement("aside");
      strip.className = "ws-morning-strip";
      strip.setAttribute("aria-label", "Workspace morning summary");
      strip.replaceChildren();

      const lead = document.createElement("div");
      lead.className = "ws-morning-strip-copy";
      const mark = document.createElement("span");
      mark.className = "ws-morning-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = "◈";
      const strong = document.createElement("strong");
      strong.textContent = "Workspace";
      const summary = document.createElement("span");
      summary.textContent = ` · ${state.starred.length} tracked · ${
        chs.length ? `${chs.length} material change${chs.length === 1 ? "" : "s"}` : "0 changes — quiet today"
      }`;
      lead.append(mark, strong, summary);
      if (nextEarn) {
        const pill = document.createElement("span");
        pill.className = "ws-morning-pill";
        pill.textContent = `${nextEarn.ticker}: ${nextEarn.text}`;
        lead.append(pill);
      }

      const actions = document.createElement("div");
      actions.className = "ws-morning-strip-actions";
      const openA = document.createElement("a");
      openA.className = "ws-morning-open";
      openA.href = resolveSiteUrl("/workspace");
      openA.textContent = "Open Workspace →";
      const dismissBtn = document.createElement("button");
      dismissBtn.type = "button";
      dismissBtn.className = "ws-morning-dismiss";
      dismissBtn.setAttribute("aria-label", "Dismiss Workspace strip for today");
      dismissBtn.textContent = "×";
      dismissBtn.addEventListener("click", () => {
        const cur = wsLoadState();
        cur.prefs.stripDismissedAsOf = feed.asOf || new Date().toISOString().slice(0, 10);
        wsSaveState(cur);
      });
      actions.append(openA, dismissBtn);
      strip.append(lead, actions);

      if (!existing) {
        const gridEl = overviewEl.querySelector(".overview-grid");
        if (gridEl && typeof overviewEl.insertBefore === "function") {
          overviewEl.insertBefore(strip, gridEl);
        } else {
          overviewEl.append(strip);
        }
      }
    };

    const syncWorkspaceChrome = (state) => {
      const st = state || wsLoadState();
      const cnt = st.starred.length;
      wsCountSpan.hidden = cnt === 0;
      wsCountSpan.textContent = cnt > 0 ? String(cnt) : "";
      wsNavLink.classList.toggle("has-stars", cnt > 0);
      wsNavLink.setAttribute("aria-label", cnt > 0 ? `Open Workspace (${cnt} tracked)` : "Open Workspace");
      mobileWsState.textContent = cnt > 0 ? String(cnt) : "Empty";
      // Zero cold fetch when user has 0 starred stocks!
      if (cnt === 0) {
        wsDotSpan.hidden = true;
        renderMorningStrip(st, null);
        return;
      }
      wsLoadFeed().then((feed) => {
        if (!feed) return;
        const latest = wsLoadState();
        const chs = wsComputeMaterialChanges(feed, latest);
        wsDotSpan.hidden = chs.length === 0;
        if (chs.length > 0) {
          wsNavLink.title = `Workspace (${chs.length} material change${chs.length === 1 ? "" : "s"}) — g w`;
        } else {
          wsNavLink.title = "Workspace (quiet today) — g w";
        }
        renderMorningStrip(latest, feed);
      });
    };

    syncWorkspaceChrome(initWsState);
    window.addEventListener("bayesdemon:workspace-change", (ev) => syncWorkspaceChrome(ev.detail));
    window.addEventListener("storage", (ev) => {
      if (ev.key === WS_STORAGE_KEY) {
        const next = wsLoadState();
        wsEmitChange(next);
      } else if (ev.key === STORAGE_KEYS.vitals && !onMacroPage) {
        if (ev.newValue === "hidden") {
          closeVitalsPopover(false);
          if (vitalsBar) vitalsBar.hidden = true;
          syncVitalsVisibleAttr();
        } else {
          mountVitalsBar();
          loadVitalsData();
        }
      }
    });

    // === Omarchy Macro Vitals Ribbon & OmaStats Popover (D086) ===
    const VITALS_CACHE_KEY = "bd-vitals-cache-v1";
    const VITALS_CACHE_TTL_MS = 10 * 60 * 1000;
    let vitalsBar = null;
    const syncVitalsVisibleAttr = () => {
      if (vitalsBar && !vitalsBar.hidden) {
        document.documentElement.dataset.vitalsVisible = "1";
      } else {
        delete document.documentElement.dataset.vitalsVisible;
      }
    };
    let vitalsPopover = null;
    let vitalsActiveBtn = null;
    let vitalsActiveId = "";
    let vitalsData = null; // { macro, index }
    let vitalsLoading = false;
    let vitalsFedWatch = undefined; // undefined=unloaded, null=failed, object=loaded
    let vitalsFedWatchLoading = false;
    const vitalsBtnMap = new Map();

    const safeSessionGet = (key) => {
      try {
        return window.sessionStorage ? window.sessionStorage.getItem(key) : null;
      } catch {
        return null;
      }
    };
    const safeSessionSet = (key, val) => {
      try {
        if (window.sessionStorage) window.sessionStorage.setItem(key, val);
      } catch {
        // Ignore storage quota or private-browsing errors.
      }
    };

    const parseFiniteNum = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const parseIsoUtc = (stamp) => {
      if (typeof stamp !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(stamp)) return null;
      const d = new Date(`${stamp}T00:00:00Z`);
      if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== stamp) return null;
      return d;
    };
    const formatUtcIso = (stamp, opts = {}) => {
      const d = parseIsoUtc(stamp);
      if (!d) return "";
      const fmt = { month: "short", timeZone: "UTC" };
      if (!opts.monthOnly) fmt.day = "numeric";
      if (!opts.noYear) fmt.year = "numeric";
      return d.toLocaleDateString("en-GB", fmt);
    };
    const formatYearMonth = (ym) => {
      if (typeof ym !== "string" || !/^\d{4}-\d{2}$/.test(ym)) return "";
      return formatUtcIso(`${ym}-01`, { monthOnly: true });
    };
    const pageHref = (slug, hash = "") => {
      const base = location.protocol === "file:" ? `${slug}.html` : slug;
      return resolveSiteUrl(`${base}${hash}`);
    };
    const classifyDrawdownScore = (score) => {
      if (score === null || score < 0 || score > 100) return null;
      if (score < 25) return { tone: "good", label: "Very cheap", detail: "A deep drawdown relative to its own history. A strong signal to investigate potential value." };
      if (score < 50) return { tone: "good", label: "May be cheap", detail: "A deeper-than-usual drawdown. The index may offer an opportunity worth a closer look." };
      if (score === 50) return { tone: "neutral", label: "Neutral", detail: "At the midpoint of its historical drawdown range. No cheap or expensive signal." };
      if (score <= 80) return { tone: "neutral", label: "Expensive", detail: "A shallower-than-usual drawdown. The index offers less of a drawdown discount." };
      return { tone: "warn", label: "Very expensive", detail: "Near the high end of its historical drawdown range. Little drawdown discount is available." };
    };
    const vitalsMeaning = (id, val, pct) => {
      if (id === "ism") {
        if (val === null) return "Monthly US factory survey. Above 50 signals expansion; below 50 signals contraction.";
        if (val < 50) return "Below 50 signals shrinking US factory activity.";
        if (val === 50) return "Right at the 50 neutral line between expansion and contraction.";
        return "Above 50 signals expanding US factory activity.";
      }
      if (id === "vix") {
        if (pct === null) return "Implied 30-day S&P 500 volatility priced by options traders.";
        if (pct > 90) return "Top 10% of history: elevated fear and wide expected stock swings.";
        if (pct > 80) return "Elevated fear; market expects large stock swings.";
        if (pct < 20) return "Unusually quiet market with low priced-in fear.";
        return "Calm expected stock market swings.";
      }
      if (id === "fed_rate") {
        if (pct === null) return "Effective overnight interbank rate anchoring the risk-free hurdle.";
        if (pct > 80) return "Restrictive overnight policy rate relative to history.";
        if (pct < 20) return "Accommodative overnight policy rate relative to history.";
        return "Mid-range policy rate anchoring valuation hurdle rates.";
      }
      if (id === "inflation") {
        if (pct === null) return "Year-over-year change in US consumer prices (CPI).";
        if (pct > 80) return "Inflation sits high versus history, pressuring real returns and rates.";
        if (pct < 20) return "Disinflationary backdrop relative to historical CPI readings.";
        return "Moderate year-over-year consumer price growth.";
      }
      if (id === "oil") {
        if (pct === null) return "Global Brent crude oil benchmark in USD per barrel.";
        if (pct > 90) return "Top 10% of history: acute energy cost pressure on margins and CPI.";
        if (pct > 80) return "High crude prices relative to history; watch inflation pass-through.";
        if (pct < 20) return "Historically low energy prices easing input-cost pressure.";
        return "Mid-range crude price relative to long-run history.";
      }
      return "";
    };
    const formatSignedPct = (val, decimals = 2) => {
      if (val === null) return "—";
      const clean = Math.abs(val) < 0.5 * Math.pow(10, -decimals) ? 0 : val;
      return `${clean > 0 ? "+" : ""}${clean.toFixed(decimals)}%`;
    };
    const formatDrawdownPct = (val, decimals = 2) => {
      if (val === null || val > 0) return "—";
      const clean = Math.abs(val) < 0.5 * Math.pow(10, -decimals) ? 0 : val;
      return `${clean.toFixed(decimals)}%`;
    };

    const findMacroMetric = (macro, id) => {
      const list = macro && Array.isArray(macro.metrics) ? macro.metrics : [];
      return list.find((m) => m && m.id === id) || null;
    };

    const buildVitalsItems = (data) => {
      const macro = data && data.macro ? data.macro : null;
      const idx = data && data.index ? data.index : null;
      const perf = idx && idx.performance && typeof idx.performance === "object" && idx.performance.currency === "EUR"
        ? idx.performance
        : null;

      // 1. S&P 500 Drawdown (CSSPX.MI EUR)
      const ddScore = idx ? parseFiniteNum(idx.invquant_dd) : null;
      const ddScoreValid = ddScore !== null && ddScore >= 0 && ddScore <= 100 ? ddScore : null;
      const ddClass = classifyDrawdownScore(ddScoreValid);
      const ddAth = perf ? parseFiniteNum(perf.drawdown_ath_pct) : null;
      const ddAthValid = ddAth !== null && ddAth <= 0 ? ddAth : null;
      const cagr1y = perf ? parseFiniteNum(perf.cagr_1y_pct) : null;
      const cagr5y = perf ? parseFiniteNum(perf.cagr_5y_pct) : null;
      const priceDate = perf ? parseIsoUtc(perf.price_date) : null;
      const analysisDate = idx ? parseIsoUtc(idx.analysis_date) : null;
      const lagDays = priceDate && analysisDate
        ? Math.round((analysisDate.getTime() - priceDate.getTime()) / 86400000)
        : null;
      const isLag = lagDays !== null && lagDays > 3;
      const priceDateFmt = priceDate ? formatUtcIso(perf.price_date) : "";
      const ddDateLabel = priceDateFmt
        ? `${priceDateFmt}${isLag ? " · quote lag" : ""}`
        : (idx && idx.analysis_date ? formatUtcIso(idx.analysis_date) : "");
      const ddShortValue = (ddAthValid !== null || ddScoreValid !== null)
        ? `${ddAthValid !== null ? formatDrawdownPct(ddAthValid, 1) : "—"} (${ddScoreValid !== null ? Math.round(ddScoreValid) : "—"})`
        : "—";

      const spItem = {
        id: "sp500_dd",
        shortLabel: "S&P DD",
        shortValue: ddShortValue,
        tone: ddClass ? ddClass.tone : "neutral",
        title: "S&P 500 Drawdown (CSSPX.MI EUR)",
        dateLabel: ddDateLabel,
        bigValue: ddAthValid !== null ? formatDrawdownPct(ddAthValid, 2) : "—",
        badge: ddClass ? `${ddClass.label} · ${ddScoreValid.toFixed(1)}` : "",
        badgeTone: ddClass ? ddClass.tone : "neutral",
        gaugePct: ddScoreValid,
        gaugeLabelLeft: "0 · Deepest",
        gaugeLabelRight: "100 · Highs",
        gaugeTicks: [25, 80],
        meaning: ddClass
          ? `${ddClass.detail} Score measures drawdown depth vs history, not fundamental value.`
          : "Historical drawdown context unavailable.",
        stats: [
          (() => {
            const athFmt = perf && perf.ath_date ? formatUtcIso(perf.ath_date) : "";
            return athFmt ? ["ATH", athFmt] : null;
          })(),
          cagr1y !== null ? ["1Y CAGR", formatSignedPct(cagr1y, 1)] : null,
          cagr5y !== null ? ["5Y CAGR", formatSignedPct(cagr5y, 1)] : null,
        ].filter(Boolean),
        links: [{ label: "Open S&P 500 Drawdown →", href: pageHref("sp500-drawdown") }],
      };

      // 2. ISM Manufacturing PMI
      const ismM = findMacroMetric(macro, "ism");
      const ismVal = ismM ? parseFiniteNum(ismM.value) : null;
      const ismPctRaw = ismM ? parseFiniteNum(ismM.quantile) : null;
      const ismPct = ismVal !== null && ismPctRaw !== null && ismPctRaw >= 0 && ismPctRaw <= 100 ? ismPctRaw : null;
      const ismAlert = ismVal !== null && ismVal < 50;
      const ismDate = ismM
        ? (formatYearMonth(ismM.reference_period) || formatUtcIso(ismM.date, { monthOnly: true }))
        : "";
      const ismItem = {
        id: "ism",
        shortLabel: "ISM",
        shortValue: ismVal !== null ? ismVal.toFixed(1) : "—",
        tone: ismAlert ? "bad" : "neutral",
        title: "ISM Manufacturing PMI",
        dateLabel: ismDate,
        bigValue: ismVal !== null ? ismVal.toFixed(1) : "—",
        badge: ismAlert
          ? `Below 50 · Contraction${ismPct !== null ? ` · P${ismPct.toFixed(0)}` : ""}`
          : (ismVal !== null ? `${ismVal > 50 ? "Expansion" : "Neutral"}${ismPct !== null ? ` · P${ismPct.toFixed(0)}` : ""}` : ""),
        badgeTone: ismAlert ? "bad" : "neutral",
        gaugePct: ismPct,
        gaugeLabelLeft: "P0",
        gaugeLabelRight: "P100",
        gaugeTicks: [],
        meaning: vitalsMeaning("ism", ismVal, ismPct),
        stats: [],
        links: [{ label: "Open ISM PMI chart →", href: pageHref("macro", "#cycle-ism") }],
      };

      // 3. VIX
      const vixM = findMacroMetric(macro, "vix");
      const vixVal = vixM ? parseFiniteNum(vixM.value) : null;
      const vixPctRaw = vixM ? parseFiniteNum(vixM.quantile) : null;
      const vixPct = vixVal !== null && vixPctRaw !== null && vixPctRaw >= 0 && vixPctRaw <= 100 ? vixPctRaw : null;
      const vixAlert = vixPct !== null && vixPct > 90;
      const vixItem = {
        id: "vix",
        shortLabel: "VIX",
        shortValue: vixVal !== null ? vixVal.toFixed(2) : "—",
        tone: vixAlert ? "bad" : "neutral",
        title: "CBOE Volatility Index (VIX)",
        dateLabel: vixM ? formatUtcIso(vixM.date) : "",
        bigValue: vixVal !== null ? vixVal.toFixed(2) : "—",
        badge: vixAlert
          ? `Top 10% of history · P${vixPct.toFixed(1)}`
          : (vixPct !== null ? `P${vixPct.toFixed(1)} of history` : ""),
        badgeTone: vixAlert ? "bad" : "neutral",
        gaugePct: vixPct,
        gaugeLabelLeft: "P0",
        gaugeLabelRight: "P100",
        gaugeTicks: [90],
        meaning: vitalsMeaning("vix", vixVal, vixPct),
        stats: [],
        links: [{ label: "Open VIX chart →", href: pageHref("macro", "#signal-vix") }],
      };

      // 4. Fed Rate
      const fedM = findMacroMetric(macro, "fed_rate");
      const fedVal = fedM ? parseFiniteNum(fedM.value) : null;
      const fedPctRaw = fedM ? parseFiniteNum(fedM.quantile) : null;
      const fedPct = fedVal !== null && fedPctRaw !== null && fedPctRaw >= 0 && fedPctRaw <= 100 ? fedPctRaw : null;
      const fedItem = {
        id: "fed_rate",
        shortLabel: "FED",
        shortValue: fedVal !== null ? `${fedVal.toFixed(2)}%` : "—",
        tone: "neutral",
        title: "Effective Fed Funds Rate",
        dateLabel: fedM ? formatUtcIso(fedM.date) : "",
        bigValue: fedVal !== null ? `${fedVal.toFixed(2)}%` : "—",
        badge: fedPct !== null ? `P${fedPct.toFixed(1)} of history` : "",
        badgeTone: "neutral",
        gaugePct: fedPct,
        gaugeLabelLeft: "P0",
        gaugeLabelRight: "P100",
        gaugeTicks: [],
        meaning: vitalsMeaning("fed_rate", fedVal, fedPct),
        hasFedWatch: true,
        stats: [],
        links: [
          { label: "Open FedWatch →", href: pageHref("macro", "#fedwatch-macro") },
          { label: "Rates chart →", href: pageHref("macro", "#rates-inflation-macro") },
        ],
      };

      // 5. US Inflation (CPI YoY)
      const cpiM = findMacroMetric(macro, "inflation");
      const cpiVal = cpiM ? parseFiniteNum(cpiM.value) : null;
      const cpiPctRaw = cpiM ? parseFiniteNum(cpiM.quantile) : null;
      const cpiPct = cpiVal !== null && cpiPctRaw !== null && cpiPctRaw >= 0 && cpiPctRaw <= 100 ? cpiPctRaw : null;
      const realFed = fedVal !== null && cpiVal !== null ? fedVal - cpiVal : null;
      const cpiItem = {
        id: "inflation",
        shortLabel: "CPI",
        shortValue: cpiVal !== null ? `${cpiVal.toFixed(2)}%` : "—",
        tone: "neutral",
        title: "US Inflation (CPI YoY)",
        dateLabel: cpiM ? formatUtcIso(cpiM.date, { monthOnly: true }) : "",
        bigValue: cpiVal !== null ? `${cpiVal.toFixed(2)}%` : "—",
        badge: cpiPct !== null ? `P${cpiPct.toFixed(1)} of history` : "",
        badgeTone: "neutral",
        gaugePct: cpiPct,
        gaugeLabelLeft: "P0",
        gaugeLabelRight: "P100",
        gaugeTicks: [],
        meaning: vitalsMeaning("inflation", cpiVal, cpiPct),
        stats: realFed !== null ? [["Implied real Fed rate", formatSignedPct(realFed, 2)]] : [],
        links: [{ label: "Open Rates & Inflation chart →", href: pageHref("macro", "#rates-inflation-macro") }],
      };

      // 6. Brent Oil
      const oilM = findMacroMetric(macro, "oil");
      const oilVal = oilM ? parseFiniteNum(oilM.value) : null;
      const oilPctRaw = oilM ? parseFiniteNum(oilM.quantile) : null;
      const oilPct = oilVal !== null && oilPctRaw !== null && oilPctRaw >= 0 && oilPctRaw <= 100 ? oilPctRaw : null;
      const oilAlert = oilPct !== null && oilPct > 90;
      const oilItem = {
        id: "oil",
        shortLabel: "BRENT",
        shortValue: oilVal !== null ? `$${oilVal.toFixed(2)}` : "—",
        tone: oilAlert ? "bad" : "neutral",
        title: "Brent Crude Oil",
        dateLabel: oilM ? formatUtcIso(oilM.date) : "",
        bigValue: oilVal !== null ? `$${oilVal.toFixed(2)}/bbl` : "—",
        badge: oilAlert
          ? `Top 10% of history · P${oilPct.toFixed(1)}`
          : (oilPct !== null ? `P${oilPct.toFixed(1)} of history` : ""),
        badgeTone: oilAlert ? "bad" : "neutral",
        gaugePct: oilPct,
        gaugeLabelLeft: "P0",
        gaugeLabelRight: "P100",
        gaugeTicks: [90],
        meaning: vitalsMeaning("oil", oilVal, oilPct),
        stats: [],
        links: [{ label: "Open Commodities chart →", href: pageHref("macro", "#commodities-explorer") }],
      };

      return [spItem, ismItem, vixItem, fedItem, cpiItem, oilItem];
    };

    const positionVitalsPopover = () => {
      if (!vitalsPopover || vitalsPopover.hidden || !vitalsActiveBtn) return;
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const btnRect = typeof vitalsActiveBtn.getBoundingClientRect === "function"
        ? vitalsActiveBtn.getBoundingClientRect()
        : { left: 16, right: 120, top: 60, bottom: 88, width: 104, height: 28 };
      const popRect = typeof vitalsPopover.getBoundingClientRect === "function"
        ? vitalsPopover.getBoundingClientRect()
        : { width: 312, height: 220 };
      const popW = popRect.width > 0 ? popRect.width : Math.min(312, vw - 16);
      const popH = popRect.height > 0 ? popRect.height : 220;

      const rawLeft = btnRect.left;
      const left = Math.max(8, Math.min(rawLeft, vw - popW - 8));
      let top = btnRect.bottom + 6;
      if (top + popH > vh - 8 && btnRect.top - popH - 6 >= 8) {
        top = btnRect.top - popH - 6;
      } else if (top + popH > vh - 8) {
        top = Math.max(8, vh - popH - 8);
      }
      vitalsPopover.style.left = `${Math.round(left)}px`;
      vitalsPopover.style.top = `${Math.round(top)}px`;
    };

    closeVitalsPopover = (restoreFocus = false) => {
      if (!vitalsPopover) return;
      const prevBtn = vitalsActiveBtn;
      vitalsPopover.hidden = true;
      vitalsActiveBtn = null;
      vitalsActiveId = "";
      vitalsBtnMap.forEach((btn) => btn.setAttribute("aria-expanded", "false"));
      if (restoreFocus && prevBtn && typeof prevBtn.focus === "function") {
        prevBtn.focus();
      }
    };

    const renderFedWatchRow = (container) => {
      if (!container) return;
      const fw = vitalsFedWatch;
      const nm = fw && fw.next_meeting && typeof fw.next_meeting === "object" ? fw.next_meeting : null;
      const prob = nm ? parseFiniteNum(nm.probability_pct) : null;
      if (!nm || !nm.short_label || !nm.decision_label || prob === null || prob < 0 || prob > 100) {
        container.hidden = true;
        return;
      }
      const label = document.createElement("span");
      label.className = "bd-vp-stat-k";
      label.textContent = `FOMC · ${nm.short_label}`;
      const val = document.createElement("span");
      val.className = "bd-vp-stat-v";
      val.textContent = `${nm.decision_label} (${prob.toFixed(1)}%)`;
      container.replaceChildren(label, val);
      container.hidden = false;
      if (container.parentElement) container.parentElement.hidden = false;
    };

    const ensureFedWatchLoaded = () => {
      if (vitalsFedWatch !== undefined) return;
      if (vitalsFedWatchLoading) return;
      vitalsFedWatchLoading = true;
      fetch(resolveSiteUrl("data/fedwatch.json"), { cache: "no-cache" })
        .then((res) => (res && res.ok ? res.json() : null))
        .catch(() => null)
        .then((json) => {
          vitalsFedWatchLoading = false;
          if (json && typeof json === "object" && json.next_meeting && typeof json.next_meeting === "object") {
            vitalsFedWatch = json;
          } else {
            vitalsFedWatch = undefined;
          }
          if (vitalsPopover && !vitalsPopover.hidden && vitalsActiveId === "fed_rate") {
            const slot = vitalsPopover.querySelector(".bd-vp-fedwatch");
            if (slot) {
              renderFedWatchRow(slot);
              positionVitalsPopover();
            }
          }
        });
    };

    const ensureVitalsPopover = () => {
      if (vitalsPopover) return;
      vitalsPopover = document.createElement("div");
      vitalsPopover.id = "bd-vitals-popover";
      vitalsPopover.className = "bd-vitals-popover";
      vitalsPopover.setAttribute("role", "region");
      vitalsPopover.setAttribute("aria-label", "Macro vital details");
      vitalsPopover.hidden = true;
      document.body.append(vitalsPopover);
    };

    const openVitalsPopover = (item, btn) => {
      ensureVitalsPopover();
      if (!vitalsPopover.hidden && vitalsActiveId === item.id) {
        closeVitalsPopover(false);
        return;
      }
      closeMenu();
      closeSectionDrawer(false);
      vitalsBtnMap.forEach((b) => b.setAttribute("aria-expanded", b === btn ? "true" : "false"));
      vitalsActiveBtn = btn;
      vitalsActiveId = item.id;

      const head = document.createElement("div");
      head.className = "bd-vp-head";
      const titleWrap = document.createElement("div");
      titleWrap.className = "bd-vp-title-wrap";
      const titleEl = document.createElement("strong");
      titleEl.className = "bd-vp-title";
      titleEl.textContent = item.title;
      titleWrap.append(titleEl);
      if (item.dateLabel) {
        const dateEl = document.createElement("span");
        dateEl.className = "bd-vp-date";
        dateEl.textContent = item.dateLabel;
        titleWrap.append(dateEl);
      }
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "bd-vp-close";
      closeBtn.textContent = "×";
      closeBtn.setAttribute("aria-label", "Close macro vital details");
      closeBtn.addEventListener("click", () => closeVitalsPopover(true));
      head.append(titleWrap, closeBtn);

      const metricRow = document.createElement("div");
      metricRow.className = "bd-vp-metric-row";
      const bigEl = document.createElement("span");
      bigEl.className = "bd-vp-value";
      bigEl.textContent = item.bigValue;
      metricRow.append(bigEl);
      if (item.badge) {
        const badgeEl = document.createElement("span");
        badgeEl.className = "bd-vp-badge";
        badgeEl.dataset.tone = item.badgeTone || "neutral";
        badgeEl.textContent = item.badge;
        metricRow.append(badgeEl);
      }

      const nodes = [head, metricRow];

      if (item.gaugePct !== null && item.gaugePct !== undefined) {
        const gaugeWrap = document.createElement("div");
        gaugeWrap.className = "bd-vp-gauge";
        const track = document.createElement("div");
        track.className = "bd-vp-track";
        const fill = document.createElement("div");
        fill.className = "bd-vp-fill";
        fill.dataset.tone = item.badgeTone || "neutral";
        fill.style.width = `${Math.max(0, Math.min(100, item.gaugePct)).toFixed(1)}%`;
        track.append(fill);
        (item.gaugeTicks || []).forEach((tickPct) => {
          const tick = document.createElement("span");
          tick.className = "bd-vp-tick";
          tick.style.left = `${tickPct}%`;
          track.append(tick);
        });
        const pin = document.createElement("span");
        pin.className = "bd-vp-marker";
        pin.dataset.tone = item.badgeTone || "neutral";
        pin.style.left = `${Math.max(0, Math.min(100, item.gaugePct)).toFixed(1)}%`;
        track.append(pin);

        const labels = document.createElement("div");
        labels.className = "bd-vp-scale";
        const lSpan = document.createElement("span");
        lSpan.textContent = item.gaugeLabelLeft || "0";
        const rSpan = document.createElement("span");
        rSpan.textContent = item.gaugeLabelRight || "100";
        labels.append(lSpan, rSpan);
        gaugeWrap.append(track, labels);
        nodes.push(gaugeWrap);
      }

      if ((item.stats && item.stats.length) || item.hasFedWatch) {
        const statsWrap = document.createElement("div");
        statsWrap.className = "bd-vp-stats";
        statsWrap.hidden = !(item.stats && item.stats.length);
        (item.stats || []).forEach(([k, v]) => {
          const row = document.createElement("div");
          row.className = "bd-vp-stat";
          const kEl = document.createElement("span");
          kEl.className = "bd-vp-stat-k";
          kEl.textContent = k;
          const vEl = document.createElement("span");
          vEl.className = "bd-vp-stat-v";
          vEl.textContent = v;
          row.append(kEl, vEl);
          statsWrap.append(row);
        });
        if (item.hasFedWatch) {
          const fwRow = document.createElement("div");
          fwRow.className = "bd-vp-stat bd-vp-fedwatch";
          fwRow.hidden = true;
          statsWrap.append(fwRow);
          if (vitalsFedWatch && vitalsFedWatch !== null) {
            renderFedWatchRow(fwRow);
          } else {
            ensureFedWatchLoaded();
          }
        }
        nodes.push(statsWrap);
      }

      if (item.meaning) {
        const desc = document.createElement("p");
        desc.className = "bd-vp-desc";
        desc.textContent = item.meaning;
        nodes.push(desc);
      }

      if (item.links && item.links.length) {
        const foot = document.createElement("div");
        foot.className = "bd-vp-links";
        item.links.forEach((lnk) => {
          const a = document.createElement("a");
          a.className = "bd-vp-link";
          a.href = lnk.href;
          a.textContent = lnk.label;
          foot.append(a);
        });
        nodes.push(foot);
      }

      vitalsPopover.replaceChildren(...nodes);
      vitalsPopover.hidden = false;
      positionVitalsPopover();
    };

    const isValidMacroPayload = (m) => Boolean(m && typeof m === "object" && Array.isArray(m.metrics) && m.metrics.length > 0);
    const isValidIndexPayload = (x) => Boolean(x && typeof x === "object" && x.schema_version === 1 && x.symbol === "CSSPX.MI");

    const readVitalsCache = () => {
      const raw = safeSessionGet(VITALS_CACHE_KEY);
      if (!raw) return { macro: null, index: null };
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return { macro: null, index: null };
        const now = Date.now();
        const readEntry = (entry, validator) => {
          if (!entry || typeof entry !== "object") return null;
          if (typeof entry.ts !== "number" || entry.ts > now + 60000 || now - entry.ts > VITALS_CACHE_TTL_MS) return null;
          return validator(entry.data) ? entry : null;
        };
        const macroEntry = readEntry(parsed.macro, isValidMacroPayload);
        const indexEntry = readEntry(parsed.index, isValidIndexPayload);
        return {
          macro: macroEntry ? macroEntry.data : null,
          index: indexEntry ? indexEntry.data : null,
          _macroEntry: macroEntry,
          _indexEntry: indexEntry,
        };
      } catch {
        return { macro: null, index: null };
      }
    };

    const writeVitalsCache = (macroEntry, indexEntry) => {
      if (!macroEntry && !indexEntry) return;
      safeSessionSet(VITALS_CACHE_KEY, JSON.stringify({
        macro: macroEntry || null,
        index: indexEntry || null,
      }));
    };

    const renderVitalsBar = (data) => {
      if (!vitalsBar || !data || (!isValidMacroPayload(data.macro) && !isValidIndexPayload(data.index))) {
        if (vitalsBar) vitalsBar.hidden = true;
        syncVitalsVisibleAttr();
        return;
      }
      const listEl = vitalsBar.querySelector(".bd-vitals-list");
      const asofEl = vitalsBar.querySelector(".bd-vitals-asof");
      if (!listEl) return;

      const items = buildVitalsItems(data);
      if (!items.some((it) => it.shortValue !== "—")) {
        vitalsBar.hidden = true;
        syncVitalsVisibleAttr();
        return;
      }
      vitalsBtnMap.clear();
      const buttons = items.map((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bd-vital-btn";
        btn.dataset.vitalId = item.id;
        btn.dataset.tone = item.tone;
        btn.setAttribute("aria-expanded", "false");
        btn.setAttribute("aria-controls", "bd-vitals-popover");
        const dot = document.createElement("span");
        dot.className = "bd-vital-dot";
        dot.setAttribute("aria-hidden", "true");
        const lbl = document.createElement("span");
        lbl.className = "bd-vital-lbl";
        lbl.textContent = item.shortLabel;
        const val = document.createElement("span");
        val.className = "bd-vital-val";
        val.textContent = item.shortValue;
        btn.append(dot, lbl, val);
        btn.addEventListener("click", () => {
          openVitalsPopover(item, btn);
        });
        vitalsBtnMap.set(item.id, btn);
        return btn;
      });
      listEl.replaceChildren(...buttons);

      if (asofEl) {
        const macroAsof = data.macro && parseIsoUtc(data.macro.as_of) ? data.macro.as_of : "";
        const perfEur = data.index && data.index.performance && data.index.performance.currency === "EUR"
          ? data.index.performance
          : null;
        const perfDate = perfEur && parseIsoUtc(perfEur.price_date) ? perfEur.price_date : "";
        const analysisDate = data.index && parseIsoUtc(data.index.analysis_date) ? data.index.analysis_date : "";
        const asofIso = macroAsof || perfDate || analysisDate || "";
        asofEl.textContent = formatUtcIso(asofIso, { noYear: true });
      }
      vitalsBar.hidden = !isVitalsEnabled();
      syncVitalsVisibleAttr();
    };

    const loadVitalsData = () => {
      if (onMacroPage || vitalsLoading) return;
      if (vitalsData && isValidMacroPayload(vitalsData.macro) && isValidIndexPayload(vitalsData.index)) {
        renderVitalsBar(vitalsData);
        return;
      }
      const cached = readVitalsCache();
      let macroEntry = cached._macroEntry || null;
      let indexEntry = cached._indexEntry || null;
      if (macroEntry && indexEntry) {
        vitalsData = { macro: macroEntry.data, index: indexEntry.data };
        renderVitalsBar(vitalsData);
        return;
      }
      if (macroEntry || indexEntry) {
        vitalsData = {
          macro: macroEntry ? macroEntry.data : null,
          index: indexEntry ? indexEntry.data : null,
        };
        renderVitalsBar(vitalsData);
      }
      vitalsLoading = true;
      const fetchJson = (rel) =>
        fetch(resolveSiteUrl(rel), { cache: "no-cache" })
          .then((res) => (res && res.ok ? res.json() : null))
          .catch(() => null);
      const now = Date.now();
      Promise.allSettled([
        macroEntry ? Promise.resolve(macroEntry.data) : fetchJson("data/macro_summary.json"),
        indexEntry ? Promise.resolve(indexEntry.data) : fetchJson("data/index_snapshot.json"),
      ]).then((results) => {
        vitalsLoading = false;
        const rawMacro = results[0].status === "fulfilled" ? results[0].value : null;
        const rawIndex = results[1].status === "fulfilled" ? results[1].value : null;
        const macro = isValidMacroPayload(rawMacro) ? rawMacro : null;
        const index = isValidIndexPayload(rawIndex) ? rawIndex : null;
        if (!macroEntry && macro) macroEntry = { ts: now, data: macro };
        if (!indexEntry && index) indexEntry = { ts: now, data: index };
        if (!macro && !index) {
          if (vitalsBar) vitalsBar.hidden = true;
          syncVitalsVisibleAttr();
          return;
        }
        vitalsData = { macro, index };
        writeVitalsCache(macroEntry, indexEntry);
        renderVitalsBar(vitalsData);
      });
    };

    const mountVitalsBar = () => {
      if (onMacroPage || vitalsBar || !header.parentElement) return;
      vitalsBar = document.createElement("aside");
      vitalsBar.id = "bd-vitals-bar";
      vitalsBar.className = "bd-vitals-bar";
      vitalsBar.setAttribute("aria-label", "Macro vitals");
      vitalsBar.hidden = true;

      const inner = document.createElement("div");
      inner.className = "bd-vitals-inner";

      const list = document.createElement("div");
      list.className = "bd-vitals-list";
      list.addEventListener("scroll", () => {
        if (vitalsPopover && !vitalsPopover.hidden) closeVitalsPopover(false);
      }, { passive: true });

      const meta = document.createElement("div");
      meta.className = "bd-vitals-meta";
      const asof = document.createElement("span");
      asof.className = "bd-vitals-asof";
      const hideBtn = document.createElement("button");
      hideBtn.type = "button";
      hideBtn.className = "bd-vitals-hide";
      hideBtn.textContent = "×";
      hideBtn.title = "Hide macro vitals (v)";
      hideBtn.setAttribute("aria-label", "Hide macro vitals bar");
      hideBtn.addEventListener("click", () => {
        closeVitalsPopover(false);
        safeSet(STORAGE_KEYS.vitals, "hidden");
        if (vitalsBar) vitalsBar.hidden = true;
        syncVitalsVisibleAttr();
        showOsd("Macro vitals: Hidden (press v to restore)", 2200);
      });
      meta.append(asof, hideBtn);

      inner.append(list, meta);
      vitalsBar.append(inner);
      header.parentElement.insertBefore(vitalsBar, header.nextSibling);
    };

    isVitalsEnabled = () => !onMacroPage && safeGet(STORAGE_KEYS.vitals) !== "hidden";

    toggleVitalsBar = () => {
      if (onMacroPage) return;
      mountVitalsBar();
      if (isVitalsEnabled()) {
        closeVitalsPopover(false);
        safeSet(STORAGE_KEYS.vitals, "hidden");
        if (vitalsBar) vitalsBar.hidden = true;
        syncVitalsVisibleAttr();
        showOsd("Macro vitals: Hidden (press v to restore)", 2200);
      } else {
        safeSet(STORAGE_KEYS.vitals, "shown");
        loadVitalsData();
        if (vitalsBar && vitalsData) {
          vitalsBar.hidden = false;
          syncVitalsVisibleAttr();
        }
        showOsd("Macro vitals: Shown", 1600);
      }
    };

    if (!onMacroPage) {
      mountVitalsBar();
      if (isVitalsEnabled()) {
        loadVitalsData();
      }
      document.addEventListener("click", (event) => {
        if (!vitalsPopover || vitalsPopover.hidden) return;
        const t = event.target;
        if (vitalsPopover.contains?.(t)) return;
        if (vitalsActiveBtn && vitalsActiveBtn.contains?.(t)) return;
        if (t && t.closest?.(".bd-vital-btn")) return;
        closeVitalsPopover(false);
      });
      window.addEventListener("scroll", () => {
        if (!vitalsPopover || vitalsPopover.hidden || !vitalsActiveBtn) return;
        const rect = typeof vitalsActiveBtn.getBoundingClientRect === "function"
          ? vitalsActiveBtn.getBoundingClientRect()
          : null;
        if (rect && (rect.bottom < (header.offsetHeight || 56) || rect.top > (window.innerHeight || 800))) {
          closeVitalsPopover(false);
          return;
        }
        positionVitalsPopover();
      }, { passive: true });
      window.addEventListener("resize", () => {
        if (vitalsPopover && !vitalsPopover.hidden) positionVitalsPopover();
      });
    }

    const CHORD_ROUTES = {
      w: "/workspace",
      h: "/#overview",
      r: "/stock-rankings",
      c: "/compare",
      a: "/return-anatomy",
      e: "/expectations",
      n: "/earnings-calendar",
      v: "/market-movers",
      s: "/sector-monitor",
      m: "/macro",
      d: "/sp500-drawdown",
      p: "/power_law",
      i: "/superinvestors",
      t: "/tax-drag-calculator",
      g: "/glossary",
    };
    let chordArmed = false;
    let chordTimer = null;
    const clearChord = () => {
      chordArmed = false;
      delete document.documentElement.dataset.bdChordArmed;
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
          event.stopImmediatePropagation?.();
          closeKeys();
          return;
        }
        if (backdrop && !backdrop.hidden) {
          event.preventDefault();
          event.stopImmediatePropagation?.();
          closeSearch();
          return;
        }
        if (vitalsPopover && !vitalsPopover.hidden) {
          const openGlossary = document.getElementById("glossary-popover");
          if (openGlossary && !openGlossary.hidden) {
            return;
          }
          event.preventDefault();
          event.stopImmediatePropagation?.();
          closeVitalsPopover(true);
          return;
        }
        if (activeZoomTarget) {
          const openGlossary = document.getElementById("glossary-popover");
          if (openGlossary && !openGlossary.hidden) {
            return;
          }
          event.preventDefault();
          event.stopImmediatePropagation?.();
          closeChartZoom(true);
          return;
        }
        if (secDrawer && !secDrawer.hidden) {
          event.preventDefault();
          event.stopImmediatePropagation?.();
          closeSectionDrawer(true);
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

      if (document.querySelector(".sp500-fs-backdrop:not([hidden])")) return;
      if (document.querySelector(".lightbox-backdrop.open")) return;

      if (activeZoomTarget) {
        if (event.key === "Tab") {
          event.preventDefault();
          const sel = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
          const barNodes = zoomBar ? Array.from(zoomBar.querySelectorAll?.(sel) || []) : [];
          const cardNodes = Array.from(activeZoomTarget.querySelectorAll?.(sel) || []);
          const focusable = [...barNodes, ...cardNodes].filter(
            (el) =>
              !el.disabled &&
              !el.hidden &&
              !el.closest?.("[hidden]") &&
              !el.closest?.(".bd-zoom-strip") &&
              (typeof el.getClientRects !== "function" || el.getClientRects().length > 0)
          );
          if (focusable.length) {
            const curIdx = focusable.indexOf(document.activeElement);
            const nextIdx =
              curIdx >= 0
                ? (curIdx + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length
                : event.shiftKey
                  ? focusable.length - 1
                  : 0;
            focusable[nextIdx].focus();
          }
          return;
        }
        if (event.key === "z") {
          event.preventDefault();
          closeChartZoom(true);
          return;
        }
        if (event.key === "[") {
          event.preventDefault();
          cycleChartZoom(-1);
          return;
        }
        if (event.key === "]") {
          event.preventDefault();
          cycleChartZoom(1);
          return;
        }
        if (event.key === "?") {
          event.preventDefault();
          openKeys(document.activeElement);
          return;
        }
        if (event.key === "o" || event.key === "t" || event.key === "d" || event.key === "f" || event.key === "g" || event.key === "/" || event.key === ">") {
          return;
        }
        return;
      }

      if (secDrawer && !secDrawer.hidden) {
        const links = Array.from(secDrawerList?.querySelectorAll(".sec-drawer-link") || []);
        const moveFocus = (nextIdx) => {
          if (!links.length) return;
          const wrapped = ((nextIdx % links.length) + links.length) % links.length;
          links[wrapped].focus();
          links[wrapped].scrollIntoView?.({ block: "nearest" });
        };
        const curIdx = links.indexOf(document.activeElement);
        const activeIdxNow = links.findIndex((a) => a.classList.contains("is-active"));
        const baseIdx = curIdx >= 0 ? curIdx : (activeIdxNow >= 0 ? activeIdxNow : 0);

        if (event.key === "Tab") {
          event.preventDefault();
          moveFocus(curIdx >= 0 ? curIdx + (event.shiftKey ? -1 : 1) : (event.shiftKey ? links.length - 1 : baseIdx));
          return;
        }
        if (event.key === "ArrowDown" || event.key === "j") {
          event.preventDefault();
          moveFocus(baseIdx + 1);
          return;
        }
        if (event.key === "ArrowUp" || event.key === "k") {
          event.preventDefault();
          moveFocus(baseIdx - 1);
          return;
        }
        if (event.key === "Home") {
          event.preventDefault();
          moveFocus(0);
          return;
        }
        if (event.key === "End") {
          event.preventDefault();
          moveFocus(links.length - 1);
          return;
        }
        if (event.key === " " && curIdx >= 0) {
          event.preventDefault();
          event.stopImmediatePropagation?.();
          links[curIdx].click();
          return;
        }
        if (event.key === "o") {
          event.preventDefault();
          event.stopImmediatePropagation?.();
          closeSectionDrawer(true);
          return;
        }
        if (/^[0-9]$/.test(event.key)) {
          const numIdx = event.key === "0" ? 9 : Number(event.key) - 1;
          if (numIdx >= 0 && numIdx < links.length) {
            event.preventDefault();
            event.stopImmediatePropagation?.();
            links[numIdx].click();
          }
          return;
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
        event.preventDefault();
        event.stopImmediatePropagation?.();
        if (Object.prototype.hasOwnProperty.call(CHORD_ROUTES, lower)) {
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
      } else if (key === "o") {
        if (secDrawer && secDrawerSections.length >= 3) {
          event.preventDefault();
          toggleSectionDrawer();
        }
      } else if (key === "z") {
        if (triggerNearestChartZoom()) {
          event.preventDefault();
        }
      } else if (key === "t") {
        event.preventDefault();
        cycleTheme();
      } else if (key === "d") {
        event.preventDefault();
        toggleDensity();
      } else if (key === "f") {
        if (window.innerWidth >= 1280) {
          event.preventDefault();
          toggleWide();
        }
      } else if (key === "v" && !onMacroPage) {
        event.preventDefault();
        toggleVitalsBar();
      } else if (key === "s" && !document.body.classList?.contains("workspace-page")) {
        const stockSym = document.body.getAttribute("data-stock-symbol") || "";
        const baseSym = wsNormTicker(stockSym);
        if (baseSym) {
          event.preventDefault();
          const res = wsToggleStar(baseSym);
          showOsd(res.starred ? `★ ${baseSym} added to Workspace` : `☆ ${baseSym} removed from Workspace`);
        }
      } else if (key === "[" && stockCycleState) {
        event.preventDefault();
        window.location.assign(stockCycleState.prevHref);
      } else if (key === "]" && stockCycleState) {
        event.preventDefault();
        window.location.assign(stockCycleState.nextHref);
      } else if (key === "g") {
        chordArmed = true;
        document.documentElement.dataset.bdChordArmed = "1";
        showOsd("g …", 1200);
        if (chordTimer) clearTimeout(chordTimer);
        chordTimer = setTimeout(clearChord, 1200);
      }
    });
  });
})();
