// Signed unsubscribe tokens for Readiness Check emails: base64url(response id, 16 bytes) + "." +
// base64url(HMAC-SHA256(secret, "readiness-unsubscribe:v1:" + id)). Without the secret a token
// cannot be forged, and it only ever allows one action: unsubscribing that address.
const enc = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const TOKEN = /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/;

export function base64url(bytes: Uint8Array) {
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64url(text: string) {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - text.length % 4) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
const uuidBytes = (id: string) => Uint8Array.from(id.replace(/-/g, '').match(/../g)!.map(h => parseInt(h, 16)));
const uuidFromBytes = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

async function mac(secret: string, id: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode('readiness-unsubscribe:v1:' + id)));
}
/** Constant-time comparison of two strings (length is not secret). */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
export async function signUnsubscribe(id: string, secret: string) {
  const lower = id.toLowerCase();
  if (!UUID.test(lower)) throw new Error('invalid id');
  return base64url(uuidBytes(lower)) + '.' + base64url(await mac(secret, lower));
}
/** The response id the token was signed for, or null. */
export async function verifyUnsubscribe(token: unknown, secret: string): Promise<string | null> {
  if (typeof token !== 'string' || !TOKEN.test(token)) return null;
  const [idPart, sig] = token.split('.');
  const bytes = fromBase64url(idPart);
  if (bytes.length !== 16) return null;
  const id = uuidFromBytes(bytes);
  return safeEqual(base64url(await mac(secret, id)), sig) ? id : null;
}
