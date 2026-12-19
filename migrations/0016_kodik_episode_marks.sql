-- Per-episode manual selection; actual watching history remains intact.
CREATE TABLE kodik_episode_marks (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 anime_id INTEGER NOT NULL,
 episode INTEGER NOT NULL CHECK(episode>0),
 watched INTEGER NOT NULL CHECK(watched IN (0,1)),
 PRIMARY KEY(user_id,anime_id,episode)
);
