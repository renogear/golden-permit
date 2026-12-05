/*
  The Golden Permit backend (server/), behind the same interfaces the app already uses for the artifact
  platform (db, user, assets). Turned on by VITE_API_URL at build time; without it the app runs as before.
*/
import type { Assets, Coll, DB, DocRef, DocSnap, Query, QuerySnap, User } from './platform'

// VITE_BACKEND=1 serves the API from the same origin (/api, proxied in dev); VITE_API_URL points elsewhere
export const API = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '')
export const backendOn = () => import.meta.env.VITE_BACKEND === '1' || !!API

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${API}${path}`, { credentials: 'include', ...init, headers: { ...(init.body && !(init.body instanceof Blob) ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) } })
  if (!r.ok) throw Object.assign(new Error(`API ${r.status}`), { code: r.status === 401 ? 'signed_out' : r.status === 403 ? 'not_granted' : r.status === 402 ? 'payment_required' : 'unavailable' })
  return (r.status === 204 ? undefined : await r.json()) as T
}

export type Me = { id: string; email: string; name: string; role: 'owner' | 'admin' | 'member' | 'viewer'; org: { id: string; name: string; retention_days: number; ai_training_consent: boolean }; providers: { google: boolean; microsoft: boolean }; ai: boolean }
let meP: Promise<Me | null> | null = null
export const me = () => (meP ??= call<Me>('/api/me').catch(() => null))
export const providers = () => fetch(`${API}/api/me`, { credentials: 'include' }).then((r) => r.json()).then((j) => j.providers as Me['providers']).catch(() => ({ google: false, microsoft: false }))
export const emailLink = (email: string) => call<{ sent: boolean; devLink?: string }>('/api/auth/email', { method: 'POST', body: JSON.stringify({ email }) })
export const oauthUrl = (p: 'google' | 'microsoft') => `${API}/api/auth/oauth/${p}/start`
export const signOut = () => call('/api/auth/logout', { method: 'POST' }).then(() => location.reload())

const snap = (id: string, r: { exists: boolean; data?: Record<string, unknown> }): DocSnap => ({ id, exists: r.exists, data: () => (r.exists ? structuredClone(r.data) : undefined), metadata: { fromCache: false } })

function docRef(path: string): DocRef {
  const id = path.split('/').pop()!
  const get = async () => snap(id, await call(`/api/docs?path=${encodeURIComponent(path)}`))
  return {
    id, path, get,
    set: (data) => call('/api/docs', { method: 'PUT', body: JSON.stringify({ path, data }) }),
    update: (data) => call('/api/docs', { method: 'PUT', body: JSON.stringify({ path, data, merge: true }) }),
    delete: () => call(`/api/docs?path=${encodeURIComponent(path)}`, { method: 'DELETE' }),
    // live updates by polling: simple, works through any proxy; a teammate's change shows within a few seconds
    onSnapshot(next, err) {
      let last = '', stop = false
      const tick = async () => { try { const s = await get(); const k = JSON.stringify(s.data() ?? null); if (k !== last) { last = k; next(s) } } catch (e) { err?.({ code: (e as { code?: string }).code ?? 'unavailable' }) } if (!stop) t = window.setTimeout(tick, 3000) }
      let t = window.setTimeout(tick, 0)
      return () => { stop = true; window.clearTimeout(t) }
    },
  }
}
function query(parent: string, order?: [string, 'asc' | 'desc'], lim?: number): Query {
  return {
    orderBy: (f, dir = 'asc') => query(parent, [f, dir], lim),
    limit: (n) => query(parent, order, n),
    onSnapshot(next, err) {
      let last = '', stop = false
      const tick = async () => {
        try {
          const qs = new URLSearchParams({ parent, ...(order ? { order: order[0], dir: order[1] } : {}), ...(lim ? { limit: String(lim) } : {}) })
          const rows = await call<{ id: string; data: Record<string, unknown> }[]>(`/api/docs/list?${qs}`)
          const k = JSON.stringify(rows)
          if (k !== last) { last = k; next({ docs: rows.map((r) => snap(r.id, { exists: true, data: r.data })), metadata: { fromCache: false } } as QuerySnap) }
        } catch (e) { err?.({ code: (e as { code?: string }).code ?? 'unavailable' }) }
        if (!stop) t = window.setTimeout(tick, 4000)
      }
      let t = window.setTimeout(tick, 0)
      return () => { stop = true; window.clearTimeout(t) }
    },
  }
}
const coll = (parent: string): Coll => ({ ...query(parent), doc: (id = crypto.randomUUID()) => docRef(`${parent}/${id}`) })

export const backendDb: DB = { doc: docRef, collection: coll }

export const backendUser: User = {
  id: async () => (await me())?.id ?? null,
  me: async () => { const m = await me(); return { id: m?.id, name: m?.name } },
  search: async (q) => (await call<{ id: string; email: string; name: string }[]>('/api/org/members')).filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase())).map((u) => ({ id: u.id, name: u.name || u.email })),
  profiles: async (ids) => Object.fromEntries((await call<{ id: string; email: string; name: string }[]>('/api/org/members')).filter((u) => ids.includes(u.id)).map((u) => [u.id, { name: u.name || u.email }])),
  can: async (n) => { const m = await me(); return n === 'data.write' ? !!m && m.role !== 'viewer' : null },
  canEdit: async () => { const m = await me(); return !!m && (m.role === 'owner' || m.role === 'admin') },
}

export const backendAssets: Assets & { fetch(id: string): Promise<Response> } = {
  upload: async (b) => { const r = await call<{ id: string; url: string }>('/api/files', { method: 'POST', body: b, headers: { 'content-type': b.type || 'application/octet-stream' } }); return r },
  fetch: async (id) => { const { url } = await call<{ url: string }>(`/api/files/${encodeURIComponent(id)}/url`); return fetch(`${API}${url}`, { credentials: 'include' }) },
}

/* Accept / dismiss on an AI finding: the server keeps it only if the firm has opted in to AI evaluation logging */
export const logAiDecision = (finding: string, decision: 'accepted' | 'dismissed') =>
  backendOn() ? call('/api/ai/decisions', { method: 'POST', body: JSON.stringify({ finding, decision }) }).catch(() => undefined) : Promise.resolve()

/* Billing (only when the server has Stripe set up) */
export type Billing = { enabled: false } | { enabled: true; mode: 'payment' | 'subscription'; credits: number; subscription: string | null }
export const billing = () => call<Billing>('/api/billing').catch(() => ({ enabled: false }) as Billing)
/** Sends the browser to Stripe Checkout for more plan checks. */
export async function startCheckout() {
  const { url } = await call<{ url: string }>('/api/billing/checkout', { method: 'POST' })
  window.location.assign(url)
}
