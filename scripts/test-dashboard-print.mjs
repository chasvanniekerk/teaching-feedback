/* Run from repository root: CHART_JS_PATH=/path/to/chart.umd.js node scripts/test-dashboard-print.mjs */
import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';

const chartJS = fs.readFileSync(process.env.CHART_JS_PATH || '.test-deps/chart.js');
const output = process.env.PRINT_TEST_OUTPUT || '.test-output';
fs.mkdirSync(output, { recursive: true });
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).slice(1);
  if (!name || name.includes('..') || !fs.existsSync(name)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': mime[path.extname(name)] || 'text/plain' });
  fs.createReadStream(name).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const issues = [];
page.on('pageerror', e => issues.push(e.message));
page.on('console', m => { if (m.type() === 'warning' && m.text().includes('Teacher360 print chart unavailable')) issues.push(m.text()); });
const groups = ['Self-assessment', 'Student – Year 1', 'Student – Year 2', 'Student – Year 3', 'Student – Year 4', 'APICS Trainee', 'Colleague', 'Manager'];
const codes = Array.from({ length: 12 }, (_, i) => 'wl' + String(i + 1).padStart(2, '0'));
const makeRow = (group, i) => ({ id: 'synthetic-' + i, respondent_group: group, ...Object.fromEntries(codes.map((k, j) => [k, 11 + (i + j) % 12])) });
const meta = { id: null, expires_at: '2030-12-31T00:00:00Z', survey_code: '1234ABCD' };
let rows = [];
let timing = [];
await page.route('https://dzyeybyfeymvsrxpqrqh.supabase.co/**', route =>
  route.fulfill({ json: route.request().url().includes('dashboard_timing') ? timing : [meta, ...rows] }));
await page.route('https://cdn.jsdelivr.net/**', route =>
  route.fulfill({ contentType: 'application/javascript', body: route.request().url().includes('chart.js') ? chartJS : 'window.XLSX={};' }));
const root = 'http://127.0.0.1:' + server.address().port;
try {
  for (const language of ['', '-nl', '-es']) {
    for (const scenario of ['full', 'sparse', 'empty']) {
      rows = scenario === 'full' ? groups.map(makeRow) : scenario === 'sparse' ? [makeRow(groups[1], 0)] : [];
      timing = scenario === 'full' ? [{ active_seconds: 300 }, { active_seconds: 780 }] : [];
      await page.goto(root + '/dashboard' + language + '.html?k=SYNTHETIC', { waitUntil: 'load' });
      await page.locator('#table table').waitFor();
      await page.locator('#respondentQR canvas').waitFor();
      assert.equal(await page.locator('#table tbody tr').count(), 12);
      const screen = await page.locator('#table').innerText();
      const columns = await page.locator('#table thead th').count();
      assert.equal(columns, scenario === 'full' ? 10 : scenario === 'sparse' ? 3 : 1);
      const dataBefore = await page.evaluate(() => JSON.stringify(['a', 'b', 'timingChart'].map(id => Chart.getChart(id)?.data)));
      await page.evaluate(() => Chart.register({
        id: 'teacher360PrintRegressionProbe',
        beforeInit(chart) {
          window.printChartStyles.push({
            type: chart.config.type,
            datasets: chart.data.datasets.map(d => ({
              borderWidth: d.borderWidth, pointRadius: d.pointRadius, pointBorderWidth: d.pointBorderWidth
            }))
          });
        }
      }));
      for (const landscape of [false, true]) {
        // Chromium's actual print lifecycle prepares copies. Inspect in that
        // event and then export, rather than testing only CSS media emulation.
        await page.evaluate(() => {
          window.printChartStyles = [];
          window.addEventListener('beforeprint', () => {
            window.printCopies = Array.from(document.querySelectorAll('.teacher360-print-chart'), copy => ({
              width: copy.width, height: copy.height,
              visiblePixelCount: copy.getContext('2d').getImageData(0, 0, copy.width, copy.height).data.reduce((count, channel, i) => count + (i % 4 === 3 && channel !== 0), 0)
            }));
          }, { once: true });
        });
        const file = path.join(output, 'dashboard' + (language || '-en') + '-' + scenario + '-' + (landscape ? 'landscape' : 'portrait') + '.pdf');
        await page.pdf({ path: file, format: 'A4', landscape, printBackground: true, displayHeaderFooter: false });
        const copies = await page.evaluate(() => window.printCopies);
        assert.equal(copies.length, language === '-es' && scenario === 'full' ? 3 : 2);
        assert(copies.every((c, i) => c.width === (i < 2 ? 2160 : 1440) && c.visiblePixelCount > 1000), 'print copies must contain rendered charts at the requested resolution');
        const radarStyles = (await page.evaluate(() => window.printChartStyles)).filter(c => c.type === 'radar');
        assert.equal(radarStyles.length, 2);
        for (const chart of radarStyles) {
          for (const dataset of chart.datasets) {
            assert.deepEqual(dataset, { borderWidth: 1.25, pointRadius: 1.75, pointBorderWidth: 0.75 });
          }
        }
        assert.equal(await page.locator('.teacher360-print-chart').count(), 0, 'print copies must be removed after printing');
        assert.equal(await page.locator('#table').innerText(), screen);
        assert.equal(await page.evaluate(() => JSON.stringify(['a', 'b', 'timingChart'].map(id => Chart.getChart(id)?.data))), dataBefore);
        assert.equal(await page.locator('#respondentQR').isVisible(), true);
        assert.equal(await page.locator('.teacher360-downloads').isVisible(), true);
        console.log('PASS', path.basename(file), columns, 'columns', copies.length, 'charts');
      }
    }
  }
  assert.deepEqual(issues, []);
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
