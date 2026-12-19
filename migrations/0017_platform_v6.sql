-- PLATFORM-V6: виды публикаций (официальные новости модерации, рецензии и статьи фанатов).
-- Только добавление колонок и индексов: существующие записи остаются новостями пользователей.
ALTER TABLE posts ADD COLUMN kind TEXT NOT NULL DEFAULT 'news';
ALTER TABLE posts ADD COLUMN score INTEGER;
ALTER TABLE posts ADD COLUMN tag TEXT;
ALTER TABLE posts ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
CREATE INDEX posts_kind ON posts(kind, state, id);
CREATE INDEX posts_anime ON posts(anime_id, kind, state, id);
