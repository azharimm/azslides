import { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { D1DatabaseLike, D1PreparedStatement, KvLike } from "./types.ts";

type SqliteStatement = {
  run(...params: unknown[]): { changes: number };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
};

class SqlitePrepared implements D1PreparedStatement {
  constructor(
    private stmt: SqliteStatement,
    private params: unknown[] = [],
  ) {}

  bind(...values: unknown[]): D1PreparedStatement {
    return new SqlitePrepared(this.stmt, values);
  }

  async first<T = Record<string, unknown>>() {
    return (this.stmt.get(...this.params) ?? null) as T | null;
  }

  async all<T = Record<string, unknown>>() {
    return { results: this.stmt.all(...this.params) as T[] };
  }

  async run() {
    const result = this.stmt.run(...this.params);
    return { meta: { changes: result.changes } };
  }
}

/** bun:sqlite adapter exposing the D1-shaped surface the stores already use. */
export class BunSqliteDatabase implements D1DatabaseLike {
  readonly db: Database;

  constructor(path: string) {
    this.db = new Database(path, { create: true });
    this.db.exec("PRAGMA foreign_keys = ON;");
  }

  prepare(query: string): D1PreparedStatement {
    return new SqlitePrepared(this.db.prepare(query) as unknown as SqliteStatement);
  }
}

/** Apply migration .sql files once, tracked in `_azslides_migrations`. */
export function applyMigrations(db: BunSqliteDatabase, migrationsDir: string): string[] {
  db.db.exec(
    "CREATE TABLE IF NOT EXISTS _azslides_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL);",
  );
  const applied = new Set(
    (db.db.query("SELECT name FROM _azslides_migrations").all() as { name: string }[]).map(
      (r) => r.name,
    ),
  );
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const done: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    db.db.exec(readFileSync(join(migrationsDir, file), "utf8"));
    db.db
      .query("INSERT INTO _azslides_migrations (name, applied_at) VALUES (?, ?)")
      .run(file, new Date().toISOString());
    done.push(file);
  }
  return done;
}

/** SQLite-backed KV for self-host (BYOK cache + rate-limit counters). */
export class SqliteKv implements KvLike {
  constructor(private db: Database) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS _azslides_kv ("key" TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER);',
    );
  }

  async get(key: string) {
    const row = this.db
      .query('SELECT value, expires_at FROM _azslides_kv WHERE "key" = ?')
      .get(key) as { value: string; expires_at: number | null } | null;
    if (!row) return null;
    if (row.expires_at !== null && row.expires_at <= Date.now()) {
      await this.delete(key);
      return null;
    }
    return row.value;
  }

  async put(key: string, value: string, options?: { expirationTtl?: number }) {
    const expiresAt = options?.expirationTtl ? Date.now() + options.expirationTtl * 1000 : null;
    this.db
      .query('INSERT OR REPLACE INTO _azslides_kv ("key", value, expires_at) VALUES (?, ?, ?)')
      .run(key, value, expiresAt);
  }

  async delete(key: string) {
    this.db.query('DELETE FROM _azslides_kv WHERE "key" = ?').run(key);
  }
}

export function migrationsDir(): string {
  return join(import.meta.dir, "..", "db", "migrations");
}
