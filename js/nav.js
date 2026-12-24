// Progressive enhancement for the canonical shared site header.
document.addEventListener("DOMContentLoaded", () => {
  const header = document.querySelector(".main-header");
  const menuBtn = header?.querySelector(".menu-toggle");
  const nav = document.getElementById("primary-nav");
  if (!header || !menuBtn || !nav) return;

  const siteIndex = new URL(header.querySelector(".brand a").href);
  const pathKey = (url) => url.pathname.replace(/(index)?[.]html$/, "");
  const onHome = pathKey(location) === pathKey(siteIndex);

  const mobile = window.matchMedia("(max-width: 768px)");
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
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const openDropdown = toggles.find((button) => button.getAttribute("aria-expanded") === "true");
    if (openDropdown) {
      closeDropdowns();
      openDropdown.focus();
    } else if (nav.classList.contains("open")) {
      closeMenu();
      menuBtn.focus();
    }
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

  // Global ⌘K / Ctrl+K / '/' command-palette search modal (lazy-loads data/search_index.json once).
  const siteRootUrl = new URL("./", siteIndex);
  let searchDataPromise = null;
  let searchItems = null;
  let backdrop = null;
  let searchInput = null;
  let listEl = null;
  let lastTrigger = null;
  let activeIdx = 0;
  let visibleMatches = [];

  const isTypingElement = (el) => {
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  };

  const resolveSiteUrl = (relPath) => new URL(relPath, siteRootUrl).href;

  function loadSearchIndex() {
    if (!searchDataPromise) {
      searchDataPromise = fetch(resolveSiteUrl("data/search_index.json"), { cache: "no-cache" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data || typeof data !== "object") return [];
          const items = [];
          for (const s of data.stocks || []) {
            items.push({
              kind: "Stock",
              label: s.t,
              sub: [s.n, s.s].filter(Boolean).join(" · "),
              href: resolveSiteUrl(s.u),
              ticker: String(s.t || "").toUpperCase(),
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
          searchItems = items;
          return items;
        })
        .catch(() => []);
    }
    return searchDataPromise;
  }

  function rankMatches(query) {
    const items = searchItems || [];
    const q = query.trim().toLowerCase();
    const qUpper = q.toUpperCase();
    if (!q) {
      return [
        ...items.filter((i) => i.kind === "Tool").slice(0, 6),
        ...items.filter((i) => i.kind === "Sector").slice(0, 3),
        ...items.filter((i) => i.kind === "Stock" && ["AAPL", "MSFT", "GOOGL"].includes(i.ticker)),
      ];
    }
    const scored = [];
    for (const item of items) {
      let score = 0;
      if (item.ticker && item.ticker === qUpper) score = 1000;
      else if (item.ticker && item.ticker.startsWith(qUpper)) score = 700 - item.ticker.length;
      else if (item.label.toLowerCase().startsWith(q)) score = 500;
      else if (item.search.includes(q)) score = 200;
      if (score > 0) {
        if (item.kind === "Tool") score += 25;
        else if (item.kind === "Sector") score += 15;
        else if (item.kind === "VC") score += 10;
        scored.push({ item, score });
      }
    }
    scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
    return scored.slice(0, 12).map((s) => s.item);
  }

  function renderResults() {
    if (!listEl || !searchInput) return;
    visibleMatches = rankMatches(searchInput.value);
    activeIdx = Math.min(activeIdx, Math.max(0, visibleMatches.length - 1));
    listEl.replaceChildren();
    if (!searchItems) {
      const loading = document.createElement("li");
      loading.className = "cmdk-empty";
      loading.textContent = "Loading search index…";
      listEl.append(loading);
      return;
    }
    if (!visibleMatches.length) {
      const empty = document.createElement("li");
      empty.className = "cmdk-empty";
      empty.textContent = `No matches for “${searchInput.value.trim()}”.`;
      listEl.append(empty);
      return;
    }
    visibleMatches.forEach((item, idx) => {
      const li = document.createElement("li");
      li.role = "option";
      li.id = `cmdk-opt-${idx}`;
      li.setAttribute("aria-selected", String(idx === activeIdx));
      const a = document.createElement("a");
      a.className = "cmdk-item";
      a.href = item.href;
      if (idx === activeIdx) a.classList.add("is-active");

      const copy = document.createElement("span");
      copy.className = "cmdk-item-copy";
      const title = document.createElement("strong");
      title.textContent = item.label;
      copy.append(title);
      if (item.sub) {
        const sub = document.createElement("small");
        sub.textContent = item.sub;
        copy.append(sub);
      }
      const badge = document.createElement("span");
      badge.className = `cmdk-badge cmdk-badge--${item.kind.toLowerCase()}`;
      badge.textContent = item.kind;
      a.append(copy, badge);
      a.addEventListener("mouseenter", () => {
        activeIdx = idx;
        updateActiveHighlight();
      });
      li.append(a);
      listEl.append(li);
    });
  }

  function updateActiveHighlight() {
    if (!listEl) return;
    listEl.querySelectorAll("[role='option']").forEach((opt, idx) => {
      const active = idx === activeIdx;
      opt.setAttribute("aria-selected", String(active));
      opt.querySelector(".cmdk-item")?.classList.toggle("is-active", active);
      if (active) opt.scrollIntoView({ block: "nearest" });
    });
  }

  function ensureDialog() {
    if (backdrop) return;
    backdrop = document.createElement("div");
    backdrop.className = "cmdk-backdrop";
    backdrop.hidden = true;
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-label", "Quick search");

    const dialog = document.createElement("div");
    dialog.className = "cmdk-dialog";

    const bar = document.createElement("div");
    bar.className = "cmdk-bar";
    searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.className = "cmdk-input";
    searchInput.placeholder = "Search tickers, companies, sectors, VC funds, or tools…";
    searchInput.setAttribute("aria-label", "Search BayesDemon");
    searchInput.setAttribute("aria-controls", "cmdk-results");
    searchInput.autocomplete = "off";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "cmdk-close";
    closeBtn.textContent = "Esc";
    closeBtn.setAttribute("aria-label", "Close search");
    closeBtn.addEventListener("click", closeSearch);
    bar.append(searchInput, closeBtn);

    listEl = document.createElement("ul");
    listEl.id = "cmdk-results";
    listEl.className = "cmdk-list";
    listEl.setAttribute("role", "listbox");

    const hint = document.createElement("div");
    hint.className = "cmdk-hint";
    hint.textContent = "↑↓ navigate · Enter open · Esc close";

    dialog.append(bar, listEl, hint);
    backdrop.append(dialog);
    document.body.append(backdrop);

    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeSearch();
    });
    searchInput.addEventListener("input", () => {
      activeIdx = 0;
      renderResults();
    });
    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (visibleMatches.length) {
          activeIdx = (activeIdx + 1) % visibleMatches.length;
          updateActiveHighlight();
        }
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (visibleMatches.length) {
          activeIdx = (activeIdx - 1 + visibleMatches.length) % visibleMatches.length;
          updateActiveHighlight();
        }
      } else if (event.key === "Enter") {
        if (visibleMatches[activeIdx]) {
          event.preventDefault();
          window.location.assign(visibleMatches[activeIdx].href);
        }
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeSearch();
      }
    });
  }

  function openSearch(trigger) {
    lastTrigger = trigger || document.activeElement;
    closeMenu();
    ensureDialog();
    backdrop.hidden = false;
    searchInput.value = "";
    activeIdx = 0;
    renderResults();
    searchInput.focus();
    loadSearchIndex().then(() => {
      if (!backdrop.hidden) renderResults();
    });
  }

  function closeSearch() {
    if (!backdrop || backdrop.hidden) return;
    backdrop.hidden = true;
    if (lastTrigger && typeof lastTrigger.focus === "function") {
      lastTrigger.focus();
    }
  }

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest?.(".nav-search-trigger, [data-open-search]");
    if (!trigger) return;
    event.preventDefault();
    openSearch(trigger);
  });

  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (backdrop && !backdrop.hidden) closeSearch();
      else openSearch(document.activeElement);
      return;
    }
    if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTypingElement(document.activeElement)) {
      if (!backdrop || backdrop.hidden) {
        event.preventDefault();
        openSearch(document.activeElement);
      }
    }
  });
});
