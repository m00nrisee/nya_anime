-- Трекер+: очередь марафона, подписка на календарь (.ics), оценки отдельных серий.
-- Миграция только создаёт новые таблицы: существующие данные не меняются.

CREATE TABLE marathon_queue (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  position INTEGER NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, anime_id)
);
CREATE INDEX marathon_queue_order ON marathon_queue(user_id, position);

-- В базе хранится только хеш ключа ссылки: саму ссылку видит лишь владелец при создании и в настройках.
CREATE TABLE calendar_feeds (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  token_hint TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_fetch_at INTEGER
);

CREATE TABLE episode_ratings (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  episode INTEGER NOT NULL CHECK (episode BETWEEN 1 AND 5000),
  score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, anime_id, episode)
);
CREATE INDEX episode_ratings_anime ON episode_ratings(anime_id, episode);
