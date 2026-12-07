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
