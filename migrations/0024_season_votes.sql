-- Гид по сезону: «буду смотреть» от сообщества. Только новая таблица.
CREATE TABLE season_votes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  season TEXT NOT NULL CHECK (length(season) = 6),  -- YYYY-S, например 2027-1
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, anime_id)
);
CREATE INDEX season_votes_season ON season_votes(season, anime_id);
