-- Вход на телевизоре по коду: ТВ показывает код и QR, человек подтверждает его на сайте, где уже вошёл.
-- Храним только хеши кода и секрета устройства. Откат: DROP TABLE tv_codes;
CREATE TABLE IF NOT EXISTS tv_codes (
  code_hash TEXT PRIMARY KEY,
  device_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  agent TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tv_codes_expires ON tv_codes(expires_at);
