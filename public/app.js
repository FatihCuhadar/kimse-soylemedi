// Kimse Söylemedi — istemci (bağımlılıksız, mobil öncelikli)
const $app = document.getElementById("app");
const LS = window.localStorage;
const DUMMY_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

const state = { config: null, today: null, sessionId: null, idx: 0, results: null, tsToken: null, timer: null };

function playerId() {
  let id = LS.getItem("ks_player");
  if (!id) { id = crypto.randomUUID(); LS.setItem("ks_player", id); }
  return id;
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2200); }

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { "content-type": "application/json", ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.message || (res.status === 404 ? "Sunucu bu adresi bulamadı. Sayfayı yenileyip tekrar dene." : "Bir şeyler ters gitti.");
    throw Object.assign(new Error(msg), { status: res.status, data });
  }
  return data;
}

// ---------- seri (streak) ----------
function addDays(d, n) { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd) + n * 864e5).toISOString().slice(0, 10); }
function getStreak() { try { return JSON.parse(LS.getItem("ks_streak")) || { last: null, streak: 0, best: 0 }; } catch { return { last: null, streak: 0, best: 0 }; } }
function bumpStreak(dayId) {
  const s = getStreak();
  if (s.last === dayId) return s;
  s.streak = s.last === addDays(dayId, -1) ? s.streak + 1 : 1;
  s.best = Math.max(s.best, s.streak); s.last = dayId;
  LS.setItem("ks_streak", JSON.stringify(s));
  return s;
}
function currentStreak(today) { const s = getStreak(); return s.last === today || s.last === addDays(today, -1) ? s.streak : 0; }

// ---------- geri sayım ----------
function startCountdown() {
  const el = document.getElementById("countdown");
  const target = Date.now() + (state.config?.msUntilNext ?? 0);
  const tick = () => {
    const ms = Math.max(0, target - Date.now());
    const h = Math.floor(ms / 36e5), m = Math.floor((ms % 36e5) / 6e4), s = Math.floor((ms % 6e4) / 1e3);
    el.textContent = `Yeni sorulara ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")} (TSİ 00:00)`;
    if (ms <= 0) { el.textContent = "Yeni sorular hazır — sayfayı yenile"; return; }
    setTimeout(tick, 1000);
  };
  tick();
}

// ---------- görünümler ----------
async function viewHome() {
  const t = state.today;
  if (!t) { $app.innerHTML = `<div class="card center"><h2>Bugün soru yok</h2><p class="muted">Editörler yeni seti hazırlıyor.</p></div>`; return; }
  const done = LS.getItem(`ks_done_${t.dayId}`);
  if (done) return viewResults();
  const sid = LS.getItem(`ks_session_${t.dayId}`);
  $app.innerHTML = `
    <div class="card center">
      <span class="pill">#${t.packNo} · ${new Date(t.dayId + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" })}</span>
      <h1>Doğru ama kimsenin aklına gelmeyen cevabı bul</h1>
      <p class="muted">5 soru · soru başına 30 saniye · günde tek oyun. Ne kadar az kişi senin cevabını verirse o kadar çok puan.</p>
      ${sid ? "" : `<div class="ts-box" id="ts"></div>`}
      <button id="start">${sid ? "Kaldığın yerden devam et" : "Başla"}</button>
      <p class="small muted">Seri: 🔥 ${currentStreak(t.dayId)} gün</p>
    </div>
    <div class="card small muted">Örnek: "Türkiye'de bir il" sorusuna <b>İstanbul</b> yazarsan çok kişi yazdığı için az puan alırsın; <b>Kilis</b> gibi az söylenen ama doğru bir cevap 100 puana kadar getirir. Yanlış ya da uydurma cevap 0 puan.</div>`;
  if (!sid) mountTurnstile();
  document.getElementById("start").onclick = startGame;
}

