/* Stripe: Checkout for plan-set credits (mode "payment") or a subscription (mode "subscription"), and a webhook
   that applies paid checkouts and subscription changes. No SDK: two documented HTTPS calls and the documented
   signature scheme (HMAC-SHA256 over "<t>.<raw body>", 5-minute tolerance). Off unless STRIPE_* is set. */
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Db } from './db'

export type StripeConfig = { secretKey: string; webhookSecret: string; priceId: string; mode: 'payment' | 'subscription'; creditsPerPurchase: number }

export function verifySignature(raw: string, header: string | undefined, secret: string, nowSec: number, tolerance = 300): boolean {
  if (!header) return false
  const parts = Object.fromEntries(header.split(',').map((kv) => kv.split('=') as [string, string]).filter((p) => p.length === 2))
  const t = Number(parts.t)
  if (!Number.isFinite(t) || Math.abs(nowSec - t) > tolerance) return false
  const want = createHmac('sha256', secret).update(`${t}.${raw}`).digest()
  return header
    .split(',')
    .filter((kv) => kv.startsWith('v1='))
    .some((kv) => {
      const got = Buffer.from(kv.slice(3), 'hex')
      return got.length === want.length && timingSafeEqual(got, want)
    })
}

export async function createCheckout(cfg: StripeConfig, f: typeof fetch, org: string, email: string, appUrl: string): Promise<string> {
  const form = new URLSearchParams({
    mode: cfg.mode,
    'line_items[0][price]': cfg.priceId,
    'line_items[0][quantity]': '1',
    client_reference_id: org,
    customer_email: email,
    'metadata[org]': org,
    success_url: `${appUrl}/?billing=success`,
    cancel_url: `${appUrl}/?billing=canceled`,
  })
  if (cfg.mode === 'subscription') form.set('subscription_data[metadata][org]', org)
  const r = await f('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${cfg.secretKey}`, 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString() })
  const j = (await r.json()) as { url?: string; error?: { message?: string } }
  if (!r.ok || !j.url) throw new Error(`Stripe checkout failed: ${j.error?.message ?? r.status}`)
  return j.url
}

const ensure = (db: Db, org: string, free: number) => db.query('insert into entitlements (org_id, credits) values ($1, $2) on conflict (org_id) do nothing', [org, free])

export async function entitlement(db: Db, org: string, free: number) {
  await ensure(db, org, free)
  return (await db.query<{ credits: number; subscription_status: string | null }>('select credits, subscription_status from entitlements where org_id = $1', [org]))[0]
}

/** Uses one plan-set credit unless the firm has an active subscription. False = payment required. */
export async function consume(db: Db, org: string, free: number): Promise<boolean> {
  const e = await entitlement(db, org, free)
  if (e.subscription_status === 'active' || e.subscription_status === 'trialing') return true
  const r = await db.query('update entitlements set credits = credits - 1, updated_at = now() where org_id = $1 and credits > 0 returning credits', [org])
  return r.length > 0
}

type Event = { id: string; type: string; data: { object: Record<string, unknown> } }

/** Applies one webhook event. Each event id is applied at most once. */
export async function applyEvent(db: Db, cfg: StripeConfig, ev: Event, free: number): Promise<'applied' | 'duplicate' | 'ignored'> {
  const fresh = await db.query('insert into stripe_events (id, type) values ($1, $2) on conflict (id) do nothing returning id', [ev.id, ev.type])
  if (!fresh.length) return 'duplicate'
  const o = ev.data.object
  if (ev.type === 'checkout.session.completed') {
    const org = String(o.client_reference_id ?? (o.metadata as Record<string, string> | undefined)?.org ?? '')
    if (!org) return 'ignored'
    await ensure(db, org, free)
    if (o.mode === 'subscription') {
      await db.query("update entitlements set subscription_id = $2, stripe_customer = $3, subscription_status = coalesce(subscription_status, 'active'), updated_at = now() where org_id = $1", [org, String(o.subscription ?? ''), String(o.customer ?? '')])
      return 'applied'
    }
    if (o.payment_status && o.payment_status !== 'paid') return 'ignored'
    await db.query('update entitlements set credits = credits + $2, stripe_customer = coalesce($3, stripe_customer), updated_at = now() where org_id = $1', [org, cfg.creditsPerPurchase, o.customer ? String(o.customer) : null])
    return 'applied'
  }
  if (ev.type === 'customer.subscription.updated' || ev.type === 'customer.subscription.deleted' || ev.type === 'customer.subscription.created') {
    const status = ev.type === 'customer.subscription.deleted' ? 'canceled' : String(o.status ?? '')
    const r = await db.query('update entitlements set subscription_status = $2, updated_at = now() where subscription_id = $1 returning org_id', [String(o.id), status])
    return r.length ? 'applied' : 'ignored'
  }
  return 'ignored'
}
