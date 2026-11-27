// libSQL (Turso) sarmalayıcısı — D1'deki prepare/bind/first/all/run/batch arayüzüne yaklaşır.
// Yerelde `file:.data/kimse.db` (hesap gerekmez); yayında `libsql://...` + TURSO_AUTH_TOKEN.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createClient, type Client, type InValue } from "@libsql/client";

export type SqlValue = string | number | bigint | null | boolean | Uint8Array;

function asArgs(values: unknown[]): InValue[] {
  return values.map((v) => {
    if (v === undefined) return null;
    if (typeof v === "boolean") return v ? 1 : 0;
    return v as InValue;
  });
}

function normalizeRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (/^\d+$/.test(k)) continue; // dizi indekslerini at
    out[k] = typeof v === "bigint" ? Number(v) : v;
  }
  return out as T;
}

export interface PreparedStatement {
  bind(...values: unknown[]): PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; rowsAffected: number; lastInsertRowid: number | null }>;
  readonly sql: string;
  readonly args: unknown[];
}

export interface Database {
  prepare(sql: string): PreparedStatement;
  batch(stmts: PreparedStatement[]): Promise<void>;
  executeMultiple(sql: string): Promise<void>;
  close(): Promise<void>;
}

class LibsqlStatement implements PreparedStatement {
  args: unknown[] = [];
  constructor(private client: Client, public sql: string) {}
  bind(...values: unknown[]): PreparedStatement {
    const next = new LibsqlStatement(this.client, this.sql);
    next.args = values;
    return next;
  }
  async first<T = Record<string, unknown>>(): Promise<T | null> {
    const rs = await this.client.execute({ sql: this.sql, args: asArgs(this.args) });
    const row = rs.rows[0];
    return row ? normalizeRow<T>(row as unknown as Record<string, unknown>) : null;
  }
  async all<T = Record<string, unknown>>(): Promise<{ results: T[] }> {
    const rs = await this.client.execute({ sql: this.sql, args: asArgs(this.args) });
    return { results: rs.rows.map((r) => normalizeRow<T>(r as unknown as Record<string, unknown>)) };
  }
  async run() {
    const rs = await this.client.execute({ sql: this.sql, args: asArgs(this.args) });
    return {
      success: true,
      rowsAffected: rs.rowsAffected ?? 0,
      lastInsertRowid: rs.lastInsertRowid == null ? null : Number(rs.lastInsertRowid),
    };
  }
}

export function wrapClient(client: Client): Database {
  return {
    prepare(sql: string) {
      return new LibsqlStatement(client, sql);
    },
    async batch(stmts: PreparedStatement[]) {
      if (!stmts.length) return;
      await client.batch(
        stmts.map((s) => ({ sql: s.sql, args: asArgs(s.args) })),
        "write",
      );
    },
    async executeMultiple(sql: string) {
      await client.executeMultiple(sql);
    },
    async close() {
      client.close();
    },
  };
}

/** TURSO_DATABASE_URL yoksa yerel dosya veritabanı (hesapsız). */
export function createDb(url = process.env.TURSO_DATABASE_URL, token = process.env.TURSO_AUTH_TOKEN): Database {
  const resolved = url && url.trim() ? url.trim() : "file:.data/kimse.db";
  if (resolved.startsWith("file:")) {
    const filePath = resolved.slice("file:".length);
    mkdirSync(dirname(filePath) || ".", { recursive: true });
  }
  const client = resolved.startsWith("file:")
    ? createClient({ url: resolved })
    : createClient({ url: resolved, authToken: token || undefined });
  return wrapClient(client);
}
