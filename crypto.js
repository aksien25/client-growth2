// Hash password memakai PBKDF2-SHA256 (WebCrypto bawaan Workers, pengganti bcrypt)
const enc = new TextEncoder();
// Paket gratis Workers membatasi CPU 10 ms per request, jadi iterasi dibuat ringan.
// Di paket berbayar bisa dinaikkan sampai 100000 (hash lama tetap bisa dipakai).
const ITER = 25000;

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => Uint8Array.from(hex.match(/.{2}/g) || [], (h) => parseInt(h, 16));

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await derive(password, salt, ITER);
  return `pbkdf2$${ITER}$${toHex(salt)}$${toHex(bits)}`;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const actual = toHex(await derive(password, fromHex(parts[2]), Number(parts[1])));
  const expected = parts[3];
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export function randomToken() {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}
