// Macroeconomic snapshot renderer.
const MACRO_SUMMARY_PATH = "data/macro_summary.json";

async function loadMacroSummary() {
  try {
    const res = await fetch(MACRO_SUMMARY_PATH, { cache: "no-store" });
    if (!res.ok) throw new Error("no macro summary");
    return await res.json();
  } catch {
    return null;
  }
}

function formatMetricValue(metric) {
  if (metric.id === "nyse_volume_ratio" && metric.status === "zero_declining_volume") return "∞×";
  if (!Number.isFinite(metric.value)) return "n/a";
  const decimals = Number.isInteger(metric.decimals) && metric.decimals >= 0 && metric.decimals <= 6 ? metric.decimals : 2;
  const value = Number(metric.value).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (metric.unit === "$/t") return `$${value}/t`;
  if (metric.unit === "CNY/t") return `¥${value}/t`;
  if (metric.unit === "$/lb") return `$${value}/lb`;
  if (metric.unit === "$/oz") return `$${value}/oz`;
  if (metric.unit === "$") return `$${value}`;
  return `${value}${metric.unit || ""}`;
}

const INTERACTIVE_COMMODITY_IDS = new Set(["oil", "coal", "lithium", "cobalt", "copper", "gold"]);
const INTERACTIVE_RATES_INFLATION_IDS = new Set(["fed_rate", "inflation"]);
const INTERACTIVE_MARKET_SIGNAL_IDS = new Set(["treasury_spread", "hy_spread", "vix", "equity_rp", "prime_rate"]);
const INTERACTIVE_GROWTH_BREADTH_IDS = new Set(["unemployment", "ism", "nyse_volume_ratio"]);

// Keep the order stable as readings cross thresholds.
const snapshotCharts = new Map([
  ["equity_rp", ["Equity risk premium", "Trailing proxy · S&P 500 less BBB yield"]],
  ["vix", ["VIX", "S&P 500 implied volatility"]],
  ["nyse_volume_ratio", ["NYSE volume ratio", "Advancing vs. declining volume"]],
  ["hy_spread", ["High-yield spread", "US option-adjusted credit spread"]],
  ["treasury_spread", ["Treasury spread", "10-year minus 3-month yield"]],
  ["fed_rate", ["Fed funds rate", "Effective overnight rate"]],
  ["prime_rate", ["Bank prime rate", "US prime lending rate"]],
  ["oil", ["Brent oil", "US dollars per barrel"]],
  ["coal", ["Coal price", "US dollars per metric ton"]],
  ["lithium", ["Lithium price", "Chinese yuan per metric ton"]],
  ["cobalt", ["Cobalt price", "US dollars per metric ton"]],
  ["copper", ["Copper price", "US dollars per pound"]],
  ["gold", ["Gold price", "US dollars per troy ounce"]],
  ["ism", ["ISM manufacturing", "Purchasing Managers’ Index"]],
  ["unemployment", ["US unemployment", "Seasonally adjusted US civilian rate"]],
  ["inflation", ["US inflation", "Year-over-year CPI change"]],
]);

const SNAPSHOT_GROUPS = [
  {
    id: "equities",
    label: "Equities",
    subtitle: "Valuation, implied volatility & market breadth",
    ids: ["equity_rp", "vix", "nyse_volume_ratio"],
  },
  {
    id: "fixed_income",
    label: "Fixed Income & Rates",
    subtitle: "Credit spreads, yield curve & borrowing costs",
    ids: ["hy_spread", "treasury_spread", "fed_rate", "prime_rate"],
  },
  {
    id: "commodities",
    label: "Commodities",
    subtitle: "Energy, industrial & precious metals",
    ids: ["oil", "coal", "lithium", "cobalt", "copper", "gold"],
  },
  {
    id: "macro_economy",
    label: "Macro Economy",
    subtitle: "Manufacturing, labor market & inflation",
    ids: ["ism", "unemployment", "inflation"],
  },
];

function groupSnapshotMetrics(metrics) {
  const byId = new Map(metrics.map(metric => [metric.id, metric]));
  const assigned = new Set();
  const groups = [];
  for (const spec of SNAPSHOT_GROUPS) {
    const items = [];
    for (const id of spec.ids) {
      if (byId.has(id)) {
        items.push(byId.get(id));
        assigned.add(id);
      }
    }
    if (items.length) groups.push({ ...spec, metrics: items });
  }
  const remainder = metrics.filter(metric => !assigned.has(metric.id));
  if (remainder.length) {
    groups.push({
      id: "other",
      label: "Other indicators",
      subtitle: "Additional tracked series",
      ids: remainder.map(metric => metric.id),
      metrics: remainder,
    });
  }
  return groups;
}

