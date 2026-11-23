import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../docs/spikes/001-design-system');
const url = process.env.URL ?? 'http://localhost:5174/';
let browser;
for (const channel of ['msedge', 'chrome', undefined]) {
  try { browser = await chromium.launch(channel ? { channel } : {}); console.log('browser', channel ?? 'bundled'); break; } catch (e) { console.log('no', channel, String(e).split('\n')[0]); }
}
if (!browser) process.exit(2);
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url);
await page.waitForSelector('[data-testid=product-row]');
await page.evaluate(() => document.fonts.ready);
const shot = (name, opts = {}) => page.screenshot({ path: path.join(out, name + '.png'), fullPage: true, ...opts });

await shot('dark-compact');
await page.click('[data-testid=toggle-density]'); await shot('dark-comfortable');
await page.click('[data-testid=toggle-theme]'); await shot('light-comfortable');
await page.click('[data-testid=toggle-density]'); await shot('light-compact');
await page.click('[data-testid=fill-invalid]'); await shot('light-compact-form-error');
await page.click('[data-testid=toggle-theme]');
await page.click('[data-testid=fill-invalid]');
await page.waitForTimeout(150);
await shot('form-error');
// tooltip via keyboard focus
await page.click('[data-testid=form-cancel]');
await page.locator('[data-testid=step-volume-tier] [data-testid=precision-trigger]').last().focus();
await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
await page.waitForSelector('[role=tooltip]');
await shot('tooltip-open');
await page.mouse.move(0, 0);
await page.click('[data-testid=toggle-empty]'); await shot('empty-state');
console.log('console issues:', JSON.stringify(errors));
await browser.close();
