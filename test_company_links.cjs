// Offline Chrome regression test. Run with Node and Playwright installed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = "https://research.test/";
const file = (name) => path.join(__dirname, name);
const ranking = "rank_companies/rank_companies.json";
const rows = JSON.parse(fs.readFileSync(file(ranking)));
const targets = JSON.parse(fs.readFileSync(file("rank_companies/current_holdings.json"))).holdings;

async function check(browser) {
  const page = await browser.newPage({
    locale: "en-US", timezoneId: "America/Los_Angeles", reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const overrides = new Map();
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(root).origin || route.request().resourceType() === "image") {
      return route.abort();
    }
    const name = url.pathname.slice(1);
    if (overrides.has(name)) return route.fulfill(overrides.get(name));
    if (!fs.existsSync(file(name))) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file(name) });
  });

  const home = async () => {
    // Force a new document even after returning to the same fragment.
    await page.goto("about:blank");
    await page.goto(root + "index.html#rankings");
    await page.waitForSelector("#rank-table tbody a");
  };
  const links = (selector) => page.locator(selector).evaluateAll((items) => items.map(a => a.href));
  const report = async (href, symbol) => {
    await page.goto(href);
    await page.waitForSelector("[data-metric][data-result]");
    assert.equal(await page.textContent("#stock-symbol-header"), symbol);
    assert.equal(await page.locator("[data-metric][data-result]").count(), 30);
  };
  await home();
  const date = rows[0].ranking_generated_on;
  assert.ok(date && rows.every(r => r.ranking_generated_on === date));
  const expected = new Date(date).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
  assert.equal(await page.textContent("#rankings-updated-at"), expected);
  assert.equal(await page.locator("#rank-table th").count(), 4);
  const ranked = await links("#rank-table tbody a");
  const model = await links("#current-holdings-table tbody a");
  assert.equal(ranked.length, rows.length);
  assert.equal(model.length, targets.length);
  assert.equal((await links("#snapshot-top-link"))[0], ranked[0]);
  for (const [i, href] of ranked.entries()) await report(href, rows[i].symbol);
  for (const [i, href] of model.entries()) await report(href, targets[i].symbol);
  console.log("Matched ranked and model links:", ranked.length, model.length, expected);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(root + "index.html#overview");
  await page.waitForSelector("#macro-brief");
  assert.equal(await page.locator('#overview a[href*="backtest"], #overview input, #overview a[href*="stocks/"]').count(), 0);
  assert.deepEqual(await page.locator("#overview article h2").allTextContents(),
    ["Macro conditions", "S&P 500 tracker", "Portfolio risk"]);
  await page.waitForFunction(() => document.getElementById("brief-depth").textContent.length > 0);
  await page.click("#risk-brief a");
  await page.waitForSelector(".underwater-statistics");
  await page.goBack();
  await page.waitForSelector("#overview");
  assert.equal(await page.locator("main > [id]:visible").count(), 1);
  assert.ok(await page.evaluate(() => document.body.scrollHeight < 3 * innerHeight));
  await page.click(".menu-toggle");
  await page.click('[aria-controls="stocks-nav"]');
  await page.click('#stocks-nav a[href$="#rankings"]');
  await page.fill("#rank-filter", "zzzzzzzzzz");
  await page.getByText(/No ranked ticker/).waitFor();
  await page.fill("#rank-filter", rows[0].symbol.toLowerCase());
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForSelector("[data-result]");
  assert.equal(await page.textContent("#stock-symbol-header"), rows[0].symbol);
  await page.click(".menu-toggle");
  await page.click('[aria-controls="markets-nav"]');
  await page.click('#markets-nav a[href$="#stats"]');
  await page.waitForSelector("#index-status-card");
  await page.click(".index-source-link");
  await page.waitForSelector("#long-run-return-drawdown");
  await page.goBack();
  await page.waitForSelector("#stats");
  await page.click(".menu-toggle");
  await page.click('[aria-controls="strategy-nav"]');
  await page.click('#strategy-nav a[href$="#current-portfolio"]');
  await page.waitForSelector("#current-holdings-table a");
  await page.click(".menu-toggle");
  await page.click('[aria-controls="research-nav"]');
  await page.click('#research-nav a[href$="#break-even"]');
  await page.waitForSelector("#break-even-loss");
  await page.click(".menu-toggle");
  await page.click('#primary-nav a[href$="#overview"]');
  await page.waitForSelector("#overview");
  await home();
  await page.click('[data-preset="top10"]');
  await page.click("#snapshot-top-link");
  await page.waitForSelector("[data-result]");
  assert.equal(await page.textContent("#stock-symbol-header"), rows[0].symbol);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click(".back-to-rankings");
  await page.waitForSelector("#rank-table tbody a");
  assert.equal(await page.locator("#rank-table tbody tr:visible").count(), 10);
  await page.click('[data-preset="reset"]');

  // No sitemap should still give a working dashboard link.
  overrides.set("sitemap.xml", { status: 404 });
  await home();
  const fallback = (await links("#rank-table tbody a"))[0];
  assert.ok(fallback.includes("stock-details.html?symbol="));
  await report(fallback, rows[0].symbol);
  assert.equal(page.url(), fallback);
  overrides.set("data/financials_analysis_dashboard_offset_0.xlsx", { status: 404 });
  await report(fallback, rows[0].symbol);
  assert.equal(page.url(), ranked[0]);

  // A 200 response may be a homepage or another company's report.
  for (const name of ["index.html", new URL(ranked[1]).pathname.slice(1)]) {
    overrides.set(new URL(ranked[0]).pathname.slice(1), { path: file(name) });
    await page.goto(fallback);
    await page.getByText(/dashboard could not be loaded/).waitFor();
    assert.equal(page.url(), fallback);
    assert.equal(await page.textContent("#stock-symbol-header"), rows[0].symbol);
    assert.equal(await page.locator(".back-to-rankings").count(), 1);
  }
  overrides.clear();
  for (const badDate of [undefined, "2026-02-30", "2000-01-01"]) {
    const sample = [{ ...rows[0], ranking_generated_on: badDate }, rows[1]];
    overrides.set(ranking, { json: sample, headers: { "Last-Modified": "Mon, 01 Jan 2024 00:00:00 GMT" } });
    await home();
    assert.equal(await page.textContent("#rankings-updated-at"), "Unavailable");
  }
  const day = "2026-01-02";
  overrides.set("data/macro_summary.json", { json: { generated_at: day, metrics: [
    { id: "ism", value: 49.9, date: day },
    { id: "vix", value: 25, quantile: 90, date: day },
    { id: "oil", value: 99, quantile: 90.01, date: day },
  ] } });
  overrides.set("images/portfolio_performance/Portfolio_time_under_water_analysis.png", { body: "mismatch" });
  overrides.set("data/market_movers.json", { status: 503 });
  await page.goto(root + "index.html");
  await page.getByText("Drawdown history unavailable", { exact: true }).waitFor();
  await page.getByText("Market breadth unavailable.", { exact: true }).waitFor();
  assert.equal(await page.textContent("#brief-days"), "—");
  assert.deepEqual(await page.locator("#macro-brief .brief-alert").evaluateAll(items => items.map(i => i.id)),
    ["brief-ism", "brief-oil"]);
  overrides.set("data/macro_summary.json", { status: 503 });
  overrides.set(ranking, { status: 503 });
  await page.reload();
  await page.getByText("Macro data unavailable").waitFor();
  await page.click(".menu-toggle");
  await page.click('[aria-controls="stocks-nav"]');
  await page.click('#stocks-nav a[href$="#rankings"]');
  assert.ok(await page.isDisabled("#rank-filter"));
  await page.waitForSelector("#rankings .table-error");
  assert.equal(await page.textContent("#rankings-updated-at"), "Unavailable");
  overrides.clear();
  const momentum = JSON.parse(fs.readFileSync(file("data/momentum.json")));
  const openMomentum = async () => {
    await page.goto("about:blank");
    await page.goto(root + "index.html#chart-stock_momentum_dashboard");
    await page.waitForSelector("#momentum tbody tr");
  };
  await openMomentum();
  assert.equal(await page.locator("#momentum iframe, #momentum-data").count(), 0);
  const tickerView = page.locator(".mom-views button").last();
  if (momentum.tracked) {
    for (const row of momentum.tracked) assert.deepEqual(Object.keys(row).sort(), ["gaps", "ticker"]);
    await tickerView.click();
    assert.equal(await page.locator("#momentum tbody tr").count(), momentum.tracked.length);
    await page.fill("#momentum input", momentum.tracked[0].ticker);
    assert.ok(await page.locator("#momentum tbody tr[data-score]").count());
    await page.locator(".mom-views button").first().click();
    for (const group of momentum.groups.filter(g => g.count)) {
      await page.locator('.mom-cards button').nth(group.score).click();
      assert.equal(await page.locator("#momentum tbody tr").count(), group.count);
      assert.equal(await tickerView.getAttribute("aria-pressed"), "true");
      await page.locator(".mom-views button").first().click();
    }
    overrides.set("data/momentum.json", { json: {...momentum, tracked: momentum.tracked.slice(1)} });
    await openMomentum();
    assert.equal(await tickerView.count(), 0);
  }
  delete momentum.tracked;
  overrides.set("data/momentum.json", { json: momentum });
  await openMomentum();
  assert.equal(await tickerView.count(), 0);
  assert.equal(await page.locator("#momentum tbody tr").count(), 4);
  assert.deepEqual(errors, []);
  console.log("Passed mobile return, XLSX, verified redirects, false successes and date failure cases.");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
