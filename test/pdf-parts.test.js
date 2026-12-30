// Διορθώσεις στο PDF: «Προς» με όνομα, διεύθυνση και περιοχή (όχι «—» όταν υπάρχει πελάτης)· τα τηλέφωνα τεχνικού και
// πελάτη δεν μπερδεύονται· υπογραφή/σφραγίδα τεχνικού κάτω αριστερά, υπογραφή πελάτη (προαιρετική) κάτω δεξιά·
// όνομα στην υπογραφή πελάτη με κεφαλαίο πρώτο γράμμα· πρόταση πελάτη πριν το «Στείλε».
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

let data;
beforeEach(() => {
  data = {};
  globalThis.localStorage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: k => { delete data[k]; },
    key: i => Object.keys(data)[i] ?? null, get length(){ return Object.keys(data).length; }};
});
const p = await import('../src/pdf-parts.js');
const st = await import('../src/stamp.js');
const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

const TECH = {name: 'Νίκος Υδραυλικός', trade: 'Υδραυλικός', phone: '6912345678'};
const q = (o = {}) => ({no: 7, client: 'Γ. Παπαδόπουλος, Χαλάνδρι', client_phone: '6900000001', client_address: 'Αγ. Παρασκευής 12', profile: TECH, ...o});

test('«Προς»: όνομα, διεύθυνση και περιοχή· «—» ΜΟΝΟ όταν δεν υπάρχει κανένα στοιχείο', () => {
  const html = p.recipientHtml(q());
  assert.match(html, /^Προς: <b>Γ\. Παπαδόπουλος<\/b>/);
  assert.match(html, /<span class="to-addr">Αγ\. Παρασκευής 12, Χαλάνδρι<\/span>/);
  assert.equal(p.recipientHtml({client: ''}), 'Προς: —');
  // Το πεδίο «Πελάτης» άδειο, αλλά η προσφορά έχει πελάτη (client_id): από την καρτέλα του.
  const c = {name: 'Μαρία Κωνσταντίνου', address: 'Λαζαράκη 3', area: 'Γλυφάδα'};
  assert.match(p.recipientHtml({client: ''}, {client: c}), /<b>Μαρία Κωνσταντίνου<\/b><span class="to-addr">Λαζαράκη 3, Γλυφάδα<\/span>/);
  // Με τοποθεσία (LOCATIONS_ENABLED): η διεύθυνση της δουλειάς, με ΤΚ.
  const loc = {address_text: 'Λεωφόρος Κηφισίας 12', area: 'Μαρούσι', postal_code: '15124'};
  assert.match(p.recipientHtml(q(), {location: loc}), /Λεωφόρος Κηφισίας 12, Μαρούσι, 15124/);
  // escape
  assert.doesNotMatch(p.recipientHtml(q({client: '<img src=x onerror=alert(1)>'})), /<img src=x/);
});

test('τηλέφωνα: του τεχνικού ΜΟΝΟ στην κεφαλίδα, του πελάτη ΜΟΝΟ στο «Προς» — δεν μπερδεύονται', () => {
  const head = p.techContact(TECH), to = p.recipientHtml(q());
  assert.equal(head, 'Τηλ. 6912345678');
  assert.match(to, /Τηλ\. πελάτη 6900000001/);
  assert.doesNotMatch(to, /6912345678/, 'το τηλέφωνο του τεχνικού στο «Προς»');
  assert.doesNotMatch(head, /6900000001/, 'το τηλέφωνο του πελάτη στην κεφαλίδα');
  // Ο πελάτης χωρίς τηλέφωνο: ΠΟΤΕ το τηλέφωνο του τεχνικού στη θέση του.
  assert.doesNotMatch(p.recipientHtml(q({client_phone: ''})), /Τηλ\./);
  assert.equal(p.techContact({name: 'Χ'}), '');
  // Η εφαρμογή: κεφαλίδα με techContact, «Προς» με recipientHtml.
  const app = read('src/app.js');
  assert.match(app, /const contact = techContact\(p\);/);
  assert.match(app, /<div class="who">\$\{recipientHtml\(q, recipientCtx\(q\)\)\}<\/div>/);
});

