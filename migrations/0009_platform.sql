-- BACKEND-002..005. Только добавления: существующие таблицы и данные не меняются.

-- BACKEND-002: явно пропущенный известный филлер считается просмотренным и показывается отдельно.
ALTER TABLE watch_log ADD COLUMN filler_skipped INTEGER NOT NULL DEFAULT 0;
CREATE INDEX watch_log_user_anime ON watch_log(user_id, anime_id, episode);

-- BACKEND-003: приватные пользовательские коллекции.
CREATE TABLE collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,            -- название в нижнем регистре (нормализуется в коде, включая кириллицу)
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (user_id, name_key)
);
CREATE INDEX collections_user ON collections(user_id, updated_at);
CREATE TABLE collection_items (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  position INTEGER NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  poster TEXT,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (collection_id, anime_id)
);
CREATE INDEX collection_items_order ON collection_items(collection_id, position);

-- BACKEND-005: настройки и очередь уведомлений о сериях.
ALTER TABLE users ADD COLUMN notify_mode TEXT NOT NULL DEFAULT 'instant';   -- instant | daily
ALTER TABLE users ADD COLUMN notify_hour INTEGER NOT NULL DEFAULT 20;       -- час сводки по Ташкенту
ALTER TABLE users ADD COLUMN notify_digest_day TEXT;                        -- день последней сводки
CREATE TABLE notify_queue (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  episode INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending',   -- pending | sent | skipped | failed
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER NOT NULL,
  error_code INTEGER,                      -- только код ошибки Telegram/сети, без текста
  created_at INTEGER NOT NULL,
  done_at INTEGER,
  PRIMARY KEY (user_id, anime_id, episode)
);
CREATE INDEX notify_queue_due ON notify_queue(state, next_at);
