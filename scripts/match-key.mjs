// src/lib/normalize.ts matchKey() ile birebir aynı mantık (Node/seed tarafı). tests/parity.test.ts eşitliği doğrular.
const FOLD = {
  ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u",
  â: "a", î: "i", û: "u", é: "e", è: "e", ë: "e", á: "a", à: "a", ä: "a",
  í: "i", ì: "i", ó: "o", ò: "o", ú: "u", ù: "u", ñ: "n",
};
export function matchKey(s) {
  const t = String(s ?? "").normalize("NFC").toLocaleLowerCase("tr-TR").replace(/['’`´]\p{L}*/gu, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  let o = ""; for (const ch of t) o += FOLD[ch] ?? ch;
  return o.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, "");
}
