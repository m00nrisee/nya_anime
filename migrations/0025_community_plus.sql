-- Пакет «Сообщество+»: таймкоды, моменты серий, совместный просмотр, клубы, опросы, челленджи, тир-листы.
-- Только новые таблицы и один новый столбец: существующие данные не меняются.

-- Комментарий с таймкодом серии (секунды от начала серии)
ALTER TABLE comments ADD COLUMN timecode INTEGER;

-- Реакции зрителей к моменту серии (секунды округляются до 10)
CREATE TABLE episode_moments (
  anime_id INTEGER NOT NULL,
  episode INTEGER NOT NULL,
  sec INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (anime_id, episode, sec, user_id)
);
CREATE INDEX episode_moments_ep ON episode_moments(anime_id, episode, sec);
CREATE INDEX episode_moments_user ON episode_moments(user_id, created_at);

-- Совместный просмотр: комната с общим состоянием плеера и чатом
CREATE TABLE watch_rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anime_id INTEGER NOT NULL,
  anime_url TEXT NOT NULL,
  anime_title TEXT NOT NULL,
  anime_poster TEXT,
  episode INTEGER NOT NULL DEFAULT 1,
  playing INTEGER NOT NULL DEFAULT 0 CHECK (playing IN (0, 1)),
  position REAL NOT NULL DEFAULT 0,
  state_at INTEGER NOT NULL,       -- миллисекунды: когда хост последний раз менял состояние
  created_at INTEGER NOT NULL,
  closed_at INTEGER
);
CREATE INDEX watch_rooms_host ON watch_rooms(host_id, created_at);
CREATE TABLE watch_room_members (
  room_id INTEGER NOT NULL REFERENCES watch_rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, user_id)
);
CREATE TABLE watch_room_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES watch_rooms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX watch_room_messages_room ON watch_room_messages(room_id, id);

-- Клубы по интересам
CREATE TABLE clubs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  members INTEGER NOT NULL DEFAULT 1,
  posts INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'visible' CHECK (state IN ('visible', 'hidden')),
  created_at INTEGER NOT NULL,
  last_at INTEGER NOT NULL
);
CREATE INDEX clubs_list ON clubs(state, members, id);
CREATE TABLE club_members (
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (club_id, user_id)
);
CREATE INDEX club_members_user ON club_members(user_id);
CREATE TABLE club_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'visible' CHECK (state IN ('visible', 'deleted', 'hidden')),
  created_at INTEGER NOT NULL
);
CREATE INDEX club_posts_club ON club_posts(club_id, state, id);

-- Опросы: к новости (news) или к записи клуба (club)
CREATE TABLE polls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('news', 'club')),
  owner_id INTEGER NOT NULL,
  question TEXT NOT NULL,
  options TEXT NOT NULL,            -- JSON-массив строк, 2–8
  created_at INTEGER NOT NULL,
  UNIQUE (owner_kind, owner_id)
);
CREATE TABLE poll_votes (
  poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  option INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (poll_id, user_id)
);

-- Челленджи: полученные значки (период — месяц YYYY-MM или неделя YYYY-Www)
CREATE TABLE challenge_awards (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  period TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key, period)
);

-- Тир-листы
CREATE TABLE tierlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  data TEXT NOT NULL,               -- JSON: { tiers: [{ label, color, items: [{ id, url, title, poster }] }] }
  state TEXT NOT NULL DEFAULT 'visible' CHECK (state IN ('visible', 'hidden')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX tierlists_user ON tierlists(user_id, id);
CREATE INDEX tierlists_recent ON tierlists(state, id);
