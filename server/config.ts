/* All configuration comes from the environment. Nothing secret is hard-coded or sent to the browser. */
export type Config = {
  port: number
  appUrl: string                 // where the frontend is served (for magic-link and OAuth redirects)
  databaseUrl?: string           // postgres://... ; unset = embedded Postgres (PGlite) in dataDir
  dataDir: string                // local dev: database and encrypted files
  masterKey: Buffer              // 32 bytes; wraps each org's data key
  cookieSecure: boolean
  google?: { clientId: string; clientSecret: string }
  microsoft?: { clientId: string; clientSecret: string; tenant: string }
  anthropicKey?: string          // unset = AI off (no paid calls)
  devMagicLinks: boolean         // local dev: print magic links to the console instead of emailing
  stripe?: import('./stripe').StripeConfig  // unset = billing off (uploads aren't limited)
  freeSets: number               // plan sets a new firm gets before paying (with Stripe on)
  mail?: { resendKey: string; from: string }  // unset = no email sign-in in production
  signinLimit: number            // sign-in emails per address per 15 minutes
  staticDir?: string             // serve the built app from here (production single-service deploy)
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mk = env.GP_MASTER_KEY
  if (!mk && env.NODE_ENV === 'production') throw new Error('GP_MASTER_KEY is required in production (32 bytes, base64)')
  const masterKey = mk ? Buffer.from(mk, 'base64') : Buffer.alloc(32, 7) // dev-only fixed key; never used in production
  if (masterKey.length !== 32) throw new Error('GP_MASTER_KEY must be 32 bytes, base64-encoded')
  return {
    port: Number(env.PORT ?? 8787),
    appUrl: env.GP_APP_URL ?? 'http://localhost:5173',
    databaseUrl: env.DATABASE_URL,
    dataDir: env.GP_DATA_DIR ?? '.gp-data',
    masterKey,
    cookieSecure: env.NODE_ENV === 'production',
    google: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : undefined,
    microsoft: env.MS_CLIENT_ID && env.MS_CLIENT_SECRET ? { clientId: env.MS_CLIENT_ID, clientSecret: env.MS_CLIENT_SECRET, tenant: env.MS_TENANT ?? 'common' } : undefined,
    anthropicKey: env.ANTHROPIC_API_KEY,
    devMagicLinks: env.NODE_ENV !== 'production',
    stripe: env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && env.STRIPE_PRICE_ID
      ? { secretKey: env.STRIPE_SECRET_KEY, webhookSecret: env.STRIPE_WEBHOOK_SECRET, priceId: env.STRIPE_PRICE_ID, mode: env.STRIPE_MODE === 'subscription' ? 'subscription' : 'payment', creditsPerPurchase: Math.max(1, Number(env.STRIPE_CREDITS ?? 1)) }
      : undefined,
    freeSets: Math.max(0, Number(env.GP_FREE_SETS ?? 1)),
    mail: env.RESEND_API_KEY && env.MAIL_FROM ? { resendKey: env.RESEND_API_KEY, from: env.MAIL_FROM } : undefined,
    signinLimit: Math.max(1, Number(env.GP_SIGNIN_LIMIT ?? 5)),
    staticDir: env.GP_STATIC_DIR,
  }
}
