// Gün değişimi: Europe/Istanbul gece yarısı (Türkiye 2016'dan beri sabit UTC+3, yaz saati yok).
export const GAME_TZ = "Europe/Istanbul";

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: GAME_TZ, year: "numeric", month: "2-digit", day: "2-digit",
});

/** Verilen andaki İstanbul tarihi, "YYYY-MM-DD". */
export function istanbulDayId(at: Date = new Date()): string {
  return fmt.format(at);
}

export function addDays(dayId: string, delta: number): string {
  const [y, m, d] = dayId.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d) + delta * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Bir sonraki İstanbul gece yarısına kalan milisaniye. */
export function msUntilNextIstanbulMidnight(at: Date = new Date()): number {
  const today = istanbulDayId(at);
  const tomorrow = addDays(today, 1);
  const [y, m, d] = tomorrow.split("-").map(Number);
  // İstanbul 00:00 = UTC 21:00 (önceki gün). Ofseti Intl'den hesapla (sabit +3 varsayımı yapmadan).
  const guessUtc = Date.UTC(y, m - 1, d, 0, 0, 0);
  const offsetMin = istanbulOffsetMinutes(new Date(guessUtc));
  return guessUtc - offsetMin * 60000 - at.getTime();
}

export function istanbulOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: GAME_TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/** Cron (UTC 21:00) çalıştığında kapatılacak gün: az önce biten İstanbul günü. */
export function dayToFinalize(at: Date = new Date()): string {
  return istanbulDayId(new Date(at.getTime() - 5 * 60000));
}
