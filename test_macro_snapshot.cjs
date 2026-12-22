// Offline snapshot boundary tests. No network, DOM runtime or market data required.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const context = { document: {
  createElement: () => ({
    dataset: {}, style: {}, classList: { add() {} },
    append() {}, appendChild() {}, setAttribute() {}, addEventListener() {},
  }),
}};
const source = fs.readFileSync(path.join(__dirname, "js/macro.js"), "utf8");
vm.runInNewContext(source.split("(async function init()")[0], context);
const {renderSnapshotCard, formatMetricValue, macroMetricAlert, plainMacroMeaning, groupSnapshotMetrics} = context;
const base = {id: "coal", value: 0, unit: "$/t", date: "2026-02-01",
  history_start: "2025-01-01", observations: 300, quantile: 95};
const band = overrides => renderSnapshotCard({...base, ...overrides}).dataset.band;
for (const [quantile, expected] of [
  [0, "very-low"], [9.999, "very-low"], [10, "low"], [19.999, "low"],
  [20, "typical"], [80, "typical"], [80.001, "high"], [90, "high"],
  [90.001, "very-high"], [100, "very-high"],
]) assert.equal(band({quantile}), expected);
for (const quantile of [-1, 101, Infinity, null, "", "95", NaN]) {
  assert.equal(band({quantile}), "unavailable");
}
for (const invalid of [{date: "2026-02-30"}, {history_start: base.date},
  {observations: 1}, {value: null}, {value: ""}, {value: Infinity}]) {
  assert.equal(band(invalid), "unavailable");
}
assert.equal(formatMetricValue(base), "$0.00/t");
assert.equal(formatMetricValue({id: "lithium", value: 91150, unit: "CNY/t", decimals: 0}),
  `¥${(91150).toLocaleString(undefined, {minimumFractionDigits: 0, maximumFractionDigits: 0})}/t`);
assert.equal(formatMetricValue({id: "unemployment", value: 4.0, unit: "%", decimals: 1}), "4.0%");
assert.equal(formatMetricValue({...base, value: null}), "n/a");
assert.equal(formatMetricValue({id: "nyse_volume_ratio", status: "zero_declining_volume"}), "∞×");
for (const id of ["vix", "oil"]) {
  assert.equal(macroMetricAlert({...base, id, quantile: 90}), "");
  assert.equal(macroMetricAlert({...base, id, quantile: 90.01}), "Top 10% of history");
}
for (const id of ["lithium", "unemployment"]) {
  assert.equal(macroMetricAlert({...base, id, quantile: 95}), "");
  assert.ok(plainMacroMeaning({id, value: 4}, "low", true).length > 0);
  assert.ok(plainMacroMeaning({id, value: 4}, "high", true).length > 0);
}
assert.equal(macroMetricAlert({id: "ism", value: 50}), "");
assert.equal(macroMetricAlert({id: "ism", value: 49.99}), "Below 50 · Contraction");

// Verify snapshot category grouping covers all 13 known IDs + unknown fallback
const allIds = [
  "fed_rate", "prime_rate", "inflation", "unemployment", "ism", "vix",
  "oil", "treasury_spread", "nyse_volume_ratio", "equity_rp", "hy_spread",
  "coal", "lithium", "custom_future_metric",
];
const grouped = groupSnapshotMetrics(allIds.map(id => ({id, label: id})));
assert.deepEqual(Array.from(grouped, g => g.id), ["equities", "fixed_income", "commodities", "macro_economy", "other"]);
assert.deepEqual(Array.from(grouped[0].metrics, m => m.id), ["equity_rp", "vix", "nyse_volume_ratio"]);
assert.deepEqual(Array.from(grouped[1].metrics, m => m.id), ["hy_spread", "treasury_spread", "fed_rate", "prime_rate"]);
assert.deepEqual(Array.from(grouped[2].metrics, m => m.id), ["oil", "coal", "lithium"]);
assert.deepEqual(Array.from(grouped[3].metrics, m => m.id), ["ism", "unemployment", "inflation"]);
assert.deepEqual(Array.from(grouped[4].metrics, m => m.id), ["custom_future_metric"]);
console.log("PASS: percentile bands, invalid readings, dates, units, alerts and category grouping");
