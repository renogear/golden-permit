/*
  Golden Permit API. Every route that touches customer data resolves the caller's session to (user, org, role)
  and filters every query by that org. Plan contents never go to the logs.
*/
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import helmet from '@fastify/helmet'
import fastifyStatic from '@fastify/static'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Config } from './config'
import type { Db } from './db'
import type { ObjectStore } from './storage'
import { checkSig, newOrgKey, open, seal, sha256, signUrl, token, unwrapKey, wrapKey } from './crypto'
import { meter, noBilling, usageSince, type BillingProvider } from './billing'
import { aiVision, type VisionProvider } from './ai'
import { applyEvent, consume, createCheckout, entitlement, verifySignature } from './stripe'

type Role = 'owner' | 'admin' | 'member' | 'viewer'
type Sess = { user: string; org: string; role: Role; email: string }
const RANK: Record<Role, number> = { viewer: 0, member: 1, admin: 2, owner: 3 }
const COOKIE = 'gp_s'
const id = (p: string) => `${p}_${token(12)}`

export type Deps = { logStream?: NodeJS.WritableStream; cfg: Config; db: Db; store: ObjectStore; billing?: BillingProvider; vision?: VisionProvider; now?: () => number; mail?: (to: string, link: string) => Promise<void>; fetchImpl?: typeof fetch }

