-- Советы друзей: «посмотри вот это». Только новая таблица.
CREATE TABLE friend_recs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  anime_url TEXT NOT NULL,
  title TEXT NOT NULL,
  poster TEXT,
  note TEXT,
  state TEXT NOT NULL DEFAULT 'new' CHECK(state IN ('new', 'planned', 'dismissed')),
  created_at INTEGER NOT NULL,
  UNIQUE (from_id, to_id, anime_id)
);
CREATE INDEX friend_recs_to ON friend_recs(to_id, state, created_at);
