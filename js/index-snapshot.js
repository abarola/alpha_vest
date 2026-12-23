(() => {
  "use strict";

  function classify(score) {
    if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100) return null;
    if (score < 25) return { state: "very-cheap", label: "Very cheap", detail: "A deep drawdown relative to its own history. A strong signal to investigate potential value." };
    if (score < 50) return { state: "cheap", label: "May be cheap", detail: "A deeper-than-usual drawdown. The index may offer an opportunity worth a closer look." };
    if (score === 50) return { state: "neutral", label: "Neutral", detail: "At the midpoint of its historical drawdown range. No cheap or expensive signal." };
    if (score <= 80) return { state: "expensive", label: "Expensive", detail: "A shallower-than-usual drawdown. The index offers less of a drawdown discount." };
    return { state: "very-expensive", label: "Very expensive", detail: "Near the high end of its historical drawdown range. Little drawdown discount is available." };
  }

  function parseIsoDate(stamp) {
    if (typeof stamp !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(stamp)) return null;
    const parsed = new Date(`${stamp}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== stamp) return null;
    return parsed;
  }

  function formatUtcDate(d) {
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }

  function formatReturn(val, decimals = 1) {
    if (typeof val !== "number" || !Number.isFinite(val)) return "—";
    const clean = Math.abs(val) < 0.5 * Math.pow(10, -decimals) ? 0 : val;
    return `${clean > 0 ? "+" : ""}${clean.toFixed(decimals)}%`;
  }

  function formatDrawdown(val, decimals = 1) {
    if (typeof val !== "number" || !Number.isFinite(val) || val > 0) return "—";
    const clean = Math.abs(val) < 0.5 * Math.pow(10, -decimals) ? 0 : val;
    return `${clean.toFixed(decimals)}%`;
  }

  function returnTone(val) {
    if (typeof val !== "number" || !Number.isFinite(val)) return "flat";
    if (val > 0) return "pos";
    if (val < 0) return "neg";
    return "flat";
  }

  function drawdownTone(val) {
    if (typeof val !== "number" || !Number.isFinite(val) || val > 0) return "flat";
    if (val <= -15) return "neg";
    if (val <= -5) return "warn";
    return "flat";
  }

  function computeLagDays(analysisDate, priceDate) {
    if (!(analysisDate instanceof Date) || !(priceDate instanceof Date)) return null;
    if (!Number.isFinite(analysisDate.getTime()) || !Number.isFinite(priceDate.getTime())) return null;
    return Math.round((analysisDate.getTime() - priceDate.getTime()) / 86400000);
  }

  // Also available to the focused offline boundary checks.
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { classify, formatReturn, formatDrawdown, parseIsoDate, computeLagDays };
  }
  if (typeof document === "undefined") return;

  const card = document.getElementById("index-status-card");
  if (!card) return;
  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };
  const setStale = (id, stale) => {
    const el = document.getElementById(id);
    if (el && el.dataset) el.dataset.stale = stale ? "true" : "";
  };
  const setMetric = (id, text, tone) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    if (el.dataset) el.dataset.tone = tone;
  };
  const marker = document.getElementById("index-score-marker");

  const BRIEF_HINTS = {
    "very-cheap": "deep historical discount; strong value window.",
    cheap: "deeper-than-usual pullback; worth a closer look.",
    neutral: "middle of its historical drawdown range.",
    expensive: "shallow pullback; smaller discount than usual.",
    "very-expensive": "near record highs; little drawdown discount.",
  };

  function updateDates(analysisDate, priceDate) {
    if (priceDate) {
      const lagDays = computeLagDays(analysisDate, priceDate);
      const stale = lagDays !== null && lagDays > 3;
      setText(
        "brief-market-date",
        `Last price · ${formatUtcDate(priceDate)}${stale ? " · quote lag" : ""}`
      );
      setStale("brief-market-date", stale);
      setText(
        "index-snapshot-date",
        `Last price · ${formatUtcDate(priceDate)}${
          stale && analysisDate ? ` · checked ${formatUtcDate(analysisDate)} (quote lag)` : ""
        }`
      );
      setStale("index-snapshot-date", stale);
    } else if (analysisDate) {
      setText("brief-market-date", `Analysis date · ${formatUtcDate(analysisDate)}`);
      setStale("brief-market-date", false);
      setText("index-snapshot-date", `Analysis date · ${formatUtcDate(analysisDate)}`);
      setStale("index-snapshot-date", false);
    } else {
      setText("brief-market-date", "Price date unavailable");
      setStale("brief-market-date", false);
      setText("index-snapshot-date", "Price date unavailable");
      setStale("index-snapshot-date", false);
    }
  }

  function updatePerformance(perf) {
    const valid = perf && typeof perf === "object" && perf.currency === "EUR";
    const ytd = valid ? perf.ytd_pct : null;
    const cagr1y = valid ? perf.cagr_1y_pct : null;
    const cagr5y = valid ? perf.cagr_5y_pct : null;
    const ddAth = valid ? perf.drawdown_ath_pct : null;

    setMetric("brief-ytd", formatReturn(ytd, 1), returnTone(ytd));
    setMetric("brief-1y", formatReturn(cagr1y, 1), returnTone(cagr1y));
    setMetric("brief-5y", formatReturn(cagr5y, 1), returnTone(cagr5y));
    setMetric("brief-ath-dd", formatDrawdown(ddAth, 1), drawdownTone(ddAth));

    setMetric("index-ytd", formatReturn(ytd, 2), returnTone(ytd));
    setMetric("index-1y", formatReturn(cagr1y, 2), returnTone(cagr1y));
    setMetric("index-5y", formatReturn(cagr5y, 2), returnTone(cagr5y));
    setMetric("index-ath-dd", formatDrawdown(ddAth, 2), drawdownTone(ddAth));

    const athDate = valid ? parseIsoDate(perf.ath_date) : null;
    setText("brief-hurdle-note", "CSSPX.MI EUR · 0 = deepest discount, 100 = near highs.");
    setText("index-price-date", athDate ? `ATH ${formatUtcDate(athDate)}` : "");
    return valid ? parseIsoDate(perf.price_date) : null;
  }

  function updateOverview(score, signal) {
    const value = document.getElementById("brief-score");
    if (!value) return;
    value.textContent = score == null ? "—" : score.toFixed(2);
    const pin = document.getElementById("brief-marker");
    if (pin) {
      pin.hidden = score == null;
      if (!pin.hidden) pin.style.left = score + "%";
    }
    const verdict = document.getElementById("brief-market-verdict");
    if (verdict) {
      if (signal && BRIEF_HINTS[signal.state]) {
        verdict.dataset.state = signal.state;
        verdict.textContent = `${signal.label} — ${BRIEF_HINTS[signal.state]}`;
        verdict.hidden = false;
      } else {
        verdict.dataset.state = "";
        verdict.textContent = "";
        verdict.hidden = true;
      }
    }
  }

  function unavailable() {
    updateOverview(null, null);
    updatePerformance(null);
    updateDates(null, null);
    card.dataset.state = "unavailable";
    setText("index-signal", "Signal unavailable");
    setText("index-score", "—");
    setText("index-signal-detail", "The index snapshot could not be loaded. View the source chart for context.");
    if (marker) marker.hidden = true;
    const scale = document.getElementById("index-score-scale");
    if (scale) scale.setAttribute("aria-label", "Index drawdown score unavailable");
  }

  async function load() {
    try {
      const response = await fetch("data/index_snapshot.json", { cache: "no-cache" });
      if (!response.ok) throw new Error("Snapshot fetch failed");
      const data = await response.json();
      const signal = classify(data.invquant_dd);
      const parsed = parseIsoDate(data.analysis_date);
      if (data.schema_version !== 1 || data.symbol !== "CSSPX.MI" || !signal || !parsed) {
        throw new Error("Invalid index snapshot");
      }
      updateOverview(data.invquant_dd, signal);
      const priceDate = updatePerformance(data.performance);
      updateDates(parsed, priceDate);
      card.dataset.state = signal.state;
      setText("index-score", data.invquant_dd.toLocaleString("en-GB", { maximumFractionDigits: 2, minimumFractionDigits: 2 }));
      setText("index-signal", signal.label);
      setText("index-signal-detail", signal.detail);
      if (marker) {
        marker.style.left = `${data.invquant_dd}%`;
        marker.hidden = false;
      }
      const scale = document.getElementById("index-score-scale");
      if (scale) scale.setAttribute("aria-label", `Drawdown score ${data.invquant_dd} out of 100: ${signal.label}. Lower scores indicate deeper historical drawdown context.`);
    } catch (error) {
      unavailable();
    }
  }
  load();
})();
