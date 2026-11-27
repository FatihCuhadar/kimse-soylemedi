import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDb } from "../src/lib/db";
import { rateLimited, WINDOW_MS } from "../src/lib/rate-limit";

describe("DB tabanlı hız sınırı", () => {
  const dir = mkdtempSync(join(tmpdir(), "ks-rl-"));
  const db = createDb(`file:${join(dir, "t.db")}`);
  afterEach(async () => { /* keep db for the suite */ });

  it("limit altında geçirir, aşınca keser, pencere bitince sıfırlanır", async () => {
    await db.executeMultiple(`CREATE TABLE rate_buckets (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL);`);
    const t0 = 1_000_000;
    for (let i = 0; i < 60; i++) expect(await rateLimited(db, "ip:a", 60, t0)).toBe(false);
    expect(await rateLimited(db, "ip:a", 60, t0 + 1000)).toBe(true);
    expect(await rateLimited(db, "ip:b", 60, t0)).toBe(false); // başka anahtar
    expect(await rateLimited(db, "ip:a", 60, t0 + WINDOW_MS + 1)).toBe(false); // yeni pencere
  });
});
