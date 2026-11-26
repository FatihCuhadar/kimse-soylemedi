import { candidateKeys, matchKey, stripPlural } from "./normalize";

/** Damerau-Levenshtein (optimal string alignment) mesafesi, erken çıkışlı. */
export function editDistance(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const n = a.length, m = b.length;
  let prev2: number[] = new Array(m + 1).fill(0);
  let prev: number[] = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur: number[] = [i];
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

/** Anahtar uzunluğuna göre izin verilen yazım hatası sayısı. */
export function allowedTypos(len: number): number {
  if (len <= 4) return 0;
  if (len <= 8) return 1;
  return 2;
}

export interface AliasEntry {
  /** matchKey() ile üretilmiş anahtar ya da "~" ile başlayan içerme anahtarı */
  key: string;
  canonicalId: number;
}

export type MatchResult =
  | { kind: "exact"; canonicalId: number; via: string }
  | { kind: "fuzzy"; canonicalId: number; via: string; distance: number }
  | { kind: "contains"; canonicalId: number; via: string }
  | { kind: "none" }
  | { kind: "ambiguous"; candidates: number[] };

/**
 * Cevabı soru alias listesine karşı eşler.
 * Sıra: tam anahtar -> çoğulsuz anahtar -> bulanık (tek aday şartı) -> içerme (~anahtar, tek aday şartı).
 */
export function matchAnswer(input: string, aliases: AliasEntry[]): MatchResult {
  const keys = candidateKeys(input);
  if (!keys[0]) return { kind: "none" };

  const exactMap = new Map<string, number>();
  const containsList: AliasEntry[] = [];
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
    if (id !== undefined) return { kind: "exact", canonicalId: id, via: k };
  }

  // Bulanık eşleştirme
  const key = keys[0];
  const limit = allowedTypos(key.length);
  if (limit > 0) {
    let best = limit + 1;
    let bestIds = new Set<number>();
    let bestVia = "";
    for (const [k, id] of exactMap) {
      if (k.length < 3) continue;
      const lim = Math.min(limit, allowedTypos(k.length));
      if (lim === 0) continue;
      const d = editDistance(key, k, lim);
      if (d > lim) continue;
      if (d < best) { best = d; bestIds = new Set([id]); bestVia = k; }
      else if (d === best) bestIds.add(id);
    }
    if (bestIds.size === 1) return { kind: "fuzzy", canonicalId: [...bestIds][0], via: bestVia, distance: best };
    if (bestIds.size > 1) return { kind: "ambiguous", candidates: [...bestIds] };
  }

  // İçerme eşleşmesi (cümle tipi sorular için anahtar kelime)
  const hits = new Set<number>();
  let via = "";
  for (const a of containsList) {
    const needle = a.key.slice(1);
    if (needle && key.includes(needle)) { hits.add(a.canonicalId); via = a.key; }
  }
  if (hits.size === 1) return { kind: "contains", canonicalId: [...hits][0], via };
  if (hits.size > 1) return { kind: "ambiguous", candidates: [...hits] };

  return { kind: "none" };
}

export { matchKey };
