// Türkçe cevap normalizasyonu.
// Hedef: "İSTANBUL'da", "istanbul", "Istanbul" ve "ıstanbul" aynı anahtara düşsün.

const ASCII_FOLD: Record<string, string> = {
  ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u",
  â: "a", î: "i", û: "u", é: "e", è: "e", ë: "e", á: "a", à: "a", ä: "a",
  í: "i", ì: "i", ó: "o", ò: "o", ú: "u", ù: "u", ñ: "n",
};

/** tr-TR küçük harf: "İ" -> "i", "I" -> "ı". */
export function trLower(input: string): string {
  return input.normalize("NFC").toLocaleLowerCase("tr-TR");
}

/** Okunabilir temiz biçim: küçük harf, kesme işaretinden sonraki ek atılır, noktalama silinir. */
export function cleanText(input: string): string {
  let s = trLower(input ?? "");
  // Kesme işareti + ek: "istanbul'da" -> "istanbul"
  s = s.replace(/['’`´]\p{L}*/gu, "");
  // Harf/rakam/boşluk dışını boşluğa çevir
  s = s.replace(/[^\p{L}\p{N}\s]/gu, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

/** Türkçe karakterleri ASCII'ye katlar (ç->c, ğ->g, ı->i, ö->o, ş->s, ü->u). */
export function asciiFold(input: string): string {
  let out = "";
  for (const ch of input) out += ASCII_FOLD[ch] ?? ch;
  // Kalan birleşik aksanları temizle
  return out.normalize("NFD").replace(/\p{M}/gu, "");
}

/** Eşleştirme anahtarı: temiz + ASCII + boşluksuz. "Çiğ Köfte" -> "cigkofte". */
export function matchKey(input: string): string {
  return asciiFold(cleanText(input)).replace(/\s+/g, "");
}

/** Basit çoğul eki sadeleştirme: "simitler" -> "simit", "zeytinler" -> "zeytin". */
export function stripPlural(key: string): string {
  if (key.length >= 6 && /(ler|lar)$/.test(key)) return key.slice(0, -3);
  return key;
}

/** Bir cevap metni için denenecek anahtarlar (sırasıyla). */
export function candidateKeys(input: string): string[] {
  const k = matchKey(input);
  const keys = [k];
  const p = stripPlural(k);
  if (p !== k) keys.push(p);
  return keys;
}
