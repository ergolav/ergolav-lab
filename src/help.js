// «Βοήθεια» στο «Ο λογαριασμός μου»: επικοινωνία, Όροι και Απόρρητο. Το «Γράψε μας» ανοίγει το email του τεχνικού με την έκδοση, τη συσκευή
// και τα τελευταία τεχνικά σφάλματα (src/monitor.js · keptErrors: χωρίς ονόματα, τηλέφωνα και διευθύνσεις). Η εφαρμογή δεν στέλνει τίποτα:
// τα βλέπει μέσα στο μήνυμα, και τα σβήνει αν θέλει.
import { keptErrors } from './monitor.js';
import { standalone } from './offline-ui.js';
import { online } from './net.js';

export const HELP_EMAIL = 'myergolav@gmail.com';

/** Ό,τι βοηθά να βρούμε το πρόβλημα, σε απλές γραμμές. view: ποια έκδοση βλέπει («δοκιμή», «ομάδα», ''). */
export function details({build = '', view = '', win = globalThis, errors = keptErrors()} = {}){
  const n = win.navigator || {}, yes = v => v ? 'ναι' : 'όχι';
  return [`Έκδοση: ${[build, win.location?.pathname, view].filter(Boolean).join(' · ')}`,
    `Συσκευή: ${String(n.userAgent || '').slice(0, 220)}`,
    `Οθόνη: ${win.innerWidth}×${win.innerHeight} · Από εικονίδιο: ${yes(standalone(win))} · Σήμα: ${yes(online())}`,
    errors.length ? 'Σφάλματα:\n' + errors.map(e => `${e.at} ${e.text}`).join('\n') : 'Σφάλματα: κανένα'].join('\n');
}

export const helpUrl = opts => `mailto:${HELP_EMAIL}?subject=${encodeURIComponent('ergolav: βοήθεια')}&body=${
  encodeURIComponent('Τι έγινε:\n\n\n\n———\nΓια να το βρούμε πιο γρήγορα (σβήσ’ το αν δεν θέλεις):\n' + details(opts))}`;

/** Στήνει το κουμπί της κάρτας #helpBox (index.html). Το μήνυμα φτιάχνεται τη στιγμή που το πατά, με τα σφάλματα ως εκείνη την ώρα. */
export function mountHelp({build, view, doc = globalThis.document}){
  const a = doc.getElementById('helpMail');
  a.addEventListener('click', () => { a.href = helpUrl({build, view: view()}); });
}
