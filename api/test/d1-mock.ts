/** A D1 stand-in over node:sqlite (Node ≥ 22.5), good enough for route tests. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncT } from 'node:sqlite';

// Loaded via require: Vite does not know node:sqlite as a builtin yet.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
type DatabaseSync = DatabaseSyncT;
import type { D1Database, D1PreparedStatement, D1Result } from '../src/d1';

type Value = string | number | bigint | null | Uint8Array;

function norm(v: unknown): Value {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v as Value;
}

class Stmt implements D1PreparedStatement {
  constructor(
    private readonly db: DatabaseSync,
    readonly sql: string,
    private readonly params: Value[] = [],
  ) {}
  bind(...values: unknown[]): D1PreparedStatement {
    return new Stmt(this.db, this.sql, values.map(norm));
  }
  private exec(): D1Result<Record<string, unknown>> {
    const st = this.db.prepare(this.sql);
    if (/^\s*(SELECT|WITH)/i.test(this.sql) || /\bRETURNING\b/i.test(this.sql)) {
      const rows = st.all(...this.params) as Record<string, unknown>[];
      return { results: rows, success: true, meta: { changes: /\bRETURNING\b/i.test(this.sql) ? rows.length : 0 } };
    }
    const r = st.run(...this.params);
    return { results: [], success: true, meta: { changes: Number(r.changes) } };
  }
  async first<T>(column?: string): Promise<T | null> {
    const row = this.exec().results[0];
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }
  async all<T>(): Promise<D1Result<T>> {
    return this.exec() as D1Result<T>;
  }
  async run<T>(): Promise<D1Result<T>> {
    return this.exec() as D1Result<T>;
  }
  runSync(): D1Result<Record<string, unknown>> {
    return this.exec();
  }
}

export function createD1(schemaPath = new URL('../schema.sql', import.meta.url)): D1Database & { raw: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(schemaPath, 'utf8'));
  return {
    raw: db,
    prepare: (sql: string) => new Stmt(db, sql),
    async batch<T>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      db.exec('BEGIN');
      try {
        const out = statements.map((s) => (s as Stmt).runSync() as D1Result<T>);
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
