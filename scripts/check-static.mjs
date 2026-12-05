import { createRequire } from 'node:module';
import { mkdir, writeFile, readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/Admin/AppData/Local/Temp/claude/s/419281002577/scratchpad/pw/node_modules/playwright-core');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const distData = new URL('../dist/data/', import.meta.url);
for (const name of await readdir(distData)) {
  if (name.endsWith('.json') && !['watchlist.json', 'public-prices.json'].includes(name)) throw new Error(`JSON riêng trong dist: data/${name}`);
  if (name.endsWith('.json') && /(?:sk_[a-z0-9]{24,}|AIza[a-zA-Z0-9_-]{30,}|ghp_[a-zA-Z0-9]{30,})/.test(await readFile(new URL(name, distData), 'utf8'))) throw new Error(`Chuỗi giống token: data/${name}`);
}
const base = 'http://127.0.0.1:5187/';
const dir = new URL('../docs/static-screenshots/', import.meta.url);
await mkdir(dir, { recursive: true });
const report = [];
for (const width of [1440, 390]) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  const consoleErrors = [];
  const failed = [];
  const notFound = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push(e.message));
  page.on('requestfailed', r => failed.push(`${r.url()}: ${r.failure()?.errorText}`));
  page.on('response', r => { if (r.status() === 404) notFound.push(r.url()); });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.screenshot({ path: fileURLToPath(new URL(`${width}-home.png`, dir)), fullPage: true });
  await page.locator('#ban-do').scrollIntoViewIfNeeded();
  await page.screenshot({ path: fileURLToPath(new URL(`${width}-map.png`, dir)) });
  await page.locator('#ve-may-bay').scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    document.querySelector('#flOrigin').value = 'HAN';
    document.querySelector('#flDest').value = 'TPE';
    document.querySelector('#flDepart').value = '2027-02-24';
    document.querySelector('#flReturn').value = '2027-03-03';
  });
  await page.locator('#flForm').evaluate(form => form.requestSubmit());
  await page.waitForTimeout(700);
  await page.locator('#ve-may-bay').screenshot({ path: fileURLToPath(new URL(`${width}-flights.png`, dir)) });
  await page.locator('#flDepart').locator('..').locator('.dp-trigger').click();
  await page.waitForTimeout(400);
  const pricedDays = await page.locator('.dp-day-price').evaluateAll(nodes => nodes.filter(n => n.textContent.trim()).length);
  await page.screenshot({ path: fileURLToPath(new URL(`${width}-datepicker.png`, dir)) });
  await page.keyboard.press('Escape');
  const linkTargets = await page.locator('.fl-static-links a').evaluateAll(links => links.map(a => ({ label: a.textContent.trim(), href: a.href })));
  await page.locator('#flDest').fill('Đài');
  await page.waitForTimeout(300);
  const suggestions = await page.locator('#flDestList [role="option"]').count();
  await page.locator('#ptPrice').fill('2500000');
  await page.locator('#ptManualForm').evaluate(form => form.requestSubmit());
  await page.waitForTimeout(150);
  const manualCount = await page.locator('#ptManualList li').count();
  const chartVisible = await page.locator('#ptChart1Host svg').count();
  const historyChartVisible = await page.locator('#ptChart2Host svg').count();
  await page.locator('#so-sanh-gia').screenshot({ path: fileURLToPath(new URL(`${width}-charts.png`, dir)) });
  report.push({ width, modeNote: await page.locator('#flStaticNote').isVisible(), submitVisible: await page.locator('#flSubmit').isVisible(), result: await page.locator('#flStatus').textContent(), flightCards: await page.locator('.fl-public-card').count(), updatedLine: await page.locator('#flResults').textContent().then(t => t.includes('Giá cập nhật lúc')), pricedDays, linkTargets, suggestions, manualCount, chartVisible, historyChartVisible, trackerButtonVisible: await page.locator('#ptTrackBtn').isVisible(), consoleErrors, failed, notFound });
  await page.close();
}
await writeFile(new URL('../docs/static-browser-results.json', import.meta.url), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
