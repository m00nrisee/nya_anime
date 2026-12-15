-- Токен расширения для браузера: панель трекера прямо на страницах Yummy Anime.
-- Храним только SHA-256 токена.
ALTER TABLE users ADD COLUMN ext_token_hash TEXT;
CREATE UNIQUE INDEX users_ext_token ON users(ext_token_hash);
