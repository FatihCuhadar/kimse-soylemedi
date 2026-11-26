# Kimse Söylemedi

Türkiye'ye dair günlük 5 açık uçlu soru. Amaç: **doğru ama en az kişinin verdiği** cevabı bulmak (Pointless / Krillion tarzı, Türkiye kültürüne özel).

Bu depo **yalnızca yerelde** çalışacak şekilde kuruldu: hiçbir hesap, uzak depo, kart ya da yayın yok. Cloudflare Workers + D1 + statik ön yüz, `wrangler dev` içindeki Miniflare ile tamamen yerelde çalışır (Cloudflare hesabı gerekmez).

## Hızlı başlangıç (yerel)

```bash
cd /workspace/kimse-soylemedi
npm install
npm run setup:demo    # yerel D1'i sıfırlar, 17 günlük soru havuzunu yükler (+ dünkü güne 40 simüle oyuncu)
npm run dev           # http://localhost:8787  (yönetim: http://localhost:8787/admin.html, anahtar: yerel-admin)
```

- Demo verisi istemiyorsan: `npm run setup` (yalnızca soru havuzu).
- Soru havuzu, kurulum gününün **bir gün öncesinden** başlar; böylece "Dünün cevapları" hemen görünür. 17 gün sonra `npm run setup` ile tarihleri yeniden kaydır.
- Gizli değerler `.dev.vars` dosyasında (git'e girmez). Şablon: `.dev.vars.example`.

## Testler

```bash
npm test              # birim testleri (normalizasyon, yazım hatası, puanlama, gün değişimi, küfür filtresi, içerik denetimi)
npm run typecheck     # TypeScript
npm run e2e           # çalışan dev sunucusuna karşı 8+ sahte oyunculu uçtan uca test
npm run shots         # Playwright ile mobil ekran görüntüleri → ../kimse-soylemedi-shots
```

Gün değişimi uçtan uca testi (sunucuyu "yarın 00:01 TSİ"ye kurar):

```bash
npm run e2e   # önce bugünü oyna (oturumları .seed/e2e-players.json'a yazar)
# dev sunucusunu durdur, sonra:
npx wrangler dev --local --port 8788 --test-scheduled --var FAKE_NOW:$(node -e 'const d=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date());console.log(new Date(d+"T21:01:00Z").toISOString())')
npm run e2e:daychange
```

## Mimari

```
Tarayıcı (public/: index.html, app.js, style.css, admin.html)
   │  statik dosyalar: Workers Static Assets (ücretsiz, istek kotasına sayılmaz)
   ▼
Worker (src/worker.ts)  ── /api/* ──►  D1 (SQLite)  migrations/0001_init.sql
   │  Turnstile doğrulama (resmi test anahtarları yerelde)
   │  Rate Limiting binding (dakikada 60 istek / IP özeti)
   │  Hakem adaptörü (src/lib/judge.ts): anahtar yoksa NullJudge → "İncelemede" kuyruğu
   └─ Cron "0 21 * * *" (UTC) = 00:00 TSİ → günü kapat, kesin puanları yaz, "Dünün cevapları" özetini üret
```

| Dosya | Görev |
|---|---|
| `src/lib/normalize.ts` | Türkçe küçük harf (İ/ı), kesme işareti eki, ASCII katlama (ç/ğ/ı/ö/ş/ü), çoğul eki |
| `src/lib/fuzzy.ts` | Damerau-Levenshtein yazım toleransı (≤4 harf: 0, ≤8: 1, üstü: 2 hata), tek aday şartı, `~` içerme eşleşmesi |
| `src/lib/scoring.ts` | Nadirlik `p = (canlı + α·prior) / (N + α)`, α=50; puan `100 − 33,3·log10(p/0,001)`, 5–100 |
| `src/lib/time.ts` | Europe/Istanbul gün kimliği, gece yarısı, cron'da kapatılacak gün |
| `src/lib/moderation.ts` | Küfür (tam kelime + önek + leet), telefon/TCKN/e-posta/link/@etiket engeli |
| `src/lib/judge.ts` | LLM hakem adaptörü (Groq OpenAI uyumlu uç; varsayılan kapalı) |
| `content/questions.mjs` | 17 gün × 5 soru; `Kanonik|alias=ağırlık`, `?` = editör kontrolü gerekli, `=0` = bilinen yanlış |
| `scripts/seed.mjs` | İçeriği `.seed/seed.sql`'e çevirir |

## Kesinleşen kararlar (özet)

1. **Barındırma:** Tek Worker (statik + API) `*.workers.dev` alt alan adında. `pages.dev` ve `vercel.app` Türkiye'de erişim engeli haberleri olduğu için ana adres yapılmayacak. Yayından önce TR operatörlerinden (Türk Telekom, Turkcell, Vodafone, Superonline) erişim testi şart; yedek olarak GitHub Pages aynası.
2. **Süre ve geçersiz cevap:** Soru başına 30 sn. Küfür/kişisel veri anında geri döner, tekrar yazılabilir. Listede olmayan cevapta oyuncuya "Bununla kal / Değiştir" sorulur (Krillion/Wonderhop'taki "geçerli cevabım reddedildi" şikâyetine karşı).
3. **Soğuk başlangıç ve puan:** Editör ağırlıklarından prior + canlı sayım (α=50). Gün içi puan "şimdilik", 00:00 TSİ'de kesinleşir. İncelemedeki cevap en az 3 farklı oyuncu verirse otomatik kabul; editör sonradan kabul ederse gün yeniden puanlanır.
4. **LLM hakem:** Adaptör hazır, varsayılan kapalı. Anahtar konursa Groq ücretsiz katman (kart yok); kota dolarsa hata verip "İncelemede"ye düşer, asla ücret çıkmaz.
5. **GitHub:** Depo **özel (private)** açılmalı; cevap listeleri herkese açık olursa oyun bozulur.

## Bilinen sınırlamalar (dürüst liste)

- Süre sınırı istemci tarafında; sunucu yalnızca `elapsedMs` kaydeder. Kararlı bir hileci yanıtları Google'layabilir (tüm bu tür oyunlarda ortak sorun).
- Kalabalık otomatik kabulü (≥3 oyuncu) koordineli yanlış cevapları kabul edebilir; editörün günlük kuyruğa bakması gerekir.
- Cevap listeleri ilk taslak: 2843 kanonik cevabın 153'ü "kontrol gerekli" (`?`) işaretli. Yayından önce bir editör okumalı.
- Turnstile doğrulaması ağ ister; yerelde ağ yoksa yalnızca resmi test token'ı kabul edilir.
- Wrangler'ın yerel Rate Limiting simülasyonu çalışıyor; canlıda limit konum başına ve "yaklaşık"tır (Cloudflare belgesi).
- LLM hakemi gerçek bir anahtarla denenmedi (hesap açılmadı).
- Oyuncu kimliği tarayıcıdadır; gizli sekme ile ikinci oyun mümkündür (Turnstile + IP başına günlük 20 oturum sınırı yavaşlatır, engellemez). Türkiye'de mobil operatörler CGNAT kullandığı için IP sınırı bilerek gevşek.

## İleride: GitHub (özel depo)

Bu klasörde yalnızca yerel git var, uzak depo yok. Fatih GitHub'ı açtığında:

```bash
# GitHub'da PRIVATE boş depo oluştur (README eklemeden), sonra:
git remote add origin git@github.com:<kullanici>/kimse-soylemedi.git
git push -u origin main
```

GitHub Actions özel depolarda ücretsiz planda aylık kota ile çalışır; harcama limiti varsayılan $0'da kalmalı (aşımda iş durur, ücret çıkmaz).

## İleride: Cloudflare (kartsız ücretsiz plan)

```bash
npx wrangler login                        # ücretsiz Cloudflare hesabı; kart eklemeyin
npx wrangler d1 create kimse-soylemedi    # çıktıdaki database_id'yi wrangler.jsonc'ye yaz
npx wrangler d1 migrations apply DB --remote
node scripts/seed.mjs --start=YYYY-MM-DD && npx wrangler d1 execute DB --remote --file=.seed/seed.sql
npx wrangler secret put TURNSTILE_SECRET  # Turnstile panelinden gerçek anahtar (ücretsiz)
npx wrangler secret put SALT_SECRET       # uzun rastgele değer
npx wrangler secret put ADMIN_TOKEN       # uzun rastgele değer
# wrangler.jsonc: TURNSTILE_SITEKEY'i gerçek site anahtarıyla değiştir, DEV_MODE'u .dev.vars dışında ASLA açma
npx wrangler deploy                       # → https://kimse-soylemedi.<hesap>.workers.dev
```

Ücretsiz planda kota aşımı ücret değil hata üretir (Workers: günlük 100.000 istek; D1: günlük 5M okuma / 100K yazma). Kaynaklar ve hesaplar plan sayfasında.

Opsiyonel LLM hakem: `npx wrangler secret put GROQ_API_KEY` ve `LLM_ENABLED=1` (Groq ücretsiz katman, kart gerekmez).

## KVKK

Aydınlatma metni taslağı uygulamada `#/kvkk` adresinde. Yayından önce hukukçu kontrolü önerilir.
