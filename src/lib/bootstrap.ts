// Boş (yeni) veritabanına şema + soru havuzu. Tarihler İstanbul'daki "bugün"den başlar.
// İdempotent: days tablosunda kayıt varsa yeniden tohumlamaz (demo/test verisi eklemez).
// @ts-expect-error JS soru havuzu (content/questions.mjs)
import { DAYS } from "../../content/questions.mjs";
import type { Database, PreparedStatement } from "./db";
import { matchKey } from "./normalize";
import { SCHEMA_SQL } from "./schema-sql";
import { addDays, istanbulDayId } from "./time";

export type BootstrapResult = {
  ok: true;
  alreadySeeded: boolean;
  schemaApplied: boolean;
  days: number;
  questions: number;
  start: string | null;
  end: string | null;
};

type DayItem = { q: string; hint?: string; note?: string; a: string[] };

function parseEntry(entry: string) {
  const [body, w] = entry.split("=");
  const weight = w === undefined ? 2 : Number(w);
  const parts = body.split("|").map((x) => x.trim()).filter(Boolean);
  let text = parts[0] ?? "";
  const unsure = text.endsWith("?");
  if (unsure) text = text.slice(0, -1).trim();
  const aliases = [text, ...parts.slice(1)].map((a) => (a.startsWith("~") ? "~" + matchKey(a.slice(1)) : matchKey(a)));
  return { text, weight, unsure, aliases };
}

async function tableExists(db: Database, name: string): Promise<boolean> {
  const row = await db.prepare(
    "SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name=? LIMIT 1",
  ).bind(name).first<{ ok: number }>();
  return Boolean(row);
}

async function dayCount(db: Database): Promise<number> {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM days").first<{ n: number }>();
  return Number(row?.n ?? 0);
}

async function flush(db: Database, stmts: PreparedStatement[]) {
  const CHUNK = 200;
  for (let i = 0; i < stmts.length; i += CHUNK) {
    await db.batch(stmts.slice(i, i + CHUNK));
  }
  stmts.length = 0;
}

async function seedFromToday(db: Database, today: string): Promise<Omit<BootstrapResult, "ok" | "alreadySeeded" | "schemaApplied">> {
  const start = today;
  const stmts: PreparedStatement[] = [];
  let qid = 0;
  let cid = 0;
  let questions = 0;
  const days = (DAYS as DayItem[][]).length;
  const end = addDays(start, days - 1);

  for (let i = 0; i < days; i++) {
    const dayId = addDays(start, i);
    const pack = (DAYS as DayItem[][])[i]!;
    stmts.push(db.prepare("INSERT OR IGNORE INTO days (day_id, pack_no, status) VALUES (?, ?, 'live')").bind(dayId, i + 1));
    for (let j = 0; j < pack.length; j++) {
      const item = pack[j]!;
      qid++;
      questions++;
      stmts.push(db.prepare(
        "INSERT OR IGNORE INTO questions (id, day_id, sort_order, prompt, hint, verify_note) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(qid, dayId, j + 1, item.q, item.hint ?? null, item.note ?? null));
      const seen = new Set<string>();
      for (const entry of item.a) {
        const e = parseEntry(entry);
        if (e.weight === 0) {
          const k = e.aliases[0];
          if (k && !seen.has(k)) {
            seen.add(k);
            stmts.push(db.prepare(
              "INSERT OR IGNORE INTO pending_reviews (question_id, match_key, sample_text, hit_count, status, created_at) VALUES (?, ?, ?, 0, 'rejected', datetime('now'))",
            ).bind(qid, k, e.text));
          }
          continue;
        }
        const fresh = e.aliases.filter((a) => a && !seen.has(a));
        if (!fresh.length) continue;
        cid++;
        stmts.push(db.prepare(
          "INSERT OR IGNORE INTO canonical_answers (id, question_id, text, seed_weight, is_public, source, unsure) VALUES (?, ?, ?, ?, 1, 'seed', ?)",
        ).bind(cid, qid, e.text, e.weight, e.unsure ? 1 : 0));
        for (const a of fresh) {
          seen.add(a);
          stmts.push(db.prepare(
            "INSERT OR IGNORE INTO answer_aliases (question_id, alias_key, canonical_id) VALUES (?, ?, ?)",
          ).bind(qid, a, cid));
        }
      }
    }
    if (stmts.length >= 200) await flush(db, stmts);
  }
  if (stmts.length) await flush(db, stmts);
  return { days, questions, start, end };
}

let ready = false;
let inflight: Promise<BootstrapResult> | null = null;

/** Şema yoksa kurar; days boşsa bugünden (İstanbul) itibaren havuzu eker. */
export async function ensureBootstrap(db: Database, today: string = istanbulDayId()): Promise<BootstrapResult> {
  if (ready) {
    return { ok: true, alreadySeeded: true, schemaApplied: false, days: 0, questions: 0, start: null, end: null };
  }
  if (inflight) return inflight;
  inflight = (async () => {
    let schemaApplied = false;
    if (!(await tableExists(db, "days"))) {
      await db.executeMultiple(SCHEMA_SQL);
      schemaApplied = true;
    } else if (!(await tableExists(db, "rate_buckets"))) {
      await db.executeMultiple(`
        CREATE TABLE IF NOT EXISTS rate_buckets (
          key TEXT PRIMARY KEY,
          count INTEGER NOT NULL,
          reset_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_rate_reset ON rate_buckets(reset_at);
      `);
      schemaApplied = true;
    }

    const n = await dayCount(db);
    if (n > 0) {
      ready = true;
      return { ok: true as const, alreadySeeded: true, schemaApplied, days: n, questions: 0, start: null, end: null };
    }

    const seeded = await seedFromToday(db, today);
    ready = true;
    return { ok: true as const, alreadySeeded: false, schemaApplied: true, ...seeded };
  })();
  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

/** Testlerde hazır bayrağını sıfırlamak için. */
export function resetBootstrapFlag() {
  ready = false;
  inflight = null;
}
