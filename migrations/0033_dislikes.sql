-- Дизлайки: у публикаций пользователей и у комментариев. Только добавление таблиц и счётчиков, данные не меняются.
-- Лайк и дизлайк одного человека взаимоисключающие: API снимает одно, ставя другое.
CREATE TABLE post_dislikes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX idx_post_dislikes_user ON post_dislikes(user_id);
ALTER TABLE posts ADD COLUMN dislikes INTEGER NOT NULL DEFAULT 0;

CREATE TABLE comment_dislikes (
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX idx_comment_dislikes_user ON comment_dislikes(user_id);
ALTER TABLE comments ADD COLUMN dislikes INTEGER NOT NULL DEFAULT 0;
