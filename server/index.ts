/* Local dev: npm run server (embedded Postgres + encrypted files in .gp-data).
   Production: see docs/DEPLOY.md. Every optional service is off unless its environment variables are set. */
import { loadConfig } from './config'
import { openDb } from './db'
import { localStore } from './storage'
import { buildApp, purge } from './app'
import { anthropicProvider } from './ai'
import { resendMailer } from './mail'

const cfg = loadConfig()
const db = await openDb(cfg.databaseUrl, cfg.dataDir)
const store = localStore(cfg.dataDir)
const mail = cfg.mail ? resendMailer(cfg.mail.resendKey, cfg.mail.from) : undefined
const app = await buildApp({ cfg, db, store, mail, vision: cfg.anthropicKey ? anthropicProvider(cfg.anthropicKey) : undefined })
await purge(db, store)
setInterval(() => void purge(db, store), 6 * 3600e3).unref()
await app.listen({ port: cfg.port, host: '0.0.0.0' })
app.log.info(`API on :${cfg.port} (database: ${cfg.databaseUrl ? 'postgres' : 'embedded'}, AI: ${cfg.anthropicKey ? 'on' : 'off'}, billing: ${cfg.stripe ? `Stripe ${cfg.stripe.mode}` : 'off'}, email sign-in: ${cfg.mail ? 'on' : cfg.devMagicLinks ? 'dev links' : 'off'}, app: ${cfg.staticDir ?? 'not served'})`)
if (process.env.NODE_ENV === 'production') {
  if (!cfg.databaseUrl) app.log.warn('Production without DATABASE_URL: using the embedded database in GP_DATA_DIR. Put it on a persistent volume and back it up.')
  if (!cfg.mail && !cfg.google && !cfg.microsoft) app.log.warn('Production with no way to sign in: set RESEND_API_KEY + MAIL_FROM, or Google/Microsoft sign-in.')
}
