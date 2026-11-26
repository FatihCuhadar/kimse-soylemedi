// Gün değişimi testi: sunucu FAKE_NOW ile "ertesi gün 00:01 TSİ"ye ayarlanmış olarak çalışırken koşulur.
// Kullanım: npm run e2e (önce) → sunucuyu durdur → npx wrangler dev --local --port 8788 --var FAKE_NOW:<ISO> → node scripts/e2e-daychange.mjs --base=http://localhost:8788
import { readFileSync } from "node:fs";
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true]; }));
const BASE = args.base || "http://localhost:8788";
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m, x !== undefined ? JSON.stringify(x) : ""); } };
const call = async (path, opt = {}) => { const r = await fetch(BASE + path, { method: opt.method || "GET", headers: { "content-type": "application/json", "x-dev-ip": opt.ip || "10.1.1.1" }, body: opt.body ? JSON.stringify(opt.body) : undefined }); return { status: r.status, data: await r.json().catch(() => null) }; };
const saved = JSON.parse(readFileSync(".seed/e2e-players.json", "utf8"));
const next = (d) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd) + 864e5).toISOString().slice(0, 10); };

console.log(`Gün değişimi → ${BASE}`);
const cfg = await call("/api/config");
ok(cfg.data.dayId === next(saved.dayId), `gün ${saved.dayId} → ${cfg.data.dayId} (TSİ gece yarısı)`, cfg.data);
const sch = await fetch(BASE + "/__scheduled?cron=0+21+*+*+*").catch(() => null);
ok(sch && sch.status === 200, "cron tetikleyicisi (0 21 * * * UTC = 00:00 TSİ) çalıştı");
const today = await call("/api/today");
ok(today.status === 200 && today.data.packNo === cfg.data.packNo, `yeni paket #${today.data?.packNo} yayında`);
await new Promise((r) => setTimeout(r, 1500)); // waitUntil ile tembel kapanış
const y = await call("/api/yesterday");
ok(y.status === 200 && y.data.dayId === saved.dayId, `dünün özeti hazır: ${y.data?.players} oyuncu`, y.data);
ok(y.data.questions.length === 5 && y.data.questions[0].popular.length > 0, `popüler: ${y.data.questions[0].popular.map((p) => p.text + " " + p.share).join(", ")}`);
ok(y.data.questions[0].nobody.length > 0, `kimsenin söylemediği: ${y.data.questions[0].nobody.join(", ")}`);
const p = saved.players[4];
const me = await call(`/api/session/me?sessionId=${p.sid}&playerId=${p.pid}`, { ip: p.ip });
ok(me.data.finalized === true, `dünkü oturum kesinleşti: toplam ${me.data.total} ${me.data.answers.map((a) => a.emoji).join("")}`);
const late = await call("/api/answer", { method: "POST", ip: p.ip, body: { sessionId: p.sid, playerId: p.pid, questionId: 1, text: "x" } });
ok(late.status === 409 || late.status === 404, "dünkü oturuma yeni cevap yazılamıyor", late);
const p7 = saved.players[7];
const me7 = await call(`/api/session/me?sessionId=${p7.sid}&playerId=${p7.pid}`, { ip: p7.ip });
ok(me7.data.answers[0].verdict !== "pending", `incelemedeki cevap gece kapanışında karara bağlandı: ${me7.data.answers[0].verdict}`);
console.log(`\nSonuç: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
