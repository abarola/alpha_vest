/* Shared presentation for the existing chart images; source data stays unchanged. */
(() => {
  const descriptions = {
    nyse_advance_decline_volume_ratio: ["NYSE advance/decline volume ratio", "The last ten years of daily NYSE advancing volume divided by declining volume, or all available history if shorter, using the closing values of TradingView USI:UVOL and USI:DVOL. The current New York date is excluded to avoid partial sessions. Compare buying and selling participation using illustrative thresholds, not calibrated trading signals. Zero or infinite ratios are omitted from the log-scale line; the latest value remains stated above it.", "NYSE volume breadth", "Equity"],
    bank_prime_loan_rate: ["US bank prime loan rate", "In Winning on Wall Street, Martin Zweig followed changes in the prime rate to judge whether credit conditions favored stocks. For a business with a prime-linked loan, successive hikes raise interest costs and cuts ease them. Read the last five moves alongside the level to see when borrowing costs changed direction.", "Bank prime rate", "Rates"],
    mises_stationarity_index_quantiles: ["Mises Stationarity Index", "Explore the maximum available history and compare the latest reading with 1-year, 5-year, 10-year and full-history quantiles. Observation counts show how much evidence each comparison uses."],
    portfolio_company_valuation_map_yahoo_ttm: ["Free cash flow yield vs. valuation", "Screen the tracked research universe against portfolio-weighted FCF yield and price-to-tangible-book reference lines.", "Valuation map", "Valuation & quality"],
    portfolio_company_roic_roe_wacc_dashboard: ["Profitability and the cost of capital", "Compare ROIC, ROE and WACC side by side across the tracked research universe, then use the detailed notes to interpret the gaps.", "Profitability", "Valuation & quality"],
    stock_momentum_dashboard: ["Price momentum across tracked assets", "Compare trend strength across the tracked research universe. Each asset counts once, including benchmarks and watchlist names.", "Price momentum", "Momentum & signals"],
    Portfolio_time_under_water_analysis: ["Time below a previous high", "Explore how long the reference portfolio spent below a previous high and how deep percentage drawdowns became across historical cycles.", "Time underwater", "Drawdowns & recovery"],
    return_required_for_all_time_high: ["The climb back to an all-time high", "Compare the percentage gain each stock would need to regain its previous high.", "Recovery to a high", "Drawdowns & recovery"],
    inverse_quantile_dd: ["Current drawdown in historical context", "Compare today’s drawdown with each stock’s historical drawdown distribution. Open the reading notes for the indicator’s interpretation.", "Historical drawdowns", "Drawdowns & recovery"],
    potential_buying_signals: ["Potential entry signals", "Review the highlighted signals alongside the underlying price history and moving averages.", "Entry signals", "Momentum & signals"],
    performance_oversold_strategy: ["Oversold strategy performance", "Follow the plotted performance history to assess how the oversold strategy behaved over time.", "Oversold strategy", "Return & risk"],
    bubble_chart_Average_CAGR_invquant_dd: ["Long-run return and drawdown context", "Compare average compound annual returns with the drawdown indicator across the plotted stocks.", "Average returns", "Return & risk"],
    bubble_chart_CAGR_5Y_invquant_dd: ["5-year returns and drawdown context", "Compare the plotted 5-year annualized return measure with the drawdown indicator for each stock.", "5Y returns", "Return & risk"],
    bubble_chart_CAGR_2Y_invquant_dd: ["2-year returns and drawdown context", "Compare the plotted 2-year annualized return measure with the drawdown indicator for each stock.", "2Y returns", "Return & risk"],
    distance_chart_Euclidean_Distances_from_VTI_Average_CAGR_vs_invquant_dd: ["Distance from VTI: average returns", "Compare each stock’s distance from VTI using the chart’s return and drawdown measures.", "VTI · average", "Return & risk"],
    distance_chart_Euclidean_Distances_from_VTI_CAGR_5Y_vs_invquant_dd: ["Distance from VTI: 5-year returns", "Compare the plotted distances from VTI using the 5-year return measure and drawdown indicator.", "VTI · 5Y", "Return & risk"],
    distance_chart_Euclidean_Distances_from_VTI_CAGR_2Y_vs_invquant_dd: ["Distance from VTI: 2-year returns", "Compare the plotted distances from VTI using the 2-year return measure and drawdown indicator.", "VTI · 2Y", "Return & risk"],
    composite_indicator_analysis: ["Combined portfolio signals", "Read the combined indicator alongside its component signals; the reading notes explain the calculation.", "Combined signals", "Momentum & signals"],
    relative_pe_analysis: ["Valuation relative to earnings history", "Compare the plotted price-to-earnings measures with their historical reference levels.", "Relative P/E", "Valuation & quality"],
    implied_eps_growth_comparison: ["Earnings growth priced into valuations", "Compare earnings-growth demand gaps over one, three and five years, together with current and normalized P/E multiples.", "Earnings expectations", "Valuation & quality"],
    CSSPX_Mi_CAGR: ["Index returns across holding periods", "Compare the annualized returns shown for different holding periods in the index’s history.", "Returns"],
    CSSPX_Mi_price_moving_averages: ["Index price and long-term trend", "Follow the index price against its moving averages to put short-term moves in context.", "Price trend"],
    sp500_real_price_bubble_indicator: ["Real S&P 500 price and trend bands", "Compare inflation-adjusted prices with the long-run trend and two-standard-deviation reference band.", "Valuation context"],
    macro_inflation_m1_treasuries: ["Inflation, money supply and Treasury rates", "Read the series together to compare changes in inflation, liquidity and interest rates."],
    ism_manufacturing_actual: ["US manufacturing activity", "Follow the ISM manufacturing series over time and compare its latest reading with earlier cycles."],
    usd_purchasing_power_depreciation: ["The dollar’s purchasing power over time", "Trace the change in purchasing power across the period shown."],
    gold_vol_quantiles: ["Gold volatility in historical context", "Compare the latest gold-volatility reading with its historical distribution."],
    vix_quantiles: ["Market volatility: the VIX", "Compare the latest VIX reading with its historical distribution."],
    unemployment_rate_US_quantiles: ["US unemployment in historical context", "Compare the latest unemployment reading with the historical levels shown."],
    "10Y_3M_treasury_spread_quantiles": ["The Treasury yield curve: 10 years vs. 3 months", "Follow the spread between long- and short-term Treasury yields and compare it with past observations."],
    copper_gold_ratio_quantiles: ["The copper-to-gold ratio", "Compare the copper-to-gold ratio over time and within its historical distribution."],
    equity_risk_premium_quantiles: ["Equity risk premium in context", "Compare the plotted equity risk premium with its historical reference levels."],
    high_yield_quantiles: ["High-yield credit conditions", "Compare the plotted high-yield measure with its historical distribution."],
    M1_change_quantiles: ["Changes in the money supply", "Follow changes in M1 and compare them with the historical distribution shown."],
    housing_price_index_and_debt_service: ["House prices and debt-service costs", "Compare the housing-price and debt-service series over time."],
    short_term_debt_cycle: ["The short-term debt cycle", "Use this cycle diagram as a framework for interpreting the accompanying economic indicators."],
    real_estate_cycle: ["The real estate cycle", "Use the illustrated phases to place housing-market observations in context."],
    coal_price_history: ["Coal prices over time", "Compare recent coal prices with the historical price path shown."],
    lithium_price_history: ["Lithium carbonate prices over time", "Follow China battery-grade lithium carbonate prices in CNY per tonne and compare the latest level with the historical percentile bands."],
    cobalt_price_history: ["Cobalt prices over time", "Follow cobalt prices in USD per tonne and compare the latest level with the historical percentile bands."],
    oil_price_quantiles: ["Oil prices in historical context", "Compare the latest oil-price observation with its historical distribution."],
    top_stocks_superinvestors_count: ["The stocks held by the most investors", "Compare the number of tracked investors holding each stock.", "Investor count"],
    top_stocks_superinvestors_weighted_top_position: ["Shared conviction in top positions", "Compare the ranking weighted by investors’ top positions.", "Top positions"],
    top_stocks_superinvestors_weighted_portfolio_value: ["Holdings weighted by portfolio value", "Compare stock exposure using the portfolio-value weighting shown in the chart.", "Portfolio value"],
    box_by_offset: ["Return distributions by offset", "Compare medians, ranges and outliers across selection offsets to see how variable the results are.", "Return ranges"],
    current_vs_next_scatter: ["Do strong returns persist?", "Compare returns in one holding period with the next. The scatter shows how closely successive results move together.", "Persistence"],
    heatmap_mean_return: ["Returns across years and offsets", "Read across years and offsets to see where average forward returns were stronger or weaker.", "Year-by-year"],
    return_histogram: ["The spread of forward returns", "Compare the shape of the distribution with its mean and median to see how much extreme outcomes matter.", "Distribution"],
    offset1_ytd_bars: ["Year-to-date returns of current selections", "Compare the YTD price returns of the latest offset-1 selections. These are stock returns, not returns since portfolio entry."],
    clenow_backtest_diagnostics: ["Clenow 12–1 buffered backtest diagnostics", "After-tax EUR equity curve and daily drawdowns for the buffered Clenow 12–1 strategy (Top 12, Hold Buffer 50, staggered annual) versus buy-and-hold benchmarks.", "Backtest diagnostics"],
    clenow_12_1_ranking: ["Current Clenow 12–1 trend ranking", "Top public S&P 500 stocks ranked by annualized log-price slope × R² over the 12–1 window, separating the Top-12 buy zone from the Top-50 hold buffer.", "Current ranking"],
  };
  for (let offset = 1; offset <= 8; offset++) {
    descriptions[`cumulative_return_BT_strategy_offset_${offset}`] = [
      `Strategy growth · rebalance offset ${offset}`,
      "Compare cumulative growth across the plotted strategies and reference series. Switch offsets to check how the result changes with rebalance timing.",
      `Offset ${offset}`,
    ];
  }

  const dimensions = {"CSSPX_Mi_CAGR":[1200,1000],"CSSPX_Mi_price_moving_averages":[2386,1493],"cumulative_return_BT_strategy_offset_1":[1280,960],"cumulative_return_BT_strategy_offset_2":[1280,960],"cumulative_return_BT_strategy_offset_3":[1280,960],"cumulative_return_BT_strategy_offset_4":[1280,960],"cumulative_return_BT_strategy_offset_5":[1280,960],"cumulative_return_BT_strategy_offset_6":[1280,960],"cumulative_return_BT_strategy_offset_7":[1280,960],"cumulative_return_BT_strategy_offset_8":[1280,960],"10Y_3M_treasury_spread_quantiles":[2384,1790],"M1_change_quantiles":[2384,1790],"bank_prime_loan_rate":[1920,960],"coal_price_history":[1200,600],"cobalt_price_history":[1200,600],"copper_gold_ratio_quantiles":[2383,1790],"equity_risk_premium_quantiles":[2384,1790],"gold_vol_quantiles":[2384,1790],"high_yield_quantiles":[2384,1790],"housing_price_index_and_debt_service":[2384,1776],"ism_manufacturing_actual":[1800,1200],"lithium_price_history":[1200,600],"macro_inflation_m1_treasuries":[2384,1790],"mises_stationarity_index_quantiles":[2880,1800],"nyse_advance_decline_volume_ratio":[2080,1120],"oil_price_quantiles":[2384,1790],"real_estate_cycle":[2384,1790],"short_term_debt_cycle":[2383,1790],"unemployment_rate_US_quantiles":[2383,1790],"usd_purchasing_power_depreciation":[2384,1790],"vix_quantiles":[2384,1790],"bubble_chart_Average_CAGR_invquant_dd":[2386,1789],"bubble_chart_CAGR_2Y_invquant_dd":[2386,1789],"bubble_chart_CAGR_5Y_invquant_dd":[2386,1789],"composite_indicator_analysis":[2386,1789],"compounding_effect_analysis":[2386,1772],"distance_chart_Euclidean_Distances_from_VTI_Average_CAGR_vs_invquant_dd":[2386,1789],"distance_chart_Euclidean_Distances_from_VTI_CAGR_2Y_vs_invquant_dd":[2386,1789],"distance_chart_Euclidean_Distances_from_VTI_CAGR_5Y_vs_invquant_dd":[2386,1789],"implied_eps_growth_comparison":[3008,10396],"inverse_quantile_dd":[1280,960],"performance_oversold_strategy":[1200,1000],"portfolio_company_roic_roe_wacc_dashboard":[3440,3044],"portfolio_company_valuation_map_yahoo_ttm":[3260,2000],"potential_buying_signals":[1280,960],"relative_pe_analysis":[9230,2294],"return_required_for_all_time_high":[1280,960],"stock_momentum_dashboard":[1200,600],"box_by_offset":[1491,873],"clenow_12_1_ranking":[1640,1073],"clenow_backtest_diagnostics":[1783,1182],"current_vs_next_scatter":[1492,896],"heatmap_mean_return":[1343,1045],"offset1_ytd_bars":[1788,930],"return_histogram":[1491,896],"sp500_real_price_bubble_indicator":[2384,1788],"top_stocks_superinvestors_count":[1057,804],"top_stocks_superinvestors_weighted_portfolio_value":[1056,804],"top_stocks_superinvestors_weighted_top_position":[1057,804]};

  const darkSurfaceCharts = new Set(["stock_momentum_dashboard"]);
  const galleries = "#gallery-portfolio, #gallery-indext-stat, #gallery-strategy-return, #macro-gallery, #si-metrics, #pl-clenow, #pl-historical, #pl-ytd";
  const CHART_DATES_URL = "data/chart_dates.json";
  let sequence = 0;
  const readers = new Map();
  const freshnessBindings = [];
  let manifestPromise = null;
  let manifestData = undefined; // undefined = not loaded yet, null = unavailable, object = loaded

  function resolveImageKey(src) {
    if (!src) return "";
    try {
      const path = decodeURIComponent(new URL(src, document.baseURI).pathname);
      const match = path.match(/(images\/.+)$/);
      return match ? match[1] : "";
    } catch {
      return "";
    }
  }

  function parseIsoDateUtc(day) {
    if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const ms = Date.parse(`${day}T00:00:00Z`);
    if (!Number.isFinite(ms)) return null;
    const date = new Date(ms);
    if (!date.toISOString().startsWith(day)) return null;
    return date;
  }

  function formatDisplayDate(date) {
    return date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function formatFreshness(entry) {
    if (!entry || typeof entry !== "object") {
      return {
        label: "Update date unavailable",
        shortLabel: "",
        title: "Last updated date could not be verified.",
        stale: false,
        state: "unavailable",
      };
    }
    if (entry.kind === "static") {
      return {
        label: "Reference diagram",
        shortLabel: "Reference",
        title: "Conceptual reference diagram (not tied to a dated data snapshot).",
        stale: false,
        state: "static",
      };
    }
    const parsed = parseIsoDateUtc(entry.date);
    if (!parsed) {
      return {
        label: "Update date unavailable",
        shortLabel: "",
        title: "Last updated date could not be verified.",
        stale: false,
        state: "unavailable",
      };
    }
    const display = formatDisplayDate(parsed);
    const now = new Date();
    const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const ageDays = Math.floor((todayUtcMs - parsed.getTime()) / 86400000);
    const cadence = Number(entry.cadence_days);
    const stale = Number.isFinite(cadence) && cadence > 0 && ageDays > cadence;
    const prefix = entry.kind === "data" ? "Data as of" : "Chart updated";
    const ageText = ageDays <= 0 ? "today" : ageDays === 1 ? "1 day ago" : `${ageDays} days ago`;
    const title = stale
      ? `${prefix} ${display} (${ageText} — past ${cadence}-day expected update window)`
      : `${prefix} ${display} (${ageText})`;
    return {
      label: `${prefix} ${display}`,
      shortLabel: display,
      title,
      stale,
      state: stale ? "stale" : "fresh",
    };
  }

  function renderFreshnessElement(el, info, { compact = false } = {}) {
    if (!el) return;
    el.dataset.freshnessState = info.state;
    el.title = info.title;
    el.replaceChildren();
    if (compact) {
      if (!info.shortLabel) return;
      const text = document.createElement("span");
      text.textContent = ` · ${info.shortLabel}`;
      el.append(text);
      if (info.stale) {
        const badge = document.createElement("span");
        badge.className = "chart-stale-badge";
        badge.textContent = "Out of date";
        el.append(badge);
      }
      return;
    }
    const text = document.createElement("span");
    text.className = "chart-freshness-text";
    text.textContent = info.label;
    el.append(text);
    if (info.stale) {
      const badge = document.createElement("span");
      badge.className = "chart-stale-badge";
      badge.textContent = "Out of date";
      el.append(badge);
    }
  }

  function applyFreshnessBinding(binding) {
    if (!binding.el.isConnected) return;
    if (manifestData === undefined) return;
    const entry = manifestData && binding.key ? manifestData[binding.key] : null;
    if (binding.surfaceTarget) {
      if (entry?.surface === "dark") binding.surfaceTarget.dataset.surface = "dark";
      return;
    }
    const info = formatFreshness(entry);
    renderFreshnessElement(binding.el, info, { compact: binding.compact });
  }

  function registerFreshness(el, src, { compact = false, surfaceTarget = null } = {}) {
    const binding = { el, key: resolveImageKey(src), compact, surfaceTarget };
    freshnessBindings.push(binding);
    if (manifestData !== undefined) applyFreshnessBinding(binding);
    return binding;
  }

  function ensureManifestLoaded() {
    if (manifestPromise) return manifestPromise;
    manifestPromise = (async () => {
      try {
        const response = await fetch(CHART_DATES_URL, { cache: "no-cache" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (payload?.schema_version !== 1 || !payload.images || typeof payload.images !== "object") {
          throw new Error("Invalid chart dates schema");
        }
        manifestData = payload.images;
      } catch {
        manifestData = null;
      }
      for (let i = freshnessBindings.length - 1; i >= 0; i--) {
        if (!freshnessBindings[i].el.isConnected) {
          freshnessBindings.splice(i, 1);
          continue;
        }
        applyFreshnessBinding(freshnessBindings[i]);
      }
      return manifestData;
    })();
    return manifestPromise;
  }

  function decorateStandaloneImages() {
    document.querySelectorAll(".image-card").forEach((card) => {
      if (card.closest(".chart-reader") || card.dataset.freshnessReady) return;
      const img = card.querySelector("img");
      if (!img) return;
      card.dataset.freshnessReady = "true";
      const target = card.querySelector("figcaption") || img;
      const badge = document.createElement("div");
      badge.className = "chart-freshness chart-standalone-freshness";
      badge.dataset.freshnessState = "loading";
      target.after(badge);
      registerFreshness(badge, img.getAttribute("src") || img.src);
    });
  }

  function decorateLightboxCaption(backdrop) {
    const cap = backdrop?.querySelector(".lightbox-caption");
    const img = backdrop?.querySelector(".lightbox-image");
    if (!cap || !img || !img.src) return;
    const key = resolveImageKey(img.src);
    if (!key) return;
    const render = () => {
      if (!backdrop.classList.contains("open")) return;
      if (resolveImageKey(img.src) !== key) return;
      cap.querySelector(".lightbox-freshness")?.remove();
      const baseText = cap.textContent.trim();
      const info = formatFreshness(manifestData ? manifestData[key] : null);
      cap.replaceChildren();
      if (baseText) {
        const label = document.createElement("span");
        label.className = "lightbox-caption-text";
        label.textContent = baseText;
        cap.append(label);
      }
      const badge = document.createElement("span");
      badge.className = "chart-freshness lightbox-freshness";
      renderFreshnessElement(badge, info);
      cap.append(badge);
    };
    if (manifestData !== undefined) render();
    else ensureManifestLoaded().then(render);
  }

  const imgSource = (img) => img?.dataset?.lazySrc || img?.getAttribute("src") || img?.src || "";
  function hydrateImg(img) {
    if (img && img.dataset?.lazySrc && !img.getAttribute("src")) {
      img.src = img.dataset.lazySrc;
    }
  }
  const thumbObserver =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(
          (entries, obs) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              const el = entry.target;
              hydrateImg(el);
              obs.unobserve(el);
            }
          },
          { rootMargin: "120px 0px" }
        )
      : null;

  function mount(root) {
    if (!root) return;
    const cards = Array.from(root.children).filter((el) => el.classList.contains("image-card") && (el.querySelector("img") || el.dataset.chartKey));
    if (!cards.length || cards.every((card) => card.dataset.readerReady)) return;
    root.querySelector(".chart-reader-controls")?.remove();
    root.classList.add("chart-reader");
    const id = root.id || `chart-reader-${++sequence}`;
    const items = cards.map((card, index) => {
      const img = card.querySelector("img");
      const rawSrc = img ? imgSource(img) : "";
      const key = img
        ? new URL(rawSrc, document.baseURI).pathname.split("/").pop().replace(/\.[^.]+$/, "")
        : card.dataset.chartKey;
      const original = card.querySelector("figcaption");
      const fallback = original?.textContent.trim() || (img ? img.alt : key);
      const [title, summary, label = title, group = "Charts"] = descriptions[key] || [fallback, "Read the plotted series and reference levels together; enlarge the chart for finer detail."];
      card.id ||= `chart-${key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
      card.dataset.readerReady = "true";
      card.classList.remove("hidden-mobile");
      const figure = card.tagName === "FIGURE" ? card : card.querySelector("figure");
      const caption = original || document.createElement("figcaption");
      caption.className = "chart-reader-caption";
      caption.replaceChildren();
      const heading = document.createElement("h3");
      heading.id = `${id}-title-${index}`;
      heading.textContent = title;
      const freshness = document.createElement("div");
      freshness.className = "chart-freshness";
      if (img) {
        freshness.dataset.freshnessState = "loading";
        registerFreshness(freshness, rawSrc);
      } else if (card.dataset.asOf) {
        renderFreshnessElement(
          freshness,
          formatFreshness({ kind: "data", date: card.dataset.asOf, cadence_days: 14 })
        );
      } else {
        freshness.dataset.freshnessState = "loading";
      }
      const description = document.createElement("p");
      description.textContent = summary;
      caption.append(heading, freshness, description);
      figure.prepend(caption);
      if (!img) {
        return { card, key, size: null, title, label, group, heading, img: null, refreshHint: () => {} };
      }
      img.alt = title;
      img.dataset.caption = title;
      const size = dimensions[key] || (key.endsWith("_price_history") ? [1200, 600] : undefined);
      if (size) {
        img.width = size[0];
        img.height = size[1];
        card.style.setProperty("--chart-reading-width", `${Math.min(1600, Math.max(960, Math.round(size[0] * 0.5)))}px`);
      }
      img.loading = "lazy";
      const frame = document.createElement("div");
      frame.className = "chart-reader-frame";
      frame.classList.toggle("is-fitted", window.matchMedia("(min-width: 769px)").matches);
      if (darkSurfaceCharts.has(key)) frame.dataset.surface = "dark";
      registerFreshness(frame, rawSrc, { surfaceTarget: frame });
      frame.setAttribute("role", "region");
      frame.setAttribute("aria-label", `${title} — scroll to read the full chart`);
      frame.tabIndex = 0;
      img.before(frame);
      frame.append(img);
      const toolbar = document.createElement("div");
      toolbar.className = "chart-reader-toolbar";
      const hint = document.createElement("span");
      hint.className = "chart-reader-hint";
      hint.textContent = "Scroll within the chart to read all labels.";
      const fit = document.createElement("button");
      fit.type = "button";
      fit.textContent = frame.classList.contains("is-fitted") ? "Reading size" : "Fit width";
      fit.addEventListener("click", () => {
        const fitted = frame.classList.toggle("is-fitted");
        fit.textContent = fitted ? "Reading size" : "Fit width";
        frame.scrollTo(0, 0);
        refreshHint();
      });
      const enlarge = document.createElement("button");
      enlarge.type = "button";
      enlarge.textContent = "Enlarge chart ↗";
      enlarge.addEventListener("click", () => img.click());
      toolbar.append(hint, fit, enlarge);
      frame.before(toolbar);
      const refreshHint = () => {
        if (card.hidden) return;
        const overflow = frame.scrollWidth > frame.clientWidth + 1 || frame.scrollHeight > frame.clientHeight + 1;
        hint.textContent = overflow ? "Scroll within the chart to read all labels." : "Full chart shown. Enlarge for finer detail.";
        frame.tabIndex = overflow ? 0 : -1;
      };
      img.addEventListener("load", refreshHint);
      img.addEventListener("error", () => {
        hint.textContent = "This chart could not be loaded. Try refreshing the page.";
        fit.disabled = true;
        enlarge.disabled = true;
      });
      if (typeof ResizeObserver === "function") new ResizeObserver(refreshHint).observe(frame);
      return { card, key, size, title, label, group, heading, img, refreshHint };
    });

    const controls = document.createElement("div");
    controls.className = "chart-reader-controls";
    root.prepend(controls);
    const overview = document.createElement("div");
    overview.className = "chart-overview";
    const modebar = document.createElement("div");
    modebar.className = "chart-reader-modebar";
    const back = document.createElement("button");
    back.type = "button";
    back.textContent = "← Back to charts";
    modebar.append(back);
    const shortcuts = document.createElement("div");
    shortcuts.className = "chart-shortcuts";
    root.prepend(modebar, shortcuts, overview);
    let overviewMode = items.length > 1;
    let returnPosition = null;
    let previewOpener = null;
    let activeIndex = 0;
    const useTabs = items.length > 1 && items.length <= 8 && root.id !== "macro-gallery";
    let select;
    let tabs = [];
    const counter = document.createElement("span");
    counter.className = "chart-reader-count";
    counter.setAttribute("aria-live", "polite");
    const activate = (index, updateURL = false) => {
      activeIndex = index;
      overview.hidden = !overviewMode;
      shortcuts.hidden = !overviewMode;
      controls.hidden = overviewMode;
      modebar.hidden = overviewMode || items.length === 1;
      items.forEach((item, i) => {
        item.card.hidden = overviewMode || i !== index;
        if (tabs[i]) {
          tabs[i].setAttribute("aria-selected", String(i === index));
          tabs[i].tabIndex = i === index ? 0 : -1;
        }
      });
      if (select) select.value = String(index);
      counter.textContent = `Chart ${index + 1} of ${items.length}`;
      if (!overviewMode && items[index].img) {
        hydrateImg(items[index].img);
        items[index].img.loading = "eager";
      }
      items[index].refreshHint();
      if (updateURL) history.replaceState(null, "", `#${items[index].card.id}`);
    };
    const previewItems = items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => items.length > 1 && item.card.dataset.preview !== "none" && item.card.dataset.preview !== "link");
    const previewGroupOrder = [];
    previewItems.forEach(({ item }) => {
      if (!previewGroupOrder.includes(item.group)) previewGroupOrder.push(item.group);
    });
    const useGroupedOverview = previewGroupOrder.length > 1 && !previewGroupOrder.includes("Charts");
    if (!useGroupedOverview && (previewItems.length === 2 || previewItems.length === 4)) {
      overview.dataset.columns = "2";
    }
    const overviewGrids = new Map();
    if (useGroupedOverview) {
      overview.classList.add("chart-overview--grouped");
      previewGroupOrder.forEach((groupName) => {
        const count = previewItems.filter(({ item }) => item.group === groupName).length;
        const section = document.createElement("section");
        section.className = "chart-group";
        section.setAttribute("aria-label", groupName);
        const head = document.createElement("header");
        head.className = "chart-group-head";
        const heading = document.createElement("h3");
        heading.textContent = groupName;
        const badge = document.createElement("span");
        badge.className = "chart-group-count";
        badge.textContent = count === 1 ? "1 chart" : `${count} charts`;
        head.append(heading, badge);
        const grid = document.createElement("div");
        grid.className = "chart-group-grid";
        if (count === 2 || count === 4) grid.dataset.columns = "2";
        section.append(head, grid);
        overview.append(section);
        overviewGrids.set(groupName, grid);
      });
    }

    items.forEach((item, index) => {
      // Keep every chart in the reader and its selector, even without a thumbnail.
      if (items.length === 1 || item.card.dataset.preview === "none") return;
      const open = document.createElement("button");
      open.type = "button";
      item.opener = open;
      open.setAttribute("aria-label", `Open chart: ${item.title}`);
      open.addEventListener("click", () => {
        returnPosition = window.scrollY;
        previewOpener = open;
        overviewMode = false;
        activate(index, true);
        back.focus({ preventScroll: true });
        root.scrollIntoView({ behavior: "instant", block: "start" });
      });
      if (item.card.dataset.preview === "link") {
        const label = document.createElement("span");
        label.textContent = item.title;
        const shortcutDate = document.createElement("span");
        shortcutDate.className = "chart-shortcut-date";
        shortcutDate.dataset.chartKey = item.key;
        if (item.img) {
          registerFreshness(shortcutDate, imgSource(item.img), { compact: true });
        } else if (item.card.dataset.asOf) {
          renderFreshnessElement(
            shortcutDate,
            formatFreshness({ kind: "data", date: item.card.dataset.asOf, cadence_days: 14 }),
            { compact: true }
          );
        }
        const arrow = document.createElement("span");
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = " →";
        open.append(label, shortcutDate, arrow);
        shortcuts.append(open);
        return;
      }
      if (!item.img) return;
      const preview = document.createElement("article");
      preview.className = "chart-preview";
      open.className = "chart-preview-open";
      const title = document.createElement("span");
      title.className = "chart-preview-title";
      title.textContent = item.title;
      const thumb = document.createElement("div");
      thumb.className = "chart-preview-thumb";
      if (darkSurfaceCharts.has(item.key)) thumb.dataset.surface = "dark";
      registerFreshness(thumb, imgSource(item.img), { surfaceTarget: thumb });
      if (item.size) {
        const [w, h] = item.size;
        if (h / w > 1.35) thumb.dataset.crop = "top";
        else if (w / h > 2.6) thumb.dataset.crop = "left";
      }
      // Cloning a populated image can start its request before lazy loading applies.
      const thumbnail = document.createElement("img");
      thumbnail.loading = "lazy";
      thumbnail.decoding = "async";
      thumbnail.alt = "";
      const thumbSrc = imgSource(item.img);
      if (item.img.dataset.lazySrc && thumbObserver) {
        thumbnail.dataset.lazySrc = thumbSrc;
        thumbObserver.observe(thumbnail);
      } else {
        thumbnail.src = thumbSrc;
      }
      thumb.append(thumbnail);
      const footer = document.createElement("span");
      footer.className = "chart-preview-footer";
      const previewDate = document.createElement("span");
      previewDate.className = "chart-freshness chart-preview-date";
      previewDate.dataset.freshnessState = "loading";
      registerFreshness(previewDate, thumbSrc);
      const prompt = document.createElement("span");
      prompt.className = "chart-preview-prompt";
      prompt.setAttribute("aria-hidden", "true");
      prompt.textContent = "→";
      footer.append(previewDate, prompt);
      open.append(title, thumb, footer);
      item.img.addEventListener("load", () => {
        if (thumbnail.src !== item.img.src) thumbnail.src = item.img.src;
      });
      preview.append(open);
      (useGroupedOverview ? overviewGrids.get(item.group) : overview).append(preview);
    });
    back.addEventListener("click", () => {
      overviewMode = true;
      activate(activeIndex);
      history.replaceState(null, "", `#${root.id}`);
      const target = previewOpener || items[activeIndex].opener || overview.querySelector("button");
      target?.focus({ preventScroll: true });
      if (returnPosition !== null) window.scrollTo({ top: returnPosition, behavior: "instant" });
      else target?.scrollIntoView({ block: "center", behavior: "instant" });
      returnPosition = previewOpener = null;
    });
    if (useTabs) {
      const tablist = document.createElement("div");
      tablist.className = "chart-reader-tabs";
      tablist.setAttribute("role", "tablist");
      tablist.setAttribute("aria-label", "Chart views");
      tabs = items.map((item, index) => {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.id = `${id}-tab-${index}`;
        tab.textContent = item.label;
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-controls", item.card.id);
        item.card.setAttribute("role", "tabpanel");
        item.card.setAttribute("aria-labelledby", tab.id);
        tab.addEventListener("click", () => activate(index, true));
        tab.addEventListener("keydown", (event) => {
          let next;
          if (event.key === "ArrowRight") next = (index + 1) % items.length;
          if (event.key === "ArrowLeft") next = (index + items.length - 1) % items.length;
          if (event.key === "Home") next = 0;
          if (event.key === "End") next = items.length - 1;
          if (next === undefined) return;
          event.preventDefault();
          activate(next, true);
          tabs[next].focus();
        });
        tablist.append(tab);
        return tab;
      });
      controls.append(tablist, counter);
    } else if (items.length > 1) {
      const label = document.createElement("label");
      label.htmlFor = `${id}-select`;
      label.textContent = "Choose a chart";
      select = document.createElement("select");
      select.id = label.htmlFor;
      const groups = new Map();
      items.forEach((item, i) => {
        if (!groups.has(item.group)) {
          const group = document.createElement("optgroup");
          group.label = item.group;
          groups.set(item.group, group);
          select.append(group);
        }
        const option = document.createElement("option");
        option.value = String(i);
        option.textContent = item.title;
        groups.get(item.group).append(option);
      });
      select.addEventListener("change", () => activate(Number(select.value), true));
      controls.append(label, select, counter);
    } else controls.remove();
    const restoreHash = () => {
      const index = items.findIndex((item) => `#${item.card.id}` === location.hash);
      if (index >= 0) {
        returnPosition = previewOpener = null;
        overviewMode = false;
        activate(index);
        requestAnimationFrame(() => root.scrollIntoView({ behavior: "instant", block: "start" }));
      } else if (location.hash === `#${root.id}` || location.hash === `#${root.closest("section")?.id}`) {
        overviewMode = items.length > 1;
        activate(activeIndex);
      }
    };
    readers.set(root, restoreHash);
    activate(0);
    restoreHash();
    if (!window.onFirstSectionOpen) ensureManifestLoaded();
  }

  window.ChartReader = { mount, ensureManifestLoaded };
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(galleries).forEach(mount);
    decorateStandaloneImages();
    if (window.onFirstSectionOpen) {
      ["portfolio", "stats", "compounding-insight"].forEach((sectionId) => {
        window.onFirstSectionOpen(sectionId, ensureManifestLoaded);
      });
    } else {
      ensureManifestLoaded();
    }
    // Keep the existing lightboxes, with consistent focus handling for reader controls.
    const backdrop = document.querySelector(".lightbox-backdrop");
    if (!backdrop) return;
    let opener;
    document.addEventListener("chart-reader-opener", (event) => { opener = event.detail; });
    document.addEventListener("click", (event) => {
      if (event.target.closest(".chart-reader") &&
          (event.target.tagName === "IMG" || event.target.closest(".chart-reader-toolbar button:last-child"))) {
        opener = event.target.closest(".image-card")?.querySelector(".chart-reader-toolbar button:last-child");
      }
    }, true);
    new MutationObserver(() => {
      const open = backdrop.classList.contains("open");
      backdrop.setAttribute("aria-hidden", String(!open));
      if (open) {
        decorateLightboxCaption(backdrop);
      }
      if (open && opener) {
        backdrop.setAttribute("role", "dialog");
        backdrop.setAttribute("aria-modal", "true");
        backdrop.setAttribute("aria-label", "Enlarged chart");
        backdrop.querySelector(".lightbox-close")?.focus();
      } else if (opener) {
        opener.focus({ preventScroll: true });
        opener = null;
      }
    }).observe(backdrop, { attributes: true, attributeFilter: ["class"] });
    backdrop.addEventListener("keydown", (event) => {
      if (event.key !== "Tab" || !backdrop.classList.contains("open")) return;
      const buttons = Array.from(backdrop.querySelectorAll("button:not(:disabled)")).filter((button) => button.getClientRects().length);
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
  });
  window.addEventListener("hashchange", () => readers.forEach((restore) => restore()));
})();
