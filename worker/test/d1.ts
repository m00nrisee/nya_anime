/// <reference types="node" />
// Тестовая замена Cloudflare D1 на встроенном SQLite из Node (22+): настоящие SQL-запросы и все миграции проекта.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Типы Node в проекте старше модуля node:sqlite, поэтому описываем нужный минимум сами
interface SqlStatement { get(...a: unknown[]): unknown; all(...a: unknown[]): unknown[]; run(...a: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint } }
interface DatabaseSync { exec(sql: string): void; prepare(sql: string): SqlStatement }
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (path: string) => DatabaseSync };

type Val = string | number | null | bigint | Uint8Array;
const norm = (v: unknown): Val => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : (v as Val));

class Stmt {
  constructor(private db: DatabaseSync, private sql: string, private args: Val[] = []) {}
  bind(...args: unknown[]) { return new Stmt(this.db, this.sql, args.map(norm)); }
  private prep() { return this.db.prepare(this.sql); }
  async first<T = any>(col?: string): Promise<T | null> {
    const row = this.prep().get(...this.args) as any;
    if (!row) return null;
    return (col ? row[col] : { ...row }) as T;
  }
  async all<T = any>() { return { results: (this.prep().all(...this.args) as any[]).map((r) => ({ ...r })) as T[], success: true, meta: {} }; }
  async run() {
    const r = this.prep().run(...this.args);
    return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  runSync() {
    // Настоящая D1 возвращает строки SELECT и внутри batch
    if (/^\s*SELECT\b/i.test(this.sql)) return { success: true, results: (this.prep().all(...this.args) as any[]).map((r) => ({ ...r })), meta: { changes: 0, last_row_id: 0 } };
    const r = this.prep().run(...this.args); return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; }
}

export function createD1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const dir = fileURLToPath(String(new URL('../../migrations/', import.meta.url)));
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(dir + f, 'utf8'));
  return {
    db,
    prepare: (sql: string) => new Stmt(db, sql),
    async batch(stmts: Stmt[]) {
      db.exec('BEGIN');
      try {
        const out = stmts.map((s) => s.runSync());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    async exec(sql: string) { db.exec(sql); return { count: 0, duration: 0 }; },
  };
}
