/* Subtle, unobtrusive jargon tooltips for recurring finance terms.
   Supports desktop hover, keyboard focus, and mobile tap with viewport clamping. */
(() => {
  "use strict";

  const TERMS = [
    {
      id: "fcf-yield",
      label: "FCF yield",
      pattern: /\b(?:FCF yield|free[- ]cash[- ]flow yield)\b/i,
      def: "Annual free cash flow divided by market value. Like an interest rate paid in real cash—higher usually means cheaper.",
    },
    {
      id: "ptbv",
      label: "P/TBV",
      pattern: /\bP\/TBV\b/,
      def: "Price-to-Tangible-Book Value: stock price divided by hard net assets (excluding goodwill and intangibles). Lower means paying less above hard assets.",
    },
    {
      id: "roic",
      label: "ROIC",
      pattern: /\bROIC\b/,
      def: "Return on Invested Capital: how much profit a company earns on every dollar invested in the business. Above WACC means value creation.",
    },
    {
      id: "wacc",
      label: "WACC",
      pattern: /\bWACC\b/,
      def: "Weighted Average Cost of Capital: the minimum annual return a business must earn to satisfy both lenders and shareholders.",
    },
    {
      id: "roe",
      label: "ROE",
      pattern: /\bROE\b/,
      def: "Return on Equity: net profit divided by shareholders' equity—measures how efficiently a company grows owners' capital.",
    },
    {
      id: "peg",
      label: "PEG",
      pattern: /\bPEG\b/,
      def: "Price/Earnings-to-Growth ratio: P/E divided by annual earnings growth. Below 1.0 often signals growth at a reasonable price.",
    },
    {
      id: "cusum",
      label: "CUSUM",
      pattern: /\bCUSUM\b/,
      def: "Cumulative Sum detector: flags when a stock's recent decline breaks meaningfully below its normal downside volatility.",
    },
    {
      id: "drawdown-score",
      label: "Drawdown score",
      pattern: /\b(?:Drawdown score|drawdown quantile|invquant_dd)\b/i,
      def: "Where today's decline sits in history (0–100): lower scores mean a deeper-than-usual pullback; 100 means near record highs.",
    },
    {
      id: "vix",
      label: "VIX",
      pattern: /\bVIX\b/,
      def: "CBOE Volatility Index: measures how much S&P 500 price swing options traders expect over the next 30 days. Higher means more fear.",
    },
    {
      id: "ism",
      label: "ISM",
      pattern: /\bISM\b/,
      def: "Institute for Supply Management Manufacturing PMI: monthly US factory survey. Above 50 signals expansion; below 50 signals contraction.",
    },
    {
      id: "hy-spread",
      label: "High-yield spread",
      pattern: /\bhigh-yield spreads?\b/i,
      def: "Extra interest rate riskier companies pay over US Treasuries. Widening spreads signal tighter credit and rising financial stress.",
    },
    {
      id: "erp",
      label: "Equity risk premium",
      pattern: /\bequity risk premium\b/i,
      def: "Extra return stocks offer over corporate bonds. A thin premium means investors receive less cushion for stock market risk.",
    },
    {
      id: "cagr",
      label: "CAGR",
      pattern: /\bCAGR\b/,
      def: "Compound Annual Growth Rate: the steady yearly return rate needed to grow from a starting value to an ending value.",
    },
    {
      id: "tax-drag",
      label: "Tax drag",
      pattern: /\btax drag\b/i,
      def: "The annual compounding return lost to realizing capital gains or receiving taxable dividends early instead of letting capital compound tax-deferred.",
    },
    {
      id: "turnover",
      label: "Turnover",
      pattern: /\b(?:portfolio )?turnover\b/i,
      def: "The percentage of a portfolio bought and sold in a year. Higher turnover accelerates capital-gains taxes and trading friction, raising the return needed to beat buy-and-hold.",
    },
    {
      id: "elo",
      label: "Elo rank",
      pattern: /\bElo rank\b/i,
      def: "Head-to-head tournament ranking across financial strength, profitability, growth, and valuation (#1 is strongest).",
    },
    {
      id: "topsis",
      label: "TOPSIS",
      pattern: /\bTOPSIS\b/,
      def: "Multi-factor score measuring how close a company sits to the ideal financial profile and how far from the weakest (#1 is strongest).",
    },
    {
      id: "13f",
      label: "13F",
      pattern: /\b13F\b/,
      def: "Quarterly SEC filing where institutional managers overseeing $100M+ disclose their US equity holdings.",
    },
  ];

  const SKIP_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "SVG", "CODE", "PRE", "INPUT",
    "TEXTAREA", "SELECT", "OPTION", "BUTTON", "A", "ABBR", "H1",
    "SUMMARY", "TIME", "DFN", "KBD",
  ]);
  const SKIP_SELECTOR = [
    "svg", "button", "a", "abbr", "summary", "script", "style",
    ".glossary-popover", ".chart-readout", ".sp500-readout", ".sp500-kpi-label",
    ".sp500-chart-card h3", ".dossier-opt-sym",
    ".si-bar-ticker", ".market-movers-symbol", "td[data-symbol]",
    ".tax-drag-controls", ".tax-drag-tabs", ".tax-drag-visual",
  ].join(",");

  const TERM_BY_ID = new Map(TERMS.map((t) => [t.id, t]));

  // Build exact case-aware matcher per capture group
  function matchTerm(text, startIdx) {
    let best = null;
    for (const term of TERMS) {
      const re = new RegExp(term.pattern.source, term.pattern.flags.includes("i") ? "gi" : "g");
      re.lastIndex = startIdx;
      const m = re.exec(text);
      if (!m) continue;
      if (!best || m.index < best.index || (m.index === best.index && m[0].length > best.text.length)) {
        best = { index: m.index, text: m[0], term };
      }
    }
    return best;
  }

  function containerKey(node) {
    return (
      node.parentElement?.closest(
        "section, article, .chart-explainer, .rankings-guide, .macro-summary, .ticker-dossier, .vm-detail, .si-detail"
      ) || document.body
    );
  }

  const annotatedByContainer = new WeakMap();
  function seenSetFor(container) {
    let set = annotatedByContainer.get(container);
    if (!set) {
      set = new Set();
      annotatedByContainer.set(container, set);
    }
    return set;
  }

  function annotateSubtree(root) {
    if (!root || root.nodeType !== 1) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const val = node.nodeValue;
        if (!val || val.length < 3 || !val.trim()) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent || SKIP_TAGS.has(parent.tagName) || parent.closest(SKIP_SELECTOR)) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const nodes = [];
    let current;
    while ((current = walker.nextNode())) nodes.push(current);

    for (const textNode of nodes) {
      const text = textNode.nodeValue;
      const scope = containerKey(textNode);
      const seen = seenSetFor(scope);
      let cursor = 0;
      let emitFrom = 0;
      let frag = null;

      while (cursor < text.length) {
        const hit = matchTerm(text, cursor);
        if (!hit) break;
        if (seen.has(hit.term.id)) {
          cursor = hit.index + hit.text.length;
          continue;
        }
        seen.add(hit.term.id);
        if (!frag) frag = document.createDocumentFragment();
        if (hit.index > emitFrom) {
          frag.append(document.createTextNode(text.slice(emitFrom, hit.index)));
        }
        const abbr = document.createElement("abbr");
        abbr.className = "glossary-term";
        abbr.dataset.glossary = hit.term.id;
        abbr.tabIndex = 0;
        abbr.setAttribute("aria-label", `${hit.term.label}: ${hit.term.def}`);
        abbr.textContent = hit.text;
        frag.append(abbr);
        cursor = hit.index + hit.text.length;
        emitFrom = cursor;
      }

      if (frag) {
        if (emitFrom < text.length) {
          frag.append(document.createTextNode(text.slice(emitFrom)));
        }
        textNode.replaceWith(frag);
      }
    }
  }

  // Single shared accessible popover
  let popover = null;
  let activeTrigger = null;
  let pinnedByClick = false;
  let hideTimer = null;

  function ensurePopover() {
    if (popover) return popover;
    popover = document.createElement("div");
    popover.id = "glossary-popover";
    popover.className = "glossary-popover";
    popover.setAttribute("role", "tooltip");
    popover.hidden = true;
    popover.innerHTML = '<strong class="glossary-popover-title"></strong><p class="glossary-popover-def"></p>';
    popover.addEventListener("mouseenter", () => {
      if (hideTimer) clearTimeout(hideTimer);
    });
    popover.addEventListener("mouseleave", () => {
      if (!pinnedByClick) scheduleHide();
    });
    document.body.append(popover);
    return popover;
  }

  function positionPopover(trigger) {
    const tip = ensurePopover();
    const rect = trigger.getBoundingClientRect();
    const pad = 12;
    tip.style.left = "0px";
    tip.style.top = "0px";
    tip.hidden = false;

    const tipRect = tip.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(pad, Math.min(window.innerWidth - tipRect.width - pad, left));

    let top = rect.top - tipRect.height - 8;
    let placement = "top";
    if (top < pad) {
      top = rect.bottom + 8;
      placement = "bottom";
    }
    tip.dataset.placement = placement;
    tip.style.left = `${Math.round(left + window.scrollX)}px`;
    tip.style.top = `${Math.round(top + window.scrollY)}px`;
  }

  function showPopover(trigger, { pin = false } = {}) {
    const id = trigger?.dataset?.glossary;
    const term = TERM_BY_ID.get(id);
    if (!term) return;
    if (hideTimer) clearTimeout(hideTimer);
    const tip = ensurePopover();
    tip.querySelector(".glossary-popover-title").textContent = term.label;
    tip.querySelector(".glossary-popover-def").textContent = term.def;
    if (activeTrigger && activeTrigger !== trigger) {
      activeTrigger.removeAttribute("aria-describedby");
      activeTrigger.classList.remove("is-open");
    }
    activeTrigger = trigger;
    pinnedByClick = pin;
    trigger.setAttribute("aria-describedby", "glossary-popover");
    trigger.classList.add("is-open");
    positionPopover(trigger);
  }

  function hidePopover() {
    if (hideTimer) clearTimeout(hideTimer);
    if (popover) popover.hidden = true;
    if (activeTrigger) {
      activeTrigger.removeAttribute("aria-describedby");
      activeTrigger.classList.remove("is-open");
      activeTrigger = null;
    }
    pinnedByClick = false;
  }

  function scheduleHide() {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(hidePopover, 120);
  }

  function init() {
    const main = document.querySelector("main");
    if (!main) return;
    annotateSubtree(main);

    // Observe lazily-mounted sections (#portfolio, macro cards, superinvestors, rankings)
    let pending = false;
    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        annotateSubtree(main);
      });
    });
    observer.observe(main, { childList: true, subtree: true });

    document.addEventListener("pointerenter", (ev) => {
      if (ev.pointerType === "touch") return;
      const trigger = ev.target?.closest?.("abbr.glossary-term");
      if (trigger) showPopover(trigger, { pin: false });
    }, true);

    document.addEventListener("pointerleave", (ev) => {
      if (ev.pointerType === "touch") return;
      const trigger = ev.target?.closest?.("abbr.glossary-term");
      if (trigger && !pinnedByClick) scheduleHide();
    }, true);

    document.addEventListener("focusin", (ev) => {
      const trigger = ev.target?.closest?.("abbr.glossary-term");
      if (trigger) showPopover(trigger, { pin: false });
    });

    document.addEventListener("focusout", (ev) => {
      const trigger = ev.target?.closest?.("abbr.glossary-term");
      if (trigger && !pinnedByClick) scheduleHide();
    });

    document.addEventListener("click", (ev) => {
      const trigger = ev.target?.closest?.("abbr.glossary-term");
      if (trigger) {
        ev.preventDefault();
        ev.stopPropagation();
        if (activeTrigger === trigger && pinnedByClick) hidePopover();
        else showPopover(trigger, { pin: true });
        return;
      }
      if (popover && !popover.hidden && !ev.target?.closest?.(".glossary-popover")) {
        hidePopover();
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && popover && !popover.hidden) hidePopover();
    });

    window.addEventListener("scroll", () => {
      if (activeTrigger && popover && !popover.hidden) positionPopover(activeTrigger);
    }, { passive: true });
    window.addEventListener("resize", () => {
      if (activeTrigger && popover && !popover.hidden) positionPopover(activeTrigger);
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
