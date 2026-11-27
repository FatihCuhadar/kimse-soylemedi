// src/lib/normalize.ts
var ASCII_FOLD = {
  \u00E7: "c",
  \u011F: "g",
  \u0131: "i",
  \u00F6: "o",
  \u015F: "s",
  \u00FC: "u",
  \u00E2: "a",
  \u00EE: "i",
  \u00FB: "u",
  \u00E9: "e",
  \u00E8: "e",
  \u00EB: "e",
  \u00E1: "a",
  \u00E0: "a",
  \u00E4: "a",
  \u00ED: "i",
  \u00EC: "i",
  \u00F3: "o",
  \u00F2: "o",
  \u00FA: "u",
  \u00F9: "u",
  \u00F1: "n"
};
function trLower(input) {
  return input.normalize("NFC").toLocaleLowerCase("tr-TR");
}
function cleanText(input) {
  let s = trLower(input ?? "");
  s = s.replace(/['’`´]\p{L}*/gu, "");
  s = s.replace(/[^\p{L}\p{N}\s]/gu, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}
function asciiFold(input) {
  let out = "";
  for (const ch of input) out += ASCII_FOLD[ch] ?? ch;
  return out.normalize("NFD").replace(/\p{M}/gu, "");
}
function matchKey(input) {
  return asciiFold(cleanText(input)).replace(/\s+/g, "");
}
function stripPlural(key) {
  if (key.length >= 6 && /(ler|lar)$/.test(key)) return key.slice(0, -3);
  return key;
}
function candidateKeys(input) {
  const k = matchKey(input);
  const keys = [k];
  const p = stripPlural(k);
  if (p !== k) keys.push(p);
  return keys;
}

// src/lib/fuzzy.ts
function editDistance(a, b, max = 3) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const n = a.length, m = b.length;
  let prev2 = new Array(m + 1).fill(0);
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[m];
}
function allowedTypos(len) {
  if (len <= 4) return 0;
  if (len <= 8) return 1;
  return 2;
}
function matchAnswer(input, aliases) {
  const keys = candidateKeys(input);
  if (!keys[0]) return { kind: "none" };
  const exactMap = /* @__PURE__ */ new Map();
  const containsList = [];
  for (const a of aliases) {
    if (a.key.startsWith("~")) containsList.push(a);
    else {
      exactMap.set(a.key, a.canonicalId);
      const p = stripPlural(a.key);
      if (!exactMap.has(p)) exactMap.set(p, a.canonicalId);
    }
  }
  for (const k of keys) {
    const id = exactMap.get(k);
    if (id !== void 0) return { kind: "exact", canonicalId: id, via: k };
  }
  const key = keys[0];
  const limit = allowedTypos(key.length);
  if (limit > 0) {
    let best = limit + 1;
    let bestIds = /* @__PURE__ */ new Set();
    let bestVia = "";
    for (const [k, id] of exactMap) {
      if (k.length < 3) continue;
      const lim = Math.min(limit, allowedTypos(k.length));
      if (lim === 0) continue;
      const d = editDistance(key, k, lim);
      if (d > lim) continue;
      if (d < best) {
        best = d;
        bestIds = /* @__PURE__ */ new Set([id]);
        bestVia = k;
      } else if (d === best) bestIds.add(id);
    }
    if (bestIds.size === 1) return { kind: "fuzzy", canonicalId: [...bestIds][0], via: bestVia, distance: best };
    if (bestIds.size > 1) return { kind: "ambiguous", candidates: [...bestIds] };
  }
  const hits = /* @__PURE__ */ new Set();
  let via = "";
  for (const a of containsList) {
    const needle = a.key.slice(1);
    if (needle && key.includes(needle)) {
      hits.add(a.canonicalId);
      via = a.key;
    }
  }
  if (hits.size === 1) return { kind: "contains", canonicalId: [...hits][0], via };
  if (hits.size > 1) return { kind: "ambiguous", candidates: [...hits] };
  return { kind: "none" };
}

// src/lib/moderation.ts
var LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };
var EXACT = /* @__PURE__ */ new Set([
  "amk",
  "aq",
  "amq",
  "mk",
  "oc",
  "o\xE7",
  "pi\xE7",
  "pic",
  "sik",
  "sikik",
  "g\xF6t",
  "got",
  "g\xF6t\xFC",
  "yarak",
  "yarrak",
  "pu\u015Ft",
  "pust",
  "ibne",
  "gavat",
  "kahpe",
  "s\xFCrt\xFCk",
  "surtuk",
  "kaltak",
  "yav\u015Fak",
  "yavsak",
  "amc\u0131k",
  "amcik",
  "orospu",
  "orosbu",
  "pezevenk",
  "\u015Ferefsiz",
  "serefsiz",
  "dalyarak",
  "siktir",
  "sokuk"
]);
var PREFIX = [
  "orospu",
  "orosbu",
  "siktir",
  "sikerim",
  "sikeyim",
  "sikim",
  "siki\u015F",
  "sikis",
  "yarra\u011F",
  "yarrak",
  "am\u0131na",
  "amina",
  "amc\u0131k",
  "amcik",
  "pezeven",
  "\u015Ferefsiz",
  "serefsiz",
  "kahpe",
  "ibneli",
  "g\xF6tveren",
  "gotveren",
  "yav\u015Fak",
  "yavsak",
  "dalyarr",
  "dalyarak",
  "pu\u015Ftt",
  "kalta\u011F",
  "s\xFCrt\xFC\u011F",
  "hassiktir",
  "anan",
  "anan\u0131",
  "anan\u0131z\u0131",
  "bac\u0131n\u0131"
];
var PII_PATTERNS = [
  /(\+?90|0)?\s*5\d{2}\s*\d{3}\s*\d{2}\s*\d{2}/,
  // TR cep telefonu
  /\b\d{11}\b/,
  // TCKN benzeri 11 hane
  /[\w.+-]+@[\w-]+\.[\w.]+/,
  // e-posta
  /(https?:\/\/|www\.)\S+/i,
  // link
  /@[a-z0-9_]{3,}/i
  // kullanıcı adı etiketi
];
function deleet(s) {
  let out = "";
  for (const ch of s) out += LEET[ch] ?? ch;
  return out;
}
function moderate(raw) {
  const text = (raw ?? "").trim();
  if (!text) return { ok: false, reason: "empty" };
  if (text.length > 80) return { ok: false, reason: "too_long" };
  for (const re of PII_PATTERNS) if (re.test(text)) return { ok: false, reason: "pii" };
  const lowered = deleet(trLower(text));
  const squashed = lowered.replace(/(\p{L})\1{2,}/gu, "$1");
  const tokens = squashed.split(/[^\p{L}]+/u).filter(Boolean);
  const joined = tokens.join("");
  for (const t of tokens) {
    if (EXACT.has(t)) return { ok: false, reason: "profanity" };
    if (PREFIX.some((p) => t.startsWith(p) && !(p === "anan" && t === "ananas"))) return { ok: false, reason: "profanity" };
  }
  if (tokens.length >= 3 && tokens.every((t) => t.length === 1) && PREFIX.some((p) => joined.startsWith(p))) {
    return { ok: false, reason: "profanity" };
  }
  return { ok: true };
}

// src/lib/judge.ts
var QuotaExceededError = class extends Error {
};
var NullJudge = class {
  name = "none";
  available = false;
  async judge() {
    throw new QuotaExceededError("LLM hakem yap\u0131land\u0131r\u0131lmad\u0131");
  }
};
var OpenAICompatibleJudge = class {
  constructor(name, baseUrl, apiKey, model) {
    this.name = name;
    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
    this.model = model;
  }
  name;
  baseUrl;
  apiKey;
  model;
  available = true;
  async judge(req) {
    const system = 'T\xFCrk\xE7e bir bilgi oyununun hakemisin. Her cevap i\xE7in yaln\u0131zca JSON d\xF6nd\xFCr. valid: cevap soruya ger\xE7ekten uyuyor mu (uydurma veya alakas\u0131zsa false). sameAs: listedeki bir cevab\u0131n yaz\u0131m fark\u0131/e\u015F anlaml\u0131s\u0131ysa o cevab\u0131n ayn\u0131s\u0131, de\u011Filse null. offensive: k\xFCf\xFCr, hakaret, ki\u015Fi hedefleme, siyaset/din/etnik k\xF6ken i\xE7eriyorsa true. Bi\xE7im: {"verdicts":[{"answer":"...","valid":true,"sameAs":null,"offensive":false,"reason":"k\u0131sa"}]}';
    const user = JSON.stringify({ soru: req.prompt, liste: req.knownCanonicals.slice(0, 200), cevaplar: req.answers });
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: system }, { role: "user", content: user }]
      })
    });
    if (res.status === 429) throw new QuotaExceededError("LLM kotas\u0131 doldu (429)");
    if (!res.ok) throw new Error(`LLM hata: ${res.status}`);
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(content);
    return Array.isArray(parsed.verdicts) ? parsed.verdicts : [];
  }
};
function createJudge(env) {
  if (env.LLM_ENABLED === "1" && env.GROQ_API_KEY) {
    return new OpenAICompatibleJudge("groq", "https://api.groq.com/openai/v1", env.GROQ_API_KEY, env.GROQ_MODEL || "openai/gpt-oss-20b");
  }
  return new NullJudge();
}

// src/lib/scoring.ts
var DEFAULT_ALPHA = 50;
var MIN_VALID_POINTS = 5;
function rarity({ liveCount, totalPlayers, prior, alpha = DEFAULT_ALPHA }) {
  const a = Math.max(0, alpha);
  const denom = totalPlayers + a;
  if (denom <= 0) return 0;
  const p = (liveCount + a * Math.max(0, prior)) / denom;
  return Math.min(1, Math.max(0, p));
}
function pointsFor(p) {
  if (!(p > 1e-3)) return 100;
  const pts = Math.round(100 - 100 / 3 * Math.log10(p / 1e-3));
  return Math.max(MIN_VALID_POINTS, Math.min(100, pts));
}
function tierFor(p, verdict) {
  if (verdict === "pending") return "inceleme";
  if (verdict !== "valid" || p === null) return "gecersiz";
  if (p <= 0.01) return "elmas";
  if (p <= 0.05) return "ates";
  if (p <= 0.15) return "iyi";
  return "yaygin";
}
var TIER_EMOJI = {
  elmas: "\u{1F48E}",
  ates: "\u{1F525}",
  iyi: "\u{1F7E1}",
  yaygin: "\u26AA",
  gecersiz: "\u2B1B",
  inceleme: "\u23F3"
};
var TIER_LABEL = {
  elmas: "Kimse S\xF6ylemedi!",
  ates: "\xC7ok nadir",
  iyi: "\u0130yi se\xE7im",
  yaygin: "Herkes s\xF6yledi",
  gecersiz: "Ge\xE7ersiz",
  inceleme: "\u0130ncelemede"
};
function formatPercent(p) {
  const v = p * 100;
  const digits = v < 0.1 ? 2 : v < 10 ? 1 : 0;
  return "%" + v.toFixed(digits).replace(".", ",");
}
function priorsFromWeights(weights) {
  let sum = 0;
  for (const w of weights.values()) sum += Math.max(0, w);
  const out = /* @__PURE__ */ new Map();
  for (const [id, w] of weights) out.set(id, sum > 0 ? Math.max(0, w) / sum : 0);
  return out;
}

