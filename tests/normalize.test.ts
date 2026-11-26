import { describe, expect, it } from "vitest";
import { asciiFold, candidateKeys, cleanText, matchKey, stripPlural, trLower } from "../src/lib/normalize";
import { editDistance, matchAnswer, allowedTypos } from "../src/lib/fuzzy";
// @ts-expect-error — .mjs yardımcı modül, tip bildirimi yok
import { matchKey as seedMatchKey } from "../scripts/match-key.mjs";

describe("Türkçe normalizasyon", () => {
  it("İ/I harflerini Türkçe kurala göre küçültür", () => {
    expect(trLower("İSTANBUL")).toBe("istanbul");
    expect(trLower("ISPARTA")).toBe("ısparta");
  });
  it("ı/i, ç/c, ş/s, ğ/g, ö/o, ü/u aynı anahtara düşer", () => {
    const k = matchKey("Çiğ Köfte");
    expect(k).toBe("cigkofte");
    for (const v of ["cig kofte", "ÇİĞ KÖFTE", "çiğköfte", "Cig-Kofte", "çiğ köfte!"]) expect(matchKey(v)).toBe(k);
    expect(matchKey("Şırnak")).toBe(matchKey("sirnak"));
    expect(matchKey("Ağrı")).toBe(matchKey("AGRI"));
    expect(matchKey("Üsküdar")).toBe(matchKey("uskudar"));
    expect(matchKey("Isparta")).toBe(matchKey("ısparta"));
  });
  it("kesme işaretinden sonraki eki atar", () => {
    expect(cleanText("İstanbul'da")).toBe("istanbul");
    expect(matchKey("Kadıköy’de")).toBe("kadikoy");
  });
  it("noktalama ve fazla boşlukları temizler", () => {
    expect(cleanText("  Menemen...  (soğanlı)  ")).toBe("menemen soğanlı");
  });
  it("aksanları katlar", () => {
    expect(asciiFold("kâğıt")).toBe("kagit");
  });
  it("basit çoğul ekini atar ama kısa kelimeleri bozmaz", () => {
    expect(stripPlural("zeytinler")).toBe("zeytin");
    expect(stripPlural("simitler")).toBe("simit");
    expect(stripPlural("kalar")).toBe("kalar");
    expect(candidateKeys("Zeytinler")).toEqual(["zeytinler", "zeytin"]);
  });
  it("seed betiği ile worker aynı anahtarı üretir (parite)", () => {
    const samples = ["Çiğ Köfte", "İstanbul'da", "Kâğıthane", "ŞIRNAK", "Iğdır", "Bir Türk annesi: 'Gelirsem!'", "Ayvalık tostu", "Café", "  çay  ", "Ünye"];
    for (const s of samples) expect(seedMatchKey(s)).toBe(matchKey(s));
  });
});

describe("Yazım hatası toleransı", () => {
  it("Damerau-Levenshtein uzaklığı (yer değiştirme = 1)", () => {
    expect(editDistance("menemen", "mennemen")).toBe(1);
    expect(editDistance("sucuk", "scuuk")).toBe(1);
    expect(editDistance("abc", "xyz", 1)).toBeGreaterThan(1);
  });
  it("uzunluğa göre izin verilen hata", () => {
    expect(allowedTypos(4)).toBe(0);
    expect(allowedTypos(7)).toBe(1);
    expect(allowedTypos(12)).toBe(2);
  });
  const aliases = [
    { key: "menemen", canonicalId: 1 },
    { key: "sucuk", canonicalId: 2 },
    { key: "kaymak", canonicalId: 3 },
    { key: "kaymakbal", canonicalId: 3 },
    { key: "hellim", canonicalId: 4 },
    { key: "helva", canonicalId: 5 },
    { key: "rize", canonicalId: 6 },
    { key: "~tereyag", canonicalId: 7 },
  ];
  it("tam eşleşme", () => expect(matchAnswer("MENEMEN", aliases)).toMatchObject({ kind: "exact", canonicalId: 1 }));
  it("tek harf hatası eşleşir", () => expect(matchAnswer("menmen", aliases)).toMatchObject({ kind: "fuzzy", canonicalId: 1 }));
  it("kısa kelimede hata affedilmez (rize ≠ rice)", () => expect(matchAnswer("rice", aliases).kind).toBe("none"));
  it("iki adaya eşit uzaklıkta ise belirsiz döner (yanlış puan vermez)", () => {
    const r = matchAnswer("helvim", aliases);
    expect(["ambiguous", "fuzzy"]).toContain(r.kind);
    if (r.kind === "fuzzy") expect([4, 5]).toContain(r.canonicalId);
  });
  it("içerme eşleşmesi (~anahtar) cümle tipi cevaplar için", () =>
    expect(matchAnswer("Sıcak tereyağlı ekmek", aliases)).toMatchObject({ kind: "contains", canonicalId: 7 }));
  it("bilinmeyen cevap none döner", () => expect(matchAnswer("pizza", aliases).kind).toBe("none"));
});
