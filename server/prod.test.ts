/* Production pieces: Stripe billing (credits per plan set or a subscription), email sign-in that can't fail
   silently, rate limits, health check, and serving the built app. Everything is off unless configured. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHmac } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildApp } from './app'
import { openDb, type Db } from './db'
import { localStore } from './storage'
import { loadConfig } from './config'

const WHSEC = 'whsec_test_secret'
let clock = Date.parse('2026-12-05T12:00:00Z')
const stripeCalls: { url: string; body: string; auth: string }[] = []
const fakeFetch = (async (url: string, init: RequestInit) => {
  stripeCalls.push({ url, body: String(init.body), auth: String((init.headers as Record<string, string>).authorization) })
  return new Response(JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }), { status: 200, headers: { 'content-type': 'application/json' } })
}) as unknown as typeof fetch

function sign(payload: string, t = Math.floor(clock / 1000), secret = WHSEC) {
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')}`
}

async function setup(env: Record<string, string>, extra: Record<string, unknown> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'gp-prod-'))
  const cfg = { ...loadConfig({ NODE_ENV: 'test', ...env }), dataDir: dir, appUrl: 'http://app.test' }
  const db = await openDb(undefined, undefined)
  const app = await buildApp({ cfg, db, store: localStore(dir), now: () => clock, fetchImpl: fakeFetch, ...extra })
  return { app, db, dir }
}

async function login(app: Awaited<ReturnType<typeof buildApp>>, email: string) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/email', payload: { email } })
  const link = new URL(r.json().devLink)
  const cb = await app.inject({ method: 'GET', url: link.pathname + link.search })
  const c = cb.cookies.find((x) => x.name === 'gp_s')!
  return { cookie: `gp_s=${c.value}` }
}
let seq = 0
/** A new review: one plan set (what's charged). Uploading file chunks isn't. */
const upload = (app: Awaited<ReturnType<typeof buildApp>>, cookie: string) =>
  app.inject({ method: 'PUT', url: '/api/docs', headers: { cookie }, payload: { path: `reviews/rev-t${++seq}`, data: { name: 'Plan set', rounds: [] } } })

describe('billing with Stripe (credits per plan set)', () => {
  let app: Awaited<ReturnType<typeof buildApp>>, db: Db, cookie: string, org: string
  beforeAll(async () => {
    ;({ app, db } = await setup({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_PRICE_ID: 'price_set', STRIPE_CREDITS: '5', GP_FREE_SETS: '1' }))
    ;({ cookie } = await login(app, 'owner@firm.test'))
    org = (await app.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).json().org.id
  })
  afterAll(async () => { await app.close(); await db.close() })

  it('gives a new firm its free plan sets, then asks for payment', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/billing', headers: { cookie } })).json()).toMatchObject({ enabled: true, credits: 1 })
    // file chunks and revision updates don't use credits
    for (let i = 0; i < 3; i++) expect((await app.inject({ method: 'POST', url: '/api/files', headers: { cookie, 'content-type': 'application/pdf' }, payload: Buffer.from('chunk') })).statusCode).toBe(200)
    expect((await upload(app, cookie)).statusCode).toBe(200)
    const same = `reviews/rev-t${seq}`
    expect((await app.inject({ method: 'PUT', url: '/api/docs', headers: { cookie }, payload: { path: same, data: { name: 'Plan set', rounds: [{ n: 2 }] } } })).statusCode).toBe(200)
    const blocked = await upload(app, cookie)
    expect(blocked.statusCode).toBe(402)
    expect(blocked.json().code).toBe('payment_required')
  })

  it('creates a Checkout session for the firm without exposing the secret key', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/billing/checkout', headers: { cookie } })
    expect(r.json().url).toMatch(/^https:\/\/checkout\.stripe\.com\//)
    const call = stripeCalls.at(-1)!
    expect(call.url).toBe('https://api.stripe.com/v1/checkout/sessions')
    expect(call.auth).toBe('Bearer sk_test_x')
    expect(call.body).toContain('line_items%5B0%5D%5Bprice%5D=price_set')
    expect(call.body).toContain(`client_reference_id=${org}`)
    expect(JSON.stringify(r.json())).not.toContain('sk_test_x')
  })

  it('rejects webhooks with a bad or stale signature', async () => {
    const payload = JSON.stringify({ id: 'evt_bad', type: 'checkout.session.completed', data: { object: { mode: 'payment', client_reference_id: org, payment_status: 'paid' } } })
    expect((await app.inject({ method: 'POST', url: '/api/billing/webhook', headers: { 'content-type': 'application/json', 'stripe-signature': sign(payload, undefined, 'whsec_wrong') }, payload })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/api/billing/webhook', headers: { 'content-type': 'application/json', 'stripe-signature': sign(payload, Math.floor(clock / 1000) - 3600) }, payload })).statusCode).toBe(400)
    expect((await app.inject({ method: 'GET', url: '/api/billing', headers: { cookie } })).json().credits).toBe(0)
  })

  it('adds credits once per paid checkout, even when Stripe retries the event', async () => {
    const payload = JSON.stringify({ id: 'evt_paid_1', type: 'checkout.session.completed', data: { object: { mode: 'payment', client_reference_id: org, payment_status: 'paid' } } })
    for (let i = 0; i < 2; i++) {
      const r = await app.inject({ method: 'POST', url: '/api/billing/webhook', headers: { 'content-type': 'application/json', 'stripe-signature': sign(payload) }, payload })
      expect(r.statusCode).toBe(200)
    }
    expect((await app.inject({ method: 'GET', url: '/api/billing', headers: { cookie } })).json().credits).toBe(5)
    expect((await upload(app, cookie)).statusCode).toBe(200)
  })
})

describe('billing with a subscription', () => {
  it('lets an active subscription upload without credits, and stops when it is canceled', async () => {
    const { app, db } = await setup({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_PRICE_ID: 'price_sub', STRIPE_MODE: 'subscription', GP_FREE_SETS: '0' })
    const { cookie } = await login(app, 'a@sub.test')
    const org = (await app.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).json().org.id
    expect((await upload(app, cookie)).statusCode).toBe(402)
    const send = async (o: unknown) => {
      const payload = JSON.stringify(o)
      return app.inject({ method: 'POST', url: '/api/billing/webhook', headers: { 'content-type': 'application/json', 'stripe-signature': sign(payload) }, payload })
    }
    await send({ id: 'evt_s1', type: 'checkout.session.completed', data: { object: { mode: 'subscription', client_reference_id: org, subscription: 'sub_1', customer: 'cus_1' } } })
    await send({ id: 'evt_s2', type: 'customer.subscription.updated', data: { object: { id: 'sub_1', status: 'active' } } })
    expect((await upload(app, cookie)).statusCode).toBe(200)
    expect((await upload(app, cookie)).statusCode).toBe(200)
    await send({ id: 'evt_s3', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', status: 'canceled' } } })
    expect((await upload(app, cookie)).statusCode).toBe(402)
    await app.close(); await db.close()
  })
})

describe('without Stripe configured', () => {
  it('does not meter uploads against credits, and billing routes say so', async () => {
    const { app, db } = await setup({})
    const { cookie } = await login(app, 'free@local.test')
    for (let i = 0; i < 3; i++) expect((await upload(app, cookie)).statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url: '/api/billing', headers: { cookie } })).json()).toMatchObject({ enabled: false })
    expect((await app.inject({ method: 'POST', url: '/api/billing/checkout', headers: { cookie } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: '/api/billing/webhook', payload: {} })).statusCode).toBe(404)
    await app.close(); await db.close()
  })
})

