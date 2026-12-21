"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const scriptPath = path.join(__dirname, "js", "script.js");
const helpers = require(scriptPath);

// 1. Unit tests for L003 null / empty-string / boolean / non-numeric vs genuine zero
const invalidInputs = [
  null,
  undefined,
  "",
  "   ",
  "\t\n",
  false,
  true,
  [],
  {},
  NaN,
  Infinity,
  -Infinity,
  "N/A",
];

for (const bad of invalidInputs) {
  assert.equal(
    helpers.parseFiniteNumber(bad),
    null,
    `parseFiniteNumber(${String(bad)}) should be null`
  );
  assert.equal(
    helpers.formatPercent(bad),
    "--",
    `formatPercent(${String(bad)}) should be "--"`
  );
  assert.equal(
    helpers.formatCurrency(bad),
    "--",
    `formatCurrency(${String(bad)}) should be "--"`
  );
}

// Genuine zero and numeric strings must remain formatted numerically
assert.equal(helpers.parseFiniteNumber(0), 0);
assert.equal(helpers.parseFiniteNumber("0"), 0);
assert.equal(helpers.parseFiniteNumber(" 0.125 "), 0.125);
assert.equal(helpers.formatPercent(0), "0.00%");
assert.equal(helpers.formatPercent("0"), "0.00%");
assert.equal(helpers.formatPercent(0.193296), "19.33%");
assert.equal(helpers.formatPercent(-0.0525), "-5.25%");
assert.match(helpers.formatCurrency(0), /\$0(?:\.00)?$/);
assert.match(helpers.formatCurrency(75.6911), /\$75\.69$/);

// 2. hasPolicyMetrics must treat null/empty/missing as absent, not 0
assert.equal(
  helpers.hasPolicyMetrics({
    cagr: null,
    annualized_volatility: "",
    max_drawdown: undefined,
  }),
  false
);
assert.equal(helpers.hasPolicyMetrics({}), false);
assert.equal(helpers.hasPolicyMetrics(null), false);
assert.equal(
  helpers.hasPolicyMetrics({
    cagr: 0,
    annualized_volatility: null,
    max_drawdown: null,
  }),
  true
);

// 3. matchesPolicyIdentity verifies policy_signature (or policy_name) before accepting fallback
assert.equal(
  helpers.matchesPolicyIdentity(
    { policy_signature: "sig-a", policy_name: "p-a" },
    { policy_signature: "sig-a", policy_name: "p-a" }
  ),
  true
);
assert.equal(
  helpers.matchesPolicyIdentity(
    { policy_signature: "sig-a", policy_name: "p-a" },
    { policy_signature: "sig-b", policy_name: "p-a" }
  ),
  false
);
assert.equal(
  helpers.matchesPolicyIdentity(
    { policy_signature: "", policy_name: "p-a" },
    { policy_signature: "", policy_name: "p-b" }
  ),
  false
);

