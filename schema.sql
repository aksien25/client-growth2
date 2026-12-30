-- Skema Growth Desk untuk Cloudflare D1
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
