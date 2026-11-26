// Uçtan uca test: çalışan `npm run dev` sunucusuna karşı birkaç sahte oyuncuyla tam bir gün oynar.
// Kullanım: node scripts/e2e.mjs [--base=http://localhost:8787]
import { DAYS } from "../content/questions.mjs";
import { randomUUID } from "node:crypto";

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true]; }));
const BASE = args.base || "http://localhost:8787";
const ADMIN = args.admin || "yerel-admin";
const TOKEN = "XXXX.DUMMY.TOKEN.XXXX"; // Cloudflare resmi test token'ı (test secret ile her zaman geçer)
let pass = 0, fail = 0;
const ok = (cond, msg, extra) => { if (cond) { pass++; console.log("  ✓", msg); } else { fail++; console.log("  ✗", msg, extra !== undefined ? JSON.stringify(extra) : ""); } };

async function call(path, { method = "GET", body, ip = "10.0.0.1", headers = {} } = {}) {
  const res = await fetch(BASE + path, { method, headers: { "content-type": "application/json", "x-dev-ip": ip, ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}

const canonOf = (prompt) => {
  const item = DAYS.flat().find((x) => x.q === prompt);
  return item.a.filter((e) => !e.endsWith("=0")).map((e) => { const [b, w] = e.split("="); return { text: b.split("|")[0].replace(/\?$/, "").trim(), w: Number(w ?? 2) }; })
    .sort((a, b) => b.w - a.w);
};
const typo = (s) => (s.length > 6 ? s.slice(0, 3) + s[4] + s[3] + s.slice(5) : s); // iki harfin yerini değiştir
const deturk = (s) => s.replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "C", Ğ: "G", İ: "I", Ö: "O", Ş: "S", Ü: "U" }[c])).toUpperCase();

console.log(`E2E → ${BASE}`);
const cfg = await call("/api/config");
ok(cfg.status === 200 && cfg.data.dayId, `config: gün ${cfg.data?.dayId}, paket #${cfg.data?.packNo}, hakem=${cfg.data?.judge}`);
const today = await call("/api/today");
ok(today.status === 200 && today.data.questions.length === 5, "bugünün 5 sorusu geldi");
const Q = today.data.questions.map((q) => ({ ...q, canon: canonOf(q.prompt) }));

console.log("\n[1] Oturum ve tek-oyun kuralı");
const bad = await call("/api/session/start", { method: "POST", body: { playerId: "x", turnstileToken: TOKEN } });
ok(bad.status === 400, "geçersiz oyuncu kimliği reddedildi");
const noTs = await call("/api/session/start", { method: "POST", body: { playerId: randomUUID() }, ip: "10.9.9.9" });
ok(noTs.status === 403, "Turnstile token'ı olmadan oturum açılamıyor");

const players = [];
const N = 8;
for (let i = 0; i < N; i++) {
  const pid = randomUUID();
  const r = await call("/api/session/start", { method: "POST", body: { playerId: pid, turnstileToken: TOKEN }, ip: `10.0.${i}.1` });
  players.push({ pid, sid: r.data?.sessionId, ip: `10.0.${i}.1`, total: 0 });
}
ok(players.every((p) => p.sid), `${N} oyuncu oturum açtı`);
const again = await call("/api/session/start", { method: "POST", body: { playerId: players[0].pid, turnstileToken: TOKEN }, ip: players[0].ip });
ok(again.data?.resumed === true && again.data.sessionId === players[0].sid, "aynı oyuncu ikinci kez başlatınca aynı oturum döner (günde tek oyun)");

