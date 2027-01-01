/* Public-market FOMC rate expectations (CME FedWatch anchor-month methodology). Zero external dependencies. */
(() => {
  "use strict";

  const DATA_PATH = "data/fedwatch.json";
  const STALE_DAYS_THRESHOLD = 7;
  const ALLOWED_HOSTS = new Set([
    "www.cmegroup.com",
    "cmegroup.com",
    "www.federalreserve.gov",
    "federalreserve.gov",
    "markets.newyorkfed.org",
    "fred.stlouisfed.org",
  ]);
  const ACTIONS = new Set(["cut", "hold", "hike"]);

  const isFiniteNum = value => typeof value === "number" && Number.isFinite(value);
  const isProb = value => isFiniteNum(value) && value >= 0 && value <= 100;
  const validDate = value =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;

  function isAllowedUrl(raw) {
    if (typeof raw !== "string" || !raw) return false;
    try {
      const url = new URL(raw);
      return url.protocol === "https:" && ALLOWED_HOSTS.has(url.hostname);
    } catch {
      return false;
    }
  }

  function daysBetween(fromIso, toIso) {
    if (!validDate(fromIso) || !validDate(toIso)) return null;
    return Math.round((Date.parse(toIso + "T00:00:00Z") - Date.parse(fromIso + "T00:00:00Z")) / 86400000);
  }

  function validateMeeting(m) {
    if (!m || typeof m !== "object" || Array.isArray(m)) return false;
    if (!validDate(m.meeting_date) || !validDate(m.meeting_start)) return false;
    if (typeof m.label !== "string" || !m.label.trim()) return false;
    if (typeof m.short_label !== "string" || !m.short_label.trim()) return false;
    if (typeof m.has_sep !== "boolean") return false;
    if (!isFiniteNum(m.effr_end_pct) || !isFiniteNum(m.step_delta_bps) || !isFiniteNum(m.cum_delta_bps)) return false;
    if (!isProb(m.cut_prob_pct) || !isProb(m.hold_prob_pct) || !isProb(m.hike_prob_pct)) return false;
    if (!isProb(m.probability_pct)) return false;
    if (!ACTIONS.has(m.expected_action)) return false;
    if (typeof m.decision_label !== "string" || !m.decision_label.trim()) return false;
    if (typeof m.target_range_label !== "string" || !m.target_range_label.trim()) return false;
    if (!Array.isArray(m.target_probs) || m.target_probs.length < 1) return false;
    for (const bucket of m.target_probs) {
      if (!bucket || typeof bucket !== "object" || Array.isArray(bucket)) return false;
      if (!Number.isInteger(bucket.low_bps) || !Number.isInteger(bucket.high_bps)) return false;
      if (!Number.isInteger(bucket.move_bps)) return false;
      if (typeof bucket.range_label !== "string" || !bucket.range_label.trim()) return false;
      if (!isProb(bucket.prob_pct)) return false;
    }
    return true;
  }

  function validateFedWatch(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return false;
    if (data.schema_version !== 1) return false;
    if (!validDate(data.as_of) || !validDate(data.generated_at)) return false;
    if (!isAllowedUrl(data.reference_url)) return false;
    if (!data.sources || typeof data.sources !== "object") return false;
    if (!isAllowedUrl(data.sources.fomc_calendar) || !isAllowedUrl(data.sources.effr_api)) return false;
    if (!data.current || typeof data.current !== "object") return false;
    if (!isFiniteNum(data.current.effr_pct) || !Number.isInteger(data.current.target_low_bps) || !Number.isInteger(data.current.target_high_bps)) {
      return false;
    }
    if (typeof data.current.target_range_label !== "string" || !data.current.target_range_label.trim()) return false;
    if (!validDate(data.current.effective_date)) return false;
    if (!data.next_meeting || typeof data.next_meeting !== "object") return false;
    if (!validDate(data.next_meeting.meeting_date) || !ACTIONS.has(data.next_meeting.expected_action)) return false;
    if (!isProb(data.next_meeting.probability_pct)) return false;
    if (typeof data.next_meeting.decision_label !== "string" || !data.next_meeting.decision_label.trim()) return false;
    if (typeof data.next_meeting.target_range_label !== "string" || !data.next_meeting.target_range_label.trim()) return false;
    if (!Array.isArray(data.meetings) || data.meetings.length < 1 || data.meetings.length > 24) return false;
    return data.meetings.every(validateMeeting);
  }

  function formatDateLabel(day, opts) {
    if (!validDate(day)) return "\u2014";
    return new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {
      day: opts && opts.monthOnly ? undefined : "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatMeetingCountdown(meetingDateIso, todayIso) {
    if (!validDate(meetingDateIso)) return "";
    const refIso = validDate(todayIso) ? todayIso : new Date().toISOString().slice(0, 10);
    const days = daysBetween(refIso, meetingDateIso);
    if (days === null || days < 0) return "";
    if (days === 0) return "today";
    if (days === 1) return "in 1 day";
    return `in ${days} days`;
  }

  function formatSignedBps(bps) {
    if (!isFiniteNum(bps)) return "\u2014";
    const rounded = Math.round(bps);
    if (rounded === 0) return "0 bps";
    return rounded > 0 ? `+${rounded} bps` : `\u2212${Math.abs(rounded)} bps`;
  }

  function formatProb(pct) {
    return isProb(pct) ? `${pct.toFixed(1)}%` : "\u2014";
  }

  function computeFreshness(data, todayIso) {
    const refIso = validDate(todayIso) ? todayIso : new Date().toISOString().slice(0, 10);
    const ageDays = daysBetween(data.as_of, refIso);
    const isAgeStale = ageDays !== null && ageDays > STALE_DAYS_THRESHOLD;
    const nextPassed = data.next_meeting.meeting_date < refIso;
    const futureIdx = data.meetings.findIndex(m => m.meeting_date >= refIso);
    const effectiveIdx = futureIdx >= 0 ? futureIdx : 0;
    const allPassed = futureIdx < 0;
    return {
      todayIso: refIso,
      ageDays,
      isStale: isAgeStale || nextPassed || allPassed,
      nextPassed,
      allPassed,
      effectiveIdx,
    };
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
      }
    }
    return node;
  }

  function replaceChildrenSafe(node, children) {
    if (typeof node.replaceChildren === "function") {
      node.replaceChildren(...children);
    } else {
      node.innerHTML = "";
      if (node.children) node.children.length = 0;
      for (const child of children) node.appendChild(child);
    }
  }

  function buildRatePathSvg(data, selectedIdx, onSelect) {
    const meetings = data.meetings;
    const currentEffr = data.current.effr_pct;
    const values = [currentEffr, ...meetings.map(m => m.effr_end_pct)];
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const span = Math.max(0.25, rawMax - rawMin);
    const yMin = rawMin >= 0 ? Math.max(0, rawMin - span * 0.22) : rawMin - span * 0.22;
    const yMax = rawMax + span * 0.22;
    const ySpan = yMax - yMin || 0.5;

    const width = 760;
    const height = 220;
    const padL = 52;
    const padR = 24;
    const padT = 22;
    const padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const totalPts = meetings.length;
    const xAt = idx => (totalPts <= 1 ? padL + plotW / 2 : padL + (idx / (totalPts - 1)) * plotW);
    const yAt = val => padT + plotH - ((val - yMin) / ySpan) * plotH;

    const svg = svgEl("svg", {
      class: "fw-chart-svg",
      viewBox: `0 0 ${width} ${height}`,
      role: "img",
      "aria-label": `Market-implied Federal Funds rate path across ${meetings.length} upcoming FOMC meetings`,
    });
    svg.dataset.yMin = yMin.toFixed(4);
    svg.appendChild(svgEl("title")).textContent =
      `Implied Fed Funds Rate Path (${meetings[0].short_label} to ${meetings[meetings.length - 1].short_label})`;
    svg.appendChild(svgEl("desc")).textContent =
      `Current EFFR ${currentEffr.toFixed(2)}%. Expected rate moves to ${meetings[meetings.length - 1].effr_end_pct.toFixed(2)}% by ${meetings[meetings.length - 1].short_label}.`;

    for (let i = 0; i <= 3; i++) {
      const val = yMin + (ySpan * i) / 3;
      const py = yAt(val);
      svg.appendChild(
        svgEl("line", { x1: padL, x2: width - padR, y1: py.toFixed(1), y2: py.toFixed(1), class: "fw-grid-line" })
      );
      const tick = svgEl("text", { x: padL - 8, y: (py + 4).toFixed(1), "text-anchor": "end", class: "fw-axis-label" });
      tick.textContent = `${val.toFixed(2)}%`;
      svg.appendChild(tick);
    }

    const yNow = yAt(currentEffr);
    svg.appendChild(
      svgEl("line", { x1: padL, x2: width - padR, y1: yNow.toFixed(1), y2: yNow.toFixed(1), class: "fw-baseline-line" })
    );
    const baseLabel = svgEl("text", {
      x: width - padR,
      y: Math.max(padT + 10, yNow - 6).toFixed(1),
      "text-anchor": "end",
      class: "fw-baseline-label",
    });
    baseLabel.textContent = `Now ${currentEffr.toFixed(2)}%`;
    svg.appendChild(baseLabel);

    const dParts = meetings.map((m, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(m.effr_end_pct).toFixed(1)}`);
    svg.appendChild(svgEl("path", { d: dParts.join(""), fill: "none", class: "fw-path-line" }));

    meetings.forEach((m, i) => {
      const cx = xAt(i);
      const cy = yAt(m.effr_end_pct);
      const active = i === selectedIdx;

      const xLbl = svgEl("text", {
        x: cx.toFixed(1),
        y: height - 10,
        "text-anchor": i === 0 ? "start" : i === totalPts - 1 ? "end" : "middle",
        class: `fw-axis-label${active ? " is-active" : ""}`,
      });
      const shortMonth = formatDateLabel(m.meeting_date, { monthOnly: true }).replace(/ \d{4}$/, "");
      const yrSuffix = m.meeting_date.slice(0, 4) !== meetings[0].meeting_date.slice(0, 4)
        ? ` '${m.meeting_date.slice(2, 4)}`
        : "";
      xLbl.textContent = `${shortMonth}${yrSuffix}${m.has_sep ? "*" : ""}`;
      svg.appendChild(xLbl);

      if (active) {
        svg.appendChild(
          svgEl("line", { x1: cx.toFixed(1), x2: cx.toFixed(1), y1: padT, y2: padT + plotH, class: "fw-guide-line" })
        );
      }

      const dot = svgEl("circle", {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: active ? 6 : 4.2,
        class: `fw-path-dot${active ? " is-active" : ""}`,
      });
      const dotTitle = svgEl("title");
      const labelTxt = i === 0 ? m.decision_label : (m.cumulative_label || formatSignedBps(m.expected_move_bps));
      dotTitle.textContent = `${m.short_label}: ${m.effr_end_pct.toFixed(2)}% (${labelTxt}, ${m.probability_pct.toFixed(1)}%)`;
      dot.appendChild(dotTitle);
      dot.addEventListener("click", () => onSelect(i));
      svg.appendChild(dot);

      if (active) {
        const valText = svgEl("text", {
          x: cx.toFixed(1),
          y: Math.max(padT + 10, cy - 11).toFixed(1),
          "text-anchor": i === 0 ? "start" : i === totalPts - 1 ? "end" : "middle",
          class: "fw-dot-label",
        });
        valText.textContent = `${m.effr_end_pct.toFixed(2)}%`;
        svg.appendChild(valText);
      }
    });

    return svg;
  }

  function renderKpis(data, freshness) {
    const grid = el("div", "macro-summary-grid fw-kpis");
    grid.dataset.columns = "4";

    const nm = data.meetings[freshness.effectiveIdx] || data.next_meeting;
    const countdown = formatMeetingCountdown(nm.meeting_date, freshness.todayIso);
    const shortSpan = nm.label.replace(/ \d{4}$/, "");
    let c1Detail = countdown ? `${countdown} · ${shortSpan}` : shortSpan;
    if (freshness.allPassed) {
      c1Detail = `Meeting passed · refresh pending`;
    } else if (freshness.nextPassed) {
      c1Detail = `${c1Detail} · snapshot overdue`;
    }
    const c1 = el("article", "macro-summary-card");
    c1.append(
      el("span", "macro-summary-label", "Next FOMC meeting"),
      el("strong", "macro-summary-value", formatDateLabel(nm.meeting_date)),
      el("span", "macro-summary-detail", c1Detail)
    );

    const decisionTxt = freshness.effectiveIdx === 0
      ? nm.decision_label
      : (nm.cumulative_label || nm.decision_label);
    const c2 = el("article", "macro-summary-card");
    const v2 = el("strong", "macro-summary-value fw-action-value", decisionTxt);
    v2.dataset.action = nm.expected_action;
    c2.append(
      el("span", "macro-summary-label", freshness.effectiveIdx === 0 ? "Expected decision" : "Implied vs. now"),
      v2,
      el("span", "macro-summary-detail", `${formatProb(nm.probability_pct)} · to ${nm.target_range_label}`)
    );

    const c3 = el("article", "macro-summary-card");
    c3.append(
      el("span", "macro-summary-label", "Current target range"),
      el("strong", "macro-summary-value", data.current.target_range_label),
      el("span", "macro-summary-detail", `EFFR ${data.current.effr_pct.toFixed(2)}% · ${formatDateLabel(data.current.effective_date)}`)
    );

    const last = data.meetings[data.meetings.length - 1];
    const c4 = el("article", "macro-summary-card");
    const lastLabel = formatDateLabel(last.meeting_date, { monthOnly: true });
    c4.append(
      el("span", "macro-summary-label", `Implied by ${lastLabel}`),
      el("strong", "macro-summary-value", `${last.effr_end_pct.toFixed(2)}%`),
      el("span", "macro-summary-detail", `${formatSignedBps(last.cum_delta_bps)} vs. EFFR · ${last.target_range_label}`)
    );

    grid.append(c1, c2, c3, c4);
    return grid;
  }

  function renderProbPanel(meeting, isNextMeeting, currentRangeLabel) {
    const box = el("div", "fw-prob-panel");
    const head = el("div", "fw-prob-head");
    const title = el("h3", "fw-prob-title", `Target-rate probabilities · ${meeting.label}${meeting.has_sep ? " (SEP)" : ""}`);
    const pills = el("div", "fw-prob-summary");
    const pillSpecs = isNextMeeting
      ? [["Cut", "cut_prob_pct", "is-cut"], ["Hold", "hold_prob_pct", "is-hold"], ["Hike", "hike_prob_pct", "is-hike"]]
      : [["Lower vs. now", "cut_prob_pct", "is-cut"], ["Same", "hold_prob_pct", "is-hold"], ["Higher vs. now", "hike_prob_pct", "is-hike"]];
    for (const [label, key, cls] of pillSpecs) {
      pills.appendChild(el("span", `fw-pill ${cls}`, `${label} ${formatProb(meeting[key])}`));
    }
    head.append(title, pills);

    const children = [head];
    if (!isNextMeeting) {
      children.push(
        el("p", "fw-prob-note", `Cumulative distribution vs. current ${currentRangeLabel} target range (single-meeting implied step: ${formatSignedBps(meeting.step_delta_bps)}).`)
      );
    }

    const maxProb = Math.max(...meeting.target_probs.map(b => b.prob_pct));
    const list = el("div", "fw-prob-list");
    for (const bucket of meeting.target_probs) {
      const isLeading = bucket.prob_pct === maxProb && maxProb > 0;
      const row = el("div", `fw-prob-row${isLeading ? " is-leading" : ""}`);
      const labelWrap = el("div", "fw-prob-label-wrap");
      labelWrap.append(
        el("span", "fw-prob-range", bucket.range_label),
        el("span", "fw-prob-move", formatSignedBps(bucket.move_bps))
      );

      const bar = document.createElement("progress");
      bar.className = "fw-prob-bar";
      bar.max = 100;
      bar.value = Math.max(0, Math.min(100, bucket.prob_pct));
      bar.setAttribute("aria-label", `${bucket.range_label} (${formatSignedBps(bucket.move_bps)}) probability`);
      if (isLeading) {
        bar.style.setProperty("--fw-bar-fill", meeting.expected_action === "cut" ? "var(--cool)" : meeting.expected_action === "hike" ? "var(--warn)" : "var(--accent)");
      } else {
        bar.style.setProperty("--fw-bar-fill", "var(--text-muted)");
      }

      row.append(labelWrap, bar, el("span", "fw-prob-pct", formatProb(bucket.prob_pct)));
      list.appendChild(row);
    }
    children.push(list);
    replaceChildrenSafe(box, children);
    return box;
  }

  function renderScheduleTable(data, selectedIdx, onSelect) {
    const wrap = el("div", "table-container fw-table-wrap");
    const table = el("table", "reference-table fw-table");
    const caption = el("caption", "sr-only", "Upcoming FOMC meetings and market-implied cumulative target-rate probabilities vs. current target range");
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const col of ["Meeting", "SEP", "Implied Rate", "Meeting Step", "Lower", "Same", "Higher", "Most Likely Range (vs. now)"]) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = col;
      hr.appendChild(th);
    }
    thead.appendChild(hr);

    const tbody = document.createElement("tbody");
    const rows = [];
    data.meetings.forEach((m, i) => {
      const tr = document.createElement("tr");
      tr.dataset.active = String(i === selectedIdx);
      tr.tabIndex = 0;
      tr.setAttribute("aria-label", `Select ${m.short_label} FOMC meeting`);
      tr.addEventListener("click", () => onSelect(i));
      tr.addEventListener("keydown", evt => {
        if (evt.key === "Enter" || evt.key === " ") {
          evt.preventDefault();
          onSelect(i);
        }
      });

      const tdDate = document.createElement("th");
      tdDate.scope = "row";
      tdDate.textContent = m.short_label;
      tr.append(
        tdDate,
        el("td", "", m.has_sep ? "Yes" : "\u2014"),
        el("td", "", `${m.effr_end_pct.toFixed(2)}%`),
        el("td", "", formatSignedBps(m.step_delta_bps)),
        el("td", "", formatProb(m.cut_prob_pct)),
        el("td", "", formatProb(m.hold_prob_pct)),
        el("td", "", formatProb(m.hike_prob_pct)),
        el("td", "", `${m.target_range_label} (${formatSignedBps(m.expected_move_bps)}, ${formatProb(m.probability_pct)})`)
      );
      tbody.appendChild(tr);
      rows.push(tr);
    });

    table.append(caption, thead, tbody);
    wrap.appendChild(table);
    return { wrap, rows };
  }

  function renderMethodology(data) {
    const details = el("details", "macro-guide fw-method");
    details.appendChild(el("summary", "", "Methodology & sources (CME FedWatch anchor-month model)"));
    details.appendChild(
      el(
        "p",
        "",
        "Probabilities are derived from CBOT 30-day Federal Funds futures (ZQ contracts), which settle on the monthly average Effective Federal Funds Rate (EFFR). Months without a scheduled FOMC meeting act as anchor months to isolate pre- and post-meeting implied rates, which are converted into a 25 bps binomial probability tree. Columns Lower/Same/Higher reflect cumulative probabilities relative to today's target range."
      )
    );
    const meta = document.createElement("p");
    meta.append(
      `Futures settle: ${formatDateLabel(data.sources.zq_as_of || data.as_of)} · ` +
      `EFFR: ${formatDateLabel(data.sources.effr_as_of || data.current.effective_date)} · ` +
      `Anchor months: ${(data.anchor_months || []).join(", ") || "none"} · `
    );
    const link = document.createElement("a");
    link.href = data.reference_url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Compare with CME FedWatch Tool \u2197";
    meta.appendChild(link);
    details.appendChild(meta);
    return details;
  }

  function renderFedWatch(container, statusEl, data, options) {
    if (!container) return null;
    const panel = typeof document !== "undefined" && document.getElementById ? document.getElementById("fedwatch-macro") : null;
    if (!validateFedWatch(data)) {
      container.innerHTML = '<div class="macro-summary-empty">FOMC rate expectations data is unavailable.</div>';
      if (statusEl) statusEl.textContent = "Unavailable";
      if (panel && panel.dataset) delete panel.dataset.state;
      return null;
    }

    const freshness = computeFreshness(data, options && options.todayIso);
    if (statusEl) {
      statusEl.textContent = freshness.isStale
        ? `As of ${formatDateLabel(data.as_of)} · update overdue`
        : `As of ${formatDateLabel(data.as_of)} · ZQ futures`;
    }
    if (panel && panel.dataset) {
      if (freshness.isStale) panel.dataset.state = "stale";
      else delete panel.dataset.state;
    }

    let selectedIdx = freshness.effectiveIdx;

    // Build static shells once so meeting selection preserves keyboard focus, <details> state & Focus-Zoom controls.
    const kpiGrid = renderKpis(data, freshness);

    const selector = el("div", "fw-meeting-tabs");
    selector.setAttribute("role", "group");
    selector.setAttribute("aria-label", "Select upcoming FOMC meeting");
    const chips = [];
    data.meetings.forEach((m, i) => {
      const btn = el("button", `chip fw-meeting-chip${i === selectedIdx ? " active" : ""}`);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(i === selectedIdx));
      const label = formatDateLabel(m.meeting_date, { monthOnly: true }).replace(/ (\d{4})$/, " '$1").replace("'20", "'");
      btn.append(el("span", "", label));
      if (m.has_sep) btn.append(el("span", "fw-sep-tag", "SEP"));
      btn.addEventListener("click", () => updateSelection(i));
      selector.appendChild(btn);
      chips.push(btn);
    });

    const probSlot = el("div", "fw-prob-slot");

    const chartFigure = el("figure", "fx-chart fw-chart-wrap");
    chartFigure.dataset.zoomKey = "fw-rate-path";
    const chartCap = el("figcaption", "sr-only", "Market-implied Federal Funds rate path across upcoming FOMC meetings");
    const svgSlot = el("div", "fw-svg-slot");
    chartFigure.append(chartCap, svgSlot);

    const { wrap: tableWrap, rows } = renderScheduleTable(data, selectedIdx, idx => updateSelection(idx));
    const methodDetails = renderMethodology(data);

    function updateSelection(idx) {
      if (idx < 0 || idx >= data.meetings.length) return;
      selectedIdx = idx;
      chips.forEach((btn, i) => {
        const active = i === selectedIdx;
        btn.className = `chip fw-meeting-chip${active ? " active" : ""}`;
        btn.setAttribute("aria-pressed", String(active));
      });
      rows.forEach((tr, i) => {
        tr.dataset.active = String(i === selectedIdx);
      });
      replaceChildrenSafe(probSlot, [
        renderProbPanel(data.meetings[selectedIdx], selectedIdx === 0, data.current.target_range_label),
      ]);
      replaceChildrenSafe(svgSlot, [buildRatePathSvg(data, selectedIdx, updateSelection)]);
    }

    replaceChildrenSafe(container, [kpiGrid, selector, probSlot, chartFigure, tableWrap, methodDetails]);
    updateSelection(selectedIdx);

    return { chips, rows, probSlot, chartFigure, methodDetails, updateSelection };
  }

  // Export pure helpers for offline Node VM tests.
  if (typeof globalThis !== "undefined") {
    globalThis.__fedwatchHelpers = {
      validateFedWatch,
      validateMeeting,
      formatDateLabel,
      formatMeetingCountdown,
      formatSignedBps,
      formatProb,
      computeFreshness,
      buildRatePathSvg,
      renderProbPanel,
      renderFedWatch,
    };
  }

  async function init() {
    const container = document.getElementById("fw-content");
    const statusEl = document.getElementById("fw-status");
    if (!container) return;
    try {
      const res = await fetch(DATA_PATH, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      renderFedWatch(container, statusEl, payload);
    } catch {
      renderFedWatch(container, statusEl, null);
    }
  }

  if (typeof document !== "undefined" && document.getElementById) {
    init();
  }
})();
