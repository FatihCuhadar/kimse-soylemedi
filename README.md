# Kimse Söylemedi

Türkiye kültürüne dair günlük nadir-cevap tarayıcı oyunu (Pointless / Krillion tarzı). Bu depo oyunu **Vercel Hobby** (Functions + statik dosyalar, kartsız) ve **Turso Free** (libSQL) üzerinde çalışacak şekilde uyarlar. Yerelde Turso hesabı gerekmez: dosya veritabanı (`file:.data/kimse.db`) kullanılır.

Ücretsiz kotanın üzerine çıkınca sistem **ücretlendirmeden durur veya hata verir**; kart takılmaz.

## Yerelde çalıştırma

Gerekenler: Node.js 20+ (hesap yok).

```bash
cp .env.example .env.local   # veya: cp .dev.vars.example .dev.vars
npm install
npm run setup:demo           # şema + bugünün ve dünün 5 sorusu (önizleme skorlarıyla)
npm run dev                  # http://localhost:8787
```

- Oyun: http://localhost:8787
- Yönetim (geç cevap kabulü): http://localhost:8787/admin.html — `ADMIN_TOKEN` (`yerel-admin`)
- Turnstile resmi test anahtarları: sitekey `1x00000000000000000000AA`, secret `…000AA`, istemci token `XXXX.DUMMY.TOKEN.XXXX`

Sadece şema (içeriksiz): `npm run setup`. `vercel dev` hesap istediği için yerel testler `scripts/dev-server.mjs` ile yapılır.

## Testler

```bash
npm test                     # birim (normalize, skor, gün kimliği, hız sınırı, içerik…)
npm run typecheck
# ayrı bir kabukta: npm run dev
npm run e2e                  # 27 senaryo (http://localhost:8787)
# gün değişimi: e2e sonrası dev'i durdurun, sonra
FAKE_NOW=2026-11-25T21:01:00.000Z npm run dev -- --port=8788
node scripts/e2e-daychange.mjs --base=http://localhost:8788
```

`e2e-daychange` cron yolunu (`/__scheduled` ve `/api/cron`) ve “gece yarısından sonra ilk istekte kesinleştir” yolunu doğrular. Geliştirme saatini sabitlemek için `DEV_MODE=1` ve `FAKE_NOW=<ISO, UTC>`.

## Yığın

| Parça | Yerel | Yayın (Fatih kurar; bu dalda deploy yok) |
|---|---|---|
| HTTP + statik | `scripts/dev-server.mjs` (8787) | Vercel Function (`src/vercel-entry.ts` → `api/index.js` ve uç nokta kopyaları) + `public/` |
| Veritabanı | `@libsql/client` `file:.data/kimse.db` | Turso Free, `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` |
| Hız sınırı | `rate_buckets` tablosu (60 istek / 60 sn, IP) | Aynı (Cloudflare Rate Limiting bağlama yok) |
| Günlük cron | `GET/POST /api/cron` veya `/__scheduled` | `vercel.json`: `0 21 * * *` UTC = 00:00 TSİ |
| Yedek kesinleştirme | İlk istekte `finalizeStaleDays` | Aynı (Hobby cron ±59 dk sapabilir) |
| Turnstile | Resmi test anahtarları | Canlı site/secret (Cloudflare hesabı) |

Şema: `migrations/0001_init.sql` + `migrations/0002_rate_buckets.sql`. `npm run db:reset` bunları yerelde uygular. Yayında (Turso) şema ve soru havuzu, veritabanı boşsa ilk API isteğinde veya `POST /api/admin/setup` (`x-admin-token`) ile İstanbul'daki bugünden başlayarak kurulur; mevcut veriye dokunulmaz, demo oyuncu eklenmez. Vercel fonksiyonu `src/vercel-entry.ts` kaynaklı `api/index.js` paketinden üretilir (`npm run build`); aynı paket `/api/config`, `/api/session/start` gibi her uç nokta dosyasına kopyalanır. (Vercel Other yığınında `[[...slug]]` yalnızca tek yol segmenti eşler, bu yüzden çok segmentli yollar ayrı dosya ister.)