function mountTurnstile() {
  const box = document.getElementById("ts");
  const fallback = setTimeout(() => {
    // Turnstile betiği yüklenemezse (ör. çevrimdışı yerel test) yerelde resmi test token'ı kullanılır.
    if (!state.tsToken && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { state.tsToken = DUMMY_TOKEN; box.innerHTML = `<span class="small muted">Yerel test: bot doğrulaması test anahtarıyla geçildi.</span>`; }
  }, 6000);
  const render = () => {
    if (!window.turnstile) return setTimeout(render, 300);
    window.turnstile.render(box, { sitekey: state.config.sitekey, language: "tr", callback: (tok) => { state.tsToken = tok; clearTimeout(fallback); } });
  };
  render();
}

async function startGame() {
  const btn = document.getElementById("start"); btn.disabled = true;
  const t = state.today;
  try {
    let sid = LS.getItem(`ks_session_${t.dayId}`);
    if (!sid) {
      let tries = 0;
      while (!state.tsToken && tries++ < 40) await new Promise((r) => setTimeout(r, 250));
      const r = await api("/api/session/start", { method: "POST", body: JSON.stringify({ playerId: playerId(), turnstileToken: state.tsToken }) });
      sid = r.sessionId; LS.setItem(`ks_session_${t.dayId}`, sid);
    }
    state.sessionId = sid;
    const me = await api(`/api/session/me?sessionId=${sid}&playerId=${playerId()}`);
    state.idx = me.answers.findIndex((a) => a.verdict === "none");
    if (state.idx === -1) return finishGame();
    viewQuestion();
  } catch (e) { btn.disabled = false; toast(e.message); }
}

function viewQuestion() {
  const t = state.today, q = t.questions[state.idx];
  const startKey = `ks_qstart_${t.dayId}_${q.id}`;
  if (!LS.getItem(startKey)) LS.setItem(startKey, String(Date.now()));
  const started = Number(LS.getItem(startKey));
  const limit = (state.config.timeLimitSec || 30) * 1000;
  $app.innerHTML = `
    <div class="progress">${t.questions.map((_, i) => `<span class="${i < state.idx ? "done" : i === state.idx ? "now" : ""}"></span>`).join("")}</div>
    <div class="card">
      <span class="pill">Soru ${state.idx + 1}/5</span>
      <div class="prompt">${esc(q.prompt)}</div>
      ${q.hint ? `<div class="small muted">${esc(q.hint)}</div>` : ""}
      <div class="timer"><i id="bar" style="width:100%"></i></div>
      <input id="ans" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" maxlength="80" placeholder="Cevabını yaz…" aria-label="Cevap" />
      <div style="height:10px"></div>
      <button id="send">Gönder</button>
      <div id="fb"></div>
    </div>`;
  const input = document.getElementById("ans");
  input.focus();
  let locked = false;
  const bar = document.getElementById("bar");
  clearInterval(state.timer);
  state.timer = setInterval(() => {
    const left = limit - (Date.now() - started);
    bar.style.width = Math.max(0, (left / limit) * 100) + "%";
    if (left <= 0 && !locked) { clearInterval(state.timer); locked = true; submit(true); }
  }, 200);
  const submit = async (timeout = false, confirm = false) => {
    const text = input.value.trim();
    if (!timeout && !text) { input.classList.add("shake"); setTimeout(() => input.classList.remove("shake"), 400); return; }
    document.getElementById("send").disabled = true;
    try {
      const r = await api("/api/answer", { method: "POST", body: JSON.stringify({ sessionId: state.sessionId, playerId: playerId(), questionId: q.id, text: timeout ? "" : text, timeout, confirm, elapsedMs: Date.now() - started }) });
      handleVerdict(r, timeout);
    } catch (e) {
      document.getElementById("send").disabled = false; toast(e.message);
      if (e.status === 409) setTimeout(() => location.reload(), 2000); // gün değişti
    }
  };
  const handleVerdict = (r, timeout) => {
    const fb = document.getElementById("fb");
    const sendBtn = document.getElementById("send");
    if (r.verdict === "rejected") {
      fb.innerHTML = `<div class="feedback bad">${esc(r.message)}</div>`; input.classList.add("shake"); setTimeout(() => input.classList.remove("shake"), 400);
      sendBtn.disabled = false; input.select(); return;
    }
    if (r.verdict === "unknown") {
      fb.innerHTML = `<div class="feedback"><b>Bu cevap listemizde yok.</b><br><span class="small">${esc(r.message)}</span>
        <div class="row" style="margin-top:10px"><button id="keep" class="secondary">Bununla kal</button><button id="change">Değiştir</button></div></div>`;
      document.getElementById("keep").onclick = () => submit(false, true);
      document.getElementById("change").onclick = () => { fb.innerHTML = ""; sendBtn.disabled = false; input.select(); };
      return;
    }
    clearInterval(state.timer); locked = true; input.disabled = true; sendBtn.style.display = "none";
    const cls = r.verdict === "valid" ? "good" : r.verdict === "pending" ? "" : "bad";
    const detail = r.verdict === "valid"
      ? `Oyuncuların <b>${esc(r.percent)}</b>'ü bu cevabı verdi (şimdilik). ${r.matched && r.matched.toLocaleLowerCase("tr") !== input.value.trim().toLocaleLowerCase("tr") ? `<br><span class="small muted">Algılanan: ${esc(r.matched)}</span>` : ""}`
      : r.verdict === "pending" ? esc(r.message) : timeout ? "Süre doldu." : "";
    fb.innerHTML = `<div class="feedback ${cls}"><div class="big">${r.emoji} ${esc(r.label)}${r.points != null ? ` · ${r.points} puan` : ""}</div><div>${detail}</div>
      <div style="height:10px"></div><button id="next">${state.idx < 4 ? "Sonraki soru" : "Sonuçları gör"}</button></div>`;
    document.getElementById("next").onclick = () => { state.idx++; if (state.idx >= 5) finishGame(); else viewQuestion(); };
    document.getElementById("next").focus();
  };
  document.getElementById("send").onclick = () => submit(false);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) submit(false); });
}

