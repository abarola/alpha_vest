(() => {
  const panel = document.getElementById("momentum");
  if (!panel) return;
  const offlineData = document.getElementById("momentum-data");
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const validDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d))
    && new Date(d).toISOString().startsWith(d);
  const date = d => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  function node(tag, name, text) {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function button(label, action) {
    const b = node("button", "", label);
    b.type = "button";
    b.addEventListener("click", action);
    return b;
  }
  // Allowlisted tracked research rows. Recompute every comparison from
  // signed gaps and fall back to the overview on inconsistent coverage.
  function trackedRows({tracked, latest, older, groups}, total) {
    if (!Array.isArray(tracked) || tracked.length !== total) return null;
    const seen = new Set();
    const rows = [];
    let olderCount = 0;
    for (const item of tracked) {
      const {ticker, gaps, day = latest} = item || {};
      if (typeof ticker !== "string" || !/^[a-z0-9.^=-]{1,20}$/i.test(ticker) ||
          seen.has(ticker) || !Array.isArray(gaps) || gaps.length !== 3 ||
          !gaps.every(Number.isFinite) || !validDay(day) || day > latest) return null;
      if (day < latest) olderCount++;
      seen.add(ticker);
      const signals = gaps.map(Math.sign);
      rows.push({name:ticker, day, gaps, signals, score:signals.filter(n => n > 0).length});
    }
    if (olderCount !== older) return null;
    for (const group of groups) {
      const members = rows.filter(r => r.score === group.score);
      if (members.length !== group.count || group.above.some((n, i) =>
        members.filter(r => r.signals[i] > 0).length !== n ||
        members.filter(r => r.signals[i] === 0).length !== group.ties[i])) return null;
    }
    return rows;
  }
  function render(data, details = false, selected = null) {

    const { groups, latest, report, short, long, older } = data;
    if (data.version !== 1 || !validDay(latest) || !validDay(report) || !count(short) || !count(long)
        || !short || short >= long || groups.length !== 4 || !groups.every((g, i) =>
          g.score === i && count(g.count) && g.above.length === 3 && g.ties.length === 3 &&
          g.above.every((n, k) => count(n) && count(g.ties[k]) && n + g.ties[k] <= g.count)
          && g.above.reduce((a,b) => a + b, 0) === i * g.count)) throw Error("Invalid snapshot");
    const total = groups.reduce((sum,g) => sum + g.count, 0);
    if (!total || !count(older) || older >= total || (!offlineData && "assets" in data)) throw Error("Invalid coverage");
    const tickers = offlineData ? data.assets : trackedRows(data, total);
    const labels = ["Strong negative", "Negative", "Positive", "Strong positive"];
    const comparisons = ["Price vs " + short + "D", "Price vs " + long + "D", short + "D vs " + long + "D"];
    const columns = details ? ["Ticker", "Score", ...comparisons, "Observed"] : ["Score", "Assets", ...comparisons];
    const rows = details ? tickers : groups.map(g => ({
      score: g.score, count: g.count, ties: g.ties,
      gaps: g.above.map(n => g.count ? n / g.count * 100 : null),
    }));
    const dateLine = node("p", "mom-meta", total + " tracked assets   ·   Latest prices " + date(latest) + "   ·   Report " + date(report));
    const cards = node("div", "mom-cards");
    const bar = node("div", "mom-bar");
    bar.setAttribute("aria-hidden", "true");
    let filter = selected, sort = details ? 1 : 0, direction = 1;
    const views = node("div", "mom-views");
    if (tickers) {
      views.setAttribute("role", "group");
      views.setAttribute("aria-label", "Momentum view");
      ["Overview", "Ticker details"].forEach((label, index) => {
        const target = index === 1;
        const choice = button(label, () => {
          if (details === target) return;
          render(data, target);
          panel.querySelector(".mom-views [aria-pressed=true]").focus({preventScroll:true});
        });
        choice.setAttribute("aria-pressed", String(details === target));
        views.append(choice);
      });
    }
    const tools = node("div", "mom-tools");
    const info = node("span", "mom-info");
    info.setAttribute("role", "status");
    const reset = button("Reset", () => {
      filter = null;
      sort = details ? 1 : 0;
      direction = 1;
      search.value = "";
      draw();
    });
    const search = node("input");
    search.type = "search";
    search.placeholder = "Find ticker";
    search.setAttribute("aria-label", "Find ticker");
    search.addEventListener("input", draw);
    const select = node("select");
    select.setAttribute("aria-label", "Sort momentum");
    columns.forEach((name, i) => {
      for (const dir of [1,-1]) select.add(new Option(name + (dir === 1 ? " ↑" : " ↓"), i + "/" + dir));
    });
    select.onchange = () => { [sort, direction] = select.value.split("/").map(Number); draw(); };
    if (details) tools.append(search);
    tools.append(info, select, reset);
    const scroll = node("div", "mom-scroll");
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", "Momentum heatmap");
    const table = node("table");
    table.setAttribute("aria-label", details ? "Percentage gaps by asset" : "Share above each moving average by score");
    const header = table.createTHead().insertRow();
    const body = table.createTBody();
    columns.forEach((label, index) => {
      const th = node("th");
      th.scope = "col";
      th.append(button(label, () => {
        direction = sort === index ? -direction : 1;
        sort = index;
        draw();
      }));
      header.append(th);
    });
    scroll.append(table);
    groups.forEach(g => {
      const b = button("", () => {
        if (tickers && !details) {
          render(data, true, g.score);
          panel.querySelector(".mom-info").focus({preventScroll:true});
          panel.querySelector(".mom-tools").scrollIntoView({block:"nearest"});
          return;
        }
        filter = filter === g.score ? null : g.score;
        search.value = "";
        draw();
      });
      b.dataset.score = g.score;
      b.append(node("span", "", g.score + "/3 · " + labels[g.score]),
        node("strong", "", (100*g.count/total).toFixed(1) + "%"),node("small", "", g.count + " of " + total));
      b.title = (tickers && !details ? "View tickers scoring " : "Filter by ") + g.score + "/3";
      b.disabled = !g.count;
      cards.append(b);
      const slice = node("i");
      slice.dataset.score = g.score;
      slice.style.flexGrow = g.count;
      bar.append(slice);
    });
    const values = r => details ? [r.name, r.score, ...r.gaps, r.day] : [r.score, r.count, ...r.gaps];
    function compare(a, b) {
      const x = values(a)[sort], y = values(b)[sort];
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      const delta = typeof x === "string" ? x.localeCompare(y) : x - y;
      return direction * (delta || (details && sort === 1 ?
        a.gaps[2] - b.gaps[2] || a.gaps[1] - b.gaps[1] : 0));
    }
    function draw() {
      const shown = rows.filter(r => (filter === null || r.score === filter)
        && (!details || r.name.toUpperCase().includes(search.value.trim().toUpperCase()))).sort(compare);
      info.textContent = (details ? shown.length + " assets" : "Share passing each test") +
        (filter === null ? " · All scores" : " · " + filter + "/3");
      select.value = sort + "/" + direction;
      [...cards.children].forEach((el,i) => el.setAttribute("aria-pressed", String(filter === i)));
      [...header.cells].forEach((el,i) => el.setAttribute("aria-sort", sort === i ?
        (direction === 1 ? "ascending" : "descending") : "none"));
      body.replaceChildren();
      for (const r of shown) {
        const tr = body.insertRow();
        tr.dataset.score = r.score;
        const identity = tr.insertCell();
        if (details) {
          identity.append(node("span", "mom-name", r.name));
          const toggle = button(r.name, () => {
            const expanded = tr.classList.toggle("mom-expanded");
            toggle.setAttribute("aria-expanded", String(expanded));
          });
          toggle.className = "mom-toggle";
          toggle.setAttribute("aria-expanded", "false");
          identity.append(toggle);
          if (r.day < latest) identity.append(node("small", "mom-warn", "Earlier quote"));
        } else identity.textContent = r.score + "/3";
        const secondary = tr.insertCell();
        secondary.textContent = details ? r.score + "/3" : r.count;
        if (!details) secondary.append(node("span", "mom-unit", r.count === 1 ? " asset" : " assets"));
        (details ? secondary : identity).className = "mom-score";
        r.gaps.forEach((x,i) => {
          const td = tr.insertCell();
          td.dataset.label = comparisons[i];
          if (x == null) { td.textContent = "—"; return; }
          const signal = details ? r.signals[i] : Math.sign(x - 50);
          const intensity = details ? Math.abs(x) / 20 : Math.abs(x - 50) / 50;
          const sign = details && signal !== 0 ? (signal > 0 ? "+" : "−") : "";
          const digits = details && signal && Math.abs(x) < .05 ? "<0.05" : Math.abs(x).toFixed(1);
          const heat = node("span", "mom-heat", sign + digits + "%");
          heat.dataset.sign = signal;
          heat.style.setProperty("--intensity", .09 + .24 * Math.min(intensity,1));
          td.append(heat);
          if (!details && r.ties[i]) td.append(node("small", "", r.ties[i] + " tied"));
        });
        if (details) {
          const day = tr.insertCell();
          day.dataset.label = "Observed";
          day.textContent = date(r.day);

        }
      }
      if (!shown.length) {
        const empty = body.insertRow().insertCell();
        empty.colSpan = columns.length;
        empty.textContent = "No matches. Reset to see all scores.";
      }
      scroll.scrollTop = 0;
    }
    info.tabIndex = -1;
    const note = details
      ? "Select a score to filter. Gaps are signed percentages. Positive tests earn one point each. Deeper shading indicates a larger gap, capped at 20%. D = trading observations."
      : (tickers ? "Select a score to see its tickers. " : "Select a score to filter. ") +
        "Cells show the share above each moving average. Teal means above 50%, coral below. D = days.";
    panel.replaceChildren(dateLine, cards, bar, node("p", "mom-note", note), tools, scroll);
    if (tickers) {
      dateLine.after(views);
      if (!offlineData) views.after(node("p", "mom-note",
        "Research list including watchlist names. Each ticker counts once. Inclusion does not indicate ownership."));
    }
    if (older) dateLine.append(node("strong", "mom-warn", " · " + older + " earlier quotes included"));
    draw();
    panel.closest("figure")?.classList.add("mom-ready");
  }
  // The private preview is available only on the two local origins.
  function attachPrivatePreview() {
    const preview = "http://127.0.0.1:8793";
    if (![preview, "http://127.0.0.1:56360"].includes(location.origin)) return;
    const frame = node("iframe");
    frame.title = "Private price momentum";
    frame.sandbox = "allow-scripts";
    frame.referrerPolicy = "origin";
    frame.style.cssText = "width:100%;height:1px;display:block;border:0;opacity:0";
    frame.src = preview + "/private-momentum";
    const status = node("p", "mom-note", "Connecting to private ticker details…");
    const timer = setTimeout(() => {
      status.textContent = "Ticker details are offline. Start python3 Portfolio_analysis/serve_private_preview.py and reload.";
    }, 3500);
    window.addEventListener("message", event => {
      if (event.source !== frame.contentWindow || event.origin !== "null") return;
      const height = event.data?.momentumHeight;
      if (!Number.isInteger(height) || height <= 2 || height >= 10000) return;
      clearTimeout(timer);
      // Moving the iframe would reload it and reset the selected score.
      for (const child of [...panel.children]) if (child !== frame) child.remove();
      frame.style.height = height + "px";
      frame.style.opacity = "1";
      panel.closest("figure")?.classList.add("mom-ready");
    });
    // Keep the frame near the chart heading so browsers do not defer sizing it below the fold.
    panel.prepend(frame, status);
  }
  let latestData = null;
  window.addEventListener("bayesdemon:focus-ticker", (event) => {
    const detail = event.detail || {};
    if (detail.cardId && detail.cardId !== "chart-stock_momentum_dashboard") return;
    if (!latestData) return;
    const want = String(detail.ticker || "").trim().toUpperCase();
    if (!want) return;
    render(latestData, true, null);
    const searchInput = panel.querySelector('input[type="search"]');
    if (searchInput) {
      searchInput.value = want;
      searchInput.dispatchEvent(new Event("input"));
    }
  });
  async function load() {
    if (offlineData) {
      latestData = JSON.parse(offlineData.textContent);
      return render(latestData);
    }
    try {
      const response = await fetch("data/momentum.json?v=20261212f", {cache: "no-cache"});
      if (!response.ok) throw Error("Missing snapshot");
      latestData = await response.json();
      render(latestData);
    } catch {
      panel.replaceChildren(node("p", "mom-note", "Interactive momentum data unavailable."));
    }
    attachPrivatePreview();
  }
  if (window.onFirstSectionOpen && !offlineData) window.onFirstSectionOpen("portfolio", load);
  else load();
})();
