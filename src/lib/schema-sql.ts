/** Şema, fonksiyon paketine gömülür (Vercel'de migrations/ klasörü olmayabilir). */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS days (
  day_id TEXT PRIMARY KEY,
  pack_no INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'live',
  finalized_at TEXT,
  total_players INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY,
  day_id TEXT NOT NULL REFERENCES days(day_id),
  sort_order INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  hint TEXT,
  verify_note TEXT,
  UNIQUE(day_id, sort_order)
);

CREATE TABLE IF NOT EXISTS canonical_answers (
  id INTEGER PRIMARY KEY,
  question_id INTEGER NOT NULL REFERENCES questions(id),
  text TEXT NOT NULL,
  seed_weight REAL NOT NULL DEFAULT 1,
  live_count INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'seed',
  unsure INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_canon_q ON canonical_answers(question_id);

CREATE TABLE IF NOT EXISTS answer_aliases (
  question_id INTEGER NOT NULL,
  alias_key TEXT NOT NULL,
  canonical_id INTEGER NOT NULL REFERENCES canonical_answers(id),
  created_by TEXT NOT NULL DEFAULT 'seed',
  PRIMARY KEY (question_id, alias_key)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  day_id TEXT NOT NULL,
  player_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  total_score INTEGER,
  UNIQUE(day_id, player_hash)
);
CREATE INDEX IF NOT EXISTS idx_sessions_ip ON sessions(day_id, ip_hash);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  question_id INTEGER NOT NULL REFERENCES questions(id),
  raw_text TEXT NOT NULL,
  match_key TEXT NOT NULL,
  canonical_id INTEGER,
  verdict TEXT NOT NULL,
  live_points INTEGER,
  live_rarity REAL,
  final_points INTEGER,
  final_rarity REAL,
  answered_ms INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(session_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_sub_q ON submissions(question_id, verdict);

CREATE TABLE IF NOT EXISTS pending_reviews (
  question_id INTEGER NOT NULL,
  match_key TEXT NOT NULL,
  sample_text TEXT NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'queued',
  resolved_canonical_id INTEGER,
  created_at TEXT NOT NULL,
  PRIMARY KEY (question_id, match_key)
);

CREATE TABLE IF NOT EXISTS rate_buckets (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_reset ON rate_buckets(reset_at);
`.trim();