test('υπογραφές: του τεχνικού κάτω αριστερά (σε κάθε PDF), του πελάτη κάτω δεξιά (προαιρετική)', () => {
  const STAMP = 'data:image/png;base64,iVBORw0KGgo=';
  const both = p.signsHtml({stamp: STAMP, techName: 'Νίκος', acceptance: '<div class="accept">Αποδοχή</div>'});
  assert.ok(both.indexOf('pdf-sign-tech') < both.indexOf('pdf-sign-client'));
  assert.match(both, /<div class="pdf-sign-tech"><img class="stamp" src="data:image\/png;base64,iVBORw0KGgo="/);
  assert.match(both, /<div class="pdf-sign-client"><div class="accept">Αποδοχή<\/div><\/div>/);
  assert.match(p.signsHtml({stamp: STAMP, techName: 'Νίκος'}), /pdf-sign-client"><\/div>/, 'χωρίς υπογραφή πελάτη: μόνο του τεχνικού');
  assert.equal(p.signsHtml({}), '');
  assert.match(read('index.html'), /\.pdf \.pdf-signs\{display:flex;justify-content:space-between/);
});

test('σφραγίδα τεχνικού: μία φορά, μόνο PNG/JPEG, ανά λογαριασμό στην ίδια συσκευή', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgo=';
  let who = 'A';
  st.setViewer(() => who);
  assert.equal(st.setStamp(PNG), true);
  assert.equal(st.getStamp(), PNG);
  who = 'B';
  assert.equal(st.getStamp(), '', 'ο Β δεν βλέπει τη σφραγίδα του Α');
  assert.equal(st.setStamp('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(st.setStamp('https://x/y.png'), false);
  assert.equal(st.setStamp('data:image/png;base64,' + 'A'.repeat(st.MAX_CHARS)), false);
  who = 'A';
  st.wipeStamp('A');
  assert.equal(st.getStamp(), '');
  st.setViewer(null);
  // Μόνο με SIGNATURE_ENABLED, και στο demo κρυφό.
  const app = read('src/app.js'), html = read('index.html');
  assert.match(app, /if\(SIGNATURE_ENABLED && !setStamp\(pfStamp\)\)/);
  assert.match(html, /id="pfStampWrap" hidden/);
  assert.match(html, /\.demo-basic #pfStampWrap/);
});

test('υπογραφή πελάτη: το όνομα του πελάτη έτοιμο, με κεφαλαίο πρώτο γράμμα', () => {
  assert.equal(p.titleCase('γιώργος   παπαδόπουλος'), 'Γιώργος Παπαδόπουλος');
  assert.equal(p.titleCase('ΜΑΡΙΑ κ.'), 'ΜΑΡΙΑ Κ.');
  assert.equal(p.titleCase(''), '');
  assert.equal(p.recipient(q({client: 'γ. παπαδόπουλος, Χαλάνδρι'})).name, 'γ. παπαδόπουλος');
  const app = read('src/app.js'), pad = read('src/signature-ui.js');
  assert.match(app, /signPad\.open\(SHOWN, eur, \{name: titleCase\(recipient\(SHOWN, recipientCtx\(SHOWN\)\)\.name\)\}\)/);
  assert.match(pad, /open\(q, eur, \{name = ''\} = \{\}\)\{/);
  assert.match(pad, /\$\('signName'\)\.value = name;/);
});

test('«Στείλε στον πελάτη» χωρίς πελάτη: πρώτα πρόταση να διαλέξει (μόνο σε νέα προσφορά, μόνο με CLIENTS_ENABLED)', () => {
  const app = read('src/app.js'), html = read('index.html');
  assert.match(app, /if\(CLIENTS_ENABLED && !SHOWN\.fromHistory && !noClientOk && !recipient\(SHOWN, recipientCtx\(SHOWN\)\)\.name\) return askClient\(\);/);
  assert.match(html, /id="noClientAsk"[^>]*hidden/);
  assert.match(html, /<button type="button" id="ncSkip">Στείλε χωρίς πελάτη<\/button>/);
  assert.match(html, /\.demo-basic #noClientAsk/);
});
