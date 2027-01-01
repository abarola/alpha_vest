(function () {
  "use strict";

  const PAGE_LABELS = {
    "/stock-rankings": "Stock Rankings",
    "/market-movers": "Market Movers",
    "/superinvestors": "Superinvestors 13F",
    "/earnings-calendar": "Earnings Calendar",
    "/power_law": "Clenow 12–1",
    "/return-anatomy": "Return Anatomy",
    "/expectations": "Market Expectations",
  };

  function getPageLabel() {
    const raw = (location.pathname || "/").replace(/\.html$/i, "").replace(/\/+$/, "") || "/";
    return PAGE_LABELS[raw] || document.title.split("|")[0].trim() || "Screener";
  }

  function extractTickerFromHref(href, fallbackText, normFn) {
    if (typeof href === "string") {
      const mStock = href.match(/\/stocks\/([A-Za-z0-9._-]+?)(?:-(?:US|MI))?(?:\.html)?(?:[?#]|$)/i);
      if (mStock) return normFn(mStock[1]);
      const mDetail = href.match(/[?&]symbol=([^&#]+)/i);
      if (mDetail) {
        try {
          const decoded = decodeURIComponent(mDetail[1]).split(":")[0];
          return normFn(decoded);
        } catch (_err) {
          return normFn(mDetail[1].split(":")[0]);
        }
      }
    }
    return normFn(String(fallbackText || "").trim());
  }

  function isSafeStockHref(href) {
    if (typeof href !== "string") return false;
    const h = href.trim();
    return (
      /^\/stocks\/[A-Za-z0-9._-]+(?:\.html)?(?:[?#].*)?$/i.test(h) ||
      /^\/stock-details(?:\.html)?\?symbol=[A-Za-z0-9._:%-]+(?:&.*)?$/i.test(h)
    );
  }

  function initScreenerNav() {
    const ws = window.BayesDemonWorkspace;
    if (!ws || document.body.classList?.contains("workspace-page")) return;
    const main = document.querySelector("main") || document.body;
    const pageLabel = getPageLabel();

    let isMutating = false;
    let enhanceTimer = null;
    let activeRow = null;
    let comparePicks = [];
    let dockEl = null;
    let obs = null;

    const showOsd = (msg) => {
      if (typeof ws.showOsd === "function") ws.showOsd(msg);
    };

    const syncStarButton = (btn, ticker) => {
      const on = ws.isStarred(ticker);
      const pressed = String(on);
      const glyph = on ? "★" : "☆";
      const label = on ? `Remove ${ticker} from Workspace` : `Star ${ticker} to Workspace`;
      const title = on ? `Remove ${ticker} from Workspace (s)` : `Star ${ticker} to Workspace (s)`;
      if (btn.getAttribute("aria-pressed") !== pressed) {
        btn.setAttribute("aria-pressed", pressed);
      }
      if (btn.classList.contains("is-starred") !== on) {
        btn.classList.toggle("is-starred", on);
      }
      if (btn.textContent !== glyph) {
        btn.textContent = glyph;
      }
      if (btn.getAttribute("aria-label") !== label) {
        btn.setAttribute("aria-label", label);
      }
      if (btn.title !== title) {
        btn.title = title;
      }
    };

    const syncAllStars = () => {
      if (obs) obs.disconnect();
      try {
        main.querySelectorAll?.(".bd-row-star[data-star-ticker]").forEach((btn) => {
          const t = btn.getAttribute("data-star-ticker") || "";
          if (t) syncStarButton(btn, t);
        });
      } finally {
        if (obs) {
          obs.takeRecords?.();
          obs.observe(main, { childList: true, subtree: true });
        }
      }
    };

    const syncCompareRows = () => {
      const set = new Set(comparePicks);
      main.querySelectorAll?.("[data-bd-screener-ticker]").forEach((row) => {
        const t = row.getAttribute("data-bd-screener-ticker") || "";
        row.classList.toggle("bd-row-compare-picked", set.has(t));
      });
    };

    const ensureDock = () => {
      if (dockEl) return dockEl;
      dockEl = document.createElement("aside");
      dockEl.className = "bd-compare-dock";
      dockEl.setAttribute("role", "region");
      dockEl.setAttribute("aria-label", "Quick compare selection");
      dockEl.hidden = true;
      document.body.append(dockEl);
      return dockEl;
    };

    const renderDock = () => {
      if (!comparePicks.length) {
        if (dockEl) {
          dockEl.hidden = true;
          dockEl.replaceChildren();
        }
        syncCompareRows();
        return;
      }
      const dock = ensureDock();
      dock.replaceChildren();

      const label = document.createElement("span");
      label.className = "bd-compare-dock-label";
      if (comparePicks.length === 1) {
        label.textContent = `Compare: ${comparePicks[0]} vs … · press x on 2nd row`;
      } else {
        label.textContent = `Compare: ${comparePicks[0]} vs ${comparePicks[1]}`;
      }
      dock.append(label);

      if (comparePicks.length === 2) {
        const go = document.createElement("a");
        go.className = "bd-compare-dock-go";
        go.href = `/compare?a=${encodeURIComponent(comparePicks[0])}&b=${encodeURIComponent(comparePicks[1])}`;
        go.textContent = "Compare (c) →";
        dock.append(go);
      }

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "bd-compare-dock-clear";
      clearBtn.setAttribute("aria-label", "Clear compare selection");
      clearBtn.textContent = "Clear";
      clearBtn.addEventListener("click", () => {
        comparePicks = [];
        renderDock();
      });
      dock.append(clearBtn);

      dock.hidden = false;
      syncCompareRows();
    };

    const toggleComparePick = (ticker) => {
      const t = ws.normTicker(ticker);
      if (!t) return;
      const idx = comparePicks.indexOf(t);
      if (idx >= 0) {
        comparePicks.splice(idx, 1);
        showOsd(`Removed ${t} from compare`);
      } else {
        if (comparePicks.length >= 2) comparePicks.shift();
        comparePicks.push(t);
        showOsd(
          comparePicks.length === 2
            ? `Ready: ${comparePicks[0]} vs ${comparePicks[1]} — press c`
            : `Compare pick 1/2: ${t} — press x on 2nd row`
        );
      }
      renderDock();
    };

    const shouldSkipNode = (node) => {
      if (!node || !node.closest) return false;
      if (node.closest(".ssr-snapshot")) return true;
      if (node.closest("#stock-directory-links")) return true;
      if (node.closest(".ws-table")) return true;
      if (node.closest(".bd-compare-dock")) return true;
      if (node.closest(".pl-bt-table")) return true;
      return false;
    };

    const enhanceRows = () => {
      if (isMutating) return;
      isMutating = true;
      if (obs) obs.disconnect();
      try {
        const candidates = main.querySelectorAll?.(
          "table tbody tr, li.market-movers-row, article.ec-card"
        );
        if (!candidates) return;
        candidates.forEach((row) => {
          if (shouldSkipNode(row)) return;
          const anchor = row.querySelector?.('a[href*="/stocks/"], a[href*="stock-details?symbol="]');
          if (!anchor) return;
          const href = anchor.getAttribute("href") || "";
          if (!isSafeStockHref(href)) return;
          const ticker = extractTickerFromHref(href, anchor.textContent, ws.normTicker);
          if (!ticker) return;

          if (row.getAttribute("data-bd-screener-ticker") !== ticker) {
            row.setAttribute("data-bd-screener-ticker", ticker);
          }
          if (row.getAttribute("data-bd-screener-href") !== href) {
            row.setAttribute("data-bd-screener-href", href);
          }

          const existingBtn = row.querySelector?.(".bd-row-star");
          if (existingBtn) {
            if (existingBtn.getAttribute("data-star-ticker") !== ticker) {
              existingBtn.setAttribute("data-star-ticker", ticker);
            }
            syncStarButton(existingBtn, ticker);
            return;
          }

          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "bd-row-star";
          btn.setAttribute("data-star-ticker", ticker);
          syncStarButton(btn, ticker);
          btn.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            const curTicker = btn.getAttribute("data-star-ticker") || ticker;
            const res = ws.toggleStar(curTicker);
            syncAllStars();
            showOsd(
              res.starred
                ? `★ ${curTicker} added to Workspace`
                : `☆ ${curTicker} removed from Workspace`
            );
          });
          if (anchor.parentNode && typeof anchor.parentNode.insertBefore === "function") {
            anchor.parentNode.insertBefore(btn, anchor);
          }
        });
        syncCompareRows();
      } finally {
        if (obs) {
          obs.takeRecords?.();
          obs.observe(main, { childList: true, subtree: true });
        }
        isMutating = false;
      }
    };

    const scheduleEnhance = () => {
      if (isMutating || enhanceTimer !== null) return;
      enhanceTimer = setTimeout(() => {
        enhanceTimer = null;
        enhanceRows();
      }, 0);
    };

    const getVisibleRows = () => {
      const all = Array.from(main.querySelectorAll?.("[data-bd-screener-ticker]") || []);
      return all.filter((row) => {
        if (row.hidden || row.hasAttribute?.("hidden")) return false;
        if (row.closest?.("[hidden]")) return false;
        if (typeof row.getClientRects === "function" && row.getClientRects().length === 0) {
          return false;
        }
        return true;
      });
    };

    const saveVisibleQueue = (visibleRows) => {
      if (typeof ws.saveStockQueue !== "function") return;
      const rows = visibleRows || getVisibleRows();
      const items = [];
      const seen = new Set();
      rows.forEach((r) => {
        const t = r.getAttribute("data-bd-screener-ticker") || "";
        const href = r.getAttribute("data-bd-screener-href") || "";
        if (!t || !isSafeStockHref(href) || seen.has(t)) return;
        seen.add(t);
        items.push({ t, href });
      });
      if (items.length >= 2) {
        ws.saveStockQueue(pageLabel, items, (location.pathname || "/") + (location.search || ""));
      }
    };

    const setCursorRow = (row) => {
      if (activeRow && activeRow !== row) {
        activeRow.classList.remove("bd-row-cursor");
      }
      activeRow = row || null;
      if (activeRow) {
        activeRow.classList.add("bd-row-cursor");
        activeRow.scrollIntoView?.({ block: "nearest" });
      }
    };

    // Capture active queue on stock link click
    main.addEventListener("click", (ev) => {
      const link = ev.target?.closest?.('a[href*="/stocks/"], a[href*="stock-details?symbol="]');
      if (!link) return;
      const row = link.closest?.("[data-bd-screener-ticker]");
      if (!row || shouldSkipNode(row)) return;
      saveVisibleQueue();
    });

    // Keyboard compositor bindings on screeners
    document.addEventListener("keydown", (ev) => {
      if (ev.defaultPrevented) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (typeof ws.isUiBusy === "function" && ws.isUiBusy()) return;

      const target = ev.target;
      const tag = (target?.tagName || "").toUpperCase();
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      const key = ev.key;
      if (key === "Escape") {
        if (comparePicks.length > 0) {
          comparePicks = [];
          renderDock();
          showOsd("Compare selection cleared");
          return;
        }
        if (activeRow) {
          setCursorRow(null);
        }
        return;
      }

      if (key === "c") {
        if (comparePicks.length === 2) {
          ev.preventDefault();
          window.location.assign(
            `/compare?a=${encodeURIComponent(comparePicks[0])}&b=${encodeURIComponent(comparePicks[1])}`
          );
        }
        return;
      }

      if (key !== "j" && key !== "k" && key !== "s" && key !== "x" && key !== "Enter") {
        return;
      }

      const visible = getVisibleRows();
      if (!visible.length) return;

      if (key === "j" || key === "k") {
        ev.preventDefault();
        const curIdx = activeRow ? visible.indexOf(activeRow) : -1;
        let nextIdx;
        if (curIdx < 0) {
          nextIdx = key === "j" ? 0 : visible.length - 1;
        } else {
          nextIdx = key === "j"
            ? Math.min(visible.length - 1, curIdx + 1)
            : Math.max(0, curIdx - 1);
        }
        setCursorRow(visible[nextIdx]);
        return;
      }

      if (!activeRow || !visible.includes(activeRow)) return;
      const ticker = activeRow.getAttribute("data-bd-screener-ticker") || "";
      if (!ticker) return;

      if (key === "s") {
        ev.preventDefault();
        const res = ws.toggleStar(ticker);
        syncAllStars();
        showOsd(
          res.starred ? `★ ${ticker} added to Workspace` : `☆ ${ticker} removed from Workspace`
        );
      } else if (key === "x") {
        ev.preventDefault();
        toggleComparePick(ticker);
      } else if (key === "Enter") {
        const ae = document.activeElement;
        const aeTag = (ae?.tagName || "").toUpperCase();
        if (ae && ae !== document.body && (aeTag === "A" || aeTag === "BUTTON" || aeTag === "INPUT" || aeTag === "SELECT" || aeTag === "SUMMARY" || aeTag === "TR")) {
          return;
        }
        const href = activeRow.getAttribute("data-bd-screener-href") || "";
        if (!isSafeStockHref(href)) return;
        ev.preventDefault();
        saveVisibleQueue(visible);
        window.location.assign(href);
      }
    });

    window.addEventListener("bayesdemon:workspace-change", syncAllStars);

    enhanceRows();
    if (typeof MutationObserver === "function") {
      obs = new MutationObserver((records) => {
        const hasExternal = Array.isArray(records)
          ? records.some((rec) => {
              const changed = [
                ...Array.from(rec.addedNodes || []),
                ...Array.from(rec.removedNodes || []),
              ];
              return changed.some(
                (n) => !(n && n.nodeType === 1 && n.classList?.contains("bd-row-star"))
              );
            })
          : true;
        if (hasExternal) scheduleEnhance();
      });
      obs.observe(main, { childList: true, subtree: true });
    }
  }

  let booted = false;
  function boot() {
    if (booted) return;
    if (!window.BayesDemonWorkspace) {
      if (document.readyState !== "complete") {
        document.addEventListener("DOMContentLoaded", boot, { once: true });
      } else {
        setTimeout(boot, 0);
      }
      return;
    }
    booted = true;
    initScreenerNav();
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { initScreenerNav, extractTickerFromHref, isSafeStockHref };
  } else {
    boot();
  }
})();
