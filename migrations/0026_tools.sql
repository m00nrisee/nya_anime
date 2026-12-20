-- F-X: модерация, состояние сервиса, отправка списка в Shikimori.
-- Только новые таблицы и столбцы: старые данные не меняются.

-- Временная блокировка публикаций (комментарии, сообщения, новости, клубы). Трекер остаётся доступен.
ALTER TABLE users ADD COLUMN banned_until INTEGER;
ALTER TABLE users ADD COLUMN ban_reason TEXT;

-- Отправлять изменения списка в Shikimori (по желанию пользователя, выключено по умолчанию)
ALTER TABLE shiki_links ADD COLUMN push INTEGER NOT NULL DEFAULT 0;
CREATE TABLE shiki_push (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  at INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, anime_id)
);

-- Фильтр слов для публикаций
CREATE TABLE stop_words (
  word TEXT PRIMARY KEY,
  added_by INTEGER,
  created_at INTEGER NOT NULL
);

-- Журнал действий модерации
CREATE TABLE mod_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER,
  action TEXT NOT NULL,
  target TEXT,
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX mod_log_time ON mod_log(created_at);

-- Ошибки в браузере: без id пользователя и без адреса, одинаковые склеиваются по хешу
CREATE TABLE client_errors (
  hash TEXT PRIMARY KEY,
  message TEXT NOT NULL,
  stack TEXT,
  path TEXT,
  ua TEXT,
  count INTEGER NOT NULL DEFAULT 1,
  first_at INTEGER NOT NULL,
  last_at INTEGER NOT NULL
);
CREATE INDEX client_errors_last ON client_errors(last_at);

-- Отметки фоновых задач для страницы состояния
CREATE TABLE status_marks (
  key TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  note TEXT
);
