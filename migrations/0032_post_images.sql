-- Обложки и картинки в публикациях. Только добавление: старые посты остаются без обложки.
-- Картинки хранятся так же, как баннеры: base64 в D1, отдаются по случайному ключу с вечным кэшем.
CREATE TABLE post_images (
  key TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER,
  mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg', 'image/png')),
  data TEXT NOT NULL,
  size INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX post_images_user ON post_images (user_id, created_at);
CREATE INDEX post_images_post ON post_images (post_id);
ALTER TABLE posts ADD COLUMN cover TEXT;
