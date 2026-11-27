// Kart/Redis gerektirmeyen hız sınırı: libSQL tablosunda pencereli sayaç.
// Dakikada 60 istek / anahtar (varsayılan). Sunucular arası paylaşılır (bellek içi yedek değil).
import type { Database } from "./db";

export const DEFAULT_LIMIT = 60;
export const WINDOW_MS = 60_000;

export async function rateLimited(db: Database, key: string, limit = DEFAULT_LIMIT, now = Date.now()): Promise<boolean> {
  const resetAt = now + WINDOW_MS;
  const row = await db.prepare(
    `INSERT INTO rate_buckets (key, count, reset_at)
     VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN rate_buckets.reset_at <= ? THEN 1 ELSE rate_buckets.count + 1 END,
       reset_at = CASE WHEN rate_buckets.reset_at <= ? THEN excluded.reset_at ELSE rate_buckets.reset_at END
     RETURNING count, reset_at`,
  ).bind(key, resetAt, now, now).first<{ count: number; reset_at: number }>();
  return (row?.count ?? 1) > limit;
}
