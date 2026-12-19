-- Player-specific resume coordinates; independent of browser extension progress.
CREATE TABLE kodik_resume (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 anime_id INTEGER NOT NULL,
 episode INTEGER NOT NULL,
 track_id TEXT NOT NULL,
 season INTEGER NOT NULL,
 source_hash TEXT NOT NULL,
 checkpoint TEXT NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,anime_id,episode,track_id,season)
);
CREATE INDEX kodik_resume_recent ON kodik_resume(user_id,anime_id,updated_at);
