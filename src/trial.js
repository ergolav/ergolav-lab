// Δοκιμή με υδραυλικούς (docs/pilot.md): ένας σύνδεσμος πρόσκλησης (/max/?preview=play&dokimi=…) ανοίγει τη νέα έκδοση σε λογαριασμούς
// εκτός ομάδας, μέχρι μία ημερομηνία. Ο κωδικός του συνδέσμου ΔΕΝ γράφεται στο repo: μόνο το SHA-256 του, στο CONFIG.TRIAL_HASHES
// (tools/trial-invite.mjs). Δεν είναι κλειδαριά ασφαλείας: τα δεδομένα τα προστατεύει η Supabase (RLS). Αποφασίζει μόνο ποιες οθόνες φαίνονται.
import * as CONFIG from './config.js';

export const TRIAL = 'ergolav.trial', TRIAL_SALT = 'ergolav-trial-v1:';
const CODE = /^[a-z0-9]{20}$/;
const read = store => { try { return store().getItem(TRIAL) || ''; } catch { return ''; } };
const write = (store, v) => { try { v ? store().setItem(TRIAL, v) : store().removeItem(TRIAL); } catch { /* χωρίς μνήμη συσκευής: μένει ο σύνδεσμος, και ο λογαριασμός */ } };

/** SHA-256 (hex) του κωδικού, ίδιο στον browser και στο Node. '' για οτιδήποτε δεν μοιάζει με κωδικό πρόσκλησης. */
export async function trialHash(code){
  if(!CODE.test(code || '')) return '';
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(TRIAL_SALT + code));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Ο κωδικός που κρατά ο λογαριασμός: έτσι ανοίγει και σε άλλο κινητό, ή στο εικονίδιο του iPhone, που έχει δική του μνήμη. */
export const joined = user => typeof user?.user_metadata?.trial === 'string' ? user.user_metadata.trial : '';

/**
 * Έχει πρόσκληση; {state, code}. state: 'open' = ισχύει, 'over' = πέρασε η ημερομηνία (βλέπει ό,τι έχει φτιάξει, νέα προσφορά όχι), '' = όχι.
 * Ο κωδικός έρχεται από τον σύνδεσμο, αλλιώς από τη συσκευή, αλλιώς από τον λογαριασμό. Μόνο στο /max/, και ποτέ για την ομάδα: εκείνη τα
 * βλέπει όλα, και η συσκευή της δεν θυμάται πρόσκληση. Ποτέ σφάλμα: σε αμφιβολία, όχι.
 */
export async function trialFor({team, search, user = null, cfg = CONFIG, now = Date.now(), store = () => globalThis.localStorage}){
  const none = {state: '', code: ''};
  if(cfg.INTERNAL_BUILD !== true) return none;
  if(team === true){ write(store, ''); return none; }
  try {
    const known = Array.isArray(cfg.TRIAL_HASHES) ? cfg.TRIAL_HASHES : [], until = Date.parse(cfg.TRIAL_UNTIL), kept = read(store);
    if(!known.length || !(until > 0)) return none;
    for(const code of new Set([...new URLSearchParams(search).getAll('dokimi'), kept, joined(user)])){
      const h = await trialHash(code);
      if(!h || !known.includes(h)) continue;
      if(kept !== code) write(store, code);
      return {state: now < until ? 'open' : 'over', code};
    }
  } catch { /* όχι στη δοκιμή */ }
  return none;
}

/** Στο /app/: αυτό το κινητό ή ο λογαριασμός έχει πρόσκληση για τη νέα έκδοση; Μόνο για να δείξει τον δρόμο, δεν ανοίγει τίποτα. */
export const invited = (user, store = () => globalThis.localStorage) => CODE.test(read(store)) || CODE.test(joined(user));

/** «31 Ιανουαρίου»: η τελευταία μέρα της δοκιμής, ώρα Ελλάδας. */
export const lastDay = (cfg = CONFIG) => new Date(Date.parse(cfg.TRIAL_UNTIL) - 1).toLocaleDateString('el-GR', {day: 'numeric', month: 'long', timeZone: 'Europe/Athens'});

/** Ο σύνδεσμος που ανοίγει τη δοκιμή, για αντιγραφή σε άλλον browser. */
export const inviteUrl = (code, at = globalThis.location) => at.origin + at.pathname + '?preview=play&dokimi=' + code;
