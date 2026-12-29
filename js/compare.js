/* Zero-dependency two-stock comparison page (compare.html).
   Strictly public data only: data/fundamentals_compare.json + the 10 existing public
   risk-signal JSON snapshots. Zero innerHTML, zero SheetJS/XLSX downloads, never reads
   legacy `weight` from valuation-map.json. */
(() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const FUNDAMENTALS_URL = "data/fundamentals_compare.json";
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
  const COLOR_A = "#6cd6c4";
  const COLOR_B = "#e6c38f";
  const COLOR_TYP = "#8ca3aa";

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
        stroke: isTyp ? COLOR_TYP : "#233840",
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
          stroke: "#233840",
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
            fill: "#091318",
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
              stroke: "#091318",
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
              stroke: "#091318",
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
          fill: "#b6c7cb",
          "font-size": "10",
          "font-weight": "600",
          "paint-order": "stroke",
          stroke: "#0c181e",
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

  function buildCompareMarkdown(stockA, stockB, pillarsMeta, metricsMeta, signalEval, band = 0.15) {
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

    function renderAll() {
      inputA.value = stockA.t;
      inputB.value = stockB.t;
      syncUrlAndTitle();
      renderMetaAndNotices();
      renderRadarAndPillars();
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
        const md = buildCompareMarkdown(stockA, stockB, pillarsMeta, metricsMeta, lastSignalEval, band);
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

    // Parallel load of the 10 public risk-signal JSON snapshots.
    const keys = Object.keys(SIGNAL_SOURCES);
    const settled = await Promise.allSettled(keys.map((k) => fetchJson(SIGNAL_SOURCES[k])));
    const rawMap = {};
    keys.forEach((k, idx) => {
      const res = settled[idx];
      rawMap[k] = res.status === "fulfilled" ? { ok: true, raw: res.value } : { ok: false, raw: null };
    });
    signalStore = buildSignalStore(rawMap);
    renderSignals();
  });
})();
