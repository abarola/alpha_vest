// Keep existing fragment URLs usable from bookmarks, stock pages and chart controls.
(() => {
  const overview = document.getElementById("overview");
  const sections = [...document.querySelectorAll("main > [id]")];
  const HOME_TITLE = "BayesDemon — Quantitative Stock & Macro Research";
  const titles = new Map(sections.map(section => [
    section, section === overview ? HOME_TITLE : section.querySelector("h2").textContent + " | BayesDemon",
  ]));
  // Each report can initialize on its first visit, including a direct bookmark.
  window.onFirstSectionOpen = (id, initialize) => {
    const section = document.getElementById(id);
    if (!section) return;
    if (section.hidden) section.addEventListener("sectionopen", initialize, { once: true });
    else initialize();
  };
  function hashTargetId() {
    return location.hash.slice(1).split("?")[0];
  }
  function showSection(event) {
    const id = hashTargetId();
    const target = id ? document.getElementById(id) : null;
    const selected = target?.closest("main > [id]") || overview;
    for (const section of sections) section.hidden = section !== selected;
    selected.dispatchEvent(new Event("sectionopen"));
    document.title = titles.get(selected);
    if (event) {
      const heading = selected.querySelector("h1, h2");
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    if (target && target !== selected) target.scrollIntoView({ behavior: "instant" });
    else window.scrollTo({ top: 0, behavior: "instant" });
  }
  showSection();
  // Some chart fragments are assigned only when the gallery mounts.
  if (hashTargetId() && !document.getElementById(hashTargetId())) {
    document.addEventListener("DOMContentLoaded", () => requestAnimationFrame(() => showSection()));
  }
  window.addEventListener("hashchange", showSection);

  async function loadMacro() {
    const status = document.getElementById("brief-macro-date");
    const format = (day) => {
      if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
      const date = new Date(day);
      if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(day)) return null;
      return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    };
    try {
      const response = await fetch("data/macro_summary.json", { cache: "no-cache" });
      if (!response.ok) throw new Error("Missing macro snapshot");
      const data = await response.json();
      const generated = format(data.generated_at);
      if (!Array.isArray(data.metrics) || !generated) throw new Error("Invalid macro snapshot");
      let available = 0;
      for (const id of ["ism", "vix", "oil"]) {
        const metric = data.metrics.find(item => item?.id === id);
        const date = format(metric?.date);
        if (!date || !Number.isFinite(metric.value) || metric.date > data.generated_at) continue;
        const output = document.getElementById("brief-" + id);
        output.previousElementSibling.querySelector("small").textContent = date;
        const alert = id === "ism" ? metric.value < 50
          : Number.isFinite(metric.quantile) && metric.quantile > 90 && metric.quantile <= 100;
        output.textContent = (id === "oil" ? "$" : "") + metric.value.toFixed(id === "ism" ? 1 : 2);
        const context = document.createElement("small");
        if (id === "ism") {
          context.textContent = alert ? "Contraction" : metric.value === 50 ? "Neutral" : "Expansion";
        } else if (Number.isFinite(metric.quantile) && metric.quantile >= 0 && metric.quantile <= 100) {
          context.textContent = alert ? "Top 10% of history" : "Percentile " + metric.quantile.toFixed(1);
        }
        if (alert) output.classList.add("brief-alert");
        if (context.textContent) output.append(context);
        available++;
      }
      status.textContent = available ? "Snapshot · " + generated : "Macro data unavailable";
      const verdictEl = document.getElementById("brief-macro-verdict");
      if (verdictEl && available) {
        const byId = new Map(data.metrics.filter(m => m && m.id).map(m => [m.id, m]));
        const watch = [];
        const calm = [];
        const ism = byId.get("ism");
        if (ism && Number.isFinite(ism.value)) {
          if (ism.value < 50) watch.push("factory activity contracting");
          else calm.push("industry expanding");
        }
        const vix = byId.get("vix");
        if (vix && Number.isFinite(vix.quantile)) {
          if (vix.quantile > 90) watch.push("elevated market fear (VIX)");
          else if (vix.quantile > 80) watch.push("higher volatility");
          else calm.push("calm volatility");
        }
        const oil = byId.get("oil");
        if (oil && Number.isFinite(oil.quantile) && oil.quantile > 90) watch.push("high oil prices");
        const hy = byId.get("hy_spread");
        if (hy && Number.isFinite(hy.quantile) && hy.quantile > 80) watch.push("wider credit spreads");
        const erp = byId.get("equity_rp");
        if (erp && Number.isFinite(erp.quantile) && erp.quantile < 10) watch.push("thin equity cushion");
        const ts = byId.get("treasury_spread");
        if (ts && Number.isFinite(ts.value) && ts.value < 0) watch.push("inverted yield curve");

        let state = "calm";
        let text = "Broadly calm macro backdrop with no extreme stress signals.";
        if (watch.length >= 2) {
          state = watch.some(w => w.includes("contracting") || w.includes("fear") || w.includes("inverted")) ? "bad" : "warn";
          const prefix = calm.length ? `${calm.join(" & ")} · watch ` : "Watch ";
          text = prefix.charAt(0).toUpperCase() + prefix.slice(1) + watch.slice(0, 2).join(" & ") + ".";
        } else if (watch.length === 1) {
          state = "warn";
          const prefix = calm.length ? `${calm.join(" & ")} · watch ` : "Watch ";
          text = prefix.charAt(0).toUpperCase() + prefix.slice(1) + watch[0] + ".";
        } else if (calm.length) {
          state = "good";
          const joined = calm.join(" & ");
          text = joined.charAt(0).toUpperCase() + joined.slice(1) + "; no major stress alerts.";
        }
        verdictEl.dataset.state = state;
        verdictEl.textContent = text;
        verdictEl.hidden = false;
      }
    } catch {
      status.textContent = "Macro data unavailable";
    }
  }
  loadMacro();

  async function loadFedWatch() {
    const dateEl = document.getElementById("brief-fomc-date");
    const valEl = document.getElementById("brief-fomc");
    if (!dateEl || !valEl) return;
    const format = (day) => {
      if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
      const date = new Date(day + "T00:00:00Z");
      if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(day)) return null;
      return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    };
    const daysBetween = (fromIso, toIso) =>
      Math.round((Date.parse(toIso + "T00:00:00Z") - Date.parse(fromIso + "T00:00:00Z")) / 86400000);
    try {
      const response = await fetch("data/fedwatch.json", { cache: "no-cache" });
      if (!response.ok) throw new Error("Missing FedWatch data");
      const data = await response.json();
      if (!data || data.schema_version !== 1 || !data.next_meeting || typeof data.next_meeting !== "object") {
        throw new Error("Invalid FedWatch data");
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      const asOfIso = format(data.as_of) ? data.as_of : null;
      const isAgeStale = Boolean(asOfIso && daysBetween(asOfIso, todayIso) > 7);

      let chosen = data.next_meeting;
      let rolledOver = false;
      if (format(chosen.meeting_date) && chosen.meeting_date < todayIso && Array.isArray(data.meetings)) {
        const upcoming = data.meetings.find(m => m && format(m.meeting_date) && m.meeting_date >= todayIso);
        if (upcoming) {
          chosen = upcoming;
          rolledOver = true;
        }
      }

      const meetingDate = format(chosen.meeting_date);
      const validProb = Number.isFinite(chosen.probability_pct) && chosen.probability_pct >= 0 && chosen.probability_pct <= 100;
      const validLabel = typeof chosen.decision_label === "string" && chosen.decision_label.trim().length > 0;
      if (!meetingDate || !validLabel || !validProb) {
        throw new Error("Invalid FedWatch meeting");
      }

      const diffDays = daysBetween(todayIso, chosen.meeting_date);
      const staleFlag = isAgeStale || rolledOver || diffDays < 0;
      if (diffDays < 0) {
        dateEl.textContent = `${meetingDate} · update overdue`;
      } else {
        const countdown = diffDays === 0 ? "today" : `in ${diffDays}d`;
        dateEl.textContent = `${meetingDate} · ${countdown}${staleFlag ? " · stale" : ""}`;
      }

      const displayLabel = rolledOver && typeof chosen.cumulative_label === "string" && chosen.cumulative_label.trim()
        ? chosen.cumulative_label
        : chosen.decision_label;
      if (typeof chosen.target_range_label === "string" && chosen.target_range_label.trim()) {
        const context = document.createElement("small");
        context.textContent = `${chosen.probability_pct.toFixed(1)}% · ${chosen.target_range_label}`;
        valEl.replaceChildren(document.createTextNode(`${displayLabel} `), context);
      } else {
        valEl.textContent = displayLabel;
      }
    } catch {
      dateEl.textContent = "Unavailable";
      valEl.textContent = "—";
    }
  }
  loadFedWatch();

  document.addEventListener("rankings-ready", ({ detail: findMatches }) => {
    const form = document.getElementById("company-search");
    const input = form.querySelector("input");
    const results = document.getElementById("ticker-results");
    if (!findMatches) {
      input.placeholder = "Ticker search unavailable";
      return;
    }
    function row(entry) {
      const link = document.createElement("a");
      link.href = entry.href;
      const rank = document.createElement("span");
      rank.textContent = Number.isFinite(entry.rank) ? "Elo #" + entry.rank : "Unranked";
      link.append(entry.symbol, rank);
      return link;
    }
    input.disabled = form.querySelector("button").disabled = false;
    const dismiss = () => { results.hidden = true; };
    const isExact = ({ symbol }, term) => symbol === term || symbol.split(":")[0] === term;
    function suggest() {
      const term = input.value.trim().toUpperCase();
      if (!term) return dismiss();
      const matches = findMatches(term);
      matches.sort((a, b) => Number(isExact(b, term)) - Number(isExact(a, term)));
      results.replaceChildren(...matches.slice(0, 5).map(row));
      if (!matches.length) results.textContent = "No ranked ticker matches this search.";
      results.hidden = false;
      return matches;
    }
    input.addEventListener("input", suggest);
    input.addEventListener("focus", suggest);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!input.value.trim()) return input.focus();
      const matches = suggest();
      const first = results.querySelector("a");
      const term = input.value.trim().toUpperCase();
      if (matches.length === 1 || (first && isExact(matches[0], term))) first.click();
      else first?.focus();
    });
    form.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { input.focus(); dismiss(); }
      if (!["ArrowDown", "ArrowUp"].includes(event.key) || results.hidden) return;
      event.preventDefault();
      const choices = [input, ...results.querySelectorAll("a")];
      const next = choices.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1);
      choices[(next + choices.length) % choices.length].focus();
    });
    form.addEventListener("focusout", (event) => {
      if (!form.contains(event.relatedTarget)) dismiss();
    });
    window.addEventListener("hashchange", dismiss);
  });
})();
