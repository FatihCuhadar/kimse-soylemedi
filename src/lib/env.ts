import { createDb, type Database } from "./db";
import type { Env } from "../worker";

export const DEFAULT_LOCAL_DB = "file:.data/kimse.db";

export function createAppEnv(overrides: Partial<Env> & { DB?: Database } = {}): Env {
  const db = overrides.DB ?? createDb(process.env.TURSO_DATABASE_URL || DEFAULT_LOCAL_DB, process.env.TURSO_AUTH_TOKEN);
  return {
    TURNSTILE_SITEKEY: process.env.TURNSTILE_SITEKEY || "1x00000000000000000000AA",
    TURNSTILE_SECRET: process.env.TURNSTILE_SECRET || "1x0000000000000000000000000000000AA",
    ADMIN_TOKEN: process.env.ADMIN_TOKEN,
    SALT_SECRET: process.env.SALT_SECRET || "yerel-gelistirme-tuzu-degistir",
    DEV_MODE: process.env.DEV_MODE,
    MAX_SESSIONS_PER_IP: process.env.MAX_SESSIONS_PER_IP || "20",
    ALPHA: process.env.ALPHA || "50",
    PENDING_AUTO_ACCEPT_MIN: process.env.PENDING_AUTO_ACCEPT_MIN || "3",
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GROQ_MODEL: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    LLM_ENABLED: process.env.LLM_ENABLED || "0",
    FAKE_NOW: process.env.FAKE_NOW,
    CRON_SECRET: process.env.CRON_SECRET,
    ...overrides,
    DB: db,
  };
}
