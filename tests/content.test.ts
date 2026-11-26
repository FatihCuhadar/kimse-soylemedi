import { describe, expect, it } from "vitest";
// @ts-expect-error — .mjs içerik dosyası
import { DAYS } from "../content/questions.mjs";
// @ts-expect-error — .mjs
import { matchKey } from "../scripts/match-key.mjs";

// "Ordu" bir il, "ırkı" köpek cinsi anlamında geçebilir; bu yüzden yalnızca açık siyasi/dini/etnik kökler aranır.
const SENSITIVE = /(?<!\p{L})(parti|seçim|cumhurbaşkan|başbakan|milletvekil|siyaset|siyasi|mezhep|allah|cami|alevi|sünni|kürt|ermeni|etnik|terör)/iu;

describe("Soru havuzu", () => {
  it("en az 14 gün × 5 soru", () => {
    expect(DAYS.length).toBeGreaterThanOrEqual(14);
    for (const d of DAYS) expect(d.length).toBe(5);
  });
  it("soru metinleri benzersiz ve hassas konu içermiyor", () => {
    const prompts = DAYS.flat().map((x: { q: string }) => x.q);
    expect(new Set(prompts).size).toBe(prompts.length);
    for (const p of prompts) expect(p, p).not.toMatch(SENSITIVE);
  });
  it("her sorunun yeterli kabul edilen cevabı var", () => {
    for (const item of DAYS.flat()) {
      const valid = item.a.filter((e: string) => !e.endsWith("=0"));
      expect(valid.length, item.q).toBeGreaterThanOrEqual(8); // Ege Bölgesi'nde 8 il var
    }
  });
  it("bir soruda iki farklı kanonik cevap aynı anahtarı paylaşmıyor", () => {
    const clashes: string[] = [];
    for (const item of DAYS.flat()) {
      const owner = new Map<string, string>();
      for (const e of item.a as string[]) {
        const [body, w] = e.split("=");
        if (w === "0") continue;
        const parts = body.split("|").map((x) => x.trim().replace(/\?$/, "")).filter(Boolean);
        for (const a of parts) {
          if (a.startsWith("~")) continue;
          const k = matchKey(a);
          if (owner.has(k) && owner.get(k) !== parts[0]) clashes.push(`${item.q}: "${a}" (${owner.get(k)} / ${parts[0]})`);
          else owner.set(k, parts[0]);
        }
      }
    }
    expect(clashes).toEqual([]);
  });
});
