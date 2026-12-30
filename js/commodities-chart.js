/* Public-market interactive commodity price & 100/200-day MA explorer. Zero external chart runtime. */
(() => {
  "use strict";

  const PREFERRED_ORDER = ["oil", "copper", "gold", "coal", "lithium", "cobalt"];
  const TIMEFRAMES = [
    ["1y", "1Y", 365],
    ["3y", "3Y", 1095],
    ["5y", "5Y", 1826],
    ["all", "All", null],
  ];
  const ALLOWED_SOURCE_HOSTS = new Set(["fred.stlouisfed.org"]);

  const isFiniteNum = value => typeof value === "number" && Number.isFinite(value);
  const validDate = value =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;

  function validateEntry(key, entry) {
    if (!entry || typeof entry !== "object") return false;
    if (entry.id !== key || typeof entry.name !== "string" || !entry.name.trim()) return false;
    if (typeof entry.unit !== "string" || !Number.isInteger(entry.decimals) || entry.decimals < 0 || entry.decimals > 6) {
      return false;
    }
    if (entry.source_url !== undefined && entry.source_url !== null) {
      try {
        const url = new URL(entry.source_url);
        if (url.protocol !== "https:" || !ALLOWED_SOURCE_HOSTS.has(url.hostname)) return false;
      } catch {
        return false;
      }
    }
    if (!Array.isArray(entry.dates) || entry.dates.length < 2 || entry.dates.length > 20000) return false;
    if (!entry.dates.every((d, i) => validDate(d) && (!i || d > entry.dates[i - 1]))) return false;
    if (entry.as_of !== entry.dates[entry.dates.length - 1]) return false;
    const n = entry.dates.length;
    if (!Array.isArray(entry.prices) || entry.prices.length !== n) return false;
    if (!entry.prices.every(v => isFiniteNum(v) && v > 0)) return false;
    for (const maKey of ["ma100", "ma200"]) {
      if (!Array.isArray(entry[maKey]) || entry[maKey].length !== n) return false;
      if (!entry[maKey].every(v => v === null || (isFiniteNum(v) && v > 0))) return false;
    }
    if (!entry.latest || !isFiniteNum(entry.latest.price)) return false;
    if (Math.abs(entry.latest.price - entry.prices[n - 1]) > 1e-4) return false;
    return true;
  }

  function validate(data) {
    if (!data || data.schema_version !== 1 || !validDate(data.as_of)) return false;
    if (!data.commodities || typeof data.commodities !== "object" || Array.isArray(data.commodities)) return false;
    const keys = Object.keys(data.commodities);
    if (!keys.length) return false;
    return keys.every(key => validateEntry(key, data.commodities[key]));
  }

  function formatPrice(value, unit, decimals = 2) {
    if (!isFiniteNum(value)) return "—";
    const dec = Number.isInteger(decimals) && decimals >= 0 && decimals <= 6 ? decimals : 2;
    const num = value.toLocaleString("en-GB", {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec,
    });
    if (unit === "$/t") return `$${num}/t`;
    if (unit === "$/bbl") return `$${num}/bbl`;
    if (unit === "CNY/t") return `¥${num}/t`;
    if (unit === "$/lb") return `$${num}/lb`;
    if (unit === "$/oz") return `$${num}/oz`;
    if (unit === "$") return `$${num}`;
    return `${num}${unit || ""}`;
  }

  function formatAxisTick(value, decimals = 2) {
    if (!isFiniteNum(value)) return "";
    const dec = Math.abs(value) < 20 ? 2 : 0;
    return value.toLocaleString("en-GB", {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec,
    });
  }

  function formatSignedPct(value) {
    if (!isFiniteNum(value)) return "—";
    const rounded = value.toFixed(1);
    if (Math.abs(value) < 0.05) return "0.0%";
    return value > 0 ? `+${rounded}%` : `${rounded}%`;
  }

  function formatDateLabel(day) {
    if (!validDate(day)) return "—";
    return new Date(day).toLocaleDateString("en-GB", {
      day: "numeric",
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

  function trendSummary(latest) {
    if (!latest || !isFiniteNum(latest.price)) return "Unavailable";
    const has100 = isFiniteNum(latest.ma100);
    const has200 = isFiniteNum(latest.ma200);
    if (!has100 || !has200) return "Moving average warming up";
    const above100 = latest.price >= latest.ma100;
    const above200 = latest.price >= latest.ma200;
    if (above100 && above200) return "Above 100 & 200 MA";
    if (!above100 && !above200) return "Below 100 & 200 MA";
    return above100 ? "Above 100 MA · Below 200 MA" : "Below 100 MA · Above 200 MA";
  }

  function filterRange(entry, range) {
    const spec = TIMEFRAMES.find(([id]) => id === range);
    const days = spec ? spec[2] : null;
    if (!days || !entry.dates.length) {
      return {
        dates: entry.dates,
        prices: entry.prices,
        ma100: entry.ma100,
        ma200: entry.ma200,
      };
    }
    const endMs = Date.parse(entry.dates[entry.dates.length - 1]);
    const cutoffMs = endMs - days * 86400000;
    let start = entry.dates.findIndex(d => Date.parse(d) >= cutoffMs);
    if (start < 0) start = 0;
    if (entry.dates.length - start < 2) start = Math.max(0, entry.dates.length - 2);
    return {
      dates: entry.dates.slice(start),
      prices: entry.prices.slice(start),
      ma100: entry.ma100.slice(start),
      ma200: entry.ma200.slice(start),
    };
  }

  function orderedKeys(commodities) {
    const available = Object.keys(commodities);
    const head = PREFERRED_ORDER.filter(k => available.includes(k));
    const tail = available.filter(k => !PREFERRED_ORDER.includes(k)).sort();
    return [...head, ...tail];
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

  function gapPct(price, ma) {
    if (!isFiniteNum(price) || !isFiniteNum(ma) || ma <= 0) return null;
    return (price / ma - 1) * 100;
  }

  function mountExplorer(root, content, status, data) {
    const keys = orderedKeys(data.commodities);
    const state = {
      active: keys[0],
      range: "5y",
      showMa100: true,
      showMa200: true,
      showBands: true,
    };

    const hashMatch = (typeof location !== "undefined" ? location.hash : "").match(/^#commodity-([a-z]+)$/);
    if (hashMatch && keys.includes(hashMatch[1])) {
      state.active = hashMatch[1];
    }

    let plotObserver = null;
    let currentPlot = null;

    function render() {
      if (plotObserver) {
        plotObserver.disconnect();
        plotObserver = null;
      }
      const entry = data.commodities[state.active];
      const sliced = filterRange(entry, state.range);
      content.replaceChildren();

      // Toolbar: commodity tabs + range + overlay toggles
      const toolbar = node("div", "comm-toolbar");
      const tablist = node("div", "comm-tabs");
      tablist.setAttribute("role", "tablist");
      tablist.setAttribute("aria-label", "Select commodity");
      keys.forEach(key => {
        const item = data.commodities[key];
        const btn = node("button", `comm-pill${key === state.active ? " active" : ""}`, item.name);
        btn.type = "button";
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(key === state.active));
        btn.dataset.commodity = key;
        btn.addEventListener("click", () => {
          if (state.active === key) return;
          state.active = key;
          render();
        });
        tablist.append(btn);
      });

      const rightControls = node("div", "comm-controls-right");
      const ranges = node("div", "comm-ranges");
      ranges.setAttribute("role", "group");
      ranges.setAttribute("aria-label", "Timeframe");
      TIMEFRAMES.forEach(([id, label]) => {
        const btn = node("button", `comm-pill comm-pill-sm${state.range === id ? " active" : ""}`, label);
        btn.type = "button";
        btn.setAttribute("aria-pressed", String(state.range === id));
        btn.dataset.range = id;
        btn.addEventListener("click", () => {
          if (state.range === id) return;
          state.range = id;
          render();
        });
        ranges.append(btn);
      });

      const toggles = node("div", "comm-toggles");
      toggles.setAttribute("role", "group");
      toggles.setAttribute("aria-label", "Chart overlays");
      [
        ["showMa100", "100 MA", "ma100"],
        ["showMa200", "200 MA", "ma200"],
        ["showBands", "Bands", "bands"],
      ].forEach(([prop, label, id]) => {
        const btn = node("button", `comm-pill comm-pill-sm${state[prop] ? " active" : ""}`, label);
        btn.type = "button";
        btn.setAttribute("aria-pressed", String(state[prop]));
        btn.dataset.overlay = id;
        btn.addEventListener("click", () => {
          state[prop] = !state[prop];
          render();
        });
        toggles.append(btn);
      });

      rightControls.append(ranges, toggles);
      toolbar.append(tablist, rightControls);
      content.append(toolbar);

      // 4 KPI summary cards
      const lt = entry.latest;
      const kpis = node("div", "fx-values comm-kpis");

      const cPrice = node("article", "macro-summary-card");
      cPrice.append(
        node("div", "macro-summary-label", `${entry.name} price`),
        node("div", "macro-summary-value", formatPrice(lt.price, entry.unit, entry.decimals)),
        node("div", "macro-summary-detail", `${entry.description || entry.unit} · ${formatDateLabel(entry.as_of)}`)
      );

      const cMa100 = node("article", "macro-summary-card");
      const gap100Class = isFiniteNum(lt.vs_ma100_pct) ? (lt.vs_ma100_pct >= 0 ? "comm-pos" : "comm-neg") : "";
      const gap100Detail = node(
        "div",
        `macro-summary-detail ${gap100Class}`.trim(),
        isFiniteNum(lt.vs_ma100_pct) ? `${formatSignedPct(lt.vs_ma100_pct)} vs 100-day MA` : "Insufficient history"
      );
      cMa100.append(
        node("div", "macro-summary-label", "100-day MA"),
        node("div", "macro-summary-value", formatPrice(lt.ma100, entry.unit, entry.decimals)),
        gap100Detail
      );

      const cMa200 = node("article", "macro-summary-card");
      const gap200Class = isFiniteNum(lt.vs_ma200_pct) ? (lt.vs_ma200_pct >= 0 ? "comm-pos" : "comm-neg") : "";
      const gap200Detail = node(
        "div",
        `macro-summary-detail ${gap200Class}`.trim(),
        isFiniteNum(lt.vs_ma200_pct) ? `${formatSignedPct(lt.vs_ma200_pct)} vs 200-day MA` : "Insufficient history"
      );
      cMa200.append(
        node("div", "macro-summary-label", "200-day MA"),
        node("div", "macro-summary-value", formatPrice(lt.ma200, entry.unit, entry.decimals)),
        gap200Detail
      );

      const cTrend = node("article", "macro-summary-card");
      cTrend.append(
        node("div", "macro-summary-label", "Trend & history rank"),
        node("div", "macro-summary-value", isFiniteNum(lt.percentile) ? ordinalPct(lt.percentile) : "—"),
        node("div", "macro-summary-detail", trendSummary(lt))
      );

      kpis.append(cPrice, cMa100, cMa200, cTrend);
      content.append(kpis);

      // Interactive SVG chart
      const figure = node("figure", "fx-chart comm-chart");
      const title = `${entry.name} price history (${entry.plot_unit || entry.unit})`;
      figure.append(node("h3", "", title));

      const legend = node("div", "comm-legend");
      const addLegend = (label, swatchClass) => {
        const span = node("span", swatchClass, label);
        legend.append(span);
      };
      addLegend("Price", "comm-lg-price");
      if (state.showMa100) addLegend("100-day MA", "comm-lg-ma100");
      if (state.showMa200) addLegend("200-day MA", "comm-lg-ma200");
      if (state.showBands) addLegend("20 / 50 / 80% bands", "comm-lg-bands");
      figure.append(legend);

      const plot = node("div", "comm-plot");
      currentPlot = plot;
      figure.append(plot);

      const readout = node("p", "fx-readout comm-readout");
      readout.setAttribute("aria-live", "polite");
      figure.append(readout);
      content.append(figure);

      const times = sliced.dates.map(Date.parse);
      const last = times.length - 1;
      let selected = last;

      function drawSvg() {
        const width = Math.max(270, plot.clientWidth || 900);
        const height = width < 600 ? 255 : 320;
        const left = width < 600 ? 52 : 66;
        const right = width < 600 ? width - 14 : width - 58;
        const top = 16;
        const bottom = height - 30;
        const svg = svgNode("svg", {
          viewBox: `0 0 ${width} ${height}`,
          role: "img",
          tabindex: "0",
          "aria-label": `${title}. Use mouse or arrow keys to inspect prices and moving averages.`,
        });
        const gradId = `comm-fill-${entry.id}`;
        const defs = svgNode("defs", {});
        const grad = svgNode("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
        grad.append(
          svgNode("stop", { offset: "0%", "stop-color": "var(--chart-price, #dceae6)", "stop-opacity": "0.14" }),
          svgNode("stop", { offset: "100%", "stop-color": "var(--chart-price, #dceae6)", "stop-opacity": "0" })
        );
        defs.append(grad);
        svg.append(defs);
        svg.append(
          svgNode("title", {}, `${title}: ${sliced.dates[0]} to ${sliced.dates[last]}`),
          svgNode("desc", {}, `${entry.name} price series with optional 100-day and 200-day moving averages.`)
        );

        const allVals = [...sliced.prices];
        if (state.showMa100) sliced.ma100.forEach(v => { if (isFiniteNum(v)) allVals.push(v); });
        if (state.showMa200) sliced.ma200.forEach(v => { if (isFiniteNum(v)) allVals.push(v); });
        if (state.showBands) {
          [lt.p20, lt.p50, lt.p80].forEach(v => { if (isFiniteNum(v)) allVals.push(v); });
        }
        const minRaw = Math.min(...allVals);
        const maxRaw = Math.max(...allVals);
        const pad = (maxRaw - minRaw || Math.abs(maxRaw) || 1) * 0.08;
        const yMin = Math.max(0, minRaw - pad);
        const yMax = maxRaw + pad;

        const spanT = times[last] - times[0] || 1;
        const x = t => left + ((t - times[0]) / spanT) * (right - left);
        const y = v => bottom - ((v - yMin) / (yMax - yMin || 1)) * (bottom - top);

        // Grid lines and Y ticks
        for (let i = 0; i <= 4; i++) {
          const v = yMin + (i * (yMax - yMin)) / 4;
          const py = y(v);
          svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }));
          svg.append(svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, formatAxisTick(v, entry.decimals)));
        }

        // X ticks
        const xTicks = width < 550 ? 3 : 6;
        const showMonth = state.range === "1y";
        for (let i = 0; i < xTicks; i++) {
          const t = times[0] + (spanT * i) / (xTicks - 1);
          const d = new Date(t);
          const label = showMonth
            ? d.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })
            : String(d.getUTCFullYear());
          svg.append(
            svgNode(
              "text",
              { x: x(t), y: height - 6, "text-anchor": i === 0 ? "start" : i === xTicks - 1 ? "end" : "middle" },
              label
            )
          );
        }

        // Quantile bands (full 5Y history percentiles)
        if (state.showBands) {
          const bandSpecs = [
            ["P80", lt.p80, "comm-q80"],
            ["P50", lt.p50, "comm-q50"],
            ["P20", lt.p20, "comm-q20"],
          ];
          bandSpecs.forEach(([lbl, val, cls]) => {
            if (!isFiniteNum(val) || val < yMin || val > yMax) return;
            const py = y(val);
            svg.append(svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: `comm-qline ${cls}` }));
            if (width >= 600) {
              svg.append(svgNode("text", { x: right + 6, y: py + 3.5, class: `comm-qlabel ${cls}` }, lbl));
            }
          });
        }

        const buildPath = arr => {
          let d = "";
          let connected = false;
          arr.forEach((v, i) => {
            if (!isFiniteNum(v)) { connected = false; return; }
            d += `${connected ? "L" : "M"}${x(times[i]).toFixed(1)},${y(v).toFixed(1)}`;
            connected = true;
          });
          return d;
        };

        // Subtle area fill beneath Price
        const pricePath = buildPath(sliced.prices);
        const areaPath = `${pricePath}L${x(times[last]).toFixed(1)},${bottom.toFixed(1)}L${x(times[0]).toFixed(1)},${bottom.toFixed(1)}Z`;
        svg.append(svgNode("path", { d: areaPath, fill: `url(#${gradId})` }));
        svg.append(svgNode("path", { d: pricePath, class: "fx-path comm-price" }));

        if (state.showMa200) {
          const d200 = buildPath(sliced.ma200);
          if (d200) svg.append(svgNode("path", { d: d200, class: "fx-path comm-ma200" }));
        }
        if (state.showMa100) {
          const d100 = buildPath(sliced.ma100);
          if (d100) svg.append(svgNode("path", { d: d100, class: "fx-path comm-ma100" }));
        }

        const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
        const dotPrice = svgNode("circle", { r: "4", class: "comm-dot comm-dot-price" });
        const dotMa100 = svgNode("circle", { r: "3.5", class: "comm-dot comm-dot-ma100" });
        const dotMa200 = svgNode("circle", { r: "3.5", class: "comm-dot comm-dot-ma200" });
        svg.append(cursor, dotMa200, dotMa100, dotPrice);

        function show(index) {
          selected = Math.max(0, Math.min(last, index));
          const px = x(times[selected]);
          const pVal = sliced.prices[selected];
          const m100 = sliced.ma100[selected];
          const m200 = sliced.ma200[selected];

          cursor.setAttribute("x1", px);
          cursor.setAttribute("x2", px);
          dotPrice.setAttribute("cx", px);
          dotPrice.setAttribute("cy", y(pVal));

          if (state.showMa100 && isFiniteNum(m100)) {
            dotMa100.setAttribute("cx", px);
            dotMa100.setAttribute("cy", y(m100));
            dotMa100.removeAttribute("visibility");
          } else {
            dotMa100.setAttribute("visibility", "hidden");
          }
          if (state.showMa200 && isFiniteNum(m200)) {
            dotMa200.setAttribute("cx", px);
            dotMa200.setAttribute("cy", y(m200));
            dotMa200.removeAttribute("visibility");
          } else {
            dotMa200.setAttribute("visibility", "hidden");
          }

          const parts = [
            formatDateLabel(sliced.dates[selected]),
            `Price ${formatPrice(pVal, entry.unit, entry.decimals)}`,
          ];
          if (state.showMa100) {
            const g100 = gapPct(pVal, m100);
            parts.push(
              isFiniteNum(m100)
                ? `100 MA ${formatPrice(m100, entry.unit, entry.decimals)} (${formatSignedPct(g100)})`
                : "100 MA —"
            );
          }
          if (state.showMa200) {
            const g200 = gapPct(pVal, m200);
            parts.push(
              isFiniteNum(m200)
                ? `200 MA ${formatPrice(m200, entry.unit, entry.decimals)} (${formatSignedPct(g200)})`
                : "200 MA —"
            );
          }
          readout.textContent = parts.join(" · ");
        }

        svg.addEventListener("pointermove", event => {
          const bounds = svg.getBoundingClientRect();
          const px = ((event.clientX - bounds.left) / (bounds.width || 1)) * width;
          const targetT = times[0] + ((px - left) / (right - left || 1)) * spanT;
          let lo = 0;
          let hi = last;
          while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (times[mid] < targetT) lo = mid + 1;
            else hi = mid;
          }
          show(lo && Math.abs(times[lo - 1] - targetT) < Math.abs(times[lo] - targetT) ? lo - 1 : lo);
        });
        svg.addEventListener("keydown", event => {
          const next = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: last }[event.key];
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
        let prevWidth = currentPlot.clientWidth;
        plotObserver = new ResizeObserver(() => {
          if (Math.abs(currentPlot.clientWidth - prevWidth) > 2) {
            prevWidth = currentPlot.clientWidth;
            drawSvg();
          }
        });
        plotObserver.observe(currentPlot);
      }

      // Clickable 5-commodity comparison table
      content.append(node("h3", "comm-table-title", "All tracked commodities · 100 & 200-day moving averages"));
      const wrap = node("div", "fx-table-wrap");
      wrap.tabIndex = 0;
      wrap.setAttribute("role", "region");
      wrap.setAttribute("aria-label", "Commodity moving average summary table");
      const table = node("table", "comm-table");
      const thead = node("thead");
      const hrow = node("tr");
      ["Commodity", "Latest", "100 MA", "vs 100 MA", "200 MA", "vs 200 MA", "History Pct", "As of"].forEach(label => {
        const th = node("th", "", label);
        th.scope = "col";
        hrow.append(th);
      });
      thead.append(hrow);
      const tbody = node("tbody");
      keys.forEach(key => {
        const item = data.commodities[key];
        const l = item.latest;
        const tr = node("tr");
        tr.tabIndex = 0;
        tr.dataset.commodity = key;
        if (key === state.active) tr.dataset.active = "true";
        const selectRow = () => {
          if (state.active === key) return;
          state.active = key;
          render();
        };
        tr.addEventListener("click", selectRow);
        tr.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            selectRow();
          }
        });
        const td100Gap = node("td", isFiniteNum(l.vs_ma100_pct) ? (l.vs_ma100_pct >= 0 ? "comm-pos" : "comm-neg") : "", formatSignedPct(l.vs_ma100_pct));
        const td200Gap = node("td", isFiniteNum(l.vs_ma200_pct) ? (l.vs_ma200_pct >= 0 ? "comm-pos" : "comm-neg") : "", formatSignedPct(l.vs_ma200_pct));
        tr.append(
          node("th", "", item.name),
          node("td", "", formatPrice(l.price, item.unit, item.decimals)),
          node("td", "", formatPrice(l.ma100, item.unit, item.decimals)),
          td100Gap,
          node("td", "", formatPrice(l.ma200, item.unit, item.decimals)),
          td200Gap,
          node("td", "fx-rank", isFiniteNum(l.percentile) ? ordinalPct(l.percentile) : "—"),
          node("td", "", formatDateLabel(item.as_of))
        );
        tbody.append(tr);
      });
      table.append(thead, tbody);
      wrap.append(table);
      content.append(wrap);

      // Methodology & coverage
      const details = node("details", "fx-details");
      details.append(
        node("summary", "", "Moving average methodology & coverage"),
        node(
          "p",
          "",
          data.ma_method ||
            "100-day and 200-day simple moving averages computed on a uniform business-day grid with carry-forward between historical weekly quotes."
        ),
        node(
          "p",
          "",
          "Percentile bands (20th, 50th, 80th) reflect each commodity’s full available history. Descriptive market data only; not investment advice."
        )
      );
      const list = node("ul");
      keys.forEach(key => {
        const item = data.commodities[key];
        const li = node("li");
        if (item.source_url) {
          li.append(document.createTextNode(`${item.name} (${item.plot_unit || item.unit}) — `));
          const link = node("a", "", item.source_label || "Source");
          link.href = item.source_url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          li.append(link, document.createTextNode(` · ${item.observations.toLocaleString("en-GB")} obs since ${formatDateLabel(item.history_start)}`));
        } else {
          li.append(document.createTextNode(`${item.name} (${item.plot_unit || item.unit}) · ${item.observations.toLocaleString("en-GB")} obs since ${formatDateLabel(item.history_start)}`));
        }
        list.append(li);
      });
      details.append(list);
      content.append(details);
    }

    render();

    window.selectCommodityChart = (slug, { scroll = true } = {}) => {
      if (!keys.includes(slug)) return false;
      state.active = slug;
      render();
      if (scroll) {
        root.scrollIntoView({ behavior: "smooth", block: "start" });
        if (typeof history !== "undefined" && history.replaceState) {
          history.replaceState(null, "", `#commodity-${slug}`);
        }
      }
      return true;
    };
  }

  if (typeof module !== "undefined") {
    module.exports = { validate, formatPrice, formatSignedPct, filterRange };
  }
  if (typeof document === "undefined") return;

  const root = document.getElementById("commodities-explorer");
  const content = document.getElementById("comm-content");
  const status = document.getElementById("comm-status");
  if (!root || !content || !status) return;

  (async () => {
    try {
      const response = await fetch("data/commodities_history.json", { cache: "no-store" });
      if (!response.ok) throw new Error("Unavailable commodity data");
      const data = await response.json();
      if (!validate(data)) throw new Error("Invalid commodity data");
      const count = Object.keys(data.commodities).length;
      const age = Math.floor((Date.now() - Date.parse(data.as_of)) / 86400000);
      root.dataset.state = age > 10 ? "stale" : "current";
      status.textContent = `As of ${formatDateLabel(data.as_of)} · ${count} commodities`;
      mountExplorer(root, content, status, data);
    } catch {
      content.replaceChildren();
      root.dataset.state = "unavailable";
      status.textContent = "Commodity history data are unavailable.";
    }
  })();
})();
