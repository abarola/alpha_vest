/* Interactive Public Earnings Calendar for all covered BayesDemon stocks.
 * Pure DOM construction (zero HTML string injection), URL state sync,
 * browser-date rollover for past snapshots, and zero private data access.
 */
(() => {
  "use strict";

  const DAY_MS = 86400000;
  const AGENDA_INITIAL_LIMIT = 80;
  const VALID_VIEWS = new Set(["agenda", "calendar", "table"]);
  const VALID_WINDOWS = new Set(["7d", "30d", "90d", "all", "unscheduled"]);
  const VALID_TIMINGS = new Set(["all", "bmo", "amc", "confirmed"]);
  const TICKER_TOKEN_RE = /^[A-Z0-9.-]{1,8}$/;

  const isFiniteNum = v => typeof v === "number" && Number.isFinite(v);

  function localTodayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function daysBetweenIso(fromIso, toIso) {
    if (!fromIso || !toIso) return null;
    const f = Date.parse(`${String(fromIso).slice(0, 10)}T00:00:00Z`);
    const t = Date.parse(`${String(toIso).slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(f) || !Number.isFinite(t)) return null;
    return Math.round((t - f) / DAY_MS);
  }

  function addDaysIso(isoStr, days) {
    const ms = Date.parse(`${String(isoStr).slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(ms)) return "";
    return new Date(ms + days * DAY_MS).toISOString().slice(0, 10);
  }

  function formatDateEnGb(isoStr, opts) {
    if (!isoStr || typeof isoStr !== "string") return "—";
    const ms = Date.parse(`${isoStr.slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(ms)) return "—";
    return new Date(ms).toLocaleDateString(
      "en-GB",
      opts || { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
    );
  }

  function formatEps(value) {
    if (!isFiniteNum(value)) return "—";
    const clean = Math.abs(value) < 0.005 ? 0 : value;
    const abs = Math.abs(clean);
    const sign = clean < 0 ? "−" : "";
    return `${sign}$${abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatSignedPct(value) {
    if (!isFiniteNum(value)) return "—";
    if (Math.abs(value) < 0.05) return "0.0%";
    return `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}%`;
  }

  function timingShortLabel(t) {
    if (t === "bmo") return "BMO";
    if (t === "amc") return "AMC";
    return "TBD";
  }

  function timingFullLabel(t) {
    if (t === "bmo") return "Before Open (BMO)";
    if (t === "amc") return "After Close (AMC)";
    return "Time TBD";
  }

  function regimeShortLabel(r) {
    if (r === "lowbar") return "Low-Bar";
    if (r === "perfection") return "Perfection";
    if (r === "reasonable") return "Reasonable";
    if (r === "high") return "High Bar";
    if (r === "moderate") return "Moderate";
    return "";
  }

  function classifyStockRelativeDate(stock, todayIso) {
    if (!stock || !stock.date) return "unscheduled";
    const diff = daysBetweenIso(todayIso, stock.date);
    if (diff === null) return "unscheduled";
    if (diff < 0) return "passed";
    return "upcoming";
  }

  function parseSearchQuery(rawQuery, knownTickers) {
    const raw = String(rawQuery || "").trim();
    if (!raw) return { mode: "none", strict: false, tokens: [], text: "" };
    const upper = raw.toUpperCase();
    const hasDelimiter = upper.includes(",") || upper.includes(";");
    const split = upper.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
    if (hasDelimiter && split.length >= 1 && split.every(tok => TICKER_TOKEN_RE.test(tok))) {
      return { mode: "tickerList", strict: true, tokens: Array.from(new Set(split)), text: raw.toLowerCase() };
    }
    if (split.length >= 2 && split.every(tok => TICKER_TOKEN_RE.test(tok))) {
      const hasSet = knownTickers instanceof Set && knownTickers.size > 0;
      const allKnown = hasSet
        ? split.every(tok => knownTickers.has(tok) || knownTickers.has(tok.replace(/-/g, ".")) || knownTickers.has(tok.replace(/\./g, "-")))
        : (raw === upper && split.every(tok => tok.length <= 5));
      if (allKnown) {
        return { mode: "tickerList", strict: false, tokens: Array.from(new Set(split)), text: raw.toLowerCase() };
      }
    }
    return { mode: "substring", strict: false, tokens: [], text: raw.toLowerCase() };
  }

  function matchesExactTicker(stock, ticker) {
    const tk = String(stock.t || "").toUpperCase();
    const tkDash = tk.replace(/\./g, "-");
    const want = String(ticker || "").trim().toUpperCase();
    if (!want) return false;
    const wantDot = want.replace(/-/g, ".");
    return tk === want || tk === wantDot || tkDash === want;
  }

  function matchesSearch(stock, parsed) {
    if (!parsed || parsed.mode === "none") return true;
    const tk = String(stock.t || "").toUpperCase();
    const tkDash = tk.replace(/\./g, "-");
    const q = parsed.text || "";
    const name = String(stock.name || "").toLowerCase();
    const sector = String(stock.sector || "").toLowerCase();
    if (parsed.mode === "tickerList") {
      const exactHit = parsed.tokens.some(tok => matchesExactTicker(stock, tok));
      if (exactHit || parsed.strict) return exactHit;
      return q ? (name.includes(q) || sector.includes(q)) : false;
    }
    return tk.toLowerCase().includes(q) || tkDash.toLowerCase().includes(q) || name.includes(q) || sector.includes(q);
  }

  function filterStocks(stocks, state, todayIso, knownTickers) {
    const exactTicker = String(state.exactTicker || "").trim().toUpperCase();
    const parsed = exactTicker ? null : parseSearchQuery(state.query, knownTickers);
    const windowKey = state.window || "90d";
    const timing = state.timing || "all";
    const sector = state.sector || "";
    const ignoreWindow = Boolean(state.ignoreWindow);
    const maxIso = windowKey === "7d"
      ? addDaysIso(todayIso, 7)
      : windowKey === "30d"
        ? addDaysIso(todayIso, 30)
        : windowKey === "90d"
          ? addDaysIso(todayIso, 90)
          : null;

    return stocks.filter(stock => {
      if (sector && stock.sector !== sector) return false;
      if (timing === "bmo" && stock.time !== "bmo") return false;
      if (timing === "amc" && stock.time !== "amc") return false;
      if (timing === "confirmed" && stock.status !== "confirmed") return false;
      if (exactTicker) {
        if (!matchesExactTicker(stock, exactTicker)) return false;
      } else if (!matchesSearch(stock, parsed)) {
        return false;
      }

      if (ignoreWindow) return true;
      const rel = classifyStockRelativeDate(stock, todayIso);
      if (windowKey === "unscheduled") return rel !== "upcoming";
      if (rel !== "upcoming") return false;
      if (maxIso && stock.date > maxIso) return false;
      return true;
    });
  }

  function groupByDate(stocks) {
    const map = new Map();
    for (const s of stocks) {
      if (!s || !s.date) continue;
      if (!map.has(s.date)) map.set(s.date, []);
      map.get(s.date).push(s);
    }
    const keys = Array.from(map.keys()).sort();
    return keys.map(dateIso => {
      const items = map.get(dateIso);
      items.sort((a, b) => {
        const order = { bmo: 0, amc: 1, tbd: 2 };
        const td = (order[a.time] ?? 2) - (order[b.time] ?? 2);
        if (td !== 0) return td;
        const ea = isFiniteNum(a.elo) ? a.elo : 999999;
        const eb = isFiniteNum(b.elo) ? b.elo : 999999;
        if (ea !== eb) return ea - eb;
        return String(a.t).localeCompare(String(b.t));
      });
      return { date: dateIso, items };
    });
  }

  function buildMonthMatrix(year, monthIndexZero, stocksByDate, todayIso) {
    const first = new Date(Date.UTC(year, monthIndexZero, 1));
    const last = new Date(Date.UTC(year, monthIndexZero + 1, 0));
    const daysInMonth = last.getUTCDate();
    const cells = [];
    const weekendEvents = [];

    // Monday-first weekday grid (0=Mon..4=Fri)
    let firstWeekday = first.getUTCDay(); // 0=Sun..6=Sat
    if (firstWeekday === 0) firstWeekday = 7;
    const leadingBlanks = firstWeekday <= 5 ? firstWeekday - 1 : 0;
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ empty: true, date: null, day: null, isToday: false, items: [] });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(Date.UTC(year, monthIndexZero, day));
      const dow = d.getUTCDay();
      const iso = d.toISOString().slice(0, 10);
      const items = stocksByDate.get(iso) || [];
      if (dow === 0 || dow === 6) {
        if (items.length) weekendEvents.push({ date: iso, items });
        continue;
      }
      cells.push({
        empty: false,
        date: iso,
        day,
        isToday: iso === todayIso,
        isPast: iso < todayIso,
        items,
      });
    }

    while (cells.length % 5 !== 0) {
      cells.push({ empty: true, date: null, day: null, isToday: false, items: [] });
    }
    return { cells, weekendEvents };
  }

  function sortStocks(stocks, sortKey, sortDir) {
    const dir = sortDir === "desc" ? -1 : 1;
    const timeRank = { bmo: 0, amc: 1, tbd: 2 };
    const statusRank = { confirmed: 0, estimated: 1 };
    const cmpVal = (a, b) => {
      if (a === null && b === null) return 0;
      if (a === null) return 1;
      if (b === null) return -1;
      if (typeof a === "number" && typeof b === "number") return (a - b) * dir;
      return String(a).localeCompare(String(b)) * dir;
    };

    return stocks.slice().sort((a, b) => {
      let av = null;
      let bv = null;
      if (sortKey === "t") {
        av = a.t || "";
        bv = b.t || "";
      } else if (sortKey === "sector") {
        av = a.sector || null;
        bv = b.sector || null;
      } else if (sortKey === "date") {
        av = a.date || null;
        bv = b.date || null;
      } else if (sortKey === "time") {
        av = a.date ? (timeRank[a.time] ?? 2) : null;
        bv = b.date ? (timeRank[b.time] ?? 2) : null;
      } else if (sortKey === "status") {
        av = a.status ? (statusRank[a.status] ?? 2) : null;
        bv = b.status ? (statusRank[b.status] ?? 2) : null;
      } else if (sortKey === "epsEst") {
        av = isFiniteNum(a.epsEst) ? a.epsEst : null;
        bv = isFiniteNum(b.epsEst) ? b.epsEst : null;
      } else if (sortKey === "epsPrior") {
        av = isFiniteNum(a.epsPrior) ? a.epsPrior : null;
        bv = isFiniteNum(b.epsPrior) ? b.epsPrior : null;
      } else if (sortKey === "elo") {
        av = isFiniteNum(a.elo) ? a.elo : null;
        bv = isFiniteNum(b.elo) ? b.elo : null;
      } else if (sortKey === "imp10y") {
        av = isFiniteNum(a.imp10y) ? a.imp10y : null;
        bv = isFiniteNum(b.imp10y) ? b.imp10y : null;
      }
      const res = cmpVal(av, bv);
      if (res !== 0) return res;
      return String(a.t || "").localeCompare(String(b.t || ""));
    });
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function countdownLabel(dateIso, todayIso) {
    const diff = daysBetweenIso(todayIso, dateIso);
    if (diff === null) return "";
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    if (diff > 1) return `In ${diff}d`;
    return `${Math.abs(diff)}d ago`;
  }

  function buildAgendaCard(stock, todayIso) {
    const card = el("article", "ec-card");
    const left = el("div", "ec-card-main");
    const top = el("div", "ec-card-top");
    const link = el("a", "ec-ticker-link", stock.t);
    link.href = `/stocks/${encodeURIComponent(stock.slug)}`;
    top.append(link);

    const timePill = el("span", `ec-tag ec-tag--${stock.time || "tbd"}`, timingShortLabel(stock.time));
    timePill.title = timingFullLabel(stock.time);
    top.append(timePill);

    const stCls = stock.status === "confirmed" ? "ec-tag--confirmed" : "ec-tag--estimated";
    top.append(el("span", `ec-tag ${stCls}`, stock.status === "confirmed" ? "Confirmed" : "Estimated"));

    if (stock.quarter) {
      top.append(el("span", "ec-card-qtr", stock.quarter));
    }

    const nameLine = el("div", "ec-card-name", stock.name || stock.t);
    if (stock.sector) {
      nameLine.append(el("span", "ec-card-sector", ` · ${stock.sector}`));
    }
    left.append(top, nameLine);

    const right = el("div", "ec-card-metrics");
    const makeMetric = (lbl, val, cls) => {
      const m = el("div", "ec-metric");
      m.append(el("span", "ec-metric-lbl", lbl), el("strong", `ec-metric-val ${cls || ""}`.trim(), val));
      return m;
    };

    right.append(makeMetric("Est. EPS", formatEps(stock.epsEst)));
    right.append(makeMetric("Prior Yr", formatEps(stock.epsPrior), "is-muted"));
    right.append(makeMetric("Elo", isFiniteNum(stock.elo) ? `#${stock.elo}` : "—", isFiniteNum(stock.elo) && stock.elo <= 50 ? "is-good" : ""));
    const impCls = stock.regime === "lowbar" ? "is-good" : (stock.regime === "perfection" ? "is-bad" : "");
    const impTxt = isFiniteNum(stock.imp10y) ? `${formatSignedPct(stock.imp10y)}/yr` : "—";
    const impMetric = makeMetric("Implied 10Y", impTxt, impCls);
    if (stock.regime && regimeShortLabel(stock.regime)) {
      impMetric.title = `Market Expectations regime: ${regimeShortLabel(stock.regime)}`;
    }
    right.append(impMetric);

    card.append(left, right);
    return card;
  }

  function buildUnscheduledCard(stock) {
    const card = el("article", "ec-card ec-card--unscheduled");
    const left = el("div", "ec-card-main");
    const top = el("div", "ec-card-top");
    const link = el("a", "ec-ticker-link", stock.t);
    link.href = `/stocks/${encodeURIComponent(stock.slug)}`;
    top.append(link, el("span", "ec-tag ec-tag--tbd", stock.date ? "Refresh pending" : "Unscheduled"));
    if (stock.prevDate) {
      top.append(el("span", "ec-card-qtr", `Last reported ${formatDateEnGb(stock.prevDate)}`));
    } else if (stock.date) {
      top.append(el("span", "ec-card-qtr", `Last scheduled ${formatDateEnGb(stock.date)}`));
    }
    const nameLine = el("div", "ec-card-name", stock.name || stock.t);
    if (stock.sector) nameLine.append(el("span", "ec-card-sector", ` · ${stock.sector}`));
    left.append(top, nameLine);

    const right = el("div", "ec-card-metrics");
    const makeMetric = (lbl, val) => {
      const m = el("div", "ec-metric");
      m.append(el("span", "ec-metric-lbl", lbl), el("strong", "ec-metric-val", val));
      return m;
    };
    right.append(makeMetric("Elo", isFiniteNum(stock.elo) ? `#${stock.elo}` : "—"));
    right.append(makeMetric("Implied 10Y", isFiniteNum(stock.imp10y) ? `${formatSignedPct(stock.imp10y)}/yr` : "—"));
    card.append(left, right);
    return card;
  }

  if (typeof module !== "undefined") {
    module.exports = {
      daysBetweenIso,
      addDaysIso,
      formatDateEnGb,
      formatEps,
      formatSignedPct,
      classifyStockRelativeDate,
      parseSearchQuery,
      matchesExactTicker,
      matchesSearch,
      filterStocks,
      groupByDate,
      buildMonthMatrix,
      sortStocks,
    };
  }
  if (typeof document === "undefined") return;

  const init = async () => {
    const statusEl = document.getElementById("ec-status");
    const asOfEl = document.getElementById("ec-asof");
    const staleNoteEl = document.getElementById("ec-stale-note");
    const agendaView = document.getElementById("ec-agenda-view");
    const agendaRoot = document.getElementById("ec-agenda-root");
    const agendaSub = document.getElementById("ec-agenda-sub");
    const showMoreBtn = document.getElementById("ec-show-more");
    const calendarView = document.getElementById("ec-calendar-view");
    const calLabel = document.getElementById("ec-cal-label");
    const calGrid = document.getElementById("ec-cal-grid");
    const calWeekendNote = document.getElementById("ec-cal-weekend-note");
    const calDetail = document.getElementById("ec-cal-detail");
    const calDetailTitle = document.getElementById("ec-cal-detail-title");
    const calDetailCount = document.getElementById("ec-cal-detail-count");
    const calDetailBody = document.getElementById("ec-cal-detail-body");
    const tableView = document.getElementById("ec-table-view");
    const tableBody = document.getElementById("ec-table-body");
    const tableHeaders = Array.from(document.querySelectorAll("#ec-all-table th[data-sort]"));
    const windowTabsEl = document.getElementById("ec-window-tabs");
    const viewBtns = Array.from(document.querySelectorAll("#ec-view-tabs .ec-view-btn"));
    const windowBtns = Array.from(document.querySelectorAll("#ec-window-tabs .ec-pill"));
    const timingBtns = Array.from(document.querySelectorAll("#ec-timing-pills .ec-pill"));
    const searchInput = document.getElementById("ec-search-input");
    const sectorSelect = document.getElementById("ec-sector-select");
    const resetBtn = document.getElementById("ec-reset-btn");

    if (!agendaRoot || !calGrid || !tableBody) return;

    const todayIso = localTodayIso();
    const todayDate = new Date(`${todayIso}T00:00:00Z`);

    const params = new URLSearchParams(window.location.search);
    const initialTicker = (params.get("ticker") || "").trim().toUpperCase();
    const initialQuery = (params.get("q") || initialTicker).trim();
    const paramView = (params.get("view") || "").toLowerCase();
    const paramWindow = (params.get("window") || "").toLowerCase();
    const paramTiming = (params.get("timing") || "").toLowerCase();

    const state = {
      view: VALID_VIEWS.has(paramView) ? paramView : "agenda",
      window: VALID_WINDOWS.has(paramWindow) ? paramWindow : (initialTicker ? "all" : "90d"),
      timing: VALID_TIMINGS.has(paramTiming) ? paramTiming : "all",
      sector: (params.get("sector") || "").trim(),
      query: initialQuery,
      exactTicker: (!params.get("q") && initialTicker) ? initialTicker : "",
      showAllAgenda: false,
      sortKey: "date",
      sortDir: "asc",
      calYear: todayDate.getUTCFullYear(),
      calMonth: todayDate.getUTCMonth(),
      selectedDate: null,
    };

    let payload = null;
    try {
      const resp = await fetch("data/earnings_calendar.json", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      payload = await resp.json();
    } catch (err) {
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = "Could not load earnings schedule right now. Please try again later.";
      }
      return;
    }

    const stocks = Array.isArray(payload.stocks) ? payload.stocks : [];
    const knownTickers = new Set();
    for (const s of stocks) {
      const tk = String(s.t || "").toUpperCase();
      if (tk) {
        knownTickers.add(tk);
        knownTickers.add(tk.replace(/\./g, "-"));
      }
    }
    if (state.exactTicker && !VALID_WINDOWS.has(paramWindow)) {
      const matched = stocks.find(s => matchesExactTicker(s, state.exactTicker));
      if (matched && classifyStockRelativeDate(matched, todayIso) !== "upcoming") {
        state.window = "unscheduled";
      }
    }
    const passedCount = stocks.filter(s => classifyStockRelativeDate(s, todayIso) === "passed").length;
    const upcomingAll = stocks.filter(s => classifyStockRelativeDate(s, todayIso) === "upcoming");

    // Recompute browser-relative KPIs so past dates never count as upcoming
    const d7 = addDaysIso(todayIso, 7);
    const d30 = addDaysIso(todayIso, 30);
    const next7 = upcomingAll.filter(s => s.date <= d7).length;
    const next30 = upcomingAll.filter(s => s.date <= d30).length;
    const confCount = upcomingAll.filter(s => s.status === "confirmed").length;

    const countsByDay = new Map();
    for (const s of upcomingAll) {
      countsByDay.set(s.date, (countsByDay.get(s.date) || 0) + 1);
    }
    let peakDate = null;
    let peakCount = 0;
    for (const [d, c] of countsByDay.entries()) {
      if (c > peakCount || (c === peakCount && (!peakDate || d < peakDate))) {
        peakDate = d;
        peakCount = c;
      }
    }

    const setTxt = (id, text) => {
      const node = document.getElementById(id);
      if (node) node.textContent = text;
    };
    setTxt("ec-kpi-7d", String(next7));
    setTxt("ec-kpi-30d", String(next30));
    setTxt("ec-kpi-cov", `${upcomingAll.length}/${stocks.length}`);
    setTxt("ec-kpi-conf", `${confCount} confirmed · ${Math.max(0, upcomingAll.length - confCount)} est.`);
    setTxt("ec-kpi-peak", peakDate ? formatDateEnGb(peakDate, { day: "numeric", month: "short", timeZone: "UTC" }) : "—");
    setTxt("ec-kpi-peak-sub", peakDate ? `${peakCount} covered stocks` : "No scheduled cluster");

    if (asOfEl) {
      const srcLabel = Array.isArray(payload.sources) && payload.sources.length
        ? payload.sources.map(s => s === "nasdaq" ? "Nasdaq" : (s === "yahoo" ? "Yahoo Finance" : s)).join(" & ")
        : "Public schedule";
      asOfEl.textContent = `${srcLabel} · As of ${formatDateEnGb(payload.asOf)} · ${stocks.length} covered stocks`;
    }
    if (staleNoteEl) {
      if (passedCount > 0) {
        staleNoteEl.hidden = false;
        staleNoteEl.textContent = `${passedCount} stock${passedCount === 1 ? " has" : "s have"} a scheduled date earlier than today (refresh pending) and moved out of Upcoming views.`;
      } else {
        staleNoteEl.hidden = true;
      }
    }

    // Populate sector select
    if (sectorSelect) {
      const sectors = Array.from(new Set(stocks.map(s => s.sector).filter(Boolean))).sort();
      for (const sec of sectors) {
        const opt = el("option", "", sec);
        opt.value = sec;
        sectorSelect.append(opt);
      }
      if (state.sector && sectors.includes(state.sector)) {
        sectorSelect.value = state.sector;
      } else {
        state.sector = "";
      }
    }
    if (searchInput) searchInput.value = state.query;

    // Default calendar month to earliest upcoming scheduled date if current month is empty
    const hasCurrentMonthEvents = upcomingAll.some(s => {
      const ym = s.date.slice(0, 7);
      return ym === `${state.calYear}-${String(state.calMonth + 1).padStart(2, "0")}`;
    });
    if (!hasCurrentMonthEvents && upcomingAll.length) {
      const firstDate = upcomingAll[0].date;
      const fd = new Date(`${firstDate}T00:00:00Z`);
      state.calYear = fd.getUTCFullYear();
      state.calMonth = fd.getUTCMonth();
    }

    const syncUrl = () => {
      const next = new URLSearchParams();
      if (state.view !== "agenda") next.set("view", state.view);
      if (state.window !== "90d") next.set("window", state.window);
      if (state.timing !== "all") next.set("timing", state.timing);
      if (state.sector) next.set("sector", state.sector);
      if (state.exactTicker) next.set("ticker", state.exactTicker);
      else if (state.query) next.set("q", state.query);
      const qs = next.toString();
      const targetUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
      window.history.replaceState(null, "", targetUrl);
    };

    const syncControls = () => {
      viewBtns.forEach(btn => {
        const active = btn.dataset.view === state.view;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      if (windowTabsEl) {
        windowTabsEl.hidden = state.view === "calendar";
      }
      windowBtns.forEach(btn => {
        const active = btn.dataset.window === state.window;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      timingBtns.forEach(btn => {
        const active = btn.dataset.timing === state.timing;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      if (agendaView) agendaView.hidden = state.view !== "agenda";
      if (calendarView) calendarView.hidden = state.view !== "calendar";
      if (tableView) tableView.hidden = state.view !== "table";
    };

    const renderAgenda = filtered => {
      if (state.window === "unscheduled") {
        if (agendaSub) agendaSub.textContent = "Covered stocks without an upcoming scheduled date (or awaiting deploy refresh).";
        const shown = state.showAllAgenda ? filtered : filtered.slice(0, AGENDA_INITIAL_LIMIT);
        const grid = el("div", "ec-day-list");
        if (!shown.length) {
          agendaRoot.replaceChildren(el("p", "ec-empty-msg", "No unscheduled stocks match your filters."));
        } else {
          shown.forEach(s => grid.append(buildUnscheduledCard(s)));
          agendaRoot.replaceChildren(grid);
        }
        if (showMoreBtn) {
          showMoreBtn.hidden = filtered.length <= AGENDA_INITIAL_LIMIT;
          showMoreBtn.textContent = state.showAllAgenda ? "Show fewer" : `Show all (${filtered.length})`;
        }
        return;
      }

      if (agendaSub) agendaSub.textContent = "Grouped chronologically with consensus EPS, Elo rank, and implied 10Y EPS growth bar.";
      const shown = state.showAllAgenda ? filtered : filtered.slice(0, AGENDA_INITIAL_LIMIT);
      if (!shown.length) {
        agendaRoot.replaceChildren(el("p", "ec-empty-msg", "No upcoming earnings match your active filters. Try widening the time window or switching to All Upcoming."));
        if (showMoreBtn) showMoreBtn.hidden = true;
        return;
      }

      const groups = groupByDate(shown);
      const frag = document.createDocumentFragment();
      for (const grp of groups) {
        const sec = el("div", "ec-day-group");
        const head = el("div", "ec-day-head");
        const title = el("h3", "ec-day-title", formatDateEnGb(grp.date, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }));
        const cd = countdownLabel(grp.date, todayIso);
        if (cd) title.append(el("span", "ec-day-countdown", cd));
        const cnt = el("span", "ec-day-count", `${grp.items.length} report${grp.items.length === 1 ? "" : "s"}`);
        head.append(title, cnt);
        const list = el("div", "ec-day-list");
        grp.items.forEach(s => list.append(buildAgendaCard(s, todayIso)));
        sec.append(head, list);
        frag.append(sec);
      }
      agendaRoot.replaceChildren(frag);

      if (showMoreBtn) {
        showMoreBtn.hidden = filtered.length <= AGENDA_INITIAL_LIMIT;
        showMoreBtn.textContent = state.showAllAgenda ? "Show fewer" : `Show all (${filtered.length})`;
      }
    };

    const renderCalendarDetail = (dateIso, stocksByDate) => {
      const items = stocksByDate.get(dateIso) || [];
      if (!items.length) {
        calDetail.hidden = true;
        return;
      }
      calDetail.hidden = false;
      calDetailTitle.textContent = formatDateEnGb(dateIso, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
      calDetailCount.textContent = `${items.length} covered stock${items.length === 1 ? "" : "s"}`;
      const list = el("div", "ec-day-list");
      items.slice().sort((a, b) => (a.elo || 999999) - (b.elo || 999999) || a.t.localeCompare(b.t)).forEach(s => {
        list.append(buildAgendaCard(s, todayIso));
      });
      calDetailBody.replaceChildren(list);
    };

    const renderCalendar = () => {
      const calFiltered = filterStocks(stocks, { ...state, ignoreWindow: true }, todayIso, knownTickers)
        .filter(s => classifyStockRelativeDate(s, todayIso) === "upcoming");
      const byDate = new Map();
      for (const s of calFiltered) {
        if (!byDate.has(s.date)) byDate.set(s.date, []);
        byDate.get(s.date).push(s);
      }

      if (calLabel) {
        calLabel.textContent = new Date(Date.UTC(state.calYear, state.calMonth, 1))
          .toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
      }

      const { cells, weekendEvents } = buildMonthMatrix(state.calYear, state.calMonth, byDate, todayIso);
      const frag = document.createDocumentFragment();
      for (const cell of cells) {
        if (cell.empty) {
          frag.append(el("div", "ec-cal-cell ec-cal-cell--empty"));
          continue;
        }
        const btn = el("button", "ec-cal-cell");
        btn.type = "button";
        if (cell.isToday) btn.classList.add("is-today");
        if (cell.isPast) btn.classList.add("is-past");
        if (cell.items.length) btn.classList.add("has-events");
        if (cell.items.length >= 15) btn.classList.add("is-heavy");
        else if (cell.items.length >= 5) btn.classList.add("is-busy");
        if (state.selectedDate === cell.date) btn.classList.add("is-selected");
        btn.setAttribute("aria-label", `${formatDateEnGb(cell.date)}: ${cell.items.length} report${cell.items.length === 1 ? "" : "s"}`);

        const head = el("div", "ec-cal-cell-head");
        head.append(el("span", "ec-cal-day", String(cell.day)));
        if (cell.items.length) {
          head.append(el("span", "ec-cal-badge", String(cell.items.length)));
        }
        btn.append(head);

        if (cell.items.length) {
          const preview = el("div", "ec-cal-chips");
          cell.items.slice(0, 3).forEach(s => {
            preview.append(el("span", "ec-cal-chip", s.t));
          });
          if (cell.items.length > 3) {
            preview.append(el("span", "ec-cal-more", `+${cell.items.length - 3}`));
          }
          btn.append(preview);
        }

        btn.addEventListener("click", () => {
          state.selectedDate = cell.date;
          renderCalendar();
        });
        frag.append(btn);
      }
      calGrid.replaceChildren(frag);

      if (calWeekendNote) {
        if (weekendEvents.length) {
          calWeekendNote.hidden = false;
          const desc = weekendEvents.map(w => `${formatDateEnGb(w.date, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}: ${w.items.map(i => i.t).join(", ")}`).join(" · ");
          calWeekendNote.textContent = `Weekend reports: ${desc}`;
        } else {
          calWeekendNote.hidden = true;
        }
      }

      if (state.selectedDate && byDate.has(state.selectedDate)) {
        renderCalendarDetail(state.selectedDate, byDate);
      } else {
        calDetail.hidden = true;
      }
    };

    const renderTable = () => {
      const tableFiltered = filterStocks(stocks, state, todayIso, knownTickers);
      const sorted = sortStocks(tableFiltered, state.sortKey, state.sortDir);
      const frag = document.createDocumentFragment();
      for (const s of sorted) {
        const tr = el("tr", "ec-row");
        const tdStock = el("td", "ec-cell-stock");
        const a = el("a", "ec-ticker-link", s.t);
        a.href = `/stocks/${encodeURIComponent(s.slug)}`;
        tdStock.append(a, el("span", "ec-company-sub", s.name || ""));

        const rel = classifyStockRelativeDate(s, todayIso);
        const dateTxt = rel === "upcoming"
          ? formatDateEnGb(s.date)
          : (rel === "passed" ? `${formatDateEnGb(s.date)}*` : "—");
        const tdDate = el("td", "is-mono ec-cell-date", dateTxt);
        if (rel === "passed") tdDate.title = "Date has passed; awaiting deploy refresh";

        const impTxt = isFiniteNum(s.imp10y) ? `${formatSignedPct(s.imp10y)}/yr` : "—";
        const impCls = s.regime === "lowbar" ? "is-good" : (s.regime === "perfection" ? "is-bad" : "");

        tr.append(
          tdStock,
          el("td", "ec-col-sector", s.sector || "—"),
          tdDate,
          el("td", "ec-col-time", rel === "upcoming" ? timingShortLabel(s.time) : "—"),
          el("td", "ec-col-status", rel === "upcoming" ? (s.status === "confirmed" ? "Confirmed" : "Est.") : (rel === "passed" ? "Pending" : "—")),
          el("td", "is-num is-mono ec-col-eps", rel === "upcoming" ? formatEps(s.epsEst) : "—"),
          el("td", "is-num is-mono ec-col-prior", rel === "upcoming" ? formatEps(s.epsPrior) : "—"),
          el("td", "is-num is-mono ec-col-elo", isFiniteNum(s.elo) ? `#${s.elo}` : "—"),
          el("td", `is-num is-mono ec-col-imp ${impCls}`.trim(), impTxt)
        );
        frag.append(tr);
      }
      tableBody.replaceChildren(frag);
      tableHeaders.forEach(th => {
        const active = th.dataset.sort === state.sortKey;
        th.setAttribute("aria-sort", active ? (state.sortDir === "asc" ? "ascending" : "descending") : "none");
      });
      return sorted.length;
    };

    const render = () => {
      syncControls();
      syncUrl();
      const filtered = filterStocks(stocks, state, todayIso, knownTickers);
      if (state.view === "agenda") {
        renderAgenda(filtered);
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = state.window === "unscheduled"
            ? `Showing ${filtered.length} unscheduled or pending stock${filtered.length === 1 ? "" : "s"}.`
            : `Showing ${filtered.length} upcoming earnings call${filtered.length === 1 ? "" : "s"}.`;
        }
      } else if (state.view === "calendar") {
        renderCalendar();
        if (statusEl) statusEl.hidden = true;
      } else {
        const count = renderTable();
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = `Showing ${count} of ${stocks.length} covered stocks.`;
        }
      }
    };

    viewBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        state.view = btn.dataset.view || "agenda";
        render();
      });
    });

    windowBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        state.window = btn.dataset.window || "90d";
        state.showAllAgenda = false;
        render();
      });
    });

    timingBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        state.timing = btn.dataset.timing || "all";
        state.showAllAgenda = false;
        render();
      });
    });

    if (searchInput) {
      let timer = null;
      searchInput.addEventListener("input", () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          state.exactTicker = "";
          state.query = searchInput.value.trim();
          state.showAllAgenda = false;
          render();
        }, 120);
      });
    }

    if (sectorSelect) {
      sectorSelect.addEventListener("change", () => {
        state.sector = sectorSelect.value;
        state.showAllAgenda = false;
        render();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.window = "90d";
        state.timing = "all";
        state.sector = "";
        state.query = "";
        state.exactTicker = "";
        state.showAllAgenda = false;
        state.selectedDate = null;
        if (searchInput) searchInput.value = "";
        if (sectorSelect) sectorSelect.value = "";
        render();
      });
    }

    if (showMoreBtn) {
      showMoreBtn.addEventListener("click", () => {
        state.showAllAgenda = !state.showAllAgenda;
        render();
      });
    }

    const shiftMonth = delta => {
      const d = new Date(Date.UTC(state.calYear, state.calMonth + delta, 1));
      state.calYear = d.getUTCFullYear();
      state.calMonth = d.getUTCMonth();
      state.selectedDate = null;
      renderCalendar();
    };
    document.getElementById("ec-cal-prev")?.addEventListener("click", () => shiftMonth(-1));
    document.getElementById("ec-cal-next")?.addEventListener("click", () => shiftMonth(1));
    document.getElementById("ec-cal-today")?.addEventListener("click", () => {
      state.calYear = todayDate.getUTCFullYear();
      state.calMonth = todayDate.getUTCMonth();
      state.selectedDate = null;
      renderCalendar();
    });

    tableHeaders.forEach(th => {
      th.tabIndex = 0;
      const activateSort = () => {
        const key = th.dataset.sort;
        if (!key) return;
        if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        else {
          state.sortKey = key;
          state.sortDir = key === "epsEst" || key === "epsPrior" || key === "imp10y" ? "desc" : "asc";
        }
        renderTable();
      };
      th.addEventListener("click", activateSort);
      th.addEventListener("keydown", ev => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          activateSort();
        }
      });
    });

    render();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
