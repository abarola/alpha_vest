// BayesDemon Workspace (Omarchy Wave 5, D084)
// Zero innerHTML/outerHTML/eval. All personal state stays strictly in browser localStorage.
(() => {
  const ready = (fn) => {
    if (!window.BayesDemonWorkspace && document.readyState !== "complete") {
      document.addEventListener("DOMContentLoaded", fn, { once: true });
    } else {
      fn();
    }
  };

  ready(async () => {
    const ws = window.BayesDemonWorkspace;
    if (!ws || !document.body.classList?.contains("workspace-page")) return;

    const el = (id) => document.getElementById(id);
    const h = (tag, attrs = {}, ...children) => {
      const node = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v === true) node.setAttribute(k, "");
        else node.setAttribute(k, String(v));
      }
      for (const ch of children) {
        if (ch === null || ch === undefined || ch === false) continue;
        node.append(ch.nodeType ? ch : document.createTextNode(String(ch)));
      }
      return node;
    };

    const metaBar = el("ws-meta-bar");
    const statusEl = el("ws-status");
    const syncBannerEl = el("ws-sync-banner");
    const addForm = el("ws-add-form");
    const addInput = el("ws-add-input");
    const datalist = el("ws-ticker-datalist");
    const markBtn = el("ws-mark-reviewed");
    const syncLinkBtn = el("ws-sync-link-btn");
    const exportBtn = el("ws-export-btn");
    const importBtn = el("ws-import-btn");
    const importFile = el("ws-import-file");
    const settingsBtn = el("ws-settings-btn");
    const settingsPop = el("ws-settings-popover");
    const settingsClose = el("ws-settings-close");
    const prefDefaultHome = el("ws-pref-default-home");
    const emptySec = el("ws-empty");
    const starterGrid = el("ws-starter-grid");
    const emptyImportBtn = el("ws-empty-import");
    const changesSec = el("ws-changes");
    const changesMeta = el("ws-changes-meta");
    const changesBody = el("ws-changes-body");
    const wsGrid = el("ws-workspace-grid");
    const tableHead = el("ws-table-head");
    const tableBody = el("ws-table-body");
    const tableSearch = el("ws-table-search");
    const compareBtn = el("ws-compare-btn");
    const compareCount = el("ws-compare-count");
    const previewPane = el("ws-preview");
    const prevKicker = el("ws-prev-kicker");
    const prevTitle = el("ws-prev-title");
    const prevClose = el("ws-prev-close");
    const prevContent = el("ws-preview-content");
    const recentSec = el("ws-recent");
    const recentList = el("ws-recent-list");
    const recentClear = el("ws-recent-clear");

    let feed = null;
    let feedByTicker = new Map();
    let state = ws.loadState();
    let activeLens = "overview";
    let activeFilter = "all";
    let searchQuery = "";
    let sortKey = "elo";
    let sortDir = "asc";
    let activeTicker = null;
    let previewOpen = false;
    let checkedSet = [];
    let visibleRows = [];
    let currentChanges = [];
    let statusTimer = null;
    let syncCopiedTimer = null;
    let pendingSyncState = null;

    const showStatus = (msg, isErr = false) => {
      if (!statusEl) return;
      statusEl.textContent = msg;
      statusEl.classList.toggle("is-error", isErr);
      statusEl.hidden = false;
      if (statusTimer) clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { statusEl.hidden = true; }, 3800);
    };

    const fmtNum = (v, dec = 1, suffix = "", signed = false) => {
      if (typeof v !== "number" || !Number.isFinite(v)) return "—";
      const s = `${signed && v > 0 ? "+" : ""}${v.toFixed(dec)}${suffix}`;
      return s;
    };
    const fmtDateShort = (iso) => {
      if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "—";
      const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
      if (!Number.isFinite(d.getTime())) return iso.slice(0, 10);
      return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    };
    const daysBetween = (fromIso, toIso) => {
      if (typeof fromIso !== "string" || typeof toIso !== "string") return null;
      const t1 = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
      const t2 = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
      if (!Number.isFinite(t1) || !Number.isFinite(t2)) return null;
      return Math.round((t2 - t1) / 86400000);
    };
    const zoneShort = (z) => {
      if (z === "BUY_TOP_N") return "Buy";
      if (z === "HOLD_BUFFER") return "Hold";
      if (z === "BELOW_BUFFER") return "Below";
      return "—";
    };
    const isTyping = (node) => {
      if (!node) return false;
      const tag = (node.tagName || "").toUpperCase();
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || node.isContentEditable;
    };

    const getStock = (t) => feedByTicker.get(ws.normTicker(t)) || null;
    const getMeta = (t) => {
      const k = ws.normTicker(t);
      if (!state.meta[k]) state.meta[k] = { bucket: "watchlist", note: "", triggers: [], addedAt: null };
      return state.meta[k];
    };

    const buildTickerDatalist = () => {
      if (!datalist || !feed) return;
      const frag = document.createDocumentFragment();
      for (const s of feed.stocks) {
        const opt = document.createElement("option");
        opt.value = s.t;
        if (s.n) opt.label = `${s.t} — ${s.n}`;
        frag.append(opt);
      }
      datalist.replaceChildren(frag);
    };

    const renderMetaBar = () => {
      if (!metaBar) return;
      metaBar.replaceChildren();
      const parts = [];
      if (feed) {
        parts.push(h("span", { class: "ws-meta-pill", text: `Data: ${fmtDateShort(feed.asOf)}` }));
      }
      parts.push(h("span", { class: "ws-meta-pill", text: `${state.starred.length} tracked` }));
      parts.push(h("span", {
        class: `ws-meta-pill ${currentChanges.length ? "is-alert" : "is-calm"}`,
        text: currentChanges.length
          ? `${currentChanges.length} material change${currentChanges.length === 1 ? "" : "s"}`
          : "0 changes — quiet",
      }));
      if (state.baseline?.reviewedAt) {
        parts.push(h("span", { class: "ws-meta-pill", text: `Baseline: ${fmtDateShort(state.baseline.reviewedAt)}` }));
      }
      if (feed?.market && typeof feed.market.sp500Score === "number") {
        parts.push(h("a", {
          class: "ws-meta-pill ws-meta-link ws-meta-regime",
          href: "/sp500-drawdown",
          text: `S&P DD ${Math.round(feed.market.sp500Score)} (${feed.market.sp500Label || "—"})`,
        }));
      }
      const alertCount = feed?.market?.macroAlerts?.length || 0;
      parts.push(h("a", {
        class: `ws-meta-pill ws-meta-link ws-meta-regime ${alertCount ? "is-warn" : ""}`,
        href: "/macro",
        text: alertCount ? `${alertCount} macro alert${alertCount === 1 ? "" : "s"}` : "Macro: 0 alerts",
      }));
      metaBar.append(...parts);
    };

    const renderStarters = () => {
      if (!starterGrid) return;
      starterGrid.replaceChildren();
      const list = feed?.starters || [];
      if (!list.length) {
        starterGrid.append(h("p", { class: "ws-muted", text: "Public starter lenses unavailable right now — add any ticker above." }));
        return;
      }
      for (const st of list) {
        const card = h("article", { class: "ws-starter-card" },
          h("h3", { text: st.label }),
          h("p", { text: st.desc }),
          h("div", { class: "ws-starter-tickers" },
            ...(st.tickers || []).slice(0, 8).map((tk) => h("span", { class: "ws-ticker-chip", text: tk }))
          ),
          h("button", {
            type: "button",
            class: "ws-btn ws-btn--primary",
            text: `Track ${(st.tickers || []).length} companies`,
            onClick: () => {
              const cur = ws.loadState();
              for (const tk of st.tickers || []) {
                const nt = ws.normTicker(tk);
                if (!nt) continue;
                if (!cur.starred.includes(nt)) cur.starred.push(nt);
                if (!cur.meta[nt]) cur.meta[nt] = { bucket: "watchlist", note: "", triggers: [], addedAt: feed?.asOf || new Date().toISOString().slice(0, 10) };
              }
              state = ws.saveState(cur);
              showStatus(`Added ${(st.tickers || []).length} companies from “${st.label}”.`);
              renderAll();
            },
          })
        );
        starterGrid.append(card);
      }
    };

    const renderChanges = () => {
      if (!changesSec || !changesBody) return;
      changesBody.replaceChildren();
      if (!state.starred.length) {
        changesSec.hidden = true;
        return;
      }
      changesSec.hidden = false;
      if (changesMeta) {
        changesMeta.textContent = state.baseline?.reviewedAt
          ? `Diff vs your review (${fmtDateShort(state.baseline.reviewedAt)}) · public fallback for new stars`
          : `Public rolling events (click Mark reviewed to lock your personal baseline)`;
      }
      if (!currentChanges.length) {
        changesBody.append(
          h("div", { class: "ws-quiet-banner" },
            h("strong", { text: `0 material changes across ${state.starred.length} compan${state.starred.length === 1 ? "y" : "ies"} — nothing to act on today.` }),
            h("span", { text: "Quiet-by-default gates suppress noise below ±150 bps implied EPS, ±50 bps yields, ±5 Elo ranks, or 200-DMA flips." })
          )
        );
        return;
      }
      const list = h("ul", { class: "ws-changes-list" });
      for (const ch of currentChanges) {
        const dot = h("span", { class: `ws-dot ws-dot--${ch.tone || "info"}`, "aria-hidden": "true" });
        const row = h("li", { class: "ws-change-row" },
          h("a", { class: "ws-change-link", href: ch.href || `/stocks/${ch.ticker}-US` },
            dot,
            h("strong", { class: "ws-change-ticker", text: ch.ticker }),
            h("span", { class: "ws-change-text", text: ch.text }),
            h("span", { class: "ws-change-since", text: ch.since ? `${ch.since}` : "" }),
            h("span", { class: `ws-badge ws-badge--${ch.tone || "info"}`, text: ch.badge })
          )
        );
        list.append(row);
      }
      changesBody.append(list);
    };

    const LENS_COLS = {
      overview: [
        { key: "elo", label: "Elo", hint: "Elo tournament rank (421/542 covered)" },
        { key: "imp10y", label: "Imp 10Y", hint: "Reverse-DCF implied 10Y EPS growth" },
        { key: "roic", label: "ROIC", hint: "Return on Invested Capital" },
        { key: "fcfYld", label: "FCF Yld", hint: "Live-price FCF yield (Yahoo TTM FCF when cached, else last 10-K FCF rescaled to today’s price)" },
        { key: "dd52w", label: "52W DD", hint: "Drawdown from trailing 52-week high" },
        { key: "earn", label: "Earnings", hint: "Next scheduled reporting date" },
      ],
      valuation: [
        { key: "pe", label: "P/E", hint: "Current P/E multiple" },
        { key: "medPe", label: "Med P/E", hint: "Historical median P/E" },
        { key: "fcfYld", label: "FCF Yld", hint: "Live-price FCF yield (Yahoo TTM FCF when cached, else last 10-K FCF rescaled to today’s price)" },
        { key: "ey", label: "EY", hint: "Live TTM earnings yield (TTM EPS ÷ live price; matches 100 / P/E)" },
        { key: "imp10y", label: "Imp 10Y", hint: "Implied 10Y EPS CAGR" },
        { key: "odds10y", label: "Odds", hint: "1995–2026 base-rate survival odds" },
      ],
      risk: [
        { key: "dd52w", label: "52W DD", hint: "Drawdown from trailing 52-week high" },
        { key: "ma100", label: "vs 100MA", hint: "Distance from 100-DMA (%)" },
        { key: "ma200", label: "vs 200MA", hint: "Distance from 200-DMA (%)" },
        { key: "clenowRank", label: "Clenow", hint: "Clenow 12–1 momentum rank & zone" },
        { key: "cusum", label: "CUSUM", hint: "Latest left-tail oversold signal" },
        { key: "elo", label: "Elo", hint: "Elo tournament rank" },
      ],
    };

    const getSortVal = (row, key) => {
      const s = row.stock;
      if (key === "ticker") return row.ticker;
      if (!s) return null;
      if (key === "earn") return s.earn?.d || null;
      if (key === "cusum") return s.cusum || null;
      const v = s[key];
      return (typeof v === "number" && Number.isFinite(v)) ? v : null;
    };

    const buildRows = () => {
      const changedSet = new Set(currentChanges.map((c) => c.ticker));
      const q = searchQuery.trim().toUpperCase();
      let rows = state.starred.map((t) => ({
        ticker: t,
        stock: getStock(t),
        meta: getMeta(t),
        changed: changedSet.has(t),
      }));

      if (activeFilter === "core") rows = rows.filter((r) => r.meta.bucket === "core");
      else if (activeFilter === "watchlist") rows = rows.filter((r) => r.meta.bucket !== "core");
      else if (activeFilter === "changed") rows = rows.filter((r) => r.changed);
      else if (activeFilter === "earnings30") {
        rows = rows.filter((r) => {
          const d = r.stock?.earn?.d && feed?.asOf ? daysBetween(feed.asOf, r.stock.earn.d) : null;
          return d !== null && d >= 0 && d <= 30;
        });
      }

      if (q) {
        rows = rows.filter((r) =>
          r.ticker.includes(q) ||
          (r.stock?.n || "").toUpperCase().includes(q) ||
          (r.meta.note || "").toUpperCase().includes(q)
        );
      }

      rows.sort((a, b) => {
        const va = getSortVal(a, sortKey);
        const vb = getSortVal(b, sortKey);
        if (va === null && vb === null) return a.ticker.localeCompare(b.ticker);
        if (va === null) return 1;
        if (vb === null) return -1;
        let cmp = 0;
        if (typeof va === "string" && typeof vb === "string") cmp = va.localeCompare(vb);
        else cmp = va - vb;
        if (cmp === 0) cmp = a.ticker.localeCompare(b.ticker);
        return sortDir === "desc" ? -cmp : cmp;
      });
      return rows;
    };

    const renderCell = (col, row) => {
      const s = row.stock;
      if (!s) return h("td", { class: "ws-num ws-muted", text: "—" });
      switch (col.key) {
        case "elo": {
          if (!Number.isInteger(s.elo)) return h("td", { class: "ws-num ws-muted", text: "—" });
          const eloD = s.pubDelta?.eloD;
          const dNode = (typeof eloD === "number" && eloD !== 0)
            ? h("small", { class: eloD < 0 ? "ws-up" : "ws-down", text: ` ${eloD < 0 ? "↑" : "↓"}${Math.abs(eloD)}` })
            : null;
          return h("td", { class: "ws-num" }, `#${s.elo}`, dNode);
        }
        case "imp10y": {
          if (typeof s.imp10y !== "number") return h("td", { class: "ws-num ws-muted", text: "—" });
          const tone = s.regime === "Low-Bar Quality" ? "ws-up"
            : (s.regime === "Priced for Perfection" || s.regime === "High Bar") ? "ws-warn" : "";
          return h("td", { class: `ws-num ${tone}` }, fmtNum(s.imp10y, 1, "%"));
        }
        case "odds10y":
          return h("td", { class: "ws-num" }, fmtNum(s.odds10y, 0, "%"));
        case "roic":
          return h("td", { class: "ws-num" }, fmtNum(s.roic, 1, "%"));
        case "fcfYld": {
          const fcfTitle = s.fcfSrc === "TTM" ? "Live Yahoo TTM FCF yield"
            : s.fcfSrc === "10K_live" ? "Last 10-K FCF rescaled to live price"
            : s.fcfSrc === "10K" ? "As of last 10-K" : null;
          return h("td", { class: "ws-num", title: fcfTitle }, fmtNum(s.fcfYld, 2, "%"));
        }
        case "ey": {
          const eyTitle = s.eySrc === "TTM" ? "Live TTM EPS ÷ live price"
            : s.eySrc === "FY_live" ? "Last 10-K EPS ÷ live price"
            : s.eySrc === "10K" ? "As of last 10-K" : null;
          return h("td", { class: "ws-num", title: eyTitle }, fmtNum(s.ey, 2, "%"));
        }
        case "pe":
          return h("td", { class: "ws-num" }, fmtNum(s.pe, 1, "×"));
        case "medPe":
          return h("td", { class: "ws-num" }, fmtNum(s.medPe, 1, "×"));
        case "dd52w": {
          const cls = typeof s.dd52w === "number" && s.dd52w <= -20 ? "ws-down" : "";
          return h("td", { class: `ws-num ${cls}` }, fmtNum(s.dd52w, 1, "%"));
        }
        case "ma100":
          return h("td", { class: `ws-num ${s.ma100 < 0 ? "ws-down" : s.ma100 > 0 ? "ws-up" : ""}` }, fmtNum(s.ma100, 1, "%", true));
        case "ma200":
          return h("td", { class: `ws-num ${s.ma200 < 0 ? "ws-down" : s.ma200 > 0 ? "ws-up" : ""}` }, fmtNum(s.ma200, 1, "%", true));
        case "clenowRank":
          return h("td", { class: "ws-num" }, Number.isInteger(s.clenowRank) ? `#${s.clenowRank} ${zoneShort(s.clenowZone)}` : "—");
        case "cusum":
          return h("td", { class: "ws-num" }, s.cusum || "—");
        case "earn": {
          if (!s.earn?.d) return h("td", { class: "ws-num ws-muted", text: "—" });
          const days = feed?.asOf ? daysBetween(feed.asOf, s.earn.d) : null;
          const label = days !== null && days >= 0 && days <= 14 ? `${s.earn.d.slice(5)} (${days}d)` : s.earn.d.slice(5);
          return h("td", { class: `ws-num ${days !== null && days >= 0 && days <= 14 ? "ws-info" : ""}`, text: label });
        }
        default:
          return h("td", { class: "ws-num ws-muted", text: "—" });
      }
    };

    const syncCompareBtn = () => {
      if (!compareBtn || !compareCount) return;
      checkedSet = checkedSet.filter((t) => state.starred.includes(t));
      compareCount.textContent = String(checkedSet.length);
      compareBtn.disabled = checkedSet.length === 0;
      compareBtn.title = checkedSet.length === 2
        ? `Compare ${checkedSet[0]} vs ${checkedSet[1]} (c)`
        : checkedSet.length === 1
          ? `Open ${checkedSet[0]} in Compare (c)`
          : "Select 1–2 rows with x to compare";
    };

    const renderTable = () => {
      if (!wsGrid || !tableHead || !tableBody) return;
      if (!state.starred.length) {
        wsGrid.hidden = true;
        return;
      }
      wsGrid.hidden = false;
      const cols = LENS_COLS[activeLens] || LENS_COLS.overview;
      tableHead.replaceChildren(
        h("th", { class: "ws-col-chk", scope: "col", "aria-label": "Compare" }),
        h("th", {
          scope: "col",
          class: "ws-sortable",
          "aria-sort": sortKey === "ticker" ? (sortDir === "asc" ? "ascending" : "descending") : "none",
        },
          h("button", {
            type: "button",
            class: "ws-sort-btn",
            text: "Stock",
            onClick: () => {
              if (sortKey === "ticker") sortDir = sortDir === "asc" ? "desc" : "asc";
              else { sortKey = "ticker"; sortDir = "asc"; }
              renderTable();
            },
          })
        ),
        ...cols.map((col) =>
          h("th", {
            scope: "col",
            class: "ws-sortable ws-num",
            title: col.hint,
            "aria-sort": sortKey === col.key ? (sortDir === "asc" ? "ascending" : "descending") : "none",
          },
            h("button", {
              type: "button",
              class: "ws-sort-btn",
              text: col.label,
              onClick: () => {
                if (sortKey === col.key) sortDir = sortDir === "asc" ? "desc" : "asc";
                else {
                  sortKey = col.key;
                  sortDir = (col.key === "elo" || col.key === "pe" || col.key === "earn" || col.key === "clenowRank") ? "asc" : "desc";
                }
                renderTable();
              },
            })
          )
        ),
        h("th", { scope: "col", text: "Note" })
      );

      visibleRows = buildRows();
      if (activeTicker && !visibleRows.some((r) => r.ticker === activeTicker)) {
        activeTicker = visibleRows[0]?.ticker || null;
      }

      tableBody.replaceChildren();
      if (!visibleRows.length) {
        tableBody.append(h("tr", {}, h("td", { colspan: cols.length + 3, class: "ws-empty-row", text: "No companies match the active filter." })));
        syncCompareBtn();
        return;
      }

      for (const row of visibleRows) {
        const isActive = row.ticker === activeTicker;
        const isChecked = checkedSet.includes(row.ticker);
        const chk = h("input", {
          type: "checkbox",
          checked: isChecked,
          "aria-label": `Select ${row.ticker} to compare`,
          onClick: (ev) => {
            ev.stopPropagation();
            toggleChecked(row.ticker);
          },
        });
        const unstarBtn = h("button", {
          type: "button",
          class: "ws-row-unstar",
          title: `Remove ${row.ticker} from Workspace (s)`,
          "aria-label": `Remove ${row.ticker} from Workspace`,
          text: "★",
          onClick: (ev) => {
            ev.stopPropagation();
            state = ws.removeStar(row.ticker);
            if (activeTicker === row.ticker) {
              previewOpen = false;
              activeTicker = null;
            }
            showStatus(`Removed ${row.ticker} from Workspace.`);
            renderAll();
          },
        });
        const bucketTag = row.meta.bucket === "core"
          ? h("span", { class: "ws-bucket-tag is-core", text: "Core" })
          : null;
        const chDot = row.changed
          ? h("span", { class: "ws-row-dot", title: "Has material change", "aria-hidden": "true" })
          : null;
        const notePreview = row.meta.note
          ? h("span", { class: "ws-note-snip", text: row.meta.note })
          : h("span", { class: "ws-muted", text: row.stock ? (row.meta.triggers?.length ? `${row.meta.triggers.length} trigger${row.meta.triggers.length === 1 ? "" : "s"}` : "—") : "No scorecard" });

        const tr = h("tr", {
          class: `ws-row ${isActive ? "is-active" : ""}`,
          "data-ticker": row.ticker,
          tabindex: isActive ? "0" : "-1",
          onClick: () => {
            activeTicker = row.ticker;
            previewOpen = true;
            renderTable();
            renderPreview();
          },
        },
          h("td", { class: "ws-col-chk" }, chk),
          h("td", { class: "ws-stock-cell" },
            unstarBtn,
            chDot,
            h("a", {
              class: "ws-stock-link",
              href: row.stock?.u || `/stocks/${encodeURIComponent(row.ticker)}-US`,
              text: row.ticker,
              onClick: (ev) => {
                ev.stopPropagation();
                if (typeof ws.saveStockQueue === "function") {
                  const items = Array.from(tableBody.querySelectorAll?.("a.ws-stock-link") || []).map((a) => ({
                    t: a.textContent || "",
                    href: a.getAttribute("href") || "",
                  }));
                  ws.saveStockQueue("Workspace", items, "/workspace");
                }
              },
            }),
            bucketTag
          ),
          ...cols.map((col) => renderCell(col, row)),
          h("td", { class: "ws-note-cell" }, notePreview)
        );
        tableBody.append(tr);
      }
      syncCompareBtn();
    };

    const toggleChecked = (t) => {
      const k = ws.normTicker(t);
      if (checkedSet.includes(k)) {
        checkedSet = checkedSet.filter((x) => x !== k);
      } else {
        if (checkedSet.length >= 2) checkedSet.shift();
        checkedSet.push(k);
      }
      renderTable();
    };

    const openCompare = () => {
      if (checkedSet.length >= 2) {
        window.location.assign(`/compare?a=${encodeURIComponent(checkedSet[0])}&b=${encodeURIComponent(checkedSet[1])}`);
      } else if (checkedSet.length === 1) {
        window.location.assign(`/compare?a=${encodeURIComponent(checkedSet[0])}`);
      } else if (activeTicker) {
        window.location.assign(`/compare?a=${encodeURIComponent(activeTicker)}`);
      }
    };

    const renderPreview = () => {
      if (!previewPane || !prevContent) return;
      if (!previewOpen || !activeTicker || !state.starred.includes(activeTicker)) {
        previewPane.hidden = true;
        if (wsGrid) wsGrid.classList.remove("has-preview");
        return;
      }
      previewPane.hidden = false;
      if (wsGrid) wsGrid.classList.add("has-preview");

      const t = activeTicker;
      const s = getStock(t);
      const m = getMeta(t);
      if (prevKicker) prevKicker.textContent = s?.s || (s ? "Covered Stock" : "Uncovered Ticker");
      if (prevTitle) prevTitle.textContent = s?.n ? `${t} — ${s.n}` : t;
      prevContent.replaceChildren();

      // Bucket toggle
      const bucketRow = h("div", { class: "ws-prev-section" },
        h("div", { class: "ws-prev-label", text: "Bucket" }),
        h("div", { class: "ws-seg" },
          h("button", {
            type: "button",
            class: `ws-seg-btn ${m.bucket === "core" ? "is-active" : ""}`,
            text: "Core",
            onClick: () => {
              const cur = ws.loadState();
              if (!cur.meta[t]) cur.meta[t] = { bucket: "core", note: "", triggers: [], addedAt: null };
              cur.meta[t].bucket = "core";
              state = ws.saveState(cur);
              renderAll();
            },
          }),
          h("button", {
            type: "button",
            class: `ws-seg-btn ${m.bucket !== "core" ? "is-active" : ""}`,
            text: "Watchlist",
            onClick: () => {
              const cur = ws.loadState();
              if (!cur.meta[t]) cur.meta[t] = { bucket: "watchlist", note: "", triggers: [], addedAt: null };
              cur.meta[t].bucket = "watchlist";
              state = ws.saveState(cur);
              renderAll();
            },
          })
        )
      );
      prevContent.append(bucketRow);

      if (s) {
        // Key metrics grid
        const kpis = h("div", { class: "ws-prev-kpis" },
          h("div", {}, h("span", { text: "Elo / Ens" }), h("strong", { text: Number.isInteger(s.elo) ? `#${s.elo} / #${s.ens || "—"}` : "—" })),
          h("div", {}, h("span", { text: "Imp 10Y" }), h("strong", { text: fmtNum(s.imp10y, 1, "%") })),
          h("div", {}, h("span", { text: "Odds 10Y" }), h("strong", { text: fmtNum(s.odds10y, 0, "%") })),
          h("div", {}, h("span", { text: "ROIC" }), h("strong", { text: fmtNum(s.roic, 1, "%") })),
          h("div", {}, h("span", { text: "FCF Yld" }), h("strong", { text: fmtNum(s.fcfYld, 2, "%") })),
          h("div", {}, h("span", { text: "52W DD" }), h("strong", { text: fmtNum(s.dd52w, 1, "%") }))
        );
        prevContent.append(kpis);

        // 6-pillar mini scores
        if (Array.isArray(s.p) && s.p.length === 6) {
          const pNames = feed?.units?.pillarOrder || ["Profit", "Growth", "Value", "Graham", "Debt", "Balance"];
          const pWrap = h("div", { class: "ws-prev-section" },
            h("div", { class: "ws-prev-label", text: "6-Pillar Percentiles" }),
            h("div", { class: "ws-pillars" },
              ...s.p.map((score, i) =>
                h("div", { class: "ws-pillar-row" },
                  h("span", { text: pNames[i] || `P${i + 1}` }),
                  h("div", { class: "ws-bar-track" },
                    h("div", { class: "ws-bar-fill", style: `width:${Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0))}%` })
                  ),
                  h("strong", { text: typeof score === "number" ? String(score) : "—" })
                )
              )
            )
          );
          prevContent.append(pWrap);
        }

        // 10Y Return Anatomy summary
        if (Array.isArray(s.ra10) && s.ra10.length === 6) {
          const [tsr, rev, mgn, shr, peD, div] = s.ra10;
          prevContent.append(
            h("div", { class: "ws-prev-section" },
              h("div", { class: "ws-prev-label", text: `10Y Return Anatomy (TSR ${fmtNum(tsr, 1, "%", true)}/yr)` }),
              h("div", { class: "ws-ra-grid" },
                h("span", { text: `Sales ${fmtNum(rev, 1, "", true)}` }),
                h("span", { text: `Margin ${fmtNum(mgn, 1, "", true)}` }),
                h("span", { text: `Shares ${fmtNum(shr, 1, "", true)}` }),
                h("span", { text: `P/E ${fmtNum(peD, 1, "", true)}` }),
                h("span", { text: `Div ${fmtNum(div, 1, "", true)}` })
              )
            )
          );
        }
      } else {
        prevContent.append(h("p", { class: "ws-muted", text: "No public scorecard found for this ticker in the current dataset." }));
      }

      // 1-line Thesis Note
      const noteInput = h("textarea", {
        id: "ws-prev-note",
        class: "ws-prev-note",
        rows: "2",
        maxlength: "280",
        placeholder: "1-line thesis (saved locally in this browser)…",
      });
      noteInput.value = m.note || "";
      noteInput.addEventListener("change", () => {
        const cur = ws.loadState();
        if (!cur.meta[t]) cur.meta[t] = { bucket: "watchlist", note: "", triggers: [], addedAt: null };
        cur.meta[t].note = noteInput.value.trim();
        state = ws.saveState(cur);
        renderTable();
        showStatus(`Saved local note for ${t}.`);
      });
      prevContent.append(
        h("div", { class: "ws-prev-section" },
          h("label", { class: "ws-prev-label", for: "ws-prev-note", text: "Thesis note (n)" }),
          noteInput
        )
      );

      // Deterministic Triggers editor
      const trigList = h("ul", { class: "ws-trig-list" });
      for (const tr of m.triggers || []) {
        trigList.append(
          h("li", { class: "ws-trig-item" },
            h("span", { text: `${tr.field} ${tr.op} ${tr.value}` }),
            h("button", {
              type: "button",
              class: "ws-trig-del",
              "aria-label": "Remove trigger",
              text: "×",
              onClick: () => {
                const cur = ws.loadState();
                if (cur.meta[t]) {
                  cur.meta[t].triggers = (cur.meta[t].triggers || []).filter((x) => x.id !== tr.id);
                }
                state = ws.saveState(cur);
                renderAll();
              },
            })
          )
        );
      }
      const fSel = h("select", { id: "ws-trig-field", "aria-label": "Trigger metric" },
        h("option", { value: "imp10y", text: "Imp 10Y (%)" }),
        h("option", { value: "fcfYld", text: "FCF Yld (%)" }),
        h("option", { value: "roic", text: "ROIC (%)" }),
        h("option", { value: "dd52w", text: "52W DD (%)" }),
        h("option", { value: "elo", text: "Elo Rank" }),
        h("option", { value: "pe", text: "P/E" }),
        h("option", { value: "ma200", text: "vs 200MA (%)" })
      );
      const oSel = h("select", { id: "ws-trig-op", "aria-label": "Trigger operator" },
        h("option", { value: "<", text: "<" }),
        h("option", { value: "<=", text: "<=" }),
        h("option", { value: ">", text: ">" }),
        h("option", { value: ">=", text: ">=" })
      );
      const vInp = h("input", { id: "ws-trig-val", type: "number", step: "any", placeholder: "10", "aria-label": "Trigger value" });
      const trigForm = h("form", {
        class: "ws-trig-form",
        onSubmit: (ev) => {
          ev.preventDefault();
          const num = Number(vInp.value);
          if (!vInp.value.trim() || !Number.isFinite(num)) {
            showStatus("Enter a numeric trigger value.", true);
            return;
          }
          const cur = ws.loadState();
          if (!cur.meta[t]) cur.meta[t] = { bucket: "watchlist", note: "", triggers: [], addedAt: null };
          cur.meta[t].triggers = [...(cur.meta[t].triggers || []), {
            id: `${fSel.value}_${Date.now()}`,
            field: fSel.value,
            op: oSel.value,
            value: num,
          }];
          state = ws.saveState(cur);
          renderAll();
          showStatus(`Trigger added for ${t}.`);
        },
      }, fSel, oSel, vInp, h("button", { type: "submit", class: "ws-btn", text: "Add" }));

      prevContent.append(
        h("div", { class: "ws-prev-section" },
          h("div", { class: "ws-prev-label", text: "Decision triggers" }),
          trigList,
          trigForm
        )
      );

      // Quick links
      const links = h("div", { class: "ws-prev-links" },
        h("a", { class: "ws-btn", href: s?.u || `/stocks/${encodeURIComponent(t)}-US`, text: "Scorecard" }),
        h("a", { class: "ws-btn", href: `/expectations?ticker=${encodeURIComponent(t)}`, text: "Reverse-DCF (e)" }),
        h("a", { class: "ws-btn", href: `/return-anatomy?ticker=${encodeURIComponent(t)}`, text: "Anatomy (a)" }),
        h("a", { class: "ws-btn", href: `/?ticker=${encodeURIComponent(t)}#portfolio`, text: "Risk (r)" }),
        h("a", { class: "ws-btn", href: `/compare?a=${encodeURIComponent(t)}`, text: "Compare (c)" }),
        h("a", { class: "ws-btn", href: `/tax-drag-calculator`, text: "Switch hurdle" }),
        h("button", {
          type: "button",
          class: "ws-btn ws-btn--danger",
          text: "Remove (s)",
          onClick: () => {
            state = ws.removeStar(t);
            previewOpen = false;
            showStatus(`Removed ${t} from Workspace.`);
            renderAll();
          },
        })
      );
      prevContent.append(links);
    };

    const renderRecent = () => {
      if (!recentSec || !recentList) return;
      let items = [];
      try {
        const raw = localStorage.getItem("bd-recent");
        if (raw) items = JSON.parse(raw);
      } catch { items = []; }
      if (!Array.isArray(items) || !items.length) {
        recentSec.hidden = true;
        return;
      }
      recentSec.hidden = false;
      recentList.replaceChildren();
      const isSafeHref = (href) =>
        typeof href === "string" && (
          (href.startsWith("/") && !href.startsWith("//")) ||
          href.startsWith("https://") ||
          href.startsWith("http://")
        );
      for (const r of items.slice(0, 8)) {
        if (!r || typeof r.href !== "string" || typeof r.label !== "string" || !isSafeHref(r.href)) continue;
        recentList.append(
          h("a", { class: "ws-recent-pill", href: r.href },
            h("strong", { text: r.label }),
            r.sub ? h("span", { text: r.sub }) : null
          )
        );
      }
    };

    const renderAll = () => {
      state = ws.loadState();
      if (prefDefaultHome) prefDefaultHome.checked = Boolean(state.prefs?.defaultHome);
      currentChanges = feed ? ws.computeMaterialChanges(feed, state) : [];
      if (emptySec) emptySec.hidden = state.starred.length > 0;
      if (markBtn) markBtn.disabled = !state.starred.length || !feed;
      renderMetaBar();
      if (!state.starred.length) renderStarters();
      renderChanges();
      renderTable();
      renderPreview();
      renderRecent();
    };

    // Controls wiring
    addForm?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const raw = (addInput?.value || "").trim();
      const t = ws.normTicker(raw.replace(/^\+\s*/, ""));
      if (!t) {
        showStatus("Enter a valid ticker symbol (e.g. KNSL).", true);
        return;
      }
      state = ws.addStar(t);
      addInput.value = "";
      activeTicker = t;
      const known = Boolean(getStock(t));
      showStatus(known ? `Added ${t} to Workspace.` : `Added ${t} (no public scorecard yet).`);
      renderAll();
    });

    markBtn?.addEventListener("click", () => {
      if (!feed) return;
      state = ws.markReviewed(feed, state);
      showStatus(`Baseline updated to ${fmtDateShort(feed.asOf)}.`);
      renderAll();
    });

    const hideSyncBanner = () => {
      pendingSyncState = null;
      if (syncBannerEl) {
        syncBannerEl.hidden = true;
        syncBannerEl.replaceChildren();
      }
    };

    const handleSyncHash = () => {
      const hash = String(location.hash || "");
      if (!hash.startsWith("#sync=")) return;
      const token = hash.slice(6);
      try {
        history.replaceState(null, "", `${location.pathname}${location.search}`);
      } catch {
        /* ignore */
      }
      const incoming = typeof ws.decodeSyncPayload === "function" ? ws.decodeSyncPayload(token) : null;
      if (!incoming) {
        showStatus("Invalid or corrupted sync link — local workspace unchanged.", true);
        return;
      }
      const local = ws.loadState();
      if (!local.starred.length) {
        state = ws.saveState(incoming);
        hideSyncBanner();
        showStatus(`Synced ${state.starred.length} compan${state.starred.length === 1 ? "y" : "ies"} from link.`);
        renderAll();
        return;
      }
      pendingSyncState = incoming;
      const localSet = new Set(local.starred);
      const newCount = incoming.starred.filter((t) => !localSet.has(t)).length;
      const noteCount = incoming.starred.filter((t) => Boolean(incoming.meta?.[t]?.note)).length;
      const trigCount = incoming.starred.reduce((sum, t) => sum + (incoming.meta?.[t]?.triggers?.length || 0), 0);
      const extraParts = [];
      if (noteCount) extraParts.push(`${noteCount} note${noteCount === 1 ? "" : "s"}`);
      if (trigCount) extraParts.push(`${trigCount} trigger${trigCount === 1 ? "" : "s"}`);
      const extraStr = extraParts.length ? ` · ${extraParts.join(", ")}` : "";
      const summary = `Sync link contains ${incoming.starred.length} compan${incoming.starred.length === 1 ? "y" : "ies"} (${newCount} new${extraStr}). You already have ${local.starred.length} tracked locally.`;
      if (syncBannerEl) {
        syncBannerEl.replaceChildren(
          h("div", { class: "ws-sync-banner-text" },
            h("strong", { text: "Import workspace from sync link?" }),
            h("span", { text: summary })
          ),
          h("div", { class: "ws-sync-banner-actions" },
            h("button", {
              type: "button",
              class: "ws-btn ws-btn--primary",
              text: "Merge (keep both)",
              onClick: () => {
                if (!pendingSyncState) return;
                state = ws.saveState(ws.mergeStates(ws.loadState(), pendingSyncState));
                hideSyncBanner();
                showStatus(`Merged workspace — now tracking ${state.starred.length} compan${state.starred.length === 1 ? "y" : "ies"}.`);
                renderAll();
              },
            }),
            h("button", {
              type: "button",
              class: "ws-btn",
              text: "Replace local",
              onClick: () => {
                if (!pendingSyncState) return;
                state = ws.saveState(pendingSyncState);
                hideSyncBanner();
                showStatus(`Replaced local workspace with ${state.starred.length} compan${state.starred.length === 1 ? "y" : "ies"}.`);
                renderAll();
              },
            }),
            h("button", {
              type: "button",
              class: "ws-btn",
              text: "Cancel",
              onClick: () => {
                hideSyncBanner();
                showStatus("Sync import cancelled — local workspace unchanged.");
              },
            })
          )
        );
        syncBannerEl.hidden = false;
        syncBannerEl.querySelector("button")?.focus?.();
      }
    };

    syncLinkBtn?.addEventListener("click", () => {
      const cur = ws.loadState();
      if (!cur.starred.length) {
        showStatus("Add at least one company before copying a sync link.", true);
        return;
      }
      const token = ws.encodeSyncPayload(cur);
      if (!token) {
        showStatus("Workspace is too large for a sync link — use Export JSON instead.", true);
        return;
      }
      const baseUrl = String(location.href || "").split("#")[0].split("?")[0];
      const url = `${baseUrl}#sync=${token}`;
      const doCopy = typeof ws.copyText === "function"
        ? ws.copyText(url)
        : (navigator.clipboard?.writeText ? navigator.clipboard.writeText(url) : Promise.reject(new Error("Clipboard unavailable")));
      Promise.resolve(doCopy)
        .then(() => {
          syncLinkBtn.textContent = "Copied ✓";
          if (syncCopiedTimer) clearTimeout(syncCopiedTimer);
          syncCopiedTimer = setTimeout(() => { syncLinkBtn.textContent = "Sync link"; }, 2000);
          showStatus(`Sync link copied (${cur.starred.length} compan${cur.starred.length === 1 ? "y" : "ies"}) — paste in another browser. Stays in the #hash and is never sent to any server.`);
        })
        .catch(() => {
          showStatus("Could not copy link automatically — use Export JSON instead.", true);
        });
    });

    const triggerExport = () => {
      const payload = JSON.stringify(ws.loadState(), null, 2);
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bayesdemon-workspace-${feed?.asOf || new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showStatus("Workspace exported to JSON.");
    };
    exportBtn?.addEventListener("click", triggerExport);

    const openImport = () => importFile?.click();
    importBtn?.addEventListener("click", openImport);
    emptyImportBtn?.addEventListener("click", openImport);
    importFile?.addEventListener("change", async () => {
      const file = importFile.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.starred)) {
          throw new Error("Invalid workspace format (missing starred array).");
        }
        state = ws.saveState(parsed);
        showStatus(`Imported ${state.starred.length} companies.`);
        renderAll();
      } catch (err) {
        showStatus(`Import failed: ${err.message || "invalid JSON"}`, true);
      } finally {
        importFile.value = "";
      }
    });

    settingsBtn?.addEventListener("click", () => {
      const open = settingsPop.hidden;
      settingsPop.hidden = !open;
      settingsBtn.setAttribute("aria-expanded", String(open));
    });
    settingsClose?.addEventListener("click", () => {
      settingsPop.hidden = true;
      settingsBtn.setAttribute("aria-expanded", "false");
    });
    prefDefaultHome?.addEventListener("change", () => {
      const cur = ws.loadState();
      cur.prefs.defaultHome = Boolean(prefDefaultHome.checked);
      state = ws.saveState(cur);
      showStatus(cur.prefs.defaultHome ? "Bare / will now open Workspace." : "Bare / will open Market Overview.");
    });

    document.querySelectorAll(".ws-lens-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeLens = btn.dataset.lens || "overview";
        document.querySelectorAll(".ws-lens-btn").forEach((b) => {
          const on = b === btn;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-selected", String(on));
        });
        renderTable();
      });
    });

    document.querySelectorAll(".ws-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        activeFilter = chip.dataset.filter || "all";
        document.querySelectorAll(".ws-chip").forEach((c) => {
          const on = c === chip;
          c.classList.toggle("is-active", on);
          c.setAttribute("aria-pressed", String(on));
        });
        renderTable();
      });
    });

    tableSearch?.addEventListener("input", () => {
      searchQuery = tableSearch.value || "";
      renderTable();
    });

    compareBtn?.addEventListener("click", openCompare);
    prevClose?.addEventListener("click", () => {
      previewOpen = false;
      renderPreview();
    });
    recentClear?.addEventListener("click", () => {
      try { localStorage.removeItem("bd-recent"); } catch { /* ignore */ }
      renderRecent();
    });

    // Workspace keyboard grammar
    const setLensByKey = (lens) => {
      const btn = document.querySelector(`.ws-lens-btn[data-lens="${lens}"]`);
      if (btn) btn.click();
    };
    const moveActiveRow = (delta) => {
      if (!visibleRows.length) return;
      const curIdx = visibleRows.findIndex((r) => r.ticker === activeTicker);
      const nextIdx = curIdx < 0 ? 0 : Math.max(0, Math.min(visibleRows.length - 1, curIdx + delta));
      activeTicker = visibleRows[nextIdx].ticker;
      renderTable();
      if (previewOpen) renderPreview();
      const tr = tableBody?.querySelector(`tr[data-ticker="${activeTicker}"]`);
      tr?.scrollIntoView?.({ block: "nearest" });
    };

    document.addEventListener("keydown", (ev) => {
      if (ev.defaultPrevented) return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (isTyping(document.activeElement)) return;
      if (document.querySelector(".cmdk-backdrop:not([hidden]), .cmdk-keys-backdrop:not([hidden]), .sec-drawer:not([hidden])")) return;

      const k = ev.key;
      if (k === "Escape") {
        if (syncBannerEl && !syncBannerEl.hidden) {
          ev.preventDefault();
          hideSyncBanner();
          showStatus("Sync import cancelled — local workspace unchanged.");
        } else if (!settingsPop.hidden) {
          ev.preventDefault();
          settingsPop.hidden = true;
          settingsBtn.setAttribute("aria-expanded", "false");
        } else if (previewOpen) {
          ev.preventDefault();
          previewOpen = false;
          renderPreview();
        } else if (activeFilter !== "all" || searchQuery) {
          ev.preventDefault();
          activeFilter = "all";
          searchQuery = "";
          if (tableSearch) tableSearch.value = "";
          document.querySelectorAll(".ws-chip").forEach((c) => {
            const on = c.dataset.filter === "all";
            c.classList.toggle("is-active", on);
            c.setAttribute("aria-pressed", String(on));
          });
          renderTable();
        } else if (activeTicker) {
          ev.preventDefault();
          activeTicker = null;
          renderTable();
        }
        return;
      }

      if (k === "j") {
        ev.preventDefault();
        moveActiveRow(1);
      } else if (k === "k") {
        ev.preventDefault();
        moveActiveRow(-1);
      } else if (k === "p") {
        if (activeTicker) {
          ev.preventDefault();
          previewOpen = !previewOpen;
          renderPreview();
        }
      } else if (k === " " && activeTicker) {
        const tag = (document.activeElement?.tagName || "").toUpperCase();
        if (tag !== "BUTTON" && tag !== "A" && tag !== "INPUT") {
          ev.preventDefault();
          previewOpen = !previewOpen;
          renderPreview();
        }
      } else if (k === "Enter" && activeTicker) {
        const tag = (document.activeElement?.tagName || "").toUpperCase();
        if (tag !== "BUTTON" && tag !== "A") {
          ev.preventDefault();
          if (typeof ws.saveStockQueue === "function") {
            const items = Array.from(tableBody.querySelectorAll?.("a.ws-stock-link") || []).map((a) => ({
              t: a.textContent || "",
              href: a.getAttribute("href") || "",
            }));
            ws.saveStockQueue("Workspace", items, "/workspace");
          }
          const s = getStock(activeTicker);
          window.location.assign(s?.u || `/stocks/${encodeURIComponent(activeTicker)}-US`);
        }
      } else if (k === "x" && activeTicker) {
        ev.preventDefault();
        toggleChecked(activeTicker);
      } else if (k === "c") {
        if (checkedSet.length || activeTicker) {
          ev.preventDefault();
          openCompare();
        }
      } else if (k === "e" && activeTicker) {
        ev.preventDefault();
        window.location.assign(`/expectations?ticker=${encodeURIComponent(activeTicker)}`);
      } else if (k === "a" && activeTicker) {
        ev.preventDefault();
        window.location.assign(`/return-anatomy?ticker=${encodeURIComponent(activeTicker)}`);
      } else if (k === "r" && activeTicker) {
        ev.preventDefault();
        window.location.assign(`/?ticker=${encodeURIComponent(activeTicker)}#portfolio`);
      } else if (k === "n" && activeTicker) {
        ev.preventDefault();
        previewOpen = true;
        renderPreview();
        el("ws-prev-note")?.focus();
      } else if (k === "1") {
        ev.preventDefault();
        setLensByKey("overview");
      } else if (k === "2") {
        ev.preventDefault();
        setLensByKey("valuation");
      } else if (k === "3") {
        ev.preventDefault();
        setLensByKey("risk");
      } else if (k === "m" && feed && state.starred.length) {
        ev.preventDefault();
        state = ws.markReviewed(feed, state);
        showStatus(`Baseline updated to ${fmtDateShort(feed.asOf)}.`);
        renderAll();
      } else if (k === "s" && activeTicker) {
        ev.preventDefault();
        const removed = activeTicker;
        state = ws.removeStar(removed);
        previewOpen = false;
        activeTicker = null;
        showStatus(`Removed ${removed} from Workspace.`);
        renderAll();
      }
    });

    // Listen to external changes (e.g. ⌘K + TICKER, cross-tab sync, or pasted #sync= hash)
    window.addEventListener("bayesdemon:workspace-change", () => {
      renderAll();
    });
    window.addEventListener("hashchange", handleSyncHash);

    // Handle #sync= transfer before initial render + feed load
    handleSyncHash();
    renderAll();
    feed = await ws.loadFeed();
    if (feed) {
      feedByTicker = new Map(feed.stocks.map((s) => [ws.normTicker(s.t), s]));
      buildTickerDatalist();
      renderAll();
    } else if (metaBar) {
      metaBar.replaceChildren(h("span", { class: "ws-meta-pill is-alert", text: "Unable to load workspace_feed.json — local stars preserved." }));
    }
  });
})();
