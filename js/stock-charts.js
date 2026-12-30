/* Zero-dependency interactive SVG charts for stock pages:
 * 1) Split-adjusted USD Share Price vs 100-day & 200-day simple moving averages
 * 2) Log-scale Peter Lynch chart (Share Price vs EPS or Net Income)
 */
(() => {
  "use strict";

  const DAY_MS = 86400000;
  const MA_RANGES = [
    ["1y", "1Y", 365],
    ["3y", "3Y", 1095],
    ["5y", "5Y", 1826],
  ];
  const LYNCH_RANGES = [
    ["5y", "5Y", 1826],
    ["10y", "10Y", 3652],
    ["15y", "15Y", 5479],
    ["max", "Max", null],
  ];
  const MAX_GAP_DAYS = 550;
  const CAGR_MIN_HORIZON_YEARS = 1.25;
  const CAGR_CAP_PCT = 65;
  const CAGR_PRICE_WINDOW_DAYS = 30;
  const CAGR_TROUGH_FRAC = 0.15;

  const isFiniteNum = value => typeof value === "number" && Number.isFinite(value);
  const isPosNum = value => isFiniteNum(value) && value > 0;
  const isIntDay = value => Number.isInteger(value) && value >= -10000 && value <= 100000;

  function dayToIso(dayInt) {
    if (!isIntDay(dayInt)) return "";
    return new Date(dayInt * DAY_MS).toISOString().slice(0, 10);
  }

  function formatDateLabel(dayInt) {
    if (!isIntDay(dayInt)) return "—";
    return new Date(dayInt * DAY_MS).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatUsd(value) {
    if (!isFiniteNum(value)) return "—";
    const abs = Math.abs(value);
    const dec = abs < 1 ? 4 : 2;
    const sign = value < 0 ? "-" : "";
    return `${sign}$${abs.toLocaleString("en-US", {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec,
    })}`;
  }

  function formatEps(value) {
    if (!isFiniteNum(value)) return "—";
    const abs = Math.abs(value);
    const minDec = abs < 0.1 && abs > 0 ? 4 : 2;
    const maxDec = abs < 0.1 && abs > 0 ? 4 : abs < 1 && abs > 0 ? 3 : 2;
    const sign = value < 0 ? "-" : "";
    return `${sign}$${abs.toLocaleString("en-US", {
      minimumFractionDigits: minDec,
      maximumFractionDigits: maxDec,
    })}`;
  }

  function formatCompactUsd(value) {
    if (!isFiniteNum(value)) return "—";
    const sign = value < 0 ? "-" : "";
    const abs = Math.abs(value);
    if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(abs >= 1e10 ? 1 : 2)}B`;
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(abs >= 1e8 ? 0 : 1)}M`;
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
    return `${sign}$${abs.toFixed(0)}`;
  }

  function formatSignedPct(value) {
    if (!isFiniteNum(value)) return "—";
    if (Math.abs(value) < 0.05) return "0.0%";
    return `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}%`;
  }

  function formatSignedPp(value) {
    if (!isFiniteNum(value)) return "—";
    if (Math.abs(value) < 0.05) return "0.0 pp";
    return `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(1)} pp`;
  }

  function medianPriceAroundDay(dArr, pArr, targetDay, windowDays = CAGR_PRICE_WINDOW_DAYS) {
    if (!Array.isArray(dArr) || !Array.isArray(pArr) || !dArr.length || dArr.length !== pArr.length) {
      return null;
    }
    if (!isFiniteNum(targetDay)) return null;
    const loDay = targetDay - windowDays;
    const hiDay = targetDay + windowDays;

    // lower_bound for loDay
    let l = 0;
    let r = dArr.length;
    while (l < r) {
      const m = (l + r) >>> 1;
      if (dArr[m] < loDay) l = m + 1;
      else r = m;
    }
    const startIdx = l;

    // upper_bound for hiDay
    l = startIdx;
    r = dArr.length;
    while (l < r) {
      const m = (l + r) >>> 1;
      if (dArr[m] <= hiDay) l = m + 1;
      else r = m;
    }
    const endIdx = l;

    if (endIdx > startIdx) {
      const vals = [];
      for (let i = startIdx; i < endIdx; i++) {
        if (isPosNum(pArr[i])) vals.push(pArr[i]);
      }
      if (vals.length) {
        vals.sort((a, b) => a - b);
        const mid = vals.length >>> 1;
        return vals.length % 2 ? vals[mid] : 0.5 * (vals[mid - 1] + vals[mid]);
      }
    }

    // Fallback: nearest single valid point within <= 45 calendar days
    const idx = nearestIndex(dArr, targetDay);
    if (idx >= 0 && idx < dArr.length && Math.abs(dArr[idx] - targetDay) <= 45 && isPosNum(pArr[idx])) {
      return pArr[idx];
    }
    return null;
  }

  function computeCagrAttribution(data, lynchBase, opts = {}) {
    const metric = opts.metric === "ni" ? "ni" : "eps";
    const rangeId = opts.rangeId || "10y";
    const minHorizonYears = isPosNum(opts.minHorizonYears) ? opts.minHorizonYears : CAGR_MIN_HORIZON_YEARS;
    const capPct = isPosNum(opts.capPct) ? opts.capPct : CAGR_CAP_PCT;
    const priceWindowDays = isPosNum(opts.priceWindowDays) ? opts.priceWindowDays : CAGR_PRICE_WINDOW_DAYS;
    const isEps = metric === "eps";

    const funds = Array.isArray(data && data.fundamentals) ? data.fundamentals : [];
    const rawMetricRows = funds
      .map(f => ({
        fy: f.fy,
        d: f.d,
        val: isEps ? f.eps : f.ni,
      }))
      .filter(f => isIntDay(f.d) && isFiniteNum(f.val));

    // Resolve earnings endpoint: prefer Yahoo TTM when finite, else latest finite FY
    let endDay = null;
    let endVal = null;
    let endLabel = "TTM";
    let endSource = "missing";
    const ttm = data && data.ttm ? data.ttm : null;
    const ttmCandidate = ttm ? (isEps ? ttm.eps : ttm.ni) : null;
    if (ttm && isIntDay(ttm.d) && isFiniteNum(ttmCandidate)) {
      endDay = ttm.d;
      endVal = ttmCandidate;
      endSource = "ttm";
      endLabel = "TTM";
    } else if (rawMetricRows.length) {
      const lastRow = rawMetricRows[rawMetricRows.length - 1];
      endDay = lastRow.d;
      endVal = lastRow.val;
      endSource = "fy";
      endLabel = `FY${lastRow.fy}`;
    }

    let ttmEqualsLastFy = false;
    if (endSource === "ttm" && rawMetricRows.length) {
      const lastRow = rawMetricRows[rawMetricRows.length - 1];
      const lastVal = lastRow.val;
      if (isFiniteNum(lastVal) && Math.abs(endVal - lastVal) <= 1e-6 * Math.max(1, Math.abs(endVal))) {
        ttmEqualsLastFy = true;
        // Avoid diluting annualized CAGR when Yahoo TTM merely repeats the last SEC 10-K.
        if (lastRow.d < endDay) {
          endDay = lastRow.d;
          endLabel = `FY${lastRow.fy}`;
        }
      }
    }

    const pDays = lynchBase && Array.isArray(lynchBase.d) ? lynchBase.d : [];
    const pVals = lynchBase && Array.isArray(lynchBase.p) ? lynchBase.p : [];
    let priceEndDay = pDays.length ? pDays[pDays.length - 1] : null;
    let priceEndVal = pVals.length ? pVals[pVals.length - 1] : null;
    let priceEndLabel = "Now";
    let priceAlignedToEnd = false;

    if (isIntDay(endDay) && isIntDay(priceEndDay) && (priceEndDay - endDay) > 45) {
      const alignedP = medianPriceAroundDay(pDays, pVals, endDay, priceWindowDays);
      if (isPosNum(alignedP)) {
        priceEndDay = endDay;
        priceEndVal = alignedP;
        priceEndLabel = endLabel;
        priceAlignedToEnd = true;
      }
    }

    if (!isPosNum(endVal) || !isIntDay(endDay) || !isIntDay(priceEndDay) || !isPosNum(priceEndVal)) {
      return {
        status: !isFiniteNum(endVal) ? "empty" : "negative_endpoint",
        metric,
        isEps,
        endDay,
        endVal,
        endLabel,
        endSource,
        ttmEqualsLastFy,
        priceEndDay,
        priceEndVal,
        priceEndLabel,
        priceAlignedToEnd,
        capPct,
        excludedShortCount: 0,
        bars: [],
        summaryBar: null,
      };
    }

    const posVals = rawMetricRows.map(r => r.val).filter(isPosNum).sort((a, b) => a - b);
    const medianPosMetric = posVals.length
      ? (posVals.length % 2 ? posVals[posVals.length >>> 1] : 0.5 * (posVals[(posVals.length >>> 1) - 1] + posVals[posVals.length >>> 1]))
      : null;

    const spec = LYNCH_RANGES.find(([id]) => id === rangeId);
    const winCutoff = spec && spec[2] ? priceEndDay - spec[2] - 190 : -Infinity;

    let excludedShortCount = 0;
    const bars = [];
    for (const f of rawMetricRows) {
      if (f.d < winCutoff) continue;
      const dtMetric = (endDay - f.d) / 365.25;
      const dtPrice = (priceEndDay - f.d) / 365.25;
      if (dtMetric < minHorizonYears || dtPrice < minHorizonYears) {
        excludedShortCount += 1;
        continue;
      }
      const basePrice = medianPriceAroundDay(pDays, pVals, f.d, priceWindowDays);
      if (!isPosNum(basePrice)) continue;

      const priceCagrRaw = (Math.pow(priceEndVal / basePrice, 1 / dtPrice) - 1) * 100;
      const priceCagr = isFiniteNum(priceCagrRaw) ? priceCagrRaw : null;
      const isLoss = !isPosNum(f.val);
      let metricCagr = null;
      if (!isLoss) {
        const metricCagrRaw = (Math.pow(endVal / f.val, 1 / dtMetric) - 1) * 100;
        metricCagr = isFiniteNum(metricCagrRaw) ? metricCagrRaw : null;
      }
      const gap = isFiniteNum(priceCagr) && isFiniteNum(metricCagr) ? priceCagr - metricCagr : null;
      const isTrough = !isLoss && isPosNum(medianPosMetric) && f.val < CAGR_TROUGH_FRAC * medianPosMetric;

      bars.push({
        fy: f.fy,
        baseDay: f.d,
        dtMetric,
        dtPrice,
        baseMetric: f.val,
        basePrice,
        priceCagr,
        metricCagr,
        gap,
        isLoss,
        isTrough,
        metricCapped: isFiniteNum(metricCagr) && Math.abs(metricCagr) > capPct,
        priceCapped: isFiniteNum(priceCagr) && Math.abs(priceCagr) > capPct,
      });
    }

    const hasValidMetricBar = bars.some(b => isFiniteNum(b.metricCagr));
    if (!bars.length || !hasValidMetricBar) {
      return {
        status: "empty",
        metric,
        isEps,
        endDay,
        endVal,
        endLabel,
        endSource,
        ttmEqualsLastFy,
        priceEndDay,
        priceEndVal,
        priceEndLabel,
        priceAlignedToEnd,
        capPct,
        excludedShortCount,
        bars,
        summaryBar: null,
      };
    }

    const anchorYears = rangeId === "5y" ? 5 : (rangeId === "15y" ? 15 : 10);
    let summaryBar = null;
    let bestDist = Infinity;
    for (const b of bars) {
      if (!isFiniteNum(b.gap)) continue;
      const dist = Math.abs(b.dtMetric - anchorYears);
      if (dist < bestDist) {
        bestDist = dist;
        summaryBar = b;
      }
    }

    return {
      status: "ready",
      metric,
      isEps,
      endDay,
      endVal,
      endLabel,
      endSource,
      ttmEqualsLastFy,
      priceEndDay,
      priceEndVal,
      priceEndLabel,
      priceAlignedToEnd,
      capPct,
      excludedShortCount,
      bars,
      summaryBar,
    };
  }

  function formatPe(value) {
    if (!isPosNum(value)) return "—";
    if (value >= 100) return `${value.toFixed(0)}×`;
    return `${value.toFixed(1)}×`;
  }

  function formatAxisPrice(value) {
    if (!isPosNum(value)) return "";
    if (value >= 1000) return `$${Math.round(value).toLocaleString("en-US")}`;
    if (value >= 10) return `$${value.toFixed(value % 1 === 0 ? 0 : 1)}`;
    if (value >= 1) return `$${value.toFixed(value % 1 === 0 ? 0 : 2)}`;
    if (value >= 0.1) return `$${value.toFixed(2)}`;
    if (value >= 0.01) return `$${value.toFixed(3)}`;
    return `$${value.toFixed(4)}`;
  }

  function formatAxisCompact(value) {
    if (!isPosNum(value)) return "";
    if (value >= 1e12) return `$${+(value / 1e12).toFixed(1)}T`;
    if (value >= 1e9) return `$${+(value / 1e9).toFixed(value >= 1e10 ? 0 : 1)}B`;
    if (value >= 1e6) return `$${+(value / 1e6).toFixed(value >= 1e7 ? 0 : 1)}M`;
    if (value >= 1e3) return `$${+(value / 1e3).toFixed(0)}K`;
    return `$${value.toFixed(0)}`;
  }

  function validateSeriesBlock(block, minLen) {
    if (!block || typeof block !== "object") return false;
    if (!Array.isArray(block.d) || !Array.isArray(block.p)) return false;
    if (block.d.length !== block.p.length || block.d.length < minLen || block.d.length > 20000) return false;
    for (let i = 0; i < block.d.length; i++) {
      if (!isIntDay(block.d[i]) || !isPosNum(block.p[i])) return false;
      if (i > 0 && block.d[i] <= block.d[i - 1]) return false;
    }
    return true;
  }

  function validate(data) {
    if (!data || typeof data !== "object" || data.schema_version !== 1) return false;
    if (typeof data.symbol !== "string" || !data.symbol.trim()) return false;
    if (typeof data.ticker !== "string" || !data.ticker.trim()) return false;
    if (typeof data.as_of !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.as_of)) return false;
    if (!validateSeriesBlock(data.daily, 2)) return false;
    if (!validateSeriesBlock(data.weekly, 0)) return false;
    if (data.weekly.d.length && data.weekly.d[data.weekly.d.length - 1] >= data.daily.d[0]) return false;
    if (dayToIso(data.daily.d[data.daily.d.length - 1]) !== data.as_of) return false;
    if (!Array.isArray(data.fundamentals)) return false;
    for (let i = 0; i < data.fundamentals.length; i++) {
      const f = data.fundamentals[i];
      if (!f || typeof f !== "object") return false;
      if (!Number.isInteger(f.fy) || !isIntDay(f.d)) return false;
      if (f.eps !== null && !isFiniteNum(f.eps)) return false;
      if (f.ni !== null && !isFiniteNum(f.ni)) return false;
      if (i > 0 && f.d < data.fundamentals[i - 1].d) return false;
    }
    if (data.ttm !== null && data.ttm !== undefined) {
      if (typeof data.ttm !== "object" || !isIntDay(data.ttm.d)) return false;
      const hasEps = data.ttm.eps !== null && data.ttm.eps !== undefined;
      const hasNi = data.ttm.ni !== null && data.ttm.ni !== undefined;
      if (hasEps && !isFiniteNum(data.ttm.eps)) return false;
      if (hasNi && !isFiniteNum(data.ttm.ni)) return false;
      if (!hasEps && !hasNi) return false;
    }
    if (!data.summary || typeof data.summary !== "object" || !isPosNum(data.summary.price)) return false;
    return true;
  }

  function computeSma(prices, window) {
    const out = new Array(prices.length).fill(null);
    if (!Number.isInteger(window) || window <= 0 || prices.length < window) return out;
    let sum = 0;
    for (let i = 0; i < prices.length; i++) {
      sum += prices[i];
      if (i >= window) sum -= prices[i - window];
      if (i >= window - 1) out[i] = sum / window;
    }
    return out;
  }

  function sliceDaily(daily, ma100, ma200, rangeId) {
    const spec = MA_RANGES.find(([id]) => id === rangeId);
    const days = spec ? spec[2] : 1095;
    const n = daily.d.length;
    if (n <= 2) {
      return { d: daily.d.slice(), p: daily.p.slice(), ma100: ma100.slice(), ma200: ma200.slice() };
    }
    const cutoff = daily.d[n - 1] - days;
    let start = daily.d.findIndex(day => day >= cutoff);
    if (start < 0) start = 0;
    if (n - start < 2) start = Math.max(0, n - 2);
    return {
      d: daily.d.slice(start),
      p: daily.p.slice(start),
      ma100: ma100.slice(start),
      ma200: ma200.slice(start),
    };
  }

  function buildLynchSeries(data) {
    // Combine weekly pre-history with weekly-sampled recent daily closes (always preserving final close).
    const dOut = data.weekly.d.slice();
    const pOut = data.weekly.p.slice();
    const dd = data.daily.d;
    const dp = data.daily.p;
    const step = 5; // ~1 trading week
    for (let i = 0; i < dd.length; i += step) {
      if (!dOut.length || dd[i] > dOut[dOut.length - 1]) {
        dOut.push(dd[i]);
        pOut.push(dp[i]);
      }
    }
    const lastIdx = dd.length - 1;
    if (lastIdx >= 0 && (!dOut.length || dd[lastIdx] > dOut[dOut.length - 1])) {
      dOut.push(dd[lastIdx]);
      pOut.push(dp[lastIdx]);
    }
    return { d: dOut, p: pOut };
  }

  function niceLogTicks(minVal, maxVal) {
    if (!isPosNum(minVal) || !isPosNum(maxVal) || maxVal <= minVal) return [];
    const logMin = Math.log10(minVal);
    const logMax = Math.log10(maxVal);
    const span = logMax - logMin;
    const mults = span < 0.7 ? [1, 1.5, 2, 3, 5, 7] : span < 1.8 ? [1, 2, 5] : span < 3.6 ? [1, 2, 5] : [1];
    const startPow = Math.floor(logMin) - 1;
    const endPow = Math.ceil(logMax) + 1;
    const ticks = [];
    for (let p = startPow; p <= endPow; p++) {
      const base = Math.pow(10, p);
      for (const m of mults) {
        const val = m * base;
        if (val >= minVal * 0.999 && val <= maxVal * 1.001) {
          ticks.push(val);
        }
      }
    }
    // Thin ticks if dense so labels never overlap.
    if (ticks.length > 8) {
      const major = ticks.filter(v => {
        const exp = Math.log10(v);
        return Math.abs(exp - Math.round(exp)) < 1e-6;
      });
      if (major.length >= 2) return major;
      const keep = [];
      const stride = Math.ceil(ticks.length / 7);
      for (let i = 0; i < ticks.length; i += stride) keep.push(ticks[i]);
      return keep;
    }
    return ticks;
  }

  function computeLockedLogScale(priceVals, metricVals) {
    const pLogs = priceVals.filter(isPosNum).map(Math.log10);
    const mLogs = metricVals.filter(isPosNum).map(Math.log10);
    if (!pLogs.length) return null;
    const pMin = Math.min(...pLogs);
    const pMax = Math.max(...pLogs);
    if (!mLogs.length) {
      const pad = Math.max(0.12, (pMax - pMin) * 0.08);
      return { pLogMin: pMin - pad, pLogMax: pMax + pad, mLogMin: 0, mLogMax: 1, offset: 0 };
    }
    const mMin = Math.min(...mLogs);
    const mMax = Math.max(...mLogs);
    // Anchor using median log10(price / metric) across overlapping positive pairs when possible.
    const ratios = [];
    const n = Math.min(priceVals.length, metricVals.length);
    for (let i = 0; i < n; i++) {
      if (isPosNum(priceVals[i]) && isPosNum(metricVals[i])) {
        ratios.push(Math.log10(priceVals[i] / metricVals[i]));
      }
    }
    ratios.sort((a, b) => a - b);
    const offset = ratios.length
      ? (ratios.length % 2 ? ratios[(ratios.length - 1) >> 1] : 0.5 * (ratios[(ratios.length >> 1) - 1] + ratios[ratios.length >> 1]))
      : (0.5 * (pMin + pMax) - 0.5 * (mMin + mMax));

    // Union range in price-equivalent log space guarantees identical pixel height per decade.
    const uMin = Math.min(pMin, mMin + offset);
    const uMax = Math.max(pMax, mMax + offset);
    const pad = Math.max(0.08, (uMax - uMin) * 0.08);
    const pLogMin = uMin - pad;
    const pLogMax = uMax + pad;
    return {
      pLogMin,
      pLogMax,
      mLogMin: pLogMin - offset,
      mLogMax: pLogMax - offset,
      offset,
    };
  }

  function interpolateAnnualSeries(points, targetDays) {
    // points: sorted [{d, val, fy}], val may be null/<=0.
    // Never bridge across a non-positive loss year or a gap > MAX_GAP_DAYS.
    const out = new Array(targetDays.length).fill(null);
    if (!points.length || !targetDays.length) return out;
    const validSegs = [];
    let cur = [];
    for (const pt of points) {
      if (isPosNum(pt.val)) {
        if (cur.length && (pt.d - cur[cur.length - 1].d) > MAX_GAP_DAYS) {
          validSegs.push(cur);
          cur = [pt];
        } else {
          cur.push(pt);
        }
      } else {
        if (cur.length) {
          validSegs.push(cur);
          cur = [];
        }
      }
    }
    if (cur.length) validSegs.push(cur);

    for (const seg of validSegs) {
      if (seg.length === 1) {
        const pt = seg[0];
        let bestIdx = -1;
        let bestDist = Infinity;
        for (let i = 0; i < targetDays.length; i++) {
          const dist = Math.abs(targetDays[i] - pt.d);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0 && bestDist <= 14) out[bestIdx] = pt.val;
        continue;
      }
      const dStart = seg[0].d;
      const dEnd = seg[seg.length - 1].d;
      let j = 0;
      for (let i = 0; i < targetDays.length; i++) {
        const td = targetDays[i];
        if (td < dStart || td > dEnd) continue;
        while (j < seg.length - 2 && seg[j + 1].d < td) j++;
        const a = seg[j];
        const b = seg[j + 1];
        if (b.d <= a.d) continue;
        const frac = (td - a.d) / (b.d - a.d);
        // Log-linear interpolation is visually straight on a log chart and preserves CAGR slope.
        out[i] = Math.exp(Math.log(a.val) + (Math.log(b.val) - Math.log(a.val)) * frac);
      }
    }
    return out;
  }

  function trendLabel(price, ma100, ma200) {
    if (!isPosNum(ma100) || !isPosNum(ma200)) return "Warming up";
    if (price >= ma100 && price >= ma200) return "Above 100 & 200 MA";
    if (price < ma100 && price < ma200) return "Below 100 & 200 MA";
    return price >= ma100 ? "Above 100 · Below 200" : "Below 100 · Above 200";
  }

  function sanitizeSlug(raw) {
    return String(raw || "")
      .trim()
      .toUpperCase()
      .replace(/[:/\\\s]+/g, "-")
      .replace(/[^A-Z0-9._-]/g, "");
  }

  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function svgNode(tag, attrs, text) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function nearestIndex(arr, target) {
    let lo = 0;
    let hi = arr.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (arr[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(arr[lo - 1] - target) < Math.abs(arr[lo] - target)) return lo - 1;
    return lo;
  }

  function mountCharts(container, data) {
    const ma100All = computeSma(data.daily.p, 100);
    const ma200All = computeSma(data.daily.p, 200);
    const lynchBase = buildLynchSeries(data);

    const totalLynchDays = lynchBase.d.length >= 2
      ? lynchBase.d[lynchBase.d.length - 1] - lynchBase.d[0]
      : 0;
    const defaultLynchRange = totalLynchDays >= 2190 ? "10y" : "max";
    const posEpsCount = data.fundamentals.filter(f => isPosNum(f.eps)).length;
    const posNiCount = data.fundamentals.filter(f => isPosNum(f.ni)).length;
    const recentFunds = data.fundamentals.slice(-3);
    const recentEpsMissing = recentFunds.length >= 2 && recentFunds.every(f => f.eps === null) && recentFunds.some(f => f.ni !== null);
    const defaultLynchMetric = ((posEpsCount < 2 || recentEpsMissing) && posNiCount >= 2) ? "ni" : "eps";

    const state = {
      maRange: "3y",
      showMa100: true,
      showMa200: true,
      maLog: false,
      lynchMetric: defaultLynchMetric, // "eps" | "ni"
      lynchMultiple: isPosNum(data.summary.median_pe) ? "med75" : "15", // "med75" | "15"
      lynchRange: defaultLynchRange,
    };

    const observers = [];
    const clearObservers = () => {
      while (observers.length) observers.pop().disconnect();
    };

    function createMaCard() {
      const card = node("article", "stock-chart-card");
      const head = node("div", "stock-chart-head");
      const titles = node("div", "stock-chart-titles");
      titles.append(
        node("h3", "", `${data.ticker} price vs. 100 & 200-day moving averages`),
        node("p", "stock-chart-sub", `Split-adjusted USD daily close · As of ${formatDateLabel(data.daily.d[data.daily.d.length - 1])}`)
      );

      const controls = node("div", "stock-chart-controls");
      const rangeGrp = node("div", "comm-ranges");
      rangeGrp.setAttribute("role", "group");
      rangeGrp.setAttribute("aria-label", "Moving average timeframe");
      MA_RANGES.forEach(([id, label]) => {
        const btn = node("button", `comm-pill comm-pill-sm${state.maRange === id ? " active" : ""}`, label);
        btn.type = "button";
        btn.dataset.maRange = id;
        btn.setAttribute("aria-pressed", String(state.maRange === id));
        btn.addEventListener("click", () => {
          if (state.maRange === id) return;
          state.maRange = id;
          render();
        });
        rangeGrp.append(btn);
      });

      const toggleGrp = node("div", "comm-toggles");
      toggleGrp.setAttribute("role", "group");
      toggleGrp.setAttribute("aria-label", "Moving average overlays");
      [
        ["showMa100", "100 MA", "ma100"],
        ["showMa200", "200 MA", "ma200"],
        ["maLog", "Log scale", "log"],
      ].forEach(([prop, label, id]) => {
        const btn = node("button", `comm-pill comm-pill-sm${state[prop] ? " active" : ""}`, label);
        btn.type = "button";
        btn.dataset.maToggle = id;
        btn.setAttribute("aria-pressed", String(state[prop]));
        btn.addEventListener("click", () => {
          state[prop] = !state[prop];
          render();
        });
        toggleGrp.append(btn);
      });

      controls.append(rangeGrp, toggleGrp);
      head.append(titles, controls);
      card.append(head);

      // 4 KPI tiles
      const lastIdx = data.daily.d.length - 1;
      const ltPrice = data.daily.p[lastIdx];
      const lt100 = ma100All[lastIdx];
      const lt200 = ma200All[lastIdx];
      const gap100 = isPosNum(lt100) ? ((ltPrice / lt100 - 1) * 100) : null;
      const gap200 = isPosNum(lt200) ? ((ltPrice / lt200 - 1) * 100) : null;

      const kpis = node("div", "stock-chart-kpis");
      const addKpi = (lbl, val, detail, cls) => {
        const box = node("div", "macro-summary-card");
        box.append(
          node("div", "macro-summary-label", lbl),
          node("div", "macro-summary-value", val),
          node("div", `macro-summary-detail ${cls || ""}`.trim(), detail)
        );
        kpis.append(box);
      };
      addKpi("Latest close", formatUsd(ltPrice), formatDateLabel(data.daily.d[lastIdx]));
      addKpi(
        "100-day MA",
        formatUsd(lt100),
        gap100 !== null ? `${formatSignedPct(gap100)} vs 100 MA` : "Needs 100 sessions",
        gap100 !== null ? (gap100 >= 0 ? "comm-pos" : "comm-neg") : ""
      );
      addKpi(
        "200-day MA",
        formatUsd(lt200),
        gap200 !== null ? `${formatSignedPct(gap200)} vs 200 MA` : "Needs 200 sessions",
        gap200 !== null ? (gap200 >= 0 ? "comm-pos" : "comm-neg") : ""
      );
      addKpi("Trend regime", trendLabel(ltPrice, lt100, lt200), isPosNum(lt100) && isPosNum(lt200) ? (lt100 >= lt200 ? "100 MA ≥ 200 MA" : "100 MA < 200 MA") : "Short history");
      card.append(kpis);

      const legend = node("div", "comm-legend stock-chart-legend");
      legend.append(node("span", "sc-lg-price", "Price"));
      if (state.showMa100) legend.append(node("span", "sc-lg-ma100", "100-day MA"));
      if (state.showMa200) legend.append(node("span", "sc-lg-ma200", "200-day MA"));
      card.append(legend);

      const plot = node("div", "stock-chart-plot");
      const readout = node("p", "fx-readout stock-chart-readout");
      readout.setAttribute("aria-live", "polite");
      card.append(plot, readout);

      const sliced = sliceDaily(data.daily, ma100All, ma200All, state.maRange);
      const last = sliced.d.length - 1;
      let selected = last;

      const draw = () => {
        const width = Math.max(260, plot.clientWidth || 900);
        const height = width < 560 ? 250 : 310;
        const left = width < 560 ? 52 : 66;
        const right = width - 16;
        const top = 16;
        const bottom = height - 28;

        const svg = svgNode("svg", {
          viewBox: `0 0 ${width} ${height}`,
          role: "img",
          tabindex: "0",
          "aria-label": `${data.ticker} share price with 100-day and 200-day moving averages. Use mouse, touch, or arrow keys to inspect.`,
        });
        const gradId = `sc-ma-fill-${sanitizeSlug(data.ticker)}`;
        const defs = svgNode("defs", {});
        const grad = svgNode("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
        grad.append(
          svgNode("stop", { offset: "0%", "stop-color": "var(--chart-price, #dceae6)", "stop-opacity": "0.14" }),
          svgNode("stop", { offset: "100%", "stop-color": "var(--chart-price, #dceae6)", "stop-opacity": "0" })
        );
        defs.append(grad);
        svg.append(
          defs,
          svgNode("title", {}, `${data.ticker} price and moving averages (${formatDateLabel(sliced.d[0])} to ${formatDateLabel(sliced.d[last])})`),
          svgNode("desc", {}, `Interactive chart comparing daily split-adjusted USD share price against 100-day and 200-day simple moving averages.`)
        );

        const allVals = sliced.p.slice();
        if (state.showMa100) sliced.ma100.forEach(v => { if (isPosNum(v)) allVals.push(v); });
        if (state.showMa200) sliced.ma200.forEach(v => { if (isPosNum(v)) allVals.push(v); });

        const dStart = sliced.d[0];
        const spanD = Math.max(1, sliced.d[last] - dStart);
        const x = day => left + ((day - dStart) / spanD) * (right - left);

        let y;
        let ticks = [];
        if (state.maLog) {
          const minL = Math.log10(Math.min(...allVals));
          const maxL = Math.log10(Math.max(...allVals));
          const pad = Math.max(0.05, (maxL - minL) * 0.08);
          const yMinL = minL - pad;
          const yMaxL = maxL + pad;
          y = v => bottom - ((Math.log10(v) - yMinL) / (yMaxL - yMinL || 1)) * (bottom - top);
          ticks = niceLogTicks(Math.pow(10, yMinL), Math.pow(10, yMaxL));
        } else {
          const minR = Math.min(...allVals);
          const maxR = Math.max(...allVals);
          const pad = (maxR - minR || Math.abs(maxR) || 1) * 0.08;
          const yMin = Math.max(0, minR - pad);
          const yMax = maxR + pad;
          y = v => bottom - ((v - yMin) / (yMax - yMin || 1)) * (bottom - top);
          for (let i = 0; i <= 4; i++) ticks.push(yMin + (i * (yMax - yMin)) / 4);
        }

        ticks.forEach(v => {
          const py = y(v);
          svg.append(
            svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }),
            svgNode("text", { x: left - 8, y: py + 4, "text-anchor": "end" }, formatAxisPrice(v))
          );
        });

        const xCount = width < 520 ? 3 : 6;
        for (let i = 0; i < xCount; i++) {
          const day = dStart + (spanD * i) / (xCount - 1);
          const dtObj = new Date(day * DAY_MS);
          const lbl = spanD < 1500
            ? dtObj.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" })
            : String(dtObj.getUTCFullYear());
          svg.append(
            svgNode("text", {
              x: x(day),
              y: height - 6,
              "text-anchor": i === 0 ? "start" : i === xCount - 1 ? "end" : "middle",
            }, lbl)
          );
        }

        const buildPath = arr => {
          let d = "";
          let on = false;
          for (let i = 0; i < arr.length; i++) {
            const v = arr[i];
            if (!isPosNum(v)) { on = false; continue; }
            d += `${on ? "L" : "M"}${x(sliced.d[i]).toFixed(1)},${y(v).toFixed(1)}`;
            on = true;
          }
          return d;
        };

        const pricePath = buildPath(sliced.p);
        const areaPath = `${pricePath}L${x(sliced.d[last]).toFixed(1)},${bottom.toFixed(1)}L${x(sliced.d[0]).toFixed(1)},${bottom.toFixed(1)}Z`;
        svg.append(svgNode("path", { d: areaPath, fill: `url(#${gradId})` }));
        svg.append(svgNode("path", { d: pricePath, class: "fx-path sc-price" }));

        if (state.showMa200) {
          const p200 = buildPath(sliced.ma200);
          if (p200) svg.append(svgNode("path", { d: p200, class: "fx-path sc-ma200" }));
        }
        if (state.showMa100) {
          const p100 = buildPath(sliced.ma100);
          if (p100) svg.append(svgNode("path", { d: p100, class: "fx-path sc-ma100" }));
        }

        const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
        const dotP = svgNode("circle", { r: "4", class: "sc-dot sc-dot-price" });
        const dot100 = svgNode("circle", { r: "3.5", class: "sc-dot sc-dot-ma100" });
        const dot200 = svgNode("circle", { r: "3.5", class: "sc-dot sc-dot-ma200" });
        svg.append(cursor, dot200, dot100, dotP);

        const updateReadout = idx => {
          selected = Math.max(0, Math.min(last, idx));
          const px = x(sliced.d[selected]);
          const pv = sliced.p[selected];
          const m100 = sliced.ma100[selected];
          const m200 = sliced.ma200[selected];

          cursor.setAttribute("x1", px);
          cursor.setAttribute("x2", px);
          dotP.setAttribute("cx", px);
          dotP.setAttribute("cy", y(pv));
          if (state.showMa100 && isPosNum(m100)) {
            dot100.setAttribute("cx", px);
            dot100.setAttribute("cy", y(m100));
            dot100.removeAttribute("visibility");
          } else {
            dot100.setAttribute("visibility", "hidden");
          }
          if (state.showMa200 && isPosNum(m200)) {
            dot200.setAttribute("cx", px);
            dot200.setAttribute("cy", y(m200));
            dot200.removeAttribute("visibility");
          } else {
            dot200.setAttribute("visibility", "hidden");
          }

          const parts = [formatDateLabel(sliced.d[selected]), `Close ${formatUsd(pv)}`];
          if (state.showMa100) {
            parts.push(isPosNum(m100) ? `100 MA ${formatUsd(m100)} (${formatSignedPct((pv / m100 - 1) * 100)})` : "100 MA —");
          }
          if (state.showMa200) {
            parts.push(isPosNum(m200) ? `200 MA ${formatUsd(m200)} (${formatSignedPct((pv / m200 - 1) * 100)})` : "200 MA —");
          }
          readout.textContent = parts.join(" · ");
        };

        const handlePointer = event => {
          const bounds = svg.getBoundingClientRect();
          const px = ((event.clientX - bounds.left) / (bounds.width || 1)) * width;
          const targetDay = dStart + ((px - left) / (right - left || 1)) * spanD;
          updateReadout(nearestIndex(sliced.d, targetDay));
        };
        svg.addEventListener("pointermove", handlePointer);
        svg.addEventListener("pointerdown", handlePointer);
        svg.addEventListener("keydown", event => {
          const next = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: last }[event.key];
          if (next !== undefined) {
            event.preventDefault();
            updateReadout(next);
          }
        });

        plot.replaceChildren(svg);
        updateReadout(selected);
      };

      draw();
      if (typeof ResizeObserver !== "undefined") {
        let prevW = plot.clientWidth;
        const obs = new ResizeObserver(() => {
          if (Math.abs(plot.clientWidth - prevW) > 2) {
            prevW = plot.clientWidth;
            draw();
          }
        });
        obs.observe(plot);
        observers.push(obs);
      }
      return card;
    }

    function createLynchCard() {
      const card = node("article", "stock-chart-card");
      const isEps = state.lynchMetric === "eps";
      const hasMedianPe = isPosNum(data.summary.median_pe);
      const medBuf = hasMedianPe ? data.summary.median_pe * 0.75 : null;
      const anchorK = state.lynchMultiple === "med75" && isPosNum(medBuf) ? medBuf : 15;

      const head = node("div", "stock-chart-head");
      const titles = node("div", "stock-chart-titles");
      titles.append(
        node("h3", "", `${data.ticker} log Peter Lynch chart (${isEps ? "Price vs. EPS" : "Price vs. Net Income"})`),
        node(
          "p",
          "stock-chart-sub",
          isEps
            ? `Log scale · Aligned at ${state.lynchMultiple === "med75" && isPosNum(medBuf) ? `${anchorK.toFixed(1)}× (0.75× median)` : "15×"} EPS · Equal height = equal % move`
            : "Log scale · Locked-decade dual axes · Parallel slopes = identical growth rates"
        )
      );

      const controls = node("div", "stock-chart-controls");

      const metricGrp = node("div", "comm-ranges");
      metricGrp.setAttribute("role", "group");
      metricGrp.setAttribute("aria-label", "Earnings metric");
      [
        ["eps", "EPS"],
        ["ni", "Net Income"],
      ].forEach(([id, label]) => {
        const btn = node("button", `comm-pill comm-pill-sm${state.lynchMetric === id ? " active" : ""}`, label);
        btn.type = "button";
        btn.dataset.lynchMetric = id;
        btn.setAttribute("aria-pressed", String(state.lynchMetric === id));
        btn.addEventListener("click", () => {
          if (state.lynchMetric === id) return;
          state.lynchMetric = id;
          render();
        });
        metricGrp.append(btn);
      });
      controls.append(metricGrp);

      if (isEps) {
        const multGrp = node("div", "comm-toggles");
        multGrp.setAttribute("role", "group");
        multGrp.setAttribute("aria-label", "EPS alignment multiple");
        const opts = [];
        if (hasMedianPe) opts.push(["med75", `0.75× Med (${medBuf.toFixed(1)}×)`]);
        opts.push(["15", "15× EPS"]);
        opts.forEach(([id, label]) => {
          const btn = node("button", `comm-pill comm-pill-sm${state.lynchMultiple === id ? " active" : ""}`, label);
          btn.type = "button";
          btn.dataset.lynchMultiple = id;
          btn.setAttribute("aria-pressed", String(state.lynchMultiple === id));
          btn.addEventListener("click", () => {
            if (state.lynchMultiple === id) return;
            state.lynchMultiple = id;
            render();
          });
          multGrp.append(btn);
        });
        controls.append(multGrp);
      }

      const rangeGrp = node("div", "comm-ranges");
      rangeGrp.setAttribute("role", "group");
      rangeGrp.setAttribute("aria-label", "Lynch chart timeframe");
      LYNCH_RANGES.forEach(([id, label]) => {
        const btn = node("button", `comm-pill comm-pill-sm${state.lynchRange === id ? " active" : ""}`, label);
        btn.type = "button";
        btn.dataset.lynchRange = id;
        btn.setAttribute("aria-pressed", String(state.lynchRange === id));
        btn.addEventListener("click", () => {
          if (state.lynchRange === id) return;
          state.lynchRange = id;
          render();
        });
        rangeGrp.append(btn);
      });
      controls.append(rangeGrp);

      head.append(titles, controls);
      card.append(head);

      // Slice price history for selected Lynch range.
      const spec = LYNCH_RANGES.find(([id]) => id === state.lynchRange);
      const latestDay = lynchBase.d[lynchBase.d.length - 1];
      const cutoff = spec && spec[2] ? latestDay - spec[2] : -Infinity;
      let startIdx = lynchBase.d.findIndex(day => day >= cutoff);
      if (startIdx < 0) startIdx = 0;
      const pDays = lynchBase.d.slice(startIdx);
      const pVals = lynchBase.p.slice(startIdx);

      // Prepare annual earnings points inside (and one point just prior to) window for continuity.
      const allFund = data.fundamentals
        .map(f => ({ fy: f.fy, d: f.d, val: isEps ? f.eps : f.ni, eps: f.eps, ni: f.ni }))
        .filter(f => f.val !== null);

      const posTotalCount = allFund.filter(f => isPosNum(f.val)).length;
      if (posTotalCount < 2) {
        const empty = node("div", "stock-chart-empty");
        empty.append(
          node("strong", "", `Log ${isEps ? "EPS" : "Net Income"} chart unavailable`),
          node(
            "p",
            "",
            `Only ${posTotalCount} positive annual ${isEps ? "EPS" : "net income"} fiscal year${posTotalCount === 1 ? "" : "s"} in the SEC dataset (at least 2 positive years are required for a meaningful log comparison).`
          )
        );
        card.append(empty);
        return card;
      }

      const winStartDay = pDays[0];
      const winEndDay = pDays[pDays.length - 1];
      // Include one immediately preceding fiscal year for accurate window-start interpolation.
      const priorIdx = allFund.reduce((acc, f, idx) => (f.d < winStartDay ? idx : acc), -1);
      const fundSlice = allFund.filter((f, idx) => (f.d >= winStartDay && f.d <= winEndDay + 45) || idx === priorIdx);
      const visFund = allFund.filter(f => f.d >= winStartDay && f.d <= winEndDay + 45);
      const lossPoints = visFund.filter(f => !isPosNum(f.val));
      const posPoints = visFund.filter(f => isPosNum(f.val));

      // Yahoo TTM endpoint (EPS or USD-only Net Income).
      const ttmVal = data.ttm ? (isEps ? data.ttm.eps : data.ttm.ni) : null;
      const ttmDay = data.ttm ? data.ttm.d : null;
      const hasTtm = isFiniteNum(ttmVal) && isIntDay(ttmDay);
      const hasPosTtm = isPosNum(ttmVal) && isIntDay(ttmDay);
      const interpVals = interpolateAnnualSeries(fundSlice, pDays);

      // Summary KPI pills for Lynch chart
      const latestFundPos = allFund.slice().reverse().find(f => isPosNum(f.val));
      const latestPrice = pVals[pVals.length - 1];
      const currentEpsForPe = isEps && hasPosTtm
        ? ttmVal
        : (latestFundPos && isEps ? latestFundPos.val : null);
      const currentPe = isPosNum(currentEpsForPe) ? latestPrice / currentEpsForPe : null;

      let cagrText = "—";
      let cagrDetail = "Needs ≥2 positive FYs";
      if (posPoints.length >= 2) {
        const firstP = posPoints[0];
        const lastP = posPoints[posPoints.length - 1];
        const yrs = (lastP.d - firstP.d) / 365.25;
        if (yrs >= 0.8 && firstP.val > 0 && lastP.val > 0) {
          const cagr = (Math.pow(lastP.val / firstP.val, 1 / yrs) - 1) * 100;
          cagrText = formatSignedPct(cagr);
          cagrDetail = `FY${firstP.fy}–FY${lastP.fy} (${Math.round(yrs)}Y)`;
        }
      }

      const kpis = node("div", "stock-chart-kpis");
      const addKpi = (lbl, val, detail, cls) => {
        const box = node("div", "macro-summary-card");
        box.append(
          node("div", "macro-summary-label", lbl),
          node("div", "macro-summary-value", val),
          node("div", `macro-summary-detail ${cls || ""}`.trim(), detail)
        );
        kpis.append(box);
      };
      if (isEps) {
        addKpi(
          hasPosTtm ? "Implied P/E (TTM)" : "Implied P/E (FY)",
          formatPe(currentPe),
          hasPosTtm ? `TTM EPS ${formatEps(ttmVal)} (Yahoo)` : (latestFundPos ? `FY${latestFundPos.fy} EPS ${formatEps(latestFundPos.val)}` : "Loss / N/A")
        );
        addKpi(
          "Hist. median P/E",
          hasMedianPe ? formatPe(data.summary.median_pe) : "—",
          hasMedianPe ? `${data.summary.median_pe_years} positive fiscal years` : "Needs ≥3 positive years"
        );
      } else {
        const lastNi = allFund[allFund.length - 1];
        if (hasTtm) {
          addKpi(
            "TTM Net Income",
            formatCompactUsd(ttmVal),
            `Yahoo TTM · FY${lastNi.fy} ${formatCompactUsd(lastNi.val)}`,
            ttmVal > 0 ? "comm-pos" : "comm-neg"
          );
        } else {
          addKpi(
            `Latest FY${lastNi.fy} NI`,
            formatCompactUsd(lastNi.val),
            isPosNum(lastNi.val) ? "Profitable year" : "Loss year",
            isPosNum(lastNi.val) ? "comm-pos" : "comm-neg"
          );
        }
        addKpi(
          "Positive FYs (view)",
          `${posPoints.length}/${visFund.length}`,
          lossPoints.length ? `${lossPoints.length} loss year${lossPoints.length === 1 ? "" : "s"}` : "No loss years",
          lossPoints.length ? "comm-neg" : "comm-pos"
        );
      }
      addKpi(isEps ? "EPS CAGR (view)" : "Net Income CAGR", cagrText, cagrDetail);
      addKpi(
        isEps ? "Anchor multiple" : "Axis scaling",
        isEps ? `${state.lynchMultiple === "med75" && isPosNum(medBuf) ? anchorK.toFixed(1) : "15.0"}×` : "Locked decades",
        isEps
          ? (state.lynchMultiple === "med75" && isPosNum(medBuf)
              ? `25% buffer below ${data.summary.median_pe.toFixed(1)}× median`
              : "Classic Peter Lynch 15× rule")
          : "Equal slope = equal growth rate"
      );
      card.append(kpis);

      const legend = node("div", "comm-legend stock-chart-legend");
      legend.append(
        node("span", "sc-lg-price", "Share price ($)"),
        node("span", "sc-lg-earn", isEps ? `${state.lynchMultiple === "med75" && isPosNum(medBuf) ? anchorK.toFixed(1) : "15"}× EPS (SEC FY)` : "Net Income (SEC FY)")
      );
      if (hasPosTtm) legend.append(node("span", "sc-lg-ttm", isEps ? "TTM EPS (Yahoo)" : "TTM Net Income (Yahoo)"));
      if (lossPoints.length) legend.append(node("span", "sc-lg-loss", `Loss year (${lossPoints.length})`));
      if (isEps) {
        legend.append(
          node("span", "sc-lg-cheap", "Below anchor"),
          node("span", "sc-lg-rich", "Above anchor")
        );
      }
      card.append(legend);

      const plot = node("div", "stock-chart-plot");
      const readout = node("p", "fx-readout stock-chart-readout");
      readout.setAttribute("aria-live", "polite");
      card.append(plot, readout);

      const last = pDays.length - 1;
      let selected = last;

      const draw = () => {
        const width = Math.max(260, plot.clientWidth || 900);
        const height = width < 560 ? 275 : 340;
        const left = width < 560 ? 50 : 66;
        const right = width < 560 ? width - 54 : width - 70;
        const top = 16;
        const bottom = height - (lossPoints.length ? 36 : 28);

        const svg = svgNode("svg", {
          viewBox: `0 0 ${width} ${height}`,
          role: "img",
          tabindex: "0",
          "aria-label": `${data.ticker} log Peter Lynch chart comparing share price to ${isEps ? "earnings per share" : "net income"}. Use mouse, touch, or arrow keys to inspect.`,
        });
        svg.append(
          svgNode("title", {}, `${data.ticker} log Peter Lynch chart (${formatDateLabel(pDays[0])} to ${formatDateLabel(pDays[last])})`),
          svgNode("desc", {}, `Logarithmic comparison of split-adjusted USD share price against annual SEC ${isEps ? "EPS" : "Net Income"}. Loss years are marked explicitly and never clamped.`)
        );

        const dStart = pDays[0];
        const spanD = Math.max(1, pDays[last] - dStart);
        const x = day => left + ((day - dStart) / spanD) * (right - left);

        const metricLineVals = interpVals.map(v => (isPosNum(v) ? (isEps ? v * anchorK : v) : null));
        const metricExtraPts = visFund.filter(f => isPosNum(f.val)).map(f => (isEps ? f.val * anchorK : f.val));
        if (hasPosTtm) metricExtraPts.push(isEps ? ttmVal * anchorK : ttmVal);

        let yPrice;
        let yMetric;
        let pTicks = [];
        let mTicks = [];

        if (isEps) {
          const allCombined = pVals.concat(metricLineVals.filter(isPosNum), metricExtraPts);
          const minL = Math.log10(Math.min(...allCombined));
          const maxL = Math.log10(Math.max(...allCombined));
          const pad = Math.max(0.08, (maxL - minL) * 0.08);
          const yMinL = minL - pad;
          const yMaxL = maxL + pad;
          yPrice = v => bottom - ((Math.log10(v) - yMinL) / (yMaxL - yMinL || 1)) * (bottom - top);
          yMetric = v => yPrice(v * anchorK);
          pTicks = niceLogTicks(Math.pow(10, yMinL), Math.pow(10, yMaxL));
          mTicks = pTicks.map(v => v / anchorK);
        } else {
          const scaled = computeLockedLogScale(pVals, metricLineVals.concat(metricExtraPts));
          if (!scaled) return;
          yPrice = v => bottom - ((Math.log10(v) - scaled.pLogMin) / (scaled.pLogMax - scaled.pLogMin || 1)) * (bottom - top);
          yMetric = v => bottom - ((Math.log10(v) - scaled.mLogMin) / (scaled.mLogMax - scaled.mLogMin || 1)) * (bottom - top);
          pTicks = niceLogTicks(Math.pow(10, scaled.pLogMin), Math.pow(10, scaled.pLogMax));
          mTicks = niceLogTicks(Math.pow(10, scaled.mLogMin), Math.pow(10, scaled.mLogMax));
        }

        // Grid & Left Price Axis
        pTicks.forEach(v => {
          const py = yPrice(v);
          svg.append(
            svgNode("line", { x1: left, x2: right, y1: py, y2: py, class: "fx-grid" }),
            svgNode("text", { x: left - 7, y: py + 4, "text-anchor": "end" }, formatAxisPrice(v))
          );
        });

        // Right Earnings Axis
        if (isEps) {
          pTicks.forEach((pv, idx) => {
            const ev = mTicks[idx];
            const py = yPrice(pv);
            svg.append(
              svgNode("text", { x: right + 7, y: py + 4, "text-anchor": "start", class: "sc-axis-earn" }, formatAxisPrice(ev))
            );
          });
        } else {
          mTicks.forEach(ev => {
            const py = yMetric(ev);
            if (py < top - 4 || py > bottom + 4) return;
            svg.append(
              svgNode("text", { x: right + 7, y: py + 4, "text-anchor": "start", class: "sc-axis-earn" }, formatAxisCompact(ev))
            );
          });
        }

        // X ticks
        const xCount = width < 520 ? 3 : 6;
        for (let i = 0; i < xCount; i++) {
          const day = dStart + (spanD * i) / (xCount - 1);
          const lbl = String(new Date(day * DAY_MS).getUTCFullYear());
          svg.append(
            svgNode("text", {
              x: x(day),
              y: height - 6,
              "text-anchor": i === 0 ? "start" : i === xCount - 1 ? "end" : "middle",
            }, lbl)
          );
        }

        // Subtle valuation shading between Price and Earnings (EPS mode only, broken across gaps/loss years).
        // Interpolates exact crossover pinch points in log space so polygons never form bowties.
        if (isEps) {
          let segStart = -1;
          const flushShade = endI => {
            if (segStart < 0 || endI - segStart < 1) { segStart = -1; return; }
            let cheapPts = [];
            let richPts = [];
            const flushSub = (pts, cls) => {
              if (pts.length < 2) return;
              const upper = pts.map(pt => `${pt.x.toFixed(1)},${pt.yp.toFixed(1)}`).join("L");
              const lower = pts.slice().reverse().map(pt => `${pt.x.toFixed(1)},${pt.ym.toFixed(1)}`).join("L");
              svg.append(svgNode("path", { d: `M${upper}L${lower}Z`, class: cls }));
            };
            let prevPt = null;
            let prevDiff = 0;
            for (let i = segStart; i <= endI; i++) {
              const ev = interpVals[i];
              const pt = { x: x(pDays[i]), yp: yPrice(pVals[i]), ym: yMetric(ev) };
              const curDiff = Math.log10(pVals[i]) - Math.log10(ev * anchorK);
              if (prevPt !== null && ((prevDiff < 0 && curDiff > 0) || (prevDiff > 0 && curDiff < 0))) {
                const t = prevDiff / (prevDiff - curDiff);
                const cross = {
                  x: prevPt.x + (pt.x - prevPt.x) * t,
                  yp: prevPt.yp + (pt.yp - prevPt.yp) * t,
                  ym: prevPt.ym + (pt.ym - prevPt.ym) * t,
                };
                if (prevDiff <= 0) {
                  cheapPts.push(cross);
                  flushSub(cheapPts, "sc-shade-cheap");
                  cheapPts = [];
                  richPts = [cross];
                } else {
                  richPts.push(cross);
                  flushSub(richPts, "sc-shade-rich");
                  richPts = [];
                  cheapPts = [cross];
                }
              }
              if (curDiff <= 0) cheapPts.push(pt);
              else richPts.push(pt);
              prevPt = pt;
              prevDiff = curDiff;
            }
            flushSub(cheapPts, "sc-shade-cheap");
            flushSub(richPts, "sc-shade-rich");
            segStart = -1;
          };
          for (let i = 0; i < pDays.length; i++) {
            if (isPosNum(interpVals[i])) {
              if (segStart < 0) segStart = i;
            } else if (segStart >= 0) {
              flushShade(i - 1);
            }
          }
          if (segStart >= 0) flushShade(pDays.length - 1);
        }

        // Price path
        let priceD = "";
        for (let i = 0; i < pDays.length; i++) {
          priceD += `${i ? "L" : "M"}${x(pDays[i]).toFixed(1)},${yPrice(pVals[i]).toFixed(1)}`;
        }
        svg.append(svgNode("path", { d: priceD, class: "fx-path sc-price" }));

        // Earnings path (strictly broken across loss years and large gaps)
        const earnSegs = [];
        let curSeg = [];
        for (let i = 0; i < fundSlice.length; i++) {
          const pt = fundSlice[i];
          if (isPosNum(pt.val)) {
            if (curSeg.length && (pt.d - curSeg[curSeg.length - 1].d) > MAX_GAP_DAYS) {
              earnSegs.push(curSeg);
              curSeg = [pt];
            } else {
              curSeg.push(pt);
            }
          } else if (curSeg.length) {
            earnSegs.push(curSeg);
            curSeg = [];
          }
        }
        if (curSeg.length) earnSegs.push(curSeg);

        earnSegs.forEach(seg => {
          // Clip segment cleanly to [winStartDay, winEndDay] using log-linear interpolation at both ends.
          const drawPts = [];
          for (let i = 0; i < seg.length; i++) {
            const pt = seg[i];
            if (pt.d < winStartDay) {
              if (i + 1 < seg.length && seg[i + 1].d >= winStartDay) {
                const nxt = seg[i + 1];
                const frac = (winStartDay - pt.d) / (nxt.d - pt.d);
                drawPts.push({ d: winStartDay, val: Math.exp(Math.log(pt.val) + (Math.log(nxt.val) - Math.log(pt.val)) * frac) });
              }
            } else if (pt.d > winEndDay) {
              if (i > 0 && seg[i - 1].d < winEndDay) {
                const prev = seg[i - 1];
                const frac = (winEndDay - prev.d) / (pt.d - prev.d);
                drawPts.push({ d: winEndDay, val: Math.exp(Math.log(prev.val) + (Math.log(pt.val) - Math.log(prev.val)) * frac) });
              }
            } else {
              drawPts.push(pt);
            }
          }
          if (drawPts.length >= 2) {
            const pathD = drawPts.map((pt, idx) => `${idx ? "L" : "M"}${x(pt.d).toFixed(1)},${yMetric(pt.val).toFixed(1)}`).join("");
            svg.append(svgNode("path", { d: pathD, class: "fx-path sc-earn" }));
          }
        });

        // SEC FY dots (clipped to window)
        posPoints.forEach(pt => {
          if (pt.d < dStart || pt.d > winEndDay) return;
          const cx = x(pt.d);
          const cy = yMetric(pt.val);
          if (cy < top - 2 || cy > bottom + 2) return;
          svg.append(svgNode("circle", { cx: cx.toFixed(1), cy: cy.toFixed(1), r: "2.8", class: "sc-fy-dot" }));
        });

        // Optional Yahoo TTM dashed extension + diamond marker (EPS or USD-only Net Income)
        if (hasPosTtm) {
          const prevFy = posPoints.length ? posPoints[posPoints.length - 1] : null;
          const tx = x(Math.min(Math.max(ttmDay, dStart), winEndDay));
          const ty = yMetric(ttmVal);
          if (prevFy && prevFy.d >= dStart && ttmDay > prevFy.d) {
            const px0 = x(Math.min(prevFy.d, winEndDay));
            const py0 = yMetric(prevFy.val);
            svg.append(svgNode("line", { x1: px0, y1: py0, x2: tx, y2: ty, class: "sc-ttm-line" }));
          }
          if (ty >= top - 4 && ty <= bottom + 4) {
            const s = 4.5;
            svg.append(svgNode("polygon", {
              points: `${tx},${ty - s} ${tx + s},${ty} ${tx},${ty + s} ${tx - s},${ty}`,
              class: "sc-ttm-diamond",
            }));
          }
        }

        // Clear in-chart notice when selected window has no positive SEC FY points (e.g., BRK.B EPS at 10Y)
        if (!posPoints.length) {
          svg.append(
            svgNode(
              "text",
              { x: (left + right) / 2, y: top + 20, "text-anchor": "middle", class: "sc-empty-win" },
              `No positive SEC annual ${isEps ? "EPS" : "Net Income"} in this window${hasPosTtm ? " (Yahoo TTM shown)" : ""}`
            )
          );
        }

        // Loss-year markers along bottom band (never clamped on log scale)
        if (lossPoints.length) {
          const bandY = bottom + 10;
          svg.append(svgNode("line", { x1: left, x2: right, y1: bottom, y2: bottom, class: "sc-loss-axis" }));
          lossPoints.forEach(pt => {
            const lx = x(Math.min(Math.max(pt.d, dStart), pDays[last]));
            const s = 3.5;
            svg.append(
              svgNode("line", { x1: lx - s, y1: bandY - s, x2: lx + s, y2: bandY + s, class: "sc-loss-mark" }),
              svgNode("line", { x1: lx - s, y1: bandY + s, x2: lx + s, y2: bandY - s, class: "sc-loss-mark" })
            );
          });
        }

        const cursor = svgNode("line", { x1: right, x2: right, y1: top, y2: bottom, class: "fx-cursor" });
        const dotP = svgNode("circle", { r: "4", class: "sc-dot sc-dot-price" });
        const dotE = svgNode("circle", { r: "3.5", class: "sc-dot sc-dot-earn" });
        svg.append(cursor, dotE, dotP);

        const updateReadout = idx => {
          selected = Math.max(0, Math.min(last, idx));
          const day = pDays[selected];
          const px = x(day);
          const pv = pVals[selected];
          const ev = interpVals[selected];

          cursor.setAttribute("x1", px);
          cursor.setAttribute("x2", px);
          dotP.setAttribute("cx", px);
          dotP.setAttribute("cy", yPrice(pv));
          if (isPosNum(ev)) {
            dotE.setAttribute("cx", px);
            dotE.setAttribute("cy", yMetric(ev));
            dotE.removeAttribute("visibility");
          } else {
            dotE.setAttribute("visibility", "hidden");
          }

          const parts = [formatDateLabel(day), `Price ${formatUsd(pv)}`];
          // Check if cursor is near a loss year.
          const nearLoss = lossPoints.find(lp => Math.abs(lp.d - day) <= 190);
          if (hasTtm && selected === last && !isPosNum(ev)) {
            if (isEps) {
              parts.push(`TTM EPS ${formatEps(ttmVal)} (Yahoo)${isPosNum(ttmVal) ? ` · P/E ${formatPe(pv / ttmVal)}` : ""}`);
            } else {
              parts.push(`TTM Net Income ${formatCompactUsd(ttmVal)} (Yahoo)`);
            }
          } else if (nearLoss && !isPosNum(ev)) {
            const lossTxt = isEps ? formatEps(nearLoss.val) : formatCompactUsd(nearLoss.val);
            parts.push(`FY${nearLoss.fy} loss year: ${isEps ? "EPS" : "NI"} ${lossTxt}`);
          } else if (isPosNum(ev)) {
            if (isEps) {
              parts.push(`EPS ${formatEps(ev)}`, `Implied P/E ${formatPe(pv / ev)}`);
            } else {
              parts.push(`Net Income ${formatCompactUsd(ev)}`);
            }
          } else {
            parts.push(isEps ? "EPS —" : "Net Income —");
          }
          readout.textContent = parts.join(" · ");
        };

        const handlePointer = event => {
          const bounds = svg.getBoundingClientRect();
          const px = ((event.clientX - bounds.left) / (bounds.width || 1)) * width;
          const targetDay = dStart + ((px - left) / (right - left || 1)) * spanD;
          updateReadout(nearestIndex(pDays, targetDay));
        };
        svg.addEventListener("pointermove", handlePointer);
        svg.addEventListener("pointerdown", handlePointer);
        svg.addEventListener("keydown", event => {
          const next = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: last }[event.key];
          if (next !== undefined) {
            event.preventDefault();
            updateReadout(next);
          }
        });

        plot.replaceChildren(svg);
        updateReadout(selected);
      };

      draw();
      if (typeof ResizeObserver !== "undefined") {
        let prevW = plot.clientWidth;
        const obs = new ResizeObserver(() => {
          if (Math.abs(plot.clientWidth - prevW) > 2) {
            prevW = plot.clientWidth;
            draw();
          }
        });
        obs.observe(plot);
        observers.push(obs);
      }

      // Companion Return Attribution Panel: CAGR to TTM / latest FY (synced to Lynch toggles)
      const attr = computeCagrAttribution(data, lynchBase, {
        metric: state.lynchMetric,
        rangeId: state.lynchRange,
      });
      const cagrSection = node("div", "sc-cagr-section");
      const cagrHead = node("div", "sc-cagr-head");
      cagrHead.append(
        node("h4", "sc-cagr-title", `Annualized Growth to ${attr.endLabel} (${isEps ? "EPS" : "Net Income"} vs. Share Price)`)
      );
      if (attr.status === "ready" && attr.summaryBar) {
        const sb = attr.summaryBar;
        const tone = sb.gap >= 3 ? "is-expanded" : (sb.gap <= -3 ? "is-compressed" : "is-neutral");
        const stripText = isEps
          ? `FY${sb.fy}→${attr.endLabel} (${sb.dtMetric.toFixed(1)}Y): Price ${formatSignedPct(sb.priceCagr)} = EPS ${formatSignedPct(sb.metricCagr)} + Multiple ${formatSignedPp(sb.gap)}/yr`
          : `FY${sb.fy}→${attr.endLabel} (${sb.dtMetric.toFixed(1)}Y): Price ${formatSignedPct(sb.priceCagr)} vs. NI ${formatSignedPct(sb.metricCagr)} (${formatSignedPp(sb.gap)}/yr)`;
        cagrHead.append(node("span", `sc-cagr-strip ${tone}`, stripText));
      }
      cagrSection.append(cagrHead);

      if (attr.status !== "ready") {
        const reason = attr.status === "negative_endpoint"
          ? `Latest ${attr.endLabel} ${isEps ? "EPS" : "Net Income"} is non-positive (${isEps ? formatEps(attr.endVal) : formatCompactUsd(attr.endVal)}), so annualized earnings growth to ${attr.endLabel} is undefined.`
          : `Insufficient positive fiscal-year history with horizon ≥ ${CAGR_MIN_HORIZON_YEARS.toFixed(2)} years in this timeframe.`;
        cagrSection.append(node("p", "sc-cagr-empty", reason));
        card.append(cagrSection);
        return card;
      }

      const anyLoss = attr.bars.some(b => b.isLoss);
      const anyCapped = attr.bars.some(b => b.metricCapped || b.priceCapped);
      const hasPosCapped = attr.bars.some(
        b => (b.metricCapped && b.metricCagr > 0) || (b.priceCapped && b.priceCagr > 0)
      );
      const hasNegCapped = attr.bars.some(
        b => (b.metricCapped && b.metricCagr < 0) || (b.priceCapped && b.priceCagr < 0)
      );
      const hasHorizonMismatch = !attr.priceAlignedToEnd && Math.abs((attr.priceEndDay || 0) - (attr.endDay || 0)) > 45;
      const cagrLegend = node("div", "comm-legend sc-cagr-legend");
      cagrLegend.append(
        node("span", "sc-lg-earn", `${isEps ? "EPS" : "Net Income"} CAGR → ${attr.endLabel}`),
        node("span", "sc-lg-price", `Price CAGR → ${attr.priceEndLabel}`)
      );
      if (anyLoss) cagrLegend.append(node("span", "sc-lg-loss", "Loss base (≤0)"));
      if (anyCapped) cagrLegend.append(node("span", "sc-lg-cap", `Capped ±${attr.capPct}%/yr`));
      cagrSection.append(cagrLegend);

      const cagrPlot = node("div", "stock-chart-plot sc-cagr-plot");
      const cagrReadout = node("p", "fx-readout stock-chart-readout sc-cagr-readout");
      cagrReadout.setAttribute("aria-live", "polite");
      cagrSection.append(cagrPlot, cagrReadout);
      card.append(cagrSection);

      const bars = attr.bars;
      const defaultBarIdx = attr.summaryBar
        ? Math.max(0, bars.findIndex(b => b.fy === attr.summaryBar.fy))
        : bars.length - 1;
      let selBar = defaultBarIdx;

      const formatCapLabel = val => {
        const absRounded = Math.round(Math.abs(val));
        const sign = val > 0 ? "+" : "−";
        return absRounded === attr.capPct
          ? `${val > 0 ? ">" : "<"}${sign}${attr.capPct}%`
          : `${sign}${absRounded}%`;
      };

      const drawCagr = () => {
        const width = Math.max(260, cagrPlot.clientWidth || 900);
        const height = width < 560 ? 195 : 215;
        const left = width < 560 ? 44 : 52;
        const right = width - 14;
        const top = hasPosCapped ? 32 : 14;
        const bottom = height - (hasNegCapped ? 48 : 26);
        const innerW = Math.max(10, right - left);
        const n = bars.length;

        const rawPos = Math.max(0, ...bars.map(b => Math.max(
          isFiniteNum(b.priceCagr) ? Math.min(attr.capPct, b.priceCagr) : 0,
          isFiniteNum(b.metricCagr) ? Math.min(attr.capPct, b.metricCagr) : 0
        )));
        const rawNeg = Math.min(0, ...bars.map(b => Math.min(
          isFiniteNum(b.priceCagr) ? Math.max(-attr.capPct, b.priceCagr) : 0,
          isFiniteNum(b.metricCagr) ? Math.max(-attr.capPct, b.metricCagr) : 0
        )));
        const yMax = rawPos > 0 ? Math.min(attr.capPct, Math.max(10, Math.ceil(rawPos / 10) * 10)) : 10;
        const yMin = rawNeg < 0
          ? Math.max(-attr.capPct, rawNeg >= -1 ? -5 : Math.floor(rawNeg / 10) * 10)
          : 0;
        const ySpan = Math.max(1, yMax - yMin);
        const y = v => bottom - ((v - yMin) / ySpan) * (bottom - top);
        const y0 = y(0);

        const svg = svgNode("svg", {
          viewBox: `0 0 ${width} ${height}`,
          role: "img",
          tabindex: "0",
          "aria-label": `${data.ticker} annualized growth to ${attr.endLabel} comparing ${isEps ? "EPS" : "net income"} CAGR against share price CAGR for starting fiscal years ${bars[0].fy} to ${bars[n - 1].fy}. Use mouse, touch, or arrow keys to inspect.`,
        });
        svg.append(
          svgNode("title", {}, `${data.ticker} ${isEps ? "EPS" : "Net Income"} vs. Share Price CAGR to ${attr.endLabel}`),
          svgNode("desc", {}, `Grouped bars starting from each fiscal year (horizon ≥ ${CAGR_MIN_HORIZON_YEARS}Y, ±30d median base price, capped at ±${attr.capPct}%/yr).`)
        );

        // Y-axis grid ticks
        const tickStep = ySpan > 90 ? 25 : (ySpan > 55 ? 20 : (ySpan > 25 ? 10 : 5));
        const firstTick = Math.ceil(yMin / tickStep) * tickStep;
        for (let tv = firstTick; tv <= yMax + 0.01; tv += tickStep) {
          const ty = y(tv);
          svg.append(
            svgNode("line", { x1: left, x2: right, y1: ty, y2: ty, class: tv === 0 ? "sc-cagr-zero" : "fx-grid" }),
            svgNode("text", { x: left - 6, y: ty + 3.5, "text-anchor": "end" }, `${tv}%`)
          );
        }
        if (firstTick > 0 || (firstTick % tickStep !== 0)) {
          svg.append(svgNode("line", { x1: left, x2: right, y1: y0, y2: y0, class: "sc-cagr-zero" }));
        }

        const slotW = innerW / n;
        const groupPad = Math.max(1.5, slotW * 0.14);
        const pairGap = slotW > 18 ? 1.8 : 0.8;
        const barW = Math.max(2, Math.min(18, (slotW - groupPad * 2 - pairGap) / 2));

        const activeCol = svgNode("rect", {
          x: left,
          y: top,
          width: slotW,
          height: bottom - top,
          class: "sc-cagr-active-col",
          rx: 2,
        });
        svg.append(activeCol);

        const maxXLabels = Math.max(4, Math.floor(innerW / (width < 560 ? 34 : 38)));
        const xStride = Math.max(1, Math.ceil(n / maxXLabels));
        const showOverflowLabels = slotW >= 28;
        const placedCapLabels = [];

        const tryPlaceCapLabel = (cxLabel, yAnchor, up, val, cls) => {
          if (!showOverflowLabels) return;
          const label = formatCapLabel(val);
          const halfW = (label.length * 5.2 + 3) / 2;
          const clampedX = Math.max(left + halfW, Math.min(right - halfW, cxLabel));
          const offsets = up ? [-5, -16] : [11, 22];
          for (const dy of offsets) {
            const ly = yAnchor + dy;
            if (up && ly < 9) continue;
            if (!up && ly > height - 20) continue;
            const collides = placedCapLabels.some(
              p => p.up === up && Math.abs(p.y - ly) < 9 && Math.abs(p.x - clampedX) < (p.halfW + halfW)
            );
            if (!collides) {
              placedCapLabels.push({ x: clampedX, y: ly, halfW, up });
              svg.append(
                svgNode("text", {
                  x: clampedX,
                  y: ly,
                  "text-anchor": "middle",
                  class: cls,
                }, label)
              );
              return;
            }
          }
        };

        bars.forEach((b, i) => {
          const cx = left + (i + 0.5) * slotW;
          const xEarn = cx - pairGap / 2 - barW;
          const xPrice = cx + pairGap / 2;

          // Earnings bar (or explicit <=0 loss marker)
          if (b.isLoss) {
            svg.append(
              svgNode("line", { x1: xEarn, x2: xEarn + barW, y1: y0 - 2, y2: y0 + 2, class: "sc-loss-mark" }),
              svgNode("line", { x1: xEarn, x2: xEarn + barW, y1: y0 + 2, y2: y0 - 2, class: "sc-loss-mark" })
            );
            if (showOverflowLabels) {
              svg.append(
                svgNode("text", { x: xEarn + barW / 2, y: Math.max(top + 8, y0 - 6), "text-anchor": "middle", class: "sc-cagr-loss-txt" }, "≤0")
              );
            }
          } else if (isFiniteNum(b.metricCagr)) {
            const valClamped = Math.max(-attr.capPct, Math.min(attr.capPct, b.metricCagr));
            const yVal = y(valClamped);
            svg.append(svgNode("rect", {
              x: xEarn,
              y: Math.min(y0, yVal),
              width: barW,
              height: Math.max(1.2, Math.abs(yVal - y0)),
              class: `sc-cagr-earn${b.metricCapped ? " is-capped" : ""}`,
              rx: 1,
            }));
            if (b.metricCapped) {
              tryPlaceCapLabel(xEarn + barW / 2, yVal, b.metricCagr > 0, b.metricCagr, "sc-cagr-cap-txt");
            }
          }

          // Share price bar
          if (isFiniteNum(b.priceCagr)) {
            const valClamped = Math.max(-attr.capPct, Math.min(attr.capPct, b.priceCagr));
            const yVal = y(valClamped);
            svg.append(svgNode("rect", {
              x: xPrice,
              y: Math.min(y0, yVal),
              width: barW,
              height: Math.max(1.2, Math.abs(yVal - y0)),
              class: `sc-cagr-price${b.priceCapped ? " is-capped" : ""}`,
              rx: 1,
            }));
            if (b.priceCapped) {
              tryPlaceCapLabel(xPrice + barW / 2, yVal, b.priceCagr > 0, b.priceCagr, "sc-cagr-cap-txt is-price");
            }
          }

          // X-axis fiscal year labels (adaptive stride prevents overlap)
          if (i % xStride === 0 || i === n - 1) {
            if (i === n - 1 && (n - 1) % xStride !== 0 && ((n - 1) % xStride) < xStride * 0.5 && n > 2) {
              // Avoid crowding right next to prior tick
            } else {
              svg.append(
                svgNode("text", { x: cx, y: height - 8, "text-anchor": "middle" }, `'${String(b.fy).slice(-2)}`)
              );
            }
          }
        });

        const updateBarReadout = idx => {
          selBar = Math.max(0, Math.min(n - 1, idx));
          const b = bars[selBar];
          activeCol.setAttribute("x", left + selBar * slotW);
          const metricName = isEps ? "EPS" : "NI";
          const baseMetricTxt = isEps ? formatEps(b.baseMetric) : formatCompactUsd(b.baseMetric);
          const horizonTxt = hasHorizonMismatch
            ? `FY${b.fy} → ${attr.endLabel} (${b.dtMetric.toFixed(1)}Y ${metricName} / ${b.dtPrice.toFixed(1)}Y Price)`
            : `FY${b.fy} → ${attr.endLabel} (${b.dtMetric.toFixed(1)}Y)`;
          const parts = [
            horizonTxt,
            `Price ${formatSignedPct(b.priceCagr)} (base ${formatUsd(b.basePrice)} med${attr.priceAlignedToEnd ? `, end ${attr.priceEndLabel}` : ""})`,
            b.isLoss
              ? `${metricName} N/A (loss year ${baseMetricTxt})`
              : `${metricName} ${formatSignedPct(b.metricCagr)} (base ${baseMetricTxt})`,
          ];
          if (isFiniteNum(b.gap)) {
            parts.push(`${isEps ? "Multiple" : "Gap"} ${formatSignedPp(b.gap)}/yr`);
          }
          const notes = [];
          if (b.isTrough) notes.push("trough base");
          if (b.metricCapped || b.priceCapped) notes.push(`bar capped ±${attr.capPct}%`);
          if (attr.ttmEqualsLastFy) notes.push("TTM = last FY");
          if (attr.priceAlignedToEnd) notes.push(`price aligned to ${attr.priceEndLabel}`);
          if (notes.length) parts.push(`[${notes.join(", ")}]`);
          cagrReadout.textContent = parts.join(" · ");
        };

        const handleBarPointer = event => {
          const bounds = svg.getBoundingClientRect();
          const px = ((event.clientX - bounds.left) / (bounds.width || 1)) * width;
          const idx = Math.floor((px - left) / slotW);
          updateBarReadout(idx);
        };
        svg.addEventListener("pointermove", handleBarPointer);
        svg.addEventListener("pointerdown", handleBarPointer);
        svg.addEventListener("keydown", event => {
          const next = { ArrowLeft: selBar - 1, ArrowRight: selBar + 1, Home: 0, End: n - 1 }[event.key];
          if (next !== undefined) {
            event.preventDefault();
            updateBarReadout(next);
          }
        });

        cagrPlot.replaceChildren(svg);
        updateBarReadout(selBar);
      };

      drawCagr();
      if (typeof ResizeObserver !== "undefined") {
        let prevW = cagrPlot.clientWidth;
        const obsCagr = new ResizeObserver(() => {
          if (Math.abs(cagrPlot.clientWidth - prevW) > 2) {
            prevW = cagrPlot.clientWidth;
            drawCagr();
          }
        });
        obsCagr.observe(cagrPlot);
        observers.push(obsCagr);
      }
      return card;
    }

    function render() {
      clearObservers();
      const maCard = createMaCard();
      maCard.dataset.zoomKey = "stock-ma";
      const lynchCard = createLynchCard();
      lynchCard.dataset.zoomKey = "stock-lynch";

      const details = node("details", "stock-method stock-charts-method");
      details.append(
        node("summary", "", "How to read these charts & methodology"),
        node(
          "p",
          "",
          "Prices use split-adjusted, non-dividend-adjusted USD daily closes from Yahoo Finance so historical P/E multiples reflect actual trading prices relative to past earnings. The 100-day and 200-day simple moving averages are computed client-side from daily trading closes."
        ),
        node(
          "p",
          "",
          "The log Peter Lynch chart uses SEC 10-K fiscal years aligned to today’s split basis. On a logarithmic axis, equal vertical distances represent equal percentage moves. In EPS mode, the default anchor uses 0.75× the stock’s historical median P/E (a 25% margin-of-safety buffer), with a toggle to Peter Lynch’s classic 15× EPS line. Switching between EPS and Net Income highlights share buyback accretion (EPS growing faster than Net Income) or dilution. Loss years (≤ 0) cannot appear on a log axis: the line breaks and an × marker appears along the bottom axis. When newer than the latest SEC filing, a dashed diamond shows Yahoo’s trailing TTM EPS and (for USD-reporting issuers only) TTM Net Income. Descriptive research only; not investment advice."
        ),
        node(
          "p",
          "",
          "The companion Annualized Growth to TTM bar chart decomposes returns from each starting fiscal year (minimum horizon 1.25 years to prevent sub-year annualization spikes) using the ±30-day median share price around each fiscal year-end to dampen earnings-day noise. Prices are ex-dividend split-adjusted closes. When TTM is unavailable (e.g., non-USD ADRs in Net Income mode) or repeats the last SEC 10-K, both endpoints align to the latest reported fiscal year-end (>45 days gap) so earnings and price share the exact same horizon. The summary pill anchors on the horizon closest to the selected range (10Y in Max mode). In EPS mode, arithmetic Price CAGR minus EPS CAGR approximates annualized P/E expansion or compression (diverging slightly from exact geometric P/E change at very high growth rates). Loss/zero base years are marked ≤0 instead of 0%, bars exceeding ±65%/yr are visually capped with exact values in the readout, and trough base years (<15% of median positive earnings) are flagged."
        )
      );

      container.replaceChildren(maCard, lynchCard, details);
    }

    render();
  }

  function resolveSymbol() {
    const params = new URLSearchParams(window.location.search);
    const bodySym = document.body?.dataset?.stockSymbol || "";
    return (bodySym || params.get("symbol") || params.get("ticker") || "").trim().toUpperCase();
  }

  function candidateJsonUrls(symbol) {
    const slugs = [];
    const add = s => {
      const clean = sanitizeSlug(s);
      if (clean && !slugs.includes(clean)) slugs.push(clean);
    };
    add(symbol);
    if (!symbol.includes(":")) add(`${symbol}:US`);
    if (symbol.includes("-")) add(symbol.replace(/-/g, "."));
    const isUnderStocks = /\/stocks\//.test(window.location.pathname);
    const prefixes = isUnderStocks ? ["../data/stocks/", "/data/stocks/"] : ["data/stocks/", "../data/stocks/", "/data/stocks/"];
    const urls = [];
    for (const slug of slugs) {
      for (const prefix of prefixes) {
        urls.push(`${prefix}${slug}.json`);
      }
    }
    return urls;
  }

  const RA_SVG_NS = "http://www.w3.org/2000/svg";
  const RA_HORIZONS = ["10y", "5y", "3y"];
  const RA_HORIZON_LABELS = { "10y": "10Y", "5y": "5Y", "3y": "3Y" };
  let _raCachePromise = null;

  function candidateReturnAnatomyUrls() {
    const isUnderStocks = /\/stocks\//.test(window.location.pathname);
    return isUnderStocks
      ? ["../data/return_anatomy.json", "/data/return_anatomy.json"]
      : ["data/return_anatomy.json", "../data/return_anatomy.json", "/data/return_anatomy.json"];
  }

  function loadReturnAnatomyData() {
    if (_raCachePromise) return _raCachePromise;
    _raCachePromise = (async () => {
      for (const url of candidateReturnAnatomyUrls()) {
        try {
          const resp = await fetch(url, { cache: "no-store" });
          if (!resp.ok) continue;
          const payload = await resp.json();
          if (payload && Array.isArray(payload.stocks)) return payload;
        } catch {
          // Try next candidate URL.
        }
      }
      return null;
    })();
    return _raCachePromise;
  }

  function raSvgEl(tag, attrs, text) {
    const node = document.createElementNS(RA_SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      }
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function raFmtPct(v, dec = 1) {
    if (!isFiniteNum(v)) return "—";
    const c = Math.abs(v) < 0.5 * Math.pow(10, -dec) ? 0 : v;
    if (c === 0) return `${(0).toFixed(dec)}%`;
    return `${c > 0 ? "+" : "−"}${Math.abs(c).toFixed(dec)}%`;
  }

  function raFmtPp(v, dec = 1) {
    if (!isFiniteNum(v)) return "—";
    const c = Math.abs(v) < 0.5 * Math.pow(10, -dec) ? 0 : v;
    if (c === 0) return `${(0).toFixed(dec)} pp`;
    return `${c > 0 ? "+" : "−"}${Math.abs(c).toFixed(dec)} pp`;
  }

  function raBadgeClass(arch) {
    if (arch === "Pure Compounder") return "ra-badge--pure";
    if (arch === "Derated Grower") return "ra-badge--derated";
    if (arch === "Multiple-Driven") return "ra-badge--mult";
    if (arch === "Share Cannibal") return "ra-badge--cannibal";
    if (arch === "Earnings Drag") return "ra-badge--drag";
    return "ra-badge--mixed";
  }

  function buildCompactWaterfallSvg(d) {
    const width = 680;
    const height = 228;
    const ml = 44;
    const mr = 16;
    const mt = 26;
    const mb = 44;
    const plotW = width - ml - mr;
    const plotH = height - mt - mb;

    let cursor = 0;
    const deltas = [
      ["rev", "Sales", d.rev, "var(--good-strong, #2ed3b7)", "var(--bad-strong, #e26d6d)"],
      ["mgn", "Margin", d.mgn, "var(--good-strong, #2ed3b7)", "var(--bad-strong, #e26d6d)"],
      ["shr", d.shr >= 0 ? "Buybacks" : "Dilution", d.shr, "var(--good-strong, #2ed3b7)", "var(--bad-strong, #e26d6d)"],
      ["div", "Dividends", d.div, "var(--warn-strong, #eab308)", "var(--warn-strong, #eab308)"],
      ["pe", "P/E Shift", d.pe, "var(--purple-strong, #a78bfa)", "var(--orange, #fb923c)"],
    ];
    const steps = [];
    let yMin = 0;
    let yMax = 0;
    for (const [key, label, raw, posC, negC] of deltas) {
      const val = isFiniteNum(raw) ? raw : 0;
      const start = cursor;
      const end = cursor + val;
      cursor = end;
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      if (lo < yMin) yMin = lo;
      if (hi > yMax) yMax = hi;
      steps.push({ key, label, val, start, end, lo, hi, color: val >= 0 ? posC : negC, isTotal: false });
    }
    const tsr = isFiniteNum(d.tsr) ? d.tsr : cursor;
    if (Math.min(0, tsr) < yMin) yMin = Math.min(0, tsr);
    if (Math.max(0, tsr) > yMax) yMax = Math.max(0, tsr);
    steps.push({
      key: "tsr",
      label: "Total CAGR",
      val: tsr,
      start: 0,
      end: tsr,
      lo: Math.min(0, tsr),
      hi: Math.max(0, tsr),
      color: tsr >= 0 ? "var(--good, #5eead4)" : "var(--bad-strong, #f87171)",
      isTotal: true,
    });

    const span = Math.max(yMax - yMin, 10);
    const pad = span * 0.16;
    const loDom = yMin < 0 ? yMin - pad : Math.min(0, yMin - span * 0.04);
    const hiDom = yMax > 0 ? yMax + pad : Math.max(4, yMax + span * 0.12);
    const ySpan = Math.max(hiDom - loDom, 1);
    const yToPx = v => mt + ((hiDom - v) / ySpan) * plotH;

    const svg = raSvgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      class: "ra-wf-svg ra-wf-svg--compact",
      role: "img",
      "aria-label": `Return Anatomy FY${d.fy0} to FY${d.fy1}: Sales ${raFmtPp(d.rev)}, Margin ${raFmtPp(d.mgn)}, Shares ${raFmtPp(d.shr)}, Div ${raFmtPp(d.div)}, P/E ${raFmtPp(d.pe)}, Total ${raFmtPct(d.tsr)}`,
    });

    const rawStep = ySpan / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
    for (let v = Math.ceil(loDom / step) * step; v <= hiDom + 1e-9; v += step) {
      const y = yToPx(v);
      const isZero = Math.abs(v) < 1e-6;
      svg.append(
        raSvgEl("line", {
          x1: ml,
          y1: y.toFixed(1),
          x2: width - mr,
          y2: y.toFixed(1),
          stroke: isZero ? "var(--chart-axis, #597984)" : "var(--chart-grid, #1d323b)",
          "stroke-width": isZero ? "1.3" : "1",
          "stroke-dasharray": isZero ? null : "3,4",
        }),
        raSvgEl(
          "text",
          {
            x: ml - 7,
            y: (y + 3.5).toFixed(1),
            fill: isZero ? "var(--text, #edf4f2)" : "var(--text-muted, #95adb5)",
            "font-size": "10",
            "font-family": "JetBrains Mono, ui-monospace, monospace",
            "text-anchor": "end",
          },
          `${Math.abs(v) < 1e-6 ? 0 : Math.round(v)}%`
        )
      );
    }

    const slotW = plotW / steps.length;
    const barW = Math.min(62, slotW * 0.62);
    const dividerX = ml + 4 * slotW;
    svg.append(
      raSvgEl("line", {
        x1: dividerX.toFixed(1),
        y1: mt,
        x2: dividerX.toFixed(1),
        y2: height - mb,
        stroke: "var(--text-muted, #8aa4ad)",
        "stroke-width": "1",
        "stroke-dasharray": "4,4",
        opacity: "0.55",
      }),
      raSvgEl(
        "text",
        {
          x: (dividerX - 6).toFixed(1),
          y: (mt - 8).toFixed(1),
          fill: "var(--text-muted, #8aa4ad)",
          "font-size": "9.5",
          "font-family": "JetBrains Mono, ui-monospace, monospace",
          "text-anchor": "end",
        },
        `Fund. ${raFmtPct(d.fund)}/yr`
      )
    );

    for (let i = 0; i < steps.length - 1; i++) {
      if (steps[i + 1].isTotal) continue;
      const x1 = ml + i * slotW + (slotW + barW) / 2;
      const x2 = ml + (i + 1) * slotW + (slotW - barW) / 2;
      const cy = yToPx(steps[i].end);
      svg.append(
        raSvgEl("line", {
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

    steps.forEach((s, i) => {
      const cx = ml + i * slotW + slotW / 2;
      const bx = cx - barW / 2;
      const yHi = yToPx(s.hi);
      const yLo = yToPx(s.lo);
      const bh = Math.max(2, yLo - yHi);
      const g = raSvgEl("g");
      g.append(
        raSvgEl("rect", {
          x: bx.toFixed(1),
          y: yHi.toFixed(1),
          width: barW.toFixed(1),
          height: bh.toFixed(1),
          rx: "2",
          fill: s.color,
          opacity: s.isTotal ? "0.95" : "0.88",
        })
      );
      const lblY = s.val >= 0 ? Math.max(mt - 2, yHi - 5) : (yLo + 13 > height - mb ? yHi - 5 : yLo + 13);
      g.append(
        raSvgEl(
          "text",
          {
            x: cx.toFixed(1),
            y: lblY.toFixed(1),
            fill: s.isTotal ? "var(--text, #edf4f2)" : s.color,
            "font-size": "10",
            "font-weight": s.isTotal ? "700" : "600",
            "font-family": "JetBrains Mono, ui-monospace, monospace",
            "text-anchor": "middle",
          },
          raFmtPct(s.val)
        ),
        raSvgEl(
          "text",
          {
            x: cx.toFixed(1),
            y: (height - mb + 17).toFixed(1),
            fill: s.isTotal ? "var(--text, #edf4f2)" : "var(--text-muted, #95adb5)",
            "font-size": "10",
            "font-weight": s.isTotal ? "600" : "500",
            "font-family": "Space Grotesk, system-ui, sans-serif",
            "text-anchor": "middle",
          },
          s.label
        ),
        raSvgEl("title", null, `${s.label}: ${raFmtPp(s.val, 2)}/yr`)
      );
      svg.append(g);
    });

    return svg;
  }

  async function mountInlineReturnAnatomy(container, rawSymbol) {
    if (!container || !rawSymbol) return;
    const payload = await loadReturnAnatomyData();
    if (!payload || !Array.isArray(payload.stocks)) return;
    const symUp = String(rawSymbol).trim().toUpperCase();
    const baseT = symUp.split(":", 1)[0];
    const stock =
      payload.stocks.find(s => String(s.sym || "").toUpperCase() === symUp) ||
      payload.stocks.find(s => String(s.t || "").toUpperCase() === baseT) ||
      payload.stocks.find(s => String(s.t || "").toUpperCase().replace(".", "-") === baseT.replace(".", "-"));
    if (!stock || !stock.h) return;

    const avail = RA_HORIZONS.filter(h => Boolean(stock.h[h]));
    if (!avail.length) return;
    let activeH = avail[0];

    const existing = container.querySelector(".ra-inline-card");
    if (existing) existing.remove();

    const card = document.createElement("div");
    card.className = "sc-card ra-inline-card";
    card.id = "stock-return-anatomy";

    const renderCard = () => {
      const d = stock.h[activeH];
      const head = document.createElement("div");
      head.className = "ra-inline-head";

      const titleWrap = document.createElement("div");
      const h3 = document.createElement("h3");
      h3.textContent = "Return Anatomy (Total Return Drivers)";
      const sub = document.createElement("p");
      sub.className = "ra-inline-sub";
      sub.textContent = `FY${d.fy0} → FY${d.fy1} · Exact log-proportional TSR attribution`;
      titleWrap.append(h3, sub);

      const ctrl = document.createElement("div");
      ctrl.className = "ra-inline-controls";
      const tabs = document.createElement("div");
      tabs.className = "ra-inline-tabs";
      tabs.setAttribute("role", "group");
      tabs.setAttribute("aria-label", "Return Anatomy horizon");
      for (const hk of avail) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = hk === activeH ? "ra-inline-tab is-active" : "ra-inline-tab";
        btn.setAttribute("aria-pressed", hk === activeH ? "true" : "false");
        btn.textContent = RA_HORIZON_LABELS[hk];
        btn.addEventListener("click", () => {
          activeH = hk;
          renderCard();
        });
        tabs.append(btn);
      }

      const fullLink = document.createElement("a");
      fullLink.className = "ra-inline-link";
      fullLink.href = `/return-anatomy?ticker=${encodeURIComponent(stock.t)}&h=${activeH}`;
      fullLink.textContent = "Full screener →";
      ctrl.append(tabs, fullLink);
      head.append(titleWrap, ctrl);

      const meta = document.createElement("div");
      meta.className = "ra-inline-meta";
      const badge = document.createElement("span");
      badge.className = `ra-badge ${raBadgeClass(d.arch)}`;
      badge.textContent = d.arch;
      meta.append(badge);
      const pills = [
        `P/E ${d.pe0.toFixed(1)}× → ${d.pe1.toFixed(1)}×`,
        `Fund. ${raFmtPct(d.fund)}/yr`,
        `P/E Δ ${raFmtPp(d.pe)}/yr`,
        `Shares ${raFmtPct(d.shChg, 1)}`,
      ];
      for (const txt of pills) {
        const sp = document.createElement("span");
        sp.className = "ra-inline-pill";
        sp.textContent = txt;
        meta.append(sp);
      }

      const wrap = document.createElement("div");
      wrap.className = "ra-waterfall-wrap";
      wrap.append(buildCompactWaterfallSvg(d));

      const note = document.createElement("p");
      note.className = "ra-inline-note";
      const validShare =
        d.peShare !== null &&
        typeof d.peShare === "number" &&
        d.peShare >= 0 &&
        d.peShare <= 100 &&
        d.tsr >= 5 &&
        d.fund >= 0 &&
        d.pe >= 0;
      note.textContent = validShare
        ? `${stock.t} compounded at ${raFmtPct(d.tsr)}/yr over FY${d.fy0}–FY${d.fy1}: ${100 - d.peShare}% from fundamentals & dividends (${raFmtPct(d.fund)}/yr), ${d.peShare}% from P/E shift (${raFmtPp(d.pe)}/yr).`
        : `${stock.t} compounded at ${raFmtPct(d.tsr)}/yr over FY${d.fy0}–FY${d.fy1}: fundamentals & dividends ${raFmtPct(d.fund)}/yr, P/E shift ${raFmtPp(d.pe)}/yr.`;

      card.replaceChildren(head, meta, wrap, note);
    };

    renderCard();
    container.append(card);
  }

  const EXP_HORIZONS = ["10y", "5y"];
  const EXP_HORIZON_LABELS = { "10y": "10Y", "5y": "5Y" };
  const EXP_EXIT_MODES = ["med25", "mkt20", "cons15", "current", "custom"];
  const EXP_STORAGE_KEY = "bayesdemon_exp_assumptions_v1";
  let expDataPromise = null;

  function expDefaultAssumptions() {
    return { horizon: "10y", targetReturn: 10, exitMode: "med25", customExitPe: 20 };
  }

  function readSavedExpectationsAssumptions() {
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

  function writeSavedExpectationsAssumptions(a) {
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

  function clearSavedExpectationsAssumptions() {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(EXP_STORAGE_KEY, JSON.stringify(expDefaultAssumptions()));
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
  }

  function isCustomExpectations(a) {
    return Boolean(a) && (a.horizon !== "10y" || a.targetReturn !== 10 || a.exitMode !== "med25");
  }

  function expExitModeLabel(exitMode, customExitPe) {
    if (exitMode === "mkt20") return "Market 20×";
    if (exitMode === "cons15") return "Conservative 15×";
    if (exitMode === "current") return "No Rerating";
    if (exitMode === "custom") return `Custom ${Math.round(Number(customExitPe) || 20)}×`;
    return "Own 10Y Med ≤25×";
  }

  function expClampZero(v, dec) {
    if (typeof v !== "number" || !Number.isFinite(v)) return 0;
    return Math.abs(v) < 0.5 * Math.pow(10, -dec) ? 0 : v;
  }

  function expLookupBaseRate(dist, gImpPct) {
    if (!dist || !Array.isArray(dist.surv) || !dist.surv.length) return 0;
    const sMin = typeof dist.survMin === "number" && Number.isFinite(dist.survMin) ? dist.survMin : -30;
    const sMax = typeof dist.survMax === "number" && Number.isFinite(dist.survMax) ? dist.survMax : 50;
    const sStep = typeof dist.survStep === "number" && Number.isFinite(dist.survStep) ? dist.survStep : 1;
    if (gImpPct <= sMin) return expClampZero(Math.round(dist.surv[0] * 10) / 10, 1);
    if (gImpPct >= sMax) return expClampZero(Math.round(dist.surv[dist.surv.length - 1] * 10) / 10, 1);
    const pos = (gImpPct - sMin) / sStep;
    const lo = Math.floor(pos);
    const hi = Math.min(dist.surv.length - 1, lo + 1);
    const frac = pos - lo;
    const val = dist.surv[lo] + frac * (dist.surv[hi] - dist.surv[lo]);
    return expClampZero(Math.round(Math.max(0, Math.min(100, val)) * 10) / 10, 1);
  }

  function computeInlineExpectations(stock, baseRates, hKey, assumptions) {
    const a = assumptions || expDefaultAssumptions();
    const t = hKey === "5y" ? 5 : 10;
    const exactPe = (isPosNum(stock.price) && isPosNum(stock.eps))
      ? stock.price / stock.eps
      : stock.pe;

    let exitPe;
    if (a.exitMode === "mkt20") exitPe = 20.0;
    else if (a.exitMode === "cons15") exitPe = 15.0;
    else if (a.exitMode === "current") exitPe = exactPe;
    else if (a.exitMode === "custom") {
      const n = Number(a.customExitPe);
      exitPe = Number.isFinite(n) && n >= 4 && n <= 80 ? Math.round(n * 10) / 10 : 20.0;
    } else if (isPosNum(stock.defExitPe)) exitPe = stock.defExitPe;
    else if (isPosNum(stock.medPe)) exitPe = Math.min(25, Math.max(8, stock.medPe));
    else exitPe = 20.0;

    const r = Number(a.targetReturn) / 100;
    const y = Math.max(0, Math.min(10, Number(stock.divYld) || 0)) / 100;
    const ratio = Math.max(0.01, exactPe / exitPe);
    const rawImp = (((1 + r) / (1 + y)) * Math.pow(ratio, 1 / t) - 1) * 100;
    const imp = expClampZero(Math.round(rawImp * 10) / 10, 1);
    const peDrag = expClampZero(Math.round((Math.pow(1 / ratio, 1 / t) - 1) * 100 * 10) / 10, 1);

    const dist = baseRates && baseRates[hKey] && baseRates[hKey][stock.tier];
    const odds = expLookupBaseRate(dist, rawImp);
    const tags = [];
    if (odds >= 50 && typeof stock.roic === "number" && Number.isFinite(stock.roic) && stock.roic >= 15) {
      tags.push("lowbar");
    }
    if (odds <= 10) tags.push("perfection");
    if (typeof stock.hist5 === "number" && Number.isFinite(stock.hist5) && rawImp <= stock.hist5 - 5 && odds >= 40) {
      tags.push("discount");
    }
    if (typeof stock.medPe === "number" && Number.isFinite(stock.medPe) && stock.pe >= 1.4 * stock.medPe) {
      tags.push("reversion");
    }

    let regime = "Moderate Bar";
    if (odds <= 10) regime = "Priced for Perfection";
    else if (odds < 25) regime = "High Bar";
    else if (tags.includes("lowbar")) regime = "Low-Bar Quality";
    else if (odds >= 50) regime = "Reasonable Bar";

    return { exitPe, rawImp, imp, peDrag, odds, tags, regime };
  }

  function loadExpectationsData() {
    if (!expDataPromise) {
      expDataPromise = (async () => {
        const urls = ["/data/expectations.json", "../data/expectations.json", "data/expectations.json"];
        for (const u of urls) {
          try {
            const resp = await fetch(u, { cache: "no-store" });
            if (resp.ok) {
              const json = await resp.json();
              if (json && Array.isArray(json.stocks)) return json;
            }
          } catch {
            // Try next candidate path.
          }
        }
        return null;
      })();
    }
    return expDataPromise;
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

  function expFmtOdds(v) {
    if (typeof v !== "number" || !Number.isFinite(v)) return "—";
    const c = Math.max(0, Math.min(100, Math.abs(v) < 0.05 ? 0 : v));
    return `${c.toFixed(1)}%`;
  }

  function buildCompactBaseRateSvg(dist, d, ticker, hKey, tierLabel, hist5) {
    const width = 620;
    const height = 188;
    const ml = 34;
    const mr = 14;
    const mt = 48;
    const mb = 28;
    const plotW = width - ml - mr;
    const plotH = height - mt - mb;

    const svg = raSvgEl("svg", {
      viewBox: `0 0 ${width} ${height}`,
      width: "100%",
      role: "img",
      class: "exp-inline-svg",
      "aria-label": `${ticker} ${hKey.toUpperCase()} implied EPS growth vs ${tierLabel} historical base rates`,
    });

    const edges = (dist && Array.isArray(dist.histEdges)) ? dist.histEdges : [-25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30, 35, 40];
    const bins = (dist && Array.isArray(dist.hist)) ? dist.hist : [];
    const xMin = edges[0] - 5;
    const xMax = edges[edges.length - 1] + 5;
    const maxPct = Math.max(10, ...bins.map(v => (typeof v === "number" && Number.isFinite(v) ? v : 0)));
    const yMax = Math.ceil(maxPct / 5) * 5;
    const xToPx = v => ml + ((Math.max(xMin, Math.min(xMax, v)) - xMin) / (xMax - xMin)) * plotW;
    const yToPx = v => mt + plotH - (v / yMax) * plotH;

    const tailColor = d.odds <= 10 ? "var(--bad-strong, #f87171)" : (d.odds < 25 ? "var(--orange, #fb923c)" : "var(--good-strong, #2ed3b7)");
    const needleColor = d.odds <= 10 ? "var(--bad, #fb7185)" : (d.odds < 25 ? "var(--warn-strong, #fbbf24)" : "var(--good, #5eead4)");

    svg.append(
      raSvgEl("line", {
        x1: ml,
        x2: width - mr,
        y1: (mt + plotH).toFixed(1),
        y2: (mt + plotH).toFixed(1),
        stroke: "var(--chart-axis, #597984)",
        "stroke-width": "1",
      })
    );

    for (let i = 0; i <= edges.length; i++) {
      const bLo = i === 0 ? xMin : edges[i - 1];
      const bHi = i === edges.length ? xMax : edges[i];
      const pct = typeof bins[i] === "number" && Number.isFinite(bins[i]) ? bins[i] : 0;
      const x0 = xToPx(bLo) + 1.5;
      const x1 = xToPx(bHi) - 1.5;
      const y0 = yToPx(pct);
      const bh = Math.max(0, mt + plotH - y0);
      if (bh > 0) {
        svg.append(
          raSvgEl("rect", {
            x: x0.toFixed(1),
            y: y0.toFixed(1),
            width: Math.max(2, x1 - x0).toFixed(1),
            height: bh.toFixed(1),
            rx: "2",
            fill: bHi > d.imp ? tailColor : "var(--line, #233942)",
            opacity: bHi > d.imp ? "0.84" : "0.85",
          })
        );
      }
    }

    for (let xv = -20; xv <= 40; xv += 20) {
      svg.append(
        raSvgEl(
          "text",
          {
            x: xToPx(xv).toFixed(1),
            y: (height - 8).toFixed(1),
            fill: "var(--text-muted, #8aa4ad)",
            "font-size": "9.5",
            "font-family": "JetBrains Mono, ui-monospace, monospace",
            "text-anchor": "middle",
          },
          xv === 0 ? "0%" : `${xv > 0 ? "+" : "−"}${Math.abs(xv)}%`
        )
      );
    }

    if (dist && typeof dist.median === "number" && Number.isFinite(dist.median)) {
      const mx = xToPx(dist.median);
      svg.append(
        raSvgEl("line", {
          x1: mx.toFixed(1),
          x2: mx.toFixed(1),
          y1: mt + 2,
          y2: (mt + plotH).toFixed(1),
          stroke: "var(--text-muted, #95adb5)",
          "stroke-width": "1",
          "stroke-dasharray": "3,3",
        })
      );
    }

    if (typeof hist5 === "number" && Number.isFinite(hist5)) {
      const hx = xToPx(hist5);
      const hAlignRight = hx > width - 90;
      const hAlignLeft = hx < ml + 65;
      const hGroup = raSvgEl("g", { class: "exp-inline-hist5" });
      hGroup.append(
        raSvgEl("title", null, `Own trailing 5Y EPS CAGR: ${raFmtPct(hist5)}/yr`),
        raSvgEl("line", {
          x1: hx.toFixed(1),
          x2: hx.toFixed(1),
          y1: mt,
          y2: (mt + plotH).toFixed(1),
          stroke: "var(--purple-strong, #a78bfa)",
          "stroke-width": "1.6",
          "stroke-dasharray": "3,3",
        }),
        raSvgEl("circle", {
          cx: hx.toFixed(1),
          cy: mt,
          r: "3",
          fill: "var(--purple-strong, #a78bfa)",
        }),
        raSvgEl(
          "text",
          {
            x: (hAlignRight ? hx - 4 : (hAlignLeft ? hx + 4 : hx)).toFixed(1),
            y: (mt - 11).toFixed(1),
            fill: "var(--purple-strong, #a78bfa)",
            "font-size": "9.5",
            "font-weight": "600",
            "font-family": "JetBrains Mono, ui-monospace, monospace",
            "text-anchor": hAlignRight ? "end" : (hAlignLeft ? "start" : "middle"),
          },
          `5Y ${raFmtPct(hist5)}`
        )
      );
      svg.append(hGroup);
    }

    const nx = xToPx(d.imp);
    const alignRight = nx > width - 150;
    const alignLeft = nx < ml + 105;
    svg.append(
      raSvgEl("line", {
        x1: nx.toFixed(1),
        x2: nx.toFixed(1),
        y1: mt,
        y2: (mt + plotH).toFixed(1),
        stroke: needleColor,
        "stroke-width": "2.2",
      }),
      raSvgEl("circle", {
        cx: nx.toFixed(1),
        cy: mt,
        r: "3.5",
        fill: needleColor,
      }),
      raSvgEl(
        "text",
        {
          x: (alignRight ? nx - 5 : (alignLeft ? nx + 5 : nx)).toFixed(1),
          y: (mt - 28).toFixed(1),
          fill: needleColor,
          "font-size": "10",
          "font-weight": "700",
          "font-family": "JetBrains Mono, ui-monospace, monospace",
          "text-anchor": alignRight ? "end" : (alignLeft ? "start" : "middle"),
        },
        `Implied ${raFmtPct(d.imp)}/yr · ${expFmtOdds(d.odds)} odds`
      )
    );

    return svg;
  }

  async function mountInlineExpectations(container, rawSymbol) {
    if (!container || !rawSymbol) return;
    const payload = await loadExpectationsData();
    if (!payload || !Array.isArray(payload.stocks)) return;
    const symUp = String(rawSymbol).trim().toUpperCase();
    const baseT = symUp.split(":", 1)[0];
    const stock =
      payload.stocks.find(s => String(s.sym || "").toUpperCase() === symUp) ||
      payload.stocks.find(s => String(s.t || "").toUpperCase() === baseT) ||
      payload.stocks.find(s => String(s.t || "").toUpperCase().replace(".", "-") === baseT.replace(".", "-"));
    if (!stock || !stock.h) return;

    const avail = EXP_HORIZONS.filter(h => Boolean(stock.h[h]));
    if (!avail.length) return;
    let assumptions = readSavedExpectationsAssumptions();
    let activeH = avail.includes(assumptions.horizon) ? assumptions.horizon : avail[0];
    let lastSig = JSON.stringify(assumptions);

    const tierLabels = payload.tierLabels || {};
    const baseRates = payload.baseRates || {};
    const span = payload.baseRateSpan || "1995–2026";

    const existing = container.querySelector(".exp-inline-card");
    if (existing) existing.remove();

    const card = document.createElement("div");
    card.className = "sc-card exp-inline-card";
    card.id = "stock-expectations";

    const renderCard = () => {
      const d = computeInlineExpectations(stock, baseRates, activeH, assumptions);
      const dist = baseRates[activeH] && baseRates[activeH][stock.tier];
      const tierLabel = tierLabels[stock.tier] || stock.tier;
      const customActive = isCustomExpectations(assumptions);
      const exitParam = assumptions.exitMode === "custom"
        ? String(Math.round(assumptions.customExitPe))
        : assumptions.exitMode;

      const head = document.createElement("div");
      head.className = "exp-inline-head";

      const titleWrap = document.createElement("div");
      const h3 = document.createElement("h3");
      h3.textContent = "Market Expectations (Reverse-DCF Base Rates)";
      const sub = document.createElement("p");
      sub.className = "exp-inline-sub";
      sub.textContent = `${assumptions.targetReturn.toFixed(1)}%/yr target · ${expExitModeLabel(assumptions.exitMode, assumptions.customExitPe)} · ${tierLabel} peer base rates (${span})`;
      titleWrap.append(h3, sub);

      const ctrl = document.createElement("div");
      ctrl.className = "exp-inline-controls";
      const tabs = document.createElement("div");
      tabs.className = "exp-inline-tabs";
      tabs.setAttribute("role", "group");
      tabs.setAttribute("aria-label", "Market Expectations horizon");
      for (const hk of avail) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = hk === activeH ? "exp-inline-tab is-active" : "exp-inline-tab";
        btn.setAttribute("aria-pressed", hk === activeH ? "true" : "false");
        btn.textContent = EXP_HORIZON_LABELS[hk];
        btn.addEventListener("click", () => {
          activeH = hk;
          assumptions = { ...assumptions, horizon: hk };
          lastSig = JSON.stringify(assumptions);
          writeSavedExpectationsAssumptions(assumptions);
          renderCard();
        });
        tabs.append(btn);
      }

      ctrl.append(tabs);

      if (customActive) {
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "exp-inline-reset";
        resetBtn.textContent = "Reset defaults";
        resetBtn.addEventListener("click", () => {
          clearSavedExpectationsAssumptions();
          assumptions = expDefaultAssumptions();
          activeH = avail.includes(assumptions.horizon) ? assumptions.horizon : avail[0];
          lastSig = JSON.stringify(assumptions);
          renderCard();
        });
        ctrl.append(resetBtn);
      }

      const fullLink = document.createElement("a");
      fullLink.className = "exp-inline-link";
      fullLink.href = `/expectations?ticker=${encodeURIComponent(stock.t)}&h=${activeH}&r=${encodeURIComponent(String(assumptions.targetReturn))}&exit=${encodeURIComponent(exitParam)}`;
      fullLink.textContent = "Stress-test assumptions →";
      ctrl.append(fullLink);
      head.append(titleWrap, ctrl);

      const meta = document.createElement("div");
      meta.className = "exp-inline-meta";
      const badge = document.createElement("span");
      badge.className = `exp-badge exp-badge--sm ${expBadgeClass(d.regime)}`;
      badge.textContent = expShortRegime(d.regime);
      meta.append(badge);
      const pills = [
        `P/E ${stock.pe.toFixed(1)}× (${stock.epsSrc}) → ${d.exitPe.toFixed(1)}×`,
        `Tier ${tierLabel}`,
        `Implied ${raFmtPct(d.imp)}/yr`,
        `Odds ${expFmtOdds(d.odds)}`,
      ];
      if (typeof stock.hist5 === "number" && Number.isFinite(stock.hist5)) {
        pills.push(`5Y Hist ${raFmtPct(stock.hist5)}/yr`);
      }
      for (const txt of pills) {
        const sp = document.createElement("span");
        sp.className = "exp-inline-pill";
        sp.textContent = txt;
        meta.append(sp);
      }

      const wrap = document.createElement("div");
      wrap.className = "exp-chart-wrap";
      wrap.append(buildCompactBaseRateSvg(dist, d, stock.t, activeH, tierLabel, stock.hist5));

      const note = document.createElement("p");
      note.className = "exp-inline-note";
      const nPeers = dist && dist.n ? dist.n.toLocaleString("en-US") : "0";
      let noteTxt = `To return ${assumptions.targetReturn.toFixed(1)}%/yr over ${activeH === "10y" ? "10" : "5"} years assuming exit P/E ${d.exitPe.toFixed(1)}×, ${stock.t} must grow EPS at ${raFmtPct(d.imp)}/yr — achieved by ${expFmtOdds(d.odds)} of ${nPeers} historical ${tierLabel} company-periods (tier median ${dist ? raFmtPct(dist.median) : "—"}/yr).`;
      if (typeof stock.hist5 === "number" && Number.isFinite(stock.hist5)) {
        const diff = stock.hist5 - d.imp;
        noteTxt += Math.abs(diff) < 0.05
          ? ` Own 5Y EPS growth: ${raFmtPct(stock.hist5)}/yr (matching the bar).`
          : ` Own 5Y EPS growth: ${raFmtPct(stock.hist5)}/yr (${diff > 0 ? "above" : "below"} the bar by ${Math.abs(diff).toFixed(1)} pp).`;
      }
      note.textContent = noteTxt;

      card.replaceChildren(head, meta, wrap, note);
    };

    const syncFromStorage = () => {
      if (!card.isConnected) return;
      const next = readSavedExpectationsAssumptions();
      const nextSig = JSON.stringify(next);
      const needsHorizonSync = avail.includes(next.horizon) && next.horizon !== activeH;
      if (nextSig === lastSig && !needsHorizonSync) return;
      assumptions = next;
      lastSig = nextSig;
      if (avail.includes(next.horizon)) activeH = next.horizon;
      renderCard();
    };

    if (container._expSyncAbort && typeof container._expSyncAbort.abort === "function") {
      container._expSyncAbort.abort();
    }
    const syncAbort = typeof AbortController !== "undefined" ? new AbortController() : null;
    container._expSyncAbort = syncAbort;
    const listenerOpts = syncAbort ? { signal: syncAbort.signal } : undefined;

    if (typeof window !== "undefined") {
      window.addEventListener("pageshow", syncFromStorage, listenerOpts);
      window.addEventListener("storage", ev => {
        if (!ev.key || ev.key === EXP_STORAGE_KEY) syncFromStorage();
      }, listenerOpts);
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") syncFromStorage();
      }, listenerOpts);
    }

    renderCard();
    container.append(card);
  }

  let ecDataPromise = null;

  function loadEarningsCalendarData() {
    if (!ecDataPromise) {
      ecDataPromise = (async () => {
        const urls = ["/data/earnings_calendar.json", "../data/earnings_calendar.json", "data/earnings_calendar.json"];
        for (const u of urls) {
          try {
            const resp = await fetch(u, { cache: "no-store" });
            if (resp.ok) {
              const json = await resp.json();
              if (json && Array.isArray(json.stocks)) return json;
            }
          } catch {
            // Try next candidate path.
          }
        }
        return null;
      })();
    }
    return ecDataPromise;
  }

  function computeDaysBetweenIso(fromIso, toIso) {
    if (!fromIso || !toIso) return null;
    const f = Date.parse(`${String(fromIso).slice(0, 10)}T00:00:00Z`);
    const t = Date.parse(`${String(toIso).slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(f) || !Number.isFinite(t)) return null;
    return Math.round((t - f) / DAY_MS);
  }

  function formatIsoDateShort(isoStr) {
    if (!isoStr || typeof isoStr !== "string") return "—";
    const ms = Date.parse(`${isoStr.slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(ms)) return "—";
    return new Date(ms).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatEarningsCalloutData(entry, todayIso, asOfIso) {
    if (!entry || typeof entry !== "object") return null;
    const ticker = String(entry.t || "").trim().toUpperCase();
    const linkHref = `/earnings-calendar?ticker=${encodeURIComponent(ticker)}`;
    const asOfText = asOfIso ? `As of ${formatIsoDateShort(asOfIso)}` : "";
    const timingMap = {
      bmo: "Before Open (BMO)",
      amc: "After Close (AMC)",
      tbd: "Time TBD",
    };

    if (!entry.date) {
      const prevTxt = entry.prevDate ? ` · Last reported ${formatIsoDateShort(entry.prevDate)}` : "";
      return {
        state: "unscheduled",
        dateLabel: "Date not yet announced",
        countdown: null,
        timingLabel: null,
        statusLabel: null,
        epsLabel: null,
        quarterLabel: null,
        primaryText: `Next earnings: Date not yet announced${prevTxt}`,
        asOfText,
        linkHref,
      };
    }

    const daysAway = computeDaysBetweenIso(todayIso, entry.date);
    const dateLabel = formatIsoDateShort(entry.date);
    if (daysAway !== null && daysAway < 0) {
      return {
        state: "passed",
        dateLabel,
        countdown: null,
        timingLabel: null,
        statusLabel: "Refresh pending",
        epsLabel: null,
        quarterLabel: entry.quarter || null,
        primaryText: `Last scheduled ${dateLabel} · Reported (refresh pending)`,
        asOfText,
        linkHref,
      };
    }

    let countdown = null;
    if (daysAway === 0) countdown = "Today";
    else if (daysAway === 1) countdown = "Tomorrow";
    else if (daysAway !== null && daysAway > 1) countdown = `In ${daysAway}d`;

    const timingLabel = timingMap[entry.time] || "Time TBD";
    const statusLabel = entry.status === "confirmed" ? "Confirmed" : "Estimated";
    const epsLabel = isFiniteNum(entry.epsEst) ? `Est. EPS ${formatEps(entry.epsEst)}` : null;
    const quarterLabel = entry.quarter ? String(entry.quarter) : null;

    return {
      state: "upcoming",
      dateLabel,
      countdown,
      timingLabel,
      statusLabel,
      epsLabel,
      quarterLabel,
      primaryText: `Next earnings: ${dateLabel}`,
      asOfText,
      linkHref,
    };
  }

  async function mountInlineEarningsCallout(rawSymbol) {
    if (typeof document === "undefined" || typeof document.querySelector !== "function" || !rawSymbol) return;
    const heading = document.querySelector(".stock-heading");
    if (!heading) return;
    const payload = await loadEarningsCalendarData();
    if (!payload || !Array.isArray(payload.stocks)) return;

    const symUp = String(rawSymbol).trim().toUpperCase();
    const baseT = symUp.split(":", 1)[0];
    const baseDot = baseT.replace(/-/g, ".");
    const entry =
      payload.stocks.find(s => String(s.sym || "").toUpperCase() === symUp) ||
      payload.stocks.find(s => String(s.t || "").toUpperCase() === baseT) ||
      payload.stocks.find(s => String(s.t || "").toUpperCase() === baseDot) ||
      payload.stocks.find(s => String(s.slug || "").toUpperCase() === `${baseDot}-US`);
    if (!entry) return;

    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const info = formatEarningsCalloutData(entry, todayIso, payload.asOf);
    if (!info) return;

    const existing = document.getElementById("stock-earnings-callout");
    if (existing) existing.remove();

    const wrap = document.createElement("div");
    wrap.id = "stock-earnings-callout";
    wrap.className = `stock-earnings-callout stock-earnings-callout--${info.state}`;
    wrap.setAttribute("role", "status");

    const mainRow = document.createElement("div");
    mainRow.className = "stock-ec-main";

    const label = document.createElement("span");
    label.className = "stock-ec-label";
    label.textContent = info.primaryText;
    mainRow.append(label);

    if (info.countdown) {
      const cd = document.createElement("span");
      cd.className = "stock-ec-pill stock-ec-pill--countdown";
      cd.textContent = info.countdown;
      mainRow.append(cd);
    }
    if (info.timingLabel) {
      const tm = document.createElement("span");
      tm.className = "stock-ec-pill";
      tm.textContent = info.timingLabel;
      mainRow.append(tm);
    }
    if (info.statusLabel) {
      const st = document.createElement("span");
      const cls = info.statusLabel === "Confirmed"
        ? "stock-ec-pill stock-ec-pill--confirmed"
        : (info.state === "passed" ? "stock-ec-pill stock-ec-pill--pending" : "stock-ec-pill stock-ec-pill--est");
      st.className = cls;
      st.textContent = info.statusLabel;
      mainRow.append(st);
    }
    if (info.quarterLabel) {
      const qr = document.createElement("span");
      qr.className = "stock-ec-meta";
      qr.textContent = info.quarterLabel;
      mainRow.append(qr);
    }
    if (info.epsLabel) {
      const ep = document.createElement("span");
      ep.className = "stock-ec-meta";
      ep.textContent = info.epsLabel;
      mainRow.append(ep);
    }

    const actions = document.createElement("div");
    actions.className = "stock-ec-actions";
    if (info.asOfText) {
      const asof = document.createElement("span");
      asof.className = "stock-ec-asof";
      asof.textContent = info.asOfText;
      actions.append(asof);
    }
    const calLink = document.createElement("a");
    calLink.className = "stock-ec-link";
    calLink.href = info.linkHref;
    calLink.textContent = "Calendar →";
    actions.append(calLink);

    wrap.append(mainRow, actions);
    const periodEl = heading.querySelector(".stock-period");
    if (periodEl && typeof periodEl.after === "function") {
      periodEl.after(wrap);
    } else {
      heading.append(wrap);
    }
  }

  if (typeof module !== "undefined") {
    module.exports = {
      dayToIso,
      formatDateLabel,
      formatUsd,
      formatEps,
      formatCompactUsd,
      formatSignedPct,
      formatSignedPp,
      formatPe,
      validate,
      computeSma,
      sliceDaily,
      buildLynchSeries,
      niceLogTicks,
      computeLockedLogScale,
      interpolateAnnualSeries,
      medianPriceAroundDay,
      computeCagrAttribution,
      buildCompactWaterfallSvg,
      buildCompactBaseRateSvg,
      EXP_STORAGE_KEY,
      readSavedExpectationsAssumptions,
      writeSavedExpectationsAssumptions,
      isCustomExpectations,
      computeInlineExpectations,
      computeDaysBetweenIso,
      formatEarningsCalloutData,
    };
  }
  if (typeof document === "undefined") return;

  const section = document.getElementById("stock-charts");
  const root = document.getElementById("stock-charts-root");
  const status = document.getElementById("stock-charts-status");
  if (!section || !root || !status) return;

  const init = async () => {
    const symbol = resolveSymbol();
    if (!symbol) {
      status.textContent = "Select a stock from the rankings to view its price and earnings charts.";
      section.dataset.state = "unavailable";
      return;
    }
    mountInlineEarningsCallout(symbol);
    let loaded = null;
    for (const url of candidateJsonUrls(symbol)) {
      try {
        const resp = await fetch(url, { cache: "no-store" });
        if (!resp.ok) continue;
        const json = await resp.json();
        if (validate(json)) {
          loaded = json;
          break;
        }
      } catch {
        // Try next candidate path.
      }
    }
    if (!loaded) {
      status.textContent = "Interactive price and earnings history charts are currently unavailable for this stock.";
      section.dataset.state = "unavailable";
      return;
    }
    section.dataset.state = "ready";
    status.hidden = true;
    mountCharts(root, loaded);
    let analyticsSlots = section.querySelector(".stock-analytics-slots");
    if (!analyticsSlots) {
      analyticsSlots = document.createElement("div");
      analyticsSlots.className = "stock-analytics-slots";
      section.append(analyticsSlots);
    }
    let raSlot = document.getElementById("stock-return-anatomy-slot");
    if (!raSlot) {
      raSlot = document.createElement("div");
      raSlot.id = "stock-return-anatomy-slot";
      analyticsSlots.append(raSlot);
    } else if (raSlot.parentElement !== analyticsSlots) {
      analyticsSlots.append(raSlot);
    }
    mountInlineReturnAnatomy(raSlot, symbol);
    let expSlot = document.getElementById("stock-expectations-slot");
    if (!expSlot) {
      expSlot = document.createElement("div");
      expSlot.id = "stock-expectations-slot";
      analyticsSlots.append(expSlot);
    } else if (expSlot.parentElement !== analyticsSlots) {
      analyticsSlots.append(expSlot);
    }
    mountInlineExpectations(expSlot, symbol);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
