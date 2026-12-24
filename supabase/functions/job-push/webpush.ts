// Web Push χωρίς βιβλιοθήκη, μόνο με το WebCrypto που έχουν και το Deno (Supabase) και το Node (tests):
// - κρυπτογράφηση του μηνύματος για ΜΙΑ συσκευή (RFC 8291, aes128gcm): Google, Apple και Mozilla το μεταφέρουν, δεν το διαβάζουν,
// - ταυτότητα του server (VAPID, RFC 8292): ο browser δέχεται μηνύματα μόνο από το κλειδί με το οποίο γράφτηκε.
const text = new TextEncoder();
const SUBJECT = 'https://ergolav.app';      // σε ποιον να μιλήσει η υπηρεσία αν κάτι πάει στραβά· το θέλει η Apple
export const MAX_TEXT = 3993;               // 4096 μείον κεφαλίδα (86), τέλος (1) και έλεγχος (16)

export function b64u(bytes: ArrayBuffer | Uint8Array): string {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('bad_base64');
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}
function join(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
async function hkdf(salt: Uint8Array, secret: ArrayBuffer | Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, key, bytes * 8));
}

/** Το σώμα του μηνύματος, έτοιμο για αποστολή. p256dh, auth: τα κλειδιά της συσκευής. fixed: μόνο για τα tests (σταθερά κλειδιά και salt).
 *  Χαλασμένο κλειδί συσκευής → σφάλμα. */
export async function encrypt(message: string, p256dh: string, auth: string, fixed?: { salt: Uint8Array; keys: CryptoKeyPair }): Promise<Uint8Array> {
  const plain = text.encode(message), theirs = unb64u(p256dh), secret = unb64u(auth);
  if (plain.length > MAX_TEXT) throw new Error('too_long');
  if (theirs.length !== 65 || secret.length !== 16) throw new Error('bad_key');
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const theirKey = await crypto.subtle.importKey('raw', theirs as BufferSource, curve, false, []);
  const keys = fixed?.keys ?? await crypto.subtle.generateKey(curve, false, ['deriveBits']) as CryptoKeyPair;
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey }, keys.privateKey, 256);
  const ikm = await hkdf(secret, shared, join(text.encode('WebPush: info\0'), theirs, ours), 32);
  const cek = await hkdf(salt, ikm, text.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, text.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['encrypt']);
  // Το 2 στο τέλος: «αυτό είναι όλο το μήνυμα». Κεφαλίδα: salt, μέγεθος (4096), το δημόσιο κλειδί μας για αυτό το μήνυμα.
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, aes, join(plain, Uint8Array.of(2)) as BufferSource);
  return join(salt, Uint8Array.of(0, 0, 16, 0, 65), ours, new Uint8Array(sealed));
}

export type Vapid = { publicKey: string; header(origin: string, now: number): Promise<string> };

/** Το κλειδί του server από το secret PUSH_KEY («x.y.d», tools/push/make-key.mjs). Λείπει ή είναι χαλασμένο → null.
 *  header: η κεφαλίδα Authorization για μία υπηρεσία. Ίδια για όσο ισχύει (η Apple δεν θέλει καινούρια σε κάθε μήνυμα). */
export async function vapid(secret: string | undefined): Promise<Vapid | null> {
  const [x, y, d, more] = (secret ?? '').trim().split('.');
  try {
    if (more !== undefined || [x, y, d].some(p => unb64u(p).length !== 32)) return null;
    const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const publicKey = b64u(join(Uint8Array.of(4), unb64u(x), unb64u(y))), made = new Map<string, { value: string; until: number }>();
    return {
      publicKey,
      async header(origin, now) {
        const old = made.get(origin);
        if (old && now < old.until) return old.value;
        const exp = Math.floor(now / 1000) + 12 * 3600;      // το όριο είναι 24 ώρες
        const part = (o: unknown) => b64u(text.encode(JSON.stringify(o)));
        const token = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: origin, exp, sub: SUBJECT })}`;
        const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text.encode(token) as BufferSource);
        const value = `vapid t=${token}.${b64u(sig)}, k=${publicKey}`;
        made.set(origin, { value, until: now + 6 * 3600e3 });
        return value;
      },
    };
  } catch { return null; }
}
