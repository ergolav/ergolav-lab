// Απόρρητο και συγχρονισμός (στόχος 11): το κείμενο λέει ακριβώς τι ανεβαίνει στον λογαριασμό. Αν ανοίξει ένας
// συγχρονισμός και το Απόρρητο γράφει ακόμα «μόνο στη συσκευή», το test αποτυγχάνει.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as CONFIG from '../src/config.js';

const html = fs.readFileSync(new URL('../legal/privacy.html', import.meta.url), 'utf8');
const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('οι προσφορές ανεβαίνουν (QUOTES_SYNC_ENABLED): το Απόρρητο το λέει, με πελάτες, 30 ημέρες και διαγραφή', () => {
  if(CONFIG.QUOTES_SYNC_ENABLED !== true) return;
  assert.doesNotMatch(text, /προσφορές[^.]*μένουν μόνο στη συσκευή/i, 'γράφει ακόμα ότι οι προσφορές μένουν μόνο στη συσκευή');
  for(const must of [/αποθηκεύονται και στον λογαριασμό σου.*προσφορές/s, /καρτέλα κάθε πελάτη/, /υπογραφή του πελάτη/, /οριστικά από τον λογαριασμό μέσα σε 30 ημέρες/,
    /Κάθε λογαριασμός φτάνει μόνο στα στοιχεία που του επιτρέπει/])
    assert.match(text, must, String(must));
});

test('οι δικές σου τιμές ανεβαίνουν με τον λογαριασμό (price-watch → user_products): το Απόρρητο το λέει', () => {
  if(CONFIG.AUTH_ENABLED !== true) return;
  assert.ok(fs.readFileSync(new URL('../src/price-watch.js', import.meta.url), 'utf8').includes("from('user_products').upsert"));
  assert.doesNotMatch(text, /τιμές σου μένουν μόνο στη συσκευή/i);
  assert.match(text, /Δικές σου τιμές/);
});

test('«Άλλαξέ το» (ALLAXE_BOT_ENABLED): κανόνες και αναλύσεις στον λογαριασμό, ονόματα υλικών και μετρήσεις ανώνυμα', () => {
  if(CONFIG.ALLAXE_BOT_ENABLED !== true) return;
  assert.match(text, /κανόνες/);
  assert.match(text, /ονόματα υλικών που λείπουν από τον κατάλογο/);
  assert.match(text, /Δεν γράφουμε ποιος είσαι, ούτε πελάτη ή προσφορά/);
});

test('αιτήματα πελατών και ειδοποιήσεις: δεν ανοίγουν σε όλους πριν τα πει το Απόρρητο (docs/privacy-requests-draft.md)', () => {
  const says = (...all) => { for(const must of all) assert.match(text, must, `το Απόρρητο δεν λέει ${must}`); };
  if(CONFIG.REQUESTS_ENABLED === true) says(/το αίτημά σου/i, /το τηλέφωνό σου/, /14 ημέρες/, /90 ημέρες/);
  if(CONFIG.REQUEST_PHOTOS_ENABLED === true) assert.doesNotMatch(text, /φωτογραφίες εργασίας μπαίνουν μόνο στο PDF/, 'οι φωτογραφίες ενός αιτήματος ανεβαίνουν');
  if(CONFIG.REQUEST_PUSH_ENABLED === true) says(/ειδοποιήσεις/i, /Google, Apple, Mozilla ή Microsoft/, /180 ημέρες/);
});

test('νομικά κείμενα: σήμανση «προσωρινό», ημερομηνία, το email μας, κανένα κενό, και καμία αναφορά σε έλεγχο που δεν έγινε', () => {
  for(const n of ['privacy', 'terms', 'data', 'trial']){
    const page = fs.readFileSync(new URL(`../legal/${n}.html`, import.meta.url), 'utf8');
    assert.match(page, /Προσωρινό κείμενο, για τη δοκιμαστική περίοδο/, n);
    assert.match(page, /Τελευταία αλλαγή: \d{1,2} [Α-Ωα-ωάέήίόύώ]+ 20\d\d/, n);
    assert.match(page, /mailto:myergolav@gmail\.com/, n);
    assert.match(page, /script-src 'none'/, n);
    assert.doesNotMatch(page, /\[[Α-ΩΆ-Ώ]{4,}|νομικό έλεγχο/, n);
    for(const [, href] of page.matchAll(/href="([a-z]+\.html)"/g)) assert.ok(fs.existsSync(new URL('../legal/' + href, import.meta.url)), `${n} → ${href}`);
  }
});

test('διαγραφή λογαριασμού: το παράθυρο λέει όσα κρατά ο λογαριασμός κατά το Απόρρητο', () => {
  const index = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const dialog = index.match(/<p id="acctDelWhat">([^<]+)<\/p>/)?.[1] || '';
  for(const what of ['email', 'στοιχεία της επιχείρησης', 'λογότυπο', 'προσφορές', 'πελάτες', 'δικές σου τιμές', 'ρυθμίσεις', 'κανόνες', 'αναλύσεις',
    ...(CONFIG.REQUESTS_ENABLED === true ? ['αιτήματα'] : []), ...(CONFIG.REQUEST_PUSH_ENABLED === true ? ['ειδοποιήσεων'] : [])])
    assert.ok(dialog.includes(what), `το παράθυρο διαγραφής δεν λέει «${what}»`);
  assert.match(text, /Σβήνονται αμέσως όσα έχουμε στον λογαριασμό σου/);
  for(const what of [/Email, κωδικός/, /Όνομα επιχείρησης/, /λογότυπο/, /κανόνες και αναλύσεις/, /οι ρυθμίσεις και η μνήμη τιμών σου/]) assert.match(text, what);
});
