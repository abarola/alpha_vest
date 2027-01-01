const RADAR_PILLARS = [
  ["profitability", "Profitability"],
  ["growth", "Growth"],
  ["valuation", "Valuation"],
  ["graham-value-investor-indicator", "Graham"],
  ["debt-service", "Debt"],
  ["balance-sheet-strength", "Balance sheet"],
];
const RADAR_BAND_COLORS = {
  better: "var(--good, #7de0b7)",
  similar: "var(--cool, #84bdf2)",
  worse: "var(--bad, #f29b9b)",
  unavailable: "var(--text-muted, #8ca3aa)",
};
const RADAR_CENTER_X = 200;
const RADAR_CENTER_Y = 154;
const RADAR_RADIUS = 92;
const RADAR_AXIS_LABELS = [
  [200, 22, 37, "middle"],
  [294, 99, 114, "start"],
  [294, 199, 214, "start"],
  [200, 274, 289, "middle"],
  [106, 199, 214, "end"],
  [106, 99, 114, "end"],
];

function numeric(value) {
  if (typeof value === "string" && value.trim()) value = Number(value);
  return Number.isFinite(value) ? value : null;
}

function capexOutflow(row) {
  const capex = numeric(row.capex);
  if (capex === null || (capex === -1 && row.capex_one_unit_verified !== true)) return null;
  return -capex;
}

function metricValue(row, { metric, offset, minimum, positive, present }) {
  const raw = numeric(row[metric]);
  if (raw === null) return { value: null, result: "missing" };

  const value = raw + Number(offset || 0);
  const belowMinimum = minimum === "positive"
    ? value <= 0
    : minimum !== undefined && minimum !== null && minimum !== "" && value < Number(minimum);
  const invalidDenominator = (positive || "").split(" ").filter(Boolean).some((field) => {
    if (field === "capex_outflow") {
      const outflow = capexOutflow(row);
      return "capex" in row && (outflow === null || outflow <= 0);
    }
    const input = numeric(row[field]);
    return field in row && (input === null || input <= 0);
  });
  const missingInput = present && present in row && numeric(row[present]) === null;
  if (belowMinimum || invalidDenominator || missingInput) {
    return { value: null, result: "unusable" };
  }
  return { value, result: null };
}

function computeDistributions(rows, metricDefs) {
  const distributions = {};
  for (const def of metricDefs) {
    if (!def.direction) continue;
    const values = [];
    for (const row of rows) {
      const m = metricValue(row, def);
      if (m.value !== null && Number.isFinite(m.value)) values.push(m.value);
    }
    values.sort((a, b) => a - b);
    distributions[def.metric] = values;
  }
  return distributions;
}

function directionalPercentile(value, sortedVals, direction) {
  if (value === null || !Number.isFinite(value)) return null;
  const n = Array.isArray(sortedVals) ? sortedVals.length : 0;
  if (n === 0) return null;
  let lo = 0;
  let hiIdx = n;
  while (lo < hiIdx) {
    const mid = (lo + hiIdx) >>> 1;
    if (sortedVals[mid] < value) lo = mid + 1;
    else hiIdx = mid;
  }
  const left = lo;
  lo = left;
  hiIdx = n;
  while (lo < hiIdx) {
    const mid = (lo + hiIdx) >>> 1;
    if (sortedVals[mid] <= value) lo = mid + 1;
    else hiIdx = mid;
  }
  const right = lo;
  const rawPct = (100 * (left + 0.5 * (right - left))) / n;
  const pct = direction === "lower" ? 100 - rawPct : rawPct;
  return Math.max(0, Math.min(100, pct));
}

