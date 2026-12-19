-- Избранное без статуса в списке: тайтл можно отметить сердечком, не добавляя в «Смотрю»/«В планах».
-- Когда такой тайтл попадает в список, отметка переезжает в entries.favorite_at.
CREATE TABLE fav_only (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  poster TEXT,
  kind TEXT,
  year INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, anime_id)
);
CREATE INDEX fav_only_user ON fav_only(user_id, created_at);
