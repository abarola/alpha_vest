/* Zero-dependency two-stock comparison page (compare.html).
   Strictly public data only: data/fundamentals_compare.json + the 10 existing public
   risk-signal JSON snapshots. Zero innerHTML, zero SheetJS/XLSX downloads, never reads
   legacy `weight` from valuation-map.json. */
(() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const FUNDAMENTALS_URL = "data/fundamentals_compare.json";
  const RETURN_ANATOMY_URL = "data/return_anatomy.json";
  const EXPECTATIONS_URL = "data/expectations.json";
  const EXP_STORAGE_KEY = "bayesdemon_exp_assumptions_v1";
  const EXP_HORIZONS = ["10y", "5y"];
  const EXP_EXIT_MODES = ["med25", "mkt20", "cons15", "current", "custom"];
  const RA_HORIZONS = ["10y", "5y", "3y"];
  const RA_HORIZON_LABELS = { "10y": "10-Year", "5y": "5-Year", "3y": "3-Year" };
  const EXP_HORIZON_LABELS = { "10y": "10-Year", "5y": "5-Year" };
  const SIGNAL_SOURCES = {
    valuation: "data/valuation-map.json",
    roicWacc: "data/roic_roe_wacc.json",
    relativePe: "data/relative_pe.json",
    impliedEps: "data/implied_eps_growth.json",
    momentum: "data/momentum.json?v=20261212f",
    oversold: "data/oversold_signals.json",
    athRecovery: "data/ath_recovery.json",
    cagrDd: "data/cagr_drawdown.json",
    clenow: "data/clenow_momentum.json",
    superinvestors: "data/superinvestors.json",
  };
  const TOTAL_SIGNALS = 11;
  const RADAR_CX = 210;
  const RADAR_CY = 160;
  const RADAR_RADIUS = 92;
  const RADAR_W = 420;
  const RADAR_H = 326;
  const RADAR_LABELS = [
    [210, 22, 38, "middle"],
    [306, 102, 118, "start"],
    [306, 204, 220, "start"],
    [210, 282, 298, "middle"],
    [114, 204, 220, "end"],
    [114, 102, 118, "end"],
  ];
  const COLOR_A = "var(--accent, #6cd6c4)";
  const COLOR_B = "var(--warn, #e6c38f)";
  const COLOR_TYP = "var(--text-muted, #8ca3aa)";

  const isNum = (v) => typeof v === "number" && Number.isFinite(v);

  function normTicker(raw) {
    const s = String(raw || "").trim().toUpperCase();
    if (!s) return "";
    return s.split(":", 1)[0].trim();
  }

  function altTicker(raw) {
    return normTicker(raw).replace(/\./g, "-");
  }

  function parseCompareParams(search) {
    const params = new URLSearchParams(String(search || ""));
    const a = normTicker(params.get("a") || "");
    const b = normTicker(params.get("b") || "");
    return { a: a || null, b: b || null };
  }

  function formatParts(value, unit) {
    const units = {
      percent: [100, "%", 2],
      "percentage-points": [100, " pp", 2],
      points: [100, " pts", 2],
      multiple: [1, "×", 2],
      billions: [1e-9, " billion", 2],
      years: [1, value === 1 ? " year" : " years", value % 1 === 0 ? 0 : 1],
      product: [1, "", 2],
    };
    const cfg = units[unit] || [1, "", 2];
    const [scale, suffix, decimals] = cfg;
    let amount = (value * scale).toFixed(decimals);
    if (Number(amount) === 0) amount = amount.replace(/^-/, "");
    return [amount, scale, suffix];
  }

  function formatMetricValue(value, unit) {
    if (!isNum(value)) return "—";
    const [amount, , suffix] = formatParts(value, unit);
    return amount + suffix;
  }

  function formatMetricDiff(valA, valB, unit, direction, band = 0.15) {
    if (!isNum(valA) || !isNum(valB)) {
      return { text: "—", edge: "na" };
    }
    const [amtA, scaleA, suffixA] = formatParts(valA, unit);
    const [amtB] = formatParts(valB, unit);
    const fmtA = amtA + suffixA;
    const fmtB = amtB + suffixA;
    const diffUnit = unit === "percent" ? "percentage-points" : unit;
    const roundedDiff = (Number(amtA) - Number(amtB)) / scaleA;
    const [absAmt, , diffSuffix] = formatParts(Math.abs(roundedDiff), diffUnit);
    const diffStr =
      Number(absAmt) === 0
        ? `0${diffUnit === "percentage-points" ? ".00" : ""}${diffSuffix}`
        : `${roundedDiff > 0 ? "+" : "−"}${absAmt}${diffSuffix}`;

    const rawDiff = valA - valB;
    const maxMag = Math.max(Math.abs(valA), Math.abs(valB));
    const isSimilar =
      fmtA === fmtB ||
      rawDiff === 0 ||
      (maxMag > 0 && Math.abs(rawDiff) <= maxMag * band);

    if (isSimilar) {
      return { text: diffStr, edge: "similar" };
    }
    const aBetter = (valA > valB) === (direction === "higher");
    return { text: diffStr, edge: aBetter ? "a" : "b" };
  }

  function formatOrdinal(n) {
    if (!isNum(n)) return "N/A";
    const nInt = Math.trunc(n);
    const mod100 = Math.abs(nInt) % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${nInt}th`;
    const mod10 = Math.abs(nInt) % 10;
    if (mod10 === 1) return `${nInt}st`;
    if (mod10 === 2) return `${nInt}nd`;
    if (mod10 === 3) return `${nInt}rd`;
    return `${nInt}th`;
  }

  function fmtPct(v, signed = true) {
    if (!isNum(v)) return "N/A";
    const sign = signed && v > 0 ? "+" : "";
    return `${sign}${v.toFixed(1)}%`;
  }

  function fmtRatioPct(v, signed = true) {
    if (!isNum(v)) return "N/A";
    return fmtPct(v * 100, signed);
  }

  function fmtPe(v) {
    return isNum(v) ? `${v.toFixed(1)}×` : "N/A";
  }

  function fmtNum(v, digits = 1) {
    return isNum(v) ? v.toFixed(digits) : "N/A";
  }

  function fmtIsoDate(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "N/A";
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return "N/A";
    return d.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function daysSinceIso(iso, refIso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const d = Date.parse(`${iso}T00:00:00Z`);
    const ref =
      typeof refIso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(refIso)
        ? Date.parse(`${refIso}T00:00:00Z`)
        : Date.now();
    if (!Number.isFinite(d) || !Number.isFinite(ref)) return null;
    return Math.max(0, Math.round((ref - d) / 86400000));
  }

  function radarPoint(axisIndex, radius) {
    const angle = ((-90 + axisIndex * 60) * Math.PI) / 180;
    return [RADAR_CX + radius * Math.cos(angle), RADAR_CY + radius * Math.sin(angle)];
  }

  function buildSeriesGeometry(scores) {
    const valid = [];
    const missing = [];
    for (let i = 0; i < 6; i += 1) {
      const s = scores[i];
      if (isNum(s)) {
        const clamped = Math.max(0, Math.min(100, s));
        const [x, y] = radarPoint(i, (clamped / 100) * RADAR_RADIUS);
        valid.push({ i, score: clamped, x, y });
      } else {
        missing.push({ i });
      }
    }
    const edges = [];
    if (valid.length === 2) {
      const [p1, p2] = valid;
      const dist = Math.abs(p2.i - p1.i);
      edges.push({ p1, p2, bridged: !(dist === 1 || dist === 5) });
    } else if (valid.length >= 3) {
      for (let k = 0; k < valid.length; k += 1) {
        const p1 = valid[k];
        const p2 = valid[(k + 1) % valid.length];
        const dist = (p2.i - p1.i + 6) % 6;
        edges.push({ p1, p2, bridged: dist !== 1 });
      }
    }
    return {
      valid,
      missing,
      edges,
      hasPolygon: valid.length >= 3,
      polygonPoints: valid.length >= 3 ? valid.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ") : "",
    };
  }

  function buildDualRadarModel(pillarsMeta, stockA, stockB) {
    const axes = (pillarsMeta || []).slice(0, 6).map((meta, idx) => {
      const pa = stockA?.p?.[idx] || [null, 0];
      const pb = stockB?.p?.[idx] || [null, 0];
      return {
        id: meta.id,
        label: meta.label,
        total: meta.total,
        a: { score: isNum(pa[0]) ? pa[0] : null, usable: isNum(pa[1]) ? pa[1] : 0 },
        b: { score: isNum(pb[0]) ? pb[0] : null, usable: isNum(pb[1]) ? pb[1] : 0 },
      };
    });
    return {
      labelA: stockA?.t || "Stock A",
      labelB: stockB?.t || "Stock B",
      axes,
      seriesA: buildSeriesGeometry(axes.map((x) => x.a.score)),
      seriesB: buildSeriesGeometry(axes.map((x) => x.b.score)),
    };
  }

  function renderDualRadarSvg(doc, model) {
    const svgEl = (tag, attrs, text) => {
      const node = doc.createElementNS(SVG_NS, tag);
      if (attrs) {
        for (const [k, v] of Object.entries(attrs)) {
          node.setAttribute(k, String(v));
        }
      }
      if (text !== undefined) node.textContent = text;
      return node;
    };

    const svg = svgEl("svg", {
      viewBox: `0 0 ${RADAR_W} ${RADAR_H}`,
      class: "cmp-radar-svg",
      role: "group",
      "aria-label": `Fundamental profile radar comparing ${model.labelA} and ${model.labelB} across 6 pillars`,
    });

    // Concentric rings (25, 50 dashed typical, 75, 100)
    [25, 50, 75, 100].forEach((lvl) => {
      const r = (lvl / 100) * RADAR_RADIUS;
      const pts = [];
      for (let i = 0; i < 6; i += 1) {
        const [x, y] = radarPoint(i, r);
        pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      }
      const isTyp = lvl === 50;
      const attrs = {
        points: pts.join(" "),
        fill: "none",
        stroke: isTyp ? COLOR_TYP : "var(--line, #233840)",
        "stroke-width": isTyp ? "1.3" : "1",
      };
      if (isTyp) attrs["stroke-dasharray"] = "4 3";
      svg.append(svgEl("polygon", attrs));
    });

    // Spokes
    for (let i = 0; i < 6; i += 1) {
      const [ox, oy] = radarPoint(i, RADAR_RADIUS);
      svg.append(
        svgEl("line", {
          x1: RADAR_CX.toFixed(1),
          y1: RADAR_CY.toFixed(1),
          x2: ox.toFixed(1),
          y2: oy.toFixed(1),
          stroke: "var(--line, #233840)",
          "stroke-width": "1",
        })
      );
    }

    const drawSeries = (series, color, fillOpacity, shape, seriesKey) => {
      const g = svgEl("g", { "data-radar-series": seriesKey });
      if (series.hasPolygon) {
        g.append(
          svgEl("polygon", {
            points: series.polygonPoints,
            fill: color,
            "fill-opacity": String(fillOpacity),
            stroke: "none",
          })
        );
      }
      series.edges.forEach(({ p1, p2, bridged }) => {
        const attrs = {
          x1: p1.x.toFixed(1),
          y1: p1.y.toFixed(1),
          x2: p2.x.toFixed(1),
          y2: p2.y.toFixed(1),
          stroke: color,
          "stroke-width": bridged ? "1.5" : "2",
          "stroke-linecap": "round",
        };
        if (bridged) {
          attrs["stroke-dasharray"] = "4 3";
          attrs["stroke-opacity"] = "0.55";
        }
        g.append(svgEl("line", attrs));
      });
      series.missing.forEach((m) => {
        const otherMissing = (seriesKey === "a" ? model.seriesB : model.seriesA).missing.some((x) => x.i === m.i);
        const radiusFrac = otherMissing ? (seriesKey === "a" ? 0.46 : 0.54) : 0.5;
        const [mx, my] = radarPoint(m.i, RADAR_RADIUS * radiusFrac);
        g.append(
          svgEl("circle", {
            cx: mx.toFixed(1),
            cy: my.toFixed(1),
            r: "3.4",
            fill: "var(--bg, #091318)",
            stroke: color,
            "stroke-width": "1.3",
            "stroke-dasharray": "2 1.5",
            "stroke-opacity": "0.85",
            "data-radar-missing": String(m.i),
            "data-radar-radius-frac": String(radiusFrac),
          })
        );
      });
      series.valid.forEach((p) => {
        if (shape === "diamond") {
          const d = 4.2;
          const pts = [
            `${p.x.toFixed(1)},${(p.y - d).toFixed(1)}`,
            `${(p.x + d).toFixed(1)},${p.y.toFixed(1)}`,
            `${p.x.toFixed(1)},${(p.y + d).toFixed(1)}`,
            `${(p.x - d).toFixed(1)},${p.y.toFixed(1)}`,
          ].join(" ");
          g.append(
            svgEl("polygon", {
              points: pts,
              fill: color,
              stroke: "var(--bg, #091318)",
              "stroke-width": "1.2",
            })
          );
        } else {
          g.append(
            svgEl("circle", {
              cx: p.x.toFixed(1),
              cy: p.y.toFixed(1),
              r: "4",
              fill: color,
              stroke: "var(--bg, #091318)",
              "stroke-width": "1.2",
            })
          );
        }
      });
      svg.append(g);
    };

    // Draw B first, then A on top for crisp readability
    drawSeries(model.seriesB, COLOR_B, 0.13, "diamond", "b");
    drawSeries(model.seriesA, COLOR_A, 0.17, "circle", "a");

    // Haloed "50" ring tick drawn AFTER polygons
    svg.append(
      svgEl(
        "text",
        {
          x: String(RADAR_CX + 6),
          y: String(RADAR_CY - RADAR_RADIUS * 0.5 + 4),
          fill: "var(--text-secondary, #b6c7cb)",
          "font-size": "10",
          "font-weight": "600",
          "paint-order": "stroke",
          stroke: "var(--chart-bg, #0c181e)",
          "stroke-width": "3",
          "font-family": "var(--font-mono)",
        },
        "50"
      )
    );

    if (model.seriesA.valid.length === 0 && model.seriesB.valid.length === 0) {
      svg.append(
        svgEl(
          "text",
          {
            x: String(RADAR_CX),
            y: String(RADAR_CY + 4),
            "text-anchor": "middle",
            fill: COLOR_TYP,
            "font-size": "11",
            "font-weight": "600",
          },
          "Insufficient data"
        )
      );
    }

    // Clickable axis labels
    model.axes.forEach((ax, i) => {
      const [lx, ly1, ly2, anchor] = RADAR_LABELS[i];
      const hitW = 104;
      const hitX = anchor === "middle" ? lx - hitW / 2 : anchor === "start" ? lx - 4 : lx - hitW + 4;
      const hitY = ly1 - 13;

      const aTxt = ax.a.score !== null ? String(Math.round(ax.a.score)) : "—";
      const bTxt = ax.b.score !== null ? String(Math.round(ax.b.score)) : "—";
      const aLong = ax.a.score !== null ? `${formatOrdinal(ax.a.score)} (${ax.a.usable}/${ax.total})` : `N/A (0/${ax.total})`;
      const bLong = ax.b.score !== null ? `${formatOrdinal(ax.b.score)} (${ax.b.usable}/${ax.total})` : `N/A (0/${ax.total})`;

      const link = svgEl("a", {
        href: `#cmp-pillar-${ax.id}`,
        class: "cmp-radar-axis",
        "data-radar-axis": ax.id,
      });
      link.append(svgEl("title", null, `${ax.label}: ${model.labelA} ${aLong} · ${model.labelB} ${bLong}`));
      link.append(
        svgEl("rect", {
          x: hitX.toFixed(1),
          y: hitY.toFixed(1),
          width: String(hitW),
          height: "36",
          rx: "2",
          fill: "transparent",
          "pointer-events": "all",
        })
      );
      link.append(
        svgEl(
          "text",
          {
            class: "cmp-radar-label",
            x: String(lx),
            y: String(ly1),
            "text-anchor": anchor,
            "font-size": "12",
            "font-weight": "600",
          },
          ax.label
        )
      );
      const scoreText = svgEl("text", {
        class: "cmp-radar-score",
        x: String(lx),
        y: String(ly2),
        "text-anchor": anchor,
        "font-size": "11",
        "font-weight": "600",
      });
      scoreText.append(svgEl("tspan", { fill: ax.a.score !== null ? COLOR_A : COLOR_TYP }, aTxt));
      scoreText.append(svgEl("tspan", { fill: COLOR_TYP }, " · "));
      scoreText.append(svgEl("tspan", { fill: ax.b.score !== null ? COLOR_B : COLOR_TYP }, bTxt));
      link.append(scoreText);
      svg.append(link);
    });

    return svg;
  }

  const EXCHANGE_SUFFIX_RE = /^([A-Z0-9-]+)\.[A-Z]{2,}$/;

  function indexByTicker(list, getter) {
    const exact = new Map();
    const alt = new Map();
    const baseMap = new Map();
    (list || []).forEach((item) => {
      const sym = getter(item);
      if (!sym) return;
      const k = normTicker(sym);
      exact.set(k, item);
      alt.set(altTicker(sym), item);
      const exMatch = k.match(EXCHANGE_SUFFIX_RE);
      if (exMatch && !baseMap.has(exMatch[1])) {
        baseMap.set(exMatch[1], item);
      }
    });
    return {
      get(sym) {
        const k = normTicker(sym);
        const a = altTicker(sym);
        const exMatch = k.match(EXCHANGE_SUFFIX_RE);
        return (
          exact.get(k) ||
          alt.get(a) ||
          baseMap.get(k) ||
          (exMatch ? exact.get(exMatch[1]) || alt.get(exMatch[1]) : null) ||
          null
        );
      },
    };
  }

  function buildSignalStore(rawMap) {
    const wrap = (key, listGetter, keyGetter) => {
      const entry = rawMap[key];
      if (!entry || !entry.ok || !entry.raw) {
        return { ok: false, raw: null, idx: { get: () => null } };
      }
      return {
        ok: true,
        raw: entry.raw,
        idx: indexByTicker(listGetter(entry.raw), keyGetter),
      };
    };
    return {
      valuation: wrap("valuation", (r) => r.companies, (x) => x.ticker),
      roicWacc: wrap("roicWacc", (r) => r.companies, (x) => x.ticker),
      relativePe: wrap("relativePe", (r) => r.companies, (x) => x.ticker),
      impliedEps: wrap("impliedEps", (r) => r.companies, (x) => x.ticker),
      momentum: wrap("momentum", (r) => r.tracked, (x) => x.ticker),
      oversold: wrap("oversold", (r) => r.byTicker, (x) => x.ticker),
      athRecovery: wrap("athRecovery", (r) => r.companies, (x) => x.ticker),
      cagrDd: wrap("cagrDd", (r) => r.companies, (x) => x.ticker),
      clenow: wrap("clenow", (r) => r.stocks, (x) => x.ticker),
      superinvestors: wrap("superinvestors", (r) => r.stocks, (x) => x.ticker),
    };
  }

  function evaluateSingleSignal(def, ticker, store) {
    const unavailable = (sub) => ({ value: "Unavailable", badge: "Data offline", tone: "muted", sub, covered: false, offline: true });
    const notCovered = (sub) => ({ value: "Not covered", badge: "No data", tone: "muted", sub, covered: false, offline: false });

    switch (def.id) {
      case "valuation": {
        if (!store.valuation.ok) return unavailable("Valuation JSON could not be loaded.");
        const val = store.valuation.idx.get(ticker);
        const ref = store.valuation.raw?.reference;
        if (!val) return notCovered("Outside valuation map universe.");
        // Privacy boundary (L010): strictly ignore any legacy `weight` property on `val`.
        const passFcf = isNum(ref?.fcfYield) && isNum(val.fcfYield) && val.fcfYield >= ref.fcfYield;
        const passPtbv = isNum(ref?.priceToBook) && isNum(val.priceToBook) && val.priceToBook <= ref.priceToBook;
        const both = passFcf && passPtbv;
        return {
          value: `${fmtRatioPct(val.fcfYield, false)} FCF`,
          badge: both ? "Meets both tests" : passFcf ? "High FCF yield" : passPtbv ? "Low P/TBV" : "Above ref. P/TBV",
          tone: both ? "pos" : passFcf || passPtbv ? "accent" : "muted",
          sub: `P/TBV ${fmtPe(val.priceToBook)} · vs 5Y med ${isNum(val.changeVsMedian) ? `${val.changeVsMedian > 0 ? "+" : ""}${(val.changeVsMedian * 100).toFixed(1)}pp` : "N/A"}`,
          covered: true,
          offline: false,
        };
      }
      case "roic": {
        if (!store.roicWacc.ok) return unavailable("ROIC/WACC JSON could not be loaded.");
        const roic = store.roicWacc.idx.get(ticker);
        if (!roic) return notCovered("Outside ROIC/ROE/WACC coverage.");
        const roicNm = !isNum(roic.roic) && (roic.roicStatus === "nonpositive_ic" || roic.roicStatus === "near_zero_ic");
        const roeNm = !isNum(roic.roe) && roic.roeStatus === "nonpositive_equity";
        const roicSub = roicNm
          ? `ROIC N/M (${roic.roicStatus === "nonpositive_ic" ? "neg. IC" : "near-zero IC"})`
          : `ROIC ${fmtRatioPct(roic.roic, false)}`;
        const roeSub = roeNm ? "ROE N/M (neg. equity)" : `ROE ${fmtRatioPct(roic.roe, false)}`;
        return {
          value: isNum(roic.spread) ? `${fmtRatioPct(roic.spread)} spread` : (roicNm ? "ROIC N/M" : fmtRatioPct(roic.roic, false)),
          badge: roic.aboveWacc === true
            ? "ROIC > WACC"
            : roic.aboveWacc === false
              ? "Below WACC"
              : roic.roicStatus === "nonpositive_ic"
                ? "Negative IC"
                : roic.roicStatus === "near_zero_ic"
                  ? "Near-zero IC"
                  : "Partial",
          tone: roic.aboveWacc === true ? "pos" : roic.aboveWacc === false ? "neg" : "muted",
          sub: `${roicSub} · WACC ${fmtRatioPct(roic.wacc, false)} · ${roeSub}`,
          covered: true,
          offline: false,
        };
      }
      case "relativePe": {
        if (!store.relativePe.ok) return unavailable("Relative P/E JSON could not be loaded.");
        const rpe = store.relativePe.idx.get(ticker);
        if (!rpe) return notCovered("Outside Relative P/E snapshot.");
        const garp = isNum(rpe.relativePe) && rpe.relativePe < 1 && isNum(rpe.epsGrowth5y) && rpe.epsGrowth5y >= 10;
        const cheaper = isNum(rpe.relativePe) && rpe.relativePe < 1;
        return {
          value: `${fmtNum(rpe.relativePe, 2)}× SPY`,
          badge: garp ? "GARP sweet spot" : cheaper ? "Below SPY P/E" : "Above SPY P/E",
          tone: garp ? "pos" : cheaper ? "accent" : "muted",
          sub: `P/E ${fmtPe(rpe.pe)} · 5Y EPS ${fmtPct(rpe.epsGrowth5y)} · PEG ${isNum(rpe.peg) ? fmtNum(rpe.peg, 2) : "N/A"}`,
          covered: true,
          offline: false,
        };
      }
      case "impliedEps": {
        if (!store.impliedEps.ok) return unavailable("Implied EPS JSON could not be loaded.");
        const ieg = store.impliedEps.idx.get(ticker);
        if (!ieg) return notCovered("Outside EPS expectations screen.");
        const h5 = ieg.horizons?.["5"];
        const gap = h5?.normalizedGap;
        const req = h5?.reqNormalized;
        const fav = isNum(gap) && gap < 0;
        return {
          value: isNum(gap) ? `${fmtRatioPct(gap)} gap` : "N/A",
          badge: isNum(gap) ? (fav ? "Favorable · 5Y" : "Demanding · 5Y") : "Incomplete",
          tone: isNum(gap) ? (fav ? "pos" : "neg") : "muted",
          sub: `5Y req ${fmtRatioPct(req, false)} vs bench ${fmtRatioPct(ieg.growthBenchmark, false)} · Norm P/E ${fmtPe(ieg.normalizedPe)}`,
          covered: true,
          offline: false,
        };
      }
      case "momentum": {
        if (!store.momentum.ok) return unavailable("Momentum JSON could not be loaded.");
        const mom = store.momentum.idx.get(ticker);
        if (!mom || !Array.isArray(mom.gaps)) return notCovered("Outside tracked momentum universe.");
        const score = mom.gaps.filter((g) => isNum(g) && g > 0).length;
        const labels = ["Strong negative", "Negative", "Positive", "Strong positive"];
        const tones = ["neg", "neg", "accent", "pos"];
        return {
          value: `${score} / 3`,
          badge: labels[score] || "Trend",
          tone: tones[score] || "muted",
          sub: `vs 100D ${fmtPct(mom.gaps[0])} · vs 200D ${fmtPct(mom.gaps[1])} · 100/200 ${fmtPct(mom.gaps[2])}`,
          covered: true,
          offline: false,
        };
      }
      case "oversold": {
        if (!store.oversold.ok) return unavailable("Oversold signals JSON could not be loaded.");
        const os = store.oversold.idx.get(ticker);
        if (!os) return notCovered("No CUSUM oversold trigger in snapshot.");
        const age = daysSinceIso(os.latestDate, store.oversold.raw?.asOf);
        const recent = age !== null && age <= 30;
        return {
          value: fmtIsoDate(os.latestDate),
          badge: recent ? `Recent · ${age}d ago` : `${os.signalCount} historical`,
          tone: recent ? "pos" : "muted",
          sub: `${os.signalCount} triggers · 5Y EUR ${fmtRatioPct(os.cagr5yEur)}${isNum(os.eloRank) ? ` · Elo #${os.eloRank}` : ""}`,
          covered: true,
          offline: false,
        };
      }
      case "drawdown": {
        if (!store.cagrDd.ok) return unavailable("Drawdown JSON could not be loaded.");
        const cd = store.cagrDd.idx.get(ticker);
        const vti = store.cagrDd.raw?.benchmark;
        if (!cd || !isNum(cd.invquantDd)) return notCovered("Outside historical drawdown screen.");
        const q = cd.invquantDd;
        return {
          value: `${fmtNum(q, 1)} / 100`,
          badge: q < 25 ? "Deep drawdown" : q < 50 ? "Moderate pullback" : q <= 80 ? "Mild pullback" : "Near high",
          tone: q < 25 ? "pos" : q < 50 ? "accent" : q <= 80 ? "muted" : "neg",
          sub: `Deeper than ${(100 - q).toFixed(0)}% of own history · VTI ${fmtNum(vti?.invquantDd, 1)}`,
          covered: true,
          offline: false,
        };
      }
      case "ath": {
        if (!store.athRecovery.ok) return unavailable("ATH recovery JSON could not be loaded.");
        const ath = store.athRecovery.idx.get(ticker);
        if (!ath || !isNum(ath.returnToAth)) return notCovered("Outside ATH recovery snapshot.");
        const r = ath.returnToAth;
        return {
          value: `${fmtRatioPct(r)} to ATH`,
          badge: r > 0.25 ? "Deep climb" : r >= 0.05 ? "Moderate climb" : "Near ATH",
          tone: r > 0.25 ? "pos" : r >= 0.05 ? "accent" : "muted",
          sub: `DD ${fmtRatioPct(ath.currentDrawdown, false)} · ${isNum(ath.currentTuwDays) ? `${ath.currentTuwDays}d underwater` : "TUW N/A"}`,
          covered: true,
          offline: false,
        };
      }
      case "cagrVti": {
        if (!store.cagrDd.ok) return unavailable("CAGR/VTI JSON could not be loaded.");
        const cd = store.cagrDd.idx.get(ticker);
        if (!cd) return notCovered("Outside CAGR/VTI comparison.");
        const ranked = isNum(cd.compositeRank);
        return {
          value: ranked ? `Composite #${cd.compositeRank}` : `${fmtPct(cd.cagrAvg, false)} avg`,
          badge: ranked ? `${cd.presenceCount}/3 horizons · ${fmtNum(cd.compositeScore, 1)}` : "Outside VTI zone",
          tone: cd.presenceCount === 3 ? "pos" : cd.presenceCount === 2 ? "accent" : "muted",
          sub: `Avg ${fmtPct(cd.cagrAvg, false)} · 5Y ${fmtPct(cd.cagr5y, false)} · 2Y ${fmtPct(cd.cagr2y, false)}`,
          covered: true,
          offline: false,
        };
      }
      case "clenow": {
        if (!store.clenow.ok) return unavailable("Clenow momentum JSON could not be loaded.");
        const cl = store.clenow.idx.get(ticker);
        if (!cl) return notCovered("Outside Clenow 12–1 equity universe.");
        const total = isNum(store.clenow.raw?.counts?.total) ? store.clenow.raw.counts.total : (store.clenow.raw?.stocks?.length || null);
        const targetN = isNum(store.clenow.raw?.params?.targetN) ? store.clenow.raw.params.targetN : 12;
        const isBuy = cl.zone === "BUY_TOP_N";
        const isHold = cl.zone === "HOLD_BUFFER";
        return {
          value: `#${cl.rank}${total ? ` / ${total}` : ""}`,
          badge: isBuy ? `Buy Top ${targetN}` : isHold ? "Hold buffer" : "Below buffer",
          tone: isBuy ? "pos" : isHold ? "accent" : "muted",
          sub: `Score ${fmtNum(cl.clenowScore, 2)} · R² ${fmtNum(cl.rSquared, 2)} · 12–1M ${fmtPct(cl.mom12_1Pct)}`,
          covered: true,
          offline: false,
        };
      }
      case "superinvestors": {
        if (!store.superinvestors.ok) return unavailable("Superinvestors JSON could not be loaded.");
        const si = store.superinvestors.idx.get(ticker);
        if (!si) return notCovered("Outside Top-50 13F consensus.");
        const invCount = isNum(store.superinvestors.raw?.investorCount) ? store.superinvestors.raw.investorCount : null;
        let badge = `Breadth #${si.countRank}`;
        let tone = "accent";
        if (si.inAllThreeTop15) {
          badge = "Top 15 in all 3";
          tone = "pos";
        } else if ((isNum(si.countRank) && si.countRank <= 15) || (isNum(si.topPositionRank) && si.topPositionRank <= 15)) {
          badge = "Top 15 consensus";
          tone = "pos";
        } else if (isNum(si.numFirstPositions) && si.numFirstPositions > 0) {
          badge = `#1 bet ×${si.numFirstPositions}`;
        }
        return {
          value: `${si.count}${invCount ? ` / ${invCount}` : ""} funds`,
          badge,
          tone,
          sub: `Breadth #${si.countRank} · Conviction #${si.topPositionRank} · Value #${si.portfolioValueRank}`,
          covered: true,
          offline: false,
        };
      }
      default:
        return notCovered("Unknown signal.");
    }
  }

  const SIGNAL_DEFS = [
    { id: "valuation", label: "Valuation map", href: "/#chart-portfolio_company_valuation_map_yahoo_ttm" },
    { id: "roic", label: "Profitability (ROIC vs. WACC)", href: "/#chart-portfolio_company_roic_roe_wacc_dashboard" },
    { id: "relativePe", label: "Relative P/E vs. SPY", href: "/#chart-relative_pe_analysis" },
    { id: "impliedEps", label: "Earnings expectations (5Y)", href: "/#earnings-opportunities" },
    { id: "momentum", label: "Price momentum (100/200 MA)", href: "/#chart-stock_momentum_dashboard" },
    { id: "oversold", label: "CUSUM oversold triggers", href: "/#chart-potential_buying_signals" },
    { id: "drawdown", label: "Historical drawdown context", href: "/#chart-inverse_quantile_dd" },
    { id: "ath", label: "Climb to All-Time High", href: "/#chart-return_required_for_all_time_high" },
    { id: "cagrVti", label: "Return vs. VTI & Composite", href: "/#chart-composite_indicator_analysis" },
    { id: "clenow", label: "Power Law (Clenow 12–1)", href: "/power_law#clenow_momentum" },
    { id: "superinvestors", label: "Superinvestors (13F)", href: "/superinvestors" },
  ];

  function safeScorecardUrl(url, sym) {
    if (
      typeof url === "string" &&
      (/^\/?stocks\/[A-Z0-9._-]+(?:\.html)?$/.test(url) ||
        /^\/?stock-details(?:\.html)?\?symbol=[A-Z0-9._:-]+$/.test(url))
    ) {
      return `/${url.replace(/^\/+/, "").replace(/\.html(?=$|[?#])/, "")}`;
    }
    return `/stock-details?symbol=${encodeURIComponent(sym)}`;
  }

  function evaluateRiskSignals(tickerA, tickerB, store) {
    const both = [];
    const partial = [];
    const uncovered = [];
    let coveredBoth = 0;
    let coveredEither = 0;

    SIGNAL_DEFS.forEach((def) => {
      const a = evaluateSingleSignal(def, tickerA, store);
      const b = evaluateSingleSignal(def, tickerB, store);
      const offline = a.offline || b.offline;
      let coverage = "none";
      if (a.covered && b.covered) {
        coverage = "both";
        coveredBoth += 1;
        coveredEither += 1;
      } else if (a.covered) {
        coverage = "a-only";
        coveredEither += 1;
      } else if (b.covered) {
        coverage = "b-only";
        coveredEither += 1;
      }

      const row = {
        id: def.id,
        label: def.label,
        href: def.href,
        a,
        b,
        coverage,
        offline,
      };
      if (coverage === "both") both.push(row);
      else if (coverage !== "none" || offline) partial.push(row);
      else uncovered.push(row);
    });

    return {
      rows: [...both, ...partial],
      uncovered,
      coveredBoth,
      coveredEither,
      total: TOTAL_SIGNALS,
    };
  }

  function clampZero(v, dec = 1) {
    if (!isNum(v)) return 0;
    return Math.abs(v) < 0.5 * Math.pow(10, -dec) ? 0 : v;
  }

  function fmtSignedPct(v, dec = 1) {
    if (!isNum(v)) return "—";
    const c = clampZero(v, dec);
    if (c === 0) return `${(0).toFixed(dec)}%`;
    return `${c > 0 ? "+" : "−"}${Math.abs(c).toFixed(dec)}%`;
  }

  function fmtSignedPp(v, dec = 1) {
    if (!isNum(v)) return "—";
    const c = clampZero(v, dec);
    if (c === 0) return `${(0).toFixed(dec)} pp`;
    return `${c > 0 ? "+" : "−"}${Math.abs(c).toFixed(dec)} pp`;
  }

  function fmtOddsPct(v) {
    if (!isNum(v)) return "—";
    const c = Math.max(0, Math.min(100, clampZero(v, 1)));
    return `${c.toFixed(1)}%`;
  }

  function fmtRevB(v) {
    if (!isNum(v) || v <= 0) return "";
    if (v >= 100) return `$${v.toFixed(0)}B`;
    if (v >= 1) return `$${v.toFixed(1)}B`;
    return `$${Math.round(v * 1000)}M`;
  }

  function fmtUnsignedPct(v, dec = 1) {
    if (!isNum(v)) return "—";
    const c = clampZero(v, dec);
    if (c === 0) return `${(0).toFixed(dec)}%`;
    return `${c < 0 ? "−" : ""}${Math.abs(c).toFixed(dec)}%`;
  }

  function computeSignedDiff(valA, valB, unit, direction, band = 0.15) {
    if (!isNum(valA) || !isNum(valB)) {
      return { text: "—", edge: "na" };
    }
    const rA = clampZero(Math.round(valA * 10) / 10, 1);
    const rB = clampZero(Math.round(valB * 10) / 10, 1);
    const diff = clampZero(rA - rB, 1);
    const text = unit === "pe"
      ? (diff === 0 ? "0.0×" : `${diff > 0 ? "+" : "−"}${Math.abs(diff).toFixed(1)}×`)
      : fmtSignedPp(diff, 1);
    if (rA === rB || diff === 0 || direction === "neutral") {
      return { text, edge: "similar" };
    }
    const maxMag = Math.max(Math.abs(rA), Math.abs(rB));
    if (maxMag > 0 && Math.abs(diff) <= maxMag * band) {
      return { text, edge: "similar" };
    }
    return { text, edge: (rA > rB) === (direction === "higher") ? "a" : "b" };
  }

  function expDefaultAssumptions() {
    return { horizon: "10y", targetReturn: 10, exitMode: "med25", customExitPe: 20 };
  }

  function readExpAssumptions() {
    const def = expDefaultAssumptions();
    try {
      if (typeof localStorage === "undefined") return def;
      const raw = localStorage.getItem(EXP_STORAGE_KEY);
      if (!raw) return def;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== "object") return def;
      const horizon = EXP_HORIZONS.includes(obj.horizon) ? obj.horizon : def.horizon;
      const rNum = Number(obj.targetReturn);
      const targetReturn = Number.isFinite(rNum) && rNum >= 6 && rNum <= 20
        ? Math.round(rNum * 2) / 2
        : def.targetReturn;
      const exitMode = EXP_EXIT_MODES.includes(obj.exitMode) ? obj.exitMode : def.exitMode;
      const ceNum = Number(obj.customExitPe);
      const customExitPe = Number.isFinite(ceNum) && ceNum >= 8 && ceNum <= 40
        ? Math.round(ceNum)
        : def.customExitPe;
      return { horizon, targetReturn, exitMode, customExitPe };
    } catch {
      return def;
    }
  }

  function writeExpAssumptions(a) {
    try {
      if (typeof localStorage === "undefined" || !a) return;
      const rRaw = Number(a.targetReturn);
      const ceRaw = Number(a.customExitPe);
      const payload = {
        horizon: EXP_HORIZONS.includes(a.horizon) ? a.horizon : "10y",
        targetReturn: Number.isFinite(rRaw) ? Math.min(20, Math.max(6, Math.round(rRaw * 2) / 2)) : 10,
        exitMode: EXP_EXIT_MODES.includes(a.exitMode) ? a.exitMode : "med25",
        customExitPe: Number.isFinite(ceRaw) ? Math.min(40, Math.max(8, Math.round(ceRaw))) : 20,
      };
      localStorage.setItem(EXP_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
  }

  function isCustomExpAssumptions(a) {
    return Boolean(a) && (a.horizon !== "10y" || a.targetReturn !== 10 || a.exitMode !== "med25");
  }

  function expExitModeLabel(exitMode, customExitPe) {
    if (exitMode === "mkt20") return "Market 20×";
    if (exitMode === "cons15") return "Conservative 15×";
    if (exitMode === "current") return "No Rerating";
    if (exitMode === "custom") return `Custom ${Math.round(Number(customExitPe) || 20)}×`;
    return "Own 10Y Med ≤25×";
  }

  function raBadgeClass(arch) {
    if (arch === "Pure Compounder") return "ra-badge--pure";
    if (arch === "Derated Grower") return "ra-badge--derated";
    if (arch === "Multiple-Driven") return "ra-badge--mult";
    if (arch === "Share Cannibal") return "ra-badge--cannibal";
    if (arch === "Earnings Drag") return "ra-badge--drag";
    return "ra-badge--mixed";
  }

  function expBadgeClass(regime) {
    if (regime === "Low-Bar Quality") return "exp-badge--lowbar";
    if (regime === "Reasonable Bar") return "exp-badge--ok";
    if (regime === "Priced for Perfection") return "exp-badge--perf";
    if (regime === "High Bar") return "exp-badge--high";
    return "exp-badge--mod";
  }

  function expShortRegime(regime) {
    if (regime === "Priced for Perfection") return "Perfection";
    if (regime === "Low-Bar Quality") return "Low-Bar";
    if (regime === "Reasonable Bar") return "Reasonable";
    if (regime === "High Bar") return "High Bar";
    return "Moderate";
  }

  function computeWaterfallModel(d) {
    let cursor = 0;
    const rev = isNum(d.rev) ? d.rev : 0;
    const mgn = isNum(d.mgn) ? d.mgn : 0;
    const shr = isNum(d.shr) ? d.shr : 0;
    const div = isNum(d.div) ? d.div : 0;
    const pe = isNum(d.pe) ? d.pe : 0;
    const fund = isNum(d.fund) ? d.fund : (rev + mgn + shr + div);
    const tsr = isNum(d.tsr) ? d.tsr : (fund + pe);
    const steps = [];
    const pushDelta = (label, val, posColor, negColor) => {
      const start = cursor;
      const end = cursor + val;
      cursor = end;
      steps.push({ label, val, lo: Math.min(start, end), hi: Math.max(start, end), end, color: val >= 0 ? posColor : negColor, isTotal: false });
    };
    pushDelta("Sales", rev, "var(--good-strong, #2ed3b7)", "var(--bad-strong, #e26d6d)");
    pushDelta("Margin", mgn, "var(--good-strong, #2ed3b7)", "var(--bad-strong, #e26d6d)");
    pushDelta(shr >= 0 ? "Buybacks" : "Dilution", shr, "var(--good-strong, #2ed3b7)", "var(--bad-strong, #e26d6d)");
    pushDelta("Div", div, "var(--warn-strong, #eab308)", "var(--warn-strong, #eab308)");
    pushDelta("P/E Δ", pe, "var(--purple-strong, #a78bfa)", "var(--orange, #fb923c)");
    steps.push({ label: "Total", val: tsr, lo: Math.min(0, tsr), hi: Math.max(0, tsr), end: tsr, color: tsr >= 0 ? "var(--good, #5eead4)" : "var(--bad-strong, #f87171)", isTotal: true });

    let yMin = 0;
    let yMax = 0;
    steps.forEach((s) => {
      if (s.lo < yMin) yMin = s.lo;
      if (s.hi > yMax) yMax = s.hi;
    });
    return { steps, yMin, yMax };
  }

  function evaluateReturnAnatomy(tickerA, tickerB, raPayload, hKey) {
    if (!raPayload || !Array.isArray(raPayload.stocks)) {
      return { ok: false, hKey, a: null, b: null, scale: null };
    }
    const idx = indexByTicker(raPayload.stocks, (x) => x.t || x.sym);
    const stA = idx.get(tickerA);
    const stB = idx.get(tickerB);
    const dA = stA && stA.h && stA.h[hKey] ? stA.h[hKey] : null;
    const dB = stB && stB.h && stB.h[hKey] ? stB.h[hKey] : null;
    const mA = dA ? computeWaterfallModel(dA) : null;
    const mB = dB ? computeWaterfallModel(dB) : null;

    let yMin = 0;
    let yMax = 0;
    [mA, mB].forEach((m) => {
      if (!m) return;
      if (m.yMin < yMin) yMin = m.yMin;
      if (m.yMax > yMax) yMax = m.yMax;
    });
    const span = Math.max(yMax - yMin, 10);
    const pad = span * 0.2;
    const scale = {
      yMin: yMin < 0 ? yMin - pad : Math.min(0, yMin - span * 0.04),
      yMax: yMax > 0 ? yMax + pad : Math.max(4, yMax + span * 0.14),
    };
    return {
      ok: true,
      hKey,
      a: dA ? { stock: stA, d: dA, model: mA } : null,
      b: dB ? { stock: stB, d: dB, model: mB } : null,
      scale,
    };
  }

  function buildCompareWaterfallSvg(doc, model, scale, ticker) {
    const svgEl = (tag, attrs, text) => {
      const node = doc.createElementNS(SVG_NS, tag);
      if (attrs) {
        for (const [k, v] of Object.entries(attrs)) {
          if (v !== null && v !== undefined) node.setAttribute(k, String(v));
        }
      }
      if (text !== undefined && text !== null) node.textContent = String(text);
      return node;
    };
    const width = 520;
    const height = 202;
    const ml = 38;
    const mr = 12;
    const mt = 24;
    const mb = 34;
    const plotW = width - ml - mr;
    const plotH = height - mt - mb;
    const span = Math.max(1e-6, scale.yMax - scale.yMin);
    const yToPx = (v) => mt + plotH - ((v - scale.yMin) / span) * plotH;

    const svg = svgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      width: "100%",
      class: "cmp-mini-svg",
      role: "img",
      "aria-label": `${ticker} 5-driver Return Anatomy waterfall`,
    });

    const zeroY = yToPx(0);
    svg.append(svgEl("line", { x1: ml, x2: width - mr, y1: zeroY.toFixed(1), y2: zeroY.toFixed(1), stroke: "var(--chart-axis, #597984)", "stroke-width": "1.1" }));
    const step = span <= 22 ? 5 : span <= 48 ? 10 : span <= 95 ? 20 : 25;
    for (let gv = Math.ceil(scale.yMin / step) * step; gv <= Math.floor(scale.yMax / step) * step; gv += step) {
      if (gv === 0) continue;
      const py = yToPx(gv);
      svg.append(
        svgEl("line", { x1: ml, x2: width - mr, y1: py.toFixed(1), y2: py.toFixed(1), stroke: "var(--chart-grid, #1d323b)", "stroke-width": "0.9", "stroke-dasharray": "2,3" }),
        svgEl("text", { x: ml - 5, y: (py + 3).toFixed(1), fill: "var(--chart-muted, #68828b)", "font-size": "8.5", "font-family": "JetBrains Mono, ui-monospace, monospace", "text-anchor": "end" }, `${gv}%`)
      );
    }

    const slotW = plotW / model.steps.length;
    const barW = Math.min(48, slotW * 0.62);
    const dividerX = ml + 4 * slotW;
    svg.append(svgEl("line", { x1: dividerX.toFixed(1), x2: dividerX.toFixed(1), y1: mt, y2: height - mb, stroke: "var(--text-muted, #8aa4ad)", "stroke-width": "1", "stroke-dasharray": "3,3", opacity: "0.5" }));

    for (let i = 0; i < model.steps.length - 1; i += 1) {
      if (model.steps[i + 1].isTotal) continue;
      const x1 = ml + i * slotW + (slotW + barW) / 2;
      const x2 = ml + (i + 1) * slotW + (slotW - barW) / 2;
      const cy = yToPx(model.steps[i].end);
      svg.append(svgEl("line", { x1: x1.toFixed(1), x2: x2.toFixed(1), y1: cy.toFixed(1), y2: cy.toFixed(1), stroke: "var(--chart-axis, #48646e)", "stroke-width": "0.9", "stroke-dasharray": "2,2" }));
    }

    model.steps.forEach((s, i) => {
      const cx = ml + i * slotW + slotW / 2;
      const yHi = yToPx(s.hi);
      const yLo = yToPx(s.lo);
      const bh = Math.max(2, yLo - yHi);
      const lblY = s.val >= 0 ? Math.max(12, yHi - 4) : (yLo + 12 > height - mb ? Math.max(12, yHi - 4) : yLo + 12);
      const g = svgEl("g");
      g.append(
        svgEl("title", null, `${s.label}: ${fmtSignedPp(s.val, 2)}/yr`),
        svgEl("rect", { x: (cx - barW / 2).toFixed(1), y: yHi.toFixed(1), width: barW.toFixed(1), height: bh.toFixed(1), rx: "2", fill: s.color, opacity: s.isTotal ? "0.95" : "0.88" }),
        svgEl("text", { x: cx.toFixed(1), y: lblY.toFixed(1), fill: s.isTotal ? "var(--text, #edf4f2)" : s.color, "font-size": "9", "font-weight": s.isTotal ? "700" : "600", "font-family": "JetBrains Mono, ui-monospace, monospace", "text-anchor": "middle" }, fmtSignedPct(s.val, 1)),
        svgEl("text", { x: cx.toFixed(1), y: (height - mb + 15).toFixed(1), fill: s.isTotal ? "var(--text, #edf4f2)" : "var(--text-muted, #95adb5)", "font-size": "9.2", "font-weight": s.isTotal ? "600" : "500", "font-family": "Space Grotesk, system-ui, sans-serif", "text-anchor": "middle" }, s.label)
      );
      svg.append(g);
    });
    return svg;
  }

  function lookupCompareBaseRate(dist, gImpPct) {
    if (!dist || !Array.isArray(dist.surv) || !dist.surv.length) return 0;
    const sMin = isNum(dist.survMin) ? dist.survMin : -30;
    const sMax = isNum(dist.survMax) ? dist.survMax : 50;
    const sStep = isNum(dist.survStep) ? dist.survStep : 1;
    if (gImpPct <= sMin) return clampZero(Math.round(dist.surv[0] * 10) / 10, 1);
    if (gImpPct >= sMax) return clampZero(Math.round(dist.surv[dist.surv.length - 1] * 10) / 10, 1);
    const pos = (gImpPct - sMin) / sStep;
    const lo = Math.floor(pos);
    const hi = Math.min(dist.surv.length - 1, lo + 1);
    const frac = pos - lo;
    const val = dist.surv[lo] + frac * (dist.surv[hi] - dist.surv[lo]);
    return clampZero(Math.round(Math.max(0, Math.min(100, val)) * 10) / 10, 1);
  }

  function computeCompareExpectation(stock, baseRates, hKey, assumptions) {
    const a = assumptions || expDefaultAssumptions();
    const t = hKey === "5y" ? 5 : 10;
    const exactPe = isNum(stock.price) && isNum(stock.eps) && stock.eps > 0 ? stock.price / stock.eps : stock.pe;

    let exitPe;
    if (a.exitMode === "mkt20") exitPe = 20.0;
    else if (a.exitMode === "cons15") exitPe = 15.0;
    else if (a.exitMode === "current") exitPe = exactPe;
    else if (a.exitMode === "custom") {
      const n = Number(a.customExitPe);
      exitPe = Number.isFinite(n) && n >= 4 && n <= 80 ? Math.round(n * 10) / 10 : 20.0;
    } else if (isNum(stock.defExitPe) && stock.defExitPe > 0) exitPe = stock.defExitPe;
    else if (isNum(stock.medPe) && stock.medPe > 0) exitPe = Math.min(25, Math.max(8, stock.medPe));
    else exitPe = 20.0;

    const r = Number(a.targetReturn) / 100;
    const y = Math.max(0, Math.min(10, Number(stock.divYld) || 0)) / 100;
    const ratio = Math.max(0.01, exactPe / exitPe);
    const rawImp = (((1 + r) / (1 + y)) * Math.pow(ratio, 1 / t) - 1) * 100;
    const imp = clampZero(Math.round(rawImp * 10) / 10, 1);
    const peDrag = clampZero(Math.round((Math.pow(1 / ratio, 1 / t) - 1) * 100 * 10) / 10, 1);

    const dist = baseRates && baseRates[hKey] && baseRates[hKey][stock.tier];
    const odds = lookupCompareBaseRate(dist, rawImp);
    const tags = [];
    if (odds >= 50 && isNum(stock.roic) && stock.roic >= 15) tags.push("lowbar");
    if (odds <= 10) tags.push("perfection");
    if (isNum(stock.hist5) && rawImp <= stock.hist5 - 5 && odds >= 40) tags.push("discount");
    if (isNum(stock.medPe) && stock.pe >= 1.4 * stock.medPe) tags.push("reversion");

    let regime = "Moderate Bar";
    if (odds <= 10) regime = "Priced for Perfection";
    else if (odds < 25) regime = "High Bar";
    else if (tags.includes("lowbar")) regime = "Low-Bar Quality";
    else if (odds >= 50) regime = "Reasonable Bar";

    return { stock, dist, exitPe, rawImp, imp, peDrag, odds, tags, regime };
  }

  function buildCompareBaseRateSvg(doc, dist, d, ticker, hKey, tierLabel, hist5) {
    const svgEl = (tag, attrs, text) => {
      const node = doc.createElementNS(SVG_NS, tag);
      if (attrs) {
        for (const [k, v] of Object.entries(attrs)) {
          if (v !== null && v !== undefined) node.setAttribute(k, String(v));
        }
      }
      if (text !== undefined && text !== null) node.textContent = String(text);
      return node;
    };
    const width = 520;
    const height = 196;
    const ml = 30;
    const mr = 14;
    const mt = 48;
    const mb = 28;
    const plotW = width - ml - mr;
    const plotH = height - mt - mb;

    const svg = svgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      width: "100%",
      class: "cmp-mini-svg cmp-exp-svg",
      role: "img",
      "aria-label": `${ticker} ${hKey.toUpperCase()} implied EPS growth vs ${tierLabel} historical base rates`,
    });

    const edges = dist && Array.isArray(dist.histEdges) ? dist.histEdges : [-25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30, 35, 40];
    const bins = dist && Array.isArray(dist.hist) ? dist.hist : [];
    const xMin = edges[0] - 5;
    const xMax = edges[edges.length - 1] + 5;
    const maxPct = Math.max(10, ...bins.map((v) => (isNum(v) ? v : 0)));
    const yMax = Math.ceil(maxPct / 5) * 5;
    const xToPx = (v) => ml + ((Math.max(xMin, Math.min(xMax, v)) - xMin) / (xMax - xMin)) * plotW;
    const yToPx = (v) => mt + plotH - (v / yMax) * plotH;

    const tailColor = d.odds <= 10 ? "var(--bad-strong, #f87171)" : d.odds < 25 ? "var(--orange, #fb923c)" : "var(--good-strong, #2ed3b7)";
    const needleColor = d.odds <= 10 ? "var(--bad, #fb7185)" : d.odds < 25 ? "var(--warn-strong, #fbbf24)" : "var(--good, #5eead4)";

    svg.append(svgEl("line", { x1: ml, x2: width - mr, y1: (mt + plotH).toFixed(1), y2: (mt + plotH).toFixed(1), stroke: "var(--chart-axis, #597984)", "stroke-width": "1" }));

    for (let i = 0; i <= edges.length; i += 1) {
      const bLo = i === 0 ? xMin : edges[i - 1];
      const bHi = i === edges.length ? xMax : edges[i];
      const pct = isNum(bins[i]) ? bins[i] : 0;
      const x0 = xToPx(bLo) + 1.2;
      const x1 = xToPx(bHi) - 1.2;
      const y0 = yToPx(pct);
      const bh = Math.max(0, mt + plotH - y0);
      if (bh > 0) {
        svg.append(svgEl("rect", { x: x0.toFixed(1), y: y0.toFixed(1), width: Math.max(2, x1 - x0).toFixed(1), height: bh.toFixed(1), rx: "2", fill: bHi > d.imp ? tailColor : "var(--line, #233942)", opacity: bHi > d.imp ? "0.84" : "0.85" }));
      }
    }

    for (let xv = -20; xv <= 40; xv += 20) {
      svg.append(svgEl("text", { x: xToPx(xv).toFixed(1), y: (height - 8).toFixed(1), fill: "var(--text-muted, #8aa4ad)", "font-size": "9", "font-family": "JetBrains Mono, ui-monospace, monospace", "text-anchor": "middle" }, xv === 0 ? "0%" : `${xv > 0 ? "+" : "−"}${Math.abs(xv)}%`));
    }

    if (dist && isNum(dist.median)) {
      const mx = xToPx(dist.median);
      const medG = svgEl("g", { class: "cmp-exp-median" });
      medG.append(
        svgEl("title", null, `Tier median EPS CAGR: ${fmtSignedPct(dist.median, 1)}/yr`),
        svgEl("line", { x1: mx.toFixed(1), x2: mx.toFixed(1), y1: mt, y2: (mt + plotH).toFixed(1), stroke: "var(--text-muted, #95adb5)", "stroke-width": "1", "stroke-dasharray": "3,3" })
      );
      svg.append(medG);
    }

    if (isNum(hist5)) {
      const hx = xToPx(hist5);
      const hAlignRight = hx > width - 85;
      const hAlignLeft = hx < ml + 60;
      const hGroup = svgEl("g", { class: "cmp-exp-hist5" });
      hGroup.append(
        svgEl("title", null, `Own trailing 5Y EPS CAGR: ${fmtSignedPct(hist5, 1)}/yr`),
        svgEl("line", { x1: hx.toFixed(1), x2: hx.toFixed(1), y1: mt, y2: (mt + plotH).toFixed(1), stroke: "var(--purple-strong, #a78bfa)", "stroke-width": "1.6", "stroke-dasharray": "3,3" }),
        svgEl("circle", { cx: hx.toFixed(1), cy: mt, r: "3", fill: "var(--purple-strong, #a78bfa)" }),
        svgEl("text", { x: (hAlignRight ? hx - 4 : hAlignLeft ? hx + 4 : hx).toFixed(1), y: (mt - 11).toFixed(1), fill: "var(--purple-strong, #a78bfa)", "font-size": "9.5", "font-weight": "600", "font-family": "JetBrains Mono, ui-monospace, monospace", "text-anchor": hAlignRight ? "end" : hAlignLeft ? "start" : "middle" }, `5Y ${fmtSignedPct(hist5, 1)}`)
      );
      svg.append(hGroup);
    }

    const nx = xToPx(d.imp);
    const alignRight = nx > width - 140;
    const alignLeft = nx < ml + 95;
    svg.append(
      svgEl("line", { x1: nx.toFixed(1), x2: nx.toFixed(1), y1: mt, y2: (mt + plotH).toFixed(1), stroke: needleColor, "stroke-width": "2.2" }),
      svgEl("circle", { cx: nx.toFixed(1), cy: mt, r: "3.5", fill: needleColor }),
      svgEl("text", { x: (alignRight ? nx - 4 : alignLeft ? nx + 4 : nx).toFixed(1), y: (mt - 28).toFixed(1), fill: needleColor, "font-size": "9.8", "font-weight": "700", "font-family": "JetBrains Mono, ui-monospace, monospace", "text-anchor": alignRight ? "end" : alignLeft ? "start" : "middle" }, `Implied ${fmtSignedPct(d.imp, 1)}/yr · ${fmtOddsPct(d.odds)} odds`)
    );
    return svg;
  }

  function buildCompareMarkdown(stockA, stockB, pillarsMeta, metricsMeta, signalEval, band = 0.15, raEval = null, expEval = null) {
    const lines = [
      `## ${stockA.t} vs ${stockB.t}`,
      `- **${stockA.t}:** ${stockA.n || stockA.sym}${stockA.s ? ` · ${stockA.s}` : ""}${isNum(stockA.fy) ? ` · FY${stockA.fy}` : ""}`,
      `- **${stockB.t}:** ${stockB.n || stockB.sym}${stockB.s ? ` · ${stockB.s}` : ""}${isNum(stockB.fy) ? ` · FY${stockB.fy}` : ""}`,
      "",
      "### Fundamental Profile Radar (Directional Percentiles)",
      `| Pillar | ${stockA.t} | ${stockB.t} | Gap (A−B) |`,
      "| --- | ---: | ---: | ---: |",
    ];
    (pillarsMeta || []).forEach((p, idx) => {
      const pa = stockA.p?.[idx]?.[0];
      const pb = stockB.p?.[idx]?.[0];
      const aStr = isNum(pa) ? formatOrdinal(pa) : "N/A";
      const bStr = isNum(pb) ? formatOrdinal(pb) : "N/A";
      const gap = isNum(pa) && isNum(pb) ? `${pa - pb > 0 ? "+" : ""}${pa - pb} pp` : "—";
      lines.push(`| ${p.label} | ${aStr} | ${bStr} | ${gap} |`);
    });

    if (raEval && (raEval.a || raEval.b)) {
      const hLbl = RA_HORIZON_LABELS[raEval.hKey] || raEval.hKey.toUpperCase();
      lines.push("", `### Return Anatomy (${hLbl} TSR Drivers)`);
      lines.push(`| Driver | ${stockA.t} | ${stockB.t} |`);
      lines.push("| --- | ---: | ---: |");
      const raRow = (lbl, fn) => lines.push(`| ${lbl} | ${raEval.a ? fn(raEval.a.d) : "—"} | ${raEval.b ? fn(raEval.b.d) : "—"} |`);
      raRow("Total Return CAGR", (d) => `${fmtSignedPct(d.tsr, 1)}/yr`);
      raRow("Revenue Growth", (d) => fmtSignedPp(d.rev, 1));
      raRow("Net Margin Change", (d) => fmtSignedPp(d.mgn, 1));
      raRow("Buybacks / Dilution", (d) => fmtSignedPp(d.shr, 1));
      raRow("Reinvested Dividends", (d) => fmtSignedPp(d.div, 1));
      raRow("Fundamentals Subtotal", (d) => `${fmtSignedPct(d.fund, 1)}/yr`);
      raRow("P/E Multiple Shift", (d) => fmtSignedPp(d.pe, 1));
      raRow("P/E Span", (d) => `${fmtPe(d.pe0)} → ${fmtPe(d.pe1)}`);
      raRow("Archetype", (d) => d.arch || "—");
    }

    if (expEval && (expEval.a || expEval.b)) {
      const hLbl = EXP_HORIZON_LABELS[expEval.hKey] || expEval.hKey.toUpperCase();
      const aLbl = expEval.assumptions
        ? ` · ${expEval.assumptions.targetReturn.toFixed(1)}%/yr · ${expExitModeLabel(expEval.assumptions.exitMode, expEval.assumptions.customExitPe)}`
        : "";
      lines.push("", `### Market Expectations (${hLbl}${aLbl})`);
      lines.push(`| Metric | ${stockA.t} | ${stockB.t} |`);
      lines.push("| --- | ---: | ---: |");
      const eRow = (lbl, fn) => lines.push(`| ${lbl} | ${expEval.a ? fn(expEval.a) : "—"} | ${expEval.b ? fn(expEval.b) : "—"} |`);
      eRow("Current P/E", (e) => `${fmtPe(e.stock.pe)} (${e.stock.epsSrc})`);
      eRow("Exit P/E", (e) => fmtPe(e.exitPe));
      eRow("Implied EPS Growth", (e) => `${fmtSignedPct(e.imp, 1)}/yr`);
      eRow("Base-Rate Odds", (e) => fmtOddsPct(e.odds));
      eRow("Own 5Y EPS CAGR", (e) => (isNum(e.stock.hist5) ? `${fmtSignedPct(e.stock.hist5, 1)}/yr` : "—"));
      eRow("Regime", (e) => e.regime || "—");
    }

    if (signalEval && signalEval.rows.length) {
      lines.push("", `### Risk & Market Signals (${signalEval.coveredEither}/${signalEval.total} covered)`);
      lines.push(`| Signal | ${stockA.t} | ${stockB.t} |`);
      lines.push("| --- | --- | --- |");
      signalEval.rows.forEach((r) => {
        lines.push(`| ${r.label} | ${r.a.value} (${r.a.badge}) | ${r.b.value} (${r.b.badge}) |`);
      });
    }

    lines.push("", "### Key Fundamentals");
    lines.push(`| Metric | ${stockA.t} | ${stockB.t} | Diff (A−B) |`);
    lines.push("| --- | ---: | ---: | ---: |");
    (metricsMeta || []).forEach((m, idx) => {
      const va = stockA.m?.[idx];
      const vb = stockB.m?.[idx];
      const diff = formatMetricDiff(va, vb, m.unit, m.direction, band);
      lines.push(`| ${m.label} | ${formatMetricValue(va, m.unit)} | ${formatMetricValue(vb, m.unit)} | ${diff.text} |`);
    });
    return lines.join("\n");
  }

  function findStock(stocks, query) {
    if (!query) return null;
    const raw = String(query).trim().toUpperCase();
    const base = normTicker(raw);
    const alt = altTicker(raw);
    const exMatch = base.match(EXCHANGE_SUFFIX_RE);
    const exPrefix = exMatch ? exMatch[1] : null;
    return (
      stocks.find((s) => s.sym === raw) ||
      stocks.find((s) => s.t === base) ||
      stocks.find((s) => altTicker(s.t) === alt) ||
      (exPrefix
        ? stocks.find((s) => s.t === exPrefix || altTicker(s.t) === exPrefix) || null
        : null)
    );
  }

  function pickDefaultPeer(stockA, stocks) {
    const candidates = stocks.filter((s) => s.sym !== stockA.sym);
    if (stockA.s) {
      const sameSec = candidates
        .filter((s) => s.s === stockA.s)
        .sort((x, y) => {
          const ex = isNum(x.elo) ? x.elo : 9999;
          const ey = isNum(y.elo) ? y.elo : 9999;
          return ex - ey || x.t.localeCompare(y.t);
        });
      if (sameSec.length) return sameSec[0];
    }
    const fallbackSym = stockA.t === "MSFT" ? "GOOGL" : "MSFT";
    return findStock(candidates, fallbackSym) || candidates[0] || stockA;
  }

  function filterSuggestions(stocks, query, limit = 8, context = {}) {
    const q = String(query || "").trim().toLowerCase();
    const excludeSym = context && context.excludeSym ? context.excludeSym : null;
    const peerOf = context && context.peerOf ? context.peerOf : null;
    if (!q) {
      const out = [];
      const seen = new Set();
      if (excludeSym) seen.add(excludeSym);
      if (peerOf && peerOf.s) {
        const sameSec = stocks
          .filter((s) => !seen.has(s.sym) && s.s === peerOf.s)
          .sort((x, y) => {
            const ex = isNum(x.elo) ? x.elo : 9999;
            const ey = isNum(y.elo) ? y.elo : 9999;
            return ex - ey || x.t.localeCompare(y.t);
          });
        sameSec.slice(0, Math.min(4, limit)).forEach((s) => {
          out.push(s);
          seen.add(s.sym);
        });
      }
      const preferred = ["MSFT", "GOOGL", "AAPL", "NVDA", "AMZN", "META", "BRK.B", "JPM"];
      preferred.forEach((t) => {
        if (out.length >= limit) return;
        const hit = findStock(stocks, t);
        if (hit && !seen.has(hit.sym)) {
          out.push(hit);
          seen.add(hit.sym);
        }
      });
      return out.slice(0, limit);
    }
    const qAlt = q.replace(/\./g, "-");
    const scored = [];
    for (const s of stocks) {
      const tLow = s.t.toLowerCase();
      const tAlt = tLow.replace(/\./g, "-");
      const nLow = (s.n || "").toLowerCase();
      let score = 0;
      if (tLow === q || tAlt === qAlt) score = 100;
      else if (tLow.startsWith(q) || tAlt.startsWith(qAlt)) score = 70;
      else if (nLow.startsWith(q)) score = 45;
      else if (tLow.includes(q)) score = 30;
      else if (nLow.includes(q)) score = 18;
      if (score > 0) {
        if (isNum(s.elo)) score += 3;
        if (s.u) score += 2;
        scored.push({ s, score });
      }
    }
    scored.sort((x, y) => y.score - x.score || x.s.t.localeCompare(y.s.t));
    return scored.slice(0, limit).map((x) => x.s);
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      normTicker,
      altTicker,
      parseCompareParams,
      formatMetricValue,
      formatMetricDiff,
      formatOrdinal,
      buildSeriesGeometry,
      buildDualRadarModel,
      renderDualRadarSvg,
      buildSignalStore,
      evaluateRiskSignals,
      buildCompareMarkdown,
      pickDefaultPeer,
      filterSuggestions,
      findStock,
      indexByTicker,
      SIGNAL_DEFS,
      safeScorecardUrl,
      EXP_STORAGE_KEY,
      readExpAssumptions,
      writeExpAssumptions,
      isCustomExpAssumptions,
      evaluateReturnAnatomy,
      computeCompareExpectation,
      buildCompareWaterfallSvg,
      buildCompareBaseRateSvg,
      computeSignedDiff,
      fmtRevB,
      fmtUnsignedPct,
    };
  }

  if (typeof document === "undefined") return;

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return fallbackCopy(text);
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.className = "sr-only";
      document.body.append(ta);
      ta.select();
      const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
      ta.remove();
      return ok ? Promise.resolve() : Promise.reject(new Error("copy failed"));
    } catch (err) {
      return Promise.reject(err);
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    const statusEl = document.getElementById("cmp-status");
    const inputA = document.getElementById("cmp-input-a");
    const inputB = document.getElementById("cmp-input-b");
    const listA = document.getElementById("cmp-list-a");
    const listB = document.getElementById("cmp-list-b");
    const swapBtn = document.getElementById("cmp-swap");
    const copyMdBtn = document.getElementById("cmp-copy-md");
    const identityGrid = document.getElementById("cmp-identity-grid");
    const noticesEl = document.getElementById("cmp-notices");
    const radarEl = document.getElementById("cmp-radar");
    const pillarTableWrap = document.getElementById("cmp-pillar-table");
    const signalsCoverageEl = document.getElementById("cmp-signals-coverage");
    const signalsDatesEl = document.getElementById("cmp-signals-dates");
    const signalsStatusEl = document.getElementById("cmp-signals-status");
    const signalsWrap = document.getElementById("cmp-signals-table-wrap");
    const signalsUncovered = document.getElementById("cmp-signals-uncovered");
    const signalsUncoveredSum = document.getElementById("cmp-signals-uncovered-summary");
    const signalsUncoveredList = document.getElementById("cmp-signals-uncovered-list");
    const fundMetaEl = document.getElementById("cmp-fundamentals-meta");
    const pillarFiltersEl = document.getElementById("cmp-pillar-filters");
    const diffOnlyEl = document.getElementById("cmp-diff-only");
    const fundWrap = document.getElementById("cmp-fundamentals-table-wrap");
    const raStatusEl = document.getElementById("cmp-anatomy-status");
    const raCardsEl = document.getElementById("cmp-anatomy-cards");
    const raTableWrap = document.getElementById("cmp-anatomy-table-wrap");
    const expStatusEl = document.getElementById("cmp-expectations-status");
    const expCardsEl = document.getElementById("cmp-expectations-cards");
    const expTableWrap = document.getElementById("cmp-expectations-table-wrap");
    const expAssumpPill = document.getElementById("cmp-exp-assumptions-pill");
    const expResetBtn = document.getElementById("cmp-exp-reset");

    if (!inputA || !inputB || !radarEl || !fundWrap) return;

    let data;
    try {
      data = await fetchJson(FUNDAMENTALS_URL);
      if (!data || !Array.isArray(data.stocks) || !data.stocks.length) {
        throw new Error("Empty fundamentals dataset");
      }
    } catch {
      if (statusEl) statusEl.textContent = "Unable to load comparison fundamentals data. Please try refreshing the page.";
      radarEl.replaceChildren();
      const errP = document.createElement("p");
      errP.className = "cmp-empty-msg";
      errP.textContent = "Comparison data unavailable.";
      radarEl.append(errP);
      return;
    }

    const stocks = data.stocks;
    const pillarsMeta = data.pillars || [];
    const metricsMeta = data.metrics || [];
    const band = isNum(data.medianBand) ? data.medianBand : 0.15;

    let activePillar = "all";
    let diffOnly = false;
    let signalStore = null;
    let lastSignalEval = null;
    let raPayload = null;
    let raHorizon = "10y";
    let lastRaEval = null;
    let expPayload = null;
    let expAssumptions = readExpAssumptions();
    let expHorizon = expAssumptions.horizon;
    let lastExpSig = JSON.stringify(expAssumptions);
    let lastExpEval = null;
    let missingNotices = [];
    let copyMdTimer = null;
    let suppressFocusOpenB = false;

    const req = parseCompareParams(location.search);
    const reqStockA = req.a ? findStock(stocks, req.a) : null;
    const reqStockB = req.b ? findStock(stocks, req.b) : null;
    const pickAltFor = (other) =>
      findStock(stocks, other.t === "MSFT" ? "GOOGL" : "MSFT") || pickDefaultPeer(other, stocks);

    let stockA;
    let stockB;
    let focusB = false;

    if (reqStockA && reqStockB) {
      stockA = reqStockA;
      stockB = reqStockB;
    } else if (reqStockA && !req.b) {
      stockA = reqStockA;
      stockB = pickDefaultPeer(stockA, stocks);
      focusB = true;
    } else if (reqStockA && req.b && !reqStockB) {
      stockA = reqStockA;
      stockB = pickDefaultPeer(stockA, stocks);
      missingNotices.push(`Ticker “${req.b}” was not found in the SEC fundamentals dataset; showing ${stockB.t} instead.`);
    } else if (!reqStockA && reqStockB) {
      stockB = reqStockB;
      stockA = pickAltFor(stockB);
      if (req.a) {
        missingNotices.push(`Ticker “${req.a}” was not found in the SEC fundamentals dataset; showing ${stockA.t} instead.`);
      }
    } else {
      stockA = findStock(stocks, "MSFT") || stocks[0];
      stockB = findStock(stocks, stockA.t === "GOOGL" ? "MSFT" : "GOOGL") || pickDefaultPeer(stockA, stocks);
      if (req.a && req.b) {
        missingNotices.push(`Tickers “${req.a}” and “${req.b}” were not found in the SEC fundamentals dataset; showing ${stockA.t} vs ${stockB.t} instead.`);
      } else if (req.a) {
        missingNotices.push(`Ticker “${req.a}” was not found in the SEC fundamentals dataset; showing ${stockA.t} vs ${stockB.t} instead.`);
      } else if (req.b) {
        missingNotices.push(`Ticker “${req.b}” was not found in the SEC fundamentals dataset; showing ${stockA.t} vs ${stockB.t} instead.`);
      }
    }

    if (statusEl) statusEl.hidden = true;
    if (fundMetaEl) {
      const asOfStr = data.asOf ? ` · Data through ${fmtIsoDate(data.asOf)}` : "";
      fundMetaEl.textContent = `${metricsMeta.length} directional SEC metrics across ${data.companyCount} companies${asOfStr}. Edge highlights require a gap larger than ${Math.round(band * 100)}%.`;
    }

    function syncUrlAndTitle() {
      document.title = `${stockA.t} vs ${stockB.t} — Stock Comparison | BayesDemon`;
      try {
        const nextUrl = `?a=${encodeURIComponent(stockA.t)}&b=${encodeURIComponent(stockB.t)}`;
        if (location.search !== nextUrl && typeof history.replaceState === "function") {
          history.replaceState(null, "", nextUrl);
        }
      } catch {
        // Ignore restricted history contexts.
      }
    }

    function makeIdentityCard(stock, side) {
      const card = document.createElement("article");
      card.className = `cmp-id-card cmp-id-card--${side}`;

      const top = document.createElement("div");
      top.className = "cmp-id-top";
      const symWrap = document.createElement("div");
      symWrap.className = "cmp-id-sym-wrap";
      const swatch = document.createElement("span");
      swatch.className = `cmp-swatch cmp-swatch--${side}`;
      swatch.setAttribute("aria-hidden", "true");
      const sym = document.createElement("strong");
      sym.className = "cmp-id-sym";
      sym.textContent = stock.t;
      symWrap.append(swatch, sym);

      const badges = document.createElement("div");
      badges.className = "cmp-id-badges";
      if (isNum(stock.elo)) {
        const elo = document.createElement("span");
        elo.className = "cmp-meta-badge";
        elo.textContent = `Elo #${stock.elo}`;
        badges.append(elo);
      }
      if (isNum(stock.fy)) {
        const fy = document.createElement("span");
        fy.className = "cmp-meta-badge";
        fy.textContent = `FY${stock.fy}`;
        badges.append(fy);
      }
      top.append(symWrap, badges);

      const name = document.createElement("p");
      name.className = "cmp-id-name";
      name.textContent = stock.n || stock.sym;

      const meta = document.createElement("p");
      meta.className = "cmp-id-sub";
      const metaParts = [stock.s || "Sector N/A"];
      if (stock.pe) metaParts.push(`Period end ${fmtIsoDate(stock.pe)}`);
      meta.textContent = metaParts.join(" · ");

      const links = document.createElement("div");
      links.className = "cmp-id-links";
      const scoreLink = document.createElement("a");
      scoreLink.href = safeScorecardUrl(stock.u, stock.sym);
      scoreLink.textContent = "Full scorecard →";
      const sigLink = document.createElement("a");
      sigLink.href = `/?ticker=${encodeURIComponent(stock.t)}#portfolio`;
      sigLink.textContent = "Risk dossier →";
      links.append(scoreLink, sigLink);

      card.append(top, name, meta, links);
      return card;
    }

    function renderMetaAndNotices() {
      if (identityGrid) {
        identityGrid.replaceChildren(makeIdentityCard(stockA, "a"), makeIdentityCard(stockB, "b"));
      }
      if (!noticesEl) return;
      const msgs = [...missingNotices];
      if (stockA.sym === stockB.sym) {
        msgs.push("You selected the same stock twice. Pick a different company in Stock B to compare trade-offs.");
      } else {
        if (stockA.s && stockB.s && stockA.s !== stockB.s) {
          msgs.push(`Cross-sector comparison (${stockA.s} vs. ${stockB.s}): raw ratios like leverage, margins, and P/TBV behave differently across industries.`);
        }
        if (isNum(stockA.fy) && isNum(stockB.fy) && stockA.fy !== stockB.fy) {
          msgs.push(`Different fiscal years: ${stockA.t} reports FY${stockA.fy} while ${stockB.t} reports FY${stockB.fy}.`);
        }
      }
      noticesEl.replaceChildren();
      if (!msgs.length) {
        noticesEl.hidden = true;
        return;
      }
      msgs.forEach((m) => {
        const p = document.createElement("p");
        p.textContent = m;
        noticesEl.append(p);
      });
      noticesEl.hidden = false;
    }

    function jumpToPillar(pillarId) {
      if (!pillarId) return;
      activePillar = "all";
      if (diffOnly) {
        const hasDiffInPillar = metricsMeta.some((m, idx) => {
          if (m.pillar !== pillarId) return false;
          const d = formatMetricDiff(stockA.m?.[idx], stockB.m?.[idx], m.unit, m.direction, band);
          return d.edge === "a" || d.edge === "b";
        });
        if (!hasDiffInPillar) {
          diffOnly = false;
          if (diffOnlyEl) diffOnlyEl.checked = false;
        }
      }
      renderFilterPills();
      renderFundamentals();
      const target = document.getElementById(`cmp-pillar-${pillarId}`);
      if (target && typeof target.scrollIntoView === "function") {
        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      }
      if (target && typeof target.focus === "function") {
        if (!target.hasAttribute("tabindex")) {
          target.setAttribute("tabindex", "-1");
          target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
        }
        try {
          target.focus({ preventScroll: true });
        } catch {
          target.focus();
        }
      }
      try {
        if (typeof history !== "undefined" && typeof history.replaceState === "function") {
          history.replaceState(null, "", `${location.search}#cmp-pillar-${pillarId}`);
        }
      } catch {
        // Ignore restricted history contexts.
      }
    }

    function renderRadarAndPillars() {
      const model = buildDualRadarModel(pillarsMeta, stockA, stockB);
      const svgNode = renderDualRadarSvg(document, model);
      svgNode.querySelectorAll(".cmp-radar-axis").forEach((link) => {
        const pid = link.getAttribute("data-radar-axis");
        link.addEventListener("click", (e) => {
          e.preventDefault();
          jumpToPillar(pid);
        });
      });
      radarEl.replaceChildren(svgNode);

      const cap = document.createElement("figcaption");
      cap.className = "cmp-radar-legend";
      const addLg = (cls, text) => {
        const item = document.createElement("span");
        item.className = "cmp-lg-item";
        const mark = document.createElement("span");
        mark.className = cls;
        mark.setAttribute("aria-hidden", "true");
        item.append(mark, document.createTextNode(text));
        cap.append(item);
      };
      addLg("cmp-lg-a", stockA.t);
      addLg("cmp-lg-b", stockB.t);
      addLg("cmp-lg-typ", "Typical (50th pct)");
      radarEl.append(cap);

      if (!pillarTableWrap) return;
      const table = document.createElement("table");
      table.className = "cmp-table cmp-pillar-table";
      const thead = document.createElement("thead");
      const htr = document.createElement("tr");
      ["Pillar", stockA.t, stockB.t, "Gap (A−B)"].forEach((lbl, idx) => {
        const th = document.createElement("th");
        th.scope = "col";
        if (idx > 0) th.className = "cmp-num";
        th.textContent = lbl;
        htr.append(th);
      });
      thead.append(htr);

      const tbody = document.createElement("tbody");
      model.axes.forEach((ax) => {
        const tr = document.createElement("tr");
        const tdP = document.createElement("th");
        tdP.scope = "row";
        const jump = document.createElement("a");
        jump.href = `#cmp-pillar-${ax.id}`;
        jump.className = "cmp-pillar-jump";
        jump.textContent = ax.label;
        jump.addEventListener("click", (e) => {
          e.preventDefault();
          jumpToPillar(ax.id);
        });
        tdP.append(jump);

        const tdA = document.createElement("td");
        tdA.className = "cmp-num cmp-val-a";
        tdA.textContent = ax.a.score !== null ? formatOrdinal(ax.a.score) : "N/A";
        if (ax.a.score !== null && ax.a.usable < ax.total) {
          const note = document.createElement("small");
          note.className = "cmp-cell-sub";
          note.textContent = ` (${ax.a.usable}/${ax.total})`;
          tdA.append(note);
        }

        const tdB = document.createElement("td");
        tdB.className = "cmp-num cmp-val-b";
        tdB.textContent = ax.b.score !== null ? formatOrdinal(ax.b.score) : "N/A";
        if (ax.b.score !== null && ax.b.usable < ax.total) {
          const note = document.createElement("small");
          note.className = "cmp-cell-sub";
          note.textContent = ` (${ax.b.usable}/${ax.total})`;
          tdB.append(note);
        }

        const tdG = document.createElement("td");
        tdG.className = "cmp-num";
        if (ax.a.score !== null && ax.b.score !== null) {
          const g = Math.round(ax.a.score - ax.b.score);
          const span = document.createElement("span");
          span.className = "cmp-edge-pill";
          span.dataset.edge = Math.abs(g) < 5 ? "similar" : g > 0 ? "a" : "b";
          span.textContent = `${g > 0 ? "+" : g < 0 ? "−" : ""}${Math.abs(g)} pp`;
          tdG.append(span);
        } else {
          tdG.textContent = "—";
        }
        tr.append(tdP, tdA, tdB, tdG);
        tbody.append(tr);
      });
      table.append(thead, tbody);
      pillarTableWrap.replaceChildren(table);
    }

    function renderSignals() {
      if (!signalStore || !signalsWrap) return;
      const ev = evaluateRiskSignals(stockA.t, stockB.t, signalStore);
      lastSignalEval = ev;

      if (signalsStatusEl) signalsStatusEl.hidden = true;
      if (signalsCoverageEl) {
        signalsCoverageEl.textContent = `${ev.coveredBoth}/${ev.total} both · ${ev.coveredEither}/${ev.total} either`;
      }

      const dateParts = [];
      const clDate = signalStore.clenow.raw?.asOf;
      const siDate = signalStore.superinvestors.raw?.latestActivityPeriod;
      const osDate = signalStore.oversold.raw?.asOf;
      const momDate = signalStore.momentum.raw?.latest;
      if (momDate) dateParts.push(`Momentum ${fmtIsoDate(momDate)}`);
      if (clDate) dateParts.push(`Clenow ${fmtIsoDate(clDate)}`);
      if (osDate) dateParts.push(`Oversold ${fmtIsoDate(osDate)}`);
      if (siDate) dateParts.push(`13F ${siDate}`);
      if (signalsDatesEl && dateParts.length) {
        signalsDatesEl.textContent = `Public snapshots: ${dateParts.join(" · ")}.`;
      }

      if (!ev.rows.length) {
        const empty = document.createElement("p");
        empty.className = "cmp-empty-msg";
        empty.textContent = `Neither ${stockA.t} nor ${stockB.t} appears in the extended risk-signal perimeter.`;
        signalsWrap.replaceChildren(empty);
      } else {
        const table = document.createElement("table");
        table.className = "cmp-table cmp-signals-table";
        const thead = document.createElement("thead");
        const htr = document.createElement("tr");
        ["Signal", stockA.t, stockB.t].forEach((lbl) => {
          const th = document.createElement("th");
          th.scope = "col";
          th.textContent = lbl;
          htr.append(th);
        });
        thead.append(htr);

        const tbody = document.createElement("tbody");
        const makeSigCell = (sig) => {
          const td = document.createElement("td");
          td.className = "cmp-sig-cell";
          td.dataset.covered = String(sig.covered);
          const top = document.createElement("div");
          top.className = "cmp-sig-top";
          const val = document.createElement("strong");
          val.className = "cmp-sig-val";
          val.textContent = sig.value;
          const badge = document.createElement("span");
          badge.className = "dossier-pill";
          badge.dataset.tone = sig.tone;
          badge.textContent = sig.badge;
          top.append(val, badge);
          const sub = document.createElement("div");
          sub.className = "cmp-sig-sub";
          sub.textContent = sig.sub;
          td.append(top, sub);
          return td;
        };

        ev.rows.forEach((row) => {
          const tr = document.createElement("tr");
          const th = document.createElement("th");
          th.scope = "row";
          const a = document.createElement("a");
          a.className = "cmp-sig-link";
          a.href = row.href;
          a.textContent = row.label;
          th.append(a);
          if (row.coverage !== "both" && !row.offline) {
            const covTag = document.createElement("span");
            covTag.className = "cmp-sig-cov-tag";
            covTag.textContent = row.coverage === "a-only" ? `${stockA.t} only` : `${stockB.t} only`;
            th.append(covTag);
          }
          tr.append(th, makeSigCell(row.a), makeSigCell(row.b));
          tbody.append(tr);
        });
        table.append(thead, tbody);
        signalsWrap.replaceChildren(table);
      }

      if (signalsUncovered && signalsUncoveredSum && signalsUncoveredList) {
        if (!ev.uncovered.length) {
          signalsUncovered.hidden = true;
        } else {
          signalsUncoveredSum.textContent = `${ev.uncovered.length} signal${ev.uncovered.length === 1 ? "" : "s"} outside research perimeter for both stocks`;
          signalsUncoveredList.replaceChildren();
          ev.uncovered.forEach((u) => {
            const li = document.createElement("li");
            li.textContent = u.label;
            signalsUncoveredList.append(li);
          });
          signalsUncovered.hidden = false;
        }
      }
    }

    function renderFilterPills() {
      if (!pillarFiltersEl) return;
      pillarFiltersEl.replaceChildren();
      const opts = [{ id: "all", label: "All pillars" }, ...pillarsMeta.map((p) => ({ id: p.id, label: p.label }))];
      opts.forEach((opt) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cmp-filter-btn";
        btn.textContent = opt.label;
        btn.setAttribute("aria-pressed", String(activePillar === opt.id));
        btn.addEventListener("click", () => {
          activePillar = opt.id;
          renderFilterPills();
          renderFundamentals();
        });
        pillarFiltersEl.append(btn);
      });
    }

    function renderFundamentals() {
      const table = document.createElement("table");
      table.className = "cmp-table cmp-fund-table";
      const thead = document.createElement("thead");
      const htr = document.createElement("tr");
      ["Metric", stockA.t, stockB.t, "Typical", "Diff (A−B)"].forEach((lbl, idx) => {
        const th = document.createElement("th");
        th.scope = "col";
        if (idx > 0) th.className = "cmp-num";
        th.textContent = lbl;
        htr.append(th);
      });
      thead.append(htr);

      const tbody = document.createElement("tbody");
      let shownRows = 0;

      pillarsMeta.forEach((pillar) => {
        if (activePillar !== "all" && activePillar !== pillar.id) return;
        const pMetrics = metricsMeta
          .map((m, idx) => ({ m, idx }))
          .filter(({ m }) => m.pillar === pillar.id);
        if (!pMetrics.length) return;

        const visible = pMetrics.filter(({ m, idx }) => {
          if (!diffOnly) return true;
          const d = formatMetricDiff(stockA.m?.[idx], stockB.m?.[idx], m.unit, m.direction, band);
          return d.edge === "a" || d.edge === "b";
        });
        if (!visible.length) return;

        const groupTr = document.createElement("tr");
        groupTr.className = "cmp-group-row";
        groupTr.id = `cmp-pillar-${pillar.id}`;
        const groupTh = document.createElement("th");
        groupTh.colSpan = 5;
        groupTh.scope = "colgroup";
        groupTh.textContent = pillar.label;
        groupTr.append(groupTh);
        tbody.append(groupTr);

        visible.forEach(({ m, idx }) => {
          shownRows += 1;
          const valA = stockA.m?.[idx];
          const valB = stockB.m?.[idx];
          const pctA = stockA.mp?.[idx];
          const pctB = stockB.mp?.[idx];
          const diff = formatMetricDiff(valA, valB, m.unit, m.direction, band);

          const tr = document.createElement("tr");
          tr.className = "cmp-row";
          const th = document.createElement("th");
          th.scope = "row";
          const lbl = document.createElement("span");
          lbl.className = "cmp-metric-lbl";
          lbl.textContent = m.label;
          const hint = document.createElement("small");
          hint.className = "cmp-metric-hint";
          const dirTxt = m.direction === "higher" ? "Higher is better" : "Lower is better";
          hint.textContent = m.radarExclude ? `${dirTxt} · scenario (excl. from radar)` : dirTxt;
          th.append(lbl, hint);

          const tdA = document.createElement("td");
          tdA.className = "cmp-num";
          if (diff.edge === "a") tdA.classList.add("cmp-cell-win-a");
          tdA.textContent = formatMetricValue(valA, m.unit);
          if (isNum(pctA)) {
            const pSpan = document.createElement("small");
            pSpan.className = "cmp-cell-sub";
            pSpan.textContent = ` ${formatOrdinal(pctA)}`;
            tdA.append(pSpan);
          }

          const tdB = document.createElement("td");
          tdB.className = "cmp-num";
          if (diff.edge === "b") tdB.classList.add("cmp-cell-win-b");
          tdB.textContent = formatMetricValue(valB, m.unit);
          if (isNum(pctB)) {
            const pSpan = document.createElement("small");
            pSpan.className = "cmp-cell-sub";
            pSpan.textContent = ` ${formatOrdinal(pctB)}`;
            tdB.append(pSpan);
          }

          const tdMed = document.createElement("td");
          tdMed.className = "cmp-num cmp-med-cell";
          tdMed.textContent = formatMetricValue(m.median, m.unit);

          const tdDiff = document.createElement("td");
          tdDiff.className = "cmp-num";
          const pill = document.createElement("span");
          pill.className = "cmp-edge-pill";
          pill.dataset.edge = diff.edge;
          pill.textContent = diff.text;
          tdDiff.append(pill);

          tr.append(th, tdA, tdB, tdMed, tdDiff);
          tbody.append(tr);
        });
      });

      if (shownRows === 0) {
        const empty = document.createElement("p");
        empty.className = "cmp-empty-msg";
        empty.textContent = diffOnly
          ? `No metrics differ by more than ${Math.round(band * 100)}% in this view.`
          : "No metrics match this filter.";
        fundWrap.replaceChildren(empty);
        return;
      }

      table.append(thead, tbody);
      fundWrap.replaceChildren(table);
    }

    function syncToolsVisibility(wrap, visible) {
      if (!wrap) return;
      wrap.hidden = !visible;
      const prev = wrap.previousElementSibling;
      if (prev && prev.classList && prev.classList.contains("bd-table-tools")) {
        prev.hidden = !visible;
      }
    }

    function makeDiffPill(valA, valB, unit, direction) {
      const res = computeSignedDiff(valA, valB, unit, direction, band);
      const sp = document.createElement("span");
      sp.className = "cmp-edge-pill";
      sp.dataset.edge = res.edge;
      sp.textContent = res.text;
      return sp;
    }

    function renderReturnAnatomy() {
      if (!raCardsEl || !raTableWrap) return;
      document.querySelectorAll("#cmp-ra-horizons .cmp-h-btn").forEach((btn) => {
        const active = btn.dataset.raH === raHorizon;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      if (!raPayload) return;
      if (raStatusEl) raStatusEl.hidden = true;
      const ev = evaluateReturnAnatomy(stockA.t, stockB.t, raPayload, raHorizon);
      lastRaEval = ev;

      const makeRaCard = (stock, entry, side) => {
        const card = document.createElement("article");
        card.className = `cmp-sub-card cmp-sub-card--${side}`;
        const head = document.createElement("div");
        head.className = "cmp-sub-head";
        const id = document.createElement("div");
        id.className = "cmp-id-sym-wrap";
        const sw = document.createElement("span");
        sw.className = `cmp-swatch cmp-swatch--${side}`;
        sw.setAttribute("aria-hidden", "true");
        const tk = document.createElement("strong");
        tk.className = "cmp-sub-sym";
        tk.textContent = stock.t;
        id.append(sw, tk);
        if (entry) {
          const badge = document.createElement("span");
          badge.className = `ra-badge ${raBadgeClass(entry.d.arch)}`;
          badge.textContent = entry.d.arch;
          id.append(badge);
        }
        const lnk = document.createElement("a");
        lnk.className = "cmp-sub-link";
        if (entry) {
          lnk.href = `/return-anatomy?ticker=${encodeURIComponent(stock.t)}&h=${raHorizon}`;
          lnk.textContent = "Inspect →";
        } else {
          lnk.href = "/return-anatomy";
          lnk.textContent = "Browse all →";
        }
        head.append(id, lnk);

        if (!entry) {
          const empty = document.createElement("p");
          empty.className = "cmp-empty-msg";
          empty.textContent = `${stock.t} does not have eligible ${RA_HORIZON_LABELS[raHorizon] || raHorizon} FY-to-FY attribution data.`;
          card.append(head, empty);
          return card;
        }
        const meta = document.createElement("p");
        meta.className = "cmp-sub-meta";
        meta.textContent = `FY${entry.d.fy0} → FY${entry.d.fy1} · Total ${fmtSignedPct(entry.d.tsr, 1)}/yr · P/E ${fmtPe(entry.d.pe0)} → ${fmtPe(entry.d.pe1)}`;
        const chartWrap = document.createElement("div");
        chartWrap.className = "cmp-mini-chart-wrap";
        chartWrap.append(buildCompareWaterfallSvg(document, entry.model, ev.scale, stock.t));
        card.append(head, meta, chartWrap);
        return card;
      };

      raCardsEl.replaceChildren(makeRaCard(stockA, ev.a, "a"), makeRaCard(stockB, ev.b, "b"));

      if (!ev.a && !ev.b) {
        raTableWrap.replaceChildren();
        syncToolsVisibility(raTableWrap, false);
        return;
      }
      syncToolsVisibility(raTableWrap, true);
      const table = document.createElement("table");
      table.className = "cmp-table cmp-sub-table";
      const thead = document.createElement("thead");
      const htr = document.createElement("tr");
      ["Driver", stockA.t, stockB.t, "Diff (A−B)"].forEach((lbl, idx) => {
        const th = document.createElement("th");
        th.scope = "col";
        if (idx > 0) th.className = "cmp-num";
        th.textContent = lbl;
        htr.append(th);
      });
      thead.append(htr);

      const tbody = document.createElement("tbody");
      const rows = [
        ["Total Return CAGR", "tsr", (d) => `${fmtSignedPct(d.tsr, 1)}/yr`, "pp", "higher"],
        ["Revenue Growth", "rev", (d) => fmtSignedPp(d.rev, 1), "pp", "higher"],
        ["Net Margin Change", "mgn", (d) => fmtSignedPp(d.mgn, 1), "pp", "higher"],
        ["Buybacks / Dilution", "shr", (d) => fmtSignedPp(d.shr, 1), "pp", "higher"],
        ["Reinvested Dividends", "div", (d) => fmtSignedPp(d.div, 1), "pp", "higher"],
        ["Fundamentals Subtotal", "fund", (d) => `${fmtSignedPct(d.fund, 1)}/yr`, "pp", "higher"],
        ["P/E Multiple Shift", "pe", (d) => fmtSignedPp(d.pe, 1), "pp", "neutral"],
      ];
      rows.forEach(([lbl, key, fmt, unit, dir]) => {
        const tr = document.createElement("tr");
        const th = document.createElement("th");
        th.scope = "row";
        th.textContent = lbl;
        const tdA = document.createElement("td");
        tdA.className = "cmp-num cmp-val-a";
        tdA.textContent = ev.a ? fmt(ev.a.d) : "—";
        const tdB = document.createElement("td");
        tdB.className = "cmp-num cmp-val-b";
        tdB.textContent = ev.b ? fmt(ev.b.d) : "—";
        const tdD = document.createElement("td");
        tdD.className = "cmp-num";
        tdD.append(makeDiffPill(ev.a ? ev.a.d[key] : null, ev.b ? ev.b.d[key] : null, unit, dir));
        tr.append(th, tdA, tdB, tdD);
        tbody.append(tr);
      });
      const trSpan = document.createElement("tr");
      const thSpan = document.createElement("th");
      thSpan.scope = "row";
      thSpan.textContent = "P/E Span (Start → End)";
      const tdSA = document.createElement("td");
      tdSA.className = "cmp-num";
      tdSA.textContent = ev.a ? `${fmtPe(ev.a.d.pe0)} → ${fmtPe(ev.a.d.pe1)}` : "—";
      const tdSB = document.createElement("td");
      tdSB.className = "cmp-num";
      tdSB.textContent = ev.b ? `${fmtPe(ev.b.d.pe0)} → ${fmtPe(ev.b.d.pe1)}` : "—";
      const tdSD = document.createElement("td");
      tdSD.className = "cmp-num";
      tdSD.textContent = "—";
      trSpan.append(thSpan, tdSA, tdSB, tdSD);
      tbody.append(trSpan);
      table.append(thead, tbody);
      raTableWrap.replaceChildren(table);
    }

    function renderMarketExpectations() {
      if (!expCardsEl || !expTableWrap) return;
      document.querySelectorAll("#cmp-exp-horizons .cmp-h-btn").forEach((btn) => {
        const active = btn.dataset.expH === expHorizon;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      if (expAssumpPill) {
        expAssumpPill.textContent = `${expAssumptions.targetReturn.toFixed(1)}%/yr · ${expExitModeLabel(expAssumptions.exitMode, expAssumptions.customExitPe)}`;
      }
      if (expResetBtn) {
        expResetBtn.hidden = !isCustomExpAssumptions(expAssumptions);
      }
      if (!expPayload || !Array.isArray(expPayload.stocks)) return;
      if (expStatusEl) expStatusEl.hidden = true;

      const tierLabels = expPayload.tierLabels || {};
      const baseRates = expPayload.baseRates || {};
      const idx = indexByTicker(expPayload.stocks, (x) => x.t || x.sym);
      const stA = idx.get(stockA.t);
      const stB = idx.get(stockB.t);
      const eA = stA && stA.h && stA.h[expHorizon] ? computeCompareExpectation(stA, baseRates, expHorizon, expAssumptions) : null;
      const eB = stB && stB.h && stB.h[expHorizon] ? computeCompareExpectation(stB, baseRates, expHorizon, expAssumptions) : null;
      lastExpEval = { hKey: expHorizon, assumptions: expAssumptions, a: eA, b: eB };

      const exitParam = expAssumptions.exitMode === "custom" ? String(Math.round(expAssumptions.customExitPe)) : expAssumptions.exitMode;

      const makeExpCard = (stock, entry, side) => {
        const card = document.createElement("article");
        card.className = `cmp-sub-card cmp-sub-card--${side}`;
        const head = document.createElement("div");
        head.className = "cmp-sub-head";
        const id = document.createElement("div");
        id.className = "cmp-id-sym-wrap";
        const sw = document.createElement("span");
        sw.className = `cmp-swatch cmp-swatch--${side}`;
        sw.setAttribute("aria-hidden", "true");
        const tk = document.createElement("strong");
        tk.className = "cmp-sub-sym";
        tk.textContent = stock.t;
        id.append(sw, tk);
        if (entry) {
          const badge = document.createElement("span");
          badge.className = `exp-badge exp-badge--sm ${expBadgeClass(entry.regime)}`;
          badge.textContent = expShortRegime(entry.regime);
          id.append(badge);
        }
        const lnk = document.createElement("a");
        lnk.className = "cmp-sub-link";
        if (entry) {
          lnk.href = `/expectations?ticker=${encodeURIComponent(stock.t)}&h=${expHorizon}&r=${encodeURIComponent(String(expAssumptions.targetReturn))}&exit=${encodeURIComponent(exitParam)}`;
          lnk.textContent = "Stress-test →";
        } else {
          lnk.href = "/expectations";
          lnk.textContent = "Browse all →";
        }
        head.append(id, lnk);

        if (!entry) {
          const empty = document.createElement("p");
          empty.className = "cmp-empty-msg";
          empty.textContent = `${stock.t} is outside the eligible Reverse-DCF expectations universe (positive P/E 2×–250× & revenue required).`;
          card.append(head, empty);
          return card;
        }
        const tierLabel = tierLabels[entry.stock.tier] || entry.stock.tier;
        const meta = document.createElement("p");
        meta.className = "cmp-sub-meta";
        meta.textContent = `P/E ${fmtPe(entry.stock.pe)} (${entry.stock.epsSrc}) → ${fmtPe(entry.exitPe)} · ${tierLabel} tier · Implied ${fmtSignedPct(entry.imp, 1)}/yr (${fmtOddsPct(entry.odds)} odds)`;
        const chartWrap = document.createElement("div");
        chartWrap.className = "cmp-mini-chart-wrap";
        chartWrap.append(buildCompareBaseRateSvg(document, entry.dist, entry, stock.t, expHorizon, tierLabel, entry.stock.hist5));
        card.append(head, meta, chartWrap);
        return card;
      };

      expCardsEl.replaceChildren(makeExpCard(stockA, eA, "a"), makeExpCard(stockB, eB, "b"));

      if (!eA && !eB) {
        expTableWrap.replaceChildren();
        syncToolsVisibility(expTableWrap, false);
        return;
      }
      syncToolsVisibility(expTableWrap, true);
      const table = document.createElement("table");
      table.className = "cmp-table cmp-sub-table";
      const thead = document.createElement("thead");
      const htr = document.createElement("tr");
      ["Expectation Metric", stockA.t, stockB.t, "Diff (A−B)"].forEach((lbl, idx) => {
        const th = document.createElement("th");
        th.scope = "col";
        if (idx > 0) th.className = "cmp-num";
        th.textContent = lbl;
        htr.append(th);
      });
      thead.append(htr);

      const tbody = document.createElement("tbody");
      const addExpRow = (lbl, valA, valB, txtA, txtB, unit, dir) => {
        const tr = document.createElement("tr");
        const th = document.createElement("th");
        th.scope = "row";
        th.textContent = lbl;
        const tdA = document.createElement("td");
        tdA.className = "cmp-num cmp-val-a";
        tdA.textContent = eA ? txtA : "—";
        const tdB = document.createElement("td");
        tdB.className = "cmp-num cmp-val-b";
        tdB.textContent = eB ? txtB : "—";
        const tdD = document.createElement("td");
        tdD.className = "cmp-num";
        if (unit === "none") tdD.textContent = "—";
        else tdD.append(makeDiffPill(eA ? valA : null, eB ? valB : null, unit, dir));
        tr.append(th, tdA, tdB, tdD);
        tbody.append(tr);
      };

      const tierTxt = (e) => {
        const tl = tierLabels[e.stock.tier] || e.stock.tier;
        const rb = fmtRevB(e.stock.revB);
        return rb ? `${tl} (${rb})` : tl;
      };
      addExpRow("Current P/E", eA?.stock.pe, eB?.stock.pe, eA ? `${fmtPe(eA.stock.pe)} (${eA.stock.epsSrc})` : "—", eB ? `${fmtPe(eB.stock.pe)} (${eB.stock.epsSrc})` : "—", "pe", "lower");
      addExpRow("Exit P/E Assumption", eA?.exitPe, eB?.exitPe, eA ? fmtPe(eA.exitPe) : "—", eB ? fmtPe(eB.exitPe) : "—", "pe", "neutral");
      addExpRow("Revenue Size Tier", null, null, eA ? tierTxt(eA) : "—", eB ? tierTxt(eB) : "—", "none", "neutral");
      addExpRow("Implied EPS Growth (lower = easier bar)", eA?.imp, eB?.imp, eA ? `${fmtSignedPct(eA.imp, 1)}/yr` : "—", eB ? `${fmtSignedPct(eB.imp, 1)}/yr` : "—", "pp", "lower");
      addExpRow("Historical Base-Rate Odds", eA?.odds, eB?.odds, eA ? fmtOddsPct(eA.odds) : "—", eB ? fmtOddsPct(eB.odds) : "—", "pp", "higher");
      addExpRow("Tier Median EPS CAGR", eA?.dist?.median, eB?.dist?.median, eA && isNum(eA.dist?.median) ? `${fmtSignedPct(eA.dist.median, 1)}/yr` : "—", eB && isNum(eB.dist?.median) ? `${fmtSignedPct(eB.dist.median, 1)}/yr` : "—", "pp", "neutral");
      addExpRow("Own 5Y EPS CAGR", eA?.stock.hist5, eB?.stock.hist5, eA && isNum(eA.stock.hist5) ? `${fmtSignedPct(eA.stock.hist5, 1)}/yr` : "—", eB && isNum(eB.stock.hist5) ? `${fmtSignedPct(eB.stock.hist5, 1)}/yr` : "—", "pp", "higher");
      addExpRow("Latest FY ROIC", eA?.stock.roic, eB?.stock.roic, eA ? fmtUnsignedPct(eA.stock.roic, 1) : "—", eB ? fmtUnsignedPct(eB.stock.roic, 1) : "—", "pp", "higher");
      addExpRow("Expectations Regime", null, null, eA ? eA.regime : "—", eB ? eB.regime : "—", "none", "neutral");

      table.append(thead, tbody);
      expTableWrap.replaceChildren(table);
    }

    function renderAll() {
      inputA.value = stockA.t;
      inputB.value = stockB.t;
      syncUrlAndTitle();
      renderMetaAndNotices();
      renderRadarAndPillars();
      renderReturnAnatomy();
      renderMarketExpectations();
      renderSignals();
      renderFundamentals();
    }

    function attachCombobox(input, listEl, side) {
      let opts = [];
      let hi = -1;
      let blurTimer = null;

      const close = () => {
        if (blurTimer) {
          clearTimeout(blurTimer);
          blurTimer = null;
        }
        listEl.hidden = true;
        input.setAttribute("aria-expanded", "false");
        input.removeAttribute("aria-activedescendant");
        hi = -1;
      };

      const select = (stock) => {
        missingNotices = [];
        if (side === "a") stockA = stock;
        else stockB = stock;
        close();
        renderAll();
      };

      const paint = (queryOverride) => {
        const currentStock = side === "a" ? stockA : stockB;
        const otherStock = side === "a" ? stockB : stockA;
        const query = queryOverride !== undefined ? queryOverride : input.value;
        opts = filterSuggestions(stocks, query, 8, { peerOf: otherStock, excludeSym: currentStock.sym });
        listEl.replaceChildren();
        if (!opts.length) {
          const empty = document.createElement("li");
          empty.className = "cmp-opt-empty";
          empty.textContent = "No matching ticker found.";
          listEl.append(empty);
          listEl.hidden = false;
          input.setAttribute("aria-expanded", "true");
          return;
        }
        opts.forEach((s, idx) => {
          const li = document.createElement("li");
          li.className = "cmp-opt";
          li.id = `cmp-opt-${side}-${idx}`;
          li.setAttribute("role", "option");
          li.setAttribute("aria-selected", String(idx === hi));
          const left = document.createElement("span");
          left.className = "cmp-opt-left";
          const sym = document.createElement("strong");
          sym.textContent = s.t;
          const nm = document.createElement("small");
          nm.textContent = s.n || s.sym;
          left.append(sym, nm);
          const sec = document.createElement("span");
          sec.className = "cmp-opt-sec";
          sec.textContent = s.s || "";
          li.append(left, sec);
          // Preserve desktop input focus on mousedown without hijacking mobile touch scrolling.
          li.addEventListener("mousedown", (e) => {
            e.preventDefault();
          });
          li.addEventListener("click", () => {
            select(s);
          });
          listEl.append(li);
        });
        listEl.hidden = false;
        input.setAttribute("aria-expanded", "true");
        if (hi >= 0 && hi < opts.length) {
          input.setAttribute("aria-activedescendant", `cmp-opt-${side}-${hi}`);
        } else {
          input.removeAttribute("aria-activedescendant");
        }
      };

      input.addEventListener("focus", () => {
        input.select();
        hi = -1;
        if (side === "b" && suppressFocusOpenB) {
          suppressFocusOpenB = false;
          return;
        }
        const curTicker = (side === "a" ? stockA : stockB).t;
        const isCurrent = input.value.trim().toUpperCase() === curTicker;
        paint(isCurrent ? "" : undefined);
      });
      input.addEventListener("click", () => {
        if (listEl.hidden) {
          const curTicker = (side === "a" ? stockA : stockB).t;
          const isCurrent = input.value.trim().toUpperCase() === curTicker;
          hi = -1;
          paint(isCurrent ? "" : undefined);
        }
      });
      input.addEventListener("input", () => {
        hi = 0;
        paint();
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          if (listEl.hidden) {
            const curTicker = (side === "a" ? stockA : stockB).t;
            paint(input.value.trim().toUpperCase() === curTicker ? "" : undefined);
          }
          if (opts.length) {
            hi = (hi + 1) % opts.length;
            const curTicker = (side === "a" ? stockA : stockB).t;
            paint(input.value.trim().toUpperCase() === curTicker ? "" : undefined);
          }
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          if (opts.length) {
            hi = hi <= 0 ? opts.length - 1 : hi - 1;
            const curTicker = (side === "a" ? stockA : stockB).t;
            paint(input.value.trim().toUpperCase() === curTicker ? "" : undefined);
          }
        } else if (e.key === "Enter") {
          const picked = hi >= 0 && opts[hi] ? opts[hi] : findStock(stocks, input.value) || opts[0];
          if (picked) {
            e.preventDefault();
            select(picked);
            input.blur();
          }
        } else if (e.key === "Escape") {
          close();
          input.value = side === "a" ? stockA.t : stockB.t;
          input.blur();
        }
      });
      input.addEventListener("blur", () => {
        if (blurTimer) clearTimeout(blurTimer);
        blurTimer = setTimeout(() => {
          close();
          input.value = side === "a" ? stockA.t : stockB.t;
        }, 120);
      });
    }

    attachCombobox(inputA, listA, "a");
    attachCombobox(inputB, listB, "b");

    if (swapBtn) {
      swapBtn.addEventListener("click", () => {
        missingNotices = [];
        const tmp = stockA;
        stockA = stockB;
        stockB = tmp;
        renderAll();
      });
    }

    document.querySelectorAll(".cmp-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const a = findStock(stocks, btn.dataset.pairA);
        const b = findStock(stocks, btn.dataset.pairB);
        if (a && b) {
          missingNotices = [];
          stockA = a;
          stockB = b;
          renderAll();
        }
      });
    });

    if (diffOnlyEl) {
      diffOnlyEl.addEventListener("change", () => {
        diffOnly = Boolean(diffOnlyEl.checked);
        renderFundamentals();
      });
    }

    if (copyMdBtn) {
      copyMdBtn.addEventListener("click", () => {
        const md = buildCompareMarkdown(stockA, stockB, pillarsMeta, metricsMeta, lastSignalEval, band, lastRaEval, lastExpEval);
        const flashLabel = (msg) => {
          if (copyMdTimer) clearTimeout(copyMdTimer);
          copyMdBtn.textContent = msg;
          copyMdTimer = setTimeout(() => {
            copyMdBtn.textContent = "Copy Markdown";
            copyMdTimer = null;
          }, 1600);
        };
        copyText(md).then(
          () => flashLabel("Copied ✓"),
          () => flashLabel("Copy unavailable")
        );
      });
    }

    document.querySelectorAll("#cmp-ra-horizons .cmp-h-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const h = btn.dataset.raH;
        if (!RA_HORIZONS.includes(h) || h === raHorizon) return;
        raHorizon = h;
        renderReturnAnatomy();
      });
    });

    document.querySelectorAll("#cmp-exp-horizons .cmp-h-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const h = btn.dataset.expH;
        if (!EXP_HORIZONS.includes(h)) return;
        expHorizon = h;
        expAssumptions = { ...expAssumptions, horizon: h };
        lastExpSig = JSON.stringify(expAssumptions);
        writeExpAssumptions(expAssumptions);
        renderMarketExpectations();
      });
    });

    if (expResetBtn) {
      expResetBtn.addEventListener("click", () => {
        expAssumptions = expDefaultAssumptions();
        expHorizon = expAssumptions.horizon;
        lastExpSig = JSON.stringify(expAssumptions);
        writeExpAssumptions(expAssumptions);
        renderMarketExpectations();
      });
    }

    const syncExpFromStorage = () => {
      const next = readExpAssumptions();
      const nextSig = JSON.stringify(next);
      const needsH = EXP_HORIZONS.includes(next.horizon) && next.horizon !== expHorizon;
      if (nextSig === lastExpSig && !needsH) return;
      expAssumptions = next;
      lastExpSig = nextSig;
      if (EXP_HORIZONS.includes(next.horizon)) expHorizon = next.horizon;
      renderMarketExpectations();
    };

    window.addEventListener("pageshow", syncExpFromStorage);
    window.addEventListener("storage", (ev) => {
      if (!ev.key || ev.key === EXP_STORAGE_KEY) syncExpFromStorage();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") syncExpFromStorage();
    });

    renderFilterPills();
    renderAll();

    if (focusB) {
      suppressFocusOpenB = true;
      try {
        inputB.focus({ preventScroll: true });
      } catch {
        // Ignore focus errors in restricted browsers.
      }
      suppressFocusOpenB = false;
    }

    // Parallel load of the 10 public risk-signal JSON snapshots + Return Anatomy + Market Expectations.
    const keys = Object.keys(SIGNAL_SOURCES);
    const [sigSettled, raRes, expRes] = await Promise.all([
      Promise.allSettled(keys.map((k) => fetchJson(SIGNAL_SOURCES[k]))),
      fetchJson(RETURN_ANATOMY_URL).catch(() => null),
      fetchJson(EXPECTATIONS_URL).catch(() => null),
    ]);
    const rawMap = {};
    keys.forEach((k, idx) => {
      const res = sigSettled[idx];
      rawMap[k] = res.status === "fulfilled" ? { ok: true, raw: res.value } : { ok: false, raw: null };
    });
    signalStore = buildSignalStore(rawMap);
    renderSignals();

    if (raRes && Array.isArray(raRes.stocks)) {
      raPayload = raRes;
      renderReturnAnatomy();
    } else if (raStatusEl) {
      raStatusEl.textContent = "Return Anatomy dataset is temporarily unavailable.";
    }

    if (expRes && Array.isArray(expRes.stocks)) {
      expPayload = expRes;
      renderMarketExpectations();
    } else if (expStatusEl) {
      expStatusEl.textContent = "Market Expectations dataset is temporarily unavailable.";
    }
  });
})();
