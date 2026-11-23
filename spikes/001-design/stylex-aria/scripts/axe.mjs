import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const url = process.env.URL ?? 'http://localhost:5174/';
let browser;
for (const channel of ['msedge', 'chrome', undefined]) { try { browser = await chromium.launch(channel ? { channel } : {}); break; } catch { /* try next */ } }
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
await page.goto(url);
await page.waitForSelector('[data-testid=product-row]');
await page.evaluate(() => document.fonts.ready);

async function run(label) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  console.log(`AXE ${label}: ${r.violations.length} violations, ${r.passes.length} rules passed, ${r.incomplete.length} incomplete`);
  for (const v of r.violations) console.log('  -', v.id, v.impact, v.help, '| nodes:', v.nodes.length, '|', v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' ; '));
  for (const v of r.incomplete) console.log('  ? incomplete', v.id, v.nodes.length);
}
for (const theme of ['dark', 'light']) {
  for (const dens of ['compact', 'comfortable']) {
    const cur = await page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.density]);
    if (cur[0] !== theme) await page.click('[data-testid=toggle-theme]');
    if (cur[1] !== dens) await page.click('[data-testid=toggle-density]');
    await run(`${theme}/${dens}`);
  }
}
await page.click('[data-testid=fill-invalid]'); await run('light/comfortable + form errors');
await page.click('[data-testid=toggle-empty]'); await run('light/comfortable + empty table');
await page.click('[data-testid=toggle-empty]');

// ---- keyboard walk
await page.click('[data-testid=form-cancel]');
await page.reload(); await page.waitForSelector('[data-testid=product-row]');
const seq = [];
for (let i = 0; i < 40; i++) {
  await page.keyboard.press('Tab');
  const d = await page.evaluate(() => {
    const e = document.activeElement; if (!e) return null;
    const cs = getComputedStyle(e);
    const ring = cs.boxShadow !== 'none' || (cs.outlineStyle !== 'none' && cs.outlineWidth !== '0px');
    return `${e.tagName.toLowerCase()}${e.getAttribute('role') ? '[' + e.getAttribute('role') + ']' : ''} "${(e.getAttribute('aria-label') || e.textContent || e.id || '').trim().slice(0, 28)}" ring=${ring}`;
  });
  seq.push(d);
  if (d && d.startsWith('body')) break;
}
console.log('TAB ORDER:\n' + seq.map((s, i) => `${String(i + 1).padStart(2)} ${s}`).join('\n'));

// sort via keyboard
const sortState = () => page.$$eval('th', (t) => t.map((x) => `${x.textContent}=${x.getAttribute('aria-sort')}`).join(', '));
await page.locator('th:has-text("Price")').focus();
await page.keyboard.press('Enter'); console.log('aria-sort after Enter on Price:', await sortState());
await page.keyboard.press('Space'); console.log('aria-sort after Space:', await sortState());
// grid navigation to a precision value in the table, tooltip on focus
await page.focus('[data-testid=new-product]'); await page.keyboard.press('Tab');
for (let i = 0; i < 12; i++) { await page.keyboard.press('ArrowDown'); }
for (let i = 0; i < 6; i++) { await page.keyboard.press('ArrowRight'); if ((await page.evaluate(() => document.activeElement?.getAttribute('role'))) === 'button') break; }
console.log('arrow-key focus landed on:', await page.evaluate(() => document.activeElement?.textContent?.slice(0, 40)));
console.log('tooltip opens on focus in table:', await page.locator('[role=tooltip]').textContent().catch(() => 'NO'));
await page.keyboard.press('Escape');
console.log('tooltip closes on Escape:', !(await page.locator('[role=tooltip]').isVisible().catch(() => false)));
const tr = page.locator('[data-testid=step-partner] [data-testid=precision-trigger]').last();
await tr.hover(); await page.mouse.move(5, 5); await tr.hover();
await page.waitForSelector('[role=tooltip]');
console.log('tooltip on hover:', await page.locator('[role=tooltip]').textContent());
await page.mouse.move(0, 0);
// invalid example: focus + blur validation
await page.click('[data-testid=form-cancel]');
await page.focus('[data-testid=field-sku]'); await page.keyboard.type('ab'); await page.keyboard.press('Tab');
console.log('blur error shown for SKU:', await page.locator('[data-testid=field-sku-error]').textContent());
await page.click('[data-testid=form-save]');
console.log('focus after Save with errors:', await page.evaluate(() => document.activeElement?.getAttribute('data-testid')));
console.log('invalid attrs:', await page.$$eval('input[aria-invalid=true]', (e) => e.map((x) => x.getAttribute('data-testid') + ' desc=' + !!x.getAttribute('aria-describedby'))).then((a) => a.join(', ')));
await browser.close();
