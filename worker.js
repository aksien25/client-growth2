// Growth Desk: backend untuk Cloudflare Workers + D1 (SQLite di Cloudflare)
import { hashPassword, verifyPassword, randomToken } from './crypto.js';
import { buildReportPdf } from './pdf.js';

const COOKIE = 'st_session';
const BRAND = 'Start Up Talk Growth Desk';
const DAY = 86400000;
const COOKIE_ATTRS = 'Path=/; HttpOnly; Secure; SameSite=Lax';
const PERIODS = {
  weekly: { days: 7, label: 'Mingguan' },
  monthly: { days: 30, label: 'Bulanan' },
};

// ---------- Helper ----------
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
const fail = (msg, status = 400) => json({ error: msg }, status);
// D1 tidak menerima undefined: ubah jadi null
const nz = (v) => (v === undefined ? null : v);
// D1 tidak menerima boolean: ubah jadi 1/0
const bool = (v) => (typeof v === 'boolean' ? (v ? 1 : 0) : nz(v));

async function readBody(request) {
  try { return (await request.json()) || {}; } catch { return {}; }
}

function getCookie(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

const stmt = (env, sql, ...args) => env.DB.prepare(sql).bind(...args.map(bool));
const one = (env, sql, ...args) => stmt(env, sql, ...args).first();
const many = async (env, sql, ...args) => (await stmt(env, sql, ...args).all()).results;

async function getSession(request, env) {
  const token = getCookie(request, COOKIE);
  if (!token) return null;
  const row = await one(
    env,
    `SELECT u.id AS userId, u.email, u.role, u.client_id AS clientId
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1`,
    token, new Date().toISOString(),
  );
  return row || null;
}

// Mengembalikan { s } jika role cocok, atau { res } berisi balasan 401
async function requireRole(ctx, role) {
  const s = await getSession(ctx.request, ctx.env);
  if (!s || s.role !== role) return { res: fail('Unauthorized', 401) };
  return { s };
}

// ---------- Auth ----------
async function login({ request, env }) {
  const b = await readBody(request);
  if (!b.email || !b.password) return fail('Email dan password wajib diisi');
  const u = await one(env, 'SELECT * FROM users WHERE email = ?', String(b.email).trim().toLowerCase());
  if (!u) return fail('Kredensial salah', 401);
  if (!u.is_active) return fail('Akun nonaktif', 403);
  if (!(await verifyPassword(String(b.password), u.password_hash))) return fail('Kredensial salah', 401);

  // remember = true: login bertahan 30 hari. Tanpa remember: cookie sesi dan token 12 jam.
  const keep = b.remember === true || b.remember === 'true';
  const token = randomToken();
  const ttl = keep ? 30 * DAY : 12 * 3600 * 1000;
  await env.DB.batch([
    stmt(env, 'DELETE FROM sessions WHERE expires_at <= ?', new Date().toISOString()),
    stmt(env, 'INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)',
      token, u.id, new Date(Date.now() + ttl).toISOString()),
  ]);
  const maxAge = keep ? `; Max-Age=${30 * 86400}` : '';
  return json({ role: u.role }, 200, { 'Set-Cookie': `${COOKIE}=${token}; ${COOKIE_ATTRS}${maxAge}` });
}

async function logout({ request, env }) {
  const token = getCookie(request, COOKIE);
  if (token) await stmt(env, 'DELETE FROM sessions WHERE token = ?', token).run();
  return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; ${COOKIE_ATTRS}; Max-Age=0` });
}

async function me(ctx) {
  const s = await getSession(ctx.request, ctx.env);
  if (!s) return fail('Unauthorized', 401);
  return json({ userId: s.userId, email: s.email, role: s.role, clientId: s.clientId ?? undefined });
}

async function config({ env }) {
  return json({ wa_number: env.WA_NUMBER || '6281234567890', brand: BRAND });
}

// ---------- Admin ----------
async function adminOverview(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const { env } = ctx;
  const threshold = new Date(Date.now() + 3 * DAY).toISOString();
  const [a, b, c, d] = await Promise.all([
    one(env, 'SELECT COUNT(*) AS c FROM clients WHERE is_active = 1'),
    one(env, 'SELECT COALESCE(SUM(ads_balance), 0) AS s FROM clients WHERE is_active = 1'),
    one(env, 'SELECT COUNT(*) AS c FROM clients WHERE is_active = 1 AND access_expires_at <= ?', threshold),
    one(env, "SELECT COUNT(*) AS c FROM extension_requests WHERE status = 'pending'"),
  ]);
  return json({ active: a.c, totalBalance: b.s, expiring: c.c, pendingRequests: d.c });
}

async function adminClients(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const clients = await many(ctx.env, `
    SELECT c.*,
      (SELECT COALESCE(SUM(daily_spend), 0) FROM daily_analytics WHERE client_id = c.id) AS total_spend,
      (SELECT COALESCE(SUM(wa_chats), 0) FROM daily_analytics WHERE client_id = c.id) AS total_chats
    FROM clients c ORDER BY c.id DESC`);
  return json({ clients });
}

async function adminCreateClient(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const { request, env } = ctx;
  const b = await readBody(request);
  for (const f of ['brand_name', 'email', 'password', 'access_expires_at']) {
    if (!b[f]) return fail(`Field ${f} wajib`);
  }
  if (String(b.password).length < 6) return fail('Password minimal 6 karakter');
  const expires = new Date(b.access_expires_at);
  if (isNaN(expires)) return fail('Tanggal berakhir tidak valid');
  const email = String(b.email).trim().toLowerCase();
  if (await one(env, 'SELECT id FROM users WHERE email = ?', email)) return fail('Email sudah terdaftar');

  const adsBalance = b.ads_balance ?? 85600;
  const r = await stmt(env, `
    INSERT INTO clients (brand_name, campaign_name, package_name, package_price,
      management_fee, management_fee_per_day, ads_balance, ppn_note,
      access_expires_at, campaign_status, is_active, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    b.brand_name, b.campaign_name || null,
    b.package_name || 'Starter Test 7 Hari', b.package_price ?? 150000,
    b.management_fee ?? 64400, b.management_fee_per_day ?? 9200,
    adsBalance, b.ppn_note || 'PPN 11% dihitung terpisah',
    expires.toISOString(), b.campaign_status || 'Preparing', b.notes || null,
  ).run();
  const cid = r.meta.last_row_id;
  const hash = await hashPassword(String(b.password));
  await env.DB.batch([
    stmt(env, "INSERT INTO users (email, password_hash, role, client_id) VALUES (?, ?, 'client', ?)", email, hash, cid),
    stmt(env, "INSERT INTO balance_transactions (client_id, type, amount, description) VALUES (?, 'topup', ?, 'Saldo awal')", cid, adsBalance),
  ]);
  return json({ ok: true, clientId: cid });
}

async function adminPatchClient(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const { request, env, params } = ctx;
  const id = Number(params.id);
  const b = await readBody(request);
  if (!(await one(env, 'SELECT id FROM clients WHERE id = ?', id))) return fail('Not found', 404);

  const fields = ['brand_name', 'campaign_name', 'package_name', 'package_price',
    'management_fee', 'management_fee_per_day', 'ppn_note',
    'access_expires_at', 'campaign_status', 'notes', 'is_active'];
  const sets = [], vals = [];
  for (const f of fields) if (b[f] !== undefined) { sets.push(`${f} = ?`); vals.push(bool(b[f])); }

  const batch = [];
  if (sets.length) {
    batch.push(stmt(env, `UPDATE clients SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, ...vals, id));
  }
  if (b.balance_delta) {
    const delta = Number(b.balance_delta);
    batch.push(stmt(env, 'UPDATE clients SET ads_balance = ads_balance + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', delta, id));
    batch.push(stmt(env, 'INSERT INTO balance_transactions (client_id, type, amount, description) VALUES (?, ?, ?, ?)',
      id, delta > 0 ? 'topup' : 'spend', Math.abs(delta),
      b.balance_description || (delta > 0 ? 'Top-up' : 'Pemakaian')));
  }
  if (b.new_password) {
    batch.push(stmt(env, "UPDATE users SET password_hash = ? WHERE client_id = ? AND role = 'client'",
      await hashPassword(String(b.new_password)), id));
  }
  if (b.user_active !== undefined) {
    batch.push(stmt(env, "UPDATE users SET is_active = ? WHERE client_id = ? AND role = 'client'", b.user_active ? 1 : 0, id));
  }
  if (batch.length) await env.DB.batch(batch);
  return json({ ok: true });
}

async function adminGetAnalytics(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const analytics = await many(ctx.env,
    'SELECT * FROM daily_analytics WHERE client_id = ? ORDER BY date DESC LIMIT 60', Number(ctx.params.id));
  return json({ analytics });
}

async function adminPostAnalytics(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const { request, env, params } = ctx;
  const b = await readBody(request);
  if (!b.date) return fail('Tanggal wajib');
  await stmt(env, `
    INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(client_id, date) DO UPDATE SET
      wa_chats = excluded.wa_chats, daily_spend = excluded.daily_spend,
      ctr = excluded.ctr, cpl = excluded.cpl`,
    Number(params.id), b.date, Number(b.wa_chats) || 0, Number(b.daily_spend) || 0,
    Number(b.ctr) || 0, Number(b.cpl) || 0,
  ).run();
  return json({ ok: true });
}

async function adminRequests(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const requests = await many(ctx.env, `
    SELECT r.*, c.brand_name FROM extension_requests r
    JOIN clients c ON c.id = r.client_id
    ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC`);
  return json({ requests });
}

async function adminReviewRequest(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const { request, env, params } = ctx;
  const id = Number(params.id);
  const b = await readBody(request);
  const r = await one(env, 'SELECT * FROM extension_requests WHERE id = ?', id);
  if (!r) return fail('Not found', 404);
  if (r.status !== 'pending') return fail('Sudah diproses');

  const batch = [];
  if (b.action === 'approve') {
    if (r.package_type.startsWith('extend_')) {
      const client = await one(env, 'SELECT access_expires_at FROM clients WHERE id = ?', r.client_id);
      const days = Number(r.package_type.split('_')[1]) || 7;
      const cur = new Date(client.access_expires_at);
      const base = cur > new Date() ? cur : new Date();
      base.setUTCDate(base.getUTCDate() + days);
      batch.push(stmt(env, 'UPDATE clients SET access_expires_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        base.toISOString(), r.client_id));
    }
    if (r.topup_amount > 0) {
      batch.push(stmt(env, 'UPDATE clients SET ads_balance = ads_balance + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        r.topup_amount, r.client_id));
      batch.push(stmt(env, 'INSERT INTO balance_transactions (client_id, type, amount, description) VALUES (?, ?, ?, ?)',
        r.client_id, 'topup', r.topup_amount, 'Top-up dari request #' + id));
    }
    batch.push(stmt(env, "UPDATE extension_requests SET status = 'approved', admin_notes = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?",
      b.admin_notes || null, id));
  } else {
    batch.push(stmt(env, "UPDATE extension_requests SET status = 'rejected', admin_notes = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?",
      b.admin_notes || null, id));
  }
  await env.DB.batch(batch);
  return json({ ok: true });
}

async function adminTopup(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const { request, env, params } = ctx;
  const id = Number(params.id);
  const amount = Number((await readBody(request))?.amount || 0);
  if (!Number.isInteger(id) || id <= 0) return fail('ID klien tidak valid');
  if (!Number.isFinite(amount) || amount <= 0) return fail('Nominal top-up harus lebih dari 0');
  if (!(await one(env, 'SELECT id FROM clients WHERE id = ?', id))) return fail('Klien tidak ditemukan', 404);
  await env.DB.batch([
    stmt(env, 'UPDATE clients SET ads_balance = COALESCE(ads_balance, 0) + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', amount, id),
    stmt(env, "INSERT INTO balance_transactions (client_id, type, amount, description) VALUES (?, 'topup', ?, 'Top-up dari admin')", id, amount),
  ]);
  return json({ ok: true, added: amount });
}

async function adminExtend(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const { request, env, params } = ctx;
  const id = Number(params.id);
  const days = Number((await readBody(request))?.days || 0);
  if (!Number.isInteger(id) || id <= 0 || ![7, 14, 30].includes(days)) return fail('Parameter durasi tidak valid');
  const c = await one(env, 'SELECT access_expires_at FROM clients WHERE id = ?', id);
  if (!c) return fail('Klien tidak ditemukan', 404);
  const now = new Date();
  const cur = new Date(c.access_expires_at);
  const base = cur > now ? cur : now;
  base.setUTCDate(base.getUTCDate() + days);
  await stmt(env, "UPDATE clients SET access_expires_at = ?, campaign_status = 'Active', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    base.toISOString(), id).run();
  return json({ ok: true, extended_days: days, access_expires_at: base.toISOString() });
}

async function adminResetPassword(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const { request, env, params } = ctx;
  const id = Number(params.id);
  const password = String((await readBody(request))?.password || '');
  if (!Number.isInteger(id) || id <= 0) return fail('ID klien tidak valid');
  if (password.length < 6) return fail('Password minimal 6 karakter');
  const r = await stmt(env, "UPDATE users SET password_hash = ? WHERE client_id = ? AND role = 'client'",
    await hashPassword(password), id).run();
  if (!r.meta.changes) return fail('Akun klien tidak ditemukan', 404);
  return json({ ok: true });
}

async function adminStatus(ctx) {
  const { res } = await requireRole(ctx, 'admin'); if (res) return res;
  const { request, env, params } = ctx;
  const id = Number(params.id);
  const status = String((await readBody(request))?.campaign_status || '');
  if (!Number.isInteger(id) || id <= 0 || !['Preparing', 'Active', 'Paused', 'Expired'].includes(status)) {
    return fail('Status tidak valid');
  }
  const r = await stmt(env, 'UPDATE clients SET campaign_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', status, id).run();
  if (!r.meta.changes) return fail('Klien tidak ditemukan', 404);
  return json({ ok: true, campaign_status: status });
}

// ---------- Klien ----------
async function clientDashboard(ctx) {
  const { s, res } = await requireRole(ctx, 'client'); if (res) return res;
  const { env } = ctx;
  const client = await one(env, 'SELECT * FROM clients WHERE id = ?', s.clientId);
  if (!client) return fail('Not found', 404);
  const analytics = await many(env, 'SELECT * FROM daily_analytics WHERE client_id = ? ORDER BY date ASC LIMIT 60', s.clientId);
  const requests = await many(env, 'SELECT * FROM extension_requests WHERE client_id = ? ORDER BY created_at DESC LIMIT 10', s.clientId);
  const totalSpend = analytics.reduce((a, r) => a + (r.daily_spend || 0), 0);
  const totalChats = analytics.reduce((a, r) => a + (r.wa_chats || 0), 0);
  const costPerChat = totalChats > 0 ? Math.round(totalSpend / totalChats) : 0;
  const daysLeft = Math.ceil((new Date(client.access_expires_at) - Date.now()) / DAY);
  return json({ client, analytics, totals: { totalSpend, totalChats, costPerChat, daysLeft }, requests });
}

async function clientExtensionRequest(ctx) {
  const { s, res } = await requireRole(ctx, 'client'); if (res) return res;
  const b = await readBody(ctx.request);
  const packagePrice = Number(b.package_price) || 0;
  const topupAmount = Number(b.topup_amount) || 0;
  const total = packagePrice + topupAmount;
  if (!b.package_type || total <= 0) return fail('Data tidak valid');
  await stmt(ctx.env, `INSERT INTO extension_requests
      (client_id, package_type, package_price, topup_amount, total_amount, transfer_proof, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    s.clientId, b.package_type, packagePrice, topupAmount, total, b.transfer_proof || null).run();
  return json({ ok: true });
}

async function clientProfile(ctx) {
  const { s, res } = await requireRole(ctx, 'client'); if (res) return res;
  const { env } = ctx;
  const client = await one(env, 'SELECT * FROM clients WHERE id = ?', s.clientId);
  const user = await one(env, 'SELECT email, created_at FROM users WHERE id = ?', s.userId);
  if (!client || !user) return fail('Profil tidak ditemukan', 404);
  return json({
    client, email: user.email, member_since: user.created_at,
    wa_number: env.WA_NUMBER || '6281234567890', brand: BRAND,
  });
}

async function clientChangePassword(ctx) {
  const { s, res } = await requireRole(ctx, 'client'); if (res) return res;
  const { request, env } = ctx;
  const b = await readBody(request);
  if (!b.current_password || !b.new_password) return fail('Semua field wajib diisi');
  if (String(b.new_password).length < 6) return fail('Password baru minimal 6 karakter');
  const user = await one(env, 'SELECT * FROM users WHERE id = ?', s.userId);
  if (!user || !(await verifyPassword(String(b.current_password), user.password_hash))) {
    return fail('Password saat ini salah');
  }
  await stmt(env, 'UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(String(b.new_password)), user.id).run();
  return json({ ok: true });
}

// ---------- Laporan mingguan & bulanan ----------
const ymd = (d) => d.toISOString().slice(0, 10);
const shiftDays = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; };

async function buildReport(env, clientId, period) {
  const cfg = PERIODS[period];
  const client = await one(env, 'SELECT * FROM clients WHERE id = ?', clientId);
  const latest = (await one(env, 'SELECT MAX(date) AS m FROM daily_analytics WHERE client_id = ?', clientId)).m;
  const end = latest ? new Date(latest + 'T00:00:00Z') : new Date(ymd(new Date()) + 'T00:00:00Z');
  const start = shiftDays(end, -(cfg.days - 1));
  const prevEnd = shiftDays(start, -1);
  const prevStart = shiftDays(prevEnd, -(cfg.days - 1));
  const range = (a, b) => many(env,
    'SELECT date, wa_chats, daily_spend, cpl FROM daily_analytics WHERE client_id = ? AND date >= ? AND date <= ? ORDER BY date ASC',
    clientId, ymd(a), ymd(b));
  const [rows, prevRows] = await Promise.all([range(start, end), range(prevStart, prevEnd)]);

  const sum = (arr, k) => arr.reduce((t, r) => t + (r[k] || 0), 0);
  const totalSpend = sum(rows, 'daily_spend');
  const totalChats = sum(rows, 'wa_chats');
  const prevSpend = sum(prevRows, 'daily_spend');
  const prevChats = sum(prevRows, 'wa_chats');
  const cpc = totalChats ? Math.round(totalSpend / totalChats) : 0;
  const prevCpc = prevChats ? Math.round(prevSpend / prevChats) : 0;
  const pct = (cur, prev) => (prev ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);

  return {
    period,
    label: cfg.label,
    brand_name: client?.brand_name || '-',
    campaign_name: client?.campaign_name || '',
    package_name: client?.package_name || '',
    range: { start: ymd(start), end: ymd(end) },
    totals: { totalSpend, totalChats, costPerChat: cpc, activeDays: rows.length },
    change: { spend: pct(totalSpend, prevSpend), chats: pct(totalChats, prevChats), costPerChat: pct(cpc, prevCpc) },
    rows,
    generated_at: new Date().toISOString(),
  };
}

async function clientReport(ctx) {
  const { s, res } = await requireRole(ctx, 'client'); if (res) return res;
  if (!PERIODS[ctx.params.period]) return fail('Periode tidak dikenal', 404);
  return json(await buildReport(ctx.env, s.clientId, ctx.params.period));
}

async function clientReportPdf(ctx) {
  const { s, res } = await requireRole(ctx, 'client'); if (res) return res;
  const { period } = ctx.params;
  if (!PERIODS[period]) return fail('Periode tidak dikenal', 404);
  const report = await buildReport(ctx.env, s.clientId, period);
  const slug = String(report.brand_name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'klien';
  return new Response(buildReportPdf(report), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="laporan-${period}-${slug}-${report.range.end}.pdf"`,
    },
  });
}

// ---------- Router ----------
const ROUTES = [
  ['POST', '/api/auth/login', login],
  ['POST', '/api/auth/logout', logout],
  ['GET', '/api/auth/me', me],
  ['GET', '/api/config', config],
  ['GET', '/api/admin/overview', adminOverview],
  ['GET', '/api/admin/clients', adminClients],
  ['POST', '/api/admin/clients', adminCreateClient],
  ['PATCH', '/api/admin/clients/:id', adminPatchClient],
  ['GET', '/api/admin/clients/:id/analytics', adminGetAnalytics],
  ['POST', '/api/admin/clients/:id/analytics', adminPostAnalytics],
  ['GET', '/api/admin/extension-requests', adminRequests],
  ['PATCH', '/api/admin/extension-requests/:id', adminReviewRequest],
  ['POST', '/api/admin/clients/:id/topup', adminTopup],
  ['POST', '/api/admin/clients/:id/extend', adminExtend],
  ['POST', '/api/admin/clients/:id/reset-password', adminResetPassword],
  ['PATCH', '/api/admin/clients/:id/status', adminStatus],
  ['GET', '/api/client/dashboard', clientDashboard],
  ['POST', '/api/client/extension-request', clientExtensionRequest],
  ['GET', '/api/client/profile', clientProfile],
  ['POST', '/api/client/change-password', clientChangePassword],
  ['GET', '/api/client/reports/:period', clientReport],
  ['GET', '/api/client/reports/:period/pdf', clientReportPdf],
];

function matchRoute(method, pathname) {
  for (const [m, pattern, handler] of ROUTES) {
    if (m !== method) continue;
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    const hit = pathname.match(re);
    if (hit) {
      const params = {};
      keys.forEach((k, i) => { params[k] = decodeURIComponent(hit[i + 1]); });
      return { handler, params };
    }
  }
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) {
        const hit = matchRoute(request.method, url.pathname);
        if (!hit) return fail('Endpoint tidak ditemukan', 404);
        return await hit.handler({ request, env, url, params: hit.params });
      }
      if (url.pathname === '/') {
        const s = await getSession(request, env);
        const to = !s ? '/login.html' : s.role === 'admin' ? '/admin.html' : '/dashboard.html';
        return Response.redirect(new URL(to, url), 302);
      }
      // Halaman HTML, CSS, dan aset lain dari folder public
      return env.ASSETS.fetch(request);
    } catch (e) {
      console.error(e);
      return fail('Terjadi kesalahan di server', 500);
    }
  },
};
