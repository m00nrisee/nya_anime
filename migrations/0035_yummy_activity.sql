-- Активность, перенесённая из Yummy Anime по нику: серии и время по дням (до 180 дней).
-- Только новая таблица, существующие данные не меняются. Откат: DROP TABLE yummy_activity;
CREATE TABLE IF NOT EXISTS yummy_activity (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  n INTEGER NOT NULL,
  sec INTEGER NOT NULL,
  imported_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);
