/* Interactive Tax Drag & Compounding Lab for #tax-drag-lab.
   Zero external dependencies; safe DOM APIs only; L003-safe finite formatting.
   Exposes pure calculation helpers via CommonJS for Node unit testing. */
(() => {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";

  const TAX_PRESETS = [
    { id: "it", label: "Italy 26%", value: 26 },
    { id: "de", label: "Germany 26.38%", value: 26.38 },
    { id: "uk", label: "UK 24%", value: 24 },
    { id: "us15", label: "US 15%", value: 15 },
    { id: "us20", label: "US 20%", value: 20 },
    { id: "free", label: "0%", value: 0 },
  ];

  const TURNOVER_PRESETS = [
    { id: "bh", label: "Buy & Hold 0%", value: 0 },
    { id: "quality", label: "Quality 15%", value: 15 },
    { id: "buffered", label: "Buffered 60%", value: 60 },
    { id: "annual", label: "Annual 100%", value: 100 },
    { id: "quarterly", label: "Quarterly 200%", value: 200 },
  ];

  const GAIN_PRESETS = [
    { id: "g25", label: "+25%", value: 25 },
    { id: "g50", label: "+50%", value: 50 },
    { id: "g100", label: "+100% (2×)", value: 100 },
    { id: "g200", label: "+200% (3×)", value: 200 },
    { id: "g400", label: "+400% (5×)", value: 400 },
  ];

  function toFinite(val, fallback) {
    if (val === null || val === undefined || val === "") return fallback;
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(val, min, max, fallback) {
    const n = toFinite(val, fallback);
    return Math.min(max, Math.max(min, n));
  }

  function formatEuro(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    return new Intl.NumberFormat("en-IE", {
      style: "currency",
      currency: "EUR",
      maximumFractionDigits: 0,
    }).format(value);
  }

  function formatSignedEuro(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    const rounded = Math.round(value);
    if (rounded === 0) return "€0";
    return `${rounded > 0 ? "+" : "−"}${formatEuro(Math.abs(rounded))}`;
  }

  function compactEuro(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    const abs = Math.abs(value);
    const sign = value < 0 ? "−" : "";
    if (abs >= 1e6) return `${sign}€${(abs / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}M`;
    if (abs >= 1e3) return `${sign}€${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`;
    return `${sign}€${Math.round(abs)}`;
  }

  function formatPct(value, digits = 2) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    return `${value.toFixed(digits)}%`;
  }

  function formatSignedPp(value, digits = 2) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    const rounded = Number(value.toFixed(digits));
    if (rounded === 0) return `0.${"0".repeat(digits)} pp/yr`;
    return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(digits)} pp/yr`;
  }

  function formatYears(value) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    if (value <= 0) return "Immediate";
    if (value < 10) return `${value.toFixed(1)} yrs`;
    return `${Math.round(value)} yrs`;
  }

  function normalizeTurnoverParams(raw = {}) {
    return {
      principal: clamp(raw.principal, 100, 1e9, 10000),
      preTaxReturnPct: clamp(raw.preTaxReturnPct, -20, 50, 12),
      years: Math.round(clamp(raw.years, 1, 60, 20)),
      taxRatePct: clamp(raw.taxRatePct, 0, 60, 26),
      turnoverPct: clamp(raw.turnoverPct, 0, 1000, 100),
      roundTripCostPct: clamp(raw.roundTripCostPct, 0, 10, 0.3),
      dividendYieldPct: clamp(raw.dividendYieldPct, 0, 20, 0),
    };
  }

  function runTurnoverCore(params) {
    const P = params.principal;
    const r = params.preTaxReturnPct / 100;
    const N = params.years;
    const tau = params.taxRatePct / 100;
    const T = params.turnoverPct / 100;
    const c = params.roundTripCostPct / 100;
    const d = params.dividendYieldPct / 100;

    // Continuous proportional sub-periods: for T <= 1, one annual rebalance of
    // fraction T; for T > 1, floor(T) full turns spaced by dt = 1/T plus a final
    // fractional turn (rem, dt = rem/T). Prevents artificial step jumps at T=100%.
    // Dividends stay on a fixed annual year-end schedule so T > 100% never
    // accelerates dividend taxation.
    const steps = [];
    if (T <= 1) {
      steps.push({ dt: 1, u: T });
    } else {
      const fullTurns = Math.floor(T);
      const rem = T - fullTurns;
      for (let k = 0; k < fullTurns; k++) steps.push({ dt: 1 / T, u: 1 });
      if (rem > 1e-12) steps.push({ dt: rem / T, u: rem });
    }

    let M = P;
    let B = P;
    let cumTaxPaid = 0;
    let cumFrictionPaid = 0;

    const series = [
      {
        year: 0,
        bhUnliq: P,
        bhLiq: P,
        activeUnliq: P,
        activeLiq: P,
        activeBasis: P,
      },
    ];

    for (let yr = 1; yr <= N; yr++) {
      const mYearStart = M;
      for (let s = 0; s < steps.length; s++) {
        const { dt, u } = steps[s];
        const gSub = Math.pow(Math.max(1e-9, 1 + r - d), dt) - 1;
        const mPre = Math.max(0, M * (1 + gSub));
        const bPre = B;

        if (u > 0) {
          const grossSold = u * mPre;
          const friction = c * grossSold;
          const netProceeds = Math.max(0, grossSold - friction);
          const basisSold = u * bPre;
          const realizedGain = Math.max(0, netProceeds - basisSold);
          const tradeTax = tau * realizedGain;
          const reinvested = Math.max(0, netProceeds - tradeTax);

          M = (1 - u) * mPre + reinvested;
          B = (1 - u) * bPre + reinvested;
          cumTaxPaid += tradeTax;
          cumFrictionPaid += friction;
        } else {
          M = mPre;
          B = bPre;
        }
      }

      if (d > 0) {
        const divCash = Math.max(0, mYearStart * d);
        const divTax = tau * divCash;
        const divNet = divCash - divTax;
        M += divNet;
        B += divNet;
        cumTaxPaid += divTax;
      }

      const bhUnliq = P * Math.pow(Math.max(0, 1 + r), yr);
      const bhLiq = bhUnliq - tau * Math.max(0, bhUnliq - P);
      const termTax = tau * Math.max(0, M - B);
      const activeLiq = Math.max(0, M - termTax);

      series.push({
        year: yr,
        bhUnliq,
        bhLiq,
        activeUnliq: M,
        activeLiq,
        activeBasis: B,
      });
    }

    const last = series[series.length - 1];
    const terminalTaxBH = tau * Math.max(0, last.bhUnliq - P);
    const terminalTaxActive = tau * Math.max(0, last.activeUnliq - last.activeBasis);

    return {
      series,
      bhUnliqFinal: last.bhUnliq,
      bhLiqFinal: last.bhLiq,
      activeUnliqFinal: last.activeUnliq,
      activeLiqFinal: last.activeLiq,
      activeBasisFinal: last.activeBasis,
      cumTaxPaid,
      cumFrictionPaid,
      terminalTaxBH,
      terminalTaxActive,
    };
  }

  function solveRequiredAlpha(params, targetBhLiqFinal) {
    const baseR = params.preTaxReturnPct / 100;
    const evalFinal = (rDecimal) =>
      runTurnoverCore({ ...params, preTaxReturnPct: rDecimal * 100 }).activeLiqFinal;

    if (evalFinal(baseR) >= targetBhLiqFinal - 1e-7) {
      return { requiredReturnPct: params.preTaxReturnPct, requiredAlphaPp: 0, alphaCapped: false };
    }

    let lo = baseR;
    let hi = baseR + 0.05;
    const maxHi = baseR + 1.5;

    while (hi < maxHi && evalFinal(hi) < targetBhLiqFinal) {
      hi = Math.min(maxHi, hi + Math.max(0.05, (hi - baseR) * 0.8));
    }

    if (evalFinal(hi) < targetBhLiqFinal) {
      return {
        requiredReturnPct: hi * 100,
        requiredAlphaPp: (hi - baseR) * 100,
        alphaCapped: true,
      };
    }

    for (let i = 0; i < 64; i++) {
      const mid = (lo + hi) / 2;
      if (evalFinal(mid) < targetBhLiqFinal) lo = mid;
      else hi = mid;
      if (hi - lo < 1e-10) break;
    }

    const rStar = (lo + hi) / 2;
    return {
      requiredReturnPct: rStar * 100,
      requiredAlphaPp: Math.max(0, (rStar - baseR) * 100),
      alphaCapped: false,
    };
  }

  function simulateTurnoverComparison(raw = {}) {
    const params = normalizeTurnoverParams(raw);
    const core = runTurnoverCore(params);
    const P = params.principal;
    const N = params.years;
    const r = params.preTaxReturnPct / 100;

    const wealthLost = core.bhLiqFinal - core.activeLiqFinal;
    const wealthLostPct = core.bhLiqFinal > 0 ? (wealthLost / core.bhLiqFinal) * 100 : 0;
    const bhAfterTaxCagr = core.bhLiqFinal > 0 ? Math.pow(core.bhLiqFinal / P, 1 / N) - 1 : -1;
    const activeAfterTaxCagr = core.activeLiqFinal > 0 ? Math.pow(core.activeLiqFinal / P, 1 / N) - 1 : -1;
    const bhDragPp = (r - bhAfterTaxCagr) * 100;
    const activeDragPp = (r - activeAfterTaxCagr) * 100;
    const extraTradingDragPp = (bhAfterTaxCagr - activeAfterTaxCagr) * 100;
    const alpha = solveRequiredAlpha(params, core.bhLiqFinal);

    const activeLabel =
      params.turnoverPct === 0 && params.dividendYieldPct > 0
        ? "Distributing hold"
        : params.turnoverPct === 0
          ? "Same as Buy & Hold"
          : "Active trading";

    return {
      params,
      activeLabel,
      ...core,
      wealthLost,
      wealthLostPct,
      bhAfterTaxCagrPct: bhAfterTaxCagr * 100,
      activeAfterTaxCagrPct: activeAfterTaxCagr * 100,
      bhDragPp,
      activeDragPp,
      extraTradingDragPp,
      requiredReturnPct: alpha.requiredReturnPct,
      requiredAlphaPp: alpha.requiredAlphaPp,
      alphaCapped: alpha.alphaCapped,
    };
  }

  function normalizeSwitchParams(raw = {}) {
    return {
      positionValue: clamp(raw.positionValue, 100, 1e9, 10000),
      embeddedGainPct: clamp(raw.embeddedGainPct, 0, 1000, 100),
      holdReturnPct: clamp(raw.holdReturnPct, -20, 50, 10),
      switchReturnPct: clamp(raw.switchReturnPct, -20, 50, 12),
      horizonYears: Math.round(clamp(raw.horizonYears, 1, 40, 10)),
      taxRatePct: clamp(raw.taxRatePct, 0, 60, 26),
      roundTripCostPct: clamp(raw.roundTripCostPct, 0, 10, 0.3),
      lossCarryforward: clamp(raw.lossCarryforward, 0, 1e9, 0),
    };
  }

  function evalHoldState(V0, B0, rHold, tau, t) {
    const gross = V0 * Math.pow(Math.max(0, 1 + rHold), t);
    const tax = tau * Math.max(0, gross - B0);
    return { gross, net: Math.max(0, gross - tax), tax };
  }

  function evalSwitchState(V1, rSwitch, tau, t) {
    const gross = V1 * Math.pow(Math.max(0, 1 + rSwitch), t);
    const tax = tau * Math.max(0, gross - V1);
    return { gross, net: Math.max(0, gross - tax), tax };
  }

  function solveRequiredSwitchReturn(V1, holdNetFinal, H, tau) {
    if (V1 <= 0) return { requiredSwitchReturnPct: null, switchCapped: true };
    const evalNet = (rDec) => evalSwitchState(V1, rDec, tau, H).net;

    // Closed form when target requires a gain (gross >= V1, tax applies)
    if (holdNetFinal >= V1) {
      if (tau < 1) {
        const ratio = (holdNetFinal / V1 - tau) / (1 - tau);
        if (ratio > 0) {
          return {
            requiredSwitchReturnPct: (Math.pow(ratio, 1 / H) - 1) * 100,
            switchCapped: false,
          };
        }
      }
    } else {
      // Target is below V1: no tax on loss, exact closed form
      const ratio = holdNetFinal / V1;
      if (ratio >= 0) {
        return {
          requiredSwitchReturnPct: (Math.pow(ratio, 1 / H) - 1) * 100,
          switchCapped: false,
        };
      }
    }

    // Bisection fallback for extreme degenerate cases
    let lo = -0.99;
    let hi = 2.0;
    if (evalNet(hi) < holdNetFinal) {
      return { requiredSwitchReturnPct: hi * 100, switchCapped: true };
    }
    for (let i = 0; i < 64; i++) {
      const mid = (lo + hi) / 2;
      if (evalNet(mid) < holdNetFinal) lo = mid;
      else hi = mid;
      if (hi - lo < 1e-10) break;
    }
    return { requiredSwitchReturnPct: ((lo + hi) / 2) * 100, switchCapped: false };
  }

  function solveBreakEvenYear(V0, B0, V1, rHold, rSwitch, tau, maxScanYears = 60) {
    const diff = (t) =>
      evalSwitchState(V1, rSwitch, tau, t).net - evalHoldState(V0, B0, rHold, tau, t).net;

    const d0 = diff(0);

    // Strictly ahead at t=0 (e.g., loss carryforward shields tax > friction):
    // scan for Hold overtaking Switch regardless of rSwitch vs rHold.
    if (d0 > 1e-6) {
      let prevT = 0;
      const scanOvertake = (startT, endT, step) => {
        for (let t = startT; t <= endT + 1e-9; t += step) {
          const curD = diff(t);
          if (curD < 0) {
            let lo = prevT;
            let hi = t;
            for (let i = 0; i < 44; i++) {
              const mid = (lo + hi) / 2;
              if (diff(mid) >= 0) lo = mid;
              else hi = mid;
            }
            return (lo + hi) / 2;
          }
          prevT = t;
        }
        return null;
      };
      const overtake = scanOvertake(0.05, 2, 0.05) ?? scanOvertake(2.25, maxScanYears, 0.25);
      return { breakEvenYear: 0, immediateAdvantage: true, holdOvertakesYear: overtake };
    }

    // Tied at t=0 (e.g., c=0% and L0=0): check slope just after t=0 because
    // Hold's deferred-tax float can pull ahead immediately even if rSwitch >= rHold.
    const eps = 0.01;
    if (Math.abs(d0) <= 1e-6 && diff(eps) >= -1e-9) {
      let prevT = eps;
      for (let t = 0.25; t <= maxScanYears + 1e-9; t += 0.25) {
        const curD = diff(t);
        if (curD < 0) {
          let lo = prevT;
          let hi = t;
          for (let i = 0; i < 44; i++) {
            const mid = (lo + hi) / 2;
            if (diff(mid) >= 0) lo = mid;
            else hi = mid;
          }
          return { breakEvenYear: 0, immediateAdvantage: true, holdOvertakesYear: (lo + hi) / 2 };
        }
        prevT = t;
      }
      return { breakEvenYear: 0, immediateAdvantage: true, holdOvertakesYear: null };
    }

    const startScan = Math.abs(d0) <= 1e-6 ? eps : 0;
    const step = 0.1;
    let prevT = startScan;
    for (let t = startScan + step; t <= maxScanYears + 1e-9; t += step) {
      const curD = diff(t);
      if (curD >= 0) {
        let lo = prevT;
        let hi = t;
        for (let i = 0; i < 44; i++) {
          const mid = (lo + hi) / 2;
          if (diff(mid) < 0) lo = mid;
          else hi = mid;
        }
        return { breakEvenYear: (lo + hi) / 2, immediateAdvantage: false, holdOvertakesYear: null };
      }
      prevT = t;
    }
    return { breakEvenYear: null, immediateAdvantage: false, holdOvertakesYear: null };
  }

  function simulateSwitchDecision(raw = {}) {
    const params = normalizeSwitchParams(raw);
    const V0 = params.positionValue;
    const g = params.embeddedGainPct / 100;
    const B0 = V0 / (1 + g);
    const tau = params.taxRatePct / 100;
    const c = params.roundTripCostPct / 100;
    const L0 = params.lossCarryforward;
    const rHold = params.holdReturnPct / 100;
    const rSwitch = params.switchReturnPct / 100;
    const H = params.horizonYears;

    const friction0 = c * V0;
    const netProceeds0 = Math.max(0, V0 - friction0);
    const realizedGain0 = Math.max(0, netProceeds0 - B0);
    const lossUsed0 = Math.min(realizedGain0, L0);
    const taxableGain0 = Math.max(0, realizedGain0 - lossUsed0);
    const upfrontTax = tau * taxableGain0;
    const V1 = Math.max(0, netProceeds0 - upfrontTax);

    const workingCapitalDropEur = V0 - V1;
    const workingCapitalDropPct = V0 > 0 ? (workingCapitalDropEur / V0) * 100 : 0;

    const series = [];
    for (let yr = 0; yr <= H; yr++) {
      const hold = evalHoldState(V0, B0, rHold, tau, yr);
      const sw = evalSwitchState(V1, rSwitch, tau, yr);
      series.push({
        year: yr,
        holdGross: hold.gross,
        holdNet: hold.net,
        switchGross: sw.gross,
        switchNet: sw.net,
      });
    }

    const last = series[series.length - 1];
    const netAdvantage = last.switchNet - last.holdNet;
    const req = solveRequiredSwitchReturn(V1, last.holdNet, H, tau);
    const requiredSpreadPp =
      req.requiredSwitchReturnPct === null ? null : req.requiredSwitchReturnPct - params.holdReturnPct;
    const be = solveBreakEvenYear(V0, B0, V1, rHold, rSwitch, tau, 60);

    return {
      params,
      costBasis0: B0,
      friction0,
      netProceeds0,
      realizedGain0,
      lossUsed0,
      taxableGain0,
      upfrontTax,
      reinvestedCapital: V1,
      workingCapitalDropEur,
      workingCapitalDropPct,
      series,
      holdNetFinal: last.holdNet,
      switchNetFinal: last.switchNet,
      holdGrossFinal: last.holdGross,
      switchGrossFinal: last.switchGross,
      netAdvantage,
      requiredSwitchReturnPct: req.requiredSwitchReturnPct,
      requiredSpreadPp,
      switchCapped: req.switchCapped,
      breakEvenYear: be.breakEvenYear,
      immediateAdvantage: be.immediateAdvantage,
      holdOvertakesYear: be.holdOvertakesYear,
    };
  }

  // Export calculation engine for Node unit tests
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      TAX_PRESETS,
      TURNOVER_PRESETS,
      GAIN_PRESETS,
      clamp,
      formatEuro,
      formatSignedEuro,
      compactEuro,
      formatPct,
      formatSignedPp,
      formatYears,
      simulateTurnoverComparison,
      simulateSwitchDecision,
    };
  }

  // === Browser UI Controller ===
  if (typeof document === "undefined") return;

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function niceCeiling(maxVal) {
    if (!Number.isFinite(maxVal) || maxVal <= 0) return 10000;
    const mag = Math.pow(10, Math.floor(Math.log10(maxVal)));
    const norm = maxVal / mag;
    let step = 10;
    if (norm <= 1.2) step = 1.2;
    else if (norm <= 1.5) step = 1.5;
    else if (norm <= 2) step = 2;
    else if (norm <= 2.5) step = 2.5;
    else if (norm <= 3) step = 3;
    else if (norm <= 4) step = 4;
    else if (norm <= 5) step = 5;
    else if (norm <= 6) step = 6;
    else if (norm <= 8) step = 8;
    return step * mag;
  }

  function deoverlapLabels(items, top, bottom, minGap = 15) {
    items.sort((a, b) => a.idealY - b.idealY);
    for (let i = 0; i < items.length; i++) {
      let ly = Math.max(top + 8, Math.min(bottom - 3, items[i].idealY + 4));
      if (i > 0 && ly - items[i - 1].y < minGap) ly = items[i - 1].y + minGap;
      items[i].y = ly;
    }
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].y > bottom - 3) items[i].y = bottom - 3;
      if (i < items.length - 1 && items[i + 1].y - items[i].y < minGap) {
        items[i].y = items[i + 1].y - minGap;
      }
    }
    return items;
  }

  function chooseYearTicks(years) {
    const step = years <= 6 ? 1 : years <= 12 ? 2 : years <= 25 ? 5 : 10;
    const ticks = [0];
    for (let yr = step; yr < years; yr += step) {
      if (years - yr >= Math.max(1, step * 0.45)) ticks.push(yr);
    }
    ticks.push(years);
    return ticks;
  }

  function init() {
    const lab = document.getElementById("tax-drag-lab");
    if (!lab) return;

    const interactive = lab.querySelector(".tax-drag-interactive");
    const fallback = lab.querySelector(".tax-drag-fallback");
    if (!interactive) return;

    const tabTurnover = document.getElementById("tab-turnover");
    const tabSwitch = document.getElementById("tab-switch");
    const panelTurnover = document.getElementById("panel-turnover");
    const panelSwitch = document.getElementById("panel-switch");

    const tPlot = document.getElementById("td-turnover-plot");
    const sPlot = document.getElementById("td-switch-plot");

    let activeTab = "turnover";
    let lastTurnoverRes = null;
    let lastSwitchRes = null;

    function bindPair(rangeId, numId, onChange) {
      const range = document.getElementById(rangeId);
      const num = document.getElementById(numId);
      if (!range || !num) return null;

      const getVal = () => {
        const v = Number(num.value);
        return Number.isFinite(v) ? v : Number(range.value);
      };

      const setVal = (val, fire = false) => {
        const v = Number(val);
        if (!Number.isFinite(v)) return;
        const rMin = Number(range.min);
        const rMax = Number(range.max);
        num.value = String(v);
        range.value = String(Math.min(rMax, Math.max(rMin, v)));
        if (fire) onChange();
      };

      range.addEventListener("input", () => {
        num.value = range.value;
        onChange();
      });

      num.addEventListener("input", () => {
        if (num.value === "" || num.value === "-") return;
        const v = Number(num.value);
        if (!Number.isFinite(v)) return;
        const rMin = Number(range.min);
        const rMax = Number(range.max);
        range.value = String(Math.min(rMax, Math.max(rMin, v)));
        onChange();
      });

      num.addEventListener("change", () => {
        const nMin = num.min !== "" ? Number(num.min) : Number(range.min);
        const nMax = num.max !== "" ? Number(num.max) : Number(range.max);
        const clamped = clamp(num.value, nMin, nMax, Number(range.value));
        setVal(clamped, true);
      });

      return { range, num, getVal, setVal };
    }

    function syncPresetButtons(groupSelector, currentVal) {
      lab.querySelectorAll(groupSelector).forEach((btn) => {
        const pv = Number(btn.dataset.value);
        const active = Number.isFinite(pv) && Math.abs(pv - currentVal) < 0.015;
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }

    // === Draw Tab 1 SVG ===
    function drawTurnoverChart(res) {
      if (!tPlot || !res) return;
      const width = tPlot.clientWidth;
      const height = tPlot.clientHeight;
      if (!width || !height) return;

      const narrow = width < 480;
      const left = narrow ? 52 : 64;
      const right = width - (narrow ? 98 : 132);
      const top = 20;
      const bottom = height - 34;

      const years = res.params.years;
      const P = res.params.principal;
      const maxVal = Math.max(
        P,
        res.bhUnliqFinal,
        res.bhLiqFinal,
        res.activeLiqFinal,
        ...res.series.map((p) => Math.max(p.bhUnliq, p.bhLiq, p.activeLiq))
      );
      const yMax = niceCeiling(maxVal * 1.07);

      const x = (yr) => left + ((right - left) * yr) / years;
      const y = (val) => bottom - ((bottom - top) * val) / yMax;

      tPlot.setAttribute("viewBox", `0 0 ${width} ${height}`);
      tPlot.replaceChildren();

      const defs = svgEl("defs");
      const dragGrad = svgEl("linearGradient", { id: "td-drag-grad", x1: "0", y1: "0", x2: "0", y2: "1" });
      dragGrad.append(
        svgEl("stop", { offset: "0%", "stop-color": "var(--bad, #f29b9b)", "stop-opacity": "0.24" }),
        svgEl("stop", { offset: "100%", "stop-color": "var(--bad, #f29b9b)", "stop-opacity": "0.04" })
      );
      defs.append(dragGrad);
      tPlot.append(defs);

      const g = svgEl("g", { "aria-hidden": "true" });

      // Horizontal grid & Y ticks
      for (let i = 0; i <= 4; i++) {
        const val = (yMax * i) / 4;
        const py = y(val);
        g.append(
          svgEl("line", { x1: left, y1: py.toFixed(1), x2: right, y2: py.toFixed(1), class: i === 0 ? "chart-axis-spine" : "vm-grid" }),
          svgEl("text", { x: left - 8, y: (py + 4).toFixed(1), "text-anchor": "end", class: "vm-axis-label" }, compactEuro(val))
        );
      }

      // Y axis spine
      g.append(svgEl("line", { x1: left, y1: top, x2: left, y2: bottom, class: "chart-axis-spine" }));

      // X ticks
      chooseYearTicks(years).forEach((yr) => {
        const px = x(yr);
        g.append(
          svgEl("line", { x1: px.toFixed(1), y1: bottom, x2: px.toFixed(1), y2: bottom + 5, class: "chart-axis-spine" }),
          svgEl("text", { x: px.toFixed(1), y: bottom + 19, "text-anchor": "middle", class: "vm-axis-label" }, yr === 0 ? "0" : `${yr}y`)
        );
      });

      // Principal line
      const pyP = y(P);
      if (bottom - pyP > 10 && pyP > top + 6) {
        g.append(
          svgEl("line", { x1: left, y1: pyP.toFixed(1), x2: right, y2: pyP.toFixed(1), class: "comp-principal-line" })
        );
      }

      // Shaded wedge between BH liquidated and Active liquidated when Active trails
      if (res.wealthLost > 1) {
        const upperPts = res.series.map((p) => `${x(p.year).toFixed(2)} ${y(p.bhLiq).toFixed(2)}`);
        const lowerPts = [...res.series].reverse().map((p) => `${x(p.year).toFixed(2)} ${y(p.activeLiq).toFixed(2)}`);
        g.append(svgEl("path", { d: `M${upperPts.join(" L")} L${lowerPts.join(" L")} Z`, fill: "url(#td-drag-grad)" }));
      }

      const linePath = (key) => "M" + res.series.map((p) => `${x(p.year).toFixed(2)} ${y(p[key]).toFixed(2)}`).join(" L");

      // Curves
      g.append(
        svgEl("path", { d: linePath("bhUnliq"), class: "td-curve-unliq", fill: "none" }),
        svgEl("path", { d: linePath("bhLiq"), class: "td-curve-bh", fill: "none" }),
        svgEl("path", { d: linePath("activeLiq"), class: "td-curve-active", fill: "none" })
      );

      // End dots
      const endX = x(years);
      g.append(
        svgEl("circle", { cx: endX.toFixed(1), cy: y(res.bhUnliqFinal).toFixed(1), r: 3, class: "td-dot-unliq" }),
        svgEl("circle", { cx: endX.toFixed(1), cy: y(res.bhLiqFinal).toFixed(1), r: 4.5, class: "td-dot-bh" }),
        svgEl("circle", { cx: endX.toFixed(1), cy: y(res.activeLiqFinal).toFixed(1), r: 4.5, class: "td-dot-active" })
      );

      const labels = [
        { idealY: y(res.bhUnliqFinal), text: narrow ? `Pre ${compactEuro(res.bhUnliqFinal)}` : `Pre-tax ${compactEuro(res.bhUnliqFinal)}`, cls: "td-label-unliq" },
        { idealY: y(res.bhLiqFinal), text: narrow ? `B&H ${compactEuro(res.bhLiqFinal)}` : `Buy & Hold ${compactEuro(res.bhLiqFinal)}`, cls: "td-label-bh" },
      ];
      if (Math.abs(res.activeLiqFinal - res.bhLiqFinal) >= 1) {
        const shortTag = res.params.turnoverPct === 0 ? "Dist." : "Active";
        labels.push({
          idealY: y(res.activeLiqFinal),
          text: narrow ? `${shortTag} ${compactEuro(res.activeLiqFinal)}` : `${shortTag} ${compactEuro(res.activeLiqFinal)}`,
          cls: "td-label-active",
        });
      }
      deoverlapLabels(labels, top, bottom, narrow ? 14 : 16).forEach((item) => {
        g.append(svgEl("text", { x: (endX + 8).toFixed(1), y: item.y.toFixed(1), class: item.cls }, item.text));
      });

      tPlot.append(g);
    }

    // === Draw Tab 2 SVG ===
    function drawSwitchChart(res) {
      if (!sPlot || !res) return;
      const width = sPlot.clientWidth;
      const height = sPlot.clientHeight;
      if (!width || !height) return;

      const narrow = width < 480;
      const left = narrow ? 52 : 64;
      const right = width - (narrow ? 98 : 132);
      const top = 22;
      const bottom = height - 34;

      const H = res.params.horizonYears;
      const maxVal = Math.max(
        res.params.positionValue,
        ...res.series.map((p) => Math.max(p.holdNet, p.switchNet))
      );
      const yMax = niceCeiling(maxVal * 1.09);

      const x = (yr) => left + ((right - left) * yr) / H;
      const y = (val) => bottom - ((bottom - top) * val) / yMax;

      sPlot.setAttribute("viewBox", `0 0 ${width} ${height}`);
      sPlot.replaceChildren();

      const defs = svgEl("defs");
      const winGrad = svgEl("linearGradient", { id: "td-win-grad", x1: "0", y1: "0", x2: "0", y2: "1" });
      winGrad.append(
        svgEl("stop", { offset: "0%", "stop-color": "var(--warn, #e6c38f)", "stop-opacity": "0.22" }),
        svgEl("stop", { offset: "100%", "stop-color": "var(--warn, #e6c38f)", "stop-opacity": "0.03" })
      );
      defs.append(winGrad);
      sPlot.append(defs);

      const g = svgEl("g", { "aria-hidden": "true" });

      for (let i = 0; i <= 4; i++) {
        const val = (yMax * i) / 4;
        const py = y(val);
        g.append(
          svgEl("line", { x1: left, y1: py.toFixed(1), x2: right, y2: py.toFixed(1), class: i === 0 ? "chart-axis-spine" : "vm-grid" }),
          svgEl("text", { x: left - 8, y: (py + 4).toFixed(1), "text-anchor": "end", class: "vm-axis-label" }, compactEuro(val))
        );
      }

      g.append(svgEl("line", { x1: left, y1: top, x2: left, y2: bottom, class: "chart-axis-spine" }));

      chooseYearTicks(H).forEach((yr) => {
        const px = x(yr);
        g.append(
          svgEl("line", { x1: px.toFixed(1), y1: bottom, x2: px.toFixed(1), y2: bottom + 5, class: "chart-axis-spine" }),
          svgEl("text", { x: px.toFixed(1), y: bottom + 19, "text-anchor": "middle", class: "vm-axis-label" }, yr === 0 ? "0" : `${yr}y`)
        );
      });

      const linePath = (key) => "M" + res.series.map((p) => `${x(p.year).toFixed(2)} ${y(p[key]).toFixed(2)}`).join(" L");

      // Subtle shaded wedge where Switch pulls ahead of Hold
      const sampleSteps = Math.max(40, H * 6);
      let segUpper = [];
      let segLower = [];
      const flushWinSeg = () => {
        if (segUpper.length >= 2) {
          g.append(
            svgEl("path", {
              d: `M${segUpper.join(" L")} L${segLower.reverse().join(" L")} Z`,
              fill: "url(#td-win-grad)",
            })
          );
        }
        segUpper = [];
        segLower = [];
      };
      for (let i = 0; i <= sampleSteps; i++) {
        const t = (H * i) / sampleSteps;
        const hVal = evalHoldState(res.params.positionValue, res.costBasis0, res.params.holdReturnPct / 100, res.params.taxRatePct / 100, t).net;
        const sVal = evalSwitchState(res.reinvestedCapital, res.params.switchReturnPct / 100, res.params.taxRatePct / 100, t).net;
        if (sVal > hVal + 0.01) {
          segUpper.push(`${x(t).toFixed(2)} ${y(sVal).toFixed(2)}`);
          segLower.push(`${x(t).toFixed(2)} ${y(hVal).toFixed(2)}`);
        } else {
          flushWinSeg();
        }
      }
      flushWinSeg();

      g.append(
        svgEl("path", { d: linePath("holdNet"), class: "td-curve-bh", fill: "none" }),
        svgEl("path", { d: linePath("switchNet"), class: "td-curve-switch", fill: "none" })
      );

      // Crossover marker when breakEvenYear is inside (0, H]
      if (!res.immediateAdvantage && res.breakEvenYear !== null && res.breakEvenYear > 0 && res.breakEvenYear <= H) {
        const beX = x(res.breakEvenYear);
        const holdAtBe = evalHoldState(
          res.params.positionValue,
          res.costBasis0,
          res.params.holdReturnPct / 100,
          res.params.taxRatePct / 100,
          res.breakEvenYear
        ).net;
        const beY = y(holdAtBe);
        g.append(
          svgEl("line", { x1: beX.toFixed(1), y1: top, x2: beX.toFixed(1), y2: bottom, class: "td-crossover-line" }),
          svgEl("circle", { cx: beX.toFixed(1), cy: beY.toFixed(1), r: 5.5, class: "td-crossover-dot" })
        );
        const labelAnchor = beX > left + (right - left) * 0.65 ? "end" : "start";
        const labelX = labelAnchor === "end" ? beX - 7 : beX + 7;
        g.append(
          svgEl(
            "text",
            { x: labelX.toFixed(1), y: Math.max(top + 11, beY - 10).toFixed(1), "text-anchor": labelAnchor, class: "td-crossover-label" },
            `Break-even ${res.breakEvenYear.toFixed(1)}y`
          )
        );
      }

      const endX = x(H);
      g.append(
        svgEl("circle", { cx: endX.toFixed(1), cy: y(res.holdNetFinal).toFixed(1), r: 4.5, class: "td-dot-bh" }),
        svgEl("circle", { cx: endX.toFixed(1), cy: y(res.switchNetFinal).toFixed(1), r: 4.5, class: "td-dot-switch" })
      );

      const labels = [
        { idealY: y(res.holdNetFinal), text: narrow ? `Hold ${compactEuro(res.holdNetFinal)}` : `Hold ${compactEuro(res.holdNetFinal)}`, cls: "td-label-bh" },
        { idealY: y(res.switchNetFinal), text: narrow ? `Switch ${compactEuro(res.switchNetFinal)}` : `Switch ${compactEuro(res.switchNetFinal)}`, cls: "td-label-switch" },
      ];
      deoverlapLabels(labels, top, bottom, narrow ? 14 : 16).forEach((item) => {
        g.append(svgEl("text", { x: (endX + 8).toFixed(1), y: item.y.toFixed(1), class: item.cls }, item.text));
      });

      sPlot.append(g);
    }

    // === Bind Tab 1 Controls ===
    const tPairs = {
      principal: bindPair("td-principal", "td-principal-num", updateTurnover),
      preTaxReturnPct: bindPair("td-return", "td-return-num", updateTurnover),
      years: bindPair("td-years", "td-years-num", updateTurnover),
      taxRatePct: bindPair("td-tax", "td-tax-num", updateTurnover),
      turnoverPct: bindPair("td-turnover", "td-turnover-num", updateTurnover),
      roundTripCostPct: bindPair("td-cost", "td-cost-num", updateTurnover),
      dividendYieldPct: bindPair("td-div", "td-div-num", updateTurnover),
    };

    const tEls = {
      bhFinal: document.getElementById("td-kpi-bh-final"),
      bhSub: document.getElementById("td-kpi-bh-sub"),
      activeFinal: document.getElementById("td-kpi-active-final"),
      activeLabel: document.getElementById("td-kpi-active-label"),
      activeSub: document.getElementById("td-kpi-active-sub"),
      lost: document.getElementById("td-kpi-lost"),
      lostSub: document.getElementById("td-kpi-lost-sub"),
      hurdle: document.getElementById("td-kpi-hurdle"),
      hurdleSub: document.getElementById("td-kpi-hurdle-sub"),
      barPrincipal: document.getElementById("td-bar-principal"),
      barGain: document.getElementById("td-bar-gain"),
      barLost: document.getElementById("td-bar-lost"),
      barPrincipalVal: document.getElementById("td-bar-principal-val"),
      barPrincipalLabel: document.getElementById("td-bar-principal-label"),
      barGainVal: document.getElementById("td-bar-gain-val"),
      barLostVal: document.getElementById("td-bar-lost-val"),
      barLostLabel: document.getElementById("td-bar-lost-label"),
      takeaway: document.getElementById("td-turnover-takeaway"),
      legendActive: document.getElementById("td-legend-active"),
    };

    function updateTurnover() {
      const res = simulateTurnoverComparison({
        principal: tPairs.principal.getVal(),
        preTaxReturnPct: tPairs.preTaxReturnPct.getVal(),
        years: tPairs.years.getVal(),
        taxRatePct: tPairs.taxRatePct.getVal(),
        turnoverPct: tPairs.turnoverPct.getVal(),
        roundTripCostPct: tPairs.roundTripCostPct.getVal(),
        dividendYieldPct: tPairs.dividendYieldPct.getVal(),
      });
      lastTurnoverRes = res;

      syncPresetButtons("[data-td-tax-preset]", res.params.taxRatePct);
      syncPresetButtons("[data-td-turnover-preset]", res.params.turnoverPct);

      tEls.bhFinal.textContent = formatEuro(res.bhLiqFinal);
      tEls.bhSub.textContent = `${formatPct(res.bhAfterTaxCagrPct)} net CAGR · ${formatEuro(res.terminalTaxBH)} exit tax`;

      tEls.activeLabel.textContent = `${res.activeLabel} (liquidated)`;
      tEls.activeFinal.textContent = formatEuro(res.activeLiqFinal);
      tEls.activeSub.textContent = `${formatPct(res.activeAfterTaxCagrPct)} net CAGR · ${formatEuro(res.cumFrictionPaid)} fees`;

      if (tEls.legendActive) tEls.legendActive.textContent = `${res.activeLabel} (liquidated)`;

      const lostAbs = Math.max(0, res.wealthLost);
      tEls.lost.textContent = res.wealthLost > 0.5 ? `−${formatEuro(res.wealthLost)}` : "€0";
      tEls.lostSub.textContent =
        res.wealthLost > 0.5
          ? `${formatPct(res.wealthLostPct, 1)} of B&H · ${formatSignedPp(-res.extraTradingDragPp)}`
          : "No early tax or friction drag";

      if (res.alphaCapped) {
        tEls.hurdle.textContent = `>${formatSignedPp(res.requiredAlphaPp)}`;
        tEls.hurdleSub.textContent = "Exceeds simulation ceiling";
      } else {
        tEls.hurdle.textContent = formatSignedPp(res.requiredAlphaPp);
        tEls.hurdleSub.textContent =
          res.requiredAlphaPp > 0.005
            ? `Needs ${formatPct(res.requiredReturnPct)}/yr pre-tax to tie`
            : "Matches Buy & Hold at same return";
      }

      // Attribution bar relative to Buy & Hold Liquidated (100%)
      const totalBar = Math.max(1, res.bhLiqFinal);
      const pPart = Math.min(res.params.principal, res.activeLiqFinal);
      const gPart = Math.max(0, res.activeLiqFinal - res.params.principal);
      const lPart = lostAbs;
      const denom = Math.max(totalBar, pPart + gPart + lPart);

      tEls.barPrincipal.style.width = `${((pPart / denom) * 100).toFixed(2)}%`;
      tEls.barGain.style.width = `${((gPart / denom) * 100).toFixed(2)}%`;
      tEls.barLost.style.width = `${((lPart / denom) * 100).toFixed(2)}%`;
      tEls.barPrincipalVal.textContent = formatEuro(pPart);
      if (tEls.barPrincipalLabel) {
        tEls.barPrincipalLabel.textContent =
          res.activeLiqFinal < res.params.principal - 0.5 ? "Capital remaining" : "Principal";
      }
      tEls.barGainVal.textContent = formatEuro(gPart);
      tEls.barLostVal.textContent = formatEuro(lPart);
      if (tEls.barLostLabel) {
        tEls.barLostLabel.textContent =
          res.params.turnoverPct === 0 && res.params.dividendYieldPct > 0
            ? "Lost to dividend tax"
            : "Lost to early tax & fees";
      }

      if (res.params.turnoverPct === 0 && res.params.dividendYieldPct === 0) {
        tEls.takeaway.textContent =
          `With 0% turnover and 0% dividends, ${formatEuro(res.params.principal)} compounds tax-deferred to ${formatEuro(res.bhUnliqFinal)} before exit tax and ${formatEuro(res.bhLiqFinal)} after paying ${formatEuro(res.terminalTaxBH)} at Year ${res.params.years}.`;
      } else {
        const modeTxt =
          res.params.turnoverPct === 0
            ? `holding a ${formatPct(res.params.dividendYieldPct, 1)}-yielding distributing portfolio`
            : `rotating ${formatPct(res.params.turnoverPct, 0)}/yr at ${formatPct(res.params.roundTripCostPct, 2)} round-trip cost`;
        const alphaTxt = res.alphaCapped
          ? `more than ${formatSignedPp(res.requiredAlphaPp)}`
          : `${formatSignedPp(res.requiredAlphaPp)} (${formatPct(res.requiredReturnPct)}/yr pre-tax)`;
        tEls.takeaway.textContent =
          `At ${formatPct(res.params.preTaxReturnPct, 1)}/yr over ${res.params.years} years (${formatPct(res.params.taxRatePct, 2)} CGT), ${modeTxt} leaves ${formatEuro(res.activeLiqFinal)} vs ${formatEuro(res.bhLiqFinal)} for buy-and-hold — giving up ${formatEuro(lostAbs)} (${formatPct(res.wealthLostPct, 1)}). You must generate ${alphaTxt} every year just to break even.`;
      }

      drawTurnoverChart(res);
    }

    // === Bind Tab 2 Controls ===
    const sPairs = {
      positionValue: bindPair("sw-value", "sw-value-num", updateSwitch),
      embeddedGainPct: bindPair("sw-gain", "sw-gain-num", updateSwitch),
      holdReturnPct: bindPair("sw-hold-ret", "sw-hold-ret-num", updateSwitch),
      switchReturnPct: bindPair("sw-new-ret", "sw-new-ret-num", updateSwitch),
      horizonYears: bindPair("sw-horizon", "sw-horizon-num", updateSwitch),
      taxRatePct: bindPair("sw-tax", "sw-tax-num", updateSwitch),
      roundTripCostPct: bindPair("sw-cost", "sw-cost-num", updateSwitch),
      lossCarryforward: bindPair("sw-loss", "sw-loss-num", updateSwitch),
    };

    const sEls = {
      taxBill: document.getElementById("sw-kpi-tax"),
      taxSub: document.getElementById("sw-kpi-tax-sub"),
      working: document.getElementById("sw-kpi-working"),
      workingSub: document.getElementById("sw-kpi-working-sub"),
      reqRet: document.getElementById("sw-kpi-req"),
      reqSub: document.getElementById("sw-kpi-req-sub"),
      be: document.getElementById("sw-kpi-be"),
      beSub: document.getElementById("sw-kpi-be-sub"),
      takeaway: document.getElementById("sw-switch-takeaway"),
    };

    function updateSwitch() {
      const res = simulateSwitchDecision({
        positionValue: sPairs.positionValue.getVal(),
        embeddedGainPct: sPairs.embeddedGainPct.getVal(),
        holdReturnPct: sPairs.holdReturnPct.getVal(),
        switchReturnPct: sPairs.switchReturnPct.getVal(),
        horizonYears: sPairs.horizonYears.getVal(),
        taxRatePct: sPairs.taxRatePct.getVal(),
        roundTripCostPct: sPairs.roundTripCostPct.getVal(),
        lossCarryforward: sPairs.lossCarryforward.getVal(),
      });
      lastSwitchRes = res;

      syncPresetButtons("[data-sw-gain-preset]", res.params.embeddedGainPct);
      syncPresetButtons("[data-sw-tax-preset]", res.params.taxRatePct);

      sEls.taxBill.textContent = formatEuro(res.upfrontTax + res.friction0);
      sEls.taxSub.textContent =
        res.lossUsed0 > 0.5
          ? `${formatEuro(res.upfrontTax)} CGT (${formatEuro(res.lossUsed0)} shielded) + ${formatEuro(res.friction0)} fees`
          : `${formatEuro(res.upfrontTax)} CGT + ${formatEuro(res.friction0)} fees`;

      sEls.working.textContent = formatEuro(res.reinvestedCapital);
      sEls.workingSub.textContent = `−${formatPct(res.workingCapitalDropPct, 1)} working capital (basis ${formatEuro(res.costBasis0)} → ${formatEuro(res.reinvestedCapital)})`;

      if (res.requiredSwitchReturnPct === null || res.switchCapped) {
        sEls.reqRet.textContent = "—";
        sEls.reqSub.textContent = "Exceeds calculation range";
      } else {
        sEls.reqRet.textContent = `${formatPct(res.requiredSwitchReturnPct)}/yr`;
        sEls.reqSub.textContent = `${formatSignedPp(res.requiredSpreadPp)} vs ${formatPct(res.params.holdReturnPct, 1)}% hold`;
      }

      if (res.immediateAdvantage) {
        sEls.be.textContent = "Immediate";
        sEls.beSub.textContent =
          res.holdOvertakesYear !== null
            ? `Hold overtakes at ${res.holdOvertakesYear.toFixed(1)} yrs`
            : res.lossUsed0 > 0.5
              ? "Tax shield outweighs exit cost"
              : "No upfront switching penalty";
      } else if (res.breakEvenYear === null) {
        sEls.be.textContent = "Never (>60y)";
        sEls.beSub.textContent =
          res.params.switchReturnPct <= res.params.holdReturnPct
            ? "Replacement return ≤ incumbent"
            : "Spread too thin to recover drag";
      } else {
        sEls.be.textContent = formatYears(res.breakEvenYear);
        sEls.beSub.textContent =
          res.breakEvenYear <= res.params.horizonYears
            ? `Inside your ${res.params.horizonYears}-year horizon`
            : `Beyond your ${res.params.horizonYears}-year horizon`;
      }

      const advantageWord = res.netAdvantage >= 0 ? "ahead" : "behind";
      const reqPhrase =
        res.requiredSwitchReturnPct === null || res.switchCapped
          ? "outside the model range"
          : `${formatPct(res.requiredSwitchReturnPct)}/yr (${formatSignedPp(res.requiredSpreadPp)})`;
      sEls.takeaway.textContent =
        `Switching a +${formatPct(res.params.embeddedGainPct, 0)} winner (${formatEuro(res.params.positionValue)}) shrinks working capital to ${formatEuro(res.reinvestedCapital)} (−${formatPct(res.workingCapitalDropPct, 1)}). Over ${res.params.horizonYears} years vs a ${formatPct(res.params.holdReturnPct, 1)}%/yr incumbent, a replacement must earn ${reqPhrase} to tie—at ${formatPct(res.params.switchReturnPct, 1)}%/yr you end ${formatEuro(Math.abs(res.netAdvantage))} ${advantageWord} (${formatEuro(res.switchNetFinal)} vs ${formatEuro(res.holdNetFinal)}).`;

      drawSwitchChart(res);
    }

    // === Wire Preset Buttons ===
    lab.querySelectorAll("[data-td-tax-preset]").forEach((btn) => {
      btn.addEventListener("click", () => tPairs.taxRatePct.setVal(btn.dataset.value, true));
    });
    lab.querySelectorAll("[data-td-turnover-preset]").forEach((btn) => {
      btn.addEventListener("click", () => tPairs.turnoverPct.setVal(btn.dataset.value, true));
    });
    lab.querySelectorAll("[data-sw-gain-preset]").forEach((btn) => {
      btn.addEventListener("click", () => sPairs.embeddedGainPct.setVal(btn.dataset.value, true));
    });
    lab.querySelectorAll("[data-sw-tax-preset]").forEach((btn) => {
      btn.addEventListener("click", () => sPairs.taxRatePct.setVal(btn.dataset.value, true));
    });

    // === Accessible Tabs with Hash Sync ===
    function activateTab(tabName, { focusTab = false, updateHash = true } = {}) {
      const isSwitch = tabName === "switch";
      activeTab = isSwitch ? "switch" : "turnover";

      tabTurnover.setAttribute("aria-selected", isSwitch ? "false" : "true");
      tabTurnover.tabIndex = isSwitch ? -1 : 0;
      tabSwitch.setAttribute("aria-selected", isSwitch ? "true" : "false");
      tabSwitch.tabIndex = isSwitch ? 0 : -1;

      panelTurnover.hidden = isSwitch;
      panelSwitch.hidden = !isSwitch;

      if (focusTab) (isSwitch ? tabSwitch : tabTurnover).focus();
      if (updateHash && typeof history !== "undefined" && history.replaceState) {
        const targetHash = isSwitch ? "#switch" : "#turnover";
        if (window.location.hash !== targetHash) {
          history.replaceState(null, "", targetHash);
        }
      }

      requestAnimationFrame(() => {
        if (activeTab === "switch") drawSwitchChart(lastSwitchRes);
        else drawTurnoverChart(lastTurnoverRes);
      });
    }

    const tabs = [
      { el: tabTurnover, name: "turnover" },
      { el: tabSwitch, name: "switch" },
    ];
    tabs.forEach(({ el, name }, idx) => {
      el.addEventListener("click", () => activateTab(name));
      el.addEventListener("keydown", (ev) => {
        let nextIdx = null;
        if (ev.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
        else if (ev.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
        else if (ev.key === "Home") nextIdx = 0;
        else if (ev.key === "End") nextIdx = tabs.length - 1;
        if (nextIdx !== null) {
          ev.preventDefault();
          activateTab(tabs[nextIdx].name, { focusTab: true });
        }
      });
    });

    window.addEventListener("hashchange", () => {
      if (window.location.hash === "#switch") activateTab("switch", { updateHash: false });
      else if (window.location.hash === "#turnover") activateTab("turnover", { updateHash: false });
    });

    // Enable progressive enhancement and render both states
    interactive.hidden = false;
    if (fallback) fallback.hidden = true;

    updateTurnover();
    updateSwitch();

    const startHash = window.location.hash;
    if (startHash === "#switch") activateTab("switch", { updateHash: false });
    else activateTab("turnover", { updateHash: false });

    const redrawActive = () => {
      if (activeTab === "switch") drawSwitchChart(lastSwitchRes);
      else drawTurnoverChart(lastTurnoverRes);
    };

    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(redrawActive);
      if (tPlot) ro.observe(tPlot);
      if (sPlot) ro.observe(sPlot);
    } else {
      window.addEventListener("resize", redrawActive);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