// 4. DOM rendering tests via vm: null metrics trigger fallback, mismatch rejected, genuine zero preserved
function makeEl(tagName = "div", id = "") {
  const el = {
    tagName: tagName.toUpperCase(),
    id,
    textContent: "",
    innerHTML: "",
    className: "",
    dataset: {},
    style: {},
    children: [],
    classList: {
      _set: new Set(),
      add(...cls) {
        cls.forEach((c) => this._set.add(c));
      },
      remove(...cls) {
        cls.forEach((c) => this._set.delete(c));
      },
      toggle(c, force) {
        if (force === undefined) {
          if (this._set.has(c)) this._set.delete(c);
          else this._set.add(c);
        } else if (force) this._set.add(c);
        else this._set.delete(c);
      },
      contains(c) {
        return this._set.has(c);
      },
    },
    setAttribute(k, v) {
      this[k] = v;
    },
    removeAttribute(k) {
      delete this[k];
    },
    getAttribute(k) {
      return this[k] ?? null;
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    append(...nodes) {
      nodes.forEach((n) => this.children.push(n));
    },
    addEventListener() {},
    querySelector(sel) {
      if (sel === "tbody") return el._tbody || null;
      if (sel && sel.startsWith(".lightbox-")) {
        el._lb = el._lb || {};
        if (!el._lb[sel]) {
          const child = makeEl("div");
          child.parentNode = el;
          el._lb[sel] = child;
        }
        return el._lb[sel];
      }
      return null;
    },
    insertBefore(node) {
      el.children.push(node);
      return node;
    },
    querySelectorAll() {
      return [];
    },
  };
  return el;
}

async function runHoldingsRender(holdingsPayload, fallbackPayload) {
  const source = fs.readFileSync(scriptPath, "utf8");
  const elements = {};
  const ids = [
    "current-portfolio-status",
    "current-rebalance-date",
    "current-data-date",
    "current-stock-exposure",
    "current-cash-weight",
    "current-holding-count",
    "current-target-weight-sum",
    "current-policy-name",
    "current-policy-signature",
    "current-policy-cagr",
    "current-policy-volatility",
    "current-policy-max-drawdown",
  ];
  for (const id of ids) elements[id] = makeEl("div", id);
  const tbody = makeEl("tbody");
  const table = makeEl("table", "current-holdings-table");
  table._tbody = tbody;
  elements["current-holdings-table"] = table;

  let domReadyCb = null;
  const document = {
    body: makeEl("body"),
    addEventListener(type, cb) {
      if (type === "DOMContentLoaded") domReadyCb = cb;
    },
    getElementById(id) {
      return elements[id] || null;
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    createElement(tag) {
      return makeEl(tag);
    },
    dispatchEvent() {},
  };

  let fallbackCalls = 0;
  async function fetchMock(url) {
    if (url.includes("current_holdings.json")) {
      return { ok: true, status: 200, json: async () => holdingsPayload };
    }
    if (url.includes("current_policy_metrics.json")) {
      fallbackCalls += 1;
      return { ok: true, status: 200, json: async () => fallbackPayload };
    }
    if (url.includes("sitemap.xml")) {
      return { ok: false, status: 404, text: async () => "" };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  }

  const windowObj = {
    fetch: fetchMock,
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    scrollY: 0,
  };

  const sandbox = {
    window: windowObj,
    document,
    fetch: fetchMock,
    console: { error() {}, warn() {}, log() {} },
    Date,
    Number,
    Math,
    Set,
    Array,
    Object,
    String,
    URL,
    CustomEvent: function () {},
    encodeURIComponent,
  };

  vm.runInNewContext(source, sandbox);
  assert.ok(domReadyCb, "DOMContentLoaded handler should register");
  domReadyCb();
  for (let i = 0; i < 10; i += 1) {
    await new Promise((r) => setImmediate(r));
  }

  return { elements, tbody, fallbackCalls };
}

(async () => {
  // Case A: all-null policy_metrics triggers fallback and matches policy_signature
  const resMatch = await runHoldingsRender(
    {
      generated_at: "2026-12-21T00:00:00",
      current_rebalance_date: "2026-09-30",
      data_as_of_date: "2026-11-25",
      policy_name: "demo_policy",
      policy_signature: "sig-123",
      stock_exposure: null,
      cash_weight: 0,
      target_weight_sum: "",
      holding_count: 1,
      policy_metrics: {
        cagr: null,
        annualized_volatility: "",
        max_drawdown: null,
      },
      holdings: [
        {
          rank: 1,
          symbol: "AAPL:US",
          symbol_yf: "AAPL",
          rank_value: 1,
          target_weight: null,
          current_price: "",
          current_price_date: "2026-09-30",
        },
      ],
    },
    {
      policy_name: "demo_policy",
      policy_signature: "sig-123",
      metrics: {
        cagr: 0.1933,
        annualized_volatility: 0.2079,
        max_drawdown: 0.1773,
      },
    }
  );

  assert.equal(resMatch.fallbackCalls, 1, "All-null policy_metrics must trigger fallback");
  assert.equal(resMatch.elements["current-policy-cagr"].textContent, "19.33%");
  assert.equal(resMatch.elements["current-policy-volatility"].textContent, "20.79%");
  assert.equal(resMatch.elements["current-policy-max-drawdown"].textContent, "17.73%");
  assert.equal(resMatch.elements["current-stock-exposure"].textContent, "--");
  assert.equal(resMatch.elements["current-cash-weight"].textContent, "Cash 0.00%");
  assert.equal(resMatch.elements["current-target-weight-sum"].textContent, "Target sum --");

  const rowTds = resMatch.tbody.children[0].children;
  const weightWrapper = rowTds[2].children[0];
  assert.equal(weightWrapper.children[0].textContent, "--");
  assert.equal(weightWrapper.children[1].children[0].style.width, "0%");
  assert.equal(rowTds[5].textContent, "--");

  // Case B: mismatched fallback policy_signature is rejected (cards stay "--")
  const resMismatch = await runHoldingsRender(
    {
      policy_name: "demo_policy",
      policy_signature: "sig-new",
      policy_metrics: { cagr: null, annualized_volatility: null, max_drawdown: null },
      holdings: [],
    },
    {
      policy_name: "old_policy",
      policy_signature: "sig-old",
      metrics: { cagr: 0.25, annualized_volatility: 0.15, max_drawdown: 0.1 },
    }
  );
  assert.equal(resMismatch.fallbackCalls, 1);
  assert.equal(resMismatch.elements["current-policy-cagr"].textContent, "--");
  assert.equal(resMismatch.elements["current-policy-volatility"].textContent, "--");
  assert.equal(resMismatch.elements["current-policy-max-drawdown"].textContent, "--");

  // Case C: live rank_companies JSON renders expected real metrics cleanly
  const liveHoldings = JSON.parse(
    fs.readFileSync(path.join(__dirname, "rank_companies", "current_holdings.json"), "utf8")
  );
  const liveFallback = JSON.parse(
    fs.readFileSync(path.join(__dirname, "rank_companies", "current_policy_metrics.json"), "utf8")
  );
  const resLive = await runHoldingsRender(liveHoldings, liveFallback);
  assert.equal(resLive.fallbackCalls, 0, "Live holdings carry inline policy_metrics");
  assert.equal(resLive.elements["current-policy-cagr"].textContent, "19.33%");
  assert.equal(resLive.elements["current-cash-weight"].textContent, "Cash 0.00%");
  assert.equal(resLive.tbody.children.length, liveHoldings.holdings.length);

  console.log(
    "PASS: L003 null/empty/zero formatting, fallback trigger, policy identity guard, and live holdings DOM render"
  );
})();
