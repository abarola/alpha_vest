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
const {renderSnapshotCard, formatMetricValue, macroMetricAlert} = context;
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
assert.equal(formatMetricValue({...base, value: null}), "n/a");
assert.equal(formatMetricValue({id: "nyse_volume_ratio", status: "zero_declining_volume"}), "∞×");
for (const id of ["vix", "oil"]) {
  assert.equal(macroMetricAlert({...base, id, quantile: 90}), "");
  assert.equal(macroMetricAlert({...base, id, quantile: 90.01}), "Top 10% of history");
}
assert.equal(macroMetricAlert({id: "ism", value: 50}), "");
assert.equal(macroMetricAlert({id: "ism", value: 49.99}), "Below 50 · Contraction");
console.log("PASS: percentile bands, invalid readings, dates, units and legacy alerts");
