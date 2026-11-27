import { matchAnswer, type AliasEntry } from "./lib/fuzzy";
import { cleanText, matchKey } from "./lib/normalize";
import { moderate } from "./lib/moderation";
import { createJudge, QuotaExceededError, type Judge } from "./lib/judge";
import {
  DEFAULT_ALPHA, formatPercent, pointsFor, priorsFromWeights, rarity, tierFor, TIER_EMOJI, TIER_LABEL,
} from "./lib/scoring";
import { ensureBootstrap } from "./lib/bootstrap";
import { addDays, dayToFinalize, istanbulDayId, msUntilNextIstanbulMidnight } from "./lib/time";
import type { Database, PreparedStatement } from "./lib/db";
import { rateLimited as dbRateLimited } from "./lib/rate-limit";

export interface Env {
  DB: Database;
  TURNSTILE_SITEKEY: string;
  TURNSTILE_SECRET: string;
  ADMIN_TOKEN?: string;
  SALT_SECRET: string;
  DEV_MODE?: string;
  MAX_SESSIONS_PER_IP?: string;
  ALPHA?: string;
  PENDING_AUTO_ACCEPT_MIN?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  LLM_ENABLED?: string;
  FAKE_NOW?: string; // yalnız DEV_MODE: test için sabit saat (ISO)
  CRON_SECRET?: string;
}

// ---------- yardımcılar ----------
const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
const err = (status: number, code: string, message: string) => json({ error: code, message }, status);

function now(env: Env): Date {
  if (env.DEV_MODE === "1" && env.FAKE_NOW) return new Date(env.FAKE_NOW);
  return new Date();
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function clientIp(req: Request, env: Env): string {
  if (env.DEV_MODE === "1") {
    const dev = req.headers.get("x-dev-ip");
    if (dev) return dev;
  }
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") || req.headers.get("cf-connecting-ip") || "0.0.0.0";
}

async function rateLimited(env: Env, key: string): Promise<boolean> {
  try {
    return await dbRateLimited(env.DB, key);
  } catch (e) {
    console.log("rate limit db", String(e));
    return false; // tablo yoksa oyunu kırma; migrate çalıştırılmalı
  }
}

async function verifyTurnstile(env: Env, token: string, ip: string): Promise<boolean> {
  if (!token) return false;
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET);
  body.append("response", token);
  body.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = (await res.json()) as { success?: boolean };
    return !!data.success;
  } catch (e) {
    // Yerel geliştirmede ağ yoksa ve resmi test anahtarı kullanılıyorsa sahte token kabul edilir.
    return env.DEV_MODE === "1" && env.TURNSTILE_SECRET.startsWith("1x0000") && token === "XXXX.DUMMY.TOKEN.XXXX";
  }
}

async function dailySalt(env: Env, dayId: string) {
  return sha256(`${env.SALT_SECRET}:${dayId}`);
}

// ---------- veri erişimi ----------
interface QuestionRow { id: number; day_id: string; sort_order: number; prompt: string; hint: string | null }
interface CanonRow { id: number; text: string; seed_weight: number; is_public: number; source: string }

const aliasCache = new Map<number, { at: number; aliases: AliasEntry[] }>();
async function loadAliases(env: Env, questionId: number): Promise<AliasEntry[]> {
  const c = aliasCache.get(questionId);
  if (c && Date.now() - c.at < 30000) return c.aliases;
  const { results } = await env.DB.prepare(
    "SELECT alias_key AS key, canonical_id AS canonicalId FROM answer_aliases WHERE question_id = ?",
  ).bind(questionId).all<AliasEntry>();
  aliasCache.set(questionId, { at: Date.now(), aliases: results });
  return results;
}

async function loadCanon(env: Env, questionId: number): Promise<CanonRow[]> {
  const { results } = await env.DB.prepare(
    "SELECT id, text, seed_weight, is_public, source FROM canonical_answers WHERE question_id = ?",
  ).bind(questionId).all<CanonRow>();
  return results;
}

