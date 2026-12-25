// Η ομάδα στην εσωτερική έκδοση /max/ (docs/max.md). Τα email ΔΕΝ γράφονται πουθενά: μόνο το SHA-256 του
// «ergolav-team-v1:<email με μικρά, χωρίς κενά>» στο CONFIG.TEAM_EMAIL_HASHES (φτιάχνεται με το tools/team-hash.mjs).
// Δεν είναι κλειδαριά ασφαλείας: τα δεδομένα τα προστατεύει η Supabase (RLS). Αποφασίζει μόνο ποιες οθόνες φαίνονται.
import * as CONFIG from './config.js';

export const TEAM_SALT = 'ergolav-team-v1:';
export const normEmail = e => String(e || '').trim().toLowerCase();

/** SHA-256 (hex) του email, ίδιο στον browser και στο Node (crypto.subtle). '' για κενό email. */
export async function emailHash(email){
  const e = normEmail(email);
  if(!e) return '';
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(TEAM_SALT + e));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** true μόνο στο /max/ (INTERNAL_BUILD) και για email της ομάδας. Ποτέ σφάλμα: σε αμφιβολία, false (= demo). */
export async function isTeam(email, cfg = CONFIG){
  try {
    if(cfg.INTERNAL_BUILD !== true) return false;
    const list = Array.isArray(cfg.TEAM_EMAIL_HASHES) ? cfg.TEAM_EMAIL_HASHES : [];
    const h = await emailHash(email);
    return !!h && list.includes(h);
  } catch { return false; }
}

/** Οι διακόπτες που ισχύουν: για την ομάδα, το config με από πάνω το MAX_FLAGS· για όλους τους άλλους, το config. */
export const flagsFor = (team, cfg = CONFIG) => team ? {...cfg, ...(cfg.MAX_FLAGS || {})} : cfg;

// Το URL επιλέγει προβολή μόνο αφού ελεγχθεί η ομάδα. Δεν δίνει πρόσβαση.
export function pilotFor(team, search, cfg = CONFIG){
  return cfg.INTERNAL_BUILD === true && team === true && new URLSearchParams(search).get('pilot') === '1';
}

// Προεπισκόπηση της δημόσιας έκδοσης (src/play-preview.js): πάνω στην προβολή του pilot, μόνο για την ομάδα.
export function playFor(team, search, cfg = CONFIG){
  return cfg.INTERNAL_BUILD === true && team === true && new URLSearchParams(search).get('preview') === 'play';
}

// Χωρίς συνδεδεμένο λογαριασμό δεν ξέρουμε αν είναι της ομάδας: στο /max/?preview=play φαίνονται μόνο οι οθόνες πριν από τη
// σύνδεση (ρόλος, καλωσόρισμα, αναμονή). Μετά τη σύνδεση αποφασίζει ξανά το playFor.
export function introFor(locked, search, cfg = CONFIG){
  return cfg.INTERNAL_BUILD === true && locked === true && new URLSearchParams(search).get('preview') === 'play';
}

// Συνδέθηκε στο /max/?preview=play λογαριασμός που δεν είναι της ομάδας. Βλέπει οθόνη που το λέει (src/play-outside.js), όχι την παλιά
// έκδοση στην ίδια διεύθυνση: έμοιαζε σαν η νέα να ανοίγει «κάποιες φορές».
export function outsideFor(team, signedIn, search, cfg = CONFIG){
  return cfg.INTERNAL_BUILD === true && team !== true && signedIn === true && new URLSearchParams(search).get('preview') === 'play';
}

// Οι δημόσιοι διακόπτες παραμένουν κλειστοί. Το pilot εξαιρείται και από μελλοντικό rollout.
export function visionFor(team, search, cfg = CONFIG){
  const flags = flagsFor(cfg.INTERNAL_BUILD === true && team === true,cfg);
  const q = new URLSearchParams(search);
  const allowed = !q.getAll('pilot').includes('1') && !q.getAll('preview').includes('play');
  const roles = allowed && flags.ROLES_ENABLED === true;
  const workbench = allowed && team===true && cfg.INTERNAL_BUILD===true && flags.WORKBENCH_ENABLED===true;
  return {roles, workbench, network:roles && flags.NETWORK_ENABLED === true, club:allowed && flags.CLUB_ENABLED === true};
}
