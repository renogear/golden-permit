/* Local dev: npm run server (embedded Postgres + encrypted files in .gp-data). Production: set DATABASE_URL, GP_MASTER_KEY, NODE_ENV=production. */
import { loadConfig } from './config'
import { openDb } from './db'
import { localStore } from './storage'
import { buildApp, purge } from './app'
import { anthropicProvider } from './ai'

const cfg = loadConfig()
const db = await openDb(cfg.databaseUrl, cfg.dataDir)
const store = localStore(cfg.dataDir)
const app = await buildApp({ cfg, db, store, vision: cfg.anthropicKey ? anthropicProvider(cfg.anthropicKey) : undefined })
await purge(db, store)
setInterval(() => void purge(db, store), 6 * 3600e3).unref()
await app.listen({ port: cfg.port, host: '0.0.0.0' })
app.log.info(`API on :${cfg.port} (database: ${cfg.databaseUrl ? 'postgres' : 'embedded'}, AI: ${cfg.anthropicKey ? 'on' : 'off'})`)