async function finishGame() {
  clearInterval(state.timer);
  LS.setItem(`ks_done_${state.today.dayId}`, "1");
  viewResults();
}

async function viewResults() {
  const t = state.today;
  const sid = LS.getItem(`ks_session_${t.dayId}`);
  if (!sid) return viewHome();
  const me = await api(`/api/session/me?sessionId=${sid}&playerId=${playerId()}`);
  const streak = me.total > 0 ? bumpStreak(t.dayId) : getStreak();
  state.results = { ...me, streak: streak.streak };
  const rarest = me.answers.filter((a) => a.verdict === "valid" && a.percent).sort((a, b) => parseFloat(a.percent.slice(1).replace(",", ".")) - parseFloat(b.percent.slice(1).replace(",", ".")))[0];
  $app.innerHTML = `
    <div class="card center">
      <span class="pill">Kimse Söylemedi #${me.packNo} ${me.finalized ? "· kesin" : "· şimdilik"}</span>
      <div class="score" style="margin-top:10px">${me.total}<span style="font-size:1.2rem;color:var(--muted)">/500</span></div>
      <div style="font-size:1.8rem;margin:6px 0">${me.answers.map((a) => a.emoji).join("")}</div>
      ${rarest ? `<div>En nadir cevabın: <b>${esc(rarest.text)}</b> — oyuncuların <b>${esc(rarest.percent)}</b>'ü verdi</div>` : ""}
      <div class="small muted" style="margin-top:6px">🔥 Seri: ${streak.streak} gün · En iyi: ${streak.best}</div>
      ${me.finalized ? "" : `<div class="small muted">Puanlar gün boyunca oynayanlara göre değişir; gece 00:00'da (TSİ) kesinleşir.</div>`}
    </div>
    <div class="card"><ul class="list">${me.answers.map((a) => `
      <li><span class="em">${a.emoji}</span><span class="grow"><span class="small muted">${esc(a.prompt)}</span><br><b>${a.text ? esc(a.text) : "—"}</b> <span class="small muted">${esc(a.label)}${a.percent ? " · " + esc(a.percent) : ""}</span></span><span class="pts">${a.points ?? "?"}</span></li>`).join("")}</ul></div>
    <div class="card">
      <h2>Paylaş</h2>
      <pre class="share" id="sharetext">${esc(shareText(state.results))}</pre>
      <div class="row">
        <button id="copy">Metni kopyala</button>
        <button id="native" class="secondary">Paylaş…</button>
      </div>
      <div style="height:8px"></div>
      <div class="row">
        <button id="pngx" class="secondary">X kartı (1200×675)</button>
        <button id="pngs" class="secondary">Story kartı (1080×1920)</button>
      </div>
    </div>
    <a class="btn secondary" href="#/dun">Dünün cevaplarına bak</a>`;
  document.getElementById("copy").onclick = async () => { await navigator.clipboard?.writeText(shareText(state.results)).catch(() => {}); toast("Kopyalandı"); };
  document.getElementById("native").onclick = async () => {
    const blob = await makeCard(state.results, 1080, 1920);
    const file = new File([blob], `kimse-soylemedi-${me.packNo}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file], text: shareText(state.results) }).catch(() => {});
    else if (navigator.share) navigator.share({ text: shareText(state.results) }).catch(() => {});
    else toast("Bu tarayıcı paylaşımı desteklemiyor; metni kopyala.");
  };
  document.getElementById("pngx").onclick = () => downloadCard(1200, 675, "x");
  document.getElementById("pngs").onclick = () => downloadCard(1080, 1920, "story");
}

