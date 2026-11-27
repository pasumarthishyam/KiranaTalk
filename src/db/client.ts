import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { getEnv } from "@/lib/env";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema>;

/**
 * One connection per process, opened on first use. Never open the database at module top level:
 * `next build` imports route modules, and the build must not need a database file.
 */
const globalForDb = globalThis as typeof globalThis & { __kiranaDb?: Db };

export function dataDir(): string {
  return path.resolve(getEnv().dataDir);
}

export function openDatabase(file: string): Db {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  return drizzle({ client: sqlite, schema });
}

export function getDb(): Db {
  globalForDb.__kiranaDb ??= openDatabase(path.join(dataDir(), "kirana.db"));
  return globalForDb.__kiranaDb;
}