export async function buildApp(d: Deps) {
  const { cfg, db, store } = d
  const billing = d.billing ?? noBilling
  const now = d.now ?? Date.now
  const app = Fastify({
    bodyLimit: 45 * 1024 * 1024,
    logger: {
      level: process.env.GP_LOG ?? 'info',
      ...(d.logStream ? { stream: d.logStream } : {}),
      // No plan data in logs: no bodies, no query strings (signed URLs), no cookies
      serializers: { req: (r: { method: string; url: string }) => ({ method: r.method, url: r.url.split('?')[0] }), res: (r: { statusCode: number }) => ({ statusCode: r.statusCode }) },
      redact: ['req.headers.cookie', 'req.headers.authorization'],
    },
  })
  await app.register(cookie)
  // Security headers. CSP is off for now: pdf.js and OCR need workers and WebAssembly; tighten before launch (docs/DEPLOY.md)
  await app.register(helmet, { contentSecurityPolicy: false, crossOriginEmbedderPolicy: false })
  // Rate limits: generous overall, strict on sign-in emails (per address, so nobody can mail-bomb an inbox)
  await app.register(rateLimit, { global: true, max: 600, timeWindow: '1 minute' })
  // Keep the raw JSON body (Stripe signs the exact bytes)
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    ;(req as FastifyRequest & { rawBody?: string }).rawBody = String(body)
    try { done(null, body ? JSON.parse(String(body)) : {}) } catch (e) { ;(e as { statusCode?: number }).statusCode = 400; done(e as Error) }
  })
  app.addContentTypeParser(['application/octet-stream', 'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain'], { parseAs: 'buffer' }, (_r, body, done) => done(null, body))

  const audit = (s: Pick<Sess, 'org' | 'user'> | null, org: string, action: string, target?: string) =>
    db.query('insert into audit (org_id, user_id, action, target) values ($1, $2, $3, $4)', [org, s?.user ?? null, action, target ?? null])

  async function session(req: FastifyRequest): Promise<Sess | null> {
    const c = req.cookies[COOKIE]
    if (!c) return null
    const r = await db.query<{ user_id: string; org_id: string; role: Role; email: string }>(
      `select s.user_id, s.org_id, m.role, u.email from sessions s join members m on m.org_id = s.org_id and m.user_id = s.user_id join users u on u.id = s.user_id where s.id = $1 and s.expires_at > $2`,
      [sha256(c), new Date(now()).toISOString()],
    )
    return r[0] ? { user: r[0].user_id, org: r[0].org_id, role: r[0].role, email: r[0].email } : null
  }
  const need = (min: Role) => async (req: FastifyRequest, rep: FastifyReply) => {
    const s = await session(req)
    if (!s) return rep.code(401).send({ code: 'signed_out' })
    if (RANK[s.role] < RANK[min]) return rep.code(403).send({ code: 'forbidden' })
    ;(req as FastifyRequest & { s: Sess }).s = s
  }
  const S = (req: FastifyRequest) => (req as FastifyRequest & { s: Sess }).s

  async function orgKey(org: string) {
    const r = await db.query<{ wrapped_key: string }>('select wrapped_key from orgs where id = $1', [org])
    return unwrapKey(cfg.masterKey, r[0].wrapped_key)
  }

  async function startSession(rep: FastifyReply, user: string, org: string) {
    const c = token()
    await db.query('insert into sessions (id, user_id, org_id, expires_at) values ($1, $2, $3, $4)', [sha256(c), user, org, new Date(now() + 30 * 864e5).toISOString()])
    rep.setCookie(COOKIE, c, { httpOnly: true, sameSite: 'lax', secure: cfg.cookieSecure, path: '/', maxAge: 30 * 86400 })
  }

  /* A first sign-in creates the person's firm (org) with them as owner */
  async function userFor(email: string, name = ''): Promise<{ user: string; org: string }> {
    email = email.trim().toLowerCase()
    let u = (await db.query<{ id: string }>('select id from users where email = $1', [email]))[0]?.id
    if (!u) { u = id('u'); await db.query('insert into users (id, email, name) values ($1, $2, $3)', [u, email, name]) }
    let m = (await db.query<{ org_id: string }>('select org_id from members where user_id = $1 order by org_id limit 1', [u]))[0]?.org_id
    if (!m) {
      m = id('o')
      await db.query('insert into orgs (id, name, wrapped_key) values ($1, $2, $3)', [m, `${email.split('@')[1] ?? 'My'} firm`, wrapKey(cfg.masterKey, newOrgKey())])
      await db.query(`insert into members (org_id, user_id, role) values ($1, $2, 'owner')`, [m, u])
      await audit({ user: u, org: m }, m, 'org.create')
    }
    return { user: u, org: m }
  }

  // ---------- auth: email magic link ----------
  app.post('/api/auth/email', {
    config: { rateLimit: { max: cfg.signinLimit, timeWindow: '15 minutes', hook: 'preHandler', keyGenerator: (req: FastifyRequest) => `signin:${String((req.body as { email?: string } | undefined)?.email ?? req.ip).trim().toLowerCase()}` } },
  }, async (req, rep) => {
    const { email } = (req.body ?? {}) as { email?: string }
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return rep.code(400).send({ code: 'bad_email' })
    // In production with no mail service, say so; never report a link as sent when it wasn't
    if (!d.mail && !cfg.devMagicLinks) return rep.code(503).send({ code: 'email_sign_in_off' })
    const t = token()
    await db.query('insert into login_tokens (token_hash, email, expires_at) values ($1, $2, $3)', [sha256(t), email.toLowerCase(), new Date(now() + 15 * 60e3).toISOString()])
    const link = `${cfg.appUrl.replace(/\/$/, '')}/api/auth/callback?token=${t}`
    if (d.mail) await d.mail(email, link)
    else if (cfg.devMagicLinks) app.log.info({ devLoginFor: email.replace(/(.).*@/, '$1…@') }, 'dev magic link issued (see devLink in the response)')
    return { sent: true, ...(cfg.devMagicLinks && !d.mail ? { devLink: link } : {}) }
  })
  app.get('/api/auth/callback', async (req, rep) => {
    const t = (req.query as { token?: string }).token ?? ''
    const r = await db.query<{ email: string }>('update login_tokens set used = true where token_hash = $1 and used = false and expires_at > $2 returning email', [sha256(t), new Date(now()).toISOString()])
    if (!r[0]) return rep.code(400).send({ code: 'link_expired' })
    const { user, org } = await userFor(r[0].email)
    await startSession(rep, user, org)
    await audit({ user, org }, org, 'auth.login', 'email')
    return rep.redirect(cfg.appUrl)
  })

  // ---------- auth: Google / Microsoft (OpenID Connect, authorization code + PKCE) ----------
  const OIDC = {
    google: () => cfg.google && { ...cfg.google, auth: 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl: 'https://oauth2.googleapis.com/token', userinfo: 'https://openidconnect.googleapis.com/v1/userinfo' },
    microsoft: () => cfg.microsoft && { ...cfg.microsoft, auth: `https://login.microsoftonline.com/${cfg.microsoft.tenant}/oauth2/v2.0/authorize`, tokenUrl: `https://login.microsoftonline.com/${cfg.microsoft.tenant}/oauth2/v2.0/token`, userinfo: 'https://graph.microsoft.com/oidc/userinfo' },
  }
  app.get('/api/auth/oauth/:p/start', async (req, rep) => {
    const p = (req.params as { p: 'google' | 'microsoft' }).p
    const c = OIDC[p]?.()
    if (!c) return rep.code(404).send({ code: 'provider_not_configured' })
    const state = token(16), verifier = token(32)
    const challenge = Buffer.from(sha256(verifier), 'hex').toString('base64url')
    rep.setCookie('gp_oidc', `${state}.${verifier}`, { httpOnly: true, sameSite: 'lax', secure: cfg.cookieSecure, path: '/api/auth', maxAge: 600 })
    const u = new URL(c.auth)
    Object.entries({ client_id: c.clientId, response_type: 'code', scope: 'openid email profile', redirect_uri: `${cfg.appUrl.replace(/\/$/, '')}/api/auth/oauth/${p}/callback`, state, code_challenge: challenge, code_challenge_method: 'S256' }).forEach(([k, v]) => u.searchParams.set(k, v))
    return rep.redirect(u.toString())
  })
  app.get('/api/auth/oauth/:p/callback', async (req, rep) => {
    const p = (req.params as { p: 'google' | 'microsoft' }).p
    const c = OIDC[p]?.()
    const q = req.query as { code?: string; state?: string }
    const [state, verifier] = (req.cookies.gp_oidc ?? '').split('.')
    if (!c || !q.code || !state || q.state !== state) return rep.code(400).send({ code: 'oauth_state' })
    const tok = await fetch(c.tokenUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: q.code, redirect_uri: `${cfg.appUrl.replace(/\/$/, '')}/api/auth/oauth/${p}/callback`, client_id: c.clientId, client_secret: c.clientSecret, code_verifier: verifier }) })
    if (!tok.ok) return rep.code(400).send({ code: 'oauth_token' })
    const { access_token } = (await tok.json()) as { access_token: string }
    const info = (await (await fetch(c.userinfo, { headers: { authorization: `Bearer ${access_token}` } })).json()) as { sub: string; email?: string; email_verified?: boolean; name?: string }
    if (!info.email || info.email_verified === false) return rep.code(400).send({ code: 'oauth_email' })
    const known = (await db.query<{ user_id: string }>('select user_id from identities where provider = $1 and subject = $2', [p, info.sub]))[0]
    const { user, org } = await userFor(info.email, info.name)
    if (!known) await db.query('insert into identities (provider, subject, user_id) values ($1, $2, $3) on conflict do nothing', [p, info.sub, user])
    await startSession(rep, user, org)
    await audit({ user, org }, org, 'auth.login', p)
    return rep.redirect(cfg.appUrl)
  })
  app.post('/api/auth/logout', async (req, rep) => {
    const c = req.cookies[COOKIE]
    if (c) await db.query('delete from sessions where id = $1', [sha256(c)])
    rep.clearCookie(COOKIE, { path: '/' })
    return { ok: true }
  })

  app.get('/api/me', async (req, rep) => {
    const s = await session(req)
    const providers = { google: !!cfg.google, microsoft: !!cfg.microsoft }
    if (!s) return rep.code(401).send({ code: 'signed_out', providers })
    const u = (await db.query<{ name: string }>('select name from users where id = $1', [s.user]))[0]
    const o = (await db.query<{ name: string; retention_days: number; ai_training_consent: boolean }>('select name, retention_days, ai_training_consent from orgs where id = $1', [s.org]))[0]
    return { id: s.user, email: s.email, name: u?.name || s.email.split('@')[0], role: s.role, org: { id: s.org, ...o }, providers, ai: !!d.vision || !!cfg.anthropicKey }
  })

  // ---------- org, members, roles ----------
  app.get('/api/org/members', { preHandler: need('viewer') }, async (req) =>
    db.query('select u.id, u.email, u.name, m.role from members m join users u on u.id = m.user_id where m.org_id = $1 order by u.email', [S(req).org]))
  app.post('/api/org/members', { preHandler: need('admin') }, async (req, rep) => {
    const { email, role = 'member' } = (req.body ?? {}) as { email?: string; role?: Role }
    if (!email || !(role in RANK) || (role === 'owner' && S(req).role !== 'owner')) return rep.code(400).send({ code: 'bad_request' })
    const e = email.trim().toLowerCase()
    let u = (await db.query<{ id: string }>('select id from users where email = $1', [e]))[0]?.id
    if (!u) { u = id('u'); await db.query('insert into users (id, email) values ($1, $2)', [u, e]) }
    await db.query('insert into members (org_id, user_id, role) values ($1, $2, $3) on conflict (org_id, user_id) do update set role = excluded.role', [S(req).org, u, role])
    await audit(S(req), S(req).org, 'member.add', `${u}:${role}`)
    return { id: u, email: e, role }
  })
  app.delete('/api/org/members/:u', { preHandler: need('admin') }, async (req, rep) => {
    const u = (req.params as { u: string }).u
    const owners = await db.query<{ n: number }>(`select count(*)::int as n from members where org_id = $1 and role = 'owner' and user_id <> $2`, [S(req).org, u])
    if (!owners[0].n) return rep.code(400).send({ code: 'last_owner' })
    await db.query('delete from members where org_id = $1 and user_id = $2', [S(req).org, u])
    await db.query('delete from sessions where org_id = $1 and user_id = $2', [S(req).org, u])
    await audit(S(req), S(req).org, 'member.remove', u)
    return { ok: true }
  })
  app.patch('/api/org', { preHandler: need('admin') }, async (req) => {
    const b = (req.body ?? {}) as { name?: string; retention_days?: number; ai_training_consent?: boolean }
    if (b.name) await db.query('update orgs set name = $2 where id = $1', [S(req).org, b.name.slice(0, 120)])
    if (b.retention_days != null) await db.query('update orgs set retention_days = $2 where id = $1', [S(req).org, Math.max(7, Math.min(3650, Math.round(b.retention_days)))])
    if (b.ai_training_consent != null) await db.query('update orgs set ai_training_consent = $2 where id = $1', [S(req).org, !!b.ai_training_consent])
    await audit(S(req), S(req).org, 'org.update', Object.keys(b).join(','))
    return { ok: true }
  })

  // ---------- documents (the app's reviews and settings) ----------
  // reviews/<id>: everyone in the org reads; members and up write. data/users/<uid>/...: only that person.
  const canRead = (s: Sess, path: string) => /^reviews(\/[^/]+)?$/.test(path) || path === `data/users/${s.user}` || path.startsWith(`data/users/${s.user}/`)
  const canWrite = (s: Sess, path: string) => (/^reviews\/[^/]+$/.test(path) && RANK[s.role] >= RANK.member) || path.startsWith(`data/users/${s.user}/`)
  const parentOf = (p: string) => p.split('/').slice(0, -1).join('/')

  app.get('/api/docs', { preHandler: need('viewer') }, async (req, rep) => {
    const path = (req.query as { path?: string }).path ?? ''
    if (!canRead(S(req), path)) return rep.code(403).send({ code: 'forbidden' })
    const r = await db.query<{ data: unknown; updated_at: string }>('select data, updated_at from docs where org_id = $1 and path = $2', [S(req).org, path])
    return r[0] ? { exists: true, data: r[0].data, updatedAt: r[0].updated_at } : { exists: false }
  })
  app.get('/api/docs/list', { preHandler: need('viewer') }, async (req, rep) => {
    const q = req.query as { parent?: string; order?: string; dir?: string; limit?: string }
    const parent = q.parent ?? ''
    if (!canRead(S(req), parent)) return rep.code(403).send({ code: 'forbidden' })
    const order = q.order && /^[A-Za-z_]+$/.test(q.order) ? q.order : 'updatedAt'
    const rows = await db.query<{ path: string; data: Record<string, unknown> }>(
      `select path, data from docs where org_id = $1 and parent = $2 order by (data->>'${order}')::numeric ${q.dir === 'asc' ? 'asc' : 'desc'} nulls last limit $3`,
      [S(req).org, parent, Math.min(500, Number(q.limit ?? 200))],
    )
    return rows.map((r) => ({ id: r.path.split('/').pop(), data: r.data }))
  })
  app.put('/api/docs', { preHandler: need('viewer') }, async (req, rep) => {
    const { path, data, merge } = (req.body ?? {}) as { path?: string; data?: Record<string, unknown>; merge?: boolean }
    if (!path || !data || !canWrite(S(req), path)) return rep.code(403).send({ code: 'forbidden' })
    const created = !(await db.query('select 1 from docs where org_id = $1 and path = $2', [S(req).org, path])).length
    // A new review is one plan set: that's what's metered and, with billing on, what uses a credit.
    // Files are uploaded in encrypted chunks, so counting uploads would bill one set several times.
    // Revision rounds update the same review and aren't charged again.
    const newReview = created && /^(reviews|data\/users\/[^/]+)\/rev-[^/]+$/.test(path)
    if (newReview && cfg.stripe && !(await consume(db, S(req).org, cfg.freeSets))) return rep.code(402).send({ code: 'payment_required' })
    if (merge && !created) await db.query(`update docs set data = data || $3::jsonb, updated_at = now() where org_id = $1 and path = $2`, [S(req).org, path, JSON.stringify(data)])
    else await db.query(`insert into docs (org_id, path, parent, owner_id, data) values ($1, $2, $3, $4, $5::jsonb) on conflict (org_id, path) do update set data = excluded.data, updated_at = now()`, [S(req).org, path, parentOf(path), S(req).user, JSON.stringify(data)])
    if (created) await audit(S(req), S(req).org, 'doc.create', path)
    if (newReview) await meter(db, billing, S(req).org, 'plan_set')
    return { ok: true }
  })
  app.delete('/api/docs', { preHandler: need('viewer') }, async (req, rep) => {
    const path = (req.query as { path?: string }).path ?? ''
    if (!canWrite(S(req), path)) return rep.code(403).send({ code: 'forbidden' })
    await db.query('delete from docs where org_id = $1 and path = $2', [S(req).org, path])
    await audit(S(req), S(req).org, 'doc.delete', path)
    return { ok: true }
  })

  // ---------- files: encrypted with the org key, downloaded through short-lived signed URLs ----------
  app.post('/api/files', { preHandler: need('member') }, async (req, rep) => {
    const body = req.body as Buffer
    if (!Buffer.isBuffer(body) || !body.length) return rep.code(400).send({ code: 'empty' })
    const fid = id('f')
    await store.put(`${S(req).org}/${fid}`, seal(await orgKey(S(req).org), body))
    await db.query('insert into files (id, org_id, owner_id, size, content_type) values ($1, $2, $3, $4, $5)', [fid, S(req).org, S(req).user, body.length, String(req.headers['content-type'] ?? 'application/octet-stream')])
    await audit(S(req), S(req).org, 'file.upload', fid)
    return { id: fid, url: signUrl(cfg.masterKey, fid, S(req).org, 300, now()) }
  })
  app.get('/api/files/:id/url', { preHandler: need('viewer') }, async (req, rep) => {
    const fid = (req.params as { id: string }).id
    const f = await db.query('select 1 from files where id = $1 and org_id = $2', [fid, S(req).org])
    if (!f.length) return rep.code(404).send({ code: 'not_found' })
    return { url: signUrl(cfg.masterKey, fid, S(req).org, 300, now()) }
  })
  app.get('/api/files/:id', async (req, rep) => {
    const fid = (req.params as { id: string }).id
    const q = req.query as { exp?: string; sig?: string }
    const f = (await db.query<{ org_id: string; content_type: string }>('select org_id, content_type from files where id = $1', [fid]))[0]
    if (!f || !q.exp || !q.sig || !checkSig(cfg.masterKey, fid, f.org_id, q.exp, q.sig, now())) return rep.code(403).send({ code: 'bad_signature' })
    const bytes = open(await orgKey(f.org_id), await store.get(`${f.org_id}/${fid}`))
    return rep.header('content-type', f.content_type).header('cache-control', 'private, no-store').send(bytes)
  })

  // ---------- usage, audit, retention ----------
  app.get('/api/usage', { preHandler: need('admin') }, async (req) => usageSince(db, S(req).org, new Date(now() - Number((req.query as { days?: string }).days ?? 30) * 864e5)))
  app.get('/api/audit', { preHandler: need('admin') }, async (req) => db.query('select user_id, action, target, at from audit where org_id = $1 order by id desc limit 200', [S(req).org]))

  // ---------- AI (Phase 3): server-side vision with evidence; off until a key is configured ----------
  app.post('/api/ai/vision', { preHandler: need('member') }, async (req, rep) => {
    if (!d.vision) return rep.code(503).send({ code: 'not_granted', message: 'AI review is off: no AI provider is configured on this server.' })
    const out = await aiVision(d.vision, req.body as never)
    await meter(db, billing, S(req).org, 'ai_call', out.calls)
    await audit(S(req), S(req).org, 'ai.vision', `${out.kept.length} kept, ${out.dropped.length} dropped`)
    return out
  })
  app.post('/api/ai/decisions', { preHandler: need('member') }, async (req, rep) => {
    const { finding, decision } = (req.body ?? {}) as { finding?: string; decision?: 'accepted' | 'dismissed' }
    const o = (await db.query<{ ai_training_consent: boolean }>('select ai_training_consent from orgs where id = $1', [S(req).org]))[0]
    if (!o?.ai_training_consent) return rep.code(204).send() // no consent: nothing is logged
    if (!finding || !['accepted', 'dismissed'].includes(decision ?? '')) return rep.code(400).send({ code: 'bad_request' })
    await db.query('insert into ai_decisions (org_id, finding, decision) values ($1, $2, $3)', [S(req).org, finding.slice(0, 200), decision])
    return { ok: true }
  })

  // ---------- billing (Stripe): off unless configured ----------
  const f = d.fetchImpl ?? fetch
  app.get('/api/billing', { preHandler: need('viewer') }, async (req) => {
    if (!cfg.stripe) return { enabled: false }
    const e = await entitlement(db, S(req).org, cfg.freeSets)
    return { enabled: true, mode: cfg.stripe.mode, credits: e.credits, subscription: e.subscription_status }
  })
  app.post('/api/billing/checkout', { preHandler: need('admin') }, async (req, rep) => {
    if (!cfg.stripe) return rep.code(404).send({ code: 'billing_off' })
    const url = await createCheckout(cfg.stripe, f, S(req).org, S(req).email, cfg.appUrl)
    await audit(S(req), S(req).org, 'billing.checkout')
    return { url }
  })
  app.post('/api/billing/webhook', async (req, rep) => {
    if (!cfg.stripe) return rep.code(404).send({ code: 'billing_off' })
    const raw = (req as FastifyRequest & { rawBody?: string }).rawBody ?? ''
    if (!verifySignature(raw, req.headers['stripe-signature'] as string | undefined, cfg.stripe.webhookSecret, Math.floor(now() / 1000))) return rep.code(400).send({ code: 'bad_signature' })
    const result = await applyEvent(db, cfg.stripe, req.body as Parameters<typeof applyEvent>[2], cfg.freeSets)
    return { received: true, result }
  })

  // ---------- health and the built app ----------
  app.get('/api/health', async () => {
    await db.query('select 1')
    return { ok: true }
  })
  if (cfg.staticDir && existsSync(resolve(cfg.staticDir, 'index.html'))) {
    await app.register(fastifyStatic, { root: resolve(cfg.staticDir), index: ['index.html'], wildcard: false })
    app.setNotFoundHandler((req, rep) => (req.url.startsWith('/api/') || req.method !== 'GET' ? rep.code(404).send({ code: 'not_found' }) : rep.sendFile('index.html')))
  }

  return app
}

/* Deletes reviews and plan files older than each org's retention setting */
export async function purge(db: Db, store: ObjectStore, now = Date.now()) {
  const orgs = await db.query<{ id: string; retention_days: number }>('select id, retention_days from orgs')
  let n = 0
  for (const o of orgs) {
    const cut = new Date(now - o.retention_days * 864e5).toISOString()
    const files = await db.query<{ id: string }>('delete from files where org_id = $1 and created_at < $2 returning id', [o.id, cut])
    for (const f of files) await store.del(`${o.id}/${f.id}`)
    const docs = await db.query(`delete from docs where org_id = $1 and updated_at < $2 and path like 'reviews/%' or (org_id = $1 and updated_at < $2 and path ~ '^data/users/[^/]+/(?!settings$)[^/]+$') returning path`, [o.id, cut])
    n += files.length + docs.length
    if (files.length || docs.length) await db.query(`insert into audit (org_id, action, target) values ($1, 'retention.purge', $2)`, [o.id, `${files.length} files, ${docs.length} reviews`])
  }
  return n
}