function shareText(r) {
  const lines = r.answers.map((a, i) => `${i + 1}. ${a.emoji} ${a.percent ?? (a.verdict === "pending" ? "incelemede" : "—")}`);
  return `Kimse Söylemedi #${r.packNo} · ${r.total}/500\n${r.answers.map((a) => a.emoji).join("")}\n${lines.join("\n")}\n🔥 Seri: ${r.streak} gün\n${location.origin}`;
}

// ---------- PNG kart (istemci tarafı canvas; sunucu maliyeti yok) ----------
const TIER_COLOR = { elmas: "#3a86ff", ates: "#e85d04", iyi: "#f4a261", yaygin: "#cfc8bb", gecersiz: "#3d3d3d", inceleme: "#8d99ae" };
function drawMark(ctx, tier, x, y, r) {
  ctx.fillStyle = TIER_COLOR[tier] || "#999";
  ctx.beginPath();
  if (tier === "elmas") { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); }
  else if (tier === "gecersiz") { ctx.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6); }
  else ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
  ctx.closePath(); ctx.fill();
}
async function makeCard(r, W, H) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#14213d"); g.addColorStop(1, "#3a0ca3");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const story = H > W;
  const u = story ? W / 1080 : H / 675;
  ctx.fillStyle = "#fff"; ctx.textBaseline = "alphabetic";
  const font = (w, s) => `${w} ${Math.round(s * u)}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
  let y = story ? 420 * u : 110 * u; const x0 = story ? 90 * u : 70 * u;
  ctx.font = font(800, story ? 76 : 56); ctx.fillText("Kimse Söylemedi", x0, y);
  ctx.font = font(500, story ? 40 : 30); ctx.fillStyle = "#c9d1ff"; ctx.fillText(`#${r.packNo} · Türkiye'nin nadir cevap oyunu`, x0, y + 56 * u);
  y += story ? 330 * u : 200 * u;
  ctx.fillStyle = "#fff"; ctx.font = font(900, story ? 220 : 150); ctx.fillText(String(r.total), x0, y);
  const tw = ctx.measureText(String(r.total)).width;
  ctx.font = font(600, story ? 64 : 44); ctx.fillStyle = "#c9d1ff"; ctx.fillText("/500", x0 + tw + 16 * u, y);
  y += story ? 170 * u : 70 * u;
  const size = story ? 70 * u : 46 * u; const gap = story ? 40 * u : 26 * u;
  r.answers.forEach((a, i) => {
    const cx = x0 + size / 2 + i * (size + gap);
    drawMark(ctx, a.tier, cx, y, size / 2);
    ctx.fillStyle = "#fff"; ctx.font = font(700, story ? 30 : 22); ctx.textAlign = "center";
    ctx.fillText(a.percent ?? (a.tier === "inceleme" ? "?" : "—"), cx, y + size / 2 + (story ? 50 : 34) * u);
    ctx.textAlign = "left";
  });
  y += story ? 220 * u : 120 * u;
  ctx.fillStyle = "#ffd166"; ctx.font = font(700, story ? 48 : 32); ctx.fillText(`Seri: ${r.streak} gün`, x0, y);
  if (story) {
    y += 170 * u;
    const legend = [["elmas", "≤ %1"], ["ates", "≤ %5"], ["iyi", "≤ %15"], ["yaygin", "> %15"]];
    ctx.font = font(500, 34);
    legend.forEach(([t, l], i) => { const lx = x0 + i * 230 * u; drawMark(ctx, t, lx + 18 * u, y - 12 * u, 18 * u); ctx.fillStyle = "#c9d1ff"; ctx.fillText(l, lx + 48 * u, y); });
  }
  ctx.fillStyle = "#c9d1ff"; ctx.font = font(500, story ? 38 : 26);
  ctx.fillText("Sen daha nadirini bulabilir misin?", x0, H - (story ? 220 : 60) * u);
  ctx.fillText(location.host, x0, H - (story ? 160 : 24) * u);
  return await new Promise((res) => c.toBlob(res, "image/png"));
}
async function downloadCard(W, H, tag) {
  const blob = await makeCard(state.results, W, H);
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `kimse-soylemedi-${state.results.packNo}-${tag}.png`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
window.__ksMakeCard = makeCard; // ekran görüntüsü testleri için
Object.defineProperty(window, "__ksState", { get: () => state.results });

async function viewYesterday() {
  $app.innerHTML = `<p class="muted center">Yükleniyor…</p>`;
  try {
    const d = await api(`/api/yesterday`);
    $app.innerHTML = `
      <div class="card center"><span class="pill">#${d.packNo} · ${new Date(d.dayId + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long" })}</span>
      <h1>Dünün cevapları</h1><p class="muted">${d.players} oyuncu · yüzdeler kesinleşmiş paylardır</p></div>
      ${d.questions.map((q) => `
      <div class="card"><div class="prompt" style="font-size:1.1rem">${esc(q.prompt)}</div>
        <div class="small muted">En çok verilenler</div>
        <div class="chips">${q.popular.map((p) => `<span class="chip">${esc(p.text)} <b>${esc(p.share)}</b></span>`).join("") || "—"}</div>
        <div class="small muted" style="margin-top:8px">En nadir doğrular</div>
        <div class="chips">${q.rarest.map((p) => `<span class="chip">💎 ${esc(p.text)} <b>${esc(p.share)}</b></span>`).join("") || "—"}</div>
        ${q.nobody.length ? `<div class="small muted" style="margin-top:8px">Kimsenin aklına gelmeyenler</div><div class="chips">${q.nobody.map((n) => `<span class="chip">${esc(n)}</span>`).join("")}</div>` : ""}
      </div>`).join("")}
      <p class="small muted center">Listede yalnızca editör onaylı cevaplar gösterilir.</p>`;
  } catch (e) { $app.innerHTML = `<div class="card center"><h2>Henüz özet yok</h2><p class="muted">${esc(e.message)}</p></div>`; }
}

function viewHow() {
  $app.innerHTML = `<div class="card"><h2>Nasıl oynanır?</h2><ul>
    <li>Her gün gece 00:00'da (Türkiye saati) 5 yeni soru gelir. Herkes aynı soruları görür.</li>
    <li>Her soruya 30 saniyede tek cevap yaz. Doğru olmalı ama ne kadar az kişi aynı cevabı verirse o kadar çok puan alırsın.</li>
    <li>Puan: oyuncuların %10'u verdiyse ~33, %1'i ~67, %0,1'i ve altı 100 puan. Yanlış, uydurma, küfürlü cevap ya da süre dolması 0 puan.</li>
    <li>Yazım hataları, Türkçe karakterler (ı/i, ş/s…) ve büyük/küçük harf affedilir.</li>
    <li>Listemizde olmayan bir cevabı "Bununla kal" diyerek incelemeye gönderebilirsin; en az 3 farklı oyuncu verirse ya da editör onaylarsa gece yarısı puanlanır.</li>
    <li>Gün içinde gördüğün yüzdeler "şimdilik"tir; gün başında tahmini dağılımla başlar, oynayanlar arttıkça gerçeğe yaklaşır ve gece yarısı kesinleşir.</li>
    <li>Siyaset, din ve etnik köken soruları sorulmaz.</li></ul></div>`;
}

function viewKvkk() {
  $app.innerHTML = `<div class="card"><h2>KVKK Aydınlatma Metni (taslak)</h2>
    <p><b>Veri sorumlusu:</b> Kimse Söylemedi (bireysel, ticari olmayan proje). İletişim: [e-posta eklenecek].</p>
    <p><b>Toplanmayanlar:</b> Ad, e-posta, telefon, konum, reklam çerezi ve üyelik bilgisi toplanmaz.</p>
    <p><b>İşlenenler ve amaçları:</b></p><ul>
      <li>Tarayıcınızın yerel deposunda rastgele bir oyuncu kimliği, oyun ilerlemeniz ve seriniz saklanır (sunucuya gönderilmez, yalnızca kimliğin günlük tuzlu özeti gönderilir).</li>
      <li>Günde tek oyun kuralı ve bot saldırılarını önlemek için IP adresiniz <b>ham olarak saklanmadan</b>, her gün değişen gizli bir tuzla tek yönlü özet (hash) hâline getirilir. Bu özet başka bir günle eşleştirilemez.</li>
      <li>Yazdığınız cevap metinleri puanlama ve "Dünün Cevapları" istatistiği için anonim olarak saklanır. Lütfen cevap alanına kişisel veri yazmayın; telefon, e-posta ve bağlantılar otomatik reddedilir.</li>
      <li>Bot doğrulaması için Cloudflare Turnstile kullanılır; Cloudflare'in kendi gizlilik politikası geçerlidir.</li></ul>
    <p><b>Hukuki sebep:</b> KVKK m.5/2-f (meşru menfaat: oyunun adil işletilmesi ve kötüye kullanımın önlenmesi).</p>
    <p><b>Saklama süresi:</b> Oturum özetleri ve cevaplar en fazla 90 gün saklanır; istatistikler yalnızca toplu sayılar olarak tutulur.</p>
    <p><b>Haklarınız (KVKK m.11):</b> Bilgi talep etme, düzeltme, silme ve itiraz haklarınızı yukarıdaki iletişim adresinden kullanabilirsiniz. Tarayıcı verilerinizi silerek yerel kayıtları dilediğiniz an kaldırabilirsiniz.</p>
    <p class="small muted">Bu metin taslaktır; yayına almadan önce bir hukukçuya kontrol ettirilmelidir.</p></div>`;
}

async function route() {
  const h = location.hash.replace(/^#/, "") || "/";
  if (h === "/dun") return viewYesterday();
  if (h === "/kvkk") return viewKvkk();
  if (h === "/nasil") return viewHow();
  return viewHome();
}

async function boot() {
  try {
    state.config = await api("/api/config");
    startCountdown();
    state.today = await api("/api/today").catch(() => null);
  } catch (e) { $app.innerHTML = `<div class="card center"><h2>Bağlantı sorunu</h2><p class="muted">${esc(e.message)}</p></div>`; return; }
  window.addEventListener("hashchange", route);
  route();
}
boot();
