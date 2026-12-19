import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');

test('demo-basic hides scheduling, history, stats, and analysis', () => {
  const hiddenSelectors = html.match(/(\.demo-basic[^{}]+)\{\s*display:\s*none\s*!important\s*\}/)?.[1];
  assert.ok(hiddenSelectors);
  for(const id of ['when', 'historyOpen', 'statsOpen', 'startNav', 's-history', 'anEntry', 's-analysis']){
    assert.ok(hiddenSelectors.split(',').map(selector => selector.trim()).includes(`.demo-basic #${id}`), id);
  }
});

test('demo mode toggles demo-basic and provides an unscheduled job', () => {
  assert.match(app, /document\.documentElement\.classList\.toggle\('demo-basic', DEMO_MODE\)/);
  assert.match(app, /const when = DEMO_MODE\s*\?\s*\{value: \(\) => \(\{scheduled_date: null,/);
});

test('αρχική: Ημερολόγιο, Προσφορές, Πελάτες, Στατιστικά σε ένα πλέγμα 2 στηλών με ίσα κουμπιά', () => {
  const grid = html.slice(html.indexOf('<div class="start-grid" id="startGrid">'), html.indexOf('<div class="alt" id="productCatalogRow"'));
  for(const id of ['startNav', 'historyOpen', 'quotesOpen', 'clientsOpenRow', 'clientsOpen', 'statsOpen']) assert.match(grid, new RegExp(`id="${id}"`), id);
  assert.match(html, /\.start-grid\{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:1fr;/);
  // Κρυμμένη γραμμή = κανένα κενό στο πλέγμα (το display:contents δεν πρέπει να ακυρώνει το hidden).
  assert.match(html, /\.start-grid>div:not\(\[hidden\]\)\{display:contents\}/);
  assert.match(html, /#clientsOpenRow\[hidden\]~div #statsOpen\{grid-column:1\/-1\}/);
});
