// Soru havuzunu yerel D1 için SQL'e çevirir: .seed/seed.sql
// Kullanım: node scripts/seed.mjs [--start=YYYY-MM-DD] [--demo]
//   --start: ilk günün tarihi (varsayılan: İstanbul'a göre DÜN, böylece "Dünün Cevapları" hemen görülebilir)
//   --demo : dünkü güne sahte (simüle) 40 oyuncu ekler — yalnızca yerel demo içindir.
import { mkdirSync, writeFileSync } from "node:fs";
import { DAYS } from "../content/questions.mjs";

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true]; }));
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });
const addDays = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd) + n * 864e5).toISOString().slice(0, 10); };
const today = fmt.format(new Date());
const start = typeof args.start === "string" ? args.start : addDays(today, -1);

import { matchKey } from "./match-key.mjs";
export { matchKey };
const q = (s) => (s === null || s === undefined ? "NULL" : `'${String(s).replace(/'/g, "''")}'`);

export function parseEntry(entry) {
  const [body, w] = entry.split("=");
  const weight = w === undefined ? 2 : Number(w);
  const parts = body.split("|").map((x) => x.trim()).filter(Boolean);
  let text = parts[0];
  const unsure = text.endsWith("?");
  if (unsure) text = text.slice(0, -1).trim();
  const aliases = [text, ...parts.slice(1)].map((a) => (a.startsWith("~") ? "~" + matchKey(a.slice(1)) : matchKey(a)));
  return { text, weight, unsure, aliases };
}

const sql = [];
let qid = 0, cid = 0;
const stats = { days: 0, questions: 0, canon: 0, aliases: 0, rejected: 0, unsure: 0 };
const demoQuestions = [];
DAYS.forEach((day, i) => {
  const dayId = addDays(start, i);
  sql.push(`INSERT INTO days (day_id, pack_no, status) VALUES (${q(dayId)}, ${i + 1}, 'live');`);
  stats.days++;
  day.forEach((item, j) => {
    qid++; stats.questions++;
    sql.push(`INSERT INTO questions (id, day_id, sort_order, prompt, hint, verify_note) VALUES (${qid}, ${q(dayId)}, ${j + 1}, ${q(item.q)}, ${q(item.hint ?? null)}, ${q(item.note ?? null)});`);
    const seen = new Set();
    const canonList = [];
    for (const entry of item.a) {
      const e = parseEntry(entry);
      if (e.weight === 0) {
        // Bilinen YANLIŞ cevap: reddedilmiş inceleme kaydı olarak eklenir (oyuncuya "geçersiz" denir)
        const k = e.aliases[0];
        if (!seen.has(k)) { seen.add(k); stats.rejected++; sql.push(`INSERT OR IGNORE INTO pending_reviews (question_id, match_key, sample_text, hit_count, status, created_at) VALUES (${qid}, ${q(k)}, ${q(e.text)}, 0, 'rejected', datetime('now'));`); }
        continue;
      }
      const fresh = e.aliases.filter((a) => a && !seen.has(a));
      if (!fresh.length) continue;
      cid++; stats.canon++; if (e.unsure) stats.unsure++;
      sql.push(`INSERT INTO canonical_answers (id, question_id, text, seed_weight, is_public, source, unsure) VALUES (${cid}, ${qid}, ${q(e.text)}, ${e.weight}, 1, 'seed', ${e.unsure ? 1 : 0});`);
      for (const a of fresh) { seen.add(a); stats.aliases++; sql.push(`INSERT OR IGNORE INTO answer_aliases (question_id, alias_key, canonical_id) VALUES (${qid}, ${q(a)}, ${cid});`); }
      canonList.push({ id: cid, text: e.text, weight: e.weight, key: fresh[0] });
    }
    if (i === 0) demoQuestions.push({ qid, canonList });
  });
});

// ---- Demo: dünkü güne 40 simüle oyuncu (gerçek veri değildir) ----
if (args.demo) {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (list) => { const tot = list.reduce((a, x) => a + x.weight, 0); let r = rnd() * tot; for (const x of list) { r -= x.weight; if (r <= 0) return x; } return list[0]; };
  const dayId = start;
  for (let p = 0; p < 40; p++) {
    const sid = `demo-${p}`;
    sql.push(`INSERT INTO sessions (id, day_id, player_hash, ip_hash, created_at, completed) VALUES (${q(sid)}, ${q(dayId)}, ${q("demo-player-" + p)}, ${q("demo-ip-" + (p % 20))}, datetime('now','-1 day'), 1);`);
    for (const dq of demoQuestions) {
      const r = rnd();
      if (r < 0.05) { sql.push(`INSERT INTO submissions (session_id, question_id, raw_text, match_key, verdict, answered_ms, created_at) VALUES (${q(sid)}, ${dq.qid}, '', '', 'timeout', 30000, datetime('now','-1 day'));`); continue; }
      if (r < 0.10) { // listede olmayan cevap -> incelemede
        const t = ["Ekmek arası", "Börek", "Kuzguncuk sırtları"][p % 3];
        sql.push(`INSERT INTO submissions (session_id, question_id, raw_text, match_key, verdict, answered_ms, created_at) VALUES (${q(sid)}, ${dq.qid}, ${q(t)}, ${q(matchKey(t))}, 'pending', 12000, datetime('now','-1 day'));`);
        sql.push(`INSERT INTO pending_reviews (question_id, match_key, sample_text, created_at) VALUES (${dq.qid}, ${q(matchKey(t))}, ${q(t.toLocaleLowerCase("tr-TR"))}, datetime('now','-1 day')) ON CONFLICT(question_id, match_key) DO UPDATE SET hit_count = hit_count + 1;`);
        continue;
      }
      const c = r > 0.8 ? dq.canonList[Math.floor(rnd() * dq.canonList.length)] : pick(dq.canonList);
      sql.push(`INSERT INTO submissions (session_id, question_id, raw_text, match_key, canonical_id, verdict, answered_ms, created_at) VALUES (${q(sid)}, ${dq.qid}, ${q(c.text)}, ${q(c.key)}, ${c.id}, 'valid', ${5000 + Math.floor(rnd() * 20000)}, datetime('now','-1 day'));`);
    }
  }
}

mkdirSync(".seed", { recursive: true });
writeFileSync(".seed/seed.sql", sql.join("\n") + "\n");
console.log(`seed: ${stats.days} gün (${start} → ${addDays(start, stats.days - 1)}), ${stats.questions} soru, ${stats.canon} kanonik cevap (${stats.unsure} kontrol gerekli), ${stats.aliases} alias, ${stats.rejected} bilinen yanlış${args.demo ? ", demo: dünkü güne 40 simüle oyuncu" : ""}`);