async function liveRarity(env: Env, questionId: number, canonicalId: number) {
  const alpha = Number(env.ALPHA ?? DEFAULT_ALPHA);
  const canon = await loadCanon(env, questionId);
  const priors = priorsFromWeights(new Map(canon.map((c) => [c.id, c.seed_weight])));
  const row = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM submissions WHERE question_id = ?1) AS total,
            (SELECT COUNT(*) FROM submissions WHERE question_id = ?1 AND canonical_id = ?2 AND verdict = 'valid') AS cnt`,
  ).bind(questionId, canonicalId).first<{ total: number; cnt: number }>();
  const p = rarity({ liveCount: row?.cnt ?? 0, totalPlayers: row?.total ?? 0, prior: priors.get(canonicalId) ?? 0, alpha });
  return { p, points: pointsFor(p), total: row?.total ?? 0, count: row?.cnt ?? 0 };
}

function describe(verdict: string, p: number | null, points: number | null) {
  const tier = tierFor(p, verdict);
  return { tier, emoji: TIER_EMOJI[tier], label: TIER_LABEL[tier], percent: p === null ? null : formatPercent(p), points };
}

// ---------- gün kapanışı ----------
export async function finalizeDay(env: Env, dayId: string, judge: Judge): Promise<Record<string, unknown>> {
  const alpha = Number(env.ALPHA ?? DEFAULT_ALPHA);
  const autoMin = Number(env.PENDING_AUTO_ACCEPT_MIN ?? 3);
  const day = await env.DB.prepare("SELECT * FROM days WHERE day_id = ?").bind(dayId).first<{ pack_no: number }>();
  if (!day) return { ok: false, reason: "gün yok" };
  const { results: questions } = await env.DB.prepare(
    "SELECT * FROM questions WHERE day_id = ? ORDER BY sort_order",
  ).bind(dayId).all<QuestionRow>();
  const ts = new Date().toISOString();
  const summary: unknown[] = [];
  const log = { acceptedByJudge: 0, acceptedByCrowd: 0, unreviewed: 0 };

  for (const q of questions) {
    // 1) İncelemedeki cevaplar
    const { results: queued } = await env.DB.prepare(
      `SELECT pr.match_key, pr.sample_text,
              (SELECT COUNT(DISTINCT s.session_id) FROM submissions s WHERE s.question_id = pr.question_id AND s.match_key = pr.match_key) AS sessions
         FROM pending_reviews pr WHERE pr.question_id = ? AND pr.status = 'queued'`,
    ).bind(q.id).all<{ match_key: string; sample_text: string; sessions: number }>();

    let judged = new Map<string, boolean>();
    if (queued.length && judge.available) {
      try {
        const canon = await loadCanon(env, q.id);
        const verdicts = await judge.judge({ prompt: q.prompt, answers: queued.map((x) => x.sample_text), knownCanonicals: canon.map((c) => c.text) });
        for (const v of verdicts) judged.set(matchKey(v.answer), !!v.valid && !v.offensive);
      } catch (e) {
        if (!(e instanceof QuotaExceededError)) console.log("judge error", String(e));
        judged = new Map();
      }
    }
    for (const item of queued) {
      const byJudge = judged.get(item.match_key);
      const accept = byJudge === true || (byJudge === undefined && item.sessions >= autoMin);
      if (byJudge === false) {
        await env.DB.prepare("UPDATE pending_reviews SET status='rejected' WHERE question_id=? AND match_key=?").bind(q.id, item.match_key).run();
        continue;
      }
      if (!accept) { log.unreviewed++; continue; }
      const ins = await env.DB.prepare(
        "INSERT INTO canonical_answers (question_id, text, seed_weight, is_public, source) VALUES (?, ?, 0, 0, ?) RETURNING id",
      ).bind(q.id, cleanText(item.sample_text), byJudge ? "llm" : "crowd").first<{ id: number }>();
      await env.DB.batch([
        env.DB.prepare("INSERT OR IGNORE INTO answer_aliases (question_id, alias_key, canonical_id, created_by) VALUES (?, ?, ?, ?)")
          .bind(q.id, item.match_key, ins!.id, byJudge ? "llm" : "crowd"),
        env.DB.prepare("UPDATE pending_reviews SET status='accepted', resolved_canonical_id=? WHERE question_id=? AND match_key=?")
          .bind(ins!.id, q.id, item.match_key),
      ]);
      if (byJudge) log.acceptedByJudge++; else log.acceptedByCrowd++;
    }
    // Kabul edilen bekleyenleri geçerliye çevir
    await env.DB.prepare(
      `UPDATE submissions SET verdict='valid', canonical_id = (
          SELECT resolved_canonical_id FROM pending_reviews pr WHERE pr.question_id = submissions.question_id AND pr.match_key = submissions.match_key)
        WHERE question_id = ? AND verdict IN ('pending','unreviewed') AND match_key IN (
          SELECT match_key FROM pending_reviews WHERE question_id = ? AND status = 'accepted')`,
    ).bind(q.id, q.id).run();
    await env.DB.prepare("UPDATE submissions SET verdict='unreviewed' WHERE question_id = ? AND verdict = 'pending'").bind(q.id).run();

    // 2) Kesin sayımlar ve puanlar
    const canon = await loadCanon(env, q.id);
    const priors = priorsFromWeights(new Map(canon.map((c) => [c.id, c.seed_weight])));
    const total = (await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE question_id = ?").bind(q.id).first<{ n: number }>())?.n ?? 0;
    const { results: counts } = await env.DB.prepare(
      "SELECT canonical_id AS id, COUNT(*) AS n FROM submissions WHERE question_id = ? AND verdict = 'valid' GROUP BY canonical_id",
    ).bind(q.id).all<{ id: number; n: number }>();
    const countMap = new Map(counts.map((c) => [c.id, c.n]));
    const stmts: PreparedStatement[] = [];
    const rows = canon.map((c) => {
      const n = countMap.get(c.id) ?? 0;
      const p = rarity({ liveCount: n, totalPlayers: total, prior: priors.get(c.id) ?? 0, alpha });
      stmts.push(env.DB.prepare("UPDATE canonical_answers SET live_count = ? WHERE id = ?").bind(n, c.id));
      stmts.push(env.DB.prepare(
        "UPDATE submissions SET final_rarity = ?, final_points = ? WHERE question_id = ? AND canonical_id = ? AND verdict = 'valid'",
      ).bind(p, pointsFor(p), q.id, c.id));
      return { text: c.text, n, p, share: total ? n / total : 0, isPublic: c.is_public === 1 };
    });
    stmts.push(env.DB.prepare(
      "UPDATE submissions SET final_points = 0, final_rarity = NULL WHERE question_id = ? AND verdict != 'valid'",
    ).bind(q.id));
    if (stmts.length) await env.DB.batch(stmts);

    const pub = rows.filter((r) => r.isPublic);
    const given = pub.filter((r) => r.n > 0);
    summary.push({
      questionId: q.id,
      order: q.sort_order,
      prompt: q.prompt,
      totalPlayers: total,
      popular: [...given].sort((a, b) => b.n - a.n).slice(0, 3).map((r) => ({ text: r.text, share: formatPercent(r.share), count: r.n })),
      rarest: [...given].sort((a, b) => a.n - b.n || a.p - b.p).slice(0, 3).map((r) => ({ text: r.text, share: formatPercent(r.share), count: r.n, points: pointsFor(r.p) })),
      nobody: pub.filter((r) => r.n === 0).slice(0, 5).map((r) => r.text),
    });
  }

  // 3) Oturum toplamları ve gün durumu
  await env.DB.prepare(
    `UPDATE sessions SET total_score = (SELECT COALESCE(SUM(final_points),0) FROM submissions WHERE session_id = sessions.id)
      WHERE day_id = ?`,
  ).bind(dayId).run();
  const players = (await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE day_id = ?").bind(dayId).first<{ n: number }>())?.n ?? 0;
  await env.DB.prepare(
    "UPDATE days SET status='finalized', finalized_at=?, total_players=?, summary_json=? WHERE day_id=?",
  ).bind(ts, players, JSON.stringify({ dayId, packNo: day.pack_no, players, questions: summary }), dayId).run();
  aliasCache.clear();
  return { ok: true, dayId, players, ...log };
}

async function finalizeStaleDays(env: Env, today: string, judge: Judge) {
  const { results } = await env.DB.prepare("SELECT day_id FROM days WHERE day_id < ? AND status = 'live' ORDER BY day_id").bind(today).all<{ day_id: string }>();
  for (const r of results) await finalizeDay(env, r.day_id, judge);
}

// ---------- API ----------
async function handleApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const ip = clientIp(req, env);
  const today = istanbulDayId(now(env));
  const judge = createJudge(env);
  const salt = await dailySalt(env, today);
  const ipHash = await sha256(`${salt}:ip:${ip}`);

  if (await rateLimited(env, `${today}:${ipHash}`)) {
    return err(429, "rate_limited", "Çok hızlı istek gönderiyorsun. Bir dakika sonra tekrar dene.");
  }

  if (path === "/api/config" && req.method === "GET") {
    const day = await env.DB.prepare("SELECT pack_no FROM days WHERE day_id = ?").bind(today).first<{ pack_no: number }>();
    return json({
      dayId: today, packNo: day?.pack_no ?? null, sitekey: env.TURNSTILE_SITEKEY,
      msUntilNext: msUntilNextIstanbulMidnight(now(env)), judge: judge.name, timeLimitSec: 30,
    });
  }

  if (path === "/api/today" && req.method === "GET") {
    await finalizeStaleDays(env, today, judge);
    const day = await env.DB.prepare("SELECT day_id, pack_no FROM days WHERE day_id = ?").bind(today).first<{ day_id: string; pack_no: number }>();
    if (!day) return err(404, "no_day", "Bugün için soru seti yok.");
    const { results } = await env.DB.prepare(
      "SELECT id, sort_order AS ord, prompt, hint FROM questions WHERE day_id = ? ORDER BY sort_order",
    ).bind(today).all();
    return json({ dayId: today, packNo: day.pack_no, questions: results });
  }

  if (path === "/api/session/start" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as { playerId?: string; turnstileToken?: string };
    const playerId = String(body.playerId ?? "");
    if (!/^[0-9a-f-]{16,64}$/i.test(playerId)) return err(400, "bad_player", "Geçersiz oyuncu kimliği.");
    const playerHash = await sha256(`${salt}:p:${playerId}`);
    const existing = await env.DB.prepare("SELECT id FROM sessions WHERE day_id = ? AND player_hash = ?").bind(today, playerHash).first<{ id: string }>();
    if (existing) return json({ sessionId: existing.id, resumed: true });
    if (!(await verifyTurnstile(env, String(body.turnstileToken ?? ""), ip))) {
      return err(403, "turnstile_failed", "Bot doğrulaması başarısız. Sayfayı yenileyip tekrar dene.");
    }
    const maxPerIp = Number(env.MAX_SESSIONS_PER_IP ?? 20);
    const ipCount = (await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE day_id = ? AND ip_hash = ?").bind(today, ipHash).first<{ n: number }>())?.n ?? 0;
    if (ipCount >= maxPerIp) return err(429, "ip_daily_limit", "Bu ağdan bugün yeterince oynandı. Yarın görüşürüz!");
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO sessions (id, day_id, player_hash, ip_hash, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, today, playerHash, ipHash, new Date().toISOString()).run();
    return json({ sessionId: id, resumed: false });
  }

  if (path === "/api/answer" && req.method === "POST") {
    const b = (await req.json().catch(() => ({}))) as {
      sessionId?: string; playerId?: string; questionId?: number; text?: string; confirm?: boolean; timeout?: boolean; elapsedMs?: number;
    };
    const session = await env.DB.prepare("SELECT id, day_id, player_hash FROM sessions WHERE id = ?").bind(String(b.sessionId ?? "")).first<{ id: string; day_id: string; player_hash: string }>();
    if (!session) return err(404, "no_session", "Oturum bulunamadı.");
    if (session.day_id !== today) return err(409, "day_over", "Bu günün oyunu kapandı. Yeni sorular seni bekliyor!");
    if (session.player_hash !== (await sha256(`${salt}:p:${String(b.playerId ?? "")}`))) return err(403, "not_owner", "Bu oturum sana ait değil.");
    const q = await env.DB.prepare("SELECT id, prompt FROM questions WHERE id = ? AND day_id = ?").bind(Number(b.questionId), today).first<{ id: number; prompt: string }>();
    if (!q) return err(404, "no_question", "Soru bulunamadı.");

    const prev = await env.DB.prepare("SELECT * FROM submissions WHERE session_id = ? AND question_id = ?").bind(session.id, q.id).first<Record<string, unknown>>();
    if (prev) return json({ verdict: prev.verdict, already: true, ...describe(String(prev.verdict), prev.live_rarity as number | null, prev.live_points as number | null) });

    const text = String(b.text ?? "").slice(0, 120);
    const elapsed = Math.max(0, Math.min(600000, Number(b.elapsedMs ?? 0)));
    const ts = new Date().toISOString();
    const record = (verdict: string, canonicalId: number | null, key: string, points: number | null, p: number | null) =>
      env.DB.prepare(
        `INSERT INTO submissions (session_id, question_id, raw_text, match_key, canonical_id, verdict, live_points, live_rarity, answered_ms, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(session.id, q.id, text, key, canonicalId, verdict, points, p, elapsed, ts).run();

    if (b.timeout || !text.trim()) {
      await record("timeout", null, "", 0, null);
      return json({ verdict: "timeout", ...describe("timeout", null, 0) });
    }
    const mod = moderate(text);
    if (!mod.ok) {
      const msg = mod.reason === "pii" ? "Cevaba kişisel bilgi (telefon, e-posta, link) yazma." : mod.reason === "profanity" ? "Bu cevap kabul edilmiyor. Başka bir şey dene." : "Cevap çok uzun ya da boş.";
      return json({ verdict: "rejected", reason: mod.reason, message: msg });
    }
    const key = matchKey(text);
    const m = matchAnswer(text, await loadAliases(env, q.id));
    if (m.kind === "exact" || m.kind === "fuzzy" || m.kind === "contains") {
      await record("valid", m.canonicalId, key, null, null);
      const r = await liveRarity(env, q.id, m.canonicalId);
      await env.DB.prepare("UPDATE submissions SET live_points = ?, live_rarity = ? WHERE session_id = ? AND question_id = ?").bind(r.points, r.p, session.id, q.id).run();
      const canonText = (await env.DB.prepare("SELECT text FROM canonical_answers WHERE id = ?").bind(m.canonicalId).first<{ text: string }>())?.text;
      return json({ verdict: "valid", matched: canonText, matchKind: m.kind, ...describe("valid", r.p, r.points) });
    }

    const reviewed = await env.DB.prepare("SELECT status FROM pending_reviews WHERE question_id = ? AND match_key = ?").bind(q.id, key).first<{ status: string }>();
    if (reviewed?.status === "rejected") return json({ verdict: "rejected", reason: "not_valid", message: "Bu cevap bu soru için geçerli sayılmadı. Başka bir şey dene." });
    if (!b.confirm) {
      return json({ verdict: "unknown", message: "Yazım hatası olabilir; düzeltebilirsin. Eminsen gönder: incelemeye alınır, puanın gece yarısı (TSİ) kesinleşir." });
    }
    if (judge.available) {
      try {
        const canon = await loadCanon(env, q.id);
        const [v] = await judge.judge({ prompt: q.prompt, answers: [text], knownCanonicals: canon.map((c) => c.text) });
        if (v && (!v.valid || v.offensive)) return json({ verdict: "rejected", reason: "judge", message: v.reason || "Hakem bu cevabı kabul etmedi." });
        if (v?.valid) {
          const same = v.sameAs ? canon.find((c) => matchKey(c.text) === matchKey(v.sameAs!)) : undefined;
          const cid = same?.id ?? (await env.DB.prepare(
            "INSERT INTO canonical_answers (question_id, text, seed_weight, is_public, source) VALUES (?, ?, 0, 0, 'llm') RETURNING id",
          ).bind(q.id, cleanText(text)).first<{ id: number }>())!.id;
          await env.DB.prepare("INSERT OR IGNORE INTO answer_aliases (question_id, alias_key, canonical_id, created_by) VALUES (?, ?, ?, 'llm')").bind(q.id, key, cid).run();
          aliasCache.delete(q.id);
          await record("valid", cid, key, null, null);
          const r = await liveRarity(env, q.id, cid);
          await env.DB.prepare("UPDATE submissions SET live_points = ?, live_rarity = ? WHERE session_id = ? AND question_id = ?").bind(r.points, r.p, session.id, q.id).run();
          return json({ verdict: "valid", matched: same?.text ?? cleanText(text), matchKind: "judge", ...describe("valid", r.p, r.points) });
        }
      } catch (e) {
        if (!(e instanceof QuotaExceededError)) console.log("judge error", String(e));
      }
    }
    await env.DB.prepare(
      `INSERT INTO pending_reviews (question_id, match_key, sample_text, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(question_id, match_key) DO UPDATE SET hit_count = hit_count + 1`,
    ).bind(q.id, key, cleanText(text), ts).run();
    await record("pending", null, key, null, null);
    return json({ verdict: "pending", ...describe("pending", null, null), message: "İncelemeye alındı. Puanın gece yarısı (TSİ) kesinleşecek." });
  }

  if (path === "/api/session/me" && req.method === "GET") {
    const sid = url.searchParams.get("sessionId") ?? "";
    const pid = url.searchParams.get("playerId") ?? "";
    const s = await env.DB.prepare("SELECT * FROM sessions WHERE id = ?").bind(sid).first<{ id: string; day_id: string; player_hash: string; total_score: number | null }>();
    if (!s) return err(404, "no_session", "Oturum bulunamadı.");
    const sSalt = await dailySalt(env, s.day_id);
    if (s.player_hash !== (await sha256(`${sSalt}:p:${pid}`))) return err(403, "not_owner", "Bu oturum sana ait değil.");
    const day = await env.DB.prepare("SELECT status, pack_no FROM days WHERE day_id = ?").bind(s.day_id).first<{ status: string; pack_no: number }>();
    const { results } = await env.DB.prepare(
      `SELECT q.id AS questionId, q.sort_order AS ord, q.prompt, sb.raw_text AS text, sb.verdict, sb.live_points, sb.live_rarity,
              sb.final_points, sb.final_rarity, ca.text AS matched
         FROM questions q LEFT JOIN submissions sb ON sb.question_id = q.id AND sb.session_id = ?
         LEFT JOIN canonical_answers ca ON ca.id = sb.canonical_id
        WHERE q.day_id = ? ORDER BY q.sort_order`,
    ).bind(s.id, s.day_id).all<Record<string, unknown>>();
    const finalized = day?.status === "finalized";
    const answers = results.map((r) => {
      const verdict = String(r.verdict ?? "none");
      const p = (finalized ? r.final_rarity : r.live_rarity) as number | null;
      const points = (finalized ? r.final_points : r.live_points) as number | null;
      return { questionId: r.questionId, ord: r.ord, prompt: r.prompt, text: r.text, matched: r.matched, verdict, ...describe(verdict, p, points ?? (verdict === "valid" ? null : 0)) };
    });
    const total = answers.reduce((a, x) => a + (Number(x.points) || 0), 0);
    return json({ dayId: s.day_id, packNo: day?.pack_no, finalized, total, answers });
  }

  if (path === "/api/yesterday" && req.method === "GET") {
    const dayId = url.searchParams.get("day") || addDays(today, -1);
    if (dayId >= today) return err(400, "not_closed", "Bugünün cevapları gece yarısından sonra açıklanır.");
    let d = await env.DB.prepare("SELECT status, summary_json FROM days WHERE day_id = ?").bind(dayId).first<{ status: string; summary_json: string | null }>();
    if (d && d.status !== "finalized") { await finalizeDay(env, dayId, judge); d = await env.DB.prepare("SELECT status, summary_json FROM days WHERE day_id = ?").bind(dayId).first(); }
    if (!d?.summary_json) return err(404, "no_summary", "Bu gün için özet yok.");
    return new Response(d.summary_json, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300" } });
  }

  // ---------- yerel admin ----------
  if (path.startsWith("/api/admin/")) {
    const token = req.headers.get("x-admin-token") ?? "";
    if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) return err(401, "unauthorized", "Admin anahtarı gerekli.");
    const dayId = url.searchParams.get("day") || today;

    if (path === "/api/admin/overview" && req.method === "GET") {
      const day = await env.DB.prepare("SELECT * FROM days WHERE day_id = ?").bind(dayId).first();
      const { results: pending } = await env.DB.prepare(
        `SELECT pr.question_id, q.sort_order, q.prompt, pr.match_key, pr.sample_text, pr.hit_count, pr.status
           FROM pending_reviews pr JOIN questions q ON q.id = pr.question_id
          WHERE q.day_id = ? ORDER BY pr.status, pr.hit_count DESC`,
      ).bind(dayId).all();
      const { results: questions } = await env.DB.prepare(
        `SELECT q.id, q.sort_order, q.prompt, q.verify_note,
                (SELECT COUNT(*) FROM submissions s WHERE s.question_id = q.id) AS answers,
                (SELECT COUNT(*) FROM canonical_answers c WHERE c.question_id = q.id) AS canon,
                (SELECT COUNT(*) FROM canonical_answers c WHERE c.question_id = q.id AND c.unsure = 1) AS unsure
           FROM questions q WHERE q.day_id = ? ORDER BY q.sort_order`,
      ).bind(dayId).all();
      const players = await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE day_id = ?").bind(dayId).first();
      return json({ day, players, questions, pending, judge: judge.name });
    }
    if (path === "/api/admin/review" && req.method === "POST") {
      const b = (await req.json()) as { questionId: number; matchKey: string; action: "accept" | "reject"; isPublic?: boolean };
      if (b.action === "reject") {
        await env.DB.prepare("UPDATE pending_reviews SET status='rejected' WHERE question_id=? AND match_key=?").bind(b.questionId, b.matchKey).run();
      } else {
        const pr = await env.DB.prepare("SELECT sample_text FROM pending_reviews WHERE question_id=? AND match_key=?").bind(b.questionId, b.matchKey).first<{ sample_text: string }>();
        if (!pr) return err(404, "no_pending", "Kayıt yok.");
        const ins = await env.DB.prepare("INSERT INTO canonical_answers (question_id, text, seed_weight, is_public, source) VALUES (?, ?, 0, ?, 'admin') RETURNING id")
          .bind(b.questionId, pr.sample_text, b.isPublic === false ? 0 : 1).first<{ id: number }>();
        await env.DB.batch([
          env.DB.prepare("INSERT OR IGNORE INTO answer_aliases (question_id, alias_key, canonical_id, created_by) VALUES (?, ?, ?, 'admin')").bind(b.questionId, b.matchKey, ins!.id),
          env.DB.prepare("UPDATE pending_reviews SET status='accepted', resolved_canonical_id=? WHERE question_id=? AND match_key=?").bind(ins!.id, b.questionId, b.matchKey),
        ]);
      }
      aliasCache.delete(b.questionId);
      // Kapanmış günse puanları yeniden hesapla (sonradan kabul edilen cevap puan kazandırır)
      const d = await env.DB.prepare("SELECT q.day_id, d.status FROM questions q JOIN days d ON d.day_id = q.day_id WHERE q.id = ?").bind(b.questionId).first<{ day_id: string; status: string }>();
      if (d?.status === "finalized") await finalizeDay(env, d.day_id, judge);
      return json({ ok: true });
    }
    if (path === "/api/admin/finalize" && req.method === "POST") {
      return json(await finalizeDay(env, dayId, judge));
    }
    if (path === "/api/admin/setup" && req.method === "POST") {
      return json(await ensureBootstrap(env.DB, today));
    }
    if (path === "/api/admin/sessions" && req.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT s.id, s.created_at,
                (SELECT COUNT(*) FROM submissions x WHERE x.session_id = s.id) AS answers,
                (SELECT COUNT(*) FROM submissions x WHERE x.session_id = s.id AND x.verdict = 'valid') AS valid
           FROM sessions s WHERE s.day_id = ? ORDER BY s.created_at`,
      ).bind(dayId).all();
      return json({ dayId, sessions: results, count: results.length });
    }
    if (path === "/api/admin/delete-session" && req.method === "POST") {
      const b = (await req.json().catch(() => ({}))) as { sessionId?: string };
      const sessionId = String(b.sessionId ?? "").trim();
      if (!sessionId) return err(400, "bad_session", "Oturum kimliği gerekli.");
      const session = await env.DB.prepare("SELECT id, day_id FROM sessions WHERE id = ?").bind(sessionId).first<{ id: string; day_id: string }>();
      if (!session) return err(404, "no_session", "Oturum bulunamadı.");
      const { results: subs } = await env.DB.prepare(
        "SELECT question_id, match_key, verdict FROM submissions WHERE session_id = ?",
      ).bind(sessionId).all<{ question_id: number; match_key: string | null; verdict: string }>();
      for (const s of subs) {
        if (s.verdict === "pending" && s.match_key) {
          await env.DB.prepare(
            "UPDATE pending_reviews SET hit_count = MAX(0, hit_count - 1) WHERE question_id = ? AND match_key = ?",
          ).bind(s.question_id, s.match_key).run();
          await env.DB.prepare(
            "DELETE FROM pending_reviews WHERE question_id = ? AND match_key = ? AND hit_count <= 0 AND status = 'pending'",
          ).bind(s.question_id, s.match_key).run();
        }
      }
      await env.DB.prepare("DELETE FROM submissions WHERE session_id = ?").bind(sessionId).run();
      await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
      return json({ ok: true, sessionId, dayId: session.day_id, deletedSubmissions: subs.length });
    }
  }
  return err(404, "not_found", "Bulunamadı.");
}

function cronAuthorized(req: Request, env: Env): boolean {
  const path = new URL(req.url).pathname;
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (env.CRON_SECRET && token === env.CRON_SECRET) return true;
  // Yerel test: DEV_MODE açıkken /__scheduled (eski wrangler yolu) ve boş gizli anahtar kabul
  if (env.DEV_MODE === "1" && (path === "/__scheduled" || !env.CRON_SECRET)) return true;
  return false;
}

/** Vercel Function, yerel Node sunucusu ve cron bu giriş noktasını kullanır. */
export async function handleRequest(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;

  if (path.startsWith("/api/") || path === "/__scheduled") {
    await ensureBootstrap(env.DB, istanbulDayId(now(env)));
  }

  if ((path === "/api/cron" || path === "/__scheduled") && (req.method === "GET" || req.method === "POST")) {
    if (!cronAuthorized(req, env)) return err(401, "unauthorized", "Cron anahtarı gerekli.");
    try {
      const dayId = dayToFinalize(now(env));
      const result = await finalizeDay(env, dayId, createJudge(env));
      return json(result);
    } catch (e) {
      const msg = String(e);
      if (/limit|quota|exceeded/i.test(msg)) return err(503, "quota", "Bugünkü ücretsiz kota doldu. Yarın (03:00 TSİ sonrası) tekrar dene.");
      console.log("cron error", msg);
      return err(500, "server_error", "Bir şeyler ters gitti.");
    }
  }

  if (path.startsWith("/api/")) {
    try {
      return await handleApi(req, env);
    } catch (e) {
      const msg = String(e);
      // Kota aşımı: ücret yerine anlaşılır hata
      if (/limit|quota|exceeded/i.test(msg)) return err(503, "quota", "Bugünkü ücretsiz kota doldu. Yarın (03:00 TSİ sonrası) tekrar dene.");
      console.log("api error", msg);
      return err(500, "server_error", "Bir şeyler ters gitti.");
    }
  }
  return err(404, "not_found", "Bulunamadı.");
}
