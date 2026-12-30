// Tes end-to-end worker memakai node:sqlite sebagai tiruan D1. Jalankan: npm test
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { hashPassword } from '../src/crypto.js';

const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON');
db.exec(readFileSync(new URL('../setup.sql', import.meta.url), 'utf8'));
// Password di setup.sql acak, jadi tes memasang password sendiri
for (const [email, pw] of [['admin@startuptalk.id', 'admin123'], ['client@kopisenja.id', 'client123']]) {
  db.prepare('UPDATE users SET password_hash = ? WHERE email = ?').run(await hashPassword(pw), email);
}

function statement(sql, args = []) {
  return {
    bind: (...a) => {
      // D1 menolak undefined dan boolean
      for (const v of a) assert.ok(v !== undefined && typeof v !== 'boolean', 'nilai bind tidak valid: ' + v);
      return statement(sql, a);
    },
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => {
      const r = db.prepare(sql).run(...args);
      return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
  };
}
const env = {
  WA_NUMBER: '628111',
  DB: {
    prepare: (sql) => statement(sql),
    batch: async (list) => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of list) out.push(await s.run());
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  },
  ASSETS: { fetch: async () => new Response('asset') },
};

let count = 0;
async function call(method, path, { cookie, body, status = 200 } = {}) {
  const res = await worker.fetch(new Request('https://x.test' + path, {
    method,
    headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  }), env);
  const type = res.headers.get('Content-Type') || '';
  const data = type.includes('json') ? await res.json() : new Uint8Array(await res.arrayBuffer());
  assert.equal(res.status, status, `${method} ${path} -> ${res.status} ${JSON.stringify(data).slice(0, 200)}`);
  count++;
  return { res, data, cookie: (res.headers.get('Set-Cookie') || '').split(';')[0] };
}

// Auth
await call('POST', '/api/auth/login', { body: { email: 'admin@startuptalk.id', password: 'salah' }, status: 401 });
const a = await call('POST', '/api/auth/login', { body: { email: 'admin@startuptalk.id', password: 'admin123', remember: true } });
assert.match(a.res.headers.get('Set-Cookie'), /Max-Age=2592000/);
const c = await call('POST', '/api/auth/login', { body: { email: 'client@kopisenja.id', password: 'client123' } });
assert.doesNotMatch(c.res.headers.get('Set-Cookie'), /Max-Age/);
const admin = a.cookie, client = c.cookie;
assert.equal((await call('GET', '/api/auth/me', { cookie: admin })).data.role, 'admin');
await call('GET', '/api/admin/overview', { status: 401 });
await call('GET', '/api/admin/overview', { cookie: client, status: 401 });
await call('GET', '/api/config');
await call('GET', '/api/tidak-ada', { status: 404 });
assert.equal((await call('GET', '/', { cookie: admin, status: 302 })).res.headers.get('Location'), 'https://x.test/admin.html');

// Admin
await call('GET', '/api/admin/overview', { cookie: admin });
await call('GET', '/api/admin/clients', { cookie: admin });
const nk = { brand_name: 'Toko Baru', email: 'Baru@Toko.id', password: 'rahasia1', access_expires_at: '2027-02-01' };
const created = await call('POST', '/api/admin/clients', { cookie: admin, body: nk });
const id = created.data.clientId;
await call('POST', '/api/admin/clients', { cookie: admin, body: nk, status: 400 });
await call('PATCH', `/api/admin/clients/${id}`, { cookie: admin, body: { is_active: true, notes: 'tes', balance_delta: -1000 } });
await call('PATCH', '/api/admin/clients/999', { cookie: admin, body: {}, status: 404 });
await call('POST', `/api/admin/clients/${id}/analytics`, { cookie: admin, body: { date: '2026-12-29', wa_chats: 5, daily_spend: 10000 } });
await call('POST', `/api/admin/clients/${id}/analytics`, { cookie: admin, body: { date: '2026-12-29', wa_chats: 7, daily_spend: 12000 } });
assert.equal((await call('GET', `/api/admin/clients/${id}/analytics`, { cookie: admin })).data.analytics.length, 1);
await call('POST', `/api/admin/clients/${id}/topup`, { cookie: admin, body: { amount: 50000 } });
await call('POST', `/api/admin/clients/${id}/topup`, { cookie: admin, body: { amount: -1 }, status: 400 });
await call('POST', `/api/admin/clients/${id}/extend`, { cookie: admin, body: { days: 7 } });
await call('PATCH', `/api/admin/clients/${id}/status`, { cookie: admin, body: { campaign_status: 'Paused' } });
await call('POST', `/api/admin/clients/${id}/reset-password`, { cookie: admin, body: { password: 'barubaru' } });
await call('POST', '/api/auth/login', { body: { email: 'baru@toko.id', password: 'barubaru' } });

// Klien
const dash = (await call('GET', '/api/client/dashboard', { cookie: client })).data;
assert.equal(dash.analytics.length, 30);
await call('GET', '/api/client/profile', { cookie: client });
await call('POST', '/api/client/extension-request', { cookie: client, body: { package_type: 'extend_7', package_price: 100000, topup_amount: 20000 } });
const reqs = (await call('GET', '/api/admin/extension-requests', { cookie: admin })).data.requests;
await call('PATCH', `/api/admin/extension-requests/${reqs[0].id}`, { cookie: admin, body: { action: 'approve' } });
await call('PATCH', `/api/admin/extension-requests/${reqs[0].id}`, { cookie: admin, body: { action: 'approve' }, status: 400 });
for (const p of ['weekly', 'monthly']) {
  const rep = (await call('GET', `/api/client/reports/${p}`, { cookie: client })).data;
  assert.equal(rep.rows.length, p === 'weekly' ? 7 : 30);
  const pdf = (await call('GET', `/api/client/reports/${p}/pdf`, { cookie: client })).data;
  assert.equal(new TextDecoder().decode(pdf.slice(0, 5)), '%PDF-');
}
await call('POST', '/api/client/change-password', { cookie: client, body: { current_password: 'x', new_password: 'abcdef' }, status: 400 });
await call('POST', '/api/client/change-password', { cookie: client, body: { current_password: 'client123', new_password: 'abcdef1' } });
await call('POST', '/api/auth/logout', { cookie: client });
await call('GET', '/api/client/dashboard', { cookie: client, status: 401 });

console.log(`Lulus: ${count} request diperiksa`);
