import { describe, expect, it } from "vitest";
import { formatPercent, pointsFor, priorsFromWeights, rarity, tierFor, TIER_EMOJI, MIN_VALID_POINTS } from "../src/lib/scoring";

describe("Puanlama", () => {
  it("logaritmik puan: %10→~33, %1→~67, %0,1→100", () => {
    expect(pointsFor(0.1)).toBe(33);
    expect(pointsFor(0.01)).toBe(67);
    expect(pointsFor(0.001)).toBe(100);
    expect(pointsFor(0.00001)).toBe(100);
  });
  it("geçerli cevap en az MIN_VALID_POINTS alır, puan monoton azalır", () => {
    expect(pointsFor(0.9)).toBe(MIN_VALID_POINTS);
    let prev = 101;
    for (const p of [0.0005, 0.002, 0.01, 0.05, 0.2, 0.5, 1]) { const x = pointsFor(p); expect(x).toBeLessThanOrEqual(prev); prev = x; }
  });
  it("soğuk başlangıç: ilk oyuncu prior ağırlığıyla puanlanır (herkese 100 verilmez)", () => {
    const p = rarity({ liveCount: 1, totalPlayers: 1, prior: 0.4 });
    expect(p).toBeGreaterThan(0.39);
    expect(pointsFor(p)).toBeLessThan(40);
  });
  it("oyuncu sayısı arttıkça canlı veri baskın olur", () => {
    const early = rarity({ liveCount: 0, totalPlayers: 0, prior: 0.2 });
    const late = rarity({ liveCount: 10, totalPlayers: 10000, prior: 0.2 });
    expect(early).toBeCloseTo(0.2, 5);
    expect(late).toBeLessThan(0.002);
  });
  it("prior payları ağırlıklardan normalize edilir", () => {
    const m = priorsFromWeights(new Map([[1, 30], [2, 10], [3, 0]]));
    const sum = [...m.values()].reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 5);
    expect(m.get(1)!).toBeGreaterThan(m.get(2)!);
  });
  it("seviye ve emoji", () => {
    expect(tierFor(0.005, "valid")).toBe("elmas");
    expect(tierFor(0.03, "valid")).toBe("ates");
    expect(tierFor(0.1, "valid")).toBe("iyi");
    expect(tierFor(0.3, "valid")).toBe("yaygin");
    expect(tierFor(null, "invalid")).toBe("gecersiz");
    expect(tierFor(null, "timeout")).toBe("gecersiz");
    expect(tierFor(null, "pending")).toBe("inceleme");
    expect(TIER_EMOJI.elmas).toBe("💎");
  });
  it("yüzde Türkçe biçimde", () => {
    expect(formatPercent(0.123)).toBe("%12");
    expect(formatPercent(0.024)).toBe("%2,4");
    expect(formatPercent(0.0004)).toBe("%0,04");
  });
});
