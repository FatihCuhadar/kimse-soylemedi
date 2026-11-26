// Puanlama: Bayesian tohum yumuşatmalı nadirlik oranı + logaritmik puan.
//
//   p(c) = (canlı_sayım(c) + α · prior(c)) / (N_gün + α)
//   puan = 100 - 33,33 · log10(p / 0,001)   (p ≤ %0,1 ise 100; geçerli cevapta en az 5)
//
// Örnek: %10 -> 33, %1 -> 67, %0,1 -> 100. Geçersiz / küfür / süre doldu -> 0.

export const DEFAULT_ALPHA = 50;
export const MIN_VALID_POINTS = 5;

export interface RarityInput {
  liveCount: number;   // bu kanonik cevabı veren oturum sayısı
  totalPlayers: number; // bu soruyu cevaplayan (geçersizler dahil) oturum sayısı
  prior: number;        // tohum payı (0..1), tohum ağırlığı / toplam tohum ağırlığı
  alpha?: number;       // tohumun "sanal oyuncu" ağırlığı
}

export function rarity({ liveCount, totalPlayers, prior, alpha = DEFAULT_ALPHA }: RarityInput): number {
  const a = Math.max(0, alpha);
  const denom = totalPlayers + a;
  if (denom <= 0) return 0;
  const p = (liveCount + a * Math.max(0, prior)) / denom;
  return Math.min(1, Math.max(0, p));
}

export function pointsFor(p: number): number {
  if (!(p > 0.001)) return 100;
  const pts = Math.round(100 - (100 / 3) * Math.log10(p / 0.001));
  return Math.max(MIN_VALID_POINTS, Math.min(100, pts));
}

export type Tier = "elmas" | "ates" | "iyi" | "yaygin" | "gecersiz" | "inceleme";

export function tierFor(p: number | null, verdict: string): Tier {
  if (verdict === "pending") return "inceleme";
  if (verdict !== "valid" || p === null) return "gecersiz";
  if (p <= 0.01) return "elmas";
  if (p <= 0.05) return "ates";
  if (p <= 0.15) return "iyi";
  return "yaygin";
}

export const TIER_EMOJI: Record<Tier, string> = {
  elmas: "💎", ates: "🔥", iyi: "🟡", yaygin: "⚪", gecersiz: "⬛", inceleme: "⏳",
};

export const TIER_LABEL: Record<Tier, string> = {
  elmas: "Kimse Söylemedi!", ates: "Çok nadir", iyi: "İyi seçim", yaygin: "Herkes söyledi",
  gecersiz: "Geçersiz", inceleme: "İncelemede",
};

/** "%0,3" biçiminde Türkçe yüzde. */
export function formatPercent(p: number): string {
  const v = p * 100;
  const digits = v < 0.1 ? 2 : v < 10 ? 1 : 0;
  return "%" + v.toFixed(digits).replace(".", ",");
}

/** Tohum ağırlıklarından prior payları. */
export function priorsFromWeights(weights: Map<number, number>): Map<number, number> {
  let sum = 0;
  for (const w of weights.values()) sum += Math.max(0, w);
  const out = new Map<number, number>();
  for (const [id, w] of weights) out.set(id, sum > 0 ? Math.max(0, w) / sum : 0);
  return out;
}
