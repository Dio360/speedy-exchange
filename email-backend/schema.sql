-- Run once in the speedyexchange-security D1 Console.
CREATE TABLE IF NOT EXISTS email_challenges (
  uid TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  bank_account_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  delivered INTEGER NOT NULL DEFAULT 0,
  verified_at INTEGER
);
CREATE TABLE IF NOT EXISTS email_daily_limits (
  scope TEXT NOT NULL,
  day TEXT NOT NULL,
  sends INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, day)
);