// content/questions.mjs
var IL = "Adana Ad\u0131yaman Afyonkarahisar|afyon A\u011Fr\u0131 Amasya Ankara=40 Antalya=25 Artvin Ayd\u0131n Bal\u0131kesir Bilecik Bing\xF6l Bitlis Bolu Burdur Bursa=15 \xC7anakkale \xC7ank\u0131r\u0131 \xC7orum Denizli Diyarbak\u0131r Edirne Elaz\u0131\u011F Erzincan Erzurum Eski\u015Fehir Gaziantep|antep Giresun G\xFCm\xFC\u015Fhane Hakkari|hakk\xE2ri Hatay Isparta Mersin|i\xE7el \u0130stanbul=60 \u0130zmir=40 Kars Kastamonu Kayseri K\u0131rklareli K\u0131r\u015Fehir Kocaeli|izmit Konya=15 K\xFCtahya Malatya Manisa Kahramanmara\u015F|mara\u015F Mardin Mu\u011Fla Mu\u015F Nev\u015Fehir Ni\u011Fde Ordu Rize Sakarya|adapazar\u0131 Samsun Siirt Sinop Sivas Tekirda\u011F Tokat Trabzon=10 Tunceli \u015Eanl\u0131urfa|urfa U\u015Fak Van Yozgat Zonguldak Aksaray Bayburt Karaman K\u0131r\u0131kkale Batman \u015E\u0131rnak Bart\u0131n Ardahan I\u011Fd\u0131r Yalova Karab\xFCk Kilis Osmaniye D\xFCzce".split(" ");
var IST_ILCE = "Adalar Arnavutk\xF6y Ata\u015Fehir Avc\u0131lar Ba\u011Fc\u0131lar Bah\xE7elievler Bak\u0131rk\xF6y=20 Ba\u015Fak\u015Fehir Bayrampa\u015Fa Be\u015Fikta\u015F=30 Beykoz Beylikd\xFCz\xFC Beyo\u011Flu=20 B\xFCy\xFCk\xE7ekmece \xC7atalca \xC7ekmek\xF6y Esenler Esenyurt Ey\xFCpsultan|ey\xFCp Fatih=15 Gaziosmanpa\u015Fa G\xFCng\xF6ren Kad\u0131k\xF6y=45 Ka\u011F\u0131thane Kartal K\xFC\xE7\xFCk\xE7ekmece Maltepe Pendik Sancaktepe Sar\u0131yer Silivri Sultanbeyli Sultangazi \u015Eile \u015Ei\u015Fli=20 Tuzla \xDCmraniye \xDCsk\xFCdar=35 Zeytinburnu".split(" ");
var IST_SEMT = [
  ...IST_ILCE,
  "Moda=8",
  "Cihangir=8",
  "Kuzguncuk=6",
  "Bebek=10",
  "Ortak\xF6y=10",
  "Balat=10",
  "Fener",
  "Karak\xF6y=6",
  "Galata=6",
  "Ni\u015Fanta\u015F\u0131=8",
  "Te\u015Fvikiye",
  "Arnavutk\xF6y (Be\u015Fikta\u015F)|arnavutk\xF6y be\u015Fikta\u015F",
  "Kurtulu\u015F",
  "Ferik\xF6y",
  "Tarlaba\u015F\u0131",
  "Tophane",
  "Cibali",
  "Samatya=3",
  "Kumkap\u0131",
  "Yedikule",
  "Ayvansaray",
  "Karag\xFCmr\xFCk",
  "Vefa",
  "S\xFCleymaniye",
  "Sultanahmet=6",
  "Emin\xF6n\xFC=5",
  "Kocamustafapa\u015Fa",
  "\xC7engelk\xF6y",
  "Kandilli",
  "Vanik\xF6y",
  "Beylerbeyi",
  "Kanl\u0131ca",
  "Anadoluhisar\u0131",
  "Rumelihisar\u0131",
  "Emirgan",
  "\u0130stinye",
  "Yenik\xF6y",
  "Tarabya",
  "Rumelikava\u011F\u0131",
  "Anadolukava\u011F\u0131",
  "Fenerbah\xE7e",
  "Caddebostan=4",
  "G\xF6ztepe",
  "Erenk\xF6y",
  "Suadiye",
  "Ba\u011Fdat Caddesi|ba\u011Fdat cad",
  "Yelde\u011Firmeni",
  "Hasanpa\u015Fa",
  "Fikirtepe",
  "Ac\u0131badem",
  "Ko\u015Fuyolu",
  "Levent=5",
  "Etiler=5",
  "Mecidiyek\xF6y=5",
  "Gayrettepe",
  "Kuru\xE7e\u015Fme",
  "Dolapdere",
  "Kas\u0131mpa\u015Fa",
  "Hask\xF6y",
  "S\xFCtl\xFCce",
  "Florya",
  "Ye\u015Filk\xF6y",
  "Atak\xF6y",
  "Bostanc\u0131",
  "Kozyata\u011F\u0131",
  "Salacak",
  "Harem",
  "Pa\u015Fabah\xE7e",
  "\xC7ubuklu",
  "Baltaliman\u0131",
  "Kire\xE7burnu",
  "B\xFCy\xFCkdere",
  "Zekeriyak\xF6y",
  "Kilyos",
  "Polonezk\xF6y",
  "Cevizli",
  "Dragos",
  "Heybeliada",
  "B\xFCy\xFCkada",
  "Burgazada",
  "K\u0131nal\u0131ada",
  "Taksim=8",
  "\u015Ei\u015Fhane",
  "Kabata\u015F",
  "Aksaray",
  "Laleli",
  "Beyaz\u0131t",
  "\xC7apa",
  "F\u0131nd\u0131kzade",
  "Topkap\u0131",
  "Cerrahpa\u015Fa",
  "Haseki",
  "Kuledibi"
];
var DAYS = [
  // ---------- Gün 1 ----------
  [
    {
      q: "Kahvalt\u0131da olup kimsenin pek sevmedi\u011Fi bir \u015Fey",
      hint: "Kahvalt\u0131 sofras\u0131nda bulunan herhangi bir \u015Fey ge\xE7erli.",
      a: [
        "Zeytin|siyah zeytin|ye\u015Fil zeytin=20",
        "Ha\u015Flanm\u0131\u015F yumurta|ha\u015Flama yumurta|rafadan=12",
        "Lor peyniri|lor=10",
        "Tulum peyniri|tulum=6",
        "Salatal\u0131k|h\u0131yar=8",
        "Domates=4",
        "Re\xE7el=6",
        "Bal=3",
        "Tereya\u011F\u0131=4",
        "Ka\u015Far peyniri|ka\u015Far=3",
        "Beyaz peynir=3",
        "Sucuk=3",
        "Past\u0131rma=3",
        "Menemen=4",
        "Ha\u015Flanm\u0131\u015F patates?=1",
        "Ceviz=3",
        "Biber|ye\u015Fil biber|sivri biber=5",
        "Kaymak=3",
        "Pekmez=6",
        "Tahin=5",
        "Tahin pekmez=4",
        "Helva|tahin helvas\u0131=6",
        "\xC7\xF6kelek=5",
        "S\xFCzme peynir=2",
        "Labne=2",
        "Krem peynir=2",
        "Otlu peynir=3",
        "Kahvalt\u0131l\u0131k sos|acuka=3",
        "Patates k\u0131zartmas\u0131=1",
        "Sigara b\xF6re\u011Fi=1",
        "Simit=1",
        "Po\u011Fa\xE7a=1",
        "Maydanoz=4",
        "Roka=4",
        "Tere=3",
        "Nane=2",
        "Turp=3",
        "Zeytin ezmesi=3",
        "Ha\u015Fha\u015F ezmesi=1",
        "Kahvalt\u0131l\u0131k gevrek|m\u0131s\u0131r gevre\u011Fi|cornflakes=3",
        "Yulaf ezmesi|yulaf=4",
        "Sosis=2",
        "Salam=2",
        "Kavurma=2",
        "\xC7ay=1",
        "S\xFCt=4",
        "Portakal suyu=1",
        "Ayva re\xE7eli=2",
        "G\xFCl re\xE7eli=3",
        "Ku\u015Fburnu marmelat\u0131|marmelat=2",
        "Hellim=2",
        "Kuru kay\u0131s\u0131=1",
        "Kuru incir=1",
        "Avokado=2",
        "Pi\u015Fi=1",
        "G\xF6zleme=1"
      ]
    },
    {
      q: "\u0130stanbul'da sadece yerlilerin bildi\u011Fi bir semt",
      hint: "\u0130stanbul'daki herhangi bir semt ya da il\xE7e ge\xE7erli.",
      note: "Semt listesi geni\u015F tutuldu; listede olmayan ger\xE7ek semtler \u0130ncelemede kuyru\u011Funa d\xFC\u015Fer.",
      a: IST_SEMT
    },
    {
      q: "Bir T\xFCrk annesinin en s\u0131k kulland\u0131\u011F\u0131 tehdit c\xFCmlesi",
      hint: "C\xFCmlenin \xF6z\xFCn\xFC yazman yeterli.",
      note: "C\xFCmle tipi: anahtar kelime (i\xE7erme) e\u015Fle\u015Fmesi kullan\u0131l\u0131r.",
      a: [
        "Terli\u011Fi atar\u0131m|terlik f\u0131rlat\u0131r\u0131m|~terlik=30",
        "Babana s\xF6ylerim|baban gelsin|~babana|~babangelsin=25",
        "Eve gelince konu\u015Furuz|evde konu\u015Furuz|~evegelince|~evdekonus=20",
        "Seni do\u011Furan benim|~seniben|~doguranben|~dogurdum=10",
        "Bir daha s\xF6yletme|~birdahasoyletme|~soyletme=12",
        "Say\u0131yorum bir iki|\xFC\xE7e kadar say\u0131yorum|~sayiyorum|~ucekadar=15",
        "A\u011Fz\u0131na biber s\xFCrerim|~biber=6",
        "Kula\u011F\u0131n\u0131 \xE7ekerim|~kulagini=5",
        "Elimden bir kaza \xE7\u0131kacak|~kazacikacak=8",
        "\xC7arpar\u0131m|\u015Famar\u0131 yersin|~carparim|~samar=6",
        "Gezmeye g\xF6t\xFCrmem|~goturmem=4",
        "Telefonunu al\u0131r\u0131m|~telefonunu=6",
        "Har\xE7l\u0131k yok|~harclik=5",
        "Ba\u015F\u0131na bir \u015Fey gelirse bana gelme|~banagelme=6",
        "Kar\u0131\u015Fmam|~karismam=6",
        "Bak g\xF6z\xFCm\xFCn i\xE7ine|~gozumun=3",
        "Sinirlendirme beni|~sinirlendirme=4",
        "Seni \xF6ld\xFCr\xFCr\xFCm?|~oldururum=2",
        "Ben senin ya\u015F\u0131ndayken|~yasindayken=4",
        "Bekle sen|~beklesen=3",
        "Allah'\u0131ndan bul?|~bul=1",
        "Kom\u015Fular ne der|~komsu=3",
        "Bana bak|~banabak=5"
      ]
    },
    { q: "T\xFCrkiye'de bir il", a: IL },
    {
      q: "Bir s\xFCtl\xFC tatl\u0131",
      a: [
        "S\xFCtla\xE7|f\u0131r\u0131n s\xFCtla\xE7=40",
        "Kazandibi=25",
        "Tavuk g\xF6\u011Fs\xFC=15",
        "Muhallebi|su muhallebisi=25",
        "Ke\u015Fk\xFCl=12",
        "G\xFClla\xE7=15",
        "Supangle=12",
        "Puding=10",
        "Krem karamel=8",
        "Profiterol=5",
        "Trile\xE7e=8",
        "Magnolia=6",
        "Sak\u0131zl\u0131 muhallebi=3",
        "Dondurma=4",
        "Kemalpa\u015Fa?=0",
        "H\xF6\u015Fmerim?=2",
        "Paluze?=1",
        "Ke\u015Fk\xFCl-\xFC fukara|ke\u015Fk\xFCl\xFC fukara=2",
        "Laz b\xF6re\u011Fi=2",
        "Peynir tatl\u0131s\u0131?=1",
        "Kaymakl\u0131 ekmek kaday\u0131f\u0131?=1",
        "S\xFCtl\xFC irmik tatl\u0131s\u0131|irmik tatl\u0131s\u0131=4",
        "Mara\u015F dondurmas\u0131=2",
        "Pirin\xE7 muhallebisi=3",
        "Kaymak=2",
        "Malaga=2"
      ]
    }
  ],
  // ---------- Gün 2 ----------
  [
    {
      q: "\xC7ocukken oynanan bir sokak oyunu",
      a: [
        "Saklamba\xE7=40",
        "Yakar top|yakan top=25",
        "\u0130p atlama=15",
        "Seksek=15",
        "Be\u015F ta\u015F|5 ta\u015F=12",
        "K\xF6rebe=12",
        "Mendil kapmaca=10",
        "Misket|bilye|cam bilye=12",
        "Elim sende|ebelemece=10",
        "Uzun e\u015Fek=6",
        "Birdirbir=6",
        "\xC7elik \xE7omak=5",
        "\u0130stop=6",
        "Kutu kutu pense=5",
        "Dokuz kale|9 kale=4",
        "Ya\u011F satar\u0131m bal satar\u0131m=4",
        "K\xF6\u015Fe kapmaca=4",
        "Ip \xE7ekme|halat \xE7ekme=2",
        "Topa\xE7=3",
        "U\xE7urtma=3",
        "Futbol|top oynamak=8",
        "Kale kale?=1",
        "Sobe?=2",
        "Kuyruk yakalamaca=2",
        "A\xE7 kap\u0131y\u0131 bezirgan ba\u015F\u0131|bezirgan ba\u015F\u0131=5",
        "Evcilik=6",
        "Ayakkab\u0131 ayakkab\u0131?=1",
        "Dondurma oyunu?|donmaca=3",
        "Mangala=1",
        "Bom?=1",
        "\xC7ember \xE7evirme=2",
        "Ta\u015F ka\u011F\u0131t makas=3",
        "Polis h\u0131rs\u0131z=4",
        "K\xF6\u015Fe kapmaca=1"
      ]
    },
    {
      q: "Bir \xE7orba \xE7e\u015Fidi",
      a: [
        "Mercimek \xE7orbas\u0131|mercimek=50",
        "Ezogelin=25",
        "Tarhana=20",
        "Yayla \xE7orbas\u0131|yayla=15",
        "Domates \xE7orbas\u0131=15",
        "\u0130\u015Fkembe \xE7orbas\u0131|i\u015Fkembe=10",
        "Tavuk suyu|tavuk \xE7orbas\u0131=12",
        "\u015Eehriye \xE7orbas\u0131=10",
        "Kelle pa\xE7a|pa\xE7a=6",
        "D\xFC\u011F\xFCn \xE7orbas\u0131=5",
        "Toyga \xE7orbas\u0131=3",
        "Mantar \xE7orbas\u0131=5",
        "Brokoli \xE7orbas\u0131=3",
        "Sebze \xE7orbas\u0131=5",
        "Yo\u011Furt \xE7orbas\u0131=3",
        "Ayran a\u015F\u0131?=2",
        "Kesme \xE7orbas\u0131?=2",
        "Araba\u015F\u0131=3",
        "Kabak \xE7orbas\u0131=3",
        "Lahana \xE7orbas\u0131|karalahana \xE7orbas\u0131=3",
        "Pancar \xE7orbas\u0131?=1",
        "Beyran=4",
        "Anal\u0131 k\u0131zl\u0131=3",
        "Kremal\u0131 mantar=1",
        "Bal\u0131k \xE7orbas\u0131=2",
        "Kuru fasulye \xE7orbas\u0131?=1",
        "Bulgur \xE7orbas\u0131?=1",
        "Mahluta=2",
        "Eri\u015Fte \xE7orbas\u0131=2",
        "S\xFCtl\xFC \xE7orba?=1",
        "Ek\u015Fili k\xF6fte=2",
        "Lebeniye?=1",
        "Kelle=1",
        "Patates \xE7orbas\u0131=2",
        "Havu\xE7 \xE7orbas\u0131=1",
        "D\xF6vme \xE7orbas\u0131=1",
        "Toyga=1"
      ]
    },
    {
      q: "Karadeniz'e k\u0131y\u0131s\u0131 olan bir il",
      note: "Kesin liste: 15 il.",
      a: ["Trabzon=35", "Rize=25", "Samsun=20", "Ordu=8", "Giresun=8", "Artvin=6", "Sinop=6", "Zonguldak=5", "Kastamonu=3", "Bart\u0131n=3", "D\xFCzce=2", "Sakarya=2", "Kocaeli=1", "\u0130stanbul=4", "K\u0131rklareli=1"]
    },
    {
      q: "Misafirli\u011Fe giderken g\xF6t\xFCr\xFClen bir \u015Fey",
      a: [
        "\xC7ikolata=30",
        "Tatl\u0131|baklava=25",
        "\xC7i\xE7ek=12",
        "Kolonya=6",
        "Pasta=10",
        "Kurabiye=6",
        "Kuru pasta=5",
        "Meyve=5",
        "Lokum=8",
        "Kahve=3",
        "\xC7ay=3",
        "\u015Eerbet?=1",
        "Kuruyemi\u015F=4",
        "B\xF6rek=3",
        "Kek=3",
        "Dondurma=2",
        "\u015Earap?=2",
        "Hediye=2",
        "Mum=1",
        "Oyuncak=1",
        "\u015Eeker=2",
        "Su b\xF6re\u011Fi=1",
        "Ekmek=1",
        "Simit=1",
        "Bal=1"
      ]
    },
    {
      q: "T\xFCrkiye'den bir peynir \xE7e\u015Fidi",
      a: [
        "Beyaz peynir=40",
        "Ka\u015Far=30",
        "Tulum=15",
        "Lor=8",
        "\xD6rg\xFC peyniri|\xF6rg\xFC=6",
        "\xC7erkez peyniri?=2",
        "Hellim=5",
        "Dil peyniri=8",
        "Ezine peyniri|ezine=6",
        "Otlu peynir=6",
        "\xC7\xF6kelek=5",
        "Mihali\xE7|kelle peyniri=3",
        "Mihali\xE7 peyniri=1",
        "Antep peyniri=3",
        "Abaza peyniri?=1",
        "Kars gravyeri|gravyer=4",
        "Erzincan tulumu=3",
        "Divle obruk peyniri|divle=2",
        "Civil|civil peyniri=4",
        "Golot?=1",
        "Kolot?=1",
        "Mengen peyniri?=1",
        "K\xFCfl\xFC peynir=2",
        "Mihali\xE7=1",
        "Taze ka\u015Far=2",
        "Eski ka\u015Far=2",
        "Testi peyniri=1",
        "\xC7\xF6mlek peyniri=1",
        "Sepet peyniri=1",
        "Ke\xE7i peyniri=2",
        "Koyun peyniri=1",
        "Van otlu peyniri=1"
      ]
    }
  ],
  // ---------- Gün 3 ----------
  [
    {
      q: "Bir kebap \xE7e\u015Fidi",
      a: [
        "Adana kebap|adana=40",
        "Urfa kebap|urfa=20",
        "\u0130skender|iskender kebap=30",
        "D\xF6ner=15",
        "\u015Ei\u015F kebap|\u015Fi\u015F=12",
        "Beyti=8",
        "Patl\u0131can kebab\u0131=8",
        "Ali Nazik=6",
        "Tas kebab\u0131=5",
        "Orman kebab\u0131=4",
        "Testi kebab\u0131=5",
        "Ca\u011F kebab\u0131=6",
        "Tokat kebab\u0131=3",
        "Kuyu kebab\u0131=3",
        "B\xFCryan=3",
        "F\u0131st\u0131kl\u0131 kebap=3",
        "Simit kebab\u0131=2",
        "Ka\u011F\u0131t kebab\u0131=2",
        "Kuzu tand\u0131r|tand\u0131r=4",
        "\xC7\xF6p \u015Fi\u015F=5",
        "Yo\u011Furtlu kebap=3",
        "Bursa kebab\u0131?=1",
        "Tavuk \u015Fi\u015F=6",
        "Ci\u011Fer \u015Fi\u015F|ci\u011Fer=4",
        "Kebab-\u0131 Hindi?=1",
        "Halep i\u015Fi=3",
        "Kiremitte kebap?=1",
        "Elbasan tava?=1",
        "Kaburga?=1",
        "Pirzola?=1",
        "So\u011Fan kebab\u0131=2",
        "Erik kebab\u0131=1",
        "Keme kebab\u0131?=1",
        "Domatesli kebap=1"
      ]
    },
    {
      q: "Bir halk oyunu ya da y\xF6resel dans",
      a: [
        "Halay=35",
        "Horon=30",
        "Zeybek=25",
        "Ka\u015F\u0131k oyunu=6",
        "Bar=6",
        "Kar\u015F\u0131lama=6",
        "Hora=4",
        "Teke zortlatmas\u0131=4",
        "Kolbast\u0131=6",
        "Misket?=1",
        "\xC7iftetelli=6",
        "Roman havas\u0131?=2",
        "Ka\u015F\u0131k havas\u0131=1",
        "Ho\u015Fbilezik?=1",
        "Kafkas|lezginka?=2",
        "Atabar\u0131?=1",
        "Tav\u015Fan?=1",
        "Gaziantep halay\u0131=1",
        "Sepet\xE7io\u011Flu?=1",
        "Harmandal\u0131=3",
        "Bengi?=1",
        "Delilo?=1",
        "Seymen=2",
        "B\u0131\xE7ak oyunu?=1",
        "K\u0131l\u0131\xE7 kalkan=3"
      ]
    },
    { q: "\u0130stanbul'un bir il\xE7esi", note: "Kesin liste: 39 il\xE7e.", a: IST_ILCE },
    {
      q: "Dolmu\u015Fta ya da otob\xFCste en s\u0131k duyulan s\xF6z",
      hint: "\xD6z\xFCn\xFC yazman yeterli.",
      note: "C\xFCmle tipi: anahtar kelime e\u015Fle\u015Fmesi.",
      a: [
        "\u0130necek var|~inecek=40",
        "M\xFCsait bir yerde|~musait=30",
        "Arkaya ilerleyelim|~ilerle|~arkaya=20",
        "\u015Eof\xF6r bey|~sofor=8",
        "Paralar\u0131 uzat\u0131r m\u0131s\u0131n\u0131z|~uzat=12",
        "Kart\u0131 basar m\u0131s\u0131n\u0131z|~kart=6",
        "Bir tam bir \xF6\u011Frenci|~ogrenci|~birtam=8",
        "Durakta inecek|~durak=6",
        "Kap\u0131 a\xE7\u0131lm\u0131yor|~kapi=3",
        "Cam\u0131 a\xE7ar m\u0131s\u0131n\u0131z|~cam=4",
        "Klimay\u0131 a\xE7ar m\u0131s\u0131n\u0131z|~klima=3",
        "Yer var m\u0131|~yervar=3",
        "Teyzeye yer ver|~yerver=3",
        "S\u0131k\u0131\u015Fal\u0131m|~sikis=3",
        "Bozuk var m\u0131|~bozuk=4",
        "\xDCcret|~ucret=2",
        "Arkadan ver|~arkadan=2",
        "Oturun oturun|~oturun=2",
        "Hadi hadi|~hadi=2"
      ]
    },
    {
      q: "T\xFCrkiye'de yeti\u015Fen bir meyve",
      a: [
        "Elma=30",
        "Portakal=15",
        "Kiraz=15",
        "F\u0131nd\u0131k?=3",
        "Kay\u0131s\u0131=15",
        "\u0130ncir=12",
        "\xC7ilek=15",
        "Karpuz=10",
        "Kavun=8",
        "\xDCz\xFCm=12",
        "Armut=8",
        "Muz=6",
        "Nar=8",
        "Mandalina=8",
        "\u015Eeftali=8",
        "Erik=8",
        "Vi\u015Fne=6",
        "Ayva=6",
        "Dut=6",
        "Limon=5",
        "Greyfurt=3",
        "Kivi=4",
        "Trabzon hurmas\u0131|cennet hurmas\u0131=4",
        "Mu\u015Fmula=2",
        "H\xFCnnap=1",
        "K\u0131z\u0131lc\u0131k=2",
        "B\xF6\u011F\xFCrtlen=2",
        "Ahududu|frambuaz=2",
        "Yaban mersini=1",
        "Avokado=2",
        "Kestane?=1",
        "Malta eri\u011Fi|yenid\xFCnya=3",
        "Ejder meyvesi?=1",
        "Al\u0131\xE7=1",
        "\u0130\u011Fde=1",
        "Ku\u015Fburnu=2",
        "Nektarin=2",
        "Papaya?=1",
        "Mango?=1",
        "Zeytin?=1",
        "Turun\xE7=2",
        "Bergamot=1",
        "Alt\u0131ntop=1",
        "Kumkat=1",
        "Da\u011F \xE7ile\u011Fi=1",
        "Yemi\u015F?=1"
      ]
    }
  ],
  // ---------- Gün 4 ----------
  [
    {
      q: "F\u0131r\u0131nda sat\u0131lan bir \u015Fey",
      a: [
        "Ekmek=40",
        "Simit=25",
        "Po\u011Fa\xE7a=25",
        "A\xE7ma=15",
        "Pide=10",
        "B\xF6rek=8",
        "\xC7atal=6",
        "Kurabiye=6",
        "Kek=4",
        "Pasta=3",
        "Tuzlu kurabiye=3",
        "Kete=3",
        "Galeta=2",
        "Peksimet=2",
        "Sandvi\xE7 ekme\u011Fi|sandvi\xE7=2",
        "Somun=3",
        "Francala=3",
        "Tam bu\u011Fday ekme\u011Fi=2",
        "\xC7avdar ekme\u011Fi=2",
        "Lava\u015F=3",
        "Bazlama=3",
        "Yufka=2",
        "Ramazan pidesi?=1",
        "Ay \xE7\xF6re\u011Fi=3",
        "Ha\u015Fha\u015Fl\u0131 \xE7\xF6rek|\xE7\xF6rek=3",
        "Tahinli \xE7\xF6rek=2",
        "Kruvasan=2",
        "Pi\u015Fi?=1",
        "Su b\xF6re\u011Fi=2",
        "Gevrek=2",
        "Ek\u015Fi maya ekmek=1",
        "Tost ekme\u011Fi=1",
        "Galete=1"
      ]
    },
    {
      q: "T\xFCrkiye'de bir g\xF6l",
      a: [
        "Van G\xF6l\xFC|van=40",
        "Tuz G\xF6l\xFC=20",
        "Salda G\xF6l\xFC|salda=10",
        "Abant G\xF6l\xFC|abant=10",
        "E\u011Firdir G\xF6l\xFC|e\u011Firdir=6",
        "Bey\u015Fehir G\xF6l\xFC|bey\u015Fehir=6",
        "Sapanca G\xF6l\xFC|sapanca=8",
        "Uzung\xF6l=10",
        "\u0130znik G\xF6l\xFC|iznik=4",
        "Burdur G\xF6l\xFC=3",
        "Bafa G\xF6l\xFC=2",
        "K\xF6yce\u011Fiz G\xF6l\xFC=2",
        "Uluabat G\xF6l\xFC|apolyont=2",
        "Manyas G\xF6l\xFC|ku\u015F g\xF6l\xFC=2",
        "Hazar G\xF6l\xFC=2",
        "\xC7\u0131ld\u0131r G\xF6l\xFC=3",
        "Nemrut Krater G\xF6l\xFC|nemrut g\xF6l\xFC=2",
        "Yedig\xF6ller=3",
        "G\xF6lc\xFCk=2",
        "S\xFCnnet G\xF6l\xFC=1",
        "Ak\u015Fehir G\xF6l\xFC=1",
        "Eber G\xF6l\xFC=1",
        "Ac\u0131g\xF6l=1",
        "Mogan G\xF6l\xFC|mogan=2",
        "Eymir G\xF6l\xFC|eymir=2",
        "Er\xE7ek G\xF6l\xFC=1",
        "Karag\xF6l=2",
        "Terkos G\xF6l\xFC|durusu=1",
        "K\xFC\xE7\xFCk\xE7ekmece G\xF6l\xFC=1",
        "B\xFCy\xFCk\xE7ekmece G\xF6l\xFC=1",
        "I\u015F\u0131kl\u0131 G\xF6l\xFC=1",
        "Sera G\xF6l\xFC=1",
        "Tortum G\xF6l\xFC=1",
        "Bolu G\xF6lc\xFCk=1",
        "Marmara G\xF6l\xFC=1",
        "Ilgaz?=0.5",
        "Kovada G\xF6l\xFC=1",
        "Karam\u0131k G\xF6l\xFC=1",
        "Bal\u0131k G\xF6l\xFC=1",
        "Akta\u015F G\xF6l\xFC?=0.5"
      ]
    },
    {
      q: "Her evde bir \xE7ekmecede saklanan \u015Fey",
      a: [
        "Po\u015Fet|po\u015Fetler|po\u015Fet i\xE7inde po\u015Fet=35",
        "Pil=15",
        "Lastik|para lasti\u011Fi=8",
        "Mum=6",
        "Kibrit=5",
        "Yedek anahtar|anahtar=8",
        "Garanti belgesi=6",
        "Fatura=6",
        "Makas=6",
        "Bant|selobant|koli band\u0131=6",
        "\u0130\u011Fne iplik|i\u011Fne|iplik=5",
        "Tornavida=4",
        "\u015Earj aleti|\u015Farj kablosu|kablo=8",
        "Eski telefon=3",
        "Kalem=5",
        "Tamir seti|alet \xE7antas\u0131=2",
        "Ata\u015F=2",
        "\xC7ivi=2",
        "Vida=2",
        "Pense=2",
        "Ampul=2",
        "Kulakl\u0131k=3",
        "Kumanda=3",
        "\u0130la\xE7=4",
        "Termometre=2",
        "Yara band\u0131=2",
        "Men\xFC|paket servis men\xFCs\xFC=3",
        "\xC7ay ka\u015F\u0131\u011F\u0131?=1",
        "Kolonya=1",
        "Zarf=1",
        "Foto\u011Fraf=2",
        "Kartvizit=2",
        "Bozuk para=3",
        "Para=2",
        "Tesbih?=1",
        "Pil test cihaz\u0131?=0.5",
        "Yap\u0131\u015Ft\u0131r\u0131c\u0131|japon yap\u0131\u015Ft\u0131r\u0131c\u0131s\u0131=2",
        "El feneri|fener=2"
      ]
    },
    {
      q: "Ege B\xF6lgesi'nde bir il",
      note: "Kesin liste: 8 il.",
      a: ["\u0130zmir=45", "Mu\u011Fla=20", "Ayd\u0131n=20", "Denizli=12", "Manisa=12", "U\u015Fak=3", "K\xFCtahya=3", "Afyonkarahisar|afyon=3"]
    },
    {
      q: "Bir baklagil",
      note: "Botanik olarak baklagil (Fabaceae). Pirin\xE7, bulgur ge\xE7ersiz.",
      a: [
        "Nohut=30",
        "Mercimek|k\u0131rm\u0131z\u0131 mercimek|ye\u015Fil mercimek=30",
        "Kuru fasulye|fasulye=30",
        "Barbunya=10",
        "B\xF6r\xFClce=5",
        "Bakla=5",
        "Bezelye=8",
        "Soya|soya fasulyesi=3",
        "Ma\u015F fasulyesi|ma\u015F=2",
        "Yer f\u0131st\u0131\u011F\u0131=2",
        "Ke\xE7iboynuzu=1",
        "Bur\xE7ak=1",
        "Fi\u011F=0.5",
        "Ac\u0131 bakla|termiye=1",
        "Taze fasulye=4",
        "Meyan k\xF6k\xFC?=0.5",
        "Yonca=0.5",
        "M\xFCrd\xFCm\xFCk?=0.5",
        "B\xF6\u011Fr\xFClce=1"
      ]
    }
  ],
  // ---------- Gün 5 ----------
  [
    {
      q: "Bir meze",
      a: [
        "Haydari=25",
        "Humus=15",
        "Ac\u0131l\u0131 ezme|ezme|acuka=15",
        "Patl\u0131can salatas\u0131|k\xF6zlenmi\u015F patl\u0131can=10",
        "Cac\u0131k=10",
        "Fava=10",
        "\u015Eak\u015Fuka=6",
        "Babagannu\u015F=6",
        "Atom=5",
        "Muhammara=5",
        "Girit ezmesi=3",
        "Deniz b\xF6r\xFClcesi=4",
        "Semizotu=3",
        "Yaprak sarma|zeytinya\u011Fl\u0131 sarma=6",
        "Midye dolma=3",
        "Lakerda=2",
        "\xC7erkez tavu\u011Fu?=2",
        "Topik=2",
        "Ahtapot salatas\u0131=2",
        "Rus salatas\u0131|amerikan salatas\u0131=3",
        "Tarama=3",
        "K\u0131s\u0131r=4",
        "Piyaz=3",
        "Arnavut ci\u011Feri=4",
        "Pa\xE7anga b\xF6re\u011Fi=1",
        "Sigara b\xF6re\u011Fi=3",
        "Peynir=2",
        "Kavun=2",
        "Tur\u015Fu=2",
        "Barbunya pilaki=2",
        "K\xF6po\u011Flu=2",
        "Yo\u011Furtlu semizotu=1",
        "M\xFCcver=2",
        "Kalamar=2",
        "Karides g\xFCve\xE7=1",
        "Hardaliye?=0.5",
        "Abagannu\u015F=1",
        "Ezme salata=1"
      ]
    },
    {
      q: "T\xFCrkiye'de bir da\u011F",
      a: [
        "A\u011Fr\u0131 Da\u011F\u0131|a\u011Fr\u0131=40",
        "Erciyes=20",
        "Uluda\u011F=20",
        "Paland\xF6ken=10",
        "Ka\xE7kar Da\u011Flar\u0131|ka\xE7kar=6",
        "S\xFCphan Da\u011F\u0131|s\xFCphan=3",
        "Nemrut Da\u011F\u0131|nemrut=8",
        "Hasan Da\u011F\u0131=3",
        "Ilgaz Da\u011F\u0131|ilgaz=5",
        "Kaz Da\u011Flar\u0131|kaz da\u011F\u0131=6",
        "Toros Da\u011Flar\u0131|toroslar=6",
        "Munzur Da\u011Flar\u0131|munzur=2",
        "Cilo Da\u011F\u0131|cilo=2",
        "Bolkar Da\u011Flar\u0131=1",
        "Alada\u011Flar=2",
        "Spil Da\u011F\u0131|spil=2",
        "Bozda\u011F=1",
        "Murat Da\u011F\u0131=1",
        "Honaz Da\u011F\u0131=1",
        "Babada\u011F=2",
        "Tahtal\u0131 Da\u011F\u0131|olimpos da\u011F\u0131=2",
        "K\xF6ro\u011Flu Da\u011Flar\u0131=1",
        "K\xFCre Da\u011Flar\u0131=1",
        "Y\u0131ld\u0131z Da\u011Flar\u0131|istranca=1",
        "Zigana Da\u011F\u0131=1",
        "Tend\xFCrek Da\u011F\u0131=1",
        "Karacada\u011F=1",
        "Sultan Da\u011Flar\u0131=1",
        "Dedeg\xF6l Da\u011F\u0131=1",
        "Beyda\u011Flar\u0131=1",
        "Akda\u011F=1",
        "Sand\u0131ras Da\u011F\u0131=1",
        "Kartalkaya?=1",
        "Sar\u0131kam\u0131\u015F?=0.5",
        "Uludoruk?=0.5",
        "Mercan Da\u011Flar\u0131?=0.5"
      ]
    },
    {
      q: "\xC7eyiz sand\u0131\u011F\u0131ndan \xE7\u0131kan bir \u015Fey",
      a: [
        "Havlu=20",
        "Nevresim|nevresim tak\u0131m\u0131=15",
        "Dantel=15",
        "Oya=8",
        "Yorgan=6",
        "Tencere seti|tencere=6",
        "\xC7atal b\u0131\xE7ak tak\u0131m\u0131=5",
        "\xC7ay tak\u0131m\u0131=6",
        "Kahve tak\u0131m\u0131=5",
        "Pike=4",
        "Battaniye=4",
        "Masa \xF6rt\xFCs\xFC=6",
        "Bornoz=5",
        "Pijama=2",
        "Terlik=2",
        "Yast\u0131k=3",
        "T\xFClbent|yazma=3",
        "Gecelik=3",
        "Kilim=2",
        "Hal\u0131=2",
        "Yemek tak\u0131m\u0131=6",
        "Bardak tak\u0131m\u0131=3",
        "Sehpa \xF6rt\xFCs\xFC=2",
        "Kanavi\xE7e=3",
        "El i\u015Fi=3",
        "Mutfak havlusu=2",
        "\xC7eyiz boh\xE7as\u0131|boh\xE7a=3",
        "Gelinlik?=1",
        "Tak\u0131?=1",
        "Lavabo tak\u0131m\u0131=1"
      ]
    },
    {
      q: "Akdeniz B\xF6lgesi'nde bir il",
      note: "Kesin liste: 8 il.",
      a: ["Antalya=45", "Mersin=20", "Adana=20", "Hatay=12", "Kahramanmara\u015F|mara\u015F=5", "Osmaniye=3", "Isparta=3", "Burdur=2"]
    },
    {
      q: "\xC7ay\u0131n yan\u0131nda yenen bir \u015Fey",
      a: [
        "Simit=35",
        "Po\u011Fa\xE7a=15",
        "Kurabiye=12",
        "Bisk\xFCvi=10",
        "Kek=8",
        "A\xE7ma=5",
        "B\xF6rek=6",
        "Lokum=5",
        "Kuru pasta=4",
        "\xC7ubuk kraker|kraker=4",
        "\xC7ekirdek=4",
        "Leblebi=2",
        "Pi\u015Fmaniye=2",
        "Gofret=3",
        "\xC7ikolata=3",
        "Peynir=2",
        "Zeytin=1",
        "Tost=3",
        "Sigara b\xF6re\u011Fi=2",
        "Kuruyemi\u015F=2",
        "\xC7\xF6rek=3",
        "Galeta=2",
        "Pasta=2",
        "Tatl\u0131=2",
        "Kesme \u015Feker|\u015Feker=3",
        "G\xF6zleme=1",
        "Pide=1",
        "Sohbet?=1",
        "Elma=1",
        "Muffin=1",
        "M\u0131s\u0131r=1"
      ]
    }
  ],
  // ---------- Gün 6 ----------
  [
    {
      q: "Bir pilav \xE7e\u015Fidi",
      a: [
        "Pirin\xE7 pilav\u0131|pilav=35",
        "Bulgur pilav\u0131|bulgur=30",
        "\u015Eehriyeli pilav=15",
        "Nohutlu pilav=12",
        "\u0130\xE7 pilav=8",
        "Perde pilav\u0131=4",
        "\xD6zbek pilav\u0131?=2",
        "Etli pilav=4",
        "Tavuklu pilav=6",
        "Sebzeli pilav=3",
        "Domatesli bulgur pilav\u0131=3",
        "Hamsili pilav=4",
        "Firik pilav\u0131=2",
        "Kuskus=3",
        "Arpa \u015Fehriye=3",
        "Acem pilav\u0131=1",
        "Kestaneli pilav=1",
        "Mantarl\u0131 pilav=2",
        "Ci\u011Ferli pilav?=1",
        "Mercimekli bulgur=1",
        "Patl\u0131canl\u0131 pilav=2",
        "\u015Eehriye pilav\u0131=1",
        "Kavurmal\u0131 pilav=1",
        "Bezelyeli pilav=2",
        "Tereya\u011Fl\u0131 pilav=1",
        "Karides pilav\u0131?=0.5",
        "Midyeli pilav=0.5"
      ]
    },
    {
      q: "T\xFCrkiye'de bir nehir",
      a: [
        "K\u0131z\u0131l\u0131rmak=35",
        "F\u0131rat=25",
        "Dicle=20",
        "Sakarya=10",
        "Ye\u015Fil\u0131rmak=8",
        "Seyhan=6",
        "Ceyhan=5",
        "B\xFCy\xFCk Menderes|menderes=5",
        "K\xFC\xE7\xFCk Menderes=2",
        "Gediz=3",
        "Meri\xE7=3",
        "Aras=2",
        "\xC7oruh=3",
        "G\xF6ksu=2",
        "Manavgat=2",
        "Dalaman \xC7ay\u0131|dalaman=1",
        "Bart\u0131n \xC7ay\u0131=1",
        "Filyos=1",
        "Kelkit=1",
        "Murat Nehri=1",
        "Asi=3",
        "Ergene=1",
        "Susurluk=1",
        "Simav \xC7ay\u0131=1",
        "Kura|k\xFCr=1",
        "Zap=1",
        "Botan=1",
        "K\xF6pr\xFC\xE7ay=1",
        "Aksu=1",
        "E\u015Fen \xC7ay\u0131=1",
        "Porsuk=1",
        "Delice=1",
        "Melet=1",
        "Har\u015Fit=1",
        "Karasu=1",
        "Tunca=1",
        "Il\u0131ca?=0.3"
      ]
    },
    {
      q: "K\u0131\u015F\u0131n yenen bir \u015Fey",
      a: [
        "Kestane=25",
        "Boza=15",
        "Salep|sahlep=15",
        "Hamsi=12",
        "Tarhana \xE7orbas\u0131|tarhana=6",
        "Lahana sarmas\u0131=4",
        "Tur\u015Fu=5",
        "Pekmez=3",
        "Ayva tatl\u0131s\u0131=3",
        "Kabak tatl\u0131s\u0131=4",
        "Mandalina=6",
        "Portakal=6",
        "Nar=4",
        "Mercimek \xE7orbas\u0131=5",
        "Kuru fasulye=4",
        "S\u0131cak \xE7ikolata=4",
        "Leblebi=2",
        "Pi\u015Fmaniye=1",
        "Karnabahar=2",
        "P\u0131rasa=4",
        "Lahana=2",
        "Kereviz=2",
        "Ispanak=3",
        "Kelle pa\xE7a=2",
        "\u0130\u015Fkembe=2",
        "Helva=3",
        "A\u015Fure?=1",
        "Patates=1",
        "M\u0131s\u0131r=1",
        "Kuymak|m\u0131hlama=2",
        "Bal\u0131k=4",
        "\xC7orba=4",
        "\u015Ealgam=2",
        "S\xFCtla\xE7=1",
        "Kuru meyve=1"
      ]
    },
    {
      q: "Bir geleneksel el sanat\u0131",
      a: [
        "Ebru=20",
        "\xC7ini=20",
        "Hal\u0131c\u0131l\u0131k|hal\u0131 dokuma=10",
        "Kilim dokuma|kilim=8",
        "Oya=6",
        "Telkari=5",
        "Bak\u0131rc\u0131l\u0131k=5",
        "Seramik|\xE7\xF6mlek\xE7ilik=8",
        "Cam \xFCfleme=3",
        "Nazar boncu\u011Fu=4",
        "Sedef kakma=3",
        "Ah\u015Fap oymac\u0131l\u0131\u011F\u0131|oymac\u0131l\u0131k=4",
        "Ke\xE7e=3",
        "Minyat\xFCr=4",
        "Tezhip=3",
        "Hat=3",
        "Dantel=3",
        "Yazmac\u0131l\u0131k=2",
        "Kalem i\u015Fi=1",
        "K\xFCndekari=1",
        "L\xFCle ta\u015F\u0131=1",
        "Oltu ta\u015F\u0131=1",
        "Sepet\xE7ilik|sepet \xF6rme=2",
        "Has\u0131r \xF6rme=1",
        "B\u0131\xE7ak\xE7\u0131l\u0131k=1",
        "Semercilik=0.5",
        "Tel k\u0131rma=0.5",
        "Kanavi\xE7e=1",
        "Mozaik=1",
        "Kakmac\u0131l\u0131k=1",
        "Cilt\xE7ilik=1",
        "Saraciye?=0.5",
        "G\xFCm\xFC\u015F i\u015Flemecili\u011Fi=1",
        "Ka\u015F\u0131k\xE7\u0131l\u0131k=1"
      ]
    },
    {
      q: "Bir zeytinya\u011Fl\u0131 yemek",
      a: [
        "Yaprak sarma|sarma=30",
        "Taze fasulye=25",
        "Enginar=15",
        "\u0130mam bay\u0131ld\u0131=12",
        "Barbunya pilaki|barbunya=10",
        "P\u0131rasa=8",
        "Kereviz=6",
        "Biber dolmas\u0131=6",
        "Lahana sarmas\u0131=4",
        "Semizotu=3",
        "Deniz b\xF6r\xFClcesi=3",
        "B\xF6r\xFClce=2",
        "Bakla=3",
        "Kabak=3",
        "Bezelye=3",
        "Patl\u0131can=3",
        "Fasulye pilaki|pilaki=3",
        "Ispanak=2",
        "Kuru dolma?=1",
        "Turlu t\xFCrl\xFC|t\xFCrl\xFC=2",
        "Havu\xE7 tarator=1",
        "Bamya?=1",
        "Mantar=1",
        "Karnabahar=1",
        "Ay\u015Fe kad\u0131n=2",
        "Kabak dolmas\u0131=2",
        "M\xFCcver?=0.5",
        "\u015Eak\u015Fuka=1",
        "Pancar=0.5"
      ]
    }
  ],
  // ---------- Gün 7 ----------
  [
    {
      q: "Bir b\xF6rek \xE7e\u015Fidi",
      a: [
        "Su b\xF6re\u011Fi=35",
        "Sigara b\xF6re\u011Fi=25",
        "Kol b\xF6re\u011Fi=12",
        "Kalem b\xF6re\u011Fi=4",
        "G\xFCl b\xF6re\u011Fi=8",
        "Tala\u015F b\xF6re\u011Fi=3",
        "Puf b\xF6re\u011Fi=2",
        "Arnavut b\xF6re\u011Fi=2",
        "\xC7i\u011F b\xF6rek=8",
        "Pa\xE7anga b\xF6re\u011Fi=4",
        "Bo\u015Fnak b\xF6re\u011Fi=4",
        "K\u0131ymal\u0131 b\xF6rek=6",
        "Ispanakl\u0131 b\xF6rek=8",
        "Patatesli b\xF6rek=6",
        "Peynirli b\xF6rek=8",
        "Saray b\xF6re\u011Fi=1",
        "Laz b\xF6re\u011Fi=4",
        "Tepsi b\xF6re\u011Fi=4",
        "El a\xE7mas\u0131 b\xF6rek|el a\xE7mas\u0131=3",
        "Sodal\u0131 b\xF6rek=1",
        "Muska b\xF6re\u011Fi=2",
        "Kelaynak?=0.3",
        "P\u0131rasal\u0131 b\xF6rek=2",
        "Kabakl\u0131 b\xF6rek=1",
        "Burma b\xF6rek=2",
        "Kalem?=0.3"
      ]
    },
    {
      q: "Bir ku\u015F",
      a: [
        "Ser\xE7e=25",
        "G\xFCvercin=20",
        "Karga=15",
        "Mart\u0131=15",
        "Leylek=8",
        "Kartal=10",
        "\u015Eahin=6",
        "Bayku\u015F=6",
        "Kumru=4",
        "Saksa\u011Fan=4",
        "B\xFClb\xFCl=4",
        "K\u0131rlang\u0131\xE7=4",
        "\u0130spinoz=2",
        "S\u0131\u011F\u0131rc\u0131k=2",
        "Flamingo=4",
        "Pelikan=3",
        "Karabatak=2",
        "Bal\u0131k\xE7\u0131l=2",
        "\xD6rdek=3",
        "Kaz=2",
        "Turna=3",
        "Keklik=3",
        "B\u0131ld\u0131rc\u0131n=2",
        "S\xFCl\xFCn=2",
        "Kerkenez=1",
        "Atmaca=2",
        "Akbaba=2",
        "\u0130bibik|h\xFCdh\xFCd=2",
        "A\u011Fa\xE7kakan=3",
        "Ar\u0131ku\u015Fu=1",
        "Muhabbet ku\u015Fu=4",
        "Kanarya=3",
        "Papa\u011Fan=4",
        "Tavuk=2",
        "Hindi=1",
        "Tavus ku\u015Fu=2",
        "Deveku\u015Fu=2",
        "Penguen=2",
        "Kuzgun=1",
        "Ebabil?=0.5",
        "Sakarmeke=1",
        "Kelaynak=2",
        "Toy=1",
        "Yal\u0131\xE7apk\u0131n\u0131=2",
        "Karatavuk=2",
        "Florya?=0.1",
        "Do\u011Fan=2",
        "Puhu=1"
      ]
    },
    {
      q: "Marmara B\xF6lgesi'nde bir il",
      note: "Kesin liste: 11 il.",
      a: ["\u0130stanbul=40", "Bursa=20", "Kocaeli|izmit=8", "Edirne=8", "\xC7anakkale=8", "Tekirda\u011F=5", "Bal\u0131kesir=5", "Sakarya=4", "Yalova=3", "K\u0131rklareli=2", "Bilecik=2"]
    },
    {
      q: "Bir T\xFCrk annesinin buzdolab\u0131nda mutlaka olan \u015Fey",
      a: [
        "Yo\u011Furt=25",
        "Beyaz peynir|peynir=20",
        "Zeytin=10",
        "Sal\xE7a=8",
        "Tereya\u011F\u0131=8",
        "Yumurta=10",
        "Su=4",
        "Plastik kapta yemek|d\xFCnk\xFC yemek|~kapta=6",
        "Re\xE7el=4",
        "Tur\u015Fu=4",
        "S\xFCt=6",
        "Domates=3",
        "Salatal\u0131k=2",
        "Limon=3",
        "Maydanoz=3",
        "Ka\u015Far=3",
        "Sucuk=3",
        "Kavurma=2",
        "Margarin kutusunda ba\u015Fka \u015Fey|~margarin=6",
        "Dondurma kutusunda ba\u015Fka \u015Fey|~dondurma=4",
        "Ayran=2",
        "Biber=2",
        "K\u0131yma=2",
        "Tavuk=2",
        "Bal=1",
        "Ekmek=1",
        "Pekmez=1",
        "Tahin=1",
        "Hamur=1",
        "Ila\xE7|ins\xFClin?=0.5"
      ]
    },
    {
      q: "Ayran d\u0131\u015F\u0131nda geleneksel bir i\xE7ecek",
      a: [
        "\u015Ealgam=25",
        "Boza=15",
        "Salep|sahlep=12",
        "\u015E\u0131ra=6",
        "\u015Eerbet=6",
        "Limonata=8",
        "T\xFCrk kahvesi|kahve=12",
        "\xC7ay=15",
        "Meyan \u015Ferbeti|meyan k\xF6k\xFC=3",
        "Demirhindi \u015Ferbeti|demirhindi=2",
        "G\xFCl \u015Ferbeti=3",
        "K\u0131z\u0131lc\u0131k \u015Ferbeti=2",
        "Ho\u015Faf|komposto=4",
        "Menengi\xE7 kahvesi|menengi\xE7=4",
        "Dibek kahvesi=2",
        "Ihlamur=4",
        "Ada \xE7ay\u0131=3",
        "Ku\u015Fburnu \xE7ay\u0131=2",
        "M\u0131rra=3",
        "Kenger kahvesi=1",
        "Karadut \u015Ferbeti=1",
        "Sumak \u015Ferbeti=1",
        "Osmanl\u0131 \u015Ferbeti=1",
        "Kefir=1",
        "Hardaliye=2",
        "K\u0131m\u0131z=1",
        "Rak\u0131?=1",
        "Tar\xE7\u0131nl\u0131 s\xFCt=1",
        "Atom?=0.3",
        "Gazoz=2",
        "Maden suyu|soda=2"
      ]
    }
  ],
  // ---------- Gün 8 ----------
  [
    {
      q: "\u0130\xE7 Anadolu B\xF6lgesi'nde bir il",
      note: "Kesin liste: 13 il.",
      a: ["Ankara=40", "Konya=20", "Kayseri=15", "Eski\u015Fehir=12", "Sivas=6", "Nev\u015Fehir=6", "K\u0131r\u0131kkale=3", "Aksaray=3", "Karaman=2", "K\u0131r\u015Fehir=2", "Ni\u011Fde=2", "Yozgat=3", "\xC7ank\u0131r\u0131=2"]
    },
    {
      q: "Bir \u015Fekerleme ya da geleneksel \u015Feker",
      a: [
        "Lokum=30",
        "Akide \u015Fekeri|akide=10",
        "Pi\u015Fmaniye=10",
        "Cezerye=6",
        "Kestane \u015Fekeri=6",
        "Horoz \u015Feker=5",
        "Macun|mesir macunu=6",
        "Pamuk \u015Feker=8",
        "Leblebi \u015Fekeri=3",
        "Bonbon=4",
        "Ka\u011F\u0131t helva=4",
        "Tahin helvas\u0131|helva=6",
        "Koz helva=2",
        "K\xF6p\xFCk helva=1",
        "Sak\u0131z=3",
        "Nane \u015Fekeri=3",
        "Lolipop=2",
        "Kesme \u015Feker=1",
        "Badem \u015Fekeri=3",
        "Draje=2",
        "Peynir helvas\u0131?=1",
        "Pestil=3",
        "K\xF6me=1",
        "F\u0131nd\u0131k ezmesi=1",
        "Sucuk|cevizli sucuk|pestil sucu\u011Fu=3",
        "Karamel=1",
        "Jelibon=3",
        "\xC7ikolata=2",
        "Kaymakl\u0131 lokum=1"
      ]
    },
    {
      q: "D\xFC\u011F\xFCnde mutlaka olan bir \u015Fey",
      a: [
        "Gelin=15",
        "Damat=10",
        "Tak\u0131|alt\u0131n|para takma=20",
        "Halay=15",
        "Pasta=8",
        "Davul zurna=8",
        "K\u0131na=6",
        "Gelin arabas\u0131=5",
        "D\xFC\u011F\xFCn salonu=4",
        "Nikah=6",
        "K\u0131rm\u0131z\u0131 ku\u015Fak|ku\u015Fak=3",
        "\xC7eyiz=2",
        "Pilav=4",
        "Yemek=3",
        "Orkestra=2",
        "Foto\u011Fraf\xE7\u0131=3",
        "Gelinlik=6",
        "Damatl\u0131k=2",
        "\u0130lk dans=3",
        "\u015Eahit=3",
        "Ayakkab\u0131ya isim yazma|~ayakkabi=2",
        "Kap\u0131 paras\u0131|~kapi=2",
        "Konvoy|korna=3",
        "Akraba kavgas\u0131|~kavga=3",
        "Lokum=1",
        "\u015Eerbet=1",
        "\xC7i\xE7ek=1",
        "Gelin buketi|buket=3",
        "Teyzeler=1",
        "Bah\u015Fi\u015F=1"
      ]
    },
    {
      q: "Bir k\xF6pek \u0131rk\u0131",
      a: [
        "Kangal=30",
        "Golden Retriever|golden=20",
        "Labrador=15",
        "Alman Kurdu|alman \xE7oban k\xF6pe\u011Fi=12",
        "Pitbull=6",
        "Rottweiler=5",
        "Husky|sibirya kurdu=10",
        "Pug=4",
        "Chihuahua=5",
        "Terrier|yorkshire terrier=4",
        "Poodle|kani\u015F=4",
        "Doberman=4",
        "Akba\u015F=3",
        "Kars k\xF6pe\u011Fi=2",
        "Taz\u0131=2",
        "Beagle=3",
        "Bulldog=3",
        "Dalma\xE7yal\u0131=3",
        "Pomeranian=3",
        "Maltese terrier|malta=2",
        "Cocker spaniel|cocker=3",
        "Shih tzu=2",
        "Bernese=1",
        "Saint bernard|senbernar=2",
        "Chow chow=2",
        "Akita=2",
        "Samoyed=1",
        "Border collie=2",
        "Corgi=2",
        "Boxer=1",
        "Malinois=2",
        "Zerdava=0.5",
        "Aksaray malakl\u0131s\u0131|malakl\u0131=1",
        "Catalburun|\xE7atalburun=1",
        "Doberman pinscher=1",
        "Cane corso=1",
        "Sokak k\xF6pe\u011Fi?=0.5"
      ]
    },
    {
      q: "Bir yumurta yeme\u011Fi",
      a: [
        "Menemen=35",
        "Sahanda yumurta=15",
        "Ha\u015Flanm\u0131\u015F yumurta|ha\u015Flama=10",
        "Omlet=15",
        "\xC7\u0131lb\u0131r=8",
        "Kaygana=3",
        "Yumurtal\u0131 ekmek=4",
        "Sucuklu yumurta=8",
        "Past\u0131rmal\u0131 yumurta=3",
        "Kavurmal\u0131 yumurta=3",
        "Rafadan=3",
        "Ispanakl\u0131 yumurta=2",
        "Patatesli yumurta=3",
        "K\u0131ymal\u0131 yumurta=1",
        "Peynirli omlet=1",
        "M\u0131hlama|kuymak?=1",
        "Yumurtal\u0131 pide=1",
        "Scrambled egg|\xE7\u0131rp\u0131lm\u0131\u015F yumurta=1",
        "Benedict yumurta?=0.5",
        "So\u011Fanl\u0131 yumurta=2",
        "Domatesli yumurta=1",
        "M\xFCcver?=0.3",
        "Yumurtal\u0131 patates=1",
        "K\xF6fteli yumurta=0.5"
      ]
    }
  ],
  // ---------- Gün 9 ----------
  [
    {
      q: "Bir sebze",
      a: [
        "Domates=20",
        "Salatal\u0131k|h\u0131yar=10",
        "Patates=15",
        "So\u011Fan=10",
        "Patl\u0131can=12",
        "Biber=8",
        "Havu\xE7=10",
        "Kabak=6",
        "Ispanak=6",
        "Brokoli=6",
        "Karnabahar=5",
        "Lahana=4",
        "P\u0131rasa=4",
        "Kereviz=3",
        "Bezelye=3",
        "Bamya=3",
        "Enginar=3",
        "Turp=2",
        "Pancar=2",
        "Marul=4",
        "Roka=2",
        "Maydanoz=2",
        "Sar\u0131msak=3",
        "M\u0131s\u0131r=2",
        "Taze fasulye=3",
        "Br\xFCksel lahanas\u0131=2",
        "Ku\u015Fkonmaz=2",
        "Semizotu=1",
        "Paz\u0131=1",
        "Bakla=1",
        "\u015Ealgam=1",
        "Yer elmas\u0131=1",
        "Tere=1",
        "Dereotu=1",
        "K\u0131rm\u0131z\u0131 lahana=1",
        "Karalahana=1",
        "Tatl\u0131 patates=1",
        "Kale?=0.5",
        "B\xF6r\xFClce=0.5"
      ]
    },
    {
      q: "Bir Karadeniz yeme\u011Fi",
      a: [
        "Hamsili pilav=12",
        "Kuymak|m\u0131hlama|muhlama=25",
        "Karalahana \xE7orbas\u0131=5",
        "Karalahana sarmas\u0131|karalahana dolmas\u0131=6",
        "Hamsi tava|hamsi=20",
        "Laz b\xF6re\u011Fi=8",
        "Karadeniz pidesi|trabzon pidesi|pide=6",
        "Pancar \xE7orbas\u0131?=1",
        "M\u0131s\u0131r ekme\u011Fi=4",
        "Ak\xE7aabat k\xF6ftesi=5",
        "Vakf\u0131kebir ekme\u011Fi|trabzon ekme\u011Fi=3",
        "Kaygana=2",
        "Hamsik\xF6y s\xFCtlac\u0131=4",
        "\xC7aykara?=0.3",
        "Kuru fasulye (Karadeniz)|karadeniz fasulyesi=1",
        "Sakala \xE7arpan?=1",
        "Pepe\xE7ura=2",
        "Malay=1",
        "Lazut?=0.5",
        "F\u0131nd\u0131k=2",
        "Kara lahana=2",
        "Hamsi bu\u011Fulama=1",
        "Hamsi ku\u015Fu=1",
        "Silor?=0.5",
        "Galdirik?=0.3",
        "Pi\u015Fi=1",
        "Kiraz?=0.2"
      ]
    },
    {
      q: "Do\u011Fu Anadolu B\xF6lgesi'nde bir il",
      note: "Kesin liste: 14 il.",
      a: ["Erzurum=30", "Van=25", "Kars=12", "Malatya=8", "Elaz\u0131\u011F=6", "A\u011Fr\u0131=6", "Erzincan=4", "I\u011Fd\u0131r=2", "Ardahan=2", "Mu\u015F=2", "Bitlis=2", "Hakkari=2", "Tunceli=2", "Bing\xF6l=2"]
    },
    {
      q: "Bir yolculukta yan\u0131na ald\u0131\u011F\u0131n \u015Fey",
      a: [
        "Su=20",
        "Telefon=10",
        "\u015Earj aleti|powerbank=12",
        "Kulakl\u0131k=12",
        "At\u0131\u015Ft\u0131rmal\u0131k|cips=8",
        "\xC7ekirdek=8",
        "Yast\u0131k|boyun yast\u0131\u011F\u0131=6",
        "Kitap=6",
        "Kimlik=4",
        "C\xFCzdan=4",
        "Bavul|valiz=5",
        "Islak mendil|mendil=6",
        "Kolonya=6",
        "Sandvi\xE7|yiyecek=4",
        "Po\u011Fa\xE7a=3",
        "Termos|kahve=3",
        "Battaniye=2",
        "G\xFCne\u015F g\xF6zl\xFC\u011F\xFC=3",
        "Harita=1",
        "\u0130la\xE7=2",
        "\u015Eemsiye=1",
        "Kamera|foto\u011Fraf makinesi=2",
        "Tablet=2",
        "Bilet=3",
        "Pasaport=2",
        "Pijama=1",
        "Di\u015F f\u0131r\xE7as\u0131=2",
        "M\xFCzik=2",
        "Sak\u0131z=2",
        "Meyve=2"
      ]
    },
    {
      q: "Bir spor dal\u0131",
      a: [
        "Futbol=35",
        "Basketbol=20",
        "Voleybol=20",
        "Tenis=6",
        "Y\xFCzme=8",
        "G\xFCre\u015F=10",
        "Masa tenisi=4",
        "Hentbol=3",
        "Atletizm=4",
        "Boks=4",
        "Ok\xE7uluk=3",
        "Cirit=3",
        "Karate=3",
        "Tekvando=4",
        "Judo=2",
        "Halter=3",
        "Bisiklet=3",
        "Kayak=3",
        "Jimnastik=3",
        "Eskrim=2",
        "Golf=2",
        "Badminton=2",
        "Satran\xE7=2",
        "Bilardo=2",
        "K\xFCrek=2",
        "Yelken=2",
        "Da\u011Fc\u0131l\u0131k=2",
        "Su topu=1",
        "Buz pateni=1",
        "Curling=1",
        "Rugby=1",
        "Beyzbol=1",
        "Kriket=1",
        "Hokey=1",
        "S\xF6rf=1",
        "Para\u015F\xFCt=1",
        "Ya\u011Fl\u0131 g\xFCre\u015F=3",
        "Dart=1",
        "Bowling=1",
        "Triatlon=1",
        "Formula 1|f1=2",
        "Binicilik=1",
        "Kick boks=1",
        "Muay thai=1",
        "Pilates=1",
        "Yoga=1",
        "Padel=1"
      ]
    }
  ],
  // ---------- Gün 10 ----------
  [
    {
      q: "G\xFCneydo\u011Fu Anadolu B\xF6lgesi'nde bir il",
      note: "Kesin liste: 9 il.",
      a: ["Gaziantep|antep=30", "\u015Eanl\u0131urfa|urfa=20", "Diyarbak\u0131r=15", "Mardin=15", "Batman=4", "Siirt=3", "\u015E\u0131rnak=2", "Ad\u0131yaman=3", "Kilis=2"]
    },
    {
      q: "Bir dolma ya da sarma \xE7e\u015Fidi",
      a: [
        "Biber dolmas\u0131=30",
        "Yaprak sarma=30",
        "Lahana sarmas\u0131=15",
        "Kabak dolmas\u0131=10",
        "Patl\u0131can dolmas\u0131=6",
        "Domates dolmas\u0131=5",
        "Midye dolma=8",
        "Karn\u0131yar\u0131k?=1",
        "Kuru patl\u0131can dolmas\u0131|kuru dolma=6",
        "Karalahana sarmas\u0131=3",
        "Paz\u0131 sarmas\u0131=2",
        "So\u011Fan dolmas\u0131=4",
        "Enginar dolmas\u0131=1",
        "Ayva dolmas\u0131=1",
        "Mumbar=2",
        "Bumbar=1",
        "\u0130\xE7li k\xF6fte?=0.5",
        "\u015Ealgam dolmas\u0131?=0.3",
        "Elma dolmas\u0131=0.5",
        "Kiraz yapra\u011F\u0131 sarmas\u0131=0.5",
        "Asma yapra\u011F\u0131=1",
        "Yalanc\u0131 dolma=2",
        "Hamsi dolmas\u0131?=0.3"
      ]
    },
    {
      q: "T\xFCrk dizilerinde her b\xF6l\xFCmde olan bir kli\u015Fe",
      hint: "\xD6z\xFCn\xFC yazman yeterli.",
      note: "C\xFCmle tipi: anahtar kelime e\u015Fle\u015Fmesi.",
      a: [
        "Tokat sahnesi|~tokat=25",
        "Hastane sahnesi|~hastane=15",
        "Trafik kazas\u0131|~kaza=15",
        "Haf\u0131za kayb\u0131|~hafiza=8",
        "Kap\u0131 arkas\u0131ndan dinleme|~kulakmisafiri|~dinle=10",
        "Yava\u015F \xE7ekim|~yavascekim|~agircekim=8",
        "Uzun bak\u0131\u015Fma|~bakis=10",
        "Zengin k\u0131z fakir o\u011Flan|~zengin|~fakir=10",
        "Kaynana|~kaynana|~kayinvalide=6",
        "Konak|~konak=4",
        "A\u011Fa|~aga=3",
        "D\xFC\u011F\xFCnde olay|~dugun=5",
        "Ka\xE7\u0131r\u0131lma|~kacir=4",
        "Mektup|~mektup=2",
        "Silah sesi|~silah=4",
        "B\xF6l\xFCm sonu cliffhanger|~bolumsonu=3",
        "Ya\u011Fmurda ko\u015Fma|~yagmur=3",
        "Ayr\u0131 kalan ikizler|~ikiz=2",
        "Kay\u0131p \xE7ocuk|~kayip=3",
        "Vasiyet|~vasiyet=2",
        "\xC7ay|~cay=2",
        "Tesad\xFCf|~tesaduf=3",
        "Uzun reklam|~reklam=3",
        "Babas\u0131 belli de\u011Fil|~baba=3"
      ]
    },
    {
      q: "Bir a\u011Fa\xE7",
      a: [
        "\xC7am=25",
        "Me\u015Fe=15",
        "Kavak=10",
        "S\xF6\u011F\xFCt=10",
        "\xC7\u0131nar=15",
        "Ladin=3",
        "K\xF6knar=4",
        "Sedir=4",
        "Ard\u0131\xE7=3",
        "Kestane=4",
        "Ceviz=8",
        "Zeytin=8",
        "\u0130ncir=4",
        "Dut=5",
        "Akasya=4",
        "Ihlamur=5",
        "Kay\u0131n=3",
        "G\xFCrgen=2",
        "Di\u015Fbudak=2",
        "Karaa\u011Fa\xE7=2",
        "Servi=4",
        "Okalipt\xFCs=3",
        "Manolya=2",
        "Palmiye=3",
        "S\u0131\u011Fla=1",
        "Erguvan=3",
        "Ak\xE7aa\u011Fa\xE7=2",
        "Hu\u015F=2",
        "K\u0131z\u0131la\u011Fa\xE7=1",
        "Elma=3",
        "Kiraz=3",
        "Erik=2",
        "Badem=2",
        "Portakal=2",
        "F\u0131st\u0131k \xE7am\u0131=2",
        "Sak\u0131z a\u011Fac\u0131=1",
        "K\u0131z\u0131l\xE7am=2",
        "Kara\xE7am=2",
        "Porsuk=1",
        "Atkestanesi=1",
        "Akdiken?=0.3",
        "Sekoya=1",
        "Baobab=1",
        "Mimoza=1",
        "\xC7itlembik=1",
        "Defne=2",
        "Ke\xE7iboynuzu=1",
        "Ard\u0131\xE7 a\u011Fac\u0131=0.3"
      ]
    },
    {
      q: "Bir bal\u0131k",
      a: [
        "Hamsi=30",
        "Levrek=15",
        "\xC7ipura=15",
        "Somon=12",
        "Palamut=10",
        "L\xFCfer=8",
        "\u0130stavrit=8",
        "Uskumru=6",
        "Sardalya=6",
        "Barbun|barbunya bal\u0131\u011F\u0131=5",
        "Mezgit=4",
        "Kalkan=5",
        "Alabal\u0131k=8",
        "Sazan=4",
        "Turna bal\u0131\u011F\u0131=2",
        "Kefal=4",
        "Orkinos|ton bal\u0131\u011F\u0131=5",
        "K\u0131l\u0131\xE7 bal\u0131\u011F\u0131=3",
        "Lahos=1",
        "Mercan=2",
        "Sinarit=1",
        "\u0130skorpit=2",
        "Dil bal\u0131\u011F\u0131=3",
        "Zargana=2",
        "Kolyoz=1",
        "Torik=1",
        "Akya=1",
        "Minekop=1",
        "Karag\xF6z=1",
        "\u0130sparoz=1",
        "G\xFCm\xFC\u015F bal\u0131\u011F\u0131=1",
        "\u0130nci kefali=2",
        "Yay\u0131n bal\u0131\u011F\u0131=2",
        "Japon bal\u0131\u011F\u0131=2",
        "K\xF6pekbal\u0131\u011F\u0131=3",
        "Vatoz=1",
        "\xC7upra=1",
        "Sar\u0131kanat=1",
        "Fangri=1",
        "Tran\xE7a=1",
        "Tekir=1",
        "Lipsoz=1",
        "Melanurya=1",
        "M\u0131rm\u0131r=1",
        "K\u0131rlang\u0131\xE7=1",
        "Saman bal\u0131\u011F\u0131?=0.3"
      ]
    }
  ],
  // ---------- Gün 11 ----------
  [
    {
      q: "Bir mutfak aleti",
      a: [
        "Cezve=15",
        "Kevgir=8",
        "Oklava=8",
        "Rende=8",
        "Tencere=15",
        "Tava=12",
        "D\xFCd\xFCkl\xFC tencere=8",
        "\xC7aydanl\u0131k=12",
        "Semaver=3",
        "Havan=3",
        "S\xFCrahi=2",
        "Kep\xE7e=4",
        "Spatula=4",
        "Merdane=2",
        "S\xFCzge\xE7=4",
        "Sac=2",
        "Mikser=6",
        "Blender|rondo=6",
        "F\u0131r\u0131n=4",
        "Tost makinesi=4",
        "Kahve makinesi=4",
        "Airfryer=6",
        "B\u0131\xE7ak=5",
        "Kesme tahtas\u0131=3",
        "Ka\u015F\u0131k=3",
        "\xC7atal=2",
        "Tepsi=3",
        "Termos=2",
        "Mezura?=0.2",
        "K\u0131yma makinesi=2",
        "Mandal?=0.2",
        "Kavanoz=1",
        "Sar\u0131msak ezici=2",
        "Limon s\u0131kaca\u011F\u0131=2",
        "Mutfak terazisi|tart\u0131=2",
        "Pasta kal\u0131b\u0131|kek kal\u0131b\u0131=2",
        "K\u0131zartma tavas\u0131=1",
        "Wok=1",
        "G\xFCve\xE7=2",
        "Sa\xE7 aya\u011F\u0131?=0.3",
        "Ka\u015F\u0131k ma\u015Fa|ma\u015Fa=2"
      ]
    },
    {
      q: "Bir \xE7i\xE7ek",
      a: [
        "G\xFCl=30",
        "Lale=25",
        "Papatya=15",
        "Karanfil=10",
        "Menek\u015Fe=8",
        "S\xFCmb\xFCl=5",
        "Nergis=5",
        "Orkide=8",
        "Zambak=5",
        "Gelincik=5",
        "Ay\xE7i\xE7e\u011Fi=5",
        "Begonya=2",
        "Sardunya|it\u0131r=3",
        "Ortanca=3",
        "Leylak=3",
        "Han\u0131meli=3",
        "Mor salk\u0131m=3",
        "Nil\xFCfer=3",
        "Kardelen=4",
        "Frezya=2",
        "Krizantem|kas\u0131mpat\u0131=3",
        "Lavanta=5",
        "Ak\u015Famsefas\u0131=2",
        "Begonvil=2",
        "\u015Eebboy=1",
        "Glay\xF6l=1",
        "Yasemin=3",
        "Manolya=2",
        "Fulya=1",
        "Zakkum=2",
        "Kakt\xFCs?=1",
        "Atat\xFCrk \xE7i\xE7e\u011Fi=2",
        "Petunya=2",
        "Kamelya=1",
        "Gardenya=1",
        "Lilyum=2",
        "\u015Eakay\u0131k=2",
        "Gerbera=1",
        "Anemon=1",
        "Ters lale=1",
        "S\u0131\u011F\u0131r kuyru\u011Fu?=0.3",
        "Nazende?=0.3",
        "Ate\u015F \xE7i\xE7e\u011Fi=1",
        "Kamelya \xE7i\xE7e\u011Fi=0.2"
      ]
    },
    {
      q: "Ankara'da bir semt",
      a: [
        "K\u0131z\u0131lay=25",
        "Ulus=12",
        "\xC7ankaya=15",
        "Ke\xE7i\xF6ren=10",
        "Etimesgut=5",
        "Sincan=5",
        "Bah\xE7elievler=6",
        "Tunal\u0131|tunal\u0131 hilmi=8",
        "Kavakl\u0131dere=4",
        "Gaziosmanpa\u015Fa|gop=3",
        "Bat\u0131kent=5",
        "Eryaman=5",
        "\xDCmitk\xF6y=4",
        "\xC7ayyolu=6",
        "Dikmen=5",
        "Cebeci=3",
        "Kurtulu\u015F=2",
        "Demetevler=3",
        "Yenimahalle=4",
        "Mamak=4",
        "Alt\u0131nda\u011F=2",
        "Esat=3",
        "Balgat=3",
        "Emek=4",
        "Bilkent=4",
        "Oran=3",
        "Ayranc\u0131=3",
        "K\xFC\xE7\xFCkesat=2",
        "Maltepe=2",
        "Tando\u011Fan=2",
        "Be\u015Fevler=3",
        "Ayd\u0131nl\u0131kevler=2",
        "Etlik=3",
        "S\u0131hhiye=4",
        "Hamam\xF6n\xFC=3",
        "Pursaklar=2",
        "G\xF6lba\u015F\u0131=3",
        "Polatl\u0131=1",
        "S\xF6\u011F\xFCt\xF6z\xFC=2",
        "\xC7ukurambar=3",
        "Y\xFCz\xFCnc\xFCy\u0131l=2",
        "Sokullu=1",
        "Ba\u011Fl\u0131ca=1",
        "\u0130ncek=2",
        "Ostim=1",
        "Eski\u015Fehir yolu?=0.3",
        "Hacettepe=2",
        "Samanpazar\u0131=2"
      ]
    },
    {
      q: "Bir kutu ya da masa oyunu",
      a: [
        "Tavla=30",
        "Okey=25",
        "Satran\xE7=15",
        "Dama=8",
        "Monopoly=8",
        "Tabu=6",
        "K\u0131zma birader=6",
        "Uno=6",
        "Pi\u015Fti=3",
        "Batak=3",
        "King=2",
        "101 okey|101=3",
        "Scrabble=3",
        "Risk=3",
        "Jenga=4",
        "Mangala=2",
        "Catan=2",
        "Cluedo=1",
        "Dixit=1",
        "Domino=3",
        "Y\xFCzbir=1",
        "Monopoly Deal=0.5",
        "Vampir k\xF6yl\xFC=2",
        "Codenames=1",
        "Kelime oyunu=1",
        "Y\u0131lan merdiven=2",
        "Go=1",
        "Reversi=1",
        "Bat\u0131k gemi|amiral batt\u0131=2",
        "Pictionary?=0.5",
        "\u0130skambil=2",
        "Ludo=1"
      ]
    },
    {
      q: "Bir renk",
      a: [
        "Mavi=25",
        "K\u0131rm\u0131z\u0131=20",
        "Ye\u015Fil=15",
        "Sar\u0131=10",
        "Siyah=10",
        "Beyaz=10",
        "Mor=10",
        "Turuncu=8",
        "Pembe=8",
        "Lacivert=6",
        "Bordo=5",
        "Turkuaz=4",
        "Eflatun=2",
        "Fu\u015Fya=2",
        "Haki=2",
        "Bej=2",
        "Somon=2",
        "M\xFCrd\xFCm=1",
        "Vi\u015Fne\xE7\xFCr\xFC\u011F\xFC=1",
        "G\xFClkurusu=2",
        "Hardal=1",
        "Petrol mavisi|petrol ye\u015Fili=1",
        "Z\xFCmr\xFCt ye\u015Fili=1",
        "Krem=2",
        "F\xFCme=1",
        "Antrasit=1",
        "Lila=2",
        "Gri=6",
        "Kahverengi=6",
        "Alt\u0131n=2",
        "G\xFCm\xFC\u015F=2",
        "Bronz=1",
        "Mint=1",
        "Leylak=1",
        "F\u0131st\u0131k ye\u015Fili=1",
        "Kiremit=1",
        "Tar\xE7\u0131n=1",
        "Ekru=1",
        "Bak\u0131r=1",
        "Indigo|\xE7ivit=1",
        "Magenta=1",
        "Camel=0.5",
        "Nefti=0.5",
        "G\xF6k mavisi=1",
        "Ten rengi=1",
        "Zeytin ye\u015Fili=1"
      ]
    }
  ],
  // ---------- Gün 12 ----------
  [
    {
      q: "\u0130stanbul'da tarihi bir yap\u0131",
      a: [
        "Galata Kulesi=30",
        "K\u0131z Kulesi=20",
        "Topkap\u0131 Saray\u0131=15",
        "Dolmabah\xE7e Saray\u0131=12",
        "Ayasofya=20",
        "Yerebatan Sarn\u0131c\u0131=8",
        "Rumeli Hisar\u0131=6",
        "Anadolu Hisar\u0131=3",
        "Beylerbeyi Saray\u0131=3",
        "\xC7\u0131ra\u011Fan Saray\u0131=2",
        "Sultanahmet Camii|sultanahmet=8",
        "S\xFCleymaniye Camii|s\xFCleymaniye=6",
        "Kapal\u0131\xE7ar\u015F\u0131=6",
        "M\u0131s\u0131r \xC7ar\u015F\u0131s\u0131=4",
        "Bozdo\u011Fan Kemeri|valens su kemeri=3",
        "Yedikule Zindanlar\u0131|yedikule=2",
        "Haydarpa\u015Fa Gar\u0131=4",
        "Sirkeci Gar\u0131=2",
        "Tekfur Saray\u0131=1",
        "Ihlamur Kasr\u0131=1",
        "K\xFC\xE7\xFCksu Kasr\u0131=1",
        "Aynal\u0131kavak Kasr\u0131=1",
        "Kariye|kariye camii=2",
        "Aya \u0130rini=2",
        "Binbirdirek Sarn\u0131c\u0131=1",
        "Dikilita\u015F=2",
        "Y\u0131lanl\u0131 s\xFCtun=1",
        "Hipodrom|at meydan\u0131=1",
        "Pera Palas=1",
        "Ma\xE7ka Saray\u0131?=0.3",
        "Y\u0131ld\u0131z Saray\u0131=1",
        "Adalet Saray\u0131?=0.1",
        "Ortak\xF6y Camii=3",
        "R\xFCstem Pa\u015Fa Camii=1",
        "K\u0131l\u0131\xE7 Ali Pa\u015Fa Camii=1",
        "Beyaz\u0131t Kulesi=1",
        "Galata K\xF6pr\xFCs\xFC?=1",
        "Taksim Maksemi?=0.5"
      ]
    },
    {
      q: "Okulda teneff\xFCste yap\u0131lan bir \u015Fey",
      a: [
        "Top oynamak|futbol|~top=25",
        "Kantine gitmek|~kantin=20",
        "Simit almak|~simit=6",
        "Saklamba\xE7=5",
        "\u0130p atlamak|~ip=4",
        "Sohbet etmek|~sohbet|~konus=10",
        "Tuvalete gitmek|~tuvalet=8",
        "\xD6dev yeti\u015Ftirmek|~odev=8",
        "Beslenme yemek|~beslenme=6",
        "Ko\u015Fmak|~kos=6",
        "Misket=2",
        "Be\u015F ta\u015F=2",
        "Yakan top|yakar top=4",
        "Kovalamaca|elim sende=4",
        "Telefona bakmak|~telefon=6",
        "Kitap okumak|~kitap=2",
        "Uyumak|~uyu=3",
        "S\u0131raya kafa koymak|~sira=2",
        "Kavga etmek|~kavga=2",
        "Uyumak s\u0131rada=0.5",
        "Tost yemek|~tost=3",
        "Ayran i\xE7mek|~ayran=2",
        "Kopya \xE7ekmek|~kopya=2",
        "Bah\xE7eye \xE7\u0131kmak|~bahce=3",
        "Basketbol=2",
        "Voleybol=1",
        "Lang\u0131rt=1",
        "Masa tenisi=1"
      ]
    },
    {
      q: "T\xFCrkiye'de bir ada",
      a: [
        "B\xFCy\xFCkada=25",
        "Bozcaada=20",
        "G\xF6k\xE7eada=15",
        "Heybeliada=8",
        "Burgazada=4",
        "K\u0131nal\u0131ada=4",
        "Sedef Adas\u0131=1",
        "Av\u015Fa=6",
        "Marmara Adas\u0131=4",
        "Pa\u015Faliman\u0131=1",
        "Cunda|alibey adas\u0131=5",
        "Uzunada=1",
        "Kekova=2",
        "Akdamar=3",
        "Sedir Adas\u0131|kleopatra adas\u0131=2",
        "Tav\u015Fan Adas\u0131=1",
        "G\xFCvercinada=2",
        "Giresun Adas\u0131=2",
        "Sivriada=0.5",
        "K\u0131zkalesi?=0.5",
        "Ekinlik Adas\u0131=0.5",
        "Yass\u0131ada?=0.3",
        "Sedef=0.3",
        "Gemiler Adas\u0131=1",
        "Tav\u015Fan=0.3",
        "Ka\u015F\u0131k Adas\u0131=0.3",
        "Hay\u0131rs\u0131z Ada?=0.2",
        "Bal\u0131kesir Ayval\u0131k adalar\u0131?=0.1"
      ]
    },
    {
      q: "Plajda sat\u0131lan bir \u015Fey",
      a: [
        "M\u0131s\u0131r=25",
        "Dondurma=20",
        "Midye dolma|midye=12",
        "Simit=8",
        "Pamuk \u015Feker=6",
        "Karpuz=5",
        "\xC7i\u011F k\xF6fte=3",
        "Su=5",
        "G\xF6zleme=3",
        "Bira?=1",
        "G\xFCne\u015F kremi=4",
        "\u015Eapka=3",
        "Deniz yata\u011F\u0131|\u015Fi\u015Fme yatak=3",
        "Kova k\xFCrek=2",
        "Tost=3",
        "Limonata=2",
        "Ayran=2",
        "\xC7ay=2",
        "Kahve=1",
        "\xC7ekirdek=2",
        "Sandvi\xE7=1",
        "Meyve=2",
        "Plaj havlusu|havlu=1",
        "G\xF6zl\xFCk=1",
        "\u015Eezlong=2",
        "\u015Eemsiye=2",
        "Cips=1",
        "Kumpir?=0.5",
        "Lokma=1",
        "F\u0131st\u0131k=1",
        "Kokore\xE7?=0.5",
        "Kavun=1",
        "Buzlu badem?=0.2"
      ]
    },
    {
      q: "Yemeklerde kullan\u0131lan bir baharat",
      a: [
        "Karabiber=25",
        "Pul biber=20",
        "Kimyon=15",
        "Nane=10",
        "Kekik=10",
        "Sumak=6",
        "Tar\xE7\u0131n=6",
        "Zerde\xE7al=4",
        "\u0130sot=4",
        "Yenibahar=3",
        "Karanfil=2",
        "Kakule=2",
        "Zencefil=3",
        "K\xF6ri=3",
        "Muskat=1",
        "Mahlep=1",
        "\xC7\xF6rek otu=3",
        "Susam=2",
        "\xC7emen=1",
        "Defne yapra\u011F\u0131|defne=2",
        "Biberiye=2",
        "Safran=2",
        "Rezene=1",
        "Anason=1",
        "Ki\u015Fni\u015F=1",
        "Paprika|toz k\u0131rm\u0131z\u0131 biber|toz biber=4",
        "Mercank\xF6\u015Fk=1",
        "Tuz=2",
        "Reyhan|fesle\u011Fen=2",
        "Hardal tohumu=0.5",
        "K\u0131rm\u0131z\u0131 biber=4",
        "Ac\u0131 biber=2",
        "Vanilya=1",
        "Sar\u0131msak tozu=1"
      ]
    }
  ],
  // ---------- Gün 13 ----------
  [
    {
      q: "Bir dondurma \xE7e\u015Fidi",
      a: [
        "Vanilya|vanilyal\u0131=25",
        "\xC7ikolata|\xE7ikolatal\u0131=25",
        "\xC7ilek|\xE7ilekli=15",
        "Limon|limonlu=8",
        "Kaymak|kaymakl\u0131=8",
        "F\u0131st\u0131k|f\u0131st\u0131kl\u0131|antep f\u0131st\u0131kl\u0131=8",
        "Karamel=4",
        "Vi\u015Fne=3",
        "Kavun=2",
        "Karpuz=2",
        "Muz=3",
        "B\xF6\u011F\xFCrtlen=2",
        "Frambuaz=2",
        "Dut=2",
        "Sak\u0131z=2",
        "Kahve=2",
        "F\u0131nd\u0131k=3",
        "Mara\u015F dondurmas\u0131|mara\u015F=6",
        "Bal badem=1",
        "Mango=2",
        "Hindistan cevizi=1",
        "Kiraz=1",
        "Yabanmersini=1",
        "Kakao=1",
        "Oreo=1",
        "Mozaik=1",
        "Tiramisu=1",
        "\u015Eeftali=1",
        "Portakal=1",
        "Ananas=1",
        "Yo\u011Furtlu=1",
        "Lotus=1",
        "Sorbe=1"
      ]
    },
    {
      q: "\u0130zmir'de bir semt",
      a: [
        "Alsancak=25",
        "Kar\u015F\u0131yaka=20",
        "Bornova=15",
        "Buca=10",
        "Konak=10",
        "G\xF6ztepe=4",
        "G\xFCzelyal\u0131=3",
        "Karata\u015F=2",
        "Kemeralt\u0131=6",
        "Bostanl\u0131=6",
        "Bal\xE7ova=3",
        "Narl\u0131dere=3",
        "\xC7i\u011Fli=4",
        "Gaziemir=3",
        "Hatay=2",
        "\xDC\xE7kuyular=2",
        "Mavi\u015Fehir=4",
        "Bayrakl\u0131=4",
        "Pasaport=3",
        "Kordon=6",
        "Urla=2",
        "G\xFCzelbah\xE7e=2",
        "Karaba\u011Flar=2",
        "E\u015Frefpa\u015Fa=1",
        "Kadifekale=2",
        "Basmane=3",
        "\u015Eirinyer=2",
        "G\xFCr\xE7e\u015Fme=1",
        "Hilal=1",
        "Montr\xF6=1",
        "Kahramanlar=1",
        "\xC7e\u015Fme=2",
        "Ala\xE7at\u0131=2",
        "\u0130nciralt\u0131=2",
        "Bayrakl\u0131 Manavkuyu|manavkuyu=1",
        "Karantina=1",
        "Agora=0.5"
      ]
    },
    {
      q: "Kar ya\u011F\u0131nca yap\u0131lan bir \u015Fey",
      a: [
        "Kardan adam yapmak|~kardanadam=30",
        "Kartopu oynamak|~kartopu=25",
        "K\u0131zak kaymak|~kizak=10",
        "Kayak yapmak|~kayak=5",
        "Salep i\xE7mek|~salep|~sahlep=4",
        "S\u0131cak \xE7ikolata i\xE7mek|~sicakcikolata=3",
        "Okullar\u0131n tatil olmas\u0131n\u0131 beklemek|~tatil=10",
        "Foto\u011Fraf \xE7ekmek|~fotograf=6",
        "Pencereden izlemek|~pencere|~izle=6",
        "Evde oturmak|~evde=5",
        "Battaniyeye sar\u0131lmak|~battaniye=3",
        "Kar mele\u011Fi yapmak|~melek=3",
        "\xC7ay i\xE7mek|~cay=3",
        "Zincir takmak|~zincir=2",
        "K\xFCrek \xE7ekmek|~kurek=2",
        "Kar yemek|~karyemek=1",
        "Film izlemek|~film=2",
        "Kestane kebap|~kestane=2",
        "Trafikte kalmak|~trafik=3",
        "D\xFC\u015Fmek|~dus=2",
        "Tuz d\xF6kmek|~tuz=1",
        "Ku\u015Flara yem vermek|~yem=1",
        "Story atmak|~story=3"
      ]
    },
    {
      q: "Esnaf lokantas\u0131nda bulunan bir yemek",
      a: [
        "Kuru fasulye=30",
        "Pilav=15",
        "Mercimek \xE7orbas\u0131=10",
        "Karn\u0131yar\u0131k=10",
        "T\xFCrl\xFC=6",
        "Tas kebab\u0131=5",
        "\u0130zmir k\xF6fte=8",
        "Orman kebab\u0131=3",
        "H\xFCnkar be\u011Fendi=5",
        "Sulu k\xF6fte=4",
        "Nohut=5",
        "Taze fasulye=4",
        "Etli bamya=2",
        "Musakka=4",
        "Tavuk sote=4",
        "\u0130mam bay\u0131ld\u0131=3",
        "Kuzu incik=2",
        "Etli nohut=3",
        "Ispanak=2",
        "Biber dolmas\u0131=3",
        "Yaprak sarma=2",
        "Kabak dolmas\u0131=1",
        "Etli kuru fasulye=1",
        "P\u0131rasa=1",
        "Kereviz=1",
        "S\xFCtla\xE7=3",
        "Kemalpa\u015Fa=1",
        "Ayva tatl\u0131s\u0131=1",
        "Patl\u0131can musakka=1",
        "Kad\u0131nbudu k\xF6fte=2",
        "Ek\u015Fili k\xF6fte=1",
        "F\u0131r\u0131n makarna=1",
        "Mant\u0131=2",
        "Tavuk g\xF6\u011Fs\xFC=1",
        "K\u0131ymal\u0131 patates=1",
        "Elbasan tava=1",
        "Ka\u011F\u0131t kebab\u0131=0.5",
        "Domates \xE7orbas\u0131=2",
        "Ezogelin=2"
      ]
    },
    {
      q: "Bir m\xFCzik aleti",
      a: [
        "Ba\u011Flama|saz=25",
        "Gitar=20",
        "Piyano=15",
        "Keman=10",
        "Ud=8",
        "Kanun=6",
        "Ney=5",
        "Davul=8",
        "Zurna=6",
        "Kemen\xE7e=5",
        "Darbuka=6",
        "Def=4",
        "Klarnet=5",
        "C\xFCmb\xFC\u015F=1",
        "Tulum=3",
        "Kaval=3",
        "Mey=1",
        "Tambur=1",
        "Kud\xFCm=1",
        "\xC7ello|viyolonsel=3",
        "Fl\xFCt=4",
        "Trompet=3",
        "Saksafon=3",
        "Bateri=4",
        "Akordeon=3",
        "M\u0131z\u0131ka|armonika=3",
        "Org=2",
        "Arp=2",
        "Kontrbas=1",
        "Ukulele=2",
        "Ksilofon=2",
        "Zil=1",
        "Tef=1",
        "Trombon=1",
        "Obua=1",
        "Fagot=1",
        "Tuba=1",
        "Banjo=1",
        "Kabak kemane=1",
        "\xC7ifte=0.5",
        "Santur=1",
        "Rebap=0.5",
        "Erbane=0.5",
        "Mandolin=1",
        "Sitar=1"
      ]
    }
  ],
  // ---------- Gün 14 ----------
  [
    {
      q: "Okul \xE7antas\u0131nda bulunan bir \u015Fey",
      a: [
        "Kalem=20",
        "Defter=20",
        "Silgi=10",
        "Kalemt\u0131ra\u015F=6",
        "Kalemlik=6",
        "Kitap=10",
        "Cetvel=5",
        "Beslenme|beslenme \xE7antas\u0131=5",
        "Matara|su \u015Fi\u015Fesi=5",
        "Boya kalemi|kuru boya=4",
        "Pastel boya=2",
        "Suluboya=1",
        "Makas=2",
        "Yap\u0131\u015Ft\u0131r\u0131c\u0131|pritt=2",
        "Pergel=2",
        "\u0130letki=1",
        "G\xF6nye=1",
        "U\xE7=1",
        "T\xFCkenmez kalem=2",
        "Dolma kalem=1",
        "Mendil=2",
        "Islak mendil=2",
        "Atlas=1",
        "S\xF6zl\xFCk=1",
        "Hesap makinesi=2",
        "Telefon=2",
        "Kulakl\u0131k=1",
        "Para=1",
        "Karne?=0.3",
        "Ajanda=1",
        "Fosforlu kalem=2",
        "Not ka\u011F\u0131d\u0131=1",
        "\xC7ikolata=1",
        "\u015Eemsiye=1",
        "Anahtar=1"
      ]
    },
    {
      q: "Ege ya da Akdeniz k\u0131y\u0131s\u0131nda bir tatil yeri",
      a: [
        "Bodrum=30",
        "Marmaris=15",
        "Fethiye=12",
        "Ka\u015F=12",
        "Alanya=10",
        "\xC7e\u015Fme=12",
        "Ala\xE7at\u0131=8",
        "Ayval\u0131k=6",
        "Dat\xE7a=6",
        "Ku\u015Fadas\u0131=8",
        "Didim=4",
        "Side=4",
        "Kemer=4",
        "Belek=2",
        "Olimpos=3",
        "\xD6l\xFCdeniz=5",
        "G\xF6cek=3",
        "Dalyan=3",
        "Akyaka=3",
        "Assos=3",
        "Bozcaada=3",
        "Fo\xE7a=3",
        "Urla=2",
        "Seferihisar|s\u0131\u011Fac\u0131k=2",
        "Cunda=2",
        "G\xFCm\xFC\u015Fl\xFCk=2",
        "T\xFCrkb\xFCk\xFC=1",
        "Yal\u0131kavak=2",
        "Bitez=1",
        "Turgutreis=1",
        "K\u0131zkalesi=1",
        "Adrasan=2",
        "Patara=2",
        "Kekova=2",
        "Kalkan=3",
        "Selimiye=1",
        "Bozburun=1",
        "Sar\u0131germe=1",
        "Akb\xFCk=1",
        "Alt\u0131nkum=1",
        "Kabak Koyu=2",
        "\xC7\u0131ral\u0131=2",
        "Faralya=1",
        "Kapu\xE7inler?=0.1",
        "Antalya=4",
        "\u0130zmir=1",
        "\xD6ren=1",
        "K\xFC\xE7\xFCkkuyu=1",
        "Erdek?=0.3"
      ]
    },
    {
      q: "Bir b\xF6cek",
      note: "B\xF6cek (Insecta). \xD6r\xFCmcek, akrep, k\u0131rkayak b\xF6cek say\u0131lmaz.",
      a: [
        "Ar\u0131=20",
        "Kar\u0131nca=20",
        "Sinek|karasinek=15",
        "Sivrisinek=10",
        "Kelebek=15",
        "U\u011Fur b\xF6ce\u011Fi=10",
        "Hamamb\xF6ce\u011Fi|hamam b\xF6ce\u011Fi=10",
        "\xC7ekirge=6",
        "A\u011Fustos b\xF6ce\u011Fi=8",
        "Ate\u015F b\xF6ce\u011Fi=6",
        "Yusuf\xE7uk|k\u0131z b\xF6ce\u011Fi=3",
        "Tahtakurusu=2",
        "Bit=2",
        "Pire=2",
        "G\xFCve=2",
        "May\u0131s b\xF6ce\u011Fi=2",
        "Peygamberdevesi|peygamber devesi=3",
        "Gergedan b\xF6ce\u011Fi=2",
        "Bok b\xF6ce\u011Fi=2",
        "C\u0131rc\u0131r b\xF6ce\u011Fi=3",
        "Termit=1",
        "E\u015Fek ar\u0131s\u0131=3",
        "Bal ar\u0131s\u0131=2",
        "K\u0131nkanatl\u0131=0.5",
        "Ipek b\xF6ce\u011Fi=2",
        "T\u0131rt\u0131l=2",
        "Gece kelebe\u011Fi=1",
        "Sinek ku\u015Fu?=0",
        "Su b\xF6ce\u011Fi=0.5",
        "Kene?=0",
        "Yaprak biti=1",
        "A\u011Fa\xE7 kurdu=0.5"
      ]
    },
    {
      q: "Misafir gelince bir T\xFCrk annesinin yapt\u0131\u011F\u0131 \u015Fey",
      hint: "\xD6z\xFCn\xFC yazman yeterli.",
      note: "C\xFCmle tipi: anahtar kelime e\u015Fle\u015Fmesi.",
      a: [
        "\xC7ay demler|~cay=20",
        "En g\xFCzel bardaklar\u0131 \xE7\u0131kar\u0131r|~bardak|~misafirlik|~takim=15",
        "Ortal\u0131\u011F\u0131 toplar|~topla|~temizl=15",
        "Kek yapar|~kek=8",
        "Kolonya ikram eder|~kolonya=10",
        "Terlik verir|~terlik=8",
        "B\xF6rek yapar|~borek=5",
        "Misafir odas\u0131n\u0131 a\xE7ar|~oda=5",
        "\xC7ocu\u011Fa salona gelme der|~salon=3",
        "Kahve yapar|~kahve=5",
        "Lokum ikram eder|~lokum=3",
        "Yemek yapar|~yemek=5",
        "Yeni \xF6rt\xFCy\xFC serer|~ortu=4",
        "Ayakkab\u0131lar\u0131 dizer|~ayakkabi=2",
        "Ev hali kusura bakmay\u0131n der|~kusura|~evhali=6",
        "Meyve soyar|~meyve=3",
        "\xC7ocu\u011Fa g\xF6z k\u0131rpar|~goz=2",
        "K\u0131yafet de\u011Fi\u015Ftirir|~kiyafet|~giyin=3",
        "Haz\u0131rl\u0131k yapar|~hazir=2"
      ]
    },
    {
      q: "Bir kuruyemi\u015F",
      a: [
        "F\u0131nd\u0131k=20",
        "F\u0131st\u0131k|antep f\u0131st\u0131\u011F\u0131=20",
        "Ceviz=10",
        "Badem=10",
        "Leblebi=10",
        "\xC7ekirdek|ay \xE7ekirde\u011Fi=15",
        "Kaju=6",
        "Yer f\u0131st\u0131\u011F\u0131=5",
        "Kabak \xE7ekirde\u011Fi=5",
        "Kuru \xFCz\xFCm=3",
        "Kuru kay\u0131s\u0131=3",
        "Kuru incir=2",
        "Dut kurusu=2",
        "\xC7am f\u0131st\u0131\u011F\u0131=2",
        "Makadamya=1",
        "Pekan cevizi=1",
        "Kestane=1",
        "Brezilya cevizi=0.5",
        "Kavrulmu\u015F nohut=1",
        "M\u0131s\u0131r=1",
        "Hurma=1",
        "Cips?=0",
        "Kar\u0131\u015F\u0131k kuruyemi\u015F=1"
      ]
    }
  ],
  // ---------- Gün 15 ----------
  [
    {
      q: "Kahvehanede oynanan bir oyun",
      a: [
        "Okey=35",
        "Tavla=30",
        "Batak=10",
        "Pi\u015Fti=6",
        "King=5",
        "101|101 okey|y\xFCzbir=6",
        "\u0130skambil=3",
        "Domino=2",
        "Dama=2",
        "Satran\xE7=2",
        "Konken=2",
        "Bilardo=2",
        "Prefa?=0.5",
        "Poker=1",
        "Bl\xF6f=0.5",
        "Papaz ka\xE7t\u0131=0.5",
        "Batak e\u015Fli=0.3",
        "Seksek?=0",
        "Kahve fal\u0131?=0.2"
      ]
    },
    {
      q: "Bir \u015Ferbetli tatl\u0131",
      a: [
        "Baklava=40",
        "K\xFCnefe=15",
        "Kaday\u0131f|tel kaday\u0131f=10",
        "Tulumba=12",
        "\u015Eekerpare=10",
        "Revani=8",
        "Lokma=8",
        "Burma kaday\u0131f=3",
        "B\xFClb\xFCl yuvas\u0131=3",
        "\u015E\xF6biyet=3",
        "Kalburabast\u0131=3",
        "Han\u0131m g\xF6be\u011Fi=2",
        "Dilber duda\u011F\u0131=1",
        "Vezir parma\u011F\u0131=1",
        "Ekmek kaday\u0131f\u0131=4",
        "Kemalpa\u015Fa=3",
        "Halka tatl\u0131s\u0131=3",
        "Saray sarmas\u0131=1",
        "Cevizli sarma=1",
        "Kabak tatl\u0131s\u0131?=0.5",
        "Ayva tatl\u0131s\u0131?=0.5",
        "Hurma tatl\u0131s\u0131=2",
        "F\u0131st\u0131k sarmas\u0131=1",
        "Katmer?=0.5",
        "Has\u0131ralt\u0131=0.5",
        "S\xFCtl\xFC nuriye=1",
        "Midye baklava=0.5",
        "Peynir tatl\u0131s\u0131=1"
      ]
    },
    {
      q: "Bo\u011Faz k\u0131y\u0131s\u0131nda bir semt",
      a: [
        "Bebek=25",
        "Ortak\xF6y=20",
        "Be\u015Fikta\u015F=15",
        "\xDCsk\xFCdar=15",
        "Arnavutk\xF6y=6",
        "Kuru\xE7e\u015Fme=4",
        "Rumelihisar\u0131=4",
        "Emirgan=6",
        "\u0130stinye=4",
        "Yenik\xF6y=4",
        "Tarabya=4",
        "Sar\u0131yer=6",
        "Rumelikava\u011F\u0131=3",
        "Kuzguncuk=8",
        "Beylerbeyi=6",
        "\xC7engelk\xF6y=8",
        "Vanik\xF6y=2",
        "Kandilli=4",
        "Anadoluhisar\u0131=3",
        "Kanl\u0131ca=4",
        "\xC7ubuklu=1",
        "Pa\u015Fabah\xE7e=1",
        "Beykoz=3",
        "Anadolukava\u011F\u0131=2",
        "Salacak=2",
        "Kabata\u015F=2",
        "Baltaliman\u0131=1",
        "Kire\xE7burnu=1",
        "B\xFCy\xFCkdere=1",
        "Garip\xE7e=1",
        "Poyrazk\xF6y=1",
        "Rumelifeneri=1",
        "Karak\xF6y=1",
        "Harem=1",
        "Nakka\u015Ftepe?=0.3"
      ]
    },
    {
      q: "Bir masal ya da halk hik\xE2yesi karakteri",
      a: [
        "Kelo\u011Flan=35",
        "Nasreddin Hoca=25",
        "Karag\xF6z=8",
        "Hacivat=8",
        "Dede Korkut=4",
        "K\xF6ro\u011Flu=4",
        "Tepeg\xF6z=3",
        "Deli Dumrul=2",
        "Bams\u0131 Beyrek=1",
        "Ferhat=3",
        "\u015Eirin=3",
        "Kerem=2",
        "Asl\u0131=2",
        "Leyla=2",
        "Mecnun=2",
        "K\u0131rk Haramiler|ali baba=2",
        "Alaaddin=2",
        "Pamuk Prenses?=1",
        "K\u0131rm\u0131z\u0131 Ba\u015Fl\u0131kl\u0131 K\u0131z=3",
        "K\xFClkedisi=2",
        "Cin Ali?=1",
        "Dev anas\u0131=2",
        "Peri=1",
        "\u015Eahmeran=4",
        "Tepeg\xF6z devi=0.5",
        "Battal Gazi?=0.5",
        "H\u0131z\u0131r?=0",
        "Bezirgan ba\u015F\u0131=0.5",
        "K\xF6se=0.5",
        "Kafda\u011F\u0131 devi?=0.3",
        "Arzu ile Kamber|arzu|kamber=1",
        "Tahir ile Z\xFChre|tahir|z\xFChre=1",
        "Yunus Emre?=0"
      ]
    },
    {
      q: "Tosta konan bir \u015Fey",
      a: [
        "Ka\u015Far=35",
        "Sucuk=25",
        "Salam=8",
        "Sosis=4",
        "Domates=6",
        "Beyaz peynir=6",
        "Ket\xE7ap=4",
        "Mayonez=3",
        "Tur\u015Fu=3",
        "Kavurma=3",
        "Mantar=2",
        "Biber=2",
        "Zeytin=2",
        "Yumurta=1",
        "Tereya\u011F\u0131=3",
        "Hardal=1",
        "Jambon=1",
        "F\xFCme et=1",
        "Past\u0131rma=2",
        "K\u0131yma=1",
        "Ton bal\u0131\u011F\u0131=1",
        "Patates=1",
        "Kekik=1",
        "Pul biber=1",
        "Hellim=1",
        "Avokado=0.5",
        "Lor=0.5",
        "Ayval\u0131k tostu=1",
        "Kar\u0131\u015F\u0131k=3"
      ]
    }
  ],
  // ---------- Gün 16 ----------
  [
    {
      q: "Bir kahve \xE7e\u015Fidi",
      a: [
        "T\xFCrk kahvesi=35",
        "Filtre kahve|filtre=15",
        "Espresso=10",
        "Latte=10",
        "Cappuccino|kapu\xE7ino=8",
        "Americano=6",
        "Mocha=4",
        "Macchiato=3",
        "Flat white=2",
        "Menengi\xE7 kahvesi|menengi\xE7=4",
        "Dibek kahvesi=3",
        "M\u0131rra=3",
        "S\xFCtl\xFC T\xFCrk kahvesi=1",
        "Damla sak\u0131zl\u0131 kahve=1",
        "Cortado=1",
        "Frappe=2",
        "So\u011Fuk kahve|cold brew|iced latte=3",
        "Haz\u0131r kahve|neskafe|nescafe=6",
        "Affogato=1",
        "Kenger kahvesi=1",
        "Osmanl\u0131 kahvesi=1",
        "Irish coffee?=0.5",
        "Ristretto=1",
        "Lungo=1",
        "Dalgona=1",
        "Chemex=0.5",
        "French press=1",
        "Mocha frappe=0.3",
        "Karamel macchiato=1",
        "Kum kahvesi=1",
        "\xDC\xE7 \xFC bir arada|3 \xFC 1 arada=2"
      ]
    },
    {
      q: "Bir evcil hayvan",
      a: [
        "Kedi=35",
        "K\xF6pek=30",
        "Muhabbet ku\u015Fu=8",
        "Bal\u0131k|japon bal\u0131\u011F\u0131=6",
        "Hamster=5",
        "Tav\u015Fan=5",
        "Kaplumba\u011Fa=4",
        "Kanarya=3",
        "Papa\u011Fan=3",
        "Kirpi=1",
        "Gine domuzu|kobay=2",
        "Iguana=1",
        "Y\u0131lan?=1",
        "Gelincik=0.5",
        "Sincap?=0.3",
        "Tavuk=1",
        "\xD6rdek=0.5",
        "At?=1",
        "Ke\xE7i?=0.3",
        "Bukalemun=0.5",
        "\xD6r\xFCmcek?=0.2",
        "Fare=1",
        "Chinchilla|\u015Fin\u015Fila=1",
        "S\xFCl\xFCn?=0.1"
      ]
    },
    {
      q: "T\xFCrkiye'de g\xF6r\xFClmesi gereken bir yer",
      a: [
        "Kapadokya=30",
        "Pamukkale=25",
        "Efes=10",
        "Uzung\xF6l=6",
        "\xD6l\xFCdeniz=8",
        "Salda G\xF6l\xFC=5",
        "Nemrut Da\u011F\u0131=5",
        "Ayder Yaylas\u0131|ayder=3",
        "S\xFCmela Manast\u0131r\u0131|s\xFCmela=4",
        "Sakl\u0131kent Kanyonu|sakl\u0131kent=4",
        "Ihlara Vadisi=3",
        "Abant=3",
        "Yedig\xF6ller=2",
        "Kelebekler Vadisi=3",
        "Tortum \u015Eelalesi=2",
        "D\xFCden \u015Eelalesi=2",
        "Manavgat \u015Eelalesi=1",
        "Karag\xF6l=1",
        "Ka\xE7kar Da\u011Flar\u0131=2",
        "G\xF6beklitepe=5",
        "Ani Harabeleri=2",
        "Kekova=2",
        "Patara=2",
        "Olimpos=2",
        "\xC7\u0131ral\u0131=1",
        "Damlata\u015F Ma\u011Faras\u0131=1",
        "Karain Ma\u011Faras\u0131=0.5",
        "\u0130nsuyu Ma\u011Faras\u0131=0.5",
        "Zigana=0.5",
        "Sar\u0131kam\u0131\u015F=1",
        "Uluda\u011F=2",
        "Safranbolu=4",
        "Mardin=4",
        "Galata Kulesi=1",
        "Truva|troya=3",
        "Bergama=2",
        "Afrodisias=2",
        "Hasankeyf=2",
        "Zeugma=2",
        "Akdamar Adas\u0131=2",
        "\u0130shak Pa\u015Fa Saray\u0131=2",
        "\u015Eirince=3",
        "Amasra=2",
        "Beypazar\u0131=2",
        "Cumal\u0131k\u0131z\u0131k=2",
        "Hattu\u015Fa=2",
        "Aspendos=2",
        "Perge=1",
        "Kaz Da\u011Flar\u0131=2",
        "Bozcaada=1"
      ]
    },
    {
      q: "Bir okul e\u015Fyas\u0131",
      a: [
        "Kalem=20",
        "Silgi=15",
        "Defter=15",
        "Kalemt\u0131ra\u015F=10",
        "Cetvel=8",
        "Pergel=5",
        "\u0130letki=3",
        "G\xF6nye=2",
        "Boya kalemi=4",
        "Pastel boya=3",
        "Suluboya=3",
        "Makas=3",
        "Yap\u0131\u015Ft\u0131r\u0131c\u0131=3",
        "Kur\u015Fun kalem=3",
        "Dolma kalem=1",
        "T\xFCkenmez kalem=2",
        "U\xE7=1",
        "M\xFCrekkep=1",
        "Kalemlik=4",
        "Beslenme \xE7antas\u0131=2",
        "Matara=2",
        "\xD6nl\xFCk=3",
        "Atlas=1",
        "S\xF6zl\xFCk=1",
        "\xC7anta=5",
        "Tahta|yaz\u0131 tahtas\u0131=2",
        "Tebe\u015Fir=3",
        "S\u0131ra=2",
        "Ak\u0131ll\u0131 tahta=1",
        "Harita=1",
        "K\xFCre=1",
        "Hesap makinesi=1",
        "Fon kartonu|karton=2",
        "Grafik ka\u011F\u0131d\u0131?=0.3",
        "Abak\xFCs=1",
        "Mezura?=0.2"
      ]
    },
    {
      q: "Bir salata \xE7e\u015Fidi",
      a: [
        "\xC7oban salata=35",
        "Gavurda\u011F\u0131=10",
        "Mevsim salata=10",
        "Piyaz=8",
        "Patates salatas\u0131=6",
        "Rus salatas\u0131=4",
        "K\u0131s\u0131r=8",
        "Roka salatas\u0131=3",
        "Semizotu salatas\u0131=2",
        "Ye\u015Fil salata=4",
        "Sezar salata=6",
        "Ton bal\u0131kl\u0131 salata=3",
        "Makarna salatas\u0131=3",
        "Ka\u015F\u0131k salata=3",
        "Mercimek salatas\u0131=2",
        "Fasulye piyaz\u0131=1",
        "Patl\u0131can salatas\u0131=3",
        "K\xF6zlenmi\u015F biber salatas\u0131=1",
        "Cac\u0131k?=0.5",
        "Yo\u011Furtlu salata=1",
        "Akdeniz salatas\u0131=2",
        "Tavuklu salata=2",
        "Kinoa salatas\u0131=1",
        "Bulgur salatas\u0131=1",
        "Havu\xE7 salatas\u0131=1",
        "Lahana salatas\u0131=2",
        "Hellimli salata=1",
        "Meksika fasulyeli salata=0.5",
        "Kuskus salatas\u0131=1",
        "S\xF6\u011F\xFC\u015F=2",
        "Ezme=1",
        "Pancar salatas\u0131=1",
        "Turp salatas\u0131=0.5"
      ]
    }
  ],
  // ---------- Gün 17 ----------
  [
    {
      q: "Ekme\u011Fe s\xFCr\xFClen bir \u015Fey",
      a: [
        "Tereya\u011F\u0131=25",
        "Re\xE7el=20",
        "Bal=15",
        "Nutella|\xE7ikolata kremas\u0131|f\u0131nd\u0131k kremas\u0131=15",
        "Kaymak=6",
        "Tahin pekmez|tahin=6",
        "Pekmez=4",
        "Zeytin ezmesi=3",
        "Acuka=2",
        "Muhammara=1",
        "Labne=3",
        "Krem peynir=3",
        "Margarin=3",
        "Mayonez=2",
        "Ket\xE7ap=1",
        "Hardal=1",
        "F\u0131st\u0131k ezmesi=3",
        "Humus=1",
        "Avokado=1",
        "Domates sal\xE7as\u0131|sal\xE7a=2",
        "Biber sal\xE7as\u0131=1",
        "Zeytinya\u011F\u0131=2",
        "Lor=0.5",
        "S\xFCr\xFClebilir peynir=1",
        "Helva=1",
        "Ha\u015Fha\u015F ezmesi=1",
        "Cevizli tahin?=0.3",
        "Sar\u0131msakl\u0131 yo\u011Furt?=0.3",
        "Kuru \xFCz\xFCm ezmesi?=0.1"
      ]
    },
    {
      q: "Bir kamp malzemesi",
      a: [
        "\xC7ad\u0131r=35",
        "Uyku tulumu=20",
        "Mat|kamp mat\u0131=6",
        "Fener|el feneri=8",
        "Kafa lambas\u0131=4",
        "Kamp oca\u011F\u0131|ocak=5",
        "\xC7ak\u0131=5",
        "Termos=4",
        "Matara=3",
        "\u0130p=2",
        "Kibrit|\xE7akmak=5",
        "Mangal=3",
        "Sandalye|kamp sandalyesi=3",
        "Pusula=2",
        "Harita=1",
        "S\u0131rt \xE7antas\u0131=3",
        "Gaz kartu\u015Fu|t\xFCp=2",
        "Sinek kovucu=2",
        "Battaniye=2",
        "Balta=2",
        "Kazma k\xFCrek|k\xFCrek=1",
        "Su=2",
        "Konserve=2",
        "Hamak=2",
        "Powerbank=1",
        "Ya\u011Fmurluk=2",
        "Polar=1",
        "Kamp masas\u0131=1",
        "\u0130lk yard\u0131m \xE7antas\u0131=2",
        "Kaz\u0131k=1",
        "\xC7aydanl\u0131k=1",
        "Telsiz=0.5",
        "G\xFCne\u015F paneli=0.5"
      ]
    },
    {
      q: "Kahvalt\u0131da i\xE7ilen bir \u015Fey",
      a: [
        "\xC7ay=50",
        "T\xFCrk kahvesi|kahve=10",
        "Portakal suyu=8",
        "S\xFCt=8",
        "Ayran=2",
        "Ihlamur=1",
        "Su=2",
        "Filtre kahve=3",
        "Meyve suyu=3",
        "Nescafe|haz\u0131r kahve=2",
        "Bitki \xE7ay\u0131=2",
        "Ada \xE7ay\u0131=1",
        "Ye\u015Fil \xE7ay=2",
        "Limonata=1",
        "Kefir=1",
        "Smoothie=1",
        "S\u0131cak \xE7ikolata=1",
        "Salep=0.5",
        "Kakaolu s\xFCt=1",
        "Soda=1",
        "Rezene \xE7ay\u0131=0.3",
        "Papatya \xE7ay\u0131=0.5"
      ]
    },
    {
      q: "Bir kuma\u015F t\xFCr\xFC",
      a: [
        "Pamuk|pamuklu=20",
        "Keten=15",
        "\u0130pek=15",
        "Y\xFCn=10",
        "Kadife=10",
        "Saten=8",
        "\u015Eifon=6",
        "Kot|denim=8",
        "Polyester=5",
        "Viskon=4",
        "Ka\u015Fmir=3",
        "T\xFCl=3",
        "Gabardin=2",
        "Tafta=1",
        "Krep=2",
        "Organze=1",
        "Pazen=2",
        "Flanel=2",
        "Kanvas=1",
        "Likra=2",
        "S\xFCet=2",
        "Basma=2",
        "Patiska=1",
        "Alpaka=1",
        "Tiftik=1",
        "Penye=3",
        "Polar=3",
        "Dantel=2",
        "\u015Eile bezi=2",
        "Kadife kordon=0.5",
        "Jarse?=0.5",
        "Brokar=1",
        "Jakar=1",
        "Muslin|m\xFCslin=1",
        "Triko=1",
        "Tvid|t\xFCvit=1",
        "Neopren=0.5",
        "Akrilik=1",
        "Kreton=0.5",
        "Poplin=1"
      ]
    },
    {
      q: "T\xFCrkiye'de bir \u015Fehrin me\u015Fhur yiyece\u011Fi",
      hint: "Yiyece\u011Fin ad\u0131n\u0131 yaz (\xF6rn. bir ilin me\u015Fhur tatl\u0131s\u0131).",
      a: [
        "Gaziantep baklavas\u0131|baklava=25",
        "Adana kebab\u0131=15",
        "\u0130skender=12",
        "Kayseri mant\u0131s\u0131|mant\u0131=10",
        "Afyon kayma\u011F\u0131|kaymak=4",
        "Bursa kestane \u015Fekeri|kestane \u015Fekeri=4",
        "Erzurum ca\u011F kebab\u0131|ca\u011F kebab\u0131=6",
        "Tokat kebab\u0131=2",
        "Kastamonu etli ekme\u011Fi|etli ekmek=3",
        "Konya etli ekme\u011Fi=3",
        "Safranbolu lokumu=2",
        "Hatay k\xFCnefesi|k\xFCnefe=8",
        "Mara\u015F dondurmas\u0131=6",
        "Malatya kay\u0131s\u0131s\u0131|kay\u0131s\u0131=5",
        "Trabzon hamsisi|hamsi=4",
        "\u0130neg\xF6l k\xF6fte=4",
        "Tekirda\u011F k\xF6fte=3",
        "Ak\xE7aabat k\xF6fte=3",
        "\u015Eanl\u0131urfa \xE7i\u011F k\xF6fte|\xE7i\u011F k\xF6fte=6",
        "Ayval\u0131k tostu=3",
        "Kayseri past\u0131rmas\u0131|past\u0131rma=6",
        "Kayseri sucu\u011Fu=2",
        "Edirne ci\u011Feri|tava ci\u011Fer=4",
        "Bolu \xE7ikolatas\u0131?=0.5",
        "Eski\u015Fehir \xE7ib\xF6rek|\xE7i\u011Fb\xF6rek=4",
        "Eski\u015Fehir met helvas\u0131|met helvas\u0131=1",
        "Bayburt tava?=0.3",
        "Sivas k\xF6fte=1",
        "Mardin kaburga dolmas\u0131|kaburga dolmas\u0131=2",
        "Isparta g\xFCl lokumu?=0.5",
        "Ayd\u0131n inciri|incir=2",
        "Ezine peyniri=2",
        "Kars ka\u015Far\u0131|kars gravyeri=2",
        "Antep f\u0131st\u0131\u011F\u0131=3",
        "Diyarbak\u0131r karpuzu=1",
        "Amasya elmas\u0131=1",
        "Giresun f\u0131nd\u0131\u011F\u0131|f\u0131nd\u0131k=2",
        "Rize \xE7ay\u0131|\xE7ay=2",
        "Bursa pideba\u015F\u0131=1",
        "K\xFCtahya cimcik?=0.3",
        "Afyon sucu\u011Fu=2",
        "\u0130zmir boyozu|boyoz=4",
        "\u0130zmir kumrusu|kumru=3",
        "Ordu pancar\u0131?=0.1",
        "Elaz\u0131\u011F orcik|orcik=1",
        "Bolu mengen pilav\u0131?=0.3",
        "Van kahvalt\u0131s\u0131|van otlu peyniri=2",
        "Mu\u011Fla \xE7\xF6kertme|\xE7\xF6kertme kebab\u0131=2",
        "Tarsus cezeryesi|cezerye=1",
        "Beypazar\u0131 kurusu=1"
      ]
    }
  ]
];

