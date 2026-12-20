-- Пакет «10 новых функций». Только добавление таблиц и столбцов; старый код новые столбцы не читает.

-- Студии и оценка сайта у записи — для аниме-паспорта и «Кто ты как зритель». Эпитафия — для кладбища дропов.
ALTER TABLE entries ADD COLUMN studios TEXT;
ALTER TABLE entries ADD COLUMN site_rating REAL;
ALTER TABLE entries ADD COLUMN epitaph TEXT;

-- Секретные достижения: что уже открыто (для уведомлений) и последнее поздравление, показанное окном.
ALTER TABLE users ADD COLUMN secret_state TEXT;
ALTER TABLE users ADD COLUMN ach_seen_id INTEGER;

-- Капсула времени: запись себе, открывается, когда тайтл отмечен «Просмотрено».
CREATE TABLE time_capsules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  episode INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  opened_at INTEGER
);
CREATE INDEX time_capsules_user ON time_capsules(user_id, anime_id);

-- Гонка по тайтлу между двумя друзьями. Прогресс — по реальному времени просмотра в плеере после старта.
CREATE TABLE title_races (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  anime_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  poster TEXT,
  episodes INTEGER NOT NULL,
  episode_sec INTEGER NOT NULL,
  a_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  b_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('pending', 'active', 'done', 'declined', 'cancelled')),
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  winner_id INTEGER,
  finished_at INTEGER
);
CREATE INDEX title_races_a ON title_races(a_id, state);
CREATE INDEX title_races_b ON title_races(b_id, state);

-- Ставка на оценку: угадай свою оценку до просмотра.
CREATE TABLE score_bets (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  guess INTEGER NOT NULL CHECK (guess BETWEEN 1 AND 10),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, anime_id)
);

-- Любимый персонаж тайтла (один на тайтл).
CREATE TABLE fav_characters (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  anime_title TEXT NOT NULL,
  anime_url TEXT NOT NULL,
  char_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  image TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, anime_id)
);
CREATE INDEX fav_characters_anime ON fav_characters(anime_id, char_id);

-- Персонаж недели: один голос в неделю.
CREATE TABLE char_week_votes (
  week INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  anime_title TEXT NOT NULL,
  anime_url TEXT NOT NULL,
  char_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  image TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (week, user_id)
);
CREATE INDEX char_week_votes_week ON char_week_votes(week, char_id);
