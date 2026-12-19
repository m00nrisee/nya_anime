-- Привязка Shikimori (OAuth) с автоматической синхронизацией и подтверждение почты.
-- Только новые таблицы и столбцы: старые данные не меняются.

CREATE TABLE shiki_links (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  shiki_id INTEGER NOT NULL UNIQUE,
  nickname TEXT NOT NULL,
  -- Токены хранятся зашифрованными (AES-GCM, ключ выводится из секрета приложения)
  access_enc TEXT NOT NULL,
  refresh_enc TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  auto INTEGER NOT NULL DEFAULT 1 CHECK(auto IN (0,1)),
  -- updated_at самой свежей обработанной записи Shikimori (unix)
  cursor INTEGER NOT NULL DEFAULT 0,
  last_sync_at INTEGER,
  imported INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX shiki_links_sync ON shiki_links(auto, last_sync_at);

-- Записи Shikimori, которые ещё нужно сопоставить и перенести
CREATE TABLE shiki_queue (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shiki_anime_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  episodes INTEGER NOT NULL DEFAULT 0,
  score INTEGER,
  remote_updated_at INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, shiki_anime_id)
);

-- Кэш соответствий «тайтл Shikimori → тайтл каталога» (0 — не найден)
CREATE TABLE shiki_map (
  shiki_anime_id INTEGER PRIMARY KEY,
  anime_id INTEGER NOT NULL,
  checked_at INTEGER NOT NULL
);

CREATE TABLE oauth_states (
  state TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

-- Почта: у старых аккаунтов пусто, вход работает как раньше
ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN email_verified_at INTEGER;
-- 1 — новая регистрация ждёт подтверждения почты, войти нельзя
ALTER TABLE users ADD COLUMN email_pending INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX users_email ON users(email) WHERE email IS NOT NULL;

-- Одноразовые ссылки из писем: хранится только хеш
CREATE TABLE email_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('verify','reset','change')),
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX email_tokens_user ON email_tokens(user_id, kind);
