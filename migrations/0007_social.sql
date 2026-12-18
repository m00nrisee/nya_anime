-- Opt-in social data. Existing accounts remain private; no rows are backfilled.
CREATE TABLE social_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  show_stats INTEGER NOT NULL DEFAULT 0 CHECK(show_stats IN (0,1)),
  compare_taste INTEGER NOT NULL DEFAULT 0 CHECK(compare_taste IN (0,1)),
  moderated INTEGER NOT NULL DEFAULT 0 CHECK(moderated IN (0,1)),
  updated_at INTEGER NOT NULL
);
CREATE INDEX social_profiles_visible ON social_profiles(enabled,moderated,handle);
CREATE TABLE social_public_tops (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  top_id INTEGER NOT NULL REFERENCES tops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  items TEXT NOT NULL,
  published_at INTEGER NOT NULL,
  PRIMARY KEY(user_id,top_id)
);
CREATE TABLE social_follows (
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  CHECK(follower_id<>target_id),
  PRIMARY KEY(follower_id,target_id)
);
CREATE TABLE social_blocks (
  blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  block_key TEXT NOT NULL UNIQUE,
  handle_at_block TEXT NOT NULL,
  name_at_block TEXT NOT NULL,
  CHECK(blocker_id<>target_id),
  PRIMARY KEY(blocker_id,target_id)
);
CREATE TABLE social_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(reason IN ('spam','offensive','impersonation','other')),
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','dismissed','hidden')),
  created_at INTEGER NOT NULL,
  CHECK(reporter_id<>target_id),
  UNIQUE(reporter_id,target_id)
);
CREATE INDEX social_reports_open ON social_reports(state,created_at);
