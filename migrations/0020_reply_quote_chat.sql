-- V7: ответ на ответ хранит id комментария, на который отвечают (для цитаты в ветке).
ALTER TABLE comments ADD COLUMN reply_cid INTEGER;

-- Общий чат сообщества (один на весь сайт).
CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  reply_id INTEGER,
  state TEXT NOT NULL DEFAULT 'visible',
  created_at INTEGER NOT NULL
);
CREATE INDEX chat_messages_created ON chat_messages(created_at);
