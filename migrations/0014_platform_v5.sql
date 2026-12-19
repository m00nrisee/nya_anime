-- PLATFORM-V5: функции профиля по выбору владельца. Только новые таблицы и столбцы.
-- Существующие таблицы не перестраиваются и не удаляются; старые уведомления копируются в новую таблицу,
-- таблица notifications остаётся как есть (резерв, код её больше не читает).

-- ---------- Профиль ----------
-- Баннер профиля: как аватарка, своя картинка, ключ меняется при каждой загрузке.
CREATE TABLE banners (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg', 'image/png')),
  data TEXT NOT NULL,
  size INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
ALTER TABLE social_profiles ADD COLUMN banner TEXT;
-- Ссылки на соцсети (JSON: telegram, vk, discord, shikimori, mal) и показ статуса «на сайте».
ALTER TABLE social_profiles ADD COLUMN links TEXT NOT NULL DEFAULT '{}';
ALTER TABLE social_profiles ADD COLUMN show_online INTEGER NOT NULL DEFAULT 1 CHECK (show_online IN (0, 1));

-- Онлайн: когда последний раз был на сайте, серия дней подряд и рекорд.
ALTER TABLE users ADD COLUMN last_seen_at INTEGER;
ALTER TABLE users ADD COLUMN seen_day TEXT;
ALTER TABLE users ADD COLUMN seen_streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN seen_best INTEGER NOT NULL DEFAULT 0;
-- Настройки интерфейса (тема, цвет, фильтры, язык) и уведомлений — JSON, читается мягко.
ALTER TABLE users ADD COLUMN ui_prefs TEXT NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN notify_prefs TEXT NOT NULL DEFAULT '{}';
-- Открытые ступени достижений (JSON id → ступень), чтобы уведомлять о новых; и время последней проверки.
ALTER TABLE users ADD COLUMN ach_state TEXT;
ALTER TABLE users ADD COLUMN ach_checked_at INTEGER;

-- Избранное — отдельная отметка, не зависит от статуса.
ALTER TABLE entries ADD COLUMN favorite_at INTEGER;
-- MAL ID тайтла (он же ID на Shikimori): для экспорта в формат MyAnimeList.
ALTER TABLE entries ADD COLUMN mal_id INTEGER;
CREATE INDEX entries_favorite ON entries(user_id, favorite_at);

-- Публичные коллекции в профиле.
ALTER TABLE collections ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1));

-- Новости пользователей.
CREATE TABLE posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  anime_id INTEGER,
  anime_url TEXT,
  anime_title TEXT,
  anime_poster TEXT,
  state TEXT NOT NULL DEFAULT 'visible' CHECK (state IN ('visible', 'deleted', 'hidden')),
  likes INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  edited_at INTEGER
);
CREATE INDEX posts_recent ON posts(state, id);
CREATE INDEX posts_user ON posts(user_id, id);
CREATE TABLE post_likes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE post_reports (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'offensive', 'spoiler', 'other')),
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'resolved')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, reporter_id)
);

-- ---------- Журнал изменений списков ----------
CREATE TABLE entry_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  url TEXT,
  poster TEXT,
  action TEXT NOT NULL CHECK (action IN ('add', 'status', 'episode', 'score', 'favorite', 'remove', 'restore', 'import', 'clear')),
  before TEXT,
  after TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX entry_log_user ON entry_log(user_id, id);

-- ---------- Уведомления: одна таблица для всех типов ----------
CREATE TABLE notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  comment_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE,
  anime_id INTEGER,
  data TEXT NOT NULL DEFAULT '{}',
  dedupe TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0 CHECK (seen IN (0, 1))
);
CREATE INDEX notices_user ON notices(user_id, id);
CREATE UNIQUE INDEX notices_once ON notices(user_id, dedupe);
INSERT INTO notices (user_id, kind, actor_id, comment_id, data, dedupe, created_at, seen)
  SELECT user_id, kind, actor_id, comment_id, '{}', kind || ':' || actor_id || ':' || COALESCE(comment_id, 0), created_at, seen FROM notifications;

-- ---------- Безопасность ----------
-- Сессии: устройство и время, чтобы показывать список входов и завершать чужие.
ALTER TABLE sessions ADD COLUMN created_at INTEGER;
ALTER TABLE sessions ADD COLUMN last_seen_at INTEGER;
ALTER TABLE sessions ADD COLUMN agent TEXT;
-- Ключи доступа (WebAuthn / Passkey): открытый ключ в формате SPKI (base64url).
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  alg INTEGER NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);
CREATE INDEX passkeys_user ON passkeys(user_id);
CREATE TABLE auth_challenges (
  challenge TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('register', 'login', 'reset')),
  data TEXT,
  expires_at INTEGER NOT NULL
);
CREATE TABLE login_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method TEXT NOT NULL,
  agent TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX login_events_user ON login_events(user_id, id);

-- ---------- Оформление ----------
CREATE TABLE designs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  installs INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'visible' CHECK (state IN ('visible', 'hidden', 'deleted')),
  created_at INTEGER NOT NULL
);
CREATE INDEX designs_popular ON designs(state, installs);

-- ---------- Рекомендации ----------
-- «Не рекомендовать» (other_id = 0) и «Не похоже» (пара тайтлов).
CREATE TABLE rec_feedback (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  other_id INTEGER NOT NULL DEFAULT 0,
  title TEXT,
  poster TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, anime_id, other_id)
);