## Ortam değişkenleri

Şablon: `.env.example`. Yerelde `.env.local` veya `.dev.vars` (ikisi de git dışı).

| Değişken | Yerel varsayılan | Yayın |
|---|---|---|
| `TURSO_DATABASE_URL` | `file:.data/kimse.db` | Turso `libsql://…turso.io` |
| `TURSO_AUTH_TOKEN` | (boş) | Turso veri tabanı token'ı |
| `TURNSTILE_SITEKEY` / `TURNSTILE_SECRET` | resmi test anahtarları | canlı anahtarlar |
| `SALT_SECRET` | geliştirme tuzu | rastgele uzun sır |
| `ADMIN_TOKEN` | `yerel-admin` | rastgele sır |
| `CRON_SECRET` | (boş; yalnız `DEV_MODE=1`) | Vercel’in cron isteğine eklediği Bearer sır |
| `DEV_MODE` | `1` (`npm run dev`) | **ayarlardan kaldırın / `0`** |
| `MAX_SESSIONS_PER_IP` | 20 | 20 |
| `ALPHA` | 50 | 50 |
| `PENDING_AUTO_ACCEPT_MIN` | 3 | 3 |
| `LLM_ENABLED` / `GROQ_*` | kapalı | isteğe bağlı, kartsız Groq |
| `FAKE_NOW` | yalnız test | koymayın |

## Yayına almak (bu depoda henüz yapılmadı)

Ajan Vercel projesi oluşturmaz, deploy etmez, Turso hesabı açmaz. Adımlar Fatih’te:

1. [Turso](https://turso.tech) ücretsiz hesap (kart gerekmez). Bir veri tabanı oluştur; `TURSO_DATABASE_URL` ve `TURSO_AUTH_TOKEN` değerlerini kopyala.
2. Şemayı uzak tabana uygula: `TURSO_DATABASE_URL=… TURSO_AUTH_TOKEN=… npm run db:reset` ve içerik için `… npm run db:seed` (veya `setup:demo`).
3. Vercel’de **Hobby** ekiple yeni proje aç, bu GitHub reposunun `vercel-port` (veya birleştirilmiş `main`) dalını bağla; **Framework Preset: Other**. Kart istenir veya plan Pro ise dur; ücretli adıma girme.
4. Yukarıdaki ortam değişkenlerini Vercel’e gir (`DEV_MODE` ve `FAKE_NOW` olmasın). `CRON_SECRET` koy — Vercel cron `Authorization: Bearer CRON_SECRET` gönderir.
5. İlk deploy’dan sonra `/api/today` ve anasayfanın açıldığını kontrol et. Hobby günlük cron 1 kez, ±59 dakika; kesinleştirme yine de ilk istekte çalışır.
6. Kotayı aşınca Vercel Hobby dağıtımı duraklatır (ücretlendirmeden, genelde 30 gün bekler); Turso Free tabanı kilitler, fatura kesmez. Kart takma.

## Oyunun kuralları (kısa)

Günde 5 açık uçlu soru, 30 sn, “Bununla kal / Değiştir”. Yanlış, süre, küfür, PII = 0 puan. Nadirlik: \(p(c)=(canlı+α·önceki)/(N+α)\), \(α=50\), puan \(=round(100-33{,}33\cdot\log_{10}(p/0{,}001))\); \(p\le0{,}001\) → 100; en az 5 geçerli cevap. Katmanlar: 💎 ≤%1, 🔥 ≤%5, 🟡 ≤%15, ⚪ >%15. Kalabalık otomatik kabul: ≥3 oturum. Gün kimliği `Europe/Istanbul`.

İçerik: `content/questions.mjs` (17 gün × 5, taslak; 153 belirsiz madde).
