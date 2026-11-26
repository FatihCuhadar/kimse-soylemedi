import { describe, expect, it } from "vitest";
import { addDays, dayToFinalize, istanbulDayId, istanbulOffsetMinutes, msUntilNextIstanbulMidnight } from "../src/lib/time";

describe("Gün değişimi (Europe/Istanbul)", () => {
  it("20:59 UTC hâlâ aynı gün, 21:00 UTC ertesi gün", () => {
    expect(istanbulDayId(new Date("2026-11-25T20:59:59Z"))).toBe("2026-11-25");
    expect(istanbulDayId(new Date("2026-11-25T21:00:00Z"))).toBe("2026-11-26");
  });
  it("İstanbul sabit UTC+3 (yaz saati yok)", () => {
    expect(istanbulOffsetMinutes(new Date("2026-01-15T12:00:00Z"))).toBe(180);
    expect(istanbulOffsetMinutes(new Date("2026-07-15T12:00:00Z"))).toBe(180);
  });
  it("yıl ve ay geçişleri", () => {
    expect(istanbulDayId(new Date("2026-12-31T21:30:00Z"))).toBe("2027-01-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });
  it("gece yarısına kalan süre", () => {
    expect(msUntilNextIstanbulMidnight(new Date("2026-11-25T20:00:00Z"))).toBe(3600_000);
    expect(msUntilNextIstanbulMidnight(new Date("2026-11-25T21:00:00Z"))).toBe(24 * 3600_000);
  });
  it("cron 21:00 UTC'de tetiklenince BİTEN günü kapatır", () => {
    expect(dayToFinalize(new Date("2026-11-25T21:00:05Z"))).toBe("2026-11-25");
    expect(dayToFinalize(new Date("2026-11-25T21:03:00Z"))).toBe("2026-11-25");
  });
});
