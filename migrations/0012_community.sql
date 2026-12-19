-- Сообщество: комментарии к тайтлам, личные сообщения, уведомления и расширенный профиль.
-- Только новые таблицы и столбцы; существующие строки не меняются. Номера 0010–0011 заняты треком плеера.

-- Профиль: «о себе», аватар (постер тайтла с static.yani.tv), открытые списки, кто может писать в личку.
ALTER TABLE social_profiles ADD COLUMN bio TEXT NOT NULL DEFAULT '';
ALTER TABLE social_profiles ADD COLUMN avatar TEXT;
ALTER TABLE social_profiles ADD COLUMN show_lists INTEGER NOT NULL DEFAULT 0 CHECK(show_lists IN (0,1));
ALTER TABLE social_profiles ADD COLUMN dm_policy TEXT NOT NULL DEFAULT 'mutual' CHECK(dm_policy IN ('all','mutual','none'));

-- Комментарии: один уровень ответов (ответ на ответ прикрепляется к корневому комментарию, reply_to — кому отвечают).
CREATE TABLE comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  anime_id INTEGER NOT NULL,
  anime_url TEXT NOT NULL,
  anime_title TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  reply_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  spoiler INTEGER NOT NULL DEFAULT 0 CHECK(spoiler IN (0,1)),
  state TEXT NOT NULL DEFAULT 'visible' CHECK(state IN ('visible','deleted','hidden')),
  likes INTEGER NOT NULL DEFAULT 0,
  replies INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  edited_at INTEGER
);
CREATE INDEX comments_anime ON comments(anime_id, parent_id, id);
CREATE INDEX comments_parent ON comments(parent_id, id);
CREATE INDEX comments_user ON comments(user_id, id);
CREATE INDEX comments_recent ON comments(state, id);

CREATE TABLE comment_likes (
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(comment_id, user_id)
);

CREATE TABLE comment_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(reason IN ('spam','offensive','spoiler','other')),
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','dismissed','hidden')),
  created_at INTEGER NOT NULL,
  UNIQUE(comment_id, reporter_id)
);
CREATE INDEX comment_reports_open ON comment_reports(state, created_at);

-- Личные сообщения: диалог двух аккаунтов (lo < hi). *_read — последнее прочитанное, *_cleared — история скрыта до этого id.
CREATE TABLE dm_threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_lo INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_hi INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_id INTEGER NOT NULL DEFAULT 0,
  last_at INTEGER NOT NULL,
  lo_read INTEGER NOT NULL DEFAULT 0,
  hi_read INTEGER NOT NULL DEFAULT 0,
  lo_cleared INTEGER NOT NULL DEFAULT 0,
  hi_cleared INTEGER NOT NULL DEFAULT 0,
  CHECK(user_lo < user_hi),
  UNIQUE(user_lo, user_hi)
);
CREATE INDEX dm_threads_lo ON dm_threads(user_lo, last_at);
CREATE INDEX dm_threads_hi ON dm_threads(user_hi, last_at);

CREATE TABLE dm_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id INTEGER NOT NULL REFERENCES dm_threads(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1)),
  created_at INTEGER NOT NULL
);
CREATE INDEX dm_messages_thread ON dm_messages(thread_id, id);

-- Жалоба на личное сообщение хранит копию текста: модератор видит только то, что прислал пожаловавшийся.
CREATE TABLE dm_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES dm_messages(id) ON DELETE CASCADE,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','dismissed','actioned')),
  created_at INTEGER NOT NULL,
  UNIQUE(message_id, reporter_id)
);
CREATE INDEX dm_reports_open ON dm_reports(state, created_at);

-- Уведомления на сайте: ответ на комментарий, лайк, новый подписчик.
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('reply','like','follow')),
  actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comment_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0 CHECK(seen IN (0,1))
);
CREATE INDEX notifications_user ON notifications(user_id, id);
CREATE UNIQUE INDEX notifications_once ON notifications(user_id, kind, actor_id, COALESCE(comment_id, 0));
