-- Independent on-site viewing time (including partial episodes), one cumulative sample per player session.
CREATE TABLE kodik_watch_time (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 session_id TEXT NOT NULL,
 anime_id INTEGER NOT NULL,
 episode INTEGER NOT NULL,
 track_id TEXT NOT NULL,
 season INTEGER NOT NULL,
 source_hash TEXT NOT NULL,
 played_seconds INTEGER NOT NULL CHECK(played_seconds>=0),
 credited_seconds INTEGER NOT NULL CHECK(credited_seconds>=played_seconds),
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,session_id)
);
CREATE INDEX kodik_watch_time_user_anime ON kodik_watch_time(user_id,anime_id);
