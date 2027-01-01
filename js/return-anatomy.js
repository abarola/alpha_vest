/* BayesDemon — 10-Year Return Anatomy (5-Driver TSR Attribution Engine)
 * Zero-dependency ES6, zero innerHTML, strict dark-editorial SVG rendering.
 */
(() => {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const DATA_URL = "data/return_anatomy.json";
  const HORIZONS = ["10y", "5y", "3y"];
  const HORIZON_LABEL = { "10y": "10-Year", "5y": "5-Year", "3y": "3-Year" };
  const TABS = ["all", "pure", "derated", "mult", "cannibal"];
  const TAB_LABELS = {
    all: "All",
    pure: "Pure Compounders",
    derated: "Derated Growers",
    mult: "Multiple-Driven",
    cannibal: "Share Cannibals",
  };
  const DEFAULT_TICKERS = ["AAPL", "MSFT", "NVDA", "AZO", "PG"];
  const INITIAL_TABLE_ROWS = 30;
  const COLORS = {
    bg: "#091318",
    panel: "#0d1a21",
    grid: "#1d323b",
    zero: "#597984",
    text: "#edf4f2",
    muted: "#95adb5",
    dim: "#68828b",
    fundPos: "#2ed3b7",
    fundNeg: "#e26d6d",
    div: "#eab308",
    pePos: "#a78bfa",
    peNeg: "#fb923c",
    totalPos: "#5eead4",
    totalNeg: "#f87171",
    pure: "#2ed3b7",
    derated: "#38bdf8",
    mult: "#a78bfa",
    other: "#6c8791",
    subtotal: "#8aa4ad",
  };
  const CSS_VAR_NAMES = {
    bg: "--bg",
    panel: "--chart-panel",
    grid: "--chart-grid",
    zero: "--chart-axis",
    text: "--text",
    muted: "--text-muted",
    dim: "--chart-muted",
    fundPos: "--good-strong",
    fundNeg: "--bad-strong",
    div: "--warn-strong",
    pePos: "--purple-strong",
    peNeg: "--orange",
    totalPos: "--good",
    totalNeg: "--bad-strong",
    pure: "--good-strong",
    derated: "--cool-strong",
    mult: "--purple-strong",
    other: "--chart-muted",
    subtotal: "--text-muted",
  };
  const DOM_COLORS = {};
  for (const [k, fb] of Object.entries(COLORS)) {
    DOM_COLORS[k] = `var(${CSS_VAR_NAMES[k]}, ${fb})`;
  }
  function resolveExportColor(varName, fallback) {
    try {
      if (typeof window !== "undefined" && typeof getComputedStyle === "function" && document && document.documentElement) {
        const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
        if (val) return val;
      }
    } catch {
      // Fallback to static concrete hex in headless/Node environments.
    }
    return fallback;
  }
  function getExportPalette() {
    const out = {};
    for (const [k, fb] of Object.entries(COLORS)) {
      out[k] = resolveExportColor(CSS_VAR_NAMES[k], fb);
    }
    out.panelBorder = resolveExportColor("--line", "#203842");
    out.connector = resolveExportColor("--chart-axis", "#48646e");
    out.footerLine = resolveExportColor("--chart-grid", "#1d323b");
    return out;
  }

  function el(tag, attrs, text) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function isFiniteNum(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  function clampZero(v, dec) {
    if (!isFiniteNum(v)) return 0;
    return Math.abs(v) < 0.5 * Math.pow(10, -dec) ? 0 : v;
  }

  function fmtPct(v, dec = 1, signed = true) {
    if (!isFiniteNum(v)) return "—";
    const c = clampZero(v, dec);
    if (c === 0) return `${(0).toFixed(dec)}%`;
    const sign = signed ? (c > 0 ? "+" : "−") : (c < 0 ? "−" : "");
    return `${sign}${Math.abs(c).toFixed(dec)}%`;
  }

  function fmtPp(v, dec = 1) {
    if (!isFiniteNum(v)) return "—";
    const c = clampZero(v, dec);
    if (c === 0) return `${(0).toFixed(dec)} pp`;
    return `${c > 0 ? "+" : "−"}${Math.abs(c).toFixed(dec)} pp`;
  }

  function fmtMult(v, dec = 1) {
    if (!isFiniteNum(v) || v <= 0) return "—";
    return `${v.toFixed(dec)}×`;
  }

  function badgeClassForArch(arch) {
    if (arch === "Pure Compounder") return "ra-badge--pure";
    if (arch === "Derated Grower") return "ra-badge--derated";
    if (arch === "Multiple-Driven") return "ra-badge--mult";
    if (arch === "Share Cannibal") return "ra-badge--cannibal";
    if (arch === "Earnings Drag") return "ra-badge--drag";
    return "ra-badge--mixed";
  }

  function dotColorForRow(hData) {
    const tags = Array.isArray(hData && hData.tags) ? hData.tags : [];
    if (tags.includes("derated")) return DOM_COLORS.derated;
    if (tags.includes("pure")) return DOM_COLORS.pure;
    if (tags.includes("mult")) return DOM_COLORS.mult;
    return DOM_COLORS.other;
  }

  function hasValidShareSplit(d) {
    return (
      d &&
      isFiniteNum(d.peShare) &&
      d.peShare >= 0 &&
      d.peShare <= 100 &&
      isFiniteNum(d.tsr) &&
      d.tsr >= 5 &&
      isFiniteNum(d.fund) &&
      d.fund >= 0 &&
      isFiniteNum(d.pe) &&
      d.pe >= 0
    );
  }

  function buildInsightText(stock, hKey, d) {
    const hText = HORIZON_LABEL[hKey] || hKey.toUpperCase();
    const tsrTxt = fmtPct(d.tsr, 1, true);
    const fundTxt = fmtPct(d.fund, 1, true);
    const peTxt = fmtPp(d.pe, 1);
    const spanTxt = `FY${d.fy0}–FY${d.fy1}`;

    let lead = `${stock.t} returned ${tsrTxt}/yr over ${spanTxt} (${hText}): `;
    if (hasValidShareSplit(d)) {
      if (d.pe >= 5 && d.peShare >= 35) {
        lead += `P/E expansion from ${fmtMult(d.pe0)} to ${fmtMult(d.pe1)} supplied ${d.peShare}% of the gain (${peTxt}/yr), while business fundamentals and dividends added ${fundTxt}/yr.`;
      } else {
        const fundShare = 100 - d.peShare;
        lead += `fundamentals and dividends drove ${fundShare}% of the return (${fundTxt}/yr), while valuation shifted ${peTxt}/yr (${fmtMult(d.pe0)} → ${fmtMult(d.pe1)}).`;
      }
    } else if (d.tsr >= 5 && d.pe <= -4 && d.fund >= 0) {
      lead += `fundamentals and dividends compounded at ${fundTxt}/yr, absorbing a ${peTxt}/yr P/E compression (${fmtMult(d.pe0)} → ${fmtMult(d.pe1)}).`;
    } else if (d.eps >= 10 && d.pe <= -4) {
      lead += `per-share earnings grew ${fmtPct(d.eps, 1, true)}/yr, but P/E compression (${fmtMult(d.pe0)} → ${fmtMult(d.pe1)}, ${peTxt}/yr) masked that progress.`;
    } else {
      lead += `fundamentals and dividends contributed ${fundTxt}/yr and P/E shifted ${peTxt}/yr (${fmtMult(d.pe0)} → ${fmtMult(d.pe1)}).`;
    }

    const drivers = [
      ["Revenue", d.rev],
      ["Margins", d.mgn],
      ["Buybacks", d.shr],
      ["Dividends", d.div],
    ];
    drivers.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    const top = drivers[0];
    if (top && Math.abs(top[1]) >= 1.0) {
      const verb = top[1] > 0 ? "was the biggest fundamental engine" : "was the biggest fundamental drag";
      lead += ` ${top[0]} (${fmtPp(top[1], 1)}/yr) ${verb}.`;
    }
    if (d.shr >= 2.5 && isFiniteNum(d.shChg)) {
      lead += ` Diluted share count fell ${Math.abs(d.shChg).toFixed(1)}%.`;
    } else if (d.shr <= -2.5 && isFiniteNum(d.shChg)) {
      lead += ` Diluted share count expanded ${Math.abs(d.shChg).toFixed(1)}%.`;
    }
    return lead;
  }

  function computeWaterfallSteps(d) {
    let cursor = 0;
    const rev = isFiniteNum(d.rev) ? d.rev : 0;
    const mgn = isFiniteNum(d.mgn) ? d.mgn : 0;
    const shr = isFiniteNum(d.shr) ? d.shr : 0;
    const div = isFiniteNum(d.div) ? d.div : 0;
    const pe = isFiniteNum(d.pe) ? d.pe : 0;
    const fund = rev + mgn + shr + div;
    const tsr = isFiniteNum(d.tsr) ? d.tsr : (fund + pe);

    const steps = [];
    const pushDelta = (key, label, val, posColor, negColor) => {
      const start = cursor;
      const end = cursor + val;
      cursor = end;
      steps.push({
        key,
        label,
        val,
        start,
        end,
        lo: Math.min(start, end),
        hi: Math.max(start, end),
        color: val >= 0 ? posColor : negColor,
        isTotal: false,
      });
    };

    pushDelta("rev", "Revenue", rev, DOM_COLORS.fundPos, DOM_COLORS.fundNeg);
    pushDelta("mgn", "Net Margin", mgn, DOM_COLORS.fundPos, DOM_COLORS.fundNeg);
    pushDelta("shr", shr >= 0 ? "Buybacks" : "Dilution", shr, DOM_COLORS.fundPos, DOM_COLORS.fundNeg);
    pushDelta("div", "Dividends", div, DOM_COLORS.div, DOM_COLORS.div);

    const fundSubtotal = { xVal: fund, label: "Fundamentals", value: fund };
    pushDelta("pe", "P/E Shift", pe, DOM_COLORS.pePos, DOM_COLORS.peNeg);

    steps.push({
      key: "tsr",
      label: "Total CAGR",
      val: tsr,
      start: 0,
      end: tsr,
      lo: Math.min(0, tsr),
      hi: Math.max(0, tsr),
      color: tsr >= 0 ? DOM_COLORS.totalPos : DOM_COLORS.totalNeg,
      isTotal: true,
    });

    let yMin = 0;
    let yMax = 0;
    for (const s of steps) {
      if (s.lo < yMin) yMin = s.lo;
      if (s.hi > yMax) yMax = s.hi;
    }
    const span = Math.max(yMax - yMin, 10);
    const pad = span * 0.16;
    return {
      steps,
      fundSubtotal,
      yMin: yMin < 0 ? yMin - pad : Math.min(0, yMin - span * 0.04),
      yMax: yMax > 0 ? yMax + pad : Math.max(4, yMax + span * 0.12),
    };
  }

  function filterAndSortRows(stocks, hKey, tab, sector, query, sortKey, sortDir) {
    const q = (query || "").trim().toLowerCase();
    const out = [];
    for (const st of stocks) {
      const d = st.h && st.h[hKey];
      if (!d) continue;
      if (tab && tab !== "all" && !(Array.isArray(d.tags) && d.tags.includes(tab))) continue;
      if (sector && st.s !== sector) continue;
      if (q) {
        const hay = `${st.t} ${st.n} ${st.s} ${st.sub || ""}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      out.push({ stock: st, d });
    }

    const dir = sortDir === "asc" ? 1 : -1;
    out.sort((a, b) => {
      if (sortKey === "t" || sortKey === "s") {
        const av = String(a.stock[sortKey] || "");
        const bv = String(b.stock[sortKey] || "");
        const cmp = av.localeCompare(bv);
        return cmp !== 0 ? cmp * dir : a.stock.t.localeCompare(b.stock.t);
      }
      const av = isFiniteNum(a.d[sortKey]) ? a.d[sortKey] : -Infinity;
      const bv = isFiniteNum(b.d[sortKey]) ? b.d[sortKey] : -Infinity;
      if (av !== bv) return (av - bv) * dir;
      return a.stock.t.localeCompare(b.stock.t);
    });
    return out;
  }

  function buildWaterfallSvg(d, opts = {}) {
    const compact = Boolean(opts.compact);
    const width = compact ? 680 : 860;
    const height = compact ? 250 : 320;
    const ml = compact ? 44 : 52;
    const mr = compact ? 16 : 24;
    const mt = compact ? 28 : 34;
    const mb = compact ? 48 : 58;
    const plotW = width - ml - mr;
    const plotH = height - mt - mb;

    const wf = computeWaterfallSteps(d);
    const ySpan = Math.max(wf.yMax - wf.yMin, 1);
    const yToPx = val => mt + ((wf.yMax - val) / ySpan) * plotH;
    const zeroY = yToPx(0);

    const svg = svgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      class: compact ? "ra-wf-svg ra-wf-svg--compact" : "ra-wf-svg",
      role: "img",
      "aria-label": `Waterfall breakdown: Revenue ${fmtPp(d.rev)}, Margin ${fmtPp(d.mgn)}, Shares ${fmtPp(d.shr)}, Dividends ${fmtPp(d.div)}, P/E Shift ${fmtPp(d.pe)}, Total CAGR ${fmtPct(d.tsr)}`,
    });

    // Horizontal gridlines
    const approxSteps = 5;
    const rawStep = ySpan / approxSteps;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
    const firstTick = Math.ceil(wf.yMin / step) * step;
    for (let v = firstTick; v <= wf.yMax + 1e-9; v += step) {
      const y = yToPx(v);
      const isZero = Math.abs(v) < 1e-6;
      svg.append(
        svgEl("line", {
          x1: ml,
          y1: y.toFixed(1),
          x2: width - mr,
          y2: y.toFixed(1),
          stroke: isZero ? DOM_COLORS.zero : DOM_COLORS.grid,
          "stroke-width": isZero ? "1.4" : "1",
          "stroke-dasharray": isZero ? null : "3,4",
        })
      );
      svg.append(
        svgEl(
          "text",
          {
            x: ml - 8,
            y: (y + 3.5).toFixed(1),
            fill: isZero ? DOM_COLORS.text : DOM_COLORS.muted,
            "font-size": compact ? "10" : "11",
            "font-family": "JetBrains Mono, ui-monospace, monospace",
            "text-anchor": "end",
          },
          `${Math.abs(v) < 1e-6 ? 0 : Math.round(v)}%`
        )
      );
    }

    const n = wf.steps.length;
    const slotW = plotW / n;
    const barW = Math.min(compact ? 64 : 84, slotW * 0.62);

    // Subtle divider before P/E Shift highlighting Fundamentals subtotal
    const divIdx = 3; // after Dividends
    const dividerX = ml + (divIdx + 1) * slotW;
    const fundY = yToPx(wf.fundSubtotal.value);
    svg.append(
      svgEl("line", {
        x1: dividerX.toFixed(1),
        y1: mt,
        x2: dividerX.toFixed(1),
        y2: height - mb,
        stroke: DOM_COLORS.subtotal,
        "stroke-width": "1",
        "stroke-dasharray": "4,4",
        opacity: "0.55",
      })
    );
    svg.append(
      svgEl(
        "text",
        {
          x: (dividerX - 6).toFixed(1),
          y: (mt - 10).toFixed(1),
          fill: DOM_COLORS.subtotal,
          "font-size": compact ? "9.5" : "10.5",
          "font-family": "JetBrains Mono, ui-monospace, monospace",
          "text-anchor": "end",
        },
        `Fund. ${fmtPct(wf.fundSubtotal.value, 1, true)}`
      )
    );

    // Connector lines between consecutive steps
    for (let i = 0; i < n - 1; i++) {
      const s = wf.steps[i];
      const next = wf.steps[i + 1];
      if (next.isTotal) continue;
      const x1 = ml + i * slotW + (slotW + barW) / 2;
      const x2 = ml + (i + 1) * slotW + (slotW - barW) / 2;
      const cy = yToPx(s.end);
      svg.append(
        svgEl("line", {
          x1: x1.toFixed(1),
          y1: cy.toFixed(1),
          x2: x2.toFixed(1),
          y2: cy.toFixed(1),
          stroke: "var(--chart-axis, #48646e)",
          "stroke-width": "1",
          "stroke-dasharray": "2,2",
        })
      );
    }

    // Highlight subtle dot on subtotal bridge
    svg.append(
      svgEl("circle", {
        cx: dividerX.toFixed(1),
        cy: fundY.toFixed(1),
        r: "3.5",
        fill: DOM_COLORS.fundPos,
        stroke: DOM_COLORS.bg,
        "stroke-width": "1.2",
      })
    );

    // Bars & labels
    wf.steps.forEach((s, i) => {
      const cx = ml + i * slotW + slotW / 2;
      const bx = cx - barW / 2;
      const yHi = yToPx(s.hi);
      const yLo = yToPx(s.lo);
      const bh = Math.max(2, yLo - yHi);

      const g = svgEl("g", { class: "ra-wf-bar-group" });
      const rect = svgEl("rect", {
        x: bx.toFixed(1),
        y: yHi.toFixed(1),
        width: barW.toFixed(1),
        height: bh.toFixed(1),
        rx: "2",
        fill: s.color,
        opacity: s.isTotal ? "0.95" : "0.88",
      });
      if (s.isTotal) {
        rect.setAttribute("stroke", DOM_COLORS.text);
        rect.setAttribute("stroke-width", "1");
        rect.setAttribute("stroke-opacity", "0.35");
      }
      g.append(rect);

      // Zero cap marker on Total bar if near zero
      if (s.isTotal && Math.abs(s.val) < 0.05) {
        g.append(
          svgEl("line", {
            x1: bx.toFixed(1),
            y1: zeroY.toFixed(1),
            x2: (bx + barW).toFixed(1),
            y2: zeroY.toFixed(1),
            stroke: DOM_COLORS.text,
            "stroke-width": "2",
          })
        );
      }

      const valLabel = s.isTotal ? fmtPct(s.val, 1, true) : fmtPct(s.val, 1, true);
      const labelAbove = s.val >= 0;
      const vy = labelAbove ? Math.max(mt - 2, yHi - 6) : Math.min(height - mb + 11, yLo + 13);
      // Avoid clipping negative label on top of x-axis category label
      const safeVy = labelAbove ? vy : Math.min(height - mb - 3, yLo + 13);
      const finalVy = !labelAbove && (yLo + 14 > height - mb) ? yHi - 6 : safeVy;

      g.append(
        svgEl(
          "text",
          {
            x: cx.toFixed(1),
            y: finalVy.toFixed(1),
            fill: s.isTotal ? DOM_COLORS.text : s.color,
            "font-size": compact ? "10.5" : "11.5",
            "font-weight": s.isTotal ? "700" : "600",
            "font-family": "JetBrains Mono, ui-monospace, monospace",
            "text-anchor": "middle",
          },
          valLabel
        )
      );

      // X-axis label
      g.append(
        svgEl(
          "text",
          {
            x: cx.toFixed(1),
            y: (height - mb + (compact ? 18 : 22)).toFixed(1),
            fill: s.isTotal ? DOM_COLORS.text : DOM_COLORS.muted,
            "font-size": compact ? "10" : "11.5",
            "font-weight": s.isTotal ? "600" : "500",
            "font-family": "Space Grotesk, system-ui, sans-serif",
            "text-anchor": "middle",
          },
          s.label
        )
      );

      // Tiny sub-label under P/E Shift showing multiple span
      if (s.key === "pe" && !compact) {
        g.append(
          svgEl(
            "text",
            {
              x: cx.toFixed(1),
              y: (height - mb + 38).toFixed(1),
              fill: DOM_COLORS.dim,
              "font-size": "9.5",
              "font-family": "JetBrains Mono, ui-monospace, monospace",
              "text-anchor": "middle",
            },
            `${fmtMult(d.pe0)}→${fmtMult(d.pe1)}`
          )
        );
      } else if (s.key === "shr" && !compact && isFiniteNum(d.shChg)) {
        g.append(
          svgEl(
            "text",
            {
              x: cx.toFixed(1),
              y: (height - mb + 38).toFixed(1),
              fill: DOM_COLORS.dim,
              "font-size": "9.5",
              "font-family": "JetBrains Mono, ui-monospace, monospace",
              "text-anchor": "middle",
            },
            `${fmtPct(d.shChg, 0, true)} sh`
          )
        );
      } else if (s.key === "mgn" && !compact && isFiniteNum(d.mgn0) && isFiniteNum(d.mgn1)) {
        g.append(
          svgEl(
            "text",
            {
              x: cx.toFixed(1),
              y: (height - mb + 38).toFixed(1),
              fill: DOM_COLORS.dim,
              "font-size": "9.5",
              "font-family": "JetBrains Mono, ui-monospace, monospace",
              "text-anchor": "middle",
            },
            `${d.mgn0.toFixed(0)}%→${d.mgn1.toFixed(0)}%`
          )
        );
      }

      const titleNode = svgEl("title", null, `${s.label}: ${fmtPp(s.val, 2)}/yr`);
      g.append(titleNode);
      svg.append(g);
    });

    return svg;
  }

  function escapeXml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function buildShareCardSvgMarkup(stock, hKey, d) {
    const C = getExportPalette();
    const W = 1200;
    const H = 675;
    const ml = 92;
    const mr = 64;
    const mt = 178;
    const mb = 148;
    const plotW = W - ml - mr;
    const plotH = H - mt - mb;
    const wf = computeWaterfallSteps(d);
    const ySpan = Math.max(wf.yMax - wf.yMin, 1);
    const yToPx = val => mt + ((wf.yMax - val) / ySpan) * plotH;
    const mapToExportColor = col => {
      const m = /^var\((--[a-z0-9-]+),\s*([^)]+)\)$/i.exec(String(col || ""));
      return m ? resolveExportColor(m[1], m[2].trim()) : col;
    };

    const parts = [];
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
    parts.push(`<rect width="${W}" height="${H}" fill="${C.bg}" />`);
    parts.push(`<rect x="28" y="28" width="${W - 56}" height="${H - 56}" rx="4" fill="${C.panel}" stroke="${C.panelBorder}" stroke-width="1.5" />`);

    // Header
    parts.push(`<text x="64" y="82" fill="${C.text}" font-family="Space Grotesk, system-ui, sans-serif" font-size="36" font-weight="700">${escapeXml(stock.t)} — ${escapeXml(stock.n.slice(0, 38))}</text>`);
    parts.push(`<text x="64" y="116" fill="${C.muted}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="16">${escapeXml(HORIZON_LABEL[hKey] || hKey)} Return Anatomy · FY${d.fy0} → FY${d.fy1} · ${escapeXml(d.arch)} · P/E ${escapeXml(fmtMult(d.pe0))} → ${escapeXml(fmtMult(d.pe1))}</text>`);

    // Top-right KPI
    parts.push(`<text x="${W - 64}" y="76" fill="${C.muted}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="13" text-anchor="end">TOTAL RETURN CAGR</text>`);
    parts.push(`<text x="${W - 64}" y="114" fill="${d.tsr >= 0 ? C.totalPos : C.totalNeg}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="34" font-weight="700" text-anchor="end">${escapeXml(fmtPct(d.tsr, 1, true))}/yr</text>`);

    // Gridlines
    const rawStep = ySpan / 5;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
    for (let v = Math.ceil(wf.yMin / step) * step; v <= wf.yMax + 1e-9; v += step) {
      const y = yToPx(v);
      const isZero = Math.abs(v) < 1e-6;
      parts.push(`<line x1="${ml}" y1="${y.toFixed(1)}" x2="${W - mr}" y2="${y.toFixed(1)}" stroke="${isZero ? C.zero : C.grid}" stroke-width="${isZero ? "1.6" : "1"}" ${isZero ? "" : 'stroke-dasharray="4,5"'} />`);
      parts.push(`<text x="${ml - 14}" y="${(y + 5).toFixed(1)}" fill="${isZero ? C.text : C.muted}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="14" text-anchor="end">${Math.abs(v) < 1e-6 ? 0 : Math.round(v)}%</text>`);
    }

    const n = wf.steps.length;
    const slotW = plotW / n;
    const barW = Math.min(118, slotW * 0.6);
    const dividerX = ml + 4 * slotW;
    parts.push(`<line x1="${dividerX.toFixed(1)}" y1="${mt}" x2="${dividerX.toFixed(1)}" y2="${H - mb}" stroke="${C.subtotal}" stroke-width="1.2" stroke-dasharray="5,5" opacity="0.6" />`);
    parts.push(`<text x="${(dividerX - 10).toFixed(1)}" y="${mt - 14}" fill="${C.fundPos}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="14" font-weight="600" text-anchor="end">Fundamentals ${escapeXml(fmtPct(wf.fundSubtotal.value, 1, true))}/yr</text>`);

    for (let i = 0; i < n - 1; i++) {
      const s = wf.steps[i];
      if (wf.steps[i + 1].isTotal) continue;
      const x1 = ml + i * slotW + (slotW + barW) / 2;
      const x2 = ml + (i + 1) * slotW + (slotW - barW) / 2;
      const cy = yToPx(s.end);
      parts.push(`<line x1="${x1.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${C.connector}" stroke-width="1.2" stroke-dasharray="3,3" />`);
    }

    wf.steps.forEach((s, i) => {
      const cx = ml + i * slotW + slotW / 2;
      const bx = cx - barW / 2;
      const yHi = yToPx(s.hi);
      const yLo = yToPx(s.lo);
      const bh = Math.max(3, yLo - yHi);
      const sColor = mapToExportColor(s.color);
      parts.push(`<rect x="${bx.toFixed(1)}" y="${yHi.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${sColor}" opacity="${s.isTotal ? "0.96" : "0.9"}" />`);
      const vy = s.val >= 0 ? Math.max(mt - 6, yHi - 10) : (yLo + 20 > H - mb ? yHi - 10 : yLo + 20);
      parts.push(`<text x="${cx.toFixed(1)}" y="${vy.toFixed(1)}" fill="${s.isTotal ? C.text : sColor}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="16" font-weight="700" text-anchor="middle">${escapeXml(fmtPct(s.val, 1, true))}</text>`);
      parts.push(`<text x="${cx.toFixed(1)}" y="${H - mb + 30}" fill="${s.isTotal ? C.text : C.muted}" font-family="Space Grotesk, system-ui, sans-serif" font-size="16" font-weight="${s.isTotal ? "700" : "500"}" text-anchor="middle">${escapeXml(s.label)}</text>`);
    });

    // Insight & watermark footer
    const insight = buildInsightText(stock, hKey, d);
    const shortInsight = insight.length > 130 ? insight.slice(0, 127).trimEnd() + "…" : insight;
    parts.push(`<line x1="64" y1="${H - 96}" x2="${W - 64}" y2="${H - 96}" stroke="${C.footerLine}" stroke-width="1" />`);
    parts.push(`<text x="64" y="${H - 64}" fill="${C.muted}" font-family="Space Grotesk, system-ui, sans-serif" font-size="15">${escapeXml(shortInsight)}</text>`);
    parts.push(`<text x="${W - 64}" y="${H - 40}" fill="${C.dim}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="13" text-anchor="end">bayesdemon.com/return-anatomy · SEC filing-backed</text>`);
    parts.push(`<text x="64" y="${H - 40}" fill="${C.dim}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="12">Educational research only; not investment advice.</text>`);
    parts.push("</svg>");
    return parts.join("");
  }

  function exportWaterfallCard(stock, hKey, d, onDone) {
    const svgText = buildShareCardSvgMarkup(stock, hKey, d);
    const fileBase = `${stock.t}-${hKey}-return-anatomy-bayesdemon`;
    const downloadBlob = (blob, ext) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${fileBase}.${ext}`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      if (onDone) onDone(ext.toUpperCase());
    };

    const svgBlob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    if (typeof Image === "undefined" || typeof document === "undefined") {
      return;
    }
    const svgUrl = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 2400;
        canvas.height = 1350;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no 2d context");
        ctx.drawImage(img, 0, 0, 2400, 1350);
        URL.revokeObjectURL(svgUrl);
        if (typeof canvas.toBlob === "function") {
          canvas.toBlob(blob => {
            if (blob) downloadBlob(blob, "png");
            else downloadBlob(svgBlob, "svg");
          }, "image/png");
        } else {
          downloadBlob(svgBlob, "svg");
        }
      } catch {
        URL.revokeObjectURL(svgUrl);
        downloadBlob(svgBlob, "svg");
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(svgUrl);
      downloadBlob(svgBlob, "svg");
    };
    img.src = svgUrl;
  }

  function buildMarkdownSummary(stock, hKey, d) {
    const hLabel = HORIZON_LABEL[hKey] || hKey.toUpperCase();
    return [
      `## ${stock.t} (${stock.n}) — ${hLabel} Return Anatomy (FY${d.fy0} → FY${d.fy1})`,
      "",
      `| Driver | Annualized Impact |`,
      `| --- | ---: |`,
      `| Revenue growth | ${fmtPp(d.rev, 2)}/yr |`,
      `| Net margin change (${d.mgn0.toFixed(1)}% → ${d.mgn1.toFixed(1)}%) | ${fmtPp(d.mgn, 2)}/yr |`,
      `| Buybacks / dilution (${fmtPct(d.shChg, 1, true)} sh) | ${fmtPp(d.shr, 2)}/yr |`,
      `| Reinvested dividends | ${fmtPp(d.div, 2)}/yr |`,
      `| **Fundamental Engine** | **${fmtPct(d.fund, 2, true)}/yr** |`,
      `| P/E multiple shift (${fmtMult(d.pe0)} → ${fmtMult(d.pe1)}) | ${fmtPp(d.pe, 2)}/yr |`,
      `| **Total Return CAGR** | **${fmtPct(d.tsr, 2, true)}/yr** |`,
      "",
      `Archetype: **${d.arch}** · Source: https://bayesdemon.com/return-anatomy?ticker=${encodeURIComponent(stock.t)}&h=${hKey}`,
    ].join("\n");
  }

  const exportedHelpers = {
    clampZero,
    fmtPct,
    fmtPp,
    fmtMult,
    hasValidShareSplit,
    buildInsightText,
    computeWaterfallSteps,
    filterAndSortRows,
    buildShareCardSvgMarkup,
    buildMarkdownSummary,
    buildWaterfallSvg,
    exportWaterfallCard,
    badgeClassForArch,
    HORIZON_LABEL,
  };

  if (typeof module !== "undefined") {
    module.exports = exportedHelpers;
  }
  if (typeof window !== "undefined") {
    window.__BAYESDEMON_RETURN_ANATOMY_TEST__ = exportedHelpers;
  }
  if (typeof document === "undefined") return;

  // Don't double-mount when imported as a helper inside stock pages
  const mainEl = document.querySelector(".ra-main");
  if (!mainEl) return;

  const state = {
    data: null,
    horizon: "10y",
    tab: "all",
    sector: "",
    query: "",
    sortKey: "tsr",
    sortDir: "desc",
    ticker: "AAPL",
    showAll: false,
    comboIndex: -1,
  };

  const dom = {
    status: document.getElementById("ra-status"),
    asof: document.getElementById("ra-asof"),
    notice: document.getElementById("ra-notice"),
    kpiTsr: document.getElementById("ra-kpi-tsr"),
    kpiCount: document.getElementById("ra-kpi-count"),
    kpiFund: document.getElementById("ra-kpi-fund"),
    kpiPe: document.getElementById("ra-kpi-pe"),
    kpiPure: document.getElementById("ra-kpi-pure"),
    kpiDerated: document.getElementById("ra-kpi-derated"),
    horizonTabs: document.getElementById("ra-horizon-tabs"),
    tickerInput: document.getElementById("ra-ticker-input"),
    tickerList: document.getElementById("ra-ticker-list"),
    exportPng: document.getElementById("ra-export-png"),
    copyMd: document.getElementById("ra-copy-md"),
    copyLink: document.getElementById("ra-copy-link"),
    spotTitle: document.getElementById("ra-spotlight-title"),
    spotBadge: document.getElementById("ra-spotlight-badge"),
    spotMeta: document.getElementById("ra-spotlight-meta"),
    scorecardLink: document.getElementById("ra-scorecard-link"),
    compareLink: document.getElementById("ra-compare-link"),
    waterfallWrap: document.getElementById("ra-waterfall-wrap"),
    contextStrip: document.getElementById("ra-context-strip"),
    insight: document.getElementById("ra-insight"),
    scatterWrap: document.getElementById("ra-scatter-wrap"),
    filterTabs: document.getElementById("ra-filter-tabs"),
    sectorFilter: document.getElementById("ra-sector-filter"),
    tableSearch: document.getElementById("ra-table-search"),
    visibleCount: document.getElementById("ra-visible-count"),
    tableBody: document.getElementById("ra-table-body"),
    showMore: document.getElementById("ra-show-more"),
    table: document.getElementById("ra-table"),
  };

  function showNotice(msg) {
    if (!dom.notice) return;
    if (!msg) {
      dom.notice.hidden = true;
      dom.notice.textContent = "";
      return;
    }
    dom.notice.textContent = msg;
    dom.notice.hidden = false;
  }

  function copyWithFeedback(btn, text, label) {
    const orig = btn.textContent;
    const done = () => {
      btn.textContent = label;
      setTimeout(() => { btn.textContent = orig; }, 1600);
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, cb) {
    try {
      const ta = el("textarea", { readonly: "", class: "sr-only" });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      cb();
    } catch {
      cb();
    }
  }

  function syncUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set("ticker", state.ticker);
    url.searchParams.set("h", state.horizon);
    if (state.tab !== "all") url.searchParams.set("tab", state.tab);
    else url.searchParams.delete("tab");
    try {
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore restricted history contexts.
    }
  }

  function findStock(rawTicker) {
    const clean = String(rawTicker || "").trim().toUpperCase().replace(/:US$/, "").replace(/:MI$/, "");
    if (!state.data || !clean) return null;
    return (
      state.data.stocks.find(s => s.t === clean) ||
      state.data.stocks.find(s => s.t.replace(".", "-") === clean.replace(".", "-")) ||
      null
    );
  }

  function resolveBestHorizon(stock, preferred) {
    if (!stock || !stock.h) return null;
    if (stock.h[preferred]) return preferred;
    return HORIZONS.find(hk => Boolean(stock.h[hk])) || null;
  }

  function renderKpis() {
    const sum = state.data && state.data.summary && state.data.summary[state.horizon];
    if (!sum) return;
    dom.kpiTsr.textContent = `${fmtPct(sum.medianTsr, 1, true)}/yr`;
    dom.kpiCount.textContent = `${sum.count} eligible stocks (${state.horizon.toUpperCase()})`;
    dom.kpiFund.textContent = `${fmtPct(sum.medianFund, 1, true)}/yr`;
    dom.kpiPe.textContent = `${fmtPp(sum.medianPe, 1)}/yr`;
    dom.kpiPure.textContent = `${sum.pureCount} / ${sum.deratedCount}`;
    dom.kpiDerated.textContent = `Pure compounders / derated growers`;

    // Update tab counts
    for (const tabKey of TABS) {
      const badge = dom.filterTabs.querySelector(`[data-count-for="${tabKey}"]`);
      if (!badge) continue;
      if (tabKey === "all") badge.textContent = String(sum.count);
      else badge.textContent = String(sum[`${tabKey}Count`] || 0);
    }

    // Horizon button active states
    dom.horizonTabs.querySelectorAll(".ra-horizon-btn").forEach(btn => {
      const active = btn.dataset.horizon === state.horizon;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    // Preset active state
    document.querySelectorAll(".ra-preset-btn").forEach(btn => {
      btn.classList.toggle("is-active", btn.dataset.ticker === state.ticker);
    });
  }

  function renderSpotlight() {
    const stock = findStock(state.ticker) || state.data.stocks.find(s => s.h[state.horizon]) || state.data.stocks[0];
    if (!stock) return;
    state.ticker = stock.t;
    const hKey = resolveBestHorizon(stock, state.horizon);
    if (!hKey) return;
    const d = stock.h[hKey];

    dom.spotTitle.textContent = `${stock.n} (${stock.t})`;
    dom.spotBadge.textContent = d.arch;
    dom.spotBadge.className = `ra-badge ${badgeClassForArch(d.arch)}`;
    const sectorBit = stock.s ? `${stock.s} · ` : "";
    const fbNote = hKey !== state.horizon ? ` (showing ${hKey.toUpperCase()} — ${state.horizon.toUpperCase()} unavailable)` : "";
    dom.spotMeta.textContent = `${sectorBit}${HORIZON_LABEL[hKey]} · FY${d.fy0} → FY${d.fy1} (${d.dt.toFixed(1)}y)${fbNote}`;

    dom.scorecardLink.href = stock.u || `/stocks/${stock.t}-US`;
    dom.scorecardLink.textContent = `Open ${stock.t} scorecard →`;
    const peer = stock.t === "MSFT" ? "GOOGL" : "MSFT";
    dom.compareLink.href = `/compare?a=${encodeURIComponent(stock.t)}&b=${encodeURIComponent(peer)}`;
    dom.compareLink.textContent = `Compare vs ${peer} →`;

    dom.waterfallWrap.replaceChildren(buildWaterfallSvg(d, { compact: false }));

    const ctxItems = [
      ["P/E Span", `${fmtMult(d.pe0)} → ${fmtMult(d.pe1)}`],
      ["Net Margin", `${d.mgn0.toFixed(1)}% → ${d.mgn1.toFixed(1)}%`],
      ["Share Count", fmtPct(d.shChg, 1, true)],
      ["Fundamental", `${fmtPct(d.fund, 1, true)}/yr`],
      ["Multiple Shift", `${fmtPp(d.pe, 1)}/yr`],
    ];
    if (hasValidShareSplit(d)) {
      ctxItems.push(["Fund. Share", `${100 - d.peShare}%`]);
    }
    dom.contextStrip.replaceChildren(
      ...ctxItems.map(([k, v]) => {
        const chip = el("div", { class: "ra-ctx-chip" });
        chip.append(el("span", { class: "ra-ctx-k" }, k), el("strong", { class: "ra-ctx-v" }, v));
        return chip;
      })
    );

    dom.insight.textContent = buildInsightText(stock, hKey, d);
    if (document.activeElement !== dom.tickerInput) {
      dom.tickerInput.value = `${stock.t} — ${stock.n}`;
    }
  }

  function renderScatter() {
    const stocks = state.data.stocks;
    const hKey = state.horizon;
    const pts = [];
    for (const st of stocks) {
      const d = st.h && st.h[hKey];
      if (!d) continue;
      const inTab = state.tab === "all" || (Array.isArray(d.tags) && d.tags.includes(state.tab));
      const inSector = !state.sector || st.s === state.sector;
      pts.push({ stock: st, d, active: inTab && inSector });
    }

    const W = 920;
    const H = 370;
    const ml = 58;
    const mr = 24;
    const mt = 24;
    const mb = 48;
    const pw = W - ml - mr;
    const ph = H - mt - mb;

    // Clamped domain so extreme outliers sit on the edge instead of squashing 95% of stocks
    const X_MIN = -25;
    const X_MAX = 45;
    const Y_MIN = -30;
    const Y_MAX = 30;
    const xPx = v => ml + ((Math.max(X_MIN, Math.min(X_MAX, v)) - X_MIN) / (X_MAX - X_MIN)) * pw;
    const yPx = v => mt + ((Y_MAX - Math.max(Y_MIN, Math.min(Y_MAX, v))) / (Y_MAX - Y_MIN)) * ph;

    const svg = svgEl("svg", {
      viewBox: `0 0 ${W} ${H}`,
      class: "ra-scatter-svg",
      role: "img",
      "aria-label": `${HORIZON_LABEL[hKey]} scatter plot comparing fundamental return engine vs P/E multiple shift`,
    });

    // Subtle shaded "Derated Growers (Coiled Springs)" quadrant (fund >= 10, pe <= -4)
    svg.append(
      svgEl("rect", {
        x: xPx(10).toFixed(1),
        y: yPx(-4).toFixed(1),
        width: (xPx(X_MAX) - xPx(10)).toFixed(1),
        height: (yPx(Y_MIN) - yPx(-4)).toFixed(1),
        fill: "var(--cool-strong, #38bdf8)",
        opacity: "0.065",
      })
    );

    // Gridlines
    for (const xv of [-20, -10, 0, 10, 20, 30, 40]) {
      const x = xPx(xv);
      svg.append(
        svgEl("line", {
          x1: x.toFixed(1),
          y1: mt,
          x2: x.toFixed(1),
          y2: H - mb,
          stroke: xv === 0 || xv === 10 ? DOM_COLORS.zero : DOM_COLORS.grid,
          "stroke-width": xv === 0 ? "1.2" : "1",
          "stroke-dasharray": xv === 10 ? "4,4" : xv === 0 ? null : "2,4",
        })
      );
      svg.append(
        svgEl(
          "text",
          {
            x: x.toFixed(1),
            y: H - mb + 18,
            fill: DOM_COLORS.muted,
            "font-size": "10.5",
            "font-family": "JetBrains Mono, ui-monospace, monospace",
            "text-anchor": "middle",
          },
          `${xv}%`
        )
      );
    }
    for (const yv of [-20, -10, 0, 10, 20]) {
      const y = yPx(yv);
      svg.append(
        svgEl("line", {
          x1: ml,
          y1: y.toFixed(1),
          x2: W - mr,
          y2: y.toFixed(1),
          stroke: yv === 0 ? DOM_COLORS.zero : DOM_COLORS.grid,
          "stroke-width": yv === 0 ? "1.3" : "1",
          "stroke-dasharray": yv === 0 ? null : "2,4",
        })
      );
      svg.append(
        svgEl(
          "text",
          {
            x: ml - 8,
            y: (y + 3.5).toFixed(1),
            fill: DOM_COLORS.muted,
            "font-size": "10.5",
            "font-family": "JetBrains Mono, ui-monospace, monospace",
            "text-anchor": "end",
          },
          `${yv > 0 ? "+" : ""}${yv}`
        )
      );
    }

    // Quadrant labels (positioned with subtle dark pill backing so dots never obscure text)
    const qLbls = [
      [ml + 10, mt + 15, "start", "Hype / Multiple-Driven", DOM_COLORS.mult],
      [W - mr - 10, mt + 15, "end", "Growers + Re-rating", DOM_COLORS.pure],
      [ml + 10, H - mb - 10, "start", "Value Traps / Drag", DOM_COLORS.dim],
      [W - mr - 10, yPx(-4) + 16, "end", "Derated Growers (Coiled Springs)", DOM_COLORS.derated],
    ];
    for (const [qx, qy, anchor, txt, col] of qLbls) {
      svg.append(
        svgEl(
          "text",
          {
            x: qx,
            y: qy,
            fill: col,
            "font-size": "10.5",
            "font-weight": "600",
            "font-family": "Space Grotesk, system-ui, sans-serif",
            "text-anchor": anchor,
            opacity: "0.9",
            "paint-order": "stroke",
            stroke: DOM_COLORS.bg,
            "stroke-width": "3.5",
            "stroke-linejoin": "round",
          },
          txt
        )
      );
    }

    // Axis titles
    svg.append(
      svgEl(
        "text",
        {
          x: ml + pw / 2,
          y: H - 10,
          fill: DOM_COLORS.muted,
          "font-size": "11.5",
          "font-family": "Space Grotesk, system-ui, sans-serif",
          "text-anchor": "middle",
        },
        "Fundamental Return Engine (Sales + Margin + Buybacks + Div, %/yr)"
      )
    );
    svg.append(
      svgEl(
        "text",
        {
          x: 16,
          y: mt + ph / 2,
          fill: DOM_COLORS.muted,
          "font-size": "11.5",
          "font-family": "Space Grotesk, system-ui, sans-serif",
          "text-anchor": "middle",
          transform: `rotate(-90 16 ${mt + ph / 2})`,
        },
        "P/E Multiple Shift (pp/yr)"
      )
    );

    const tooltip = el("div", { class: "ra-tooltip", role: "tooltip", hidden: "" });

    // Draw inactive dots first, then active, then selected on top
    const ordered = pts.slice().sort((a, b) => {
      if (a.stock.t === state.ticker) return 1;
      if (b.stock.t === state.ticker) return -1;
      return Number(a.active) - Number(b.active);
    });

    for (const item of ordered) {
      const { stock, d, active } = item;
      const isSelected = stock.t === state.ticker;
      const cx = xPx(d.fund);
      const cy = yPx(d.pe);
      const color = dotColorForRow(d);
      const dot = svgEl("circle", {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: isSelected ? "6.5" : active ? "4.2" : "3",
        fill: color,
        opacity: isSelected ? "1" : active ? "0.78" : "0.14",
        stroke: isSelected ? DOM_COLORS.text : DOM_COLORS.bg,
        "stroke-width": isSelected ? "2" : "0.6",
        class: "ra-scatter-dot",
        tabindex: active ? "0" : "-1",
        "aria-label": `${stock.t}: Fund ${fmtPct(d.fund)}, P/E ${fmtPp(d.pe)}, TSR ${fmtPct(d.tsr)}`,
      });
      dot.addEventListener("mouseenter", () => {
        tooltip.textContent = `${stock.t} (${stock.n}) · TSR ${fmtPct(d.tsr)}/yr · Fund ${fmtPct(d.fund)} · P/E ${fmtPp(d.pe)} (${fmtMult(d.pe0)}→${fmtMult(d.pe1)})`;
        tooltip.hidden = false;
      });
      dot.addEventListener("mouseleave", () => { tooltip.hidden = true; });
      dot.addEventListener("focus", () => {
        tooltip.textContent = `${stock.t} (${stock.n}) · TSR ${fmtPct(d.tsr)}/yr · Fund ${fmtPct(d.fund)} · P/E ${fmtPp(d.pe)} (${fmtMult(d.pe0)}→${fmtMult(d.pe1)})`;
        tooltip.hidden = false;
      });
      dot.addEventListener("blur", () => { tooltip.hidden = true; });
      const select = () => {
        state.ticker = stock.t;
        showNotice("");
        syncUrl();
        renderSpotlight();
        renderScatter();
        renderKpis();
        dom.waterfallWrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
      dot.addEventListener("click", select);
      dot.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          select();
        }
      });
      svg.append(dot);

      if (isSelected) {
        svg.append(
          svgEl(
            "text",
            {
              x: (cx + (cx > W - 110 ? -10 : 10)).toFixed(1),
              y: (cy + 4).toFixed(1),
              fill: DOM_COLORS.text,
              "font-size": "11.5",
              "font-weight": "700",
              "font-family": "JetBrains Mono, ui-monospace, monospace",
              "text-anchor": cx > W - 110 ? "end" : "start",
            },
            stock.t
          )
        );
      }
    }

    dom.scatterWrap.replaceChildren(svg, tooltip);
  }

  function renderTable() {
    const filtered = filterAndSortRows(
      state.data.stocks,
      state.horizon,
      state.tab,
      state.sector,
      state.query,
      state.sortKey,
      state.sortDir
    );

    const shown = state.showAll ? filtered : filtered.slice(0, INITIAL_TABLE_ROWS);
    dom.visibleCount.textContent = filtered.length === shown.length
      ? `${filtered.length} stocks`
      : `Showing ${shown.length} of ${filtered.length}`;

    if (!filtered.length) {
      const tr = el("tr");
      tr.append(el("td", { colspan: "10", class: "ra-empty-cell" }, "No stocks match the current filter."));
      dom.tableBody.replaceChildren(tr);
      dom.showMore.hidden = true;
      return;
    }

    const fmtCell = (v, dec = 1) => {
      const td = el("td", { class: `is-num ${v > 0.05 ? "ra-pos" : v < -0.05 ? "ra-neg" : "ra-flat"}` }, fmtPct(v, dec, true));
      return td;
    };

    const rows = shown.map(({ stock, d }) => {
      const tr = el("tr", {
        class: stock.t === state.ticker ? "ra-row is-selected" : "ra-row",
        tabindex: "0",
      });
      const tdStock = el("td", { class: "ra-cell-stock" });
      const link = el("a", { href: stock.u || `/stocks/${stock.t}-US`, class: "ra-ticker-link" }, stock.t);
      link.addEventListener("click", e => e.stopPropagation());
      tdStock.append(link, el("span", { class: "ra-company-sub" }, stock.n));

      const tdSector = el("td", { class: "ra-col-sector" }, stock.s || "—");
      const tdTsr = el("td", { class: `is-num ra-cell-tsr ${d.tsr >= 0 ? "ra-pos" : "ra-neg"}` }, fmtPct(d.tsr, 1, true));
      const tdPeSpan = el("td", { class: "is-num ra-col-pespan" }, `${fmtMult(d.pe0)}→${fmtMult(d.pe1)}`);

      // Inline mini proportion bar (Fundamental vs P/E magnitude)
      const tdSplit = el("td", { class: "ra-col-split" });
      const magFund = Math.abs(d.fund);
      const magPe = Math.abs(d.pe);
      const totMag = Math.max(magFund + magPe, 0.1);
      const wFund = Math.round((magFund / totMag) * 100);
      const wPe = 100 - wFund;
      const bar = el("div", {
        class: "ra-mini-bar",
        title: `Fundamentals ${fmtPct(d.fund)} vs P/E ${fmtPp(d.pe)}`,
      });
      bar.append(
        el("span", {
          class: d.fund >= 0 ? "ra-mini-fund-pos" : "ra-mini-fund-neg",
          style: `width:${wFund}%`,
        }),
        el("span", {
          class: d.pe >= 0 ? "ra-mini-pe-pos" : "ra-mini-pe-neg",
          style: `width:${wPe}%`,
        })
      );
      tdSplit.append(bar);

      tr.append(
        tdStock,
        tdSector,
        tdTsr,
        fmtCell(d.rev),
        fmtCell(d.mgn),
        fmtCell(d.shr),
        fmtCell(d.div),
        fmtCell(d.pe),
        tdPeSpan,
        tdSplit
      );

      const selectRow = () => {
        state.ticker = stock.t;
        showNotice("");
        syncUrl();
        renderSpotlight();
        renderScatter();
        renderTable();
        renderKpis();
        document.getElementById("ra-spotlight-section").scrollIntoView({ behavior: "smooth", block: "start" });
      };
      tr.addEventListener("click", (e) => {
        if (e.target.closest("a, button")) return;
        selectRow();
      });
      tr.addEventListener("keydown", e => {
        if (e.target.closest("a, button")) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectRow();
        }
      });
      return tr;
    });

    dom.tableBody.replaceChildren(...rows);

    if (filtered.length > INITIAL_TABLE_ROWS) {
      dom.showMore.hidden = false;
      dom.showMore.textContent = state.showAll
        ? `Show top ${INITIAL_TABLE_ROWS}`
        : `Show all ${filtered.length} stocks`;
    } else {
      dom.showMore.hidden = true;
    }

    // Active sort header state
    dom.table.querySelectorAll(".ra-sort-btn").forEach(btn => {
      const isAct = btn.dataset.sort === state.sortKey;
      btn.classList.toggle("is-active", isAct);
      btn.dataset.dir = isAct ? state.sortDir : "";
    });

    // Tab active state
    dom.filterTabs.querySelectorAll(".ra-tab").forEach(btn => {
      const isAct = btn.dataset.tab === state.tab;
      btn.classList.toggle("is-active", isAct);
      btn.setAttribute("aria-selected", isAct ? "true" : "false");
    });
  }

  function renderAll() {
    renderKpis();
    renderSpotlight();
    renderScatter();
    renderTable();
  }

  // Accessible combobox
  function getSuggestions(query) {
    const q = (query || "").trim().toLowerCase();
    const list = state.data ? state.data.stocks : [];
    if (!q) {
      const defaults = DEFAULT_TICKERS.map(t => findStock(t)).filter(Boolean);
      return defaults.length ? defaults : list.slice(0, 8);
    }
    const exact = [];
    const prefix = [];
    const sub = [];
    for (const s of list) {
      const tl = s.t.toLowerCase();
      const nl = s.n.toLowerCase();
      if (tl === q) exact.push(s);
      else if (tl.startsWith(q)) prefix.push(s);
      else if (tl.includes(q) || nl.includes(q)) sub.push(s);
    }
    return exact.concat(prefix, sub).slice(0, 10);
  }

  function closeCombo() {
    dom.tickerList.hidden = true;
    dom.tickerInput.setAttribute("aria-expanded", "false");
    state.comboIndex = -1;
  }

  function openCombo(items) {
    if (!items.length) {
      closeCombo();
      return;
    }
    const opts = items.map((s, idx) => {
      const li = el("li", {
        class: idx === state.comboIndex ? "ra-option is-active" : "ra-option",
        role: "option",
        "aria-selected": idx === state.comboIndex ? "true" : "false",
        "data-ticker": s.t,
      });
      li.append(
        el("strong", { class: "ra-opt-t" }, s.t),
        el("span", { class: "ra-opt-n" }, s.n)
      );
      li.addEventListener("pointerdown", e => {
        e.preventDefault();
        selectTicker(s.t);
      });
      return li;
    });
    dom.tickerList.replaceChildren(...opts);
    dom.tickerList.hidden = false;
    dom.tickerInput.setAttribute("aria-expanded", "true");
  }

  function selectTicker(raw) {
    const stock = findStock(raw);
    closeCombo();
    if (!stock) {
      showNotice(`"${raw}" does not have an eligible Return Anatomy decomposition yet.`);
      return;
    }
    showNotice("");
    state.ticker = stock.t;
    dom.tickerInput.value = `${stock.t} — ${stock.n}`;
    syncUrl();
    renderKpis();
    renderSpotlight();
    renderScatter();
    renderTable();
  }

  function bindEvents() {
    dom.horizonTabs.addEventListener("click", e => {
      const btn = e.target.closest(".ra-horizon-btn");
      if (!btn || !HORIZONS.includes(btn.dataset.horizon)) return;
      state.horizon = btn.dataset.horizon;
      state.showAll = false;
      syncUrl();
      renderAll();
    });

    dom.filterTabs.addEventListener("click", e => {
      const btn = e.target.closest(".ra-tab");
      if (!btn || !TABS.includes(btn.dataset.tab)) return;
      state.tab = btn.dataset.tab;
      state.showAll = false;
      syncUrl();
      renderScatter();
      renderTable();
    });

    dom.sectorFilter.addEventListener("change", () => {
      state.sector = dom.sectorFilter.value;
      state.showAll = false;
      renderScatter();
      renderTable();
    });

    dom.tableSearch.addEventListener("input", () => {
      state.query = dom.tableSearch.value;
      state.showAll = false;
      renderTable();
    });

    dom.table.querySelector("thead").addEventListener("click", e => {
      const btn = e.target.closest(".ra-sort-btn");
      if (!btn) return;
      const key = btn.dataset.sort;
      if (state.sortKey === key) state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
      else {
        state.sortKey = key;
        state.sortDir = key === "t" || key === "s" ? "asc" : "desc";
      }
      renderTable();
    });

    dom.showMore.addEventListener("click", () => {
      state.showAll = !state.showAll;
      renderTable();
    });

    document.querySelectorAll(".ra-preset-btn").forEach(btn => {
      btn.addEventListener("click", () => selectTicker(btn.dataset.ticker));
    });

    dom.exportPng.addEventListener("click", () => {
      const stock = findStock(state.ticker);
      if (!stock) return;
      const hKey = resolveBestHorizon(stock, state.horizon);
      if (!hKey) return;
      const orig = dom.exportPng.textContent;
      exportWaterfallCard(stock, hKey, stock.h[hKey], fmt => {
        dom.exportPng.textContent = `Saved ${fmt}!`;
        setTimeout(() => { dom.exportPng.textContent = orig; }, 1600);
      });
    });

    dom.copyMd.addEventListener("click", () => {
      const stock = findStock(state.ticker);
      if (!stock) return;
      const hKey = resolveBestHorizon(stock, state.horizon);
      if (!hKey) return;
      copyWithFeedback(dom.copyMd, buildMarkdownSummary(stock, hKey, stock.h[hKey]), "Copied MD!");
    });

    dom.copyLink.addEventListener("click", () => {
      syncUrl();
      copyWithFeedback(dom.copyLink, window.location.href, "Link copied!");
    });

    dom.tickerInput.addEventListener("focus", () => {
      dom.tickerInput.select();
      state.comboIndex = -1;
      openCombo(getSuggestions(""));
    });
    dom.tickerInput.addEventListener("input", () => {
      state.comboIndex = -1;
      openCombo(getSuggestions(dom.tickerInput.value));
    });
    dom.tickerInput.addEventListener("blur", () => {
      setTimeout(closeCombo, 140);
    });
    dom.tickerInput.addEventListener("keydown", e => {
      const items = getSuggestions(dom.tickerInput.value.includes(" — ") ? "" : dom.tickerInput.value);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        state.comboIndex = Math.min(items.length - 1, state.comboIndex + 1);
        openCombo(items);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        state.comboIndex = Math.max(0, state.comboIndex - 1);
        openCombo(items);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (state.comboIndex >= 0 && items[state.comboIndex]) selectTicker(items[state.comboIndex].t);
        else if (items.length) selectTicker(items[0].t);
        else selectTicker(dom.tickerInput.value);
      } else if (e.key === "Escape") {
        closeCombo();
      }
    });
  }

  async function init() {
    try {
      const resp = await fetch(DATA_URL, { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const payload = await resp.json();
      if (!payload || !Array.isArray(payload.stocks) || !payload.stocks.length) {
        throw new Error("Invalid payload");
      }
      state.data = payload;

      // Populate sector filter
      const sectors = Array.from(new Set(payload.stocks.map(s => s.s).filter(Boolean))).sort();
      for (const sec of sectors) {
        dom.sectorFilter.append(el("option", { value: sec }, sec));
      }

      if (payload.asOf) {
        dom.asof.textContent = `SEC FY-to-FY snapshot · As of ${payload.asOf} · ${payload.stocks.length} public US stocks`;
      }

      // Read URL state
      const params = new URLSearchParams(window.location.search);
      const qH = (params.get("h") || "").toLowerCase();
      if (HORIZONS.includes(qH)) state.horizon = qH;
      const qTab = (params.get("tab") || "").toLowerCase();
      if (TABS.includes(qTab)) state.tab = qTab;
      const qTicker = (params.get("ticker") || "").trim().toUpperCase();
      if (qTicker) {
        const hit = findStock(qTicker);
        if (hit) state.ticker = hit.t;
        else showNotice(`"${qTicker}" is not yet eligible for FY-to-FY Return Anatomy. Showing ${state.ticker}.`);
      }
      if (!findStock(state.ticker)) {
        state.ticker = (payload.stocks.find(s => s.h[state.horizon]) || payload.stocks[0]).t;
      }

      dom.status.hidden = true;
      bindEvents();
      renderAll();
    } catch (err) {
      dom.status.textContent = `Unable to load Return Anatomy data (${err && err.message ? err.message : "network error"}).`;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
