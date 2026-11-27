-- IP/oyuncu hız sınırı (Vercel'de Cloudflare Rate Limiting bağı yok).
CREATE TABLE IF NOT EXISTS rate_buckets (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_reset ON rate_buckets(reset_at);
