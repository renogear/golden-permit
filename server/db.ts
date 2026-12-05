/* Postgres: a real server when DATABASE_URL is set, embedded PGlite otherwise (local dev and tests). */
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

export type Db = { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>; close(): Promise<void> }

export async function openDb(databaseUrl?: string, dataDir?: string): Promise<Db> {
  let db: Db
  if (databaseUrl) {
    const { default: pg } = await import('pg')
    const pool = new pg.Pool({ connectionString: databaseUrl })
    db = { query: async (sql, p) => (await pool.query(sql, p as unknown[])).rows, close: () => pool.end() }
  } else {
    const { PGlite } = await import('@electric-sql/pglite')
    if (dataDir) mkdirSync(dataDir, { recursive: true })
    const lite = new PGlite(dataDir ? join(dataDir, 'pg') : undefined)
    db = { query: async (sql, p) => (await lite.query(sql, p as unknown[])).rows as never, close: () => lite.close() }
  }
  const dir = join(dirname(fileURLToPath(import.meta.url)), 'migrations')
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    for (const stmt of readFileSync(join(dir, f), 'utf8').split(/;\s*$/m).map((s) => s.trim()).filter(Boolean)) await db.query(stmt)
  }
  return db
}
