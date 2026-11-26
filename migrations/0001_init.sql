-- Kimse Söylemedi — D1 (SQLite) şeması
CREATE TABLE days (
  day_id TEXT PRIMARY KEY,               -- YYYY-MM-DD (Europe/Istanbul)
  pack_no INTEGER NOT NULL,              -- "Kimse Söylemedi #n"
  status TEXT NOT NULL DEFAULT 'live',   -- live | finalized
  finalized_at TEXT,
  total_players INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT                      -- kapanışta üretilen "Dünün Cevapları" özeti
);

CREATE TABLE questions (
  id INTEGER PRIMARY KEY,
  day_id TEXT NOT NULL REFERENCES days(day_id),
  sort_order INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  hint TEXT,
  verify_note TEXT,                      -- editör notu (doğrulama gerekenler)
  UNIQUE(day_id, sort_order)
);

CREATE TABLE canonical_answers (
  id INTEGER PRIMARY KEY,
  question_id INTEGER NOT NULL REFERENCES questions(id),
  text TEXT NOT NULL,
  seed_weight REAL NOT NULL DEFAULT 1,   -- tohum popülerlik tahmini
  live_count INTEGER NOT NULL DEFAULT 0, -- kesinleşmiş/güncel sayım
  is_public INTEGER NOT NULL DEFAULT 1,  -- "Dünün Cevapları"nda gösterilebilir mi
  source TEXT NOT NULL DEFAULT 'seed',   -- seed | crowd | admin | llm
  unsure INTEGER NOT NULL DEFAULT 0      -- editör kontrolü gerekli
);
CREATE INDEX idx_canon_q ON canonical_answers(question_id);

CREATE TABLE answer_aliases (
  question_id INTEGER NOT NULL,
  alias_key TEXT NOT NULL,               -- matchKey() ya da "~içerme"
  canonical_id INTEGER NOT NULL REFERENCES canonical_answers(id),
  created_by TEXT NOT NULL DEFAULT 'seed',
  PRIMARY KEY (question_id, alias_key)
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  day_id TEXT NOT NULL,
  player_hash TEXT NOT NULL,             -- SHA-256(oyuncu_uuid + günlük tuz)
  ip_hash TEXT NOT NULL,                 -- SHA-256(ip + günlük tuz); ham IP saklanmaz
  created_at TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  total_score INTEGER,                   -- kesin puan (kapanışta)
  UNIQUE(day_id, player_hash)
);
CREATE INDEX idx_sessions_ip ON sessions(day_id, ip_hash);

CREATE TABLE submissions (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  question_id INTEGER NOT NULL REFERENCES questions(id),
  raw_text TEXT NOT NULL,
  match_key TEXT NOT NULL,
  canonical_id INTEGER,
  verdict TEXT NOT NULL,                 -- valid | invalid | pending | timeout
  live_points INTEGER,                   -- oynarken gösterilen tahmini puan
  live_rarity REAL,
  final_points INTEGER,
  final_rarity REAL,
  answered_ms INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(session_id, question_id)
);
CREATE INDEX idx_sub_q ON submissions(question_id, verdict);

CREATE TABLE pending_reviews (
  question_id INTEGER NOT NULL,
  match_key TEXT NOT NULL,
  sample_text TEXT NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'queued', -- queued | accepted | rejected
  resolved_canonical_id INTEGER,
  created_at TEXT NOT NULL,
  PRIMARY KEY (question_id, match_key)
);
