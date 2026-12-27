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
          svgNode("stop", { offset: "0%", "stop-color": "#dceae6", "stop-opacity": "0.14" }),
          svgNode("stop", { offset: "100%", "stop-color": "#dceae6", "stop-opacity": "0" })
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
      const lynchCard = createLynchCard();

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
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
