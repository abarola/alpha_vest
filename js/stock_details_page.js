document.addEventListener("DOMContentLoaded", async () => {
  if (document.body.dataset.prerendered === "1") return;

  const main = document.querySelector(".stock-main");
  const cards = [...main.querySelectorAll("[data-metric]")];
  const fallbackStatus = document.getElementById("stock-data-status");
  const params = new URLSearchParams(window.location.search);
  const band = Number(main.dataset.medianBand);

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
      : minimum !== undefined && value < Number(minimum);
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

  async function redirectToStatic(symbol) {
    if (params.get("no_prerender") === "1") return false;
    const safe = symbol.replace(/[:/\\\s]+/g, "-").replace(/[^A-Z0-9._-]/g, "");
    if (!safe || window.location.pathname.endsWith(`/stocks/${safe}.html`)) return false;
    const candidates = new Set(["stocks/", "../stocks/", "/stocks/"].map((directory) =>
      new URL(`${directory}${safe}.html`, window.location.href).href));
    for (const url of candidates) {
      try {
        // The host can return the homepage with HTTP 200 for a missing file.
        const response = await fetch(url, { cache: "no-cache" });
        if (!response.ok) continue;
        const page = new DOMParser().parseFromString(await response.text(), "text/html");
        if (page.body.dataset.prerendered !== "1" || page.body.dataset.stockSymbol !== symbol) continue;
        window.location.replace(url);
        return true;
      } catch {
        // Try the next available path.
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
  const symbol = (params.get("symbol") || document.body.dataset.stockSymbol || preloaded?.symbol || "").trim().toUpperCase();
  if (!symbol) {
    unavailable("Choose a stock from the rankings to see its metrics.");
    return;
  }
  document.title = `${symbol} financial analysis`;
  document.getElementById("stock-symbol-header").textContent = symbol;
  const signalsLink = document.getElementById("stock-signals-link");
  if (signalsLink) {
    const baseSym = symbol.split(":")[0];
    signalsLink.href = `index.html?ticker=${encodeURIComponent(baseSym)}#portfolio`;
  }

  const rows = await getDashboardRows();
  // Never substitute a different listing when an exchange was specified.
  const row = rows?.find((record) => rowSymbol(record) === symbol) ||
    (!symbol.includes(":") && rows?.find((record) => rowSymbol(record).split(":")[0] === symbol));

  if (row) {
    const medians = {};
    for (const card of cards) {
      if (!card.dataset.direction) continue;
      medians[card.dataset.metric] = median(rows.map((record) => metricValue(record, card.dataset).value));
    }
    show(row, medians, rows.length);
  } else if (!(await redirectToStatic(symbol))) {
    if (!rows && preloaded?.stockData && preloaded?.medians &&
        (!preloaded.symbol || preloaded.symbol.trim().toUpperCase() === symbol)) {
      const medians = Object.fromEntries(cards.map(({ dataset }) =>
        [dataset.metric, metricValue(preloaded.medians, dataset).value]));
      show(preloaded.stockData, medians, preloaded.count);
    } else {
      unavailable(rows
        ? "This stock is unavailable in the financial dashboard. Choose another from the rankings."
        : "The financial dashboard could not be loaded. Retry or choose a stock from the rankings.");
    }
  }
});