// src/lib/schema-sql.ts
var SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS days (
  day_id TEXT PRIMARY KEY,
  pack_no INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'live',
  finalized_at TEXT,
  total_players INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY,
  day_id TEXT NOT NULL REFERENCES days(day_id),
  sort_order INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  hint TEXT,
  verify_note TEXT,
  UNIQUE(day_id, sort_order)
);

CREATE TABLE IF NOT EXISTS canonical_answers (
  id INTEGER PRIMARY KEY,
  question_id INTEGER NOT NULL REFERENCES questions(id),
  text TEXT NOT NULL,
  seed_weight REAL NOT NULL DEFAULT 1,
  live_count INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'seed',
  unsure INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_canon_q ON canonical_answers(question_id);

CREATE TABLE IF NOT EXISTS answer_aliases (
  question_id INTEGER NOT NULL,
  alias_key TEXT NOT NULL,
  canonical_id INTEGER NOT NULL REFERENCES canonical_answers(id),
  created_by TEXT NOT NULL DEFAULT 'seed',
  PRIMARY KEY (question_id, alias_key)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  day_id TEXT NOT NULL,
  player_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  total_score INTEGER,
  UNIQUE(day_id, player_hash)
);
CREATE INDEX IF NOT EXISTS idx_sessions_ip ON sessions(day_id, ip_hash);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id),
  question_id INTEGER NOT NULL REFERENCES questions(id),
  raw_text TEXT NOT NULL,
  match_key TEXT NOT NULL,
  canonical_id INTEGER,
  verdict TEXT NOT NULL,
  live_points INTEGER,
  live_rarity REAL,
  final_points INTEGER,
  final_rarity REAL,
  answered_ms INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(session_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_sub_q ON submissions(question_id, verdict);

CREATE TABLE IF NOT EXISTS pending_reviews (
  question_id INTEGER NOT NULL,
  match_key TEXT NOT NULL,
  sample_text TEXT NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'queued',
  resolved_canonical_id INTEGER,
  created_at TEXT NOT NULL,
  PRIMARY KEY (question_id, match_key)
);

CREATE TABLE IF NOT EXISTS rate_buckets (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_reset ON rate_buckets(reset_at);
`.trim();

// src/lib/time.ts
var GAME_TZ = "Europe/Istanbul";
var fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: GAME_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});
function istanbulDayId(at = /* @__PURE__ */ new Date()) {
  return fmt.format(at);
}
function addDays(dayId, delta) {
  const [y, m, d] = dayId.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d) + delta * 864e5;
  return new Date(t).toISOString().slice(0, 10);
}
function msUntilNextIstanbulMidnight(at = /* @__PURE__ */ new Date()) {
  const today = istanbulDayId(at);
  const tomorrow = addDays(today, 1);
  const [y, m, d] = tomorrow.split("-").map(Number);
  const guessUtc = Date.UTC(y, m - 1, d, 0, 0, 0);
  const offsetMin = istanbulOffsetMinutes(new Date(guessUtc));
  return guessUtc - offsetMin * 6e4 - at.getTime();
}
function istanbulOffsetMinutes(at) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: GAME_TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).formatToParts(at);
  const get = (t) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(at.getTime() / 1e3) * 1e3) / 6e4);
}
function dayToFinalize(at = /* @__PURE__ */ new Date()) {
  return istanbulDayId(new Date(at.getTime() - 5 * 6e4));
}

// src/lib/bootstrap.ts
function parseEntry(entry) {
  const [body, w] = entry.split("=");
  const weight = w === void 0 ? 2 : Number(w);
  const parts = body.split("|").map((x) => x.trim()).filter(Boolean);
  let text = parts[0] ?? "";
  const unsure = text.endsWith("?");
  if (unsure) text = text.slice(0, -1).trim();
  const aliases = [text, ...parts.slice(1)].map((a) => a.startsWith("~") ? "~" + matchKey(a.slice(1)) : matchKey(a));
  return { text, weight, unsure, aliases };
}
async function tableExists(db, name) {
  const row = await db.prepare(
    "SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name=? LIMIT 1"
  ).bind(name).first();
  return Boolean(row);
}
async function dayCount(db) {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM days").first();
  return Number(row?.n ?? 0);
}
async function flush(db, stmts) {
  const CHUNK = 200;
  for (let i = 0; i < stmts.length; i += CHUNK) {
    await db.batch(stmts.slice(i, i + CHUNK));
  }
  stmts.length = 0;
}
async function seedFromToday(db, today) {
  const start = today;
  const stmts = [];
  let qid = 0;
  let cid = 0;
  let questions = 0;
  const days = DAYS.length;
  const end = addDays(start, days - 1);
  for (let i = 0; i < days; i++) {
    const dayId = addDays(start, i);
    const pack = DAYS[i];
    stmts.push(db.prepare("INSERT OR IGNORE INTO days (day_id, pack_no, status) VALUES (?, ?, 'live')").bind(dayId, i + 1));
    for (let j = 0; j < pack.length; j++) {
      const item = pack[j];
      qid++;
      questions++;
      stmts.push(db.prepare(
        "INSERT OR IGNORE INTO questions (id, day_id, sort_order, prompt, hint, verify_note) VALUES (?, ?, ?, ?, ?, ?)"
      ).bind(qid, dayId, j + 1, item.q, item.hint ?? null, item.note ?? null));
      const seen = /* @__PURE__ */ new Set();
      for (const entry of item.a) {
        const e = parseEntry(entry);
        if (e.weight === 0) {
          const k = e.aliases[0];
          if (k && !seen.has(k)) {
            seen.add(k);
            stmts.push(db.prepare(
              "INSERT OR IGNORE INTO pending_reviews (question_id, match_key, sample_text, hit_count, status, created_at) VALUES (?, ?, ?, 0, 'rejected', datetime('now'))"
            ).bind(qid, k, e.text));
          }
          continue;
        }
        const fresh = e.aliases.filter((a) => a && !seen.has(a));
        if (!fresh.length) continue;
        cid++;
        stmts.push(db.prepare(
          "INSERT OR IGNORE INTO canonical_answers (id, question_id, text, seed_weight, is_public, source, unsure) VALUES (?, ?, ?, ?, 1, 'seed', ?)"
        ).bind(cid, qid, e.text, e.weight, e.unsure ? 1 : 0));
        for (const a of fresh) {
          seen.add(a);
          stmts.push(db.prepare(
            "INSERT OR IGNORE INTO answer_aliases (question_id, alias_key, canonical_id) VALUES (?, ?, ?)"
          ).bind(qid, a, cid));
        }
      }
    }
    if (stmts.length >= 200) await flush(db, stmts);
  }
  if (stmts.length) await flush(db, stmts);
  return { days, questions, start, end };
}
var ready = false;
var inflight = null;
async function ensureBootstrap(db, today = istanbulDayId()) {
  if (ready) {
    return { ok: true, alreadySeeded: true, schemaApplied: false, days: 0, questions: 0, start: null, end: null };
  }
  if (inflight) return inflight;
  inflight = (async () => {
    let schemaApplied = false;
    if (!await tableExists(db, "days")) {
      await db.executeMultiple(SCHEMA_SQL);
      schemaApplied = true;
    } else if (!await tableExists(db, "rate_buckets")) {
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
      return { ok: true, alreadySeeded: true, schemaApplied, days: n, questions: 0, start: null, end: null };
    }
    const seeded = await seedFromToday(db, today);
    ready = true;
    return { ok: true, alreadySeeded: false, schemaApplied: true, ...seeded };
  })();
  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

// src/lib/rate-limit.ts
var DEFAULT_LIMIT = 60;
var WINDOW_MS = 6e4;
async function rateLimited(db, key, limit = DEFAULT_LIMIT, now2 = Date.now()) {
  const resetAt = now2 + WINDOW_MS;
  const row = await db.prepare(
    `INSERT INTO rate_buckets (key, count, reset_at)
     VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN rate_buckets.reset_at <= ? THEN 1 ELSE rate_buckets.count + 1 END,
       reset_at = CASE WHEN rate_buckets.reset_at <= ? THEN excluded.reset_at ELSE rate_buckets.reset_at END
     RETURNING count, reset_at`
  ).bind(key, resetAt, now2, now2).first();
  return (row?.count ?? 1) > limit;
}

// src/worker.ts
var json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra }
});
var err = (status, code, message) => json({ error: code, message }, status);
function now(env) {
  if (env.DEV_MODE === "1" && env.FAKE_NOW) return new Date(env.FAKE_NOW);
  return /* @__PURE__ */ new Date();
}
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function clientIp(req, env) {
  if (env.DEV_MODE === "1") {
    const dev = req.headers.get("x-dev-ip");
    if (dev) return dev;
  }
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || req.headers.get("cf-connecting-ip") || "0.0.0.0";
}
async function rateLimited2(env, key) {
  try {
    return await rateLimited(env.DB, key);
  } catch (e) {
    console.log("rate limit db", String(e));
    return false;
  }
}
async function verifyTurnstile(env, token, ip) {
  if (!token) return false;
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET);
  body.append("response", token);
  body.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = await res.json();
    return !!data.success;
  } catch (e) {
    return env.DEV_MODE === "1" && env.TURNSTILE_SECRET.startsWith("1x0000") && token === "XXXX.DUMMY.TOKEN.XXXX";
  }
}
async function dailySalt(env, dayId) {
  return sha256(`${env.SALT_SECRET}:${dayId}`);
}
var aliasCache = /* @__PURE__ */ new Map();
async function loadAliases(env, questionId) {
  const c = aliasCache.get(questionId);
  if (c && Date.now() - c.at < 3e4) return c.aliases;
  const { results } = await env.DB.prepare(
    "SELECT alias_key AS key, canonical_id AS canonicalId FROM answer_aliases WHERE question_id = ?"
  ).bind(questionId).all();
  aliasCache.set(questionId, { at: Date.now(), aliases: results });
  return results;
}
async function loadCanon(env, questionId) {
  const { results } = await env.DB.prepare(
    "SELECT id, text, seed_weight, is_public, source FROM canonical_answers WHERE question_id = ?"
  ).bind(questionId).all();
  return results;
}
async function liveRarity(env, questionId, canonicalId) {
  const alpha = Number(env.ALPHA ?? DEFAULT_ALPHA);
  const canon = await loadCanon(env, questionId);
  const priors = priorsFromWeights(new Map(canon.map((c) => [c.id, c.seed_weight])));
  const row = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM submissions WHERE question_id = ?1) AS total,
            (SELECT COUNT(*) FROM submissions WHERE question_id = ?1 AND canonical_id = ?2 AND verdict = 'valid') AS cnt`
  ).bind(questionId, canonicalId).first();
  const p = rarity({ liveCount: row?.cnt ?? 0, totalPlayers: row?.total ?? 0, prior: priors.get(canonicalId) ?? 0, alpha });
  return { p, points: pointsFor(p), total: row?.total ?? 0, count: row?.cnt ?? 0 };
}
function describe(verdict, p, points) {
  const tier = tierFor(p, verdict);
  return { tier, emoji: TIER_EMOJI[tier], label: TIER_LABEL[tier], percent: p === null ? null : formatPercent(p), points };
}
async function finalizeDay(env, dayId, judge) {
  const alpha = Number(env.ALPHA ?? DEFAULT_ALPHA);
  const autoMin = Number(env.PENDING_AUTO_ACCEPT_MIN ?? 3);
  const day = await env.DB.prepare("SELECT * FROM days WHERE day_id = ?").bind(dayId).first();
  if (!day) return { ok: false, reason: "g\xFCn yok" };
  const { results: questions } = await env.DB.prepare(
    "SELECT * FROM questions WHERE day_id = ? ORDER BY sort_order"
  ).bind(dayId).all();
  const ts = (/* @__PURE__ */ new Date()).toISOString();
  const summary = [];
  const log = { acceptedByJudge: 0, acceptedByCrowd: 0, unreviewed: 0 };
  for (const q of questions) {
    const { results: queued } = await env.DB.prepare(
      `SELECT pr.match_key, pr.sample_text,
              (SELECT COUNT(DISTINCT s.session_id) FROM submissions s WHERE s.question_id = pr.question_id AND s.match_key = pr.match_key) AS sessions
         FROM pending_reviews pr WHERE pr.question_id = ? AND pr.status = 'queued'`
    ).bind(q.id).all();
    let judged = /* @__PURE__ */ new Map();
    if (queued.length && judge.available) {
      try {
        const canon2 = await loadCanon(env, q.id);
        const verdicts = await judge.judge({ prompt: q.prompt, answers: queued.map((x) => x.sample_text), knownCanonicals: canon2.map((c) => c.text) });
        for (const v of verdicts) judged.set(matchKey(v.answer), !!v.valid && !v.offensive);
      } catch (e) {
        if (!(e instanceof QuotaExceededError)) console.log("judge error", String(e));
        judged = /* @__PURE__ */ new Map();
      }
    }
    for (const item of queued) {
      const byJudge = judged.get(item.match_key);
      const accept = byJudge === true || byJudge === void 0 && item.sessions >= autoMin;
      if (byJudge === false) {
        await env.DB.prepare("UPDATE pending_reviews SET status='rejected' WHERE question_id=? AND match_key=?").bind(q.id, item.match_key).run();
        continue;
      }
      if (!accept) {
        log.unreviewed++;
        continue;
      }
      const ins = await env.DB.prepare(
        "INSERT INTO canonical_answers (question_id, text, seed_weight, is_public, source) VALUES (?, ?, 0, 0, ?) RETURNING id"
      ).bind(q.id, cleanText(item.sample_text), byJudge ? "llm" : "crowd").first();
      await env.DB.batch([
        env.DB.prepare("INSERT OR IGNORE INTO answer_aliases (question_id, alias_key, canonical_id, created_by) VALUES (?, ?, ?, ?)").bind(q.id, item.match_key, ins.id, byJudge ? "llm" : "crowd"),
        env.DB.prepare("UPDATE pending_reviews SET status='accepted', resolved_canonical_id=? WHERE question_id=? AND match_key=?").bind(ins.id, q.id, item.match_key)
      ]);
      if (byJudge) log.acceptedByJudge++;
      else log.acceptedByCrowd++;
    }
    await env.DB.prepare(
      `UPDATE submissions SET verdict='valid', canonical_id = (
          SELECT resolved_canonical_id FROM pending_reviews pr WHERE pr.question_id = submissions.question_id AND pr.match_key = submissions.match_key)
        WHERE question_id = ? AND verdict IN ('pending','unreviewed') AND match_key IN (
          SELECT match_key FROM pending_reviews WHERE question_id = ? AND status = 'accepted')`
    ).bind(q.id, q.id).run();
    await env.DB.prepare("UPDATE submissions SET verdict='unreviewed' WHERE question_id = ? AND verdict = 'pending'").bind(q.id).run();
    const canon = await loadCanon(env, q.id);
    const priors = priorsFromWeights(new Map(canon.map((c) => [c.id, c.seed_weight])));
    const total = (await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE question_id = ?").bind(q.id).first())?.n ?? 0;
    const { results: counts } = await env.DB.prepare(
      "SELECT canonical_id AS id, COUNT(*) AS n FROM submissions WHERE question_id = ? AND verdict = 'valid' GROUP BY canonical_id"
    ).bind(q.id).all();
    const countMap = new Map(counts.map((c) => [c.id, c.n]));
    const stmts = [];
    const rows = canon.map((c) => {
      const n = countMap.get(c.id) ?? 0;
      const p = rarity({ liveCount: n, totalPlayers: total, prior: priors.get(c.id) ?? 0, alpha });
      stmts.push(env.DB.prepare("UPDATE canonical_answers SET live_count = ? WHERE id = ?").bind(n, c.id));
      stmts.push(env.DB.prepare(
        "UPDATE submissions SET final_rarity = ?, final_points = ? WHERE question_id = ? AND canonical_id = ? AND verdict = 'valid'"
      ).bind(p, pointsFor(p), q.id, c.id));
      return { text: c.text, n, p, share: total ? n / total : 0, isPublic: c.is_public === 1 };
    });
    stmts.push(env.DB.prepare(
      "UPDATE submissions SET final_points = 0, final_rarity = NULL WHERE question_id = ? AND verdict != 'valid'"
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
      nobody: pub.filter((r) => r.n === 0).slice(0, 5).map((r) => r.text)
    });
  }
  await env.DB.prepare(
    `UPDATE sessions SET total_score = (SELECT COALESCE(SUM(final_points),0) FROM submissions WHERE session_id = sessions.id)
      WHERE day_id = ?`
  ).bind(dayId).run();
  const players = (await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE day_id = ?").bind(dayId).first())?.n ?? 0;
  await env.DB.prepare(
    "UPDATE days SET status='finalized', finalized_at=?, total_players=?, summary_json=? WHERE day_id=?"
  ).bind(ts, players, JSON.stringify({ dayId, packNo: day.pack_no, players, questions: summary }), dayId).run();
  aliasCache.clear();
  return { ok: true, dayId, players, ...log };
}
async function finalizeStaleDays(env, today, judge) {
  const { results } = await env.DB.prepare("SELECT day_id FROM days WHERE day_id < ? AND status = 'live' ORDER BY day_id").bind(today).all();
  for (const r of results) await finalizeDay(env, r.day_id, judge);
}
async function handleApi(req, env) {
  const url = new URL(req.url);
  const path = url.pathname;
  const ip = clientIp(req, env);
  const today = istanbulDayId(now(env));
  const judge = createJudge(env);
  const salt = await dailySalt(env, today);
  const ipHash = await sha256(`${salt}:ip:${ip}`);
  if (await rateLimited2(env, `${today}:${ipHash}`)) {
    return err(429, "rate_limited", "\xC7ok h\u0131zl\u0131 istek g\xF6nderiyorsun. Bir dakika sonra tekrar dene.");
  }
  if (path === "/api/config" && req.method === "GET") {
    const day = await env.DB.prepare("SELECT pack_no FROM days WHERE day_id = ?").bind(today).first();
    return json({
      dayId: today,
      packNo: day?.pack_no ?? null,
      sitekey: env.TURNSTILE_SITEKEY,
      msUntilNext: msUntilNextIstanbulMidnight(now(env)),
      judge: judge.name,
      timeLimitSec: 30
    });
  }
  if (path === "/api/today" && req.method === "GET") {
    await finalizeStaleDays(env, today, judge);
    const day = await env.DB.prepare("SELECT day_id, pack_no FROM days WHERE day_id = ?").bind(today).first();
    if (!day) return err(404, "no_day", "Bug\xFCn i\xE7in soru seti yok.");
    const { results } = await env.DB.prepare(
      "SELECT id, sort_order AS ord, prompt, hint FROM questions WHERE day_id = ? ORDER BY sort_order"
    ).bind(today).all();
    return json({ dayId: today, packNo: day.pack_no, questions: results });
  }
  if (path === "/api/session/start" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const playerId = String(body.playerId ?? "");
    if (!/^[0-9a-f-]{16,64}$/i.test(playerId)) return err(400, "bad_player", "Ge\xE7ersiz oyuncu kimli\u011Fi.");
    const playerHash = await sha256(`${salt}:p:${playerId}`);
    const existing = await env.DB.prepare("SELECT id FROM sessions WHERE day_id = ? AND player_hash = ?").bind(today, playerHash).first();
    if (existing) return json({ sessionId: existing.id, resumed: true });
    if (!await verifyTurnstile(env, String(body.turnstileToken ?? ""), ip)) {
      return err(403, "turnstile_failed", "Bot do\u011Frulamas\u0131 ba\u015Far\u0131s\u0131z. Sayfay\u0131 yenileyip tekrar dene.");
    }
    const maxPerIp = Number(env.MAX_SESSIONS_PER_IP ?? 20);
    const ipCount = (await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE day_id = ? AND ip_hash = ?").bind(today, ipHash).first())?.n ?? 0;
    if (ipCount >= maxPerIp) return err(429, "ip_daily_limit", "Bu a\u011Fdan bug\xFCn yeterince oynand\u0131. Yar\u0131n g\xF6r\xFC\u015F\xFCr\xFCz!");
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO sessions (id, day_id, player_hash, ip_hash, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, today, playerHash, ipHash, (/* @__PURE__ */ new Date()).toISOString()).run();
    return json({ sessionId: id, resumed: false });
  }
  if (path === "/api/answer" && req.method === "POST") {
    const b = await req.json().catch(() => ({}));
    const session = await env.DB.prepare("SELECT id, day_id, player_hash FROM sessions WHERE id = ?").bind(String(b.sessionId ?? "")).first();
    if (!session) return err(404, "no_session", "Oturum bulunamad\u0131.");
    if (session.day_id !== today) return err(409, "day_over", "Bu g\xFCn\xFCn oyunu kapand\u0131. Yeni sorular seni bekliyor!");
    if (session.player_hash !== await sha256(`${salt}:p:${String(b.playerId ?? "")}`)) return err(403, "not_owner", "Bu oturum sana ait de\u011Fil.");
    const q = await env.DB.prepare("SELECT id, prompt FROM questions WHERE id = ? AND day_id = ?").bind(Number(b.questionId), today).first();
    if (!q) return err(404, "no_question", "Soru bulunamad\u0131.");
    const prev = await env.DB.prepare("SELECT * FROM submissions WHERE session_id = ? AND question_id = ?").bind(session.id, q.id).first();
    if (prev) return json({ verdict: prev.verdict, already: true, ...describe(String(prev.verdict), prev.live_rarity, prev.live_points) });
    const text = String(b.text ?? "").slice(0, 120);
    const elapsed = Math.max(0, Math.min(6e5, Number(b.elapsedMs ?? 0)));
    const ts = (/* @__PURE__ */ new Date()).toISOString();
    const record = (verdict, canonicalId, key2, points, p) => env.DB.prepare(
      `INSERT INTO submissions (session_id, question_id, raw_text, match_key, canonical_id, verdict, live_points, live_rarity, answered_ms, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(session.id, q.id, text, key2, canonicalId, verdict, points, p, elapsed, ts).run();
    if (b.timeout || !text.trim()) {
      await record("timeout", null, "", 0, null);
      return json({ verdict: "timeout", ...describe("timeout", null, 0) });
    }
    const mod = moderate(text);
    if (!mod.ok) {
      const msg = mod.reason === "pii" ? "Cevaba ki\u015Fisel bilgi (telefon, e-posta, link) yazma." : mod.reason === "profanity" ? "Bu cevap kabul edilmiyor. Ba\u015Fka bir \u015Fey dene." : "Cevap \xE7ok uzun ya da bo\u015F.";
      return json({ verdict: "rejected", reason: mod.reason, message: msg });
    }
    const key = matchKey(text);
    const m = matchAnswer(text, await loadAliases(env, q.id));
    if (m.kind === "exact" || m.kind === "fuzzy" || m.kind === "contains") {
      await record("valid", m.canonicalId, key, null, null);
      const r = await liveRarity(env, q.id, m.canonicalId);
      await env.DB.prepare("UPDATE submissions SET live_points = ?, live_rarity = ? WHERE session_id = ? AND question_id = ?").bind(r.points, r.p, session.id, q.id).run();
      const canonText = (await env.DB.prepare("SELECT text FROM canonical_answers WHERE id = ?").bind(m.canonicalId).first())?.text;
      return json({ verdict: "valid", matched: canonText, matchKind: m.kind, ...describe("valid", r.p, r.points) });
    }
    const reviewed = await env.DB.prepare("SELECT status FROM pending_reviews WHERE question_id = ? AND match_key = ?").bind(q.id, key).first();
    if (reviewed?.status === "rejected") return json({ verdict: "rejected", reason: "not_valid", message: "Bu cevap bu soru i\xE7in ge\xE7erli say\u0131lmad\u0131. Ba\u015Fka bir \u015Fey dene." });
    if (!b.confirm) {
      return json({ verdict: "unknown", message: "Yaz\u0131m hatas\u0131 olabilir; d\xFCzeltebilirsin. Eminsen g\xF6nder: incelemeye al\u0131n\u0131r, puan\u0131n gece yar\u0131s\u0131 (TS\u0130) kesinle\u015Fir." });
    }
    if (judge.available) {
      try {
        const canon = await loadCanon(env, q.id);
        const [v] = await judge.judge({ prompt: q.prompt, answers: [text], knownCanonicals: canon.map((c) => c.text) });
        if (v && (!v.valid || v.offensive)) return json({ verdict: "rejected", reason: "judge", message: v.reason || "Hakem bu cevab\u0131 kabul etmedi." });
        if (v?.valid) {
          const same = v.sameAs ? canon.find((c) => matchKey(c.text) === matchKey(v.sameAs)) : void 0;
          const cid = same?.id ?? (await env.DB.prepare(
            "INSERT INTO canonical_answers (question_id, text, seed_weight, is_public, source) VALUES (?, ?, 0, 0, 'llm') RETURNING id"
          ).bind(q.id, cleanText(text)).first()).id;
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
       ON CONFLICT(question_id, match_key) DO UPDATE SET hit_count = hit_count + 1`
    ).bind(q.id, key, cleanText(text), ts).run();
    await record("pending", null, key, null, null);
    return json({ verdict: "pending", ...describe("pending", null, null), message: "\u0130ncelemeye al\u0131nd\u0131. Puan\u0131n gece yar\u0131s\u0131 (TS\u0130) kesinle\u015Fecek." });
  }
  if (path === "/api/session/me" && req.method === "GET") {
    const sid = url.searchParams.get("sessionId") ?? "";
    const pid = url.searchParams.get("playerId") ?? "";
    const s = await env.DB.prepare("SELECT * FROM sessions WHERE id = ?").bind(sid).first();
    if (!s) return err(404, "no_session", "Oturum bulunamad\u0131.");
    const sSalt = await dailySalt(env, s.day_id);
    if (s.player_hash !== await sha256(`${sSalt}:p:${pid}`)) return err(403, "not_owner", "Bu oturum sana ait de\u011Fil.");
    const day = await env.DB.prepare("SELECT status, pack_no FROM days WHERE day_id = ?").bind(s.day_id).first();
    const { results } = await env.DB.prepare(
      `SELECT q.id AS questionId, q.sort_order AS ord, q.prompt, sb.raw_text AS text, sb.verdict, sb.live_points, sb.live_rarity,
              sb.final_points, sb.final_rarity, ca.text AS matched
         FROM questions q LEFT JOIN submissions sb ON sb.question_id = q.id AND sb.session_id = ?
         LEFT JOIN canonical_answers ca ON ca.id = sb.canonical_id
        WHERE q.day_id = ? ORDER BY q.sort_order`
    ).bind(s.id, s.day_id).all();
    const finalized = day?.status === "finalized";
    const answers = results.map((r) => {
      const verdict = String(r.verdict ?? "none");
      const p = finalized ? r.final_rarity : r.live_rarity;
      const points = finalized ? r.final_points : r.live_points;
      return { questionId: r.questionId, ord: r.ord, prompt: r.prompt, text: r.text, matched: r.matched, verdict, ...describe(verdict, p, points ?? (verdict === "valid" ? null : 0)) };
    });
    const total = answers.reduce((a, x) => a + (Number(x.points) || 0), 0);
    return json({ dayId: s.day_id, packNo: day?.pack_no, finalized, total, answers });
  }
  if (path === "/api/yesterday" && req.method === "GET") {
    const dayId = url.searchParams.get("day") || addDays(today, -1);
    if (dayId >= today) return err(400, "not_closed", "Bug\xFCn\xFCn cevaplar\u0131 gece yar\u0131s\u0131ndan sonra a\xE7\u0131klan\u0131r.");
    let d = await env.DB.prepare("SELECT status, summary_json FROM days WHERE day_id = ?").bind(dayId).first();
    if (d && d.status !== "finalized") {
      await finalizeDay(env, dayId, judge);
      d = await env.DB.prepare("SELECT status, summary_json FROM days WHERE day_id = ?").bind(dayId).first();
    }
    if (!d?.summary_json) return err(404, "no_summary", "Bu g\xFCn i\xE7in \xF6zet yok.");
    return new Response(d.summary_json, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300" } });
  }
  if (path.startsWith("/api/admin/")) {
    const token = req.headers.get("x-admin-token") ?? "";
    if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) return err(401, "unauthorized", "Admin anahtar\u0131 gerekli.");
    const dayId = url.searchParams.get("day") || today;
    if (path === "/api/admin/overview" && req.method === "GET") {
      const day = await env.DB.prepare("SELECT * FROM days WHERE day_id = ?").bind(dayId).first();
      const { results: pending } = await env.DB.prepare(
        `SELECT pr.question_id, q.sort_order, q.prompt, pr.match_key, pr.sample_text, pr.hit_count, pr.status
           FROM pending_reviews pr JOIN questions q ON q.id = pr.question_id
          WHERE q.day_id = ? ORDER BY pr.status, pr.hit_count DESC`
      ).bind(dayId).all();
      const { results: questions } = await env.DB.prepare(
        `SELECT q.id, q.sort_order, q.prompt, q.verify_note,
                (SELECT COUNT(*) FROM submissions s WHERE s.question_id = q.id) AS answers,
                (SELECT COUNT(*) FROM canonical_answers c WHERE c.question_id = q.id) AS canon,
                (SELECT COUNT(*) FROM canonical_answers c WHERE c.question_id = q.id AND c.unsure = 1) AS unsure
           FROM questions q WHERE q.day_id = ? ORDER BY q.sort_order`
      ).bind(dayId).all();
      const players = await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE day_id = ?").bind(dayId).first();
      return json({ day, players, questions, pending, judge: judge.name });
    }
    if (path === "/api/admin/review" && req.method === "POST") {
      const b = await req.json();
      if (b.action === "reject") {
        await env.DB.prepare("UPDATE pending_reviews SET status='rejected' WHERE question_id=? AND match_key=?").bind(b.questionId, b.matchKey).run();
      } else {
        const pr = await env.DB.prepare("SELECT sample_text FROM pending_reviews WHERE question_id=? AND match_key=?").bind(b.questionId, b.matchKey).first();
        if (!pr) return err(404, "no_pending", "Kay\u0131t yok.");
        const ins = await env.DB.prepare("INSERT INTO canonical_answers (question_id, text, seed_weight, is_public, source) VALUES (?, ?, 0, ?, 'admin') RETURNING id").bind(b.questionId, pr.sample_text, b.isPublic === false ? 0 : 1).first();
        await env.DB.batch([
          env.DB.prepare("INSERT OR IGNORE INTO answer_aliases (question_id, alias_key, canonical_id, created_by) VALUES (?, ?, ?, 'admin')").bind(b.questionId, b.matchKey, ins.id),
          env.DB.prepare("UPDATE pending_reviews SET status='accepted', resolved_canonical_id=? WHERE question_id=? AND match_key=?").bind(ins.id, b.questionId, b.matchKey)
        ]);
      }
      aliasCache.delete(b.questionId);
      const d = await env.DB.prepare("SELECT q.day_id, d.status FROM questions q JOIN days d ON d.day_id = q.day_id WHERE q.id = ?").bind(b.questionId).first();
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
           FROM sessions s WHERE s.day_id = ? ORDER BY s.created_at`
      ).bind(dayId).all();
      return json({ dayId, sessions: results, count: results.length });
    }
    if (path === "/api/admin/delete-session" && req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      const sessionId = String(b.sessionId ?? "").trim();
      if (!sessionId) return err(400, "bad_session", "Oturum kimli\u011Fi gerekli.");
      const session = await env.DB.prepare("SELECT id, day_id FROM sessions WHERE id = ?").bind(sessionId).first();
      if (!session) return err(404, "no_session", "Oturum bulunamad\u0131.");
      const { results: subs } = await env.DB.prepare(
        "SELECT question_id, match_key, verdict FROM submissions WHERE session_id = ?"
      ).bind(sessionId).all();
      for (const s of subs) {
        if (s.verdict === "pending" && s.match_key) {
          await env.DB.prepare(
            "UPDATE pending_reviews SET hit_count = MAX(0, hit_count - 1) WHERE question_id = ? AND match_key = ?"
          ).bind(s.question_id, s.match_key).run();
          await env.DB.prepare(
            "DELETE FROM pending_reviews WHERE question_id = ? AND match_key = ? AND hit_count <= 0 AND status = 'pending'"
          ).bind(s.question_id, s.match_key).run();
        }
      }
      await env.DB.prepare("DELETE FROM submissions WHERE session_id = ?").bind(sessionId).run();
      await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
      return json({ ok: true, sessionId, dayId: session.day_id, deletedSubmissions: subs.length });
    }
  }
  return err(404, "not_found", "Bulunamad\u0131.");
}
function cronAuthorized(req, env) {
  const path = new URL(req.url).pathname;
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (env.CRON_SECRET && token === env.CRON_SECRET) return true;
  if (env.DEV_MODE === "1" && (path === "/__scheduled" || !env.CRON_SECRET)) return true;
  return false;
}
async function handleRequest(req, env) {
  const url = new URL(req.url);
  const path = url.pathname;
  if (path.startsWith("/api/") || path === "/__scheduled") {
    await ensureBootstrap(env.DB, istanbulDayId(now(env)));
  }
  if ((path === "/api/cron" || path === "/__scheduled") && (req.method === "GET" || req.method === "POST")) {
    if (!cronAuthorized(req, env)) return err(401, "unauthorized", "Cron anahtar\u0131 gerekli.");
    try {
      const dayId = dayToFinalize(now(env));
      const result = await finalizeDay(env, dayId, createJudge(env));
      return json(result);
    } catch (e) {
      const msg = String(e);
      if (/limit|quota|exceeded/i.test(msg)) return err(503, "quota", "Bug\xFCnk\xFC \xFCcretsiz kota doldu. Yar\u0131n (03:00 TS\u0130 sonras\u0131) tekrar dene.");
      console.log("cron error", msg);
      return err(500, "server_error", "Bir \u015Feyler ters gitti.");
    }
  }
  if (path.startsWith("/api/")) {
    try {
      return await handleApi(req, env);
    } catch (e) {
      const msg = String(e);
      if (/limit|quota|exceeded/i.test(msg)) return err(503, "quota", "Bug\xFCnk\xFC \xFCcretsiz kota doldu. Yar\u0131n (03:00 TS\u0130 sonras\u0131) tekrar dene.");
      console.log("api error", msg);
      return err(500, "server_error", "Bir \u015Feyler ters gitti.");
    }
  }
  return err(404, "not_found", "Bulunamad\u0131.");
}

// src/lib/db.ts
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createClient } from "@libsql/client";
function asArgs(values) {
  return values.map((v) => {
    if (v === void 0) return null;
    if (typeof v === "boolean") return v ? 1 : 0;
    return v;
  });
}
function normalizeRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (/^\d+$/.test(k)) continue;
    out[k] = typeof v === "bigint" ? Number(v) : v;
  }
  return out;
}
var LibsqlStatement = class _LibsqlStatement {
  constructor(client, sql) {
    this.client = client;
    this.sql = sql;
  }
  client;
  sql;
  args = [];
  bind(...values) {
    const next = new _LibsqlStatement(this.client, this.sql);
    next.args = values;
    return next;
  }
  async first() {
    const rs = await this.client.execute({ sql: this.sql, args: asArgs(this.args) });
    const row = rs.rows[0];
    return row ? normalizeRow(row) : null;
  }
  async all() {
    const rs = await this.client.execute({ sql: this.sql, args: asArgs(this.args) });
    return { results: rs.rows.map((r) => normalizeRow(r)) };
  }
  async run() {
    const rs = await this.client.execute({ sql: this.sql, args: asArgs(this.args) });
    return {
      success: true,
      rowsAffected: rs.rowsAffected ?? 0,
      lastInsertRowid: rs.lastInsertRowid == null ? null : Number(rs.lastInsertRowid)
    };
  }
};
function wrapClient(client) {
  return {
    prepare(sql) {
      return new LibsqlStatement(client, sql);
    },
    async batch(stmts) {
      if (!stmts.length) return;
      await client.batch(
        stmts.map((s) => ({ sql: s.sql, args: asArgs(s.args) })),
        "write"
      );
    },
    async executeMultiple(sql) {
      await client.executeMultiple(sql);
    },
    async close() {
      client.close();
    }
  };
}
function createDb(url = process.env.TURSO_DATABASE_URL, token = process.env.TURSO_AUTH_TOKEN) {
  const resolved = url && url.trim() ? url.trim() : "file:.data/kimse.db";
  if (resolved.startsWith("file:")) {
    const filePath = resolved.slice("file:".length);
    mkdirSync(dirname(filePath) || ".", { recursive: true });
  }
  const client = resolved.startsWith("file:") ? createClient({ url: resolved }) : createClient({ url: resolved, authToken: token || void 0 });
  return wrapClient(client);
}

// src/lib/env.ts
var DEFAULT_LOCAL_DB = "file:.data/kimse.db";
function createAppEnv(overrides = {}) {
  const db = overrides.DB ?? createDb(process.env.TURSO_DATABASE_URL || DEFAULT_LOCAL_DB, process.env.TURSO_AUTH_TOKEN);
  return {
    TURNSTILE_SITEKEY: process.env.TURNSTILE_SITEKEY || "1x00000000000000000000AA",
    TURNSTILE_SECRET: process.env.TURNSTILE_SECRET || "1x0000000000000000000000000000000AA",
    ADMIN_TOKEN: process.env.ADMIN_TOKEN,
    SALT_SECRET: process.env.SALT_SECRET || "yerel-gelistirme-tuzu-degistir",
    DEV_MODE: process.env.DEV_MODE,
    MAX_SESSIONS_PER_IP: process.env.MAX_SESSIONS_PER_IP || "20",
    ALPHA: process.env.ALPHA || "50",
    PENDING_AUTO_ACCEPT_MIN: process.env.PENDING_AUTO_ACCEPT_MIN || "3",
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GROQ_MODEL: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    LLM_ENABLED: process.env.LLM_ENABLED || "0",
    FAKE_NOW: process.env.FAKE_NOW,
    CRON_SECRET: process.env.CRON_SECRET,
    ...overrides,
    DB: db
  };
}

// src/vercel-entry.ts
function header(req, name) {
  const v = req.headers[name] ?? req.headers[name.toLowerCase()];
  if (v == null) return void 0;
  return Array.isArray(v) ? v[0] : String(v);
}
function requestPathAndQuery(req) {
  const raw = req.url || "/";
  try {
    const u = new URL(raw, "http://localhost");
    const route = u.searchParams.get("__route");
    if (route && route.startsWith("/")) {
      u.searchParams.delete("__route");
      return route + u.search;
    }
  } catch {
  }
  const orig = header(req, "x-forwarded-uri") || header(req, "x-original-uri");
  if (orig && orig.startsWith("/")) return orig;
  return raw;
}
function toRequest(req) {
  const proto = header(req, "x-forwarded-proto") || "https";
  const host = header(req, "host") || "localhost";
  const url = `${proto}://${host}${requestPathAndQuery(req)}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v == null) continue;
    headers.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const method = (req.method || "GET").toUpperCase();
  let body;
  if (method !== "GET" && method !== "HEAD") {
    if (typeof req.body === "string") body = req.body;
    else if (req.body != null) body = JSON.stringify(req.body);
  }
  return new Request(url, { method, headers, body });
}
async function handler(req, res) {
  try {
    const response = await handleRequest(toRequest(req), createAppEnv());
    res.status(response.status);
    response.headers.forEach((v, k) => res.setHeader(k, v));
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length) res.send(buf);
    else res.end();
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server_error", message: "Bir \u015Feyler ters gitti." });
  }
}
export {
  handler as default
};