describe('email sign-in, rate limits, health, static app', () => {
  it('refuses email sign-in in production when no mail service is set, instead of pretending it sent', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gp-prod-'))
    const cfg = { ...loadConfig({ NODE_ENV: 'production', GP_MASTER_KEY: Buffer.alloc(32, 1).toString('base64') }), dataDir: dir, appUrl: 'https://app.test' }
    const db = await openDb(undefined, undefined)
    const app = await buildApp({ cfg, db, store: localStore(dir) })
    const r = await app.inject({ method: 'POST', url: '/api/auth/email', payload: { email: 'x@y.test' } })
    expect(r.statusCode).toBe(503)
    expect(r.json().code).toBe('email_sign_in_off')
    await app.close(); await db.close()
  })

  it('sends the magic link through the mail service when one is set, without returning it', async () => {
    const sent: string[] = []
    const { app, db } = await setup({}, { mail: async (to: string, link: string) => { sent.push(`${to} ${link}`) } })
    const r = await app.inject({ method: 'POST', url: '/api/auth/email', payload: { email: 'm@firm.test' } })
    expect(r.json()).toEqual({ sent: true })
    expect(sent[0]).toMatch(/^m@firm\.test http:\/\/app\.test\/api\/auth\/callback\?token=/)
    await app.close(); await db.close()
  })

  it('rate-limits sign-in emails per address', async () => {
    const { app, db } = await setup({ GP_SIGNIN_LIMIT: '3' })
    const codes = []
    for (let i = 0; i < 4; i++) codes.push((await app.inject({ method: 'POST', url: '/api/auth/email', payload: { email: 'spam@target.test' } })).statusCode)
    expect(codes).toEqual([200, 200, 200, 429])
    expect((await app.inject({ method: 'POST', url: '/api/auth/email', payload: { email: 'other@target.test' } })).statusCode).toBe(200)
    await app.close(); await db.close()
  })

  it('answers a health check and serves the built app with a fallback to index.html', async () => {
    const dist = mkdtempSync(join(tmpdir(), 'gp-dist-'))
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Golden Permit</title>')
    mkdirSync(join(dist, 'assets'))
    writeFileSync(join(dist, 'assets', 'app.js'), 'console.log(1)')
    const { app, db } = await setup({ GP_STATIC_DIR: dist })
    expect((await app.inject({ method: 'GET', url: '/api/health' })).json()).toEqual({ ok: true })
    const js = await app.inject({ method: 'GET', url: '/assets/app.js' })
    expect(js.statusCode).toBe(200)
    expect(js.headers['x-content-type-options']).toBe('nosniff')
    expect((await app.inject({ method: 'GET', url: '/reviews/abc' })).body).toContain('<title>Golden Permit</title>')
    expect((await app.inject({ method: 'GET', url: '/api/nope' })).statusCode).toBe(404)
    await app.close(); await db.close()
  })
})
