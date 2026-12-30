/* Interactive SVG portfolio underwater explorer (schema v2). Zero PNGs, zero external runtimes. */
(() => {
  "use strict";

  const DATA_URL = "images/portfolio_performance/Portfolio_time_under_water_analysis.json";
  const TIMEFRAMES = [
    ["1y", "1Y", 365],
    ["3y", "3Y", 1095],
    ["5y", "5Y", 1826],
    ["all", "All", null],
  ];
  const VIEW_NOTES = {
    duration: [
      "How long has recovery taken?",
      "Taller peaks mark longer stretches in calendar days below a previous high-water mark. Compare peaks to identify the most prolonged recovery cycles.",
    ],
    depth: [
      "How deep was the percentage decline?",
      "Deeper troughs mark larger percentage drawdowns from a previous high-water mark (0% = at a high). Percentages stay comparable over time without exposing balances.",
    ],
    both: [
      "Read duration and percentage depth together",
      "The longest recovery and the deepest decline need not occur in the same episode. Scrub across both panels or click any episode below to compare dates.",
    ],
  };

  const isFiniteNum = (v) => typeof v === "number" && Number.isFinite(v);
  const validDate = (v) =>
    typeof v === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    Number.isFinite(Date.parse(`${v}T00:00:00Z`)) &&
    new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

  function formatDateLabel(day) {
    if (!validDate(day)) return "—";
    return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatPct(value, decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    const clean = Math.abs(value) < 1e-9 ? 0 : value;
    return `${clean.toFixed(decimals)}%`;
  }

  function formatRatioPct(count, total) {
    if (!Number.isInteger(count) || !Number.isInteger(total) || total <= 0 || count < 0 || count > total) {
      return null;
    }
    // Exact integer-safe half-up rounding to 1 decimal, matching Python Decimal ROUND_HALF_UP.
    const scaled = Math.floor((1000 * count) / total + 0.5);
    return (scaled / 10).toFixed(1);
  }

  function isDeepDrawdown(sample, atHigh) {
    const n = sample?.count;
    const deeper = sample?.counts?.deeper;
    const tied = sample?.counts?.same_depth;
    if (
      atHigh !== false ||
      !Number.isInteger(n) ||
      n <= 0 ||
      !Number.isInteger(deeper) ||
      !Number.isInteger(tied) ||
      deeper < 0 ||
      tied < 0 ||
      deeper + tied > n
    ) {
      return false;
    }
    // Strictly shallower observations only; integer math avoids rounding flipping 90%.
    return (n - deeper - tied) * 10 > n * 9;
  }

  function validate(data) {
    if (!data || typeof data !== "object") return false;
    if (data.schema_version !== 2) return false;
    if (!validDate(data.start) || !validDate(data.as_of) || !validDate(data.reference_end)) return false;
    if (data.start > data.reference_end || data.reference_end >= data.as_of) return false;
    if (!Number.isInteger(data.observations) || data.observations < 2) return false;
    if (!Number.isInteger(data.current_days) || data.current_days < 0) return false;
    if (!isFiniteNum(data.current_drawdown_pct) || data.current_drawdown_pct > 0 || data.current_drawdown_pct < -100) return false;
    if (typeof data.at_high !== "boolean") return false;
    if (data.at_high !== (data.current_days === 0 && data.current_drawdown_pct === 0)) return false;
    if (!Number.isInteger(data.max_days) || data.max_days < 0) return false;
    if (!isFiniteNum(data.max_drawdown_pct) || data.max_drawdown_pct > 0 || data.max_drawdown_pct < -100) return false;
    if (!Number.isInteger(data.episode_count) || data.episode_count < 0) return false;

    const n = data.observations;
    for (const name of ["all", "underwater"]) {
      const sample = data.comparisons?.[name];
      if (!sample || !Number.isInteger(sample.count) || sample.count < 0 || sample.count >= n) {
        return false;
      }
      for (const key of ["longer", "deeper", "same_duration", "same_depth"]) {
        const count = sample.counts?.[key];
        const pct = sample.percentages?.[key];
        if (!Number.isInteger(count) || count < 0 || count > sample.count) return false;
        if (sample.count === 0) {
          if (pct !== null) return false;
        } else if (!isFiniteNum(pct) || Math.abs(pct - (100 * count) / sample.count) > 0.011) {
          return false;
        }
      }
      if (sample.counts.longer + sample.counts.same_duration > sample.count) return false;
      if (sample.counts.deeper + sample.counts.same_depth > sample.count) return false;
      let prevQ = -1;
      for (const q of ["50", "75", "90", "95"]) {
        const qv = sample.duration_quantiles?.[q];
        if (sample.count === 0) {
          if (qv !== null) return false;
        } else {
          if (!isFiniteNum(qv) || qv < 0 || qv < prevQ) return false;
          prevQ = qv;
        }
      }
    }
    if (data.comparisons.all.count !== n - 1) return false;
    if (data.comparisons.underwater.count > data.comparisons.all.count) return false;

    const s = data.series;
    if (!s || typeof s !== "object") return false;
    if (!Array.isArray(s.dates) || !Array.isArray(s.days) || !Array.isArray(s.drawdown_pct)) return false;
    if (s.dates.length !== n || s.days.length !== n || s.drawdown_pct.length !== n) return false;
    if (s.dates[0] !== data.start || s.dates[n - 1] !== data.as_of) return false;
    if (s.dates[n - 2] !== data.reference_end) return false;
    let seenMaxDays = 0;
    let seenMinDd = 0;
    for (let i = 0; i < n; i++) {
      if (!validDate(s.dates[i]) || (i > 0 && s.dates[i] <= s.dates[i - 1])) return false;
      if (!Number.isInteger(s.days[i]) || s.days[i] < 0) return false;
      if (!isFiniteNum(s.drawdown_pct[i]) || s.drawdown_pct[i] > 0 || s.drawdown_pct[i] < -100) return false;
      if (s.days[i] > seenMaxDays) seenMaxDays = s.days[i];
      if (s.drawdown_pct[i] < seenMinDd) seenMinDd = s.drawdown_pct[i];
    }
    if (seenMaxDays !== data.max_days) return false;
    if (Math.abs(seenMinDd - data.max_drawdown_pct) > 0.011) return false;
    if (s.days[n - 1] !== data.current_days) return false;
    if (Math.abs(s.drawdown_pct[n - 1] - data.current_drawdown_pct) > 0.011) return false;

    if (!Array.isArray(data.episodes)) return false;
    if (data.episode_count === 0) {
      if (data.episodes.length !== 0) return false;
    } else if (data.episodes.length < 1 || data.episodes.length > data.episode_count) {
      return false;
    }
    for (const ep of data.episodes) {
      if (!ep || typeof ep !== "object") return false;
      if (!validDate(ep.peak_date) || !validDate(ep.trough_date)) return false;
      if (ep.peak_date < data.start || ep.peak_date > data.as_of) return false;
      if (ep.trough_date < ep.peak_date || ep.trough_date > data.as_of) return false;
      if (!Number.isInteger(ep.days) || ep.days < 0) return false;
      if (!isFiniteNum(ep.max_drawdown_pct) || ep.max_drawdown_pct > 0 || ep.max_drawdown_pct < -100) return false;
      if (typeof ep.ongoing !== "boolean") return false;
      if (ep.ongoing) {
        if (ep.recovery_date !== null) return false;
      } else {
        if (!validDate(ep.recovery_date)) return false;
        if (ep.recovery_date <= ep.peak_date || ep.recovery_date < ep.trough_date || ep.recovery_date > data.as_of) {
          return false;
        }
      }
    }
    return true;
  }

  function filterRange(series, range) {
    const spec = TIMEFRAMES.find(([id]) => id === range);
    const daysSpan = spec ? spec[2] : null;
    if (!daysSpan || !series.dates.length) {
      return {
        dates: series.dates,
        days: series.days,
        drawdown_pct: series.drawdown_pct,
      };
    }
    const endMs = Date.parse(`${series.dates[series.dates.length - 1]}T00:00:00Z`);
    const cutoffMs = endMs - daysSpan * 86400000;
    let startIdx = series.dates.findIndex((d) => Date.parse(`${d}T00:00:00Z`) >= cutoffMs);
    if (startIdx < 0) startIdx = 0;
    if (series.dates.length - startIdx < 2) startIdx = Math.max(0, series.dates.length - 2);
    return {
      dates: series.dates.slice(startIdx),
      days: series.days.slice(startIdx),
      drawdown_pct: series.drawdown_pct.slice(startIdx),
    };
  }

  function showRiskBrief(data) {
    const brief = document.getElementById("risk-brief");
    if (!brief) return;
    const dateEl = brief.querySelector("#brief-risk-date");
    const daysEl = brief.querySelector("#brief-days");
    const durEl = brief.querySelector("#brief-duration");
    const verdictEl = brief.querySelector("#brief-risk-verdict");
    const depthEl = brief.querySelector("#brief-depth");
    const histEl = brief.querySelector("#brief-duration-history");
    const sample = data?.comparisons?.all;
    if (!data || !sample?.count || typeof data.at_high !== "boolean" || !validDate(data.as_of)) {
      if (dateEl) dateEl.textContent = "Drawdown history unavailable";
      if (daysEl) daysEl.textContent = "—";
      if (durEl) durEl.textContent = "days below high";
      if (verdictEl) {
        verdictEl.hidden = true;
        verdictEl.textContent = "";
      }
      if (depthEl) {
        depthEl.classList.remove("brief-alert");
        depthEl.textContent = "";
      }
      if (histEl) histEl.textContent = "";
      return;
    }

    const deep = isDeepDrawdown(sample, data.at_high);
    if (dateEl) dateEl.textContent = `As of ${formatDateLabel(data.as_of)}`;
    if (daysEl) daysEl.textContent = data.at_high ? "At high" : String(data.current_days);
    if (durEl) {
      durEl.textContent = data.at_high ? "" : data.current_days === 1 ? "day below high" : "days below high";
    }
    if (verdictEl) {
      let state = "calm";
      let summary = "Normal pullback range — well within historical swings.";
      if (data.at_high) {
        state = "good";
        summary = "At a new high — no active drawdown.";
      } else if (deep) {
        state = "bad";
        summary = "Unusually deep drawdown — top 10% of history.";
      } else if (sample.counts.deeper * 4 < sample.count) {
        state = "warn";
        summary = "Deeper than usual — worth checking risk and sizing.";
      }
      verdictEl.dataset.state = state;
      verdictEl.textContent = summary;
      verdictEl.hidden = false;
    }
    const deeperStr = formatRatioPct(sample.counts.deeper, sample.count);
    const longerStr = formatRatioPct(sample.counts.longer, sample.count);
    if (depthEl) {
      depthEl.classList.toggle("brief-alert", deep);
      const ddSuffix = data.at_high ? " (at high)." : ` (${formatPct(data.current_drawdown_pct)} from high).`;
      depthEl.textContent =
        (deep ? "Top 10% by depth. " : "") +
        `${deeperStr}% of earlier dates had a deeper drawdown${ddSuffix}`;
    }
    if (histEl) {
      histEl.textContent = `${longerStr}% had a longer time below the high.`;
    }
  }

  function svgNode(tag, attrs = {}, text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function syncFreshness(card, asOf) {
    if (!validDate(asOf)) return;
    const label = formatDateLabel(asOf);
    const parsedMs = Date.parse(`${asOf}T00:00:00Z`);
    const now = new Date();
    const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const ageDays = Math.floor((todayUtcMs - parsedMs) / 86400000);
    const stale = ageDays > 14;
    card.dataset.asOf = asOf;

    const badge = card.querySelector(".chart-freshness");
    if (badge) {
      badge.dataset.freshnessState = stale ? "stale" : "fresh";
      badge.title = `Data as of ${label} (${ageDays <= 0 ? "today" : `${ageDays} days ago`})`;
      badge.replaceChildren(el("span", "chart-freshness-text", `Data as of ${label}`));
      if (stale) badge.append(el("span", "chart-stale-badge", "Out of date"));
    }

    const shortcut = document.querySelector('.chart-shortcut-date[data-chart-key="Portfolio_time_under_water_analysis"]');
    if (shortcut) {
      shortcut.dataset.freshnessState = stale ? "stale" : "fresh";
      shortcut.replaceChildren(el("span", "", ` · ${label}`));
      if (stale) shortcut.append(el("span", "chart-stale-badge", "Out of date"));
    }
  }

  function mountExplorer(card, host, data) {
    let view = "both"; // "duration" | "depth" | "both"
    let range = "all"; // "1y" | "3y" | "5y" | "all"
    let showGuides = true;
    let sampleKey = "all";
    let selectedEp = null;
    let sortKey = "days";
    let sortDir = "desc";
    let plotObserver = null;
    let currentCursorDate = data.as_of;

    syncFreshness(card, data.as_of);

    // 1. Historical statistics panel (preserves D019a/D021 classes and semantics)
    const statsSection = el("section", "underwater-statistics");
    statsSection.setAttribute("aria-label", "Portfolio historical drawdown statistics");

    const statHead = el("div", "underwater-stat-head");
    const statTitleWrap = el("div");
    statTitleWrap.append(
      el("p", "underwater-kicker", "REFERENCE PORTFOLIO · HISTORICAL CONTEXT"),
      el("h4", "", "How often was it worse?"),
      el("p", "underwater-stat-date", `As of ${formatDateLabel(data.as_of)} · History from ${formatDateLabel(data.start)}`)
    );
    const selectLabel = el("label", "", "Compare with ");
    const select = el("select");
    select.setAttribute("aria-label", "Historical comparison sample");
    const optAll = el("option", "", "All earlier dates");
    optAll.value = "all";
    const optUw = el("option", "", "Only dates below a high");
    optUw.value = "underwater";
    select.append(optAll, optUw);
    selectLabel.append(select);
    statHead.append(statTitleWrap, selectLabel);

    const statResults = el("div", "underwater-stat-results");
    statResults.setAttribute("aria-live", "polite");
    statResults.setAttribute("aria-atomic", "true");

    const methodDetails = el("details", "underwater-stat-method");
    methodDetails.append(
      el("summary", "", "How these percentages are calculated"),
      el(
        "p",
        "",
        "Each observed date counts once. “Worse” means strictly longer calendar time below a previous high, or a strictly deeper percentage drawdown from the high-water mark. Equal values are counted separately. The latest observation is excluded from its own comparison."
      ),
      el(
        "p",
        "",
        "Percentage drawdowns are scale-invariant and never expose portfolio balances or monetary amounts. Duration quantiles describe daily observations, not completed recovery lengths; long episodes contribute more daily observations."
      ),
      el(
        "p",
        "",
        "These are descriptive historical frequencies for the reconstructed portfolio, not realized household account returns or a forecast of recovery timing."
      )
    );
    statsSection.append(statHead, statResults, methodDetails);

    // 2. Interactive controls
    const controls = el("div", "underwater-controls");
    const modesGroup = el("div", "underwater-modes");
    modesGroup.setAttribute("role", "group");
    modesGroup.setAttribute("aria-label", "Chart view");
    const modeButtons = [
      ["duration", "Time below high"],
      ["depth", "Drawdown depth (%)"],
      ["both", "Both together"],
    ].map(([id, text]) => {
      const btn = el("button", "", text);
      btn.type = "button";
      btn.dataset.view = id;
      btn.setAttribute("aria-pressed", String(id === view));
      btn.addEventListener("click", () => {
        if (view === id) return;
        view = id;
        updateControlStates();
        renderInsight();
        renderChart();
      });
      modesGroup.append(btn);
      return btn;
    });

    const rightControls = el("div", "uw-controls-right");
    const rangeGroup = el("div", "uw-ranges");
    rangeGroup.setAttribute("role", "group");
    rangeGroup.setAttribute("aria-label", "Timeframe");
    const rangeButtons = TIMEFRAMES.map(([id, text]) => {
      const btn = el("button", "uw-pill", text);
      btn.type = "button";
      btn.dataset.range = id;
      btn.setAttribute("aria-pressed", String(id === range));
      btn.addEventListener("click", () => {
        if (range === id) return;
        range = id;
        updateControlStates();
        renderChart();
      });
      rangeGroup.append(btn);
      return btn;
    });

    const guidesBtn = el("button", "uw-pill", "Quantile guides");
    guidesBtn.type = "button";
    guidesBtn.dataset.toggle = "guides";
    guidesBtn.setAttribute("aria-pressed", String(showGuides));
    guidesBtn.addEventListener("click", () => {
      showGuides = !showGuides;
      updateControlStates();
      renderChart();
    });

    const clearEpBtn = el("button", "uw-pill uw-clear-ep", "Clear episode");
    clearEpBtn.type = "button";
    clearEpBtn.hidden = true;
    clearEpBtn.addEventListener("click", () => {
      selectedEp = null;
      clearEpBtn.hidden = true;
      renderEpisodes();
      renderChart();
    });

    rightControls.append(rangeGroup, guidesBtn, clearEpBtn);
    controls.append(modesGroup, rightControls);

    // 3. Insight banner
    const insight = el("div", "underwater-insight");
    insight.setAttribute("aria-live", "polite");

    // 4. Interactive SVG container + live readout
    const plotWrap = el("div", "uw-plot");
    const readout = el("p", "uw-readout");
    readout.setAttribute("aria-live", "polite");

    // 5. Major episodes table
    const epSection = el("section", "uw-episodes-section");
    epSection.setAttribute("aria-label", "Major historical drawdown episodes");
    const epHeader = el("div", "uw-episodes-head");
    epHeader.append(
      el("h4", "", `Major drawdown episodes (${data.episodes.length} shown of ${data.episode_count} total)`),
      el("p", "", "Select any episode to highlight its peak-to-recovery window on the chart and jump to its trough.")
    );
    const epTableWrap = el("div", "table-container");
    const epTable = el("table", "reference-table uw-episodes");
    const epThead = el("thead");
    const epTbody = el("tbody");
    epTable.append(epThead, epTbody);
    epTableWrap.append(epTable);
    epSection.append(epHeader, el("p", "uw-scroll-hint", "Scroll table horizontally for Max drawdown →"), epTableWrap);

    host.replaceChildren(statsSection, controls, insight, plotWrap, readout, epSection);

    function updateControlStates() {
      modeButtons.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.view === view)));
      rangeButtons.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.range === range)));
      guidesBtn.setAttribute("aria-pressed", String(showGuides));
      clearEpBtn.hidden = !selectedEp;
    }

    function renderStats() {
      const sample = data.comparisons[sampleKey];
      const fmtNum = (val) => val.toLocaleString("en-GB", { maximumFractionDigits: 1 });
      statResults.replaceChildren();
      const deepAlert = isDeepDrawdown(sample, data.at_high);
      card.classList.toggle("underwater-reader--alert", deepAlert);
      statsSection.classList.toggle("underwater-statistics--alert", deepAlert);

      if (deepAlert) {
        statResults.append(el("p", "underwater-depth-signal", "Drawdown depth · Top 10%"));
      }

      const grid = el("div", "underwater-stat-grid");
      const currentCard = el("div", "underwater-stat-card");
      currentCard.append(
        el("strong", "", `${fmtNum(data.current_days)} days`),
        el("span", "", data.at_high ? "At a previous high or above" : `${formatPct(data.current_drawdown_pct)} below the high`),
        el("small", "", `Longest: ${fmtNum(data.max_days)} d · Deepest: ${formatPct(data.max_drawdown_pct)}`)
      );
      grid.append(currentCard);

      for (const [key, title, tie] of [
        ["longer", "of earlier dates had a longer duration", "same_duration"],
        ["deeper", "of earlier dates had a deeper drawdown", "same_depth"],
      ]) {
        const cell = el("div", "underwater-stat-card");
        if (key === "deeper" && deepAlert) cell.classList.add("underwater-stat-card--alert");
        const mainPct = sample.count ? `${formatRatioPct(sample.counts[key], sample.count)}%` : null;
        const tiePct = sample.count ? `${formatRatioPct(sample.counts[tie], sample.count)}%` : null;
        cell.append(
          el("strong", "", sample.count ? mainPct : "No prior sample"),
          el("span", "", title),
          el(
            "small",
            "",
            sample.count
              ? `${fmtNum(sample.counts[key])} of ${fmtNum(sample.count)} dates · ${tiePct} tied`
              : "No earlier dates were below a high."
          )
        );
        grid.append(cell);
      }
      statResults.append(grid);

      let hintText = `Lower percentages mean this state was less common in the selected history. Comparison ends ${formatDateLabel(data.reference_end)}.`;
      if (deepAlert) {
        hintText += " Current drawdown is strictly deeper than over 90% of the selected earlier dates; tied depths do not count as shallower.";
      }
      statResults.append(el("p", "underwater-stat-hint", hintText));

      if (sample.count) {
        const qBox = el("div", "underwater-quantiles");
        qBox.append(el("p", "", "Time below high · historical duration quantiles"));
        const qRow = el("div");
        for (const [q, lbl] of [
          ["50", "Median"],
          ["75", "75th percentile"],
          ["90", "90th percentile"],
          ["95", "95th percentile"],
        ]) {
          const item = el("span");
          item.append(el("small", "", lbl), el("strong", "", `${fmtNum(sample.duration_quantiles[q])} days`));
          qRow.append(item);
        }
        qBox.append(
          qRow,
          el("small", "", "The 90th percentile is a duration at or below which roughly 90% of the selected observations fall.")
        );
        statResults.append(qBox);
      }
    }

    function renderInsight() {
      const [heading, body] = VIEW_NOTES[view];
      insight.replaceChildren(el("strong", "", heading), el("p", "", body));
    }

    function renderChart() {
      const sliced = filterRange(data.series, range);
      const dates = sliced.dates;
      const daysArr = sliced.days;
      const ddArr = sliced.drawdown_pct;
      const times = dates.map((d) => Date.parse(`${d}T00:00:00Z`));
      const last = times.length - 1;
      const spanT = times[last] - times[0] || 1;

      const width = Math.max(270, plotWrap.clientWidth || 860);
      const compact = width < 560;
      const showDuration = view === "duration" || view === "both";
      const showDepth = view === "depth" || view === "both";
      const height = view === "both" ? (compact ? 350 : 390) : compact ? 225 : 260;
      const left = compact ? 48 : 58;
      const right = width - (compact ? 14 : 46);
      const plotBottom = height - 28;

      let durTop = 0, durBot = 0, depTop = 0, depBot = 0;
      if (view === "both") {
        durTop = 26;
        durBot = Math.round(height * 0.44);
        depTop = durBot + 36;
        depBot = plotBottom;
      } else if (showDuration) {
        durTop = 26;
        durBot = plotBottom;
      } else {
        depTop = 26;
        depBot = plotBottom;
      }

      const xPos = (t) => left + ((t - times[0]) / spanT) * (right - left);

      const sample = data.comparisons[sampleKey];
      const q50 = sample?.duration_quantiles?.["50"];
      const q90 = sample?.duration_quantiles?.["90"];

      let maxDays = Math.max(10, ...daysArr);
      if (showGuides && isFiniteNum(q90) && q90 > maxDays) maxDays = q90;
      const yMaxDays = maxDays * 1.1;
      const yDays = (v) => durBot - (Math.max(0, v) / yMaxDays) * (durBot - durTop);

      let minDd = Math.min(-2, ...ddArr);
      if (showGuides && minDd > -10.5 && data.max_drawdown_pct <= -10) {
        minDd = Math.min(minDd, -11);
      }
      const yMinDd = Math.max(-100, minDd * 1.12);
      const yDd = (v) => depTop + (Math.min(0, v) / yMinDd) * (depBot - depTop);

      const svg = svgNode("svg", {
        viewBox: `0 0 ${width} ${height}`,
        class: "uw-svg",
        role: "img",
        tabindex: "0",
        "aria-label": `Interactive portfolio drawdown chart (${dates[0]} to ${dates[last]}). Use pointer or arrow keys to inspect dates.`,
      });
      svg.append(
        svgNode("title", {}, `Portfolio Time Below High & Percentage Drawdown (${dates[0]} to ${dates[last]})`),
        svgNode("desc", {}, "Interactive SVG chart showing calendar days below a previous high and scale-invariant percentage drawdown.")
      );

      const defs = svgNode("defs");
      const gradDays = svgNode("linearGradient", { id: "uw-grad-days", x1: "0", y1: "0", x2: "0", y2: "1" });
      gradDays.append(
        svgNode("stop", { offset: "0%", "stop-color": "var(--cool, #84bdf2)", "stop-opacity": "0.22" }),
        svgNode("stop", { offset: "100%", "stop-color": "var(--cool, #84bdf2)", "stop-opacity": "0.01" })
      );
      const gradDd = svgNode("linearGradient", { id: "uw-grad-dd", x1: "0", y1: "0", x2: "0", y2: "1" });
      gradDd.append(
        svgNode("stop", { offset: "0%", "stop-color": "var(--bad, #f29b9b)", "stop-opacity": "0.26" }),
        svgNode("stop", { offset: "100%", "stop-color": "var(--bad, #f29b9b)", "stop-opacity": "0.03" })
      );
      defs.append(gradDays, gradDd);
      svg.append(defs);

      // Selected episode highlight band behind lines
      if (selectedEp) {
        const epStart = Date.parse(`${selectedEp.peak_date}T00:00:00Z`);
        const epEnd = Date.parse(`${selectedEp.recovery_date || data.as_of}T00:00:00Z`);
        if (epEnd >= times[0] && epStart <= times[last]) {
          const bx1 = xPos(Math.max(epStart, times[0]));
          const bx2 = xPos(Math.min(epEnd, times[last]));
          const bandW = Math.max(2, bx2 - bx1);
          if (showDuration) {
            svg.append(svgNode("rect", { x: bx1, y: durTop, width: bandW, height: durBot - durTop, class: "uw-band" }));
          }
          if (showDepth) {
            svg.append(svgNode("rect", { x: bx1, y: depTop, width: bandW, height: depBot - depTop, class: "uw-band" }));
          }
        }
      }

      const buildLinePath = (arr, yFn) => {
        const parts = [];
        for (let i = 0; i <= last; i++) {
          parts.push(`${i === 0 ? "M" : "L"}${xPos(times[i]).toFixed(1)},${yFn(arr[i]).toFixed(1)}`);
        }
        return parts.join("");
      };

      // Duration panel
      if (showDuration) {
        svg.append(svgNode("text", { x: left, y: durTop - 10, class: "uw-panel-title" }, "Time below high (calendar days)"));
        for (let i = 0; i <= 3; i++) {
          const v = Math.round((yMaxDays * i) / 3);
          const py = yDays(v);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: i === 0 ? "uw-zero-line" : "uw-grid" }));
          svg.append(svgNode("text", { x: left - 7, y: py + 3.5, "text-anchor": "end" }, `${v}d`));
        }
        if (showGuides) {
          for (const [lbl, qv, cls] of [
            ["P50", q50, "uw-qline uw-q50"],
            ["P90", q90, "uw-qline uw-q90"],
          ]) {
            if (!isFiniteNum(qv) || qv <= 0 || qv > yMaxDays) continue;
            const py = yDays(qv);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: cls }));
            if (!compact) {
              svg.append(svgNode("text", { x: right + 5, y: py + 3.5, class: "uw-qlabel" }, lbl));
            }
          }
        }
        const dLine = buildLinePath(daysArr, yDays);
        const dArea = `${dLine}L${xPos(times[last]).toFixed(1)},${durBot.toFixed(1)}L${xPos(times[0]).toFixed(1)},${durBot.toFixed(1)}Z`;
        svg.append(svgNode("path", { d: dArea, fill: "url(#uw-grad-days)" }));
        svg.append(svgNode("path", { d: dLine, class: "uw-line-days" }));
      }

      // Depth panel
      if (showDepth) {
        svg.append(svgNode("text", { x: left, y: depTop - 10, class: "uw-panel-title" }, "Drawdown depth (% below high)"));
        for (let i = 0; i <= 3; i++) {
          const v = (yMinDd * i) / 3;
          const py = yDd(v);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: i === 0 ? "uw-zero-line" : "uw-grid" }));
          svg.append(
            svgNode("text", { x: left - 7, y: py + 3.5, "text-anchor": "end" }, `${Math.abs(v) < 0.05 ? "0" : v.toFixed(1)}%`)
          );
        }
        if (showGuides && -10 >= yMinDd) {
          const py10 = yDd(-10);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py10, y2: py10, class: "uw-qline uw-q-dd10" }));
          if (!compact) {
            svg.append(svgNode("text", { x: right + 5, y: py10 + 3.5, class: "uw-qlabel uw-qlabel-bad" }, "-10%"));
          }
        }
        const ddLine = buildLinePath(ddArr, yDd);
        const ddArea = `${ddLine}L${xPos(times[last]).toFixed(1)},${depTop.toFixed(1)}L${xPos(times[0]).toFixed(1)},${depTop.toFixed(1)}Z`;
        svg.append(svgNode("path", { d: ddArea, fill: "url(#uw-grad-dd)" }));
        svg.append(svgNode("path", { d: ddLine, class: "uw-line-dd" }));
      }

      // X axis year ticks
      const xTicks = compact ? 3 : 6;
      const showMonth = range === "1y";
      for (let i = 0; i < xTicks; i++) {
        const t = times[0] + (spanT * i) / (xTicks - 1);
        const dtObj = new Date(t);
        const label = showMonth
          ? dtObj.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })
          : String(dtObj.getUTCFullYear());
        svg.append(
          svgNode(
            "text",
            { x: xPos(t), y: height - 8, "text-anchor": i === 0 ? "start" : i === xTicks - 1 ? "end" : "middle" },
            label
          )
        );
      }

      // Synchronized crosshair cursor
      const cTop = showDuration ? durTop : depTop;
      const cBot = showDepth ? depBot : durBot;
      const cursor = svgNode("line", { x1: right, x2: right, y1: cTop, y2: cBot, class: "uw-cursor" });
      svg.append(cursor);
      const dotDays = showDuration ? svgNode("circle", { r: "4", class: "uw-dot-days" }) : null;
      const dotDd = showDepth ? svgNode("circle", { r: "4", class: "uw-dot-dd" }) : null;
      if (dotDays) svg.append(dotDays);
      if (dotDd) svg.append(dotDd);

      let selectedIdx = dates.indexOf(currentCursorDate);
      if (selectedIdx < 0) selectedIdx = last;

      function showAt(index) {
        selectedIdx = Math.max(0, Math.min(last, index));
        currentCursorDate = dates[selectedIdx];
        const px = xPos(times[selectedIdx]);
        cursor.setAttribute("x1", px);
        cursor.setAttribute("x2", px);
        if (dotDays) {
          dotDays.setAttribute("cx", px);
          dotDays.setAttribute("cy", yDays(daysArr[selectedIdx]));
        }
        if (dotDd) {
          dotDd.setAttribute("cx", px);
          dotDd.setAttribute("cy", yDd(ddArr[selectedIdx]));
        }
        const dVal = daysArr[selectedIdx];
        const ddVal = ddArr[selectedIdx];
        const stateText =
          dVal === 0 && ddVal === 0
            ? "At high (0.00%)"
            : `${dVal} ${dVal === 1 ? "day" : "days"} below high · ${formatPct(ddVal)} from high`;
        readout.textContent = `${formatDateLabel(dates[selectedIdx])} · ${stateText}`;
      }

      function indexFromClientX(clientX) {
        const bounds = svg.getBoundingClientRect();
        const px = ((clientX - bounds.left) / (bounds.width || 1)) * width;
        const targetT = times[0] + ((px - left) / (right - left || 1)) * spanT;
        let lo = 0;
        let hi = last;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (times[mid] < targetT) lo = mid + 1;
          else hi = mid;
        }
        return lo && Math.abs(times[lo - 1] - targetT) < Math.abs(times[lo] - targetT) ? lo - 1 : lo;
      }

      svg.addEventListener("pointermove", (e) => showAt(indexFromClientX(e.clientX)));
      svg.addEventListener("pointerdown", (e) => showAt(indexFromClientX(e.clientX)));
      svg.addEventListener("keydown", (e) => {
        const step = e.shiftKey ? 20 : 1;
        const next = {
          ArrowLeft: selectedIdx - step,
          ArrowRight: selectedIdx + step,
          Home: 0,
          End: last,
        }[e.key];
        if (next !== undefined) {
          e.preventDefault();
          showAt(next);
        }
      });

      plotWrap.replaceChildren(svg);
      showAt(selectedIdx);
    }

    function renderEpisodes() {
      const cols = [
        ["peak_date", "Peak"],
        ["trough_date", "Trough"],
        ["recovery_date", "Recovery"],
        ["days", "Days below high"],
        ["max_drawdown_pct", "Max drawdown"],
      ];
      const hRow = el("tr");
      cols.forEach(([key, label]) => {
        const th = el("th");
        th.scope = "col";
        th.setAttribute("aria-sort", sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : "none");
        const btn = el("button", "uw-sort-btn", `${label}${sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : ""}`);
        btn.type = "button";
        btn.addEventListener("click", () => {
          if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
          else {
            sortKey = key;
            sortDir = key === "max_drawdown_pct" ? "asc" : "desc";
          }
          renderEpisodes();
        });
        th.append(btn);
        hRow.append(th);
      });
      epThead.replaceChildren(hRow);

      const sorted = [...data.episodes].sort((a, b) => {
        const mul = sortDir === "asc" ? 1 : -1;
        const va = a[sortKey];
        const vb = b[sortKey];
        if (va === null && vb === null) return 0;
        if (va === null) return 1;
        if (vb === null) return -1;
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * mul;
        return String(va).localeCompare(String(vb)) * mul;
      });

      epTbody.replaceChildren();
      if (!sorted.length) {
        const tr = el("tr");
        const td = el("td", "", "No drawdown episodes recorded in this history.");
        td.colSpan = 5;
        tr.append(td);
        epTbody.append(tr);
        return;
      }

      sorted.forEach((ep) => {
        const tr = el("tr", "uw-ep-row");
        tr.tabIndex = 0;
        const active = selectedEp && selectedEp.peak_date === ep.peak_date && selectedEp.trough_date === ep.trough_date;
        if (active) tr.setAttribute("data-selected", "true");
        tr.setAttribute("aria-pressed", String(Boolean(active)));
        const recCell = el("td");
        if (ep.ongoing) {
          recCell.append(el("span", "uw-ongoing-badge", "Ongoing"));
        } else {
          recCell.textContent = formatDateLabel(ep.recovery_date);
        }
        tr.append(
          el("td", "", formatDateLabel(ep.peak_date)),
          el("td", "", formatDateLabel(ep.trough_date)),
          recCell,
          el("td", "uw-num", `${ep.days} days`),
          el("td", "uw-num uw-dd-val", formatPct(ep.max_drawdown_pct))
        );

        const activateRow = (restoreFocus = false) => {
          if (active) {
            selectedEp = null;
          } else {
            selectedEp = ep;
            currentCursorDate = ep.trough_date;
            const sliced = filterRange(data.series, range);
            if (sliced.dates[0] > ep.peak_date) range = "all";
          }
          updateControlStates();
          renderEpisodes();
          renderChart();
          if (restoreFocus) {
            const match = epTbody.querySelector(
              `tr.uw-ep-row[data-peak="${ep.peak_date}"][data-trough="${ep.trough_date}"]`
            );
            match?.focus({ preventScroll: true });
          }
        };
        tr.dataset.peak = ep.peak_date;
        tr.dataset.trough = ep.trough_date;
        tr.addEventListener("click", () => activateRow(false));
        tr.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            activateRow(true);
          }
        });
        epTbody.append(tr);
      });
    }

    select.addEventListener("change", () => {
      sampleKey = select.value;
      renderStats();
      renderChart();
    });

    renderStats();
    renderInsight();
    renderEpisodes();
    renderChart();

    if (typeof ResizeObserver === "function") {
      let prevW = plotWrap.clientWidth;
      plotObserver = new ResizeObserver(() => {
        const nextW = plotWrap.clientWidth;
        if (nextW > 0 && Math.abs(nextW - prevW) > 2) {
          prevW = nextW;
          renderChart();
        }
      });
      plotObserver.observe(plotWrap);
    }
  }

  function renderError(card, host, message) {
    showRiskBrief(null);
    card?.classList.remove("underwater-reader--alert");
    const badge = card?.querySelector?.(".chart-freshness");
    if (badge) {
      badge.dataset.freshnessState = "unavailable";
      badge.title = "Last updated date could not be verified.";
      badge.replaceChildren(el("span", "chart-freshness-text", "Update date unavailable"));
    }
    const shortcut = document.querySelector?.('.chart-shortcut-date[data-chart-key="Portfolio_time_under_water_analysis"]');
    if (shortcut) {
      shortcut.dataset.freshnessState = "unavailable";
      shortcut.replaceChildren();
    }
    if (!host) return;
    const box = el("section", "underwater-statistics");
    box.setAttribute("aria-label", "Portfolio historical drawdown statistics");
    const status = el("p", "underwater-stat-status", message);
    status.setAttribute("role", "status");
    box.append(status);
    host.replaceChildren(box);
  }

  let loadStarted = false;
  async function loadUnderwater() {
    if (loadStarted) return;
    loadStarted = true;
    const card = document.getElementById("chart-Portfolio_time_under_water_analysis");
    const host = document.getElementById("underwater-app");
    if (!card || !host) {
      showRiskBrief(null);
      return;
    }
    try {
      const response = await fetch(DATA_URL, { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!validate(data)) throw new Error("schema");
      mountExplorer(card, host, data);
      showRiskBrief(data);
    } catch {
      renderError(
        card,
        host,
        "Historical drawdown data could not be loaded or verified. Refresh the page to try again."
      );
    }
  }

  function init() {
    // M4: keep the full 51 KB daily series lazy until #portfolio is actually opened.
    // Static SSR already populates #risk-brief on #overview with zero extra JSON fetch.
    if (typeof window !== "undefined" && typeof window.onFirstSectionOpen === "function") {
      window.onFirstSectionOpen("portfolio", loadUnderwater);
    } else {
      loadUnderwater();
    }
  }

  if (typeof module !== "undefined") {
    module.exports = { validate, isDeepDrawdown, filterRange, formatDateLabel, formatPct, formatRatioPct };
  }
  if (typeof document === "undefined") return;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
