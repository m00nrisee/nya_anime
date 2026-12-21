-- Анимированные аватарки и баннеры: разрешаем image/gif.
-- В SQLite нельзя изменить CHECK у столбца, поэтому таблицы пересоздаются с переносом всех строк.
-- Данные не меняются: те же user_id, key, mime, data, size, updated_at.

CREATE TABLE avatars_new (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg', 'image/png', 'image/gif')),
  data TEXT NOT NULL,
  size INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
INSERT INTO avatars_new (user_id, key, mime, data, size, updated_at) SELECT user_id, key, mime, data, size, updated_at FROM avatars;
DROP TABLE avatars;
ALTER TABLE avatars_new RENAME TO avatars;

CREATE TABLE banners_new (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg', 'image/png', 'image/gif')),
  data TEXT NOT NULL,
  size INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
INSERT INTO banners_new (user_id, key, mime, data, size, updated_at) SELECT user_id, key, mime, data, size, updated_at FROM banners;
DROP TABLE banners;
ALTER TABLE banners_new RENAME TO banners;