console.log("\n[2] Cevaplar");
const answer = (p, q, text, extra = {}) => call("/api/answer", { method: "POST", ip: p.ip, body: { sessionId: p.sid, playerId: p.pid, questionId: q.id, text, elapsedMs: 8000, ...extra } });
// Oyuncu 0: en popüler cevaplar; 1-3: popüler; 4: nadir; 5: büyük harf + Türkçe karaktersiz; 6: yazım hatası; 7: karışık + bilinmeyen + süre dolması
for (let i = 0; i < N; i++) {
  const p = players[i];
  for (let j = 0; j < 5; j++) {
    const q = Q[j]; const c = q.canon;
    let text = c[0].text, extra = {};
    if (i === 4) text = c[c.length - 1].text;
    if (i === 5) text = deturk(c[1].text);
    if (i === 6) text = typo(c.find((x) => x.text.length > 6)?.text ?? c[0].text);
    if (i === 7) {
      if (j === 0) {
        const prof = await answer(p, q, "amk");
        ok(prof.data?.verdict === "rejected" && prof.data.reason === "profanity", "küfür reddedildi ve kayıt edilmedi", prof.data);
        const unk = await answer(p, q, "Zıplayan Kalem Oyunu");
        ok(unk.data?.verdict === "unknown", "listede olmayan cevap için onay istendi", unk.data);
        extra = { confirm: true }; text = "Zıplayan Kalem Oyunu";
      } else if (j === 1) { text = ""; extra = { timeout: true }; }
      else text = c[Math.floor(c.length / 2)].text;
    }
    const r = await answer(p, q, text, extra);
    if (!["valid", "pending", "timeout"].includes(r.data?.verdict)) ok(false, `oyuncu ${i} soru ${j + 1} "${text}"`, r.data);
    if (i === 4 && j === 0) ok(r.data.points > 40, `nadir cevap yüksek puan: "${text}" → ${r.data.points} (${r.data.percent}) — az oyuncuda canlı sayım ağır basar, gece kesinleşir`);
    if (i === 0 && j === 0) ok(r.data.verdict === "valid" && r.data.points < 50, `popüler cevap düşük puan: "${text}" → ${r.data.points} (${r.data.percent})`);
    if (i === 5 && j === 0) ok(r.data.verdict === "valid", `Türkçe karaktersiz BÜYÜK HARF kabul: "${text}" → ${r.data.matched}`, r.data);
    if (i === 6 && j < 5 && r.data.verdict === "valid" && r.data.matchKind === "fuzzy") ok(true, `yazım hatası tolere edildi: "${text}" → ${r.data.matched}`);
    if (i === 7 && j === 0) ok(r.data.verdict === "pending", "onaylanan bilinmeyen cevap incelemeye alındı");
    if (i === 7 && j === 1) ok(r.data.verdict === "timeout" && r.data.points === 0, "süre dolması 0 puan");
  }
}
const dup = await answer(players[0], Q[0], "başka bir şey");
ok(dup.data?.already === true, "aynı soruya ikinci cevap kabul edilmiyor (ilk cevap geçerli)");
const foreign = await call("/api/answer", { method: "POST", ip: "10.0.0.1", body: { sessionId: players[1].sid, playerId: players[0].pid, questionId: Q[1].id, text: "x" } });
ok(foreign.status === 403, "başkasının oturumuna cevap yazılamıyor");

// Canlı puan dinamiği: aynı popüler cevabı veren daha fazla oyuncu → puan düşmez/artmaz
const first = (await call(`/api/session/me?sessionId=${players[0].sid}&playerId=${players[0].pid}`, { ip: players[0].ip })).data;
ok(first.answers.length === 5 && first.answers.every((a) => a.verdict === "valid"), `oyuncu 0 sonuç ekranı: toplam ${first.total}, ${first.answers.map((a) => a.emoji).join("")}`);
const rare = (await call(`/api/session/me?sessionId=${players[4].sid}&playerId=${players[4].pid}`, { ip: players[4].ip })).data;
ok(rare.total > first.total, `nadir cevaplar veren oyuncu daha yüksek puan aldı (${rare.total} > ${first.total})`);

console.log("\n[3] Kötüye kullanım sınırları");
let hit429 = 0;
for (let k = 0; k < 75; k++) { const r = await call("/api/config", { ip: "10.66.66.66" }); if (r.status === 429) hit429++; }
ok(hit429 > 0, `hız sınırı devrede (75 istekte ${hit429} adet 429)`);

console.log("\n[4] Yönetim");
const unauth = await call("/api/admin/overview");
ok(unauth.status === 401, "admin anahtarsız erişilemiyor");
const ov = await call("/api/admin/overview", { headers: { "x-admin-token": ADMIN } });
const pend = ov.data?.pending?.find((x) => x.status === "queued");
ok(!!pend, `inceleme kuyruğunda bekleyen cevap var: "${pend?.sample_text}"`);
if (pend) {
  const rv = await call("/api/admin/review", { method: "POST", headers: { "x-admin-token": ADMIN }, body: { questionId: pend.question_id, matchKey: pend.match_key, action: "reject" } });
  ok(rv.data?.ok, "editör bekleyen cevabı reddetti");
  const p7 = players[7];
  const p8 = { pid: randomUUID(), ip: "10.0.99.1" };
  const s8 = await call("/api/session/start", { method: "POST", body: { playerId: p8.pid, turnstileToken: TOKEN }, ip: p8.ip });
  const again8 = await call("/api/answer", { method: "POST", ip: p8.ip, body: { sessionId: s8.data.sessionId, playerId: p8.pid, questionId: pend.question_id, text: pend.sample_text, confirm: true } });
  ok(again8.data?.verdict === "rejected", "reddedilen cevap sonraki oyuncuya doğrudan 'geçersiz' denir", again8.data);
}

// Oturumları gün değişimi testi için kaydet
const { writeFileSync, mkdirSync } = await import("node:fs");
mkdirSync(".seed", { recursive: true });
writeFileSync(".seed/e2e-players.json", JSON.stringify({ dayId: cfg.data.dayId, players }, null, 2));

console.log(`\nSonuç: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
