-- Cloudflare D1 schema. Idempotent: safe to run more than once.
-- Run it in: Cloudflare dashboard -> Storage & Databases -> D1 -> your DB -> Console.

CREATE TABLE IF NOT EXISTS users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  google_sub      TEXT NOT NULL UNIQUE,
  email           TEXT NOT NULL,
  name            TEXT NOT NULL DEFAULT '',
  picture         TEXT NOT NULL DEFAULT '',
  session_version INTEGER NOT NULL DEFAULT 1,   -- bump to revoke every issued session token
  banned          INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL,             -- epoch seconds
  last_login      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS favorites (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, song_id)
);
CREATE INDEX IF NOT EXISTS idx_fav_song ON favorites(song_id);

CREATE TABLE IF NOT EXISTS playlists (
  id         TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pl_user ON playlists(user_id);

CREATE TABLE IF NOT EXISTS playlist_items (
  playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  song_id     TEXT NOT NULL,
  pos         INTEGER NOT NULL,
  PRIMARY KEY (playlist_id, song_id)
);
CREATE INDEX IF NOT EXISTS idx_pli_pos ON playlist_items(playlist_id, pos);

CREATE TABLE IF NOT EXISTS history (           -- capped to ~200 rows per user by the Worker
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id   TEXT NOT NULL,
  played_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hist_user ON history(user_id, id);

CREATE TABLE IF NOT EXISTS suggestions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  youtube_id  TEXT NOT NULL,
  title       TEXT NOT NULL DEFAULT '',
  artist      TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at  INTEGER NOT NULL,
  reviewed_by TEXT,
  reviewed_at INTEGER,
  review_note TEXT,
  song_id     TEXT                              -- catalog id created on approval
);
CREATE INDEX IF NOT EXISTS idx_sug_status ON suggestions(status, id);

CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  song_id     TEXT NOT NULL,
  youtube_id  TEXT NOT NULL DEFAULT '',
  reason      TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  created_at  INTEGER NOT NULL,
  reviewed_by TEXT,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_rep_status ON reports(status, id);

-- Overlay on top of the static data/catalog.json.
-- entity: song|artist|album|playlist|category. json = the full object (shallow-merged over the static one).
-- deleted=1 is a tombstone that removes the item from the site.
CREATE TABLE IF NOT EXISTS catalog_overrides (
  entity     TEXT NOT NULL CHECK (entity IN ('song','artist','album','playlist','category')),
  id         TEXT NOT NULL,
  json       TEXT NOT NULL DEFAULT '{}',
  deleted    INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (entity, id)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  ts        INTEGER NOT NULL,
  actor     TEXT NOT NULL,
  action    TEXT NOT NULL,
  entity    TEXT NOT NULL DEFAULT '',
  entity_id TEXT NOT NULL DEFAULT '',
  detail    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS rate_limits (
  k   TEXT NOT NULL,
  w   INTEGER NOT NULL,
  n   INTEGER NOT NULL,
  exp INTEGER NOT NULL,
  PRIMARY KEY (k, w)
);
