CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','client')),
  client_id INTEGER,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_name TEXT NOT NULL,
  campaign_name TEXT,
  package_name TEXT NOT NULL DEFAULT 'Starter Test 7 Hari',
  package_price INTEGER NOT NULL DEFAULT 150000,
  management_fee INTEGER NOT NULL DEFAULT 64400,
  management_fee_per_day INTEGER NOT NULL DEFAULT 9200,
  ads_balance INTEGER NOT NULL DEFAULT 85600,
  ppn_note TEXT NOT NULL DEFAULT 'PPN 11% dihitung terpisah',
  access_expires_at TEXT NOT NULL,
  campaign_status TEXT NOT NULL DEFAULT 'Preparing'
    CHECK(campaign_status IN ('Preparing','Active','Paused','Expired')),
  is_active INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE daily_analytics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  wa_chats INTEGER NOT NULL DEFAULT 0,
  daily_spend INTEGER NOT NULL DEFAULT 0,
  ctr REAL NOT NULL DEFAULT 0,
  cpl INTEGER NOT NULL DEFAULT 0,
  UNIQUE(client_id, date)
);

CREATE TABLE balance_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK(type IN ('topup','spend','adjustment')),
  amount INTEGER NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE extension_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  package_type TEXT NOT NULL,
  package_price INTEGER NOT NULL,
  topup_amount INTEGER NOT NULL DEFAULT 0,
  total_amount INTEGER NOT NULL,
  transfer_proof TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  admin_notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
);

CREATE TABLE sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE INDEX idx_sessions_user ON sessions(user_id);

INSERT INTO clients (id, brand_name, campaign_name, access_expires_at, campaign_status)
VALUES (1, 'Kopi Kenangan Senja', 'Promo Grand Opening', '2027-01-06T00:00:00.000Z', 'Active');
INSERT INTO users (email, password_hash, role, client_id) VALUES ('admin@startuptalk.id', 'pbkdf2$25000$23ea5b3fcbac2c4217f39bcee2d7bb63$ff4a7e4f508adcc1dee3f65a8f91293ba983c99b305b119c513935d03e65789d', 'admin', NULL);
INSERT INTO users (email, password_hash, role, client_id) VALUES ('client@kopisenja.id', 'pbkdf2$25000$8c28e88233039236f3b0822dda618e16$49ea56980900f64b39864d197ee171312af998db1f13c18eeb4ba406d757489b', 'client', 1);
INSERT INTO balance_transactions (client_id, type, amount, description) VALUES (1, 'topup', 85600, 'Saldo awal');
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-11-30', 8, 15500, 1.40, 1938);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-01', 7, 18500, 1.68, 2643);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-02', 9, 19300, 1.87, 2144);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-03', 9, 17200, 1.89, 1911);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-04', 6, 13800, 1.74, 2300);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-05', 6, 14100, 1.47, 2350);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-06', 8, 15000, 1.18, 1875);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-07', 9, 15600, 0.96, 1733);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-08', 8, 18600, 0.90, 2325);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-09', 8, 19300, 1.01, 2413);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-10', 9, 17100, 1.26, 1900);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-11', 7, 13700, 1.56, 1957);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-12', 5, 14000, 1.80, 2800);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-13', 7, 15100, 1.90, 2157);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-14', 10, 15600, 1.83, 1560);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-15', 8, 18600, 1.61, 2325);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-16', 7, 19200, 1.31, 2743);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-17', 8, 17000, 1.05, 2125);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-18', 8, 13700, 0.91, 1713);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-19', 6, 14000, 0.94, 2333);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-20', 6, 15100, 1.13, 2517);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-21', 10, 15700, 1.42, 1570);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-22', 10, 18700, 1.70, 1870);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-23', 7, 19200, 1.87, 2743);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-24', 7, 17000, 1.88, 2429);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-25', 9, 13600, 1.73, 1511);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-26', 6, 14000, 1.45, 2333);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-27', 6, 15200, 1.16, 2533);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-28', 9, 15800, 0.96, 1756);
INSERT INTO daily_analytics (client_id, date, wa_chats, daily_spend, ctr, cpl) VALUES (1, '2026-12-29', 11, 18700, 0.90, 1700);
