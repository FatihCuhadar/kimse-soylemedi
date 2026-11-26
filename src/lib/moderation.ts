// Kural tabanlı küfür / hakaret / kişisel veri filtresi.
// Not: Liste bilerek kısa ve köke dayalı tutuldu; yanlış pozitifleri önlemek için
// kısa kökler yalnızca TAM kelime olarak, uzun ve ayırt edici kökler önek olarak eşlenir.
import { trLower } from "./normalize";

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" };

/** Tam kelime eşleşmesi (kısa/çok anlamlı kökler). */
const EXACT = new Set([
  "amk", "aq", "amq", "mk", "oc", "oç", "piç", "pic", "sik", "sikik", "göt", "got", "götü", "yarak", "yarrak",
  "puşt", "pust", "ibne", "gavat", "kahpe", "sürtük", "surtuk", "kaltak", "yavşak", "yavsak", "amcık", "amcik",
  "orospu", "orosbu", "pezevenk", "şerefsiz", "serefsiz", "dalyarak", "siktir", "sokuk",
]);

/** Önek eşleşmesi (ayırt edici, uzun kökler). */
const PREFIX = [
  "orospu", "orosbu", "siktir", "sikerim", "sikeyim", "sikim", "sikiş", "sikis", "yarrağ", "yarrak", "amına", "amina",
  "amcık", "amcik", "pezeven", "şerefsiz", "serefsiz", "kahpe", "ibneli", "götveren", "gotveren", "yavşak", "yavsak",
  "dalyarr", "dalyarak", "puştt", "kaltağ", "sürtüğ", "hassiktir", "anan", "ananı", "ananızı", "bacını",
];

const PII_PATTERNS: RegExp[] = [
  /(\+?90|0)?\s*5\d{2}\s*\d{3}\s*\d{2}\s*\d{2}/, // TR cep telefonu
  /\b\d{11}\b/,                                   // TCKN benzeri 11 hane
  /[\w.+-]+@[\w-]+\.[\w.]+/,                      // e-posta
  /(https?:\/\/|www\.)\S+/i,                      // link
  /@[a-z0-9_]{3,}/i,                              // kullanıcı adı etiketi
];

export type ModerationVerdict = { ok: true } | { ok: false; reason: "profanity" | "pii" | "too_long" | "empty" };

function deleet(s: string): string {
  let out = "";
  for (const ch of s) out += LEET[ch] ?? ch;
  return out;
}

export function moderate(raw: string): ModerationVerdict {
  const text = (raw ?? "").trim();
  if (!text) return { ok: false, reason: "empty" };
  if (text.length > 80) return { ok: false, reason: "too_long" };
  for (const re of PII_PATTERNS) if (re.test(text)) return { ok: false, reason: "pii" };

  const lowered = deleet(trLower(text));
  // Harf tekrarlarını sadeleştir: "siiiktir" -> "siktir"
  const squashed = lowered.replace(/(\p{L})\1{2,}/gu, "$1");
  const tokens = squashed.split(/[^\p{L}]+/u).filter(Boolean);
  const joined = tokens.join("");
  for (const t of tokens) {
    if (EXACT.has(t)) return { ok: false, reason: "profanity" };
    if (PREFIX.some((p) => t.startsWith(p) && !(p === "anan" && t === "ananas"))) return { ok: false, reason: "profanity" };
  }
  // Harfleri boşlukla bölünmüş küfürler: "s i k t i r"
  if (tokens.length >= 3 && tokens.every((t) => t.length === 1) && PREFIX.some((p) => joined.startsWith(p))) {
    return { ok: false, reason: "profanity" };
  }
  return { ok: true };
}
