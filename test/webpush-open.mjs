// Ό,τι κάνει ο browser της συσκευής με μια κρυπτογραφημένη ειδοποίηση (RFC 8188 και 8291), γραμμένο ξεχωριστά από τον κώδικα που
// στέλνει (supabase/functions/job-push/webpush.ts). Για τα tests: test/job-push-function.test.js, tests/play-live.mjs (push).
import assert from 'node:assert/strict';

const {subtle} = crypto, bytes = s => new TextEncoder().encode(s);
/** Τα κλειδιά μιας συσκευής, και το δημόσιο όπως το δίνει ο browser. */
export const pair = () => subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']);
export const raw = async keys => Buffer.from(await subtle.exportKey('raw', keys.publicKey)).toString('base64url');

export async function open(body, keys, auth){
  const b = Buffer.from(body), salt = b.subarray(0, 16), size = b.readUInt32BE(16), n = b[20], theirs = b.subarray(21, 21 + n), sealed = b.subarray(21 + n);
  assert.ok(n === 65 && sealed.length <= size, 'κεφαλίδα');
  const hmac = async (key, data) => Buffer.from(await subtle.sign('HMAC', await subtle.importKey('raw', key, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']), data));
  const shared = Buffer.from(await subtle.deriveBits({name: 'ECDH', public: await subtle.importKey('raw', theirs, {name: 'ECDH', namedCurve: 'P-256'}, false, [])}, keys.privateKey, 256));
  const ikm = await hmac(await hmac(Buffer.from(auth, 'base64url'), shared), Buffer.concat([bytes('WebPush: info\0'), Buffer.from(await raw(keys), 'base64url'), theirs, Buffer.of(1)])), prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, bytes('Content-Encoding: aes128gcm\0\x01'))).subarray(0, 16), iv = (await hmac(prk, bytes('Content-Encoding: nonce\0\x01'))).subarray(0, 12);
  const plain = Buffer.from(await subtle.decrypt({name: 'AES-GCM', iv}, await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), sealed));
  assert.equal(plain.at(-1), 2, 'τέλος μηνύματος');
  return new TextDecoder().decode(plain.subarray(0, -1));
}