function formatOrdinal(n) {
  const nInt = Math.trunc(n);
  const mod100 = Math.abs(nInt) % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${nInt}th`;
  const mod10 = Math.abs(nInt) % 10;
  if (mod10 === 1) return `${nInt}st`;
  if (mod10 === 2) return `${nInt}nd`;
  if (mod10 === 3) return `${nInt}rd`;
  return `${nInt}th`;
}

function pillarBand(score) {
  if (score === null || score === undefined || !Number.isFinite(score)) return "unavailable";
  if (score >= 60) return "better";
  if (score <= 40) return "worse";
  return "similar";
}

function computePillarScores(row, sectionDefs, distributions) {
  return RADAR_PILLARS.map(([id, label]) => {
    const defs = (sectionDefs[id] || []).filter(
      (def) => Boolean(def.direction) && def.radarExclude !== "1"
    );
    const items = [];
    const byMetric = Object.create(null);
    for (const def of defs) {
      const m = metricValue(row, def);
      if (m.value === null) continue;
      const pct = directionalPercentile(m.value, distributions[def.metric] || [], def.direction);
      if (pct === null) continue;
      items.push([def.metric, pct]);
      byMetric[def.metric] = pct;
    }
    const usable = items.length;
    const total = defs.length;
    if (usable === 0) {
      return { id, label, score: null, rounded: null, band: "unavailable", usable: 0, total };
    }
    const slots = [];
    const dedupPair =
      id === "valuation" &&
      Object.prototype.hasOwnProperty.call(byMetric, "earnings_yield") &&
      Object.prototype.hasOwnProperty.call(byMetric, "price_to_earnings");
    if (dedupPair) {
      slots.push((byMetric.earnings_yield + byMetric.price_to_earnings) / 2);
    }
    for (const [metricName, pct] of items) {
      if (dedupPair && (metricName === "earnings_yield" || metricName === "price_to_earnings")) {
        continue;
      }
      slots.push(pct);
    }
    const score = slots.reduce((acc, v) => acc + v, 0) / slots.length;
    const rounded = Math.floor(score + 0.5);
    return { id, label, score, rounded, band: pillarBand(rounded), usable, total };
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    RADAR_PILLARS,
    numeric,
    capexOutflow,
    metricValue,
    computeDistributions,
    directionalPercentile,
    formatOrdinal,
    pillarBand,
    computePillarScores,
  };
}

if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", async () => {
  if (document.body.dataset.prerendered === "1") return;

  const main = document.querySelector(".stock-main");
  const cards = [...main.querySelectorAll("[data-metric]")];
  const fallbackStatus = document.getElementById("stock-data-status");
  const radarEl = document.getElementById("stock-radar");
  const params = new URLSearchParams(window.location.search);
  const band = Number(main.dataset.medianBand);
  const SVG_NS = "http://www.w3.org/2000/svg";

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    }
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function radarPoint(axisIndex, radius) {
    const angle = ((-90 + axisIndex * 60) * Math.PI) / 180;
    return [RADAR_CENTER_X + radius * Math.cos(angle), RADAR_CENTER_Y + radius * Math.sin(angle)];
  }

  function clearRadarMessage(message) {
    for (const badge of main.querySelectorAll("[data-pillar-pct]")) {
      badge.textContent = "—";
      delete badge.dataset.band;
      badge.removeAttribute("title");
    }
    if (!radarEl) return;
    radarEl.replaceChildren();
    const note = document.createElement("p");
    note.className = "stock-radar-empty";
    note.textContent = message;
    radarEl.appendChild(note);
  }

  function renderRadarChart(pillars, companyLabel) {
    for (const p of pillars) {
      const badge = main.querySelector(`[data-pillar-pct="${p.id}"]`);
      if (!badge) continue;
      badge.dataset.band = p.band;
      if (p.score === null) {
        badge.textContent = "N/A";
        badge.title = `${p.label}: N/A (0/${p.total} usable metrics)`;
      } else {
        const ord = formatOrdinal(p.rounded);
        badge.textContent = ord;
        badge.title = `${p.label}: ${ord} percentile (${p.usable}/${p.total} metrics)`;
      }
    }
    if (!radarEl) return;
    radarEl.replaceChildren();

    const summary = pillars.map((p) =>
      p.score === null ? `${p.label} N/A` : `${p.label} ${formatOrdinal(p.rounded)} percentile`
    ).join(", ");
    const svg = svgEl("svg", {
      class: "stock-radar-svg",
      viewBox: "0 0 400 308",
      role: "group",
      "aria-label": `${companyLabel} fundamental profile vs dashboard 50th percentile: ${summary}`,
    });

    for (const frac of [1, 0.75, 0.5, 0.25]) {
      const hexPts = [];
      for (let i = 0; i < 6; i += 1) {
        const [x, y] = radarPoint(i, RADAR_RADIUS * frac);
        hexPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      }
      if (frac === 1) {
        svg.appendChild(svgEl("polygon", { points: hexPts.join(" "), fill: "var(--chart-bg, #0c181e)", stroke: "var(--line, #233840)", "stroke-width": "1" }));
      } else if (frac === 0.5) {
        svg.appendChild(svgEl("polygon", { points: hexPts.join(" "), fill: "none", stroke: "var(--text-muted, #8ca3aa)", "stroke-opacity": "0.85", "stroke-width": "1.4", "stroke-dasharray": "4 3" }));
      } else {
        svg.appendChild(svgEl("polygon", { points: hexPts.join(" "), fill: "none", stroke: "var(--line, #233840)", "stroke-width": "1" }));
      }
    }

    for (let i = 0; i < 6; i += 1) {
      const [ox, oy] = radarPoint(i, RADAR_RADIUS);
      svg.appendChild(svgEl("line", {
        x1: RADAR_CENTER_X.toFixed(1),
        y1: RADAR_CENTER_Y.toFixed(1),
        x2: ox.toFixed(1),
        y2: oy.toFixed(1),
        stroke: "var(--line, #233840)",
        "stroke-width": "1",
      }));
    }

    const pts = pillars.map((p, i) => (p.score !== null ? radarPoint(i, (p.score / 100) * RADAR_RADIUS) : null));
    const valid = [];
    const missing = [];
    for (let i = 0; i < pts.length; i += 1) {
      if (pts[i]) valid.push([i, pts[i]]);
      else missing.push(i);
    }

    if (missing.length === 0) {
      svg.appendChild(svgEl("polygon", {
        points: valid.map(([, [x, y]]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "),
        fill: "var(--accent-soft-strong, rgba(108, 214, 196, 0.18))",
        stroke: "var(--accent, #6cd6c4)",
        "stroke-width": "2",
        "stroke-linejoin": "round",
      }));
    } else if (valid.length) {
      if (valid.length >= 3) {
        svg.appendChild(svgEl("polygon", {
          points: valid.map(([, [x, y]]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "),
          fill: "var(--accent-soft, rgba(108, 214, 196, 0.14))",
          stroke: "none",
        }));
        for (let k = 0; k < valid.length; k += 1) {
          const [i1, [x1, y1]] = valid[k];
          const [i2, [x2, y2]] = valid[(k + 1) % valid.length];
          if ((i2 - i1 + 6) % 6 === 1) {
            svg.appendChild(svgEl("line", {
              x1: x1.toFixed(1),
              y1: y1.toFixed(1),
              x2: x2.toFixed(1),
              y2: y2.toFixed(1),
              stroke: "var(--accent, #6cd6c4)",
              "stroke-width": "2",
              "stroke-linecap": "round",
            }));
          } else {
            svg.appendChild(svgEl("line", {
              x1: x1.toFixed(1),
              y1: y1.toFixed(1),
              x2: x2.toFixed(1),
              y2: y2.toFixed(1),
              stroke: "var(--accent, #6cd6c4)",
              "stroke-opacity": "0.5",
              "stroke-width": "1.6",
              "stroke-dasharray": "4 3",
              "stroke-linecap": "round",
            }));
          }
        }
      } else if (valid.length === 2) {
        const [i1, [x1, y1]] = valid[0];
        const [i2, [x2, y2]] = valid[1];
        if (Math.abs(i2 - i1) === 1 || Math.abs(i2 - i1) === 5) {
          svg.appendChild(svgEl("line", {
            x1: x1.toFixed(1),
            y1: y1.toFixed(1),
            x2: x2.toFixed(1),
            y2: y2.toFixed(1),
            stroke: "var(--accent, #6cd6c4)",
            "stroke-width": "2",
            "stroke-linecap": "round",
          }));
        } else {
          svg.appendChild(svgEl("line", {
            x1: x1.toFixed(1),
            y1: y1.toFixed(1),
            x2: x2.toFixed(1),
            y2: y2.toFixed(1),
            stroke: "var(--accent, #6cd6c4)",
            "stroke-opacity": "0.5",
            "stroke-width": "1.6",
            "stroke-dasharray": "4 3",
            "stroke-linecap": "round",
          }));
        }
      }
    } else {
      svg.appendChild(svgEl("text", {
        x: RADAR_CENTER_X.toFixed(1),
        y: (RADAR_CENTER_Y + 4).toFixed(1),
        "text-anchor": "middle",
        "font-size": "11",
        fill: "var(--text-muted, #8ca3aa)",
        "font-family": "Space Grotesk, system-ui, sans-serif",
      }, "Insufficient data"));
    }

    svg.appendChild(svgEl("text", {
      x: "206",
      y: "116",
      "font-size": "9.5",
      fill: "var(--text-muted, #8ca3aa)",
      "font-family": "Space Grotesk, system-ui, sans-serif",
      "paint-order": "stroke",
      stroke: "var(--chart-bg, #0c181e)",
      "stroke-width": "3",
      "stroke-linejoin": "round",
    }, "50"));

    for (const i of missing) {
      const [nx, ny] = radarPoint(i, 0.5 * RADAR_RADIUS);
      svg.appendChild(svgEl("circle", {
        cx: nx.toFixed(1),
        cy: ny.toFixed(1),
        r: "3.8",
        fill: "var(--bg, #091318)",
        stroke: "var(--text-muted, #8ca3aa)",
        "stroke-width": "1.5",
        "stroke-dasharray": "2 1.5",
      }));
    }

    for (const [i, [vx, vy]] of valid) {
      svg.appendChild(svgEl("circle", {
        cx: vx.toFixed(1),
        cy: vy.toFixed(1),
        r: "4.5",
        fill: RADAR_BAND_COLORS[pillars[i].band],
        stroke: "var(--bg, #091318)",
        "stroke-width": "1.6",
      }));
    }

    for (let i = 0; i < pillars.length; i += 1) {
      const p = pillars[i];
      const [lx, ly1, ly2, anchor] = RADAR_AXIS_LABELS[i];
      const color = RADAR_BAND_COLORS[p.band];
      const ordTxt = p.score === null ? "N/A" : formatOrdinal(p.rounded);
      const scoreTxt = p.score === null
        ? "N/A"
        : (p.usable < p.total ? `${ordTxt} (${p.usable}/${p.total})` : ordTxt);
      const titleTxt = p.score === null
        ? `${p.label}: N/A (0/${p.total} usable metrics)`
        : `${p.label}: ${ordTxt} percentile (${p.usable}/${p.total} metrics)`;

      const hitW = 96;
      const hitX = anchor === "middle" ? lx - hitW / 2 : (anchor === "start" ? lx - 4 : lx - hitW + 4);
      const hitY = ly1 - 13;
      const link = svgEl("a", { href: `#${p.id}`, class: "stock-radar-axis", "data-radar-axis": p.id });
      link.appendChild(svgEl("title", null, titleTxt));
      link.appendChild(svgEl("rect", {
        x: hitX.toFixed(1),
        y: hitY.toFixed(1),
        width: hitW.toFixed(1),
        height: "34",
        rx: "4",
        fill: "transparent",
        "pointer-events": "all",
      }));
      link.appendChild(svgEl("text", {
        class: "stock-radar-label",
        x: String(lx),
        y: String(ly1),
        "text-anchor": anchor,
        "font-size": "12",
        "font-weight": "600",
      }, p.label));
      link.appendChild(svgEl("text", {
        class: "stock-radar-score",
        x: String(lx),
        y: String(ly2),
        "text-anchor": anchor,
        "font-size": "11",
        "font-weight": "600",
        fill: color,
      }, scoreTxt));
      svg.appendChild(link);
    }

    radarEl.appendChild(svg);

    const legend = document.createElement("figcaption");
    legend.className = "stock-radar-legend";
    const items = [
      ["stock-radar-lg-stock", "This stock"],
      ["stock-radar-lg-typ", "Typical (50th pct)"],
      ["stock-radar-lg-dot stock-radar-lg-dot--good", "≥60 Strong"],
      ["stock-radar-lg-dot stock-radar-lg-dot--similar", "41–59 Mid"],
      ["stock-radar-lg-dot stock-radar-lg-dot--worse", "≤40 Weak"],
    ];
    for (const [cls, text] of items) {
      const wrap = document.createElement("span");
      wrap.className = "stock-radar-lg-item";
      const swatch = document.createElement("span");
      swatch.className = cls;
      swatch.setAttribute("aria-hidden", "true");
      wrap.appendChild(swatch);
      wrap.appendChild(document.createTextNode(text));
      legend.appendChild(wrap);
    }
    radarEl.appendChild(legend);
  }

  function median(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function formatParts(value, unit) {
    const units = {
      percent: [100, "%", 2],
      "percentage-points": [100, " pp", 2],
      points: [100, " pts", 2],
      multiple: [1, "×", 2],
      billions: [1e-9, " billion", 2],
      years: [1, value === 1 ? " year" : " years", Number.isInteger(value) ? 0 : 1],
      product: [1, "", 2],
    };
    const [scale, suffix, decimals] = units[unit];
    const amount = (value * scale).toFixed(decimals).replace(/^-0(?=\.0+$|$)/, "0");
    return { amount, scale, suffix };
  }

  function format(value, unit) {
    if (value === null) return "—";
    const { amount, suffix } = formatParts(value, unit);
    return amount + suffix;
  }

  function compare(metric, typical, { direction, unit }) {
    if (metric.result) return metric.result;
    if (!direction) return "scenario";
    if (typical === null) return "no-benchmark";

    const delta = metric.value - typical;
    if (format(metric.value, unit) === format(typical, unit) ||
        Math.abs(delta) <= Math.abs(typical) * band) return "similar";
    return (delta > 0) === (direction === "higher") ? "better" : "worse";
  }

  const resultLabels = {
    better: "Better than typical",
    similar: "Similar to typical",
    worse: "Worse than typical",
    missing: "Data unavailable",
    unusable: "Comparison unavailable",
    "no-benchmark": "Benchmark unavailable",
    scenario: "Scenario estimate",
  };

  function resultLabel(result, value, typical, unit) {
    if (result !== "better" && result !== "worse") return resultLabels[result];
    const { amount, scale } = formatParts(value, unit);
    const delta = (Number(amount) - Number(formatParts(typical, unit).amount)) / scale;
    const gap = format(Math.abs(delta), unit === "percent" ? "percentage-points" : unit);
    return `${resultLabels[result]} · ${gap} ${delta > 0 ? "higher" : "lower"}`;
  }

  function screenLabel(value, { screen, target, targetLabel }) {
    const threshold = Number(target);
    const passes = {
      "at-least": value >= threshold,
      equal: value === threshold,
      above: value > threshold,
      below: value < threshold,
    };
    const result = value === null ? "Unavailable" : (passes[screen] ? "Meets target" : "Misses target");
    return `${result} · Graham-style target is ${targetLabel}.`;
  }

  function show(row, medians, count) {
    const year = numeric(row.fiscal_year_number);
    const date = typeof row.period_end_date === "string"
      ? row.period_end_date.match(/^\d{4}-\d{2}-\d{2}(?=$|[ T])/)?.[0] : null;
    document.getElementById("stock-period").textContent = [
      year === null ? "Annual company data" : `Fiscal year ${year}`,
      date ? `Period ended ${date}` : null,
    ].filter(Boolean).join(" · ");
    const valBasis = document.getElementById("stock-valuation-basis");
    if (valBasis) {
      if (year !== null && date) {
        valBasis.textContent = `As of last 10-K (FY${year}, period ended ${date}) — scorecard valuation multiples use fiscal period-end market value, not today’s live price. See the charts above, Market Expectations, or Workspace for live-price valuation.`;
      } else if (year !== null) {
        valBasis.textContent = `As of last 10-K (FY${year}) — scorecard valuation multiples use fiscal period-end market value, not today’s live price. See the charts above, Market Expectations, or Workspace for live-price valuation.`;
      } else {
        valBasis.textContent = "Valuation figures below are calculated as of the latest annual 10-K filing (fiscal period end), not today’s live price.";
      }
    }
    document.getElementById("stock-cohort").textContent = count
      ? `${count.toLocaleString("en-US")} companies in the dashboard.` : "";

    for (const card of cards) {
      const definition = card.dataset;
      const metric = metricValue(row, definition);
      const typical = numeric(medians[definition.metric]);
      const result = compare(metric, typical, definition);
      card.dataset.result = result;
      card.querySelector("[data-value]").textContent = format(metric.value, definition.unit);
      const benchmark = card.querySelector("[data-median]");
      if (benchmark) benchmark.textContent = format(typical, definition.unit);
      card.querySelector("[data-comparison]").textContent =
        resultLabel(result, metric.value, typical, definition.unit);

      const screen = card.querySelector("[data-screen]");
      if (screen) {
        screen.textContent = screenLabel(metric.value, definition);
        screen.hidden = false;
      }
    }

    for (const summary of main.querySelectorAll("[data-summary]")) {
      const group = document.getElementById(summary.dataset.summary);
      const results = [...group.querySelectorAll("[data-metric][data-direction]")].map((card) => card.dataset.result);
      const counts = { better: 0, similar: 0, worse: 0, unavailable: 0 };
      for (const result of results) {
        counts[result in counts ? result : "unavailable"] += 1;
      }
      summary.textContent = Object.entries(counts)
        .filter(([, count]) => count > 0)
        .map(([result, count]) => `${count} ${result}`)
        .join(" · ");
    }
    fallbackStatus.hidden = true;
  }

  function unavailable(message) {
    fallbackStatus.textContent = message;
    for (const card of cards) card.querySelector("[data-comparison]").textContent = "Data unavailable";
    for (const summary of main.querySelectorAll("[data-summary]")) summary.textContent = "Comparison unavailable";
    clearRadarMessage("Profile unavailable");
  }

  function preloadedData() {
    if (window.__STOCK_PAGE_DATA__) return window.__STOCK_PAGE_DATA__;
    const embedded = document.getElementById("stock-page-data");
    try {
      return embedded ? JSON.parse(embedded.textContent) : null;
    } catch {
      return null;
    }
  }

  async function getDashboardRows() {
    const paths = ["data/", "../data/", "/data/"];
    for (const directory of paths) {
      try {
        const response = await fetch(directory + "financials_analysis_dashboard_offset_0.xlsx");
        if (!response.ok) continue;
        const workbook = XLSX.read(await response.arrayBuffer(), { type: "array" });
        const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: null });
        return rows.filter((row) => rowSymbol(row));
      } catch {
        // Try the next deployment path.
      }
    }
    return null;
  }

  function sanitizeSlug(raw) {
    return String(raw || "")
      .trim()
      .toUpperCase()
      .replace(/[:/\\\s]+/g, "-")
      .replace(/[^A-Z0-9._-]/g, "");
  }

  function splitSymbol(raw) {
    const clean = String(raw || "").trim().toUpperCase();
    const idx = clean.indexOf(":");
    if (idx < 0) return { base: clean, exchange: null };
    return { base: clean.slice(0, idx), exchange: clean.slice(idx + 1) };
  }

  function candidateStaticSlugs(sym) {
    const clean = String(sym || "").trim().toUpperCase();
    if (!clean) return [];
    const slugs = [];
    const add = (value) => {
      const slug = sanitizeSlug(value);
      if (slug && !slugs.includes(slug)) slugs.push(slug);
    };
    add(clean);
    const { base, exchange } = splitSymbol(clean);
    if (exchange !== null) {
      if (base.includes("-")) add(`${base.replace(/-/g, ".")}:${exchange}`);
    } else {
      add(`${clean}:US`);
      if (clean.includes("-")) add(`${clean.replace(/-/g, ".")}:US`);
    }
    return slugs;
  }

  function matchesStaticSymbol(pageSymbol, requestedSymbol) {
    const act = String(pageSymbol || "").trim().toUpperCase();
    const req = String(requestedSymbol || "").trim().toUpperCase();
    if (!act || !req) return false;
    if (act === req) return true;
    const normBase = (base) => base.replace(/-/g, ".");
    const actParts = splitSymbol(act);
    const reqParts = splitSymbol(req);
    if (reqParts.exchange !== null) {
      return actParts.exchange === reqParts.exchange && normBase(actParts.base) === normBase(reqParts.base);
    }
    return actParts.exchange === "US" && normBase(actParts.base) === normBase(reqParts.base);
  }

  async function loadSitemapStockSlugs() {
    const candidates = new Set(["sitemap.xml", "../sitemap.xml", "/sitemap.xml"].map((p) =>
      new URL(p, window.location.href).href));
    for (const url of candidates) {
      try {
        const response = await fetch(url, { cache: "no-cache" });
        if (!response.ok) continue;
        const xml = await response.text();
        const slugs = new Set();
        const matches = xml.matchAll(/<loc>\s*https?:\/\/[^<\s]+\/stocks\/([A-Za-z0-9._-]+?)(?:\.html)?\s*<\/loc>/gi);
        for (const match of matches) {
          if (match && match[1]) slugs.add(match[1].toUpperCase());
        }
        if (slugs.size) return slugs;
      } catch {
        // Try the next sitemap path.
      }
    }
    return null;
  }

  async function redirectToStatic(sym, preferredSlugs = null) {
    if (params.get("no_prerender") === "1") return false;
    const slugs = preferredSlugs ? preferredSlugs : candidateStaticSlugs(sym);
    for (const slug of slugs) {
      if (!slug ||
          window.location.pathname.endsWith(`/stocks/${slug}.html`) ||
          window.location.pathname.endsWith(`/stocks/${slug}`)) return false;
      const candidates = new Set([
        new URL(`/stocks/${slug}`, window.location.href).href,
        ...["stocks/", "../stocks/", "/stocks/"].map((directory) =>
          new URL(`${directory}${slug}.html`, window.location.href).href),
      ]);
      for (const url of candidates) {
        try {
          // The host can return the homepage with HTTP 200 for a missing file.
          const response = await fetch(url, { cache: "no-cache" });
          if (!response.ok) continue;
          const page = new DOMParser().parseFromString(await response.text(), "text/html");
          if (page.body.dataset.prerendered !== "1" || !matchesStaticSymbol(page.body.dataset.stockSymbol, sym)) continue;
          window.location.replace(url);
          return true;
        } catch {
          // Try the next available path.
        }
      }
    }
    return false;
  }

  function rowSymbol(row) {
    for (const [field, value] of Object.entries(row)) {
      if (["symbol", "ticker", "tick", "tic"].includes(field.trim().toLowerCase()) &&
          typeof value === "string" && value.trim()) return value.trim().toUpperCase();
    }
    return "";
  }

  const preloaded = preloadedData();
  const symbol = (
    params.get("symbol") ||
    params.get("ticker") ||
    document.body.dataset.stockSymbol ||
    preloaded?.symbol ||
    ""
  ).trim().toUpperCase();
  if (!symbol) {
    unavailable("Choose a stock from the rankings to see its metrics.");
    return;
  }
  document.title = `${symbol} financial analysis`;
  document.body.setAttribute("data-stock-symbol", symbol);
  document.getElementById("stock-symbol-header").textContent = symbol;
  const signalsLink = document.getElementById("stock-signals-link");
  if (signalsLink) {
    const baseSym = symbol.split(":")[0];
    signalsLink.href = `/?ticker=${encodeURIComponent(baseSym)}#portfolio`;
  }

  if (params.get("no_prerender") !== "1") {
    const sitemapSlugs = await loadSitemapStockSlugs();
    if (sitemapSlugs && sitemapSlugs.size) {
      const matched = candidateStaticSlugs(symbol).filter((slug) => sitemapSlugs.has(slug));
      if (matched.length && (await redirectToStatic(symbol, matched))) {
        return;
      }
    }
  }

  const rows = await getDashboardRows();
  // Never substitute a different listing when an exchange was specified.
  const row = rows?.find((record) => rowSymbol(record) === symbol) ||
    rows?.find((record) => matchesStaticSymbol(rowSymbol(record), symbol)) ||
    (!symbol.includes(":") && rows?.find((record) => rowSymbol(record).split(":")[0] === symbol));

  if (row) {
    const medians = {};
    for (const card of cards) {
      if (!card.dataset.direction) continue;
      medians[card.dataset.metric] = median(rows.map((record) => metricValue(record, card.dataset).value));
    }
    show(row, medians, rows.length);
    const metricDefs = cards.map((card) => ({ ...card.dataset }));
    const sectionDefs = {};
    for (const [secId] of RADAR_PILLARS) {
      const group = document.getElementById(secId);
      sectionDefs[secId] = group
        ? [...group.querySelectorAll("[data-metric][data-direction]")].map((card) => ({ ...card.dataset }))
        : [];
    }
    const distributions = computeDistributions(rows, metricDefs);
    const pillars = computePillarScores(row, sectionDefs, distributions);
    renderRadarChart(pillars, symbol);
  } else if (!(await redirectToStatic(symbol))) {
    if (!rows && preloaded?.stockData && preloaded?.medians &&
        (!preloaded.symbol || preloaded.symbol.trim().toUpperCase() === symbol)) {
      const medians = Object.fromEntries(cards.map(({ dataset }) =>
        [dataset.metric, metricValue(preloaded.medians, dataset).value]));
      show(preloaded.stockData, medians, preloaded.count);
      clearRadarMessage("Cohort percentile profile unavailable in compact fallback.");
    } else {
      unavailable(rows
        ? "This stock is unavailable in the financial dashboard. Choose another from the rankings."
        : "The financial dashboard could not be loaded. Retry or choose a stock from the rankings.");
    }
  }
});
