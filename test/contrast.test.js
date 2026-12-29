// Τα γράμματα διαβάζονται στο φωτεινό και στο σκούρο θέμα: αντίθεση τουλάχιστον 4,5 (WCAG AA) σε κάθε ζευγάρι χρωμάτων του index.html.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const vars = block => Object.fromEntries([...block.matchAll(/--([\w-]+):(#[0-9A-F]{6}|light|dark)/gi)].map(m => [m[1], m[2]]));
const block = start => { const i = html.indexOf(start); assert.ok(i >= 0, start); return vars(html.slice(i, html.indexOf('}', i))); };
const light = block(':root{'), auto = block(':root:not([data-theme="light"]){'), dark = block(':root[data-theme="dark"]{');
const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
const PAIRS = [...['ink', 'dim', 'pen', 'warn', 'ok', 'err'].flatMap(c => [[c, 'bg'], [c, 'paper']]), ['pen', 'pen-soft'], ['ink', 'pen-soft'], ['warn', 'warn-soft'], ['ink', 'warn-soft'], ['paper', 'pen'], ['paper', 'ok'], ['paper', 'err']];

test('αντίθεση χρωμάτων σε φωτεινό και σκούρο θέμα', () => {
  assert.deepEqual(auto, dark, 'το σκούρο του κινητού και το data-theme="dark" έχουν τα ίδια χρώματα');
  for(const [name, theme] of [['φωτεινό', light], ['σκούρο', dark]]) for(const [text, back] of PAIRS)
    assert.ok(ratio(theme[text], theme[back]) >= 4.5, `${name}: --${text} σε --${back} = ${ratio(theme[text], theme[back]).toFixed(2)}`);
});
test('τα πεδία και τα κουμπιά παίρνουν χρώμα από το θέμα', () => {
  assert.deepEqual([light.controls, dark.controls], ['light', 'dark']);
  assert.match(html, /\ninput,select,textarea\{color:inherit;color-scheme:var\(--controls\)\}/);
  assert.match(html, /\n::placeholder\{color:var\(--dim\);opacity:1\}/);
  assert.doesNotMatch(html, /background:var\(--(?:pen|ok|err)\)[^}]*[;{]color:(?:#fff|white)\b/i, 'άσπρα γράμματα σε χρώμα που ανοίγει στο σκούρο');
});
