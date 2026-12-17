-- Где остановился в серии: пишет расширение из плеера на Yummy
CREATE TABLE progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  episode INTEGER NOT NULL,
  pos INTEGER NOT NULL,            -- секунда, на которой остановился
  dur INTEGER NOT NULL,            -- длина серии, секунды
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, anime_id, episode)
);
CREATE INDEX progress_recent ON progress(user_id, updated_at);
