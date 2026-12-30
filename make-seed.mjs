// Membuat setup.sql (tabel, akun awal, data demo) untuk ditempel di D1 Console
// Jalankan: node scripts/make-seed.mjs
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { writeFileSync, readFileSync } from 'node:fs';

const hash = (pw) => {
  const salt = randomBytes(16);
  return `pbkdf2$25000$${salt.toString('hex')}$${pbkdf2Sync(pw, salt, 25000, 32, 'sha256').toString('hex')}`;
};

const random = () => randomBytes(9).toString('base64url');
const adminPw = process.env.ADMIN_PASSWORD || random();
const clientPw = process.env.CLIENT_PASSWORD || random();

const lines = [
  `INSERT INTO clients (id, brand_name, campaign_name, access_expires_at, campaign_status)
VALUES (1, 'Kopi Kenangan Senja', 'Promo Grand Opening', '2027-01-06T00:00:00.000Z', 'Active');`,
  `INSERT INTO users (email, password_hash, role, client_id) VALUES ('admin@startuptalk.id', '${hash(adminPw)}', 'admin', NULL);`,
  `INSERT INTO users (email, password_hash, role, client_id) VALUES ('client@kopisenja.id', '${hash(clientPw)}', 'client', 1);`,
  `INSERT INTO balance_transactions (client_id, type, amount, description) VALUES (1, 'topup', 85600, 'Saldo awal');`,
];

const END = Date.UTC(2026, 11, 29);
for (let i = 0; i < 30; i++) {
  const d = new Date(END - (29 - i) * 86400000);
  const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6 ? 1.2 : 1;
  const wave = 1 + 0.25 * Math.sin(i * 0.9);
  const spend = Math.round((15500 * weekend * wave) / 100) * 100;
  const cpl = Math.round(1500 + 450 * (1 + Math.sin(i * 1.7)) + 60 * ((i * 37) % 7));
  const chats = Math.max(1, Math.round(spend / cpl));
  const ctr = (1.4 + 0.5 * Math.sin(i * 0.6)).toFixed(2);
  lines.push(`INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '${d.toISOString().slice(0, 10)}', ${chats}, ${spend}, ${ctr}, ${Math.round(spend / chats)});`);
}

const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8')
  .split('\n').filter((l) => !l.startsWith('--')).join('\n').trim();
writeFileSync(new URL('../setup.sql', import.meta.url), schema + '\n\n' + lines.join('\n') + '\n');
console.log('setup.sql dibuat');
console.log('Admin : admin@startuptalk.id / ' + adminPw);
console.log('Klien : client@kopisenja.id / ' + clientPw);
