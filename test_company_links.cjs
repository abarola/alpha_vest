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
  overrides.set(ranking, { status: 503 });
  await page.goto(root + "index.html");
  await page.waitForSelector("#rankings .table-error");
  assert.equal(await page.textContent("#rankings-updated-at"), "Unavailable");
  assert.deepEqual(errors, []);
  console.log("Passed mobile return, XLSX, verified redirects, false successes and date failure cases.");
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