function hasPercentile(metric) {
  return Number.isFinite(metric.value) && Number.isFinite(metric.quantile)
    && metric.quantile >= 0 && metric.quantile <= 100;
}

function formatQuantile(metric) {
  return hasPercentile(metric) ? `Percentile ${metric.quantile.toFixed(1)}` : "";
}

function snapshotBand(rank) {
  if (rank < 10) return ["very-low", "Very low"];
  if (rank < 20) return ["low", "Low"];
  if (rank > 90) return ["very-high", "Very high"];
  if (rank > 80) return ["high", "High"];
  return ["typical", "Typical"];
}

function snapshotDate(day, monthOnly = false) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const date = new Date(day);
  if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(day)) return "";
  return date.toLocaleDateString("en-GB", {
    day: monthOnly ? undefined : "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

function snapshotElement(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function plainMacroMeaning(metric, band, available) {
  if (!available) return "";
  const v = metric.value;
  switch (metric.id) {
    case "equity_rp":
      if (band === "very-low" || band === "low") return "Thin reward for holding stocks over corporate bonds.";
      if (band === "high" || band === "very-high") return "Generous extra return cushion for owning stocks.";
      return "Normal stock-over-bond return cushion.";
    case "hy_spread":
      if (band === "very-high" || band === "high") return "Higher borrowing stress for riskier companies.";
      if (band === "low" || band === "very-low") return "Tight credit spreads; low perceived default risk.";
      return "Orderly corporate credit conditions.";
    case "vix":
      if (band === "very-high" || band === "high") return "Elevated fear; market expects large stock swings.";
      if (band === "low" || band === "very-low") return "Unusually quiet market with low priced-in fear.";
      return "Calm expected stock market swings.";
    case "ism":
      if (!Number.isFinite(v)) return "";
      if (v < 50) return "Below 50 signals shrinking US factory activity.";
      if (v >= 55) return "Above 55 signals brisk US factory expansion.";
      return "Above 50 signals modest US factory expansion.";
    case "treasury_spread":
      if (!Number.isFinite(v)) return "";
      if (v < 0) return "Inverted curve — historically a recession warning.";
      if (v < 0.75) return "Positive but flat curve; mild growth signal.";
      return "Healthy upward-sloping yield curve.";
    case "oil":
      if (band === "very-high" || band === "high") return "High energy costs can squeeze margins & inflation.";
      if (band === "low" || band === "very-low") return "Low oil acts as a tailwind for consumers.";
      return "Energy prices are in their typical range.";
    case "coal":
      if (band === "very-high" || band === "high") return "Elevated thermal & industrial energy cost.";
      if (band === "low" || band === "very-low") return "Soft coal pricing vs. recent history.";
      return "Near its typical multi-year range.";
    case "lithium":
      if (band === "very-high" || band === "high") return "Elevated battery-metal pricing vs. recent history.";
      if (band === "low" || band === "very-low") return "Depressed lithium pricing; supply overhang pressure.";
      return "Mid-range lithium pricing vs. recent years.";
    case "cobalt":
      if (band === "very-high" || band === "high") return "Elevated battery-metal pricing vs. recent history.";
      if (band === "low" || band === "very-low") return "Soft cobalt pricing vs. recent years.";
      return "Mid-range cobalt pricing vs. recent years.";
    case "copper":
      if (band === "very-high" || band === "high") return "Strong industrial-metal pricing signals firm demand or tight supply.";
      if (band === "low" || band === "very-low") return "Soft copper pricing often reflects slower industrial activity.";
      return "Copper trades near its multi-year range.";
    case "gold":
      if (band === "very-high" || band === "high") return "Elevated gold signals strong safe-haven or inflation-hedge demand.";
      if (band === "low" || band === "very-low") return "Subdued gold pricing vs. recent years.";
      return "Gold sits near the middle of its recent range.";
    case "unemployment":
      if (band === "very-high" || band === "high") return "Elevated joblessness signals labor-market slack.";
      if (band === "low" || band === "very-low") return "Tight US labor market near historical lows.";
      return "Moderate unemployment near long-term norms.";
    case "nyse_volume_ratio":
      if (metric.status === "zero_declining_volume" || (Number.isFinite(v) && v >= 2)) {
        return "Broad buying across the stock market.";
      }
      if (Number.isFinite(v) && v <= 0.5) return "Broad selling pressure across the stock market.";
      return "Balanced buying and selling volume.";
    case "fed_rate":
      if (band === "very-high" || band === "high") return "Restrictive rates; cash yields more, credit costs more.";
      if (band === "low" || band === "very-low") return "Accommodative low-rate backdrop.";
      return "Mid-range policy rate vs. long-term history.";
    case "prime_rate":
      if (band === "very-high" || band === "high") return "High bank borrowing cost for businesses.";
      if (band === "low" || band === "very-low") return "Low bank borrowing cost vs. history.";
      return "Typical bank lending rate.";
    case "inflation":
      if (band === "very-high" || band === "high") return "Elevated inflation erodes purchasing power.";
      if (band === "low" || band === "very-low") return "Cool inflation backdrop.";
      return "Moderate inflation near long-term norms.";
    default:
      return "";
  }
}

function buildMacroWeather(metrics) {
  const byId = new Map(metrics.map(m => [m.id, m]));
  const alerts = [];
  const watches = [];
  const positives = [];

  const ism = byId.get("ism");
  if (ism && Number.isFinite(ism.value)) {
    if (ism.value < 50) alerts.push(`ISM manufacturing contracting (${ism.value.toFixed(1)})`);
    else if (ism.value >= 52) positives.push(`manufacturing expanding (ISM ${ism.value.toFixed(1)})`);
  }
  const vix = byId.get("vix");
  if (vix && hasPercentile(vix)) {
    if (vix.quantile > 90) alerts.push(`VIX in top 10% of history (${vix.value.toFixed(1)})`);
    else if (vix.quantile > 80) watches.push(`elevated VIX (${vix.value.toFixed(1)})`);
    else if (vix.quantile <= 60) positives.push(`calm volatility (VIX ${vix.value.toFixed(1)})`);
  }
  const oil = byId.get("oil");
  if (oil && hasPercentile(oil)) {
    if (oil.quantile > 90) alerts.push(`Brent oil in top 10% ($${oil.value.toFixed(0)})`);
    else if (oil.quantile > 80) watches.push(`high Brent oil ($${oil.value.toFixed(0)})`);
  }
  const hy = byId.get("hy_spread");
  if (hy && hasPercentile(hy)) {
    if (hy.quantile > 90) watches.push(`wide high-yield spreads (${Math.round(hy.value)} bp)`);
    else if (hy.quantile > 80) watches.push(`elevated credit spreads (${Math.round(hy.value)} bp)`);
    else if (hy.quantile <= 50) positives.push(`orderly credit (${Math.round(hy.value)} bp)`);
  }
  const erp = byId.get("equity_rp");
  if (erp && hasPercentile(erp)) {
    if (erp.quantile < 10) watches.push(`very thin equity risk premium (${erp.value.toFixed(2)}%)`);
    else if (erp.quantile > 75) positives.push(`generous equity risk premium (${erp.value.toFixed(2)}%)`);
  }
  const ts = byId.get("treasury_spread");
  if (ts && Number.isFinite(ts.value)) {
    if (ts.value < 0) alerts.push(`inverted yield curve (${ts.value.toFixed(2)}%)`);
    else if (ts.value >= 0.5) positives.push(`positive yield curve (+${ts.value.toFixed(2)}%)`);
  }
  const nyse = byId.get("nyse_volume_ratio");
  if (nyse && Number.isFinite(nyse.value)) {
    if (nyse.value >= 2) positives.push(`strong buying breadth (${nyse.value.toFixed(1)}×)`);
    else if (nyse.value <= 0.5) watches.push(`weak selling breadth (${nyse.value.toFixed(2)}×)`);
  }
  const unemp = byId.get("unemployment");
  if (unemp && hasPercentile(unemp)) {
    if (unemp.quantile > 80) watches.push(`elevated US unemployment (${unemp.value.toFixed(1)}%)`);
    else if (unemp.quantile <= 25) positives.push(`tight US labor market (${unemp.value.toFixed(1)}% unemployment)`);
  }

  let tone = "good";
  let badge = "Calm backdrop";
  if (alerts.length > 0) {
    tone = "bad";
    badge = `${alerts.length} stress ${alerts.length === 1 ? "alert" : "alerts"}`;
  } else if (watches.length > 0) {
    tone = "warn";
    badge = `Mixed · ${watches.length} watch ${watches.length === 1 ? "item" : "items"}`;
  }

  const parts = [];
  if (alerts.length) parts.push(`Active stress: ${alerts.join("; ")}.`);
  if (watches.length) parts.push(`Keep an eye on: ${watches.join("; ")}.`);
  if (positives.length) parts.push(`Supportive signals: ${positives.slice(0, 3).join(", ")}.`);
  if (!parts.length) parts.push("Most tracked macro indicators sit near their historical middle.");

  const banner = snapshotElement("div", "macro-weather-banner");
  banner.dataset.tone = tone;
  const pill = snapshotElement("span", "macro-weather-badge", badge);
  const copy = snapshotElement("p", "macro-weather-text", parts.join(" "));
  banner.append(pill, copy);
  return banner;
}

function renderSnapshotCard(metric) {
  const [title, description] = snapshotCharts.get(metric.id) || [metric.label, ""];
  const breadth = metric.id === "nyse_volume_ratio";
  const infinite = breadth && metric.status === "zero_declining_volume";
  const date = snapshotDate(metric.date);
  const start = snapshotDate(metric.history_start, true);
  const available = date && (Number.isFinite(metric.value) || infinite);
  const ranked = available && hasPercentile(metric) && start && metric.history_start < metric.date
    && Number.isInteger(metric.observations) && metric.observations > 1;
  const [band, label] = ranked ? snapshotBand(metric.quantile) : ["unavailable", "Unranked"];
  const alertLabel = macroMetricAlert(metric);
  const context = breadth && metric.interpretation ? metric.interpretation : description;
  const plainText = plainMacroMeaning(metric, band, available);
  const card = snapshotElement("article", "macro-summary-card macro-focus");
  card.dataset.band = band;
  if (alertLabel && available) card.classList.add("macro-summary-card--elevated");
  const heading = snapshotElement("div", "macro-focus-row");
  heading.append(snapshotElement("h4", "macro-focus-title", title),
    snapshotElement("span", "macro-band", (available && alertLabel) || label));
  const reading = snapshotElement("div", "macro-focus-row");
  reading.append(snapshotElement("strong", "macro-reading", available ? formatMetricValue(metric) : "n/a"),
    snapshotElement("span", "macro-rank", ranked ? formatQuantile(metric) : "Rank unavailable"));
  const scale = snapshotElement("div", "macro-scale");
  scale.setAttribute("aria-hidden", "true");
  if (ranked) {
    const marker = document.createElement("span");
    marker.style.left = `${metric.quantile}%`;
    scale.appendChild(marker);
  }
  const footer = snapshotElement("div", "macro-focus-row");
  const isInteractiveCommodity = INTERACTIVE_COMMODITY_IDS.has(metric.id);
  const isInteractiveRatesInflation = INTERACTIVE_RATES_INFLATION_IDS.has(metric.id);
  const isInteractiveMarketSignal = INTERACTIVE_MARKET_SIGNAL_IDS.has(metric.id);
  const isInteractiveGrowthBreadth = INTERACTIVE_GROWTH_BREADTH_IDS.has(metric.id);
  const isInteractive = isInteractiveCommodity || isInteractiveRatesInflation || isInteractiveMarketSignal || isInteractiveGrowthBreadth;
  const chart = snapshotElement("button", "macro-chart", "View chart ↗");
  chart.type = "button";
  chart.setAttribute("aria-label", `Open interactive chart for ${metric.label}`);
  chart.addEventListener("click", () => {
    if (isInteractiveCommodity && typeof window !== "undefined" && typeof window.selectCommodityChart === "function") {
      if (window.selectCommodityChart(metric.id, { scroll: true })) return;
    }
    if (isInteractiveRatesInflation && typeof window !== "undefined") {
      if (typeof window.selectRatesInflationChart === "function" && window.selectRatesInflationChart(metric.id, { scroll: true })) return;
      document.getElementById?.("rates-inflation-macro")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (isInteractiveMarketSignal && typeof window !== "undefined") {
      if (typeof window.selectMarketSignalChart === "function" && window.selectMarketSignalChart(metric.id, { scroll: true })) return;
      document.getElementById?.("market-signals-macro")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (isInteractiveGrowthBreadth && typeof window !== "undefined") {
      if (typeof window.selectGrowthBreadthChart === "function" && window.selectGrowthBreadthChart(metric.id, { scroll: true })) return;
      document.getElementById?.("growth-breadth-macro")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
  });
  footer.append(snapshotElement("span", "", date || "Date unavailable"));
  if (isInteractive) {
    footer.appendChild(chart);
  }
  card.append(heading, snapshotElement("p", "macro-description", context), reading, scale);
  if (plainText) card.append(snapshotElement("p", "macro-plain", plainText));
  card.append(snapshotElement("div", "macro-history", ranked
      ? `${metric.observations.toLocaleString("en-GB")} observations since ${start}` : ""), footer);
  return card;
}

// Quantiles are percentages (0–100); compare the unrounded source value.
function isElevatedMacroMetric(metric) {
  return (
    (metric.id === "vix" || metric.id === "oil") &&
    hasPercentile(metric) &&
    metric.quantile > 90
  );
}

function macroMetricAlert(metric) {
  if (metric.id === "ism" && Number.isFinite(metric.value) && metric.value < 50) {
    return "Below 50 · Contraction";
  }
  return isElevatedMacroMetric(metric) ? "Top 10% of history" : "";
}

function renderMacroSummary(summary) {
  const root = document.getElementById("macro-summary");
  if (!root) return;

  const metrics = Array.isArray(summary?.metrics)
    ? summary.metrics.filter(m => m && typeof m.id === "string" && typeof m.label === "string") : [];
  if (!metrics.length) {
    root.innerHTML =
      '<div class="macro-summary-empty">Macro summary data is not available.</div>';
    return;
  }

  root.innerHTML = "";

  const header = document.createElement("div");
  header.className = "macro-summary-header";

  const title = document.createElement("h2");
  title.textContent = "Macro Snapshot";

  const meta = document.createElement("div");
  meta.className = "macro-summary-meta";
  const latest = snapshotDate(summary.as_of);
  meta.textContent = latest ? `Latest data · ${latest}` : "";

  header.appendChild(title);
  header.appendChild(meta);
  root.appendChild(header);
  root.appendChild(buildMacroWeather(metrics));

  const groups = groupSnapshotMetrics(metrics);
  const groupSections = [];

  if (groups.length > 1) {
    const nav = snapshotElement("div", "macro-category-tabs");
    nav.setAttribute("role", "group");
    nav.setAttribute("aria-label", "Filter macro snapshot by category");
    const buttons = [];
    const applyCategory = (selected) => {
      for (const btn of buttons) {
        const active = btn.dataset.category === selected;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      }
      for (const section of groupSections) {
        section.hidden = selected !== "all" && section.dataset.category !== selected;
      }
    };
    const makeTab = (id, label, count, active) => {
      const btn = snapshotElement("button", `chip macro-cat-chip${active ? " active" : ""}`);
      btn.type = "button";
      btn.dataset.category = id;
      btn.setAttribute("aria-pressed", String(active));
      const text = document.createElement("span");
      text.textContent = label;
      const badge = snapshotElement("span", "macro-cat-count", String(count));
      btn.append(text, badge);
      btn.addEventListener("click", () => applyCategory(id));
      buttons.push(btn);
      return btn;
    };
    nav.appendChild(makeTab("all", "All", metrics.length, true));
    for (const group of groups) {
      nav.appendChild(makeTab(group.id, group.label, group.metrics.length, false));
    }
    root.appendChild(nav);
  }

  const stack = snapshotElement("div", "macro-groups");
  for (const group of groups) {
    const section = snapshotElement("section", "macro-group");
    section.dataset.category = group.id;
    section.setAttribute("aria-label", group.label);

    const head = snapshotElement("header", "macro-group-head");
    const left = snapshotElement("div", "macro-group-heading");
    left.append(
      snapshotElement("h3", "macro-group-title", group.label),
      snapshotElement("span", "macro-group-subtitle", group.subtitle)
    );
    const countLabel = group.metrics.length === 1 ? "1 indicator" : `${group.metrics.length} indicators`;
    head.append(left, snapshotElement("span", "macro-group-count", countLabel));

    const grid = snapshotElement("div", "macro-summary-grid");
    const cols = group.metrics.length >= 5 ? 3 : group.metrics.length;
    if (cols >= 2 && cols <= 4) {
      grid.dataset.columns = String(cols);
    }
    for (const metric of group.metrics) {
      grid.appendChild(renderSnapshotCard(metric));
    }

    section.append(head, grid);
    groupSections.push(section);
    stack.appendChild(section);
  }

  const guide = snapshotElement("details", "macro-guide");
  guide.append(
    snapshotElement("summary", "", "How to read the snapshot"),
    snapshotElement("p", "", "The percentile shows the share of observations at or below the latest reading. Typical spans 20 to 80. Below 20 is low and above 80 is high. Below 10 is very low and above 90 is very high. Each card shows its own comparison period."),
    snapshotElement("p", "", "A red ISM badge flags manufacturing contraction below 50, regardless of percentile. The NYSE ratio divides advancing volume by declining volume. Its participation labels are illustrative."),
    snapshotElement("p", "", "The equity risk premium is a backward-looking proxy. It subtracts the US BBB corporate yield from the S&P 500 log return over 250 data rows. The high-yield spread uses the chart’s carried-forward values between quotes. Coal, lithium, cobalt, copper, and gold combine weekly and daily prices. Each observation has equal weight.")
  );
  root.append(stack, guide);
}

(async function init() {
  const summary = await loadMacroSummary();
  renderMacroSummary(summary);
})();
