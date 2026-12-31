/* Public-market interactive Fed rate, CPI YoY, M1 % GDP & Treasury yields explorer. Zero external chart runtime. */
(() => {
  "use strict";

  const REQUIRED_KEYS = [
    "fed_rate",
    "inflation_yoy",
    "m1_pct_gdp",
    "treasury_10y",
    "treasury_30y",
  ];
  const POLICY_KEYS = ["fed_rate", "inflation_yoy", "m1_pct_gdp"];
  const TREASURY_KEYS = ["treasury_10y", "treasury_30y"];
  const TIMEFRAMES = [
    ["5y", "5Y", 5],
    ["10y", "10Y", 10],
    ["20y", "20Y", 20],
    ["40y", "40Y", 40],
    ["all", "All", null],
  ];
  const ALLOWED_SOURCE_HOSTS = new Set(["fred.stlouisfed.org"]);

  const isFiniteNum = value => typeof value === "number" && Number.isFinite(value);
  const validDate = value =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;

  function validateSeries(key, entry) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    if (entry.id !== key) return false;
    if (typeof entry.name !== "string" || !entry.name.trim()) return false;
    if (typeof entry.fred_id !== "string" || !entry.fred_id.trim()) return false;
    if (typeof entry.unit !== "string" || !entry.unit.trim()) return false;
    if (typeof entry.frequency !== "string" || !entry.frequency.trim()) return false;
    if (!validDate(entry.history_start) || !validDate(entry.as_of)) return false;
    if (!Number.isInteger(entry.observations) || entry.observations < 2) return false;
    if (!isFiniteNum(entry.latest)) return false;
    try {
      const url = new URL(entry.source_url);
      if (url.protocol !== "https:" || !ALLOWED_SOURCE_HOSTS.has(url.hostname)) return false;
    } catch {
      return false;
    }
    if (!Array.isArray(entry.dates) || entry.dates.length < 2 || entry.dates.length > 20000) return false;
    if (!entry.dates.every((d, i) => validDate(d) && (!i || d > entry.dates[i - 1]))) return false;
    if (entry.dates[entry.dates.length - 1] !== entry.as_of) return false;
    if (!Array.isArray(entry.values) || entry.values.length !== entry.dates.length) return false;
    if (!entry.values.every(isFiniteNum)) return false;
    if (Math.abs(entry.values[entry.values.length - 1] - entry.latest) > 1e-4) return false;
    return true;
  }

  function validate(data) {
    if (!data || typeof data !== "object" || data.schema_version !== 1) return false;
    if (!validDate(data.as_of)) return false;
    if (!data.series || typeof data.series !== "object" || Array.isArray(data.series)) return false;
    return REQUIRED_KEYS.every(key => validateSeries(key, data.series[key]));
  }

  function formatPct(value, decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    const dec = Number.isInteger(decimals) && decimals >= 0 && decimals <= 4 ? decimals : 2;
    return `${value.toFixed(dec)}%`;
  }

  function formatSignedPct(value, decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    const dec = Number.isInteger(decimals) && decimals >= 0 && decimals <= 4 ? decimals : 2;
    if (Math.abs(value) < Math.pow(10, -dec) / 2) return `${(0).toFixed(dec)}%`;
    return `${value > 0 ? "+" : ""}${value.toFixed(dec)}%`;
  }

  function formatBps(value) {
    if (!isFiniteNum(value)) return "—";
    const n = Math.round(value);
    if (n === 0) return "0 bps";
    return `${n > 0 ? "+" : ""}${n} bps`;
  }

  function formatDateLabel(day, monthOnly = false) {
    if (!validDate(day)) return "—";
    return new Date(day).toLocaleDateString("en-GB", {
      day: monthOnly ? undefined : "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function ordinalPct(value) {
    if (!isFiniteNum(value)) return "—";
    const n = Math.round(value);
    const mod100 = n % 100;
    const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
    return `${n}${suffix} pct`;
  }

  function cutoffMsForRange(rangeId, endMs) {
    const spec = TIMEFRAMES.find(([id]) => id === rangeId);
    const years = spec ? spec[2] : null;
    if (!years || !isFiniteNum(endMs)) return -Infinity;
    const d = new Date(endMs);
    d.setUTCFullYear(d.getUTCFullYear() - years);
    return d.getTime();
  }

  function filterSeries(entry, rangeId, endMs) {
    const times = entry.dates.map(Date.parse);
    const cutoff = cutoffMsForRange(rangeId, endMs);
    if (!Number.isFinite(cutoff)) {
      return { dates: entry.dates, times, values: entry.values };
    }
    let start = times.findIndex(t => t >= cutoff);
    if (start < 0) return { dates: [], times: [], values: [] };
    // Include one prior anchor point so continuous lines reach the left edge cleanly.
    const anchor = start > 0 ? start - 1 : start;
    return {
      dates: entry.dates.slice(anchor),
      times: times.slice(anchor),
      values: entry.values.slice(anchor),
    };
  }

  // Returns index of latest observation <= targetMs, or null if targetMs precedes series start.
  function findNearestOrPrior(times, values, targetMs) {
    if (!Array.isArray(times) || !Array.isArray(values) || !times.length || times.length !== values.length) {
      return null;
    }
    if (!isFiniteNum(targetMs) || targetMs < times[0]) return null;
    let lo = 0;
    let hi = times.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      if (times[mid] <= targetMs) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (ans < 0 || !isFiniteNum(values[ans])) return null;
    return ans;
  }

  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function svgNode(tag, attrs, text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function computeExtent(vals, { forceIncludeZero = false } = {}) {
    const finite = vals.filter(isFiniteNum);
    if (!finite.length) return [0, 1];
    let min = Math.min(...finite);
    let max = Math.max(...finite);
    if (forceIncludeZero) {
      min = Math.min(min, 0);
      max = Math.max(max, 0);
    }
    const pad = (max - min || Math.abs(max) || 1) * 0.08;
    const lo = min < 0 ? min - pad : Math.max(0, min - pad);
    const hi = max + pad;
    return lo === hi ? [lo - 1, hi + 1] : [lo, hi];
  }

  function buildAxisPath(times, values, xFn, yFn, { stepPost = false, domainEndMs = null } = {}) {
    let d = "";
    let connected = false;
    let lastValid = null;
    for (let i = 0; i < times.length; i++) {
      const v = values[i];
      if (!isFiniteNum(v)) {
        connected = false;
        continue;
      }
      const px = xFn(times[i]).toFixed(1);
      const py = yFn(v).toFixed(1);
      if (!connected) {
        d += `M${px},${py}`;
      } else if (stepPost) {
        d += `H${px}V${py}`;
      } else {
        d += `L${px},${py}`;
      }
      lastValid = { t: times[i], py };
      connected = true;
    }
    if (stepPost && lastValid && isFiniteNum(domainEndMs) && domainEndMs > lastValid.t) {
      d += `H${xFn(domainEndMs).toFixed(1)}`;
    }
    return d;
  }

  function mountExplorer(root, content, data) {
    const endMs = Date.parse(data.as_of);
    const state = {
      range: "all",
      dualAxis: true,
      visible: {
        fed_rate: true,
        inflation_yoy: true,
        m1_pct_gdp: true,
      },
    };

    const observers = [];
    const disconnectObservers = () => {
      while (observers.length) observers.pop().disconnect();
    };

    const activePolicyKeys = () => POLICY_KEYS.filter(k => state.visible[k]);

    const seriesMeta = {
      fed_rate: { label: "Fed rate", cls: "ri-fed", lgCls: "ri-lg-fed", dotCls: "ri-dot-fed", unit: "%" },
      inflation_yoy: { label: "CPI YoY", cls: "ri-cpi", lgCls: "ri-lg-cpi", dotCls: "ri-dot-cpi", unit: "%" },
      m1_pct_gdp: { label: "M1 % GDP", cls: "ri-m1", lgCls: "ri-lg-m1", dotCls: "ri-dot-m1", unit: "% GDP" },
      treasury_10y: { label: "10Y Treasury", cls: "ri-t10", lgCls: "ri-lg-t10", dotCls: "ri-dot-t10", unit: "%" },
      treasury_30y: { label: "30Y Treasury", cls: "ri-t30", lgCls: "ri-lg-t30", dotCls: "ri-dot-t30", unit: "%" },
    };

    function renderKpis() {
      const fed = data.series.fed_rate;
      const cpi = data.series.inflation_yoy;
      const m1 = data.series.m1_pct_gdp;
      const t10 = data.series.treasury_10y;
      const t30 = data.series.treasury_30y;
      const headline = data.headline || {};
      const realRate = isFiniteNum(headline.real_fed_rate_pct)
        ? headline.real_fed_rate_pct
        : fed.latest - cpi.latest;
      const slopeBps = isFiniteNum(headline.slope_30y_10y_bps)
        ? headline.slope_30y_10y_bps
        : Math.round((t30.latest - t10.latest) * 100);

      const grid = node("div", "fx-values ri-kpis");

      const cFed = node("article", "macro-summary-card");
      cFed.append(
        node("div", "macro-summary-label", "Fed funds rate"),
        node("div", "macro-summary-value", formatPct(fed.latest)),
        node("div", "macro-summary-detail", `${ordinalPct(fed.percentile)} · ${formatDateLabel(fed.as_of)}`)
      );

      const cCpi = node("article", "macro-summary-card");
      const realDetail = node(
        "div",
        `macro-summary-detail ${realRate >= 0 ? "comm-pos" : "comm-neg"}`,
        `Real Fed rate ${formatSignedPct(realRate)} · ${formatDateLabel(cpi.as_of, true)}`
      );
      cCpi.append(
        node("div", "macro-summary-label", "US inflation (CPI YoY)"),
        node("div", "macro-summary-value", formatPct(cpi.latest)),
        realDetail
      );

      const cM1 = node("article", "macro-summary-card");
      cM1.append(
        node("div", "macro-summary-label", "M1 money supply / GDP"),
        node("div", "macro-summary-value", formatPct(m1.latest)),
        node("div", "macro-summary-detail", `Real M1 ÷ Real GDP · ${formatDateLabel(m1.as_of, true)}`)
      );

      const cTreas = node("article", "macro-summary-card");
      cTreas.append(
        node("div", "macro-summary-label", "US Treasuries (10Y / 30Y)"),
        node("div", "macro-summary-value", `${formatPct(t10.latest)} / ${formatPct(t30.latest)}`),
        node("div", "macro-summary-detail", `30Y–10Y slope ${formatBps(slopeBps)} · ${formatDateLabel(t10.as_of)}`)
      );

      grid.append(cFed, cCpi, cM1, cTreas);
      return grid;
    }

    function renderChartCard({ zoomKey, title, keys, allowDualAxis, annotations }) {
      const figure = node("figure", "fx-chart ri-chart");
      figure.dataset.zoomKey = zoomKey;
      figure.append(node("h3", "", title));

      const hasM1 = keys.includes("m1_pct_gdp");
      const hasRateOrCpi = keys.includes("fed_rate") || keys.includes("inflation_yoy");
      const useDual = allowDualAxis && state.dualAxis && hasM1 && hasRateOrCpi;

      const legend = node("div", "comm-legend ri-legend");
      keys.forEach(key => {
        const meta = seriesMeta[key];
        let label = meta.label;
        if (useDual) {
          label += key === "m1_pct_gdp" ? " (right · % GDP)" : " (left · %)";
        } else if (hasM1 && !hasRateOrCpi && key === "m1_pct_gdp") {
          label += " (% GDP)";
        }
        legend.append(node("span", meta.lgCls, label));
      });
      figure.append(legend);

      const plot = node("div", "ri-plot");
      figure.append(plot);

      const readout = node("p", "fx-readout ri-readout");
      readout.setAttribute("aria-live", "polite");
      figure.append(readout);

      const filteredMap = {};
      const dateSet = new Set();
      let minSeriesMs = Infinity;
      let maxSeriesMs = -Infinity;
      keys.forEach(key => {
        const sliced = filterSeries(data.series[key], state.range, endMs);
        filteredMap[key] = sliced;
        sliced.dates.forEach((d, idx) => {
          dateSet.add(d);
          const t = sliced.times[idx];
          if (t < minSeriesMs) minSeriesMs = t;
          if (t > maxSeriesMs) maxSeriesMs = t;
        });
      });

      const rangeCutoff = cutoffMsForRange(state.range, endMs);
      const startMs = Number.isFinite(rangeCutoff) ? Math.max(minSeriesMs, rangeCutoff) : minSeriesMs;
      const domainEndMs = Math.max(startMs + 86400000, maxSeriesMs);

      const masterDates = Array.from(dateSet)
        .filter(d => Date.parse(d) >= startMs)
        .sort();
      if (!masterDates.length) {
        masterDates.push(...Array.from(dateSet).sort());
      }
      const masterTimes = masterDates.map(Date.parse);
      const lastIdx = masterTimes.length - 1;
      let selected = Math.max(0, lastIdx);

      function drawSvg() {
        const width = Math.max(270, plot.clientWidth || 900);
        const height = width < 600 ? 255 : 310;
        const left = width < 600 ? 48 : 56;
        const right = useDual ? (width < 600 ? width - 46 : width - 56) : (width < 600 ? width - 14 : width - 22);
        const top = 18;
        const bottom = height - 30;
        const spanT = domainEndMs - startMs || 1;
        const xFn = t => left + ((t - startMs) / spanT) * (right - left);

        const leftKeys = useDual ? keys.filter(k => k !== "m1_pct_gdp") : keys;
        const rightKeys = useDual ? ["m1_pct_gdp"] : [];

        const inWindowValues = key => {
          const sl = filteredMap[key];
          const vis = [];
          for (let i = 0; i < sl.times.length; i++) {
            if (sl.times[i] >= startMs && isFiniteNum(sl.values[i])) vis.push(sl.values[i]);
          }
          return vis.length ? vis : sl.values;
        };

        const leftVals = leftKeys.flatMap(inWindowValues);
        const [yLMin, yLMax] = computeExtent(leftVals, { forceIncludeZero: false });
        const yLFn = v => bottom - ((v - yLMin) / (yLMax - yLMin || 1)) * (bottom - top);

        let yRMin = 0;
        let yRMax = 1;
        let yRFn = yLFn;
        if (useDual) {
          const rightVals = rightKeys.flatMap(inWindowValues);
          [yRMin, yRMax] = computeExtent(rightVals, { forceIncludeZero: false });
          yRFn = v => bottom - ((v - yRMin) / (yRMax - yRMin || 1)) * (bottom - top);
        }

        const svg = svgNode("svg", {
          viewBox: `0 0 ${width} ${height}`,
          role: "img",
          tabindex: "0",
          "aria-label": `${title}. Use mouse or arrow keys to inspect historical values.`,
        });
        const clipId = `ri-clip-${zoomKey}`;
        const defs = svgNode("defs", {});
        const clipPath = svgNode("clipPath", { id: clipId });
        clipPath.append(svgNode("rect", { x: left, y: top - 2, width: Math.max(1, right - left), height: bottom - top + 4 }));
        defs.append(clipPath);
        svg.append(defs);
        svg.append(
          svgNode("title", {}, `${title}: ${masterDates[0] || data.as_of} to ${masterDates[lastIdx] || data.as_of}`),
          svgNode("desc", {}, `Interactive time series chart from FRED covering ${keys.map(k => seriesMeta[k].label).join(", ")}.`)
        );

        // Horizontal gridlines & left Y-axis ticks
        for (let i = 0; i <= 4; i++) {
          const v = yLMin + (i * (yLMax - yLMin)) / 4;
          const py = yLFn(v);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
          svg.append(
            svgNode(
              "text",
              { x: left - 8, y: py + 4, "text-anchor": "end" },
              `${v.toFixed(Math.abs(yLMax - yLMin) < 8 ? 1 : 0)}%`
            )
          );
        }

        // Right Y-axis ticks (dual-axis M1 % GDP)
        if (useDual) {
          for (let i = 0; i <= 4; i++) {
            const v = yRMin + (i * (yRMax - yRMin)) / 4;
            const py = yRFn(v);
            svg.append(
              svgNode(
                "text",
                { x: right + 8, y: py + 4, "text-anchor": "start", class: "ri-axis-right" },
                `${v.toFixed(0)}%`
              )
            );
          }
        }

        // Dashed 0% baseline when negative values (e.g. deflation) are visible on left axis
        if (yLMin < 0 && yLMax > 0) {
          const pyZero = yLFn(0);
          svg.append(svgNode("line", { x1: left, x2: right, y1: pyZero, y2: pyZero, class: "ri-zero" }));
        }

        // X-axis ticks
        const xTicks = width < 550 ? 3 : 6;
        for (let i = 0; i < xTicks; i++) {
          const t = startMs + (spanT * i) / (xTicks - 1);
          const d = new Date(t);
          const label = state.range === "5y"
            ? d.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })
            : String(d.getUTCFullYear());
          svg.append(
            svgNode(
              "text",
              {
                x: xFn(t),
                y: height - 6,
                "text-anchor": i === 0 ? "start" : i === xTicks - 1 ? "end" : "middle",
              },
              label
            )
          );
        }

        // May 2020 M1 redefinition annotation when M1 is plotted and in range
        if (Array.isArray(annotations)) {
          annotations.forEach(ann => {
            if (!ann || !validDate(ann.date) || !keys.includes(ann.series)) return;
            const annMs = Date.parse(ann.date);
            if (annMs <= startMs || annMs >= domainEndMs) return;
            const px = xFn(annMs);
            svg.append(svgNode("line", { x1: px, x2: px, y1: top, y2: bottom, class: "ri-annot-line" }));
            const placeLeft = px > width * 0.72;
            const textEl = svgNode(
              "text",
              {
                x: placeLeft ? px - 5 : px + 5,
                y: top + 10,
                "text-anchor": placeLeft ? "end" : "start",
                class: "ri-annot-label",
              },
              "M1 redef."
            );
            textEl.append(svgNode("title", {}, ann.label || "May 2020 Fed M1 redefinition"));
            svg.append(textEl);
          });
        }

        // Plot series lines inside clipPath (quarterly M1 uses step-post to align exactly with hover dot)
        const plotGroup = svgNode("g", { "clip-path": `url(#${clipId})` });
        keys.forEach(key => {
          const sliced = filteredMap[key];
          const yFn = useDual && key === "m1_pct_gdp" ? yRFn : yLFn;
          const dPath = buildAxisPath(sliced.times, sliced.values, xFn, yFn, {
            stepPost: key === "m1_pct_gdp",
            domainEndMs,
          });
          if (dPath) {
            plotGroup.append(svgNode("path", { d: dPath, class: `fx-path ${seriesMeta[key].cls}` }));
          }
        });
        svg.append(plotGroup);

        // Interactive crosshair & dots
        const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
        svg.append(cursor);
        const dots = {};
        keys.forEach(key => {
          const dot = svgNode("circle", { r: "3.75", class: `ri-dot ${seriesMeta[key].dotCls}` });
          dots[key] = dot;
          svg.append(dot);
        });

        function show(index) {
          if (!masterTimes.length) return;
          selected = Math.max(0, Math.min(lastIdx, index));
          const targetMs = masterTimes[selected];
          const px = xFn(targetMs);
          cursor.setAttribute("x1", px);
          cursor.setAttribute("x2", px);

          const valuesAt = {};
          keys.forEach(key => {
            const sliced = filteredMap[key];
            const pos = findNearestOrPrior(sliced.times, sliced.values, targetMs);
            const val = pos !== null ? sliced.values[pos] : null;
            valuesAt[key] = val;
            const dot = dots[key];
            if (isFiniteNum(val)) {
              const yFn = useDual && key === "m1_pct_gdp" ? yRFn : yLFn;
              dot.setAttribute("cx", px);
              dot.setAttribute("cy", yFn(val));
              dot.removeAttribute("visibility");
            } else {
              dot.setAttribute("visibility", "hidden");
            }
          });

          const parts = [formatDateLabel(masterDates[selected])];
          keys.forEach(key => {
            const meta = seriesMeta[key];
            parts.push(
              isFiniteNum(valuesAt[key])
                ? `${meta.label} ${valuesAt[key].toFixed(2)}%`
                : `${meta.label} —`
            );
          });
          if (keys.includes("fed_rate") && keys.includes("inflation_yoy")) {
            const fv = valuesAt.fed_rate;
            const cv = valuesAt.inflation_yoy;
            if (isFiniteNum(fv) && isFiniteNum(cv)) {
              parts.push(`Real rate ${formatSignedPct(fv - cv)}`);
            }
          }
          if (keys.includes("treasury_10y") && keys.includes("treasury_30y")) {
            const v10 = valuesAt.treasury_10y;
            const v30 = valuesAt.treasury_30y;
            if (isFiniteNum(v10) && isFiniteNum(v30)) {
              parts.push(`30Y−10Y ${formatBps((v30 - v10) * 100)}`);
            }
          }
          readout.textContent = parts.join(" · ");
        }

        svg.addEventListener("pointermove", event => {
          if (!masterTimes.length) return;
          const bounds = svg.getBoundingClientRect();
          const px = ((event.clientX - bounds.left) / (bounds.width || 1)) * width;
          const targetT = startMs + ((px - left) / (right - left || 1)) * spanT;
          let lo = 0;
          let hi = lastIdx;
          while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (masterTimes[mid] < targetT) lo = mid + 1;
            else hi = mid;
          }
          show(lo && Math.abs(masterTimes[lo - 1] - targetT) < Math.abs(masterTimes[lo] - targetT) ? lo - 1 : lo);
        });
        svg.addEventListener("keydown", event => {
          const next = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: lastIdx }[event.key];
          if (next !== undefined) {
            event.preventDefault();
            show(next);
          }
        });

        plot.replaceChildren(svg);
        show(selected);
      }

      drawSvg();
      if (typeof ResizeObserver !== "undefined") {
        let prevWidth = plot.clientWidth;
        const obs = new ResizeObserver(() => {
          if (Math.abs(plot.clientWidth - prevWidth) > 2) {
            prevWidth = plot.clientWidth;
            drawSvg();
          }
        });
        obs.observe(plot);
        observers.push(obs);
      }

      return figure;
    }

    function renderTable() {
      const wrap = node("div", "fx-table-wrap");
      wrap.tabIndex = 0;
      wrap.setAttribute("role", "region");
      wrap.setAttribute("aria-label", "Historical context for Fed rate, inflation, M1 % GDP, and Treasury yields");
      const table = node("table", "ri-table");
      const thead = node("thead");
      const hrow = node("tr");
      ["Series", "Latest", "P10", "Median", "P90", "History Pct", "Min – Max", "As of"].forEach(label => {
        const th = node("th", "", label);
        th.scope = "col";
        hrow.append(th);
      });
      thead.append(hrow);

      const tbody = node("tbody");
      REQUIRED_KEYS.forEach(key => {
        const s = data.series[key];
        const tr = node("tr");
        const fmtVal = v => (isFiniteNum(v) ? `${v.toFixed(2)}%` : "—");
        const minMax = isFiniteNum(s.min) && isFiniteNum(s.max)
          ? `${s.min.toFixed(2)} – ${s.max.toFixed(2)}%`
          : "—";
        tr.append(
          node("th", "", s.name),
          node("td", "", fmtVal(s.latest)),
          node("td", "", fmtVal(s.p10)),
          node("td", "", fmtVal(s.p50)),
          node("td", "", fmtVal(s.p90)),
          node("td", "fx-rank", isFiniteNum(s.percentile) ? ordinalPct(s.percentile) : "—"),
          node("td", "", minMax),
          node("td", "", formatDateLabel(s.as_of))
        );
        tbody.append(tr);
      });

      table.append(thead, tbody);
      wrap.append(table);
      return wrap;
    }

    function renderDetails() {
      const details = node("details", "fx-details");
      details.append(
        node("summary", "", "Methodology, M1 redefinition note & FRED sources"),
        node(
          "p",
          "",
          data.methodology ||
            "Summary statistics and historical percentiles use the full native FRED series. Daily series are plotted using end-of-week observations while preserving exact latest, start, and extreme points."
        ),
        node(
          "p",
          "",
          "Real Fed rate in the readout equals the effective Fed funds rate minus the latest available year-over-year CPI inflation reading. In May 2020 the Federal Reserve reclassified savings deposits into M1, causing a permanent upward step in M1 % of real GDP. Descriptive macro data only; not investment advice."
        )
      );
      const list = node("ul");
      REQUIRED_KEYS.forEach(key => {
        const s = data.series[key];
        const li = node("li");
        const link = node("a", "", `${s.name} (${s.fred_id})`);
        link.href = s.source_url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        li.append(
          link,
          document.createTextNode(
            ` · ${s.observations.toLocaleString("en-GB")} ${s.frequency} obs (${formatDateLabel(s.history_start)} – ${formatDateLabel(s.as_of)})`
          )
        );
        list.append(li);
      });
      details.append(list);
      return details;
    }

    function render() {
      disconnectObservers();
      content.replaceChildren();

      // Toolbar: timeframes + series toggles + axis mode
      const toolbar = node("div", "comm-toolbar ri-toolbar");
      const ranges = node("div", "comm-ranges");
      ranges.setAttribute("role", "group");
      ranges.setAttribute("aria-label", "Timeframe");
      TIMEFRAMES.forEach(([id, label]) => {
        const btn = node("button", `comm-pill comm-pill-sm${state.range === id ? " active" : ""}`, label);
        btn.type = "button";
        btn.dataset.range = id;
        btn.setAttribute("aria-pressed", String(state.range === id));
        btn.addEventListener("click", () => {
          if (state.range === id) return;
          state.range = id;
          render();
        });
        ranges.append(btn);
      });

      const rightControls = node("div", "comm-controls-right");
      const toggles = node("div", "comm-toggles");
      toggles.setAttribute("role", "group");
      toggles.setAttribute("aria-label", "Series overlays");
      POLICY_KEYS.forEach(key => {
        const meta = seriesMeta[key];
        const active = Boolean(state.visible[key]);
        const btn = node("button", `comm-pill comm-pill-sm${active ? " active" : ""}`, meta.label);
        btn.type = "button";
        btn.dataset.series = key;
        btn.setAttribute("aria-pressed", String(active));
        btn.addEventListener("click", () => {
          const currentlyActive = activePolicyKeys();
          if (state.visible[key] && currentlyActive.length === 1) return;
          state.visible[key] = !state.visible[key];
          render();
        });
        toggles.append(btn);
      });

      const activeKeys = activePolicyKeys();
      const canDual = activeKeys.includes("m1_pct_gdp") && (activeKeys.includes("fed_rate") || activeKeys.includes("inflation_yoy"));
      const axisBtn = node(
        "button",
        `comm-pill comm-pill-sm ri-axis-btn${state.dualAxis && canDual ? " active" : ""}`,
        state.dualAxis ? "Dual axis" : "Shared %"
      );
      axisBtn.type = "button";
      axisBtn.dataset.axisMode = state.dualAxis ? "dual" : "shared";
      axisBtn.disabled = !canDual;
      axisBtn.setAttribute("aria-pressed", String(state.dualAxis && canDual));
      axisBtn.setAttribute("aria-label", "Toggle dual Y-axis for M1 percentage of GDP");
      if (canDual) {
        axisBtn.addEventListener("click", () => {
          state.dualAxis = !state.dualAxis;
          render();
        });
      }

      rightControls.append(toggles, axisBtn);
      toolbar.append(ranges, rightControls);
      content.append(toolbar);

      content.append(renderKpis());

      content.append(
        renderChartCard({
          zoomKey: "ri-policy",
          title: "Fed funds rate, yearly CPI inflation & M1 (% of Real GDP)",
          keys: activePolicyKeys(),
          allowDualAxis: true,
          annotations: data.annotations,
        })
      );

      content.append(
        renderChartCard({
          zoomKey: "ri-treasuries",
          title: "US Treasury yields (10-year & 30-year)",
          keys: TREASURY_KEYS,
          allowDualAxis: false,
          annotations: null,
        })
      );

      content.append(
        node("h3", "comm-table-title", "Full-history context · FRED native series"),
        renderTable(),
        renderDetails()
      );
    }

    render();

    window.selectRatesInflationChart = (metricId, { scroll = true } = {}) => {
      const map = { fed_rate: "fed_rate", inflation: "inflation_yoy", inflation_yoy: "inflation_yoy", m1_pct_gdp: "m1_pct_gdp" };
      const targetKey = map[metricId];
      if (!targetKey) return false;
      if (!state.visible[targetKey]) {
        state.visible[targetKey] = true;
        render();
      }
      if (scroll && typeof root.scrollIntoView === "function") {
        root.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return true;
    };
  }

  if (typeof module !== "undefined") {
    module.exports = {
      validate,
      filterSeries,
      findNearestOrPrior,
      formatPct,
      formatSignedPct,
      formatBps,
    };
  }
  if (typeof document === "undefined") return;

  const root = document.getElementById("rates-inflation-macro");
  const content = document.getElementById("ri-content");
  const status = document.getElementById("ri-status");
  if (!root || !content || !status) return;

  (async () => {
    try {
      const response = await fetch("data/macro_rates_inflation.json", { cache: "no-store" });
      if (!response.ok) throw new Error("Unavailable rates and inflation data");
      const data = await response.json();
      if (!validate(data)) throw new Error("Invalid rates and inflation data");
      const age = Math.floor((Date.now() - Date.parse(data.as_of)) / 86400000);
      root.dataset.state = age > 14 ? "stale" : "current";
      status.textContent = `As of ${formatDateLabel(data.as_of)} · FRED`;
      mountExplorer(root, content, data);
    } catch {
      content.replaceChildren();
      root.dataset.state = "unavailable";
      status.textContent = "Policy rates, inflation, and money supply data are unavailable.";
    }
  })();
})();
