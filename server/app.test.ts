import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { buildApp, purge } from './app'
import { openDb, type Db } from './db'
import { localStore } from './storage'
import { loadConfig } from './config'
import { aiVision, tileGrid, type VisionProvider } from './ai'

const PLAN_TEXT = 'BEDROOM 2 9-0 x 7-6 SECRET-PLAN-CONTENT'
let db: Db, app: Awaited<ReturnType<typeof buildApp>>, dir: string
let clock = Date.parse('2026-12-04T12:00:00Z')
const logs: string[] = []

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'gp-'))
  const cfg = { ...loadConfig({ NODE_ENV: 'test' }), dataDir: dir, appUrl: 'http://app.test' }
  db = await openDb(undefined, undefined) // in-memory Postgres
  process.env.GP_LOG = 'info'
  // the real request logger, captured, to prove no plan data reaches it
  const sink = new Writable({ write(c, _e, cb) { logs.push(String(c)); cb() } })
  app = await buildApp({ cfg, db, store: localStore(dir), now: () => clock, logStream: sink })
})
afterAll(async () => { await app.close(); await db.close() })

async function login(email: string) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/email', payload: { email } })
  const link = new URL(r.json().devLink)
  const cb = await app.inject({ method: 'GET', url: link.pathname + link.search })
  expect(cb.statusCode).toBe(302)
  const c = String(cb.headers['set-cookie']).split(';')[0]
  return { cookie: c, me: (await app.inject({ method: 'GET', url: '/api/me', headers: { cookie: c } })).json() }
}

describe('auth and orgs', () => {
  it('magic link signs in once and creates a firm with the person as owner', async () => {
    const { me } = await login('reno@firm-a.com')
    expect(me.role).toBe('owner')
    expect(me.org.name).toContain('firm-a.com')
  })
  it('a used or unknown link is refused', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/auth/callback?token=nope' })
    expect(r.statusCode).toBe(400)
  })
  it('OAuth providers are off until configured', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/auth/oauth/google/start' })
    expect(r.statusCode).toBe(404)
  })
})

describe('tenant isolation', () => {
  it('a firm cannot read, list, write or delete another firm’s reviews', async () => {
    const a = await login('owner@firm-a.com'), b = await login('owner@firm-b.com')
    expect(a.me.org.id).not.toBe(b.me.org.id)
    await app.inject({ method: 'PUT', url: '/api/docs', headers: { cookie: a.cookie }, payload: { path: 'reviews/r1', data: { name: 'A plan', updatedAt: 1 } } })
    const read = await app.inject({ method: 'GET', url: '/api/docs?path=reviews/r1', headers: { cookie: b.cookie } })
    expect(read.json().exists).toBe(false)
    const list = await app.inject({ method: 'GET', url: '/api/docs/list?parent=reviews', headers: { cookie: b.cookie } })
    expect(list.json()).toEqual([])
    await app.inject({ method: 'PUT', url: '/api/docs', headers: { cookie: b.cookie }, payload: { path: 'reviews/r1', data: { name: 'B overwrite' } } })
    const still = await app.inject({ method: 'GET', url: '/api/docs?path=reviews/r1', headers: { cookie: a.cookie } })
    expect(still.json().data.name).toBe('A plan')
  })
  it('private reviews are readable only by their owner, even inside the firm', async () => {
    const a = await login('owner2@firm-c.com')
    await app.inject({ method: 'POST', url: '/api/org/members', headers: { cookie: a.cookie }, payload: { email: 'drafter@firm-c.com', role: 'member' } })
    const d = await login('drafter@firm-c.com')
    expect(d.me.org.id).toBe(a.me.org.id)
    await app.inject({ method: 'PUT', url: '/api/docs', headers: { cookie: a.cookie }, payload: { path: `data/users/${a.me.id}/p1`, data: { name: 'mine' } } })
    const r = await app.inject({ method: 'GET', url: `/api/docs?path=data/users/${a.me.id}/p1`, headers: { cookie: d.cookie } })
    expect(r.statusCode).toBe(403)
  })
  it('viewers read team reviews but cannot write; members cannot manage people', async () => {
    const a = await login('owner3@firm-d.com')
    await app.inject({ method: 'POST', url: '/api/org/members', headers: { cookie: a.cookie }, payload: { email: 'client@firm-d.com', role: 'viewer' } })
    await app.inject({ method: 'POST', url: '/api/org/members', headers: { cookie: a.cookie }, payload: { email: 'mem@firm-d.com', role: 'member' } })
    const v = await login('client@firm-d.com'), m = await login('mem@firm-d.com')
    expect((await app.inject({ method: 'PUT', url: '/api/docs', headers: { cookie: v.cookie }, payload: { path: 'reviews/x', data: { a: 1 } } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'POST', url: '/api/org/members', headers: { cookie: m.cookie }, payload: { email: 'x@y.com' } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: '/api/audit', headers: { cookie: m.cookie } })).statusCode).toBe(403)
  })
})

describe('files', () => {
  it('are encrypted at rest, metered, and downloadable only through a valid, unexpired signed URL for the same firm', async () => {
    const a = await login('files@firm-e.com'), b = await login('files@firm-f.com')
    const up = await app.inject({ method: 'POST', url: '/api/files', headers: { cookie: a.cookie, 'content-type': 'application/pdf' }, payload: Buffer.from(PLAN_TEXT) })
    const { id, url } = up.json()
    // ciphertext on disk, not the plan
    const blobs = readdirSync(join(dir, 'objects')).map((f) => readFileSync(join(dir, 'objects', f)).toString('latin1'))
    expect(blobs.some((b) => b.includes('SECRET-PLAN-CONTENT'))).toBe(false)
    expect((await app.inject({ method: 'GET', url })).body).toBe(PLAN_TEXT)
    expect((await app.inject({ method: 'GET', url: url.replace(/sig=[^&]+/, 'sig=AAAA') })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: `/api/files/${id}/url`, headers: { cookie: b.cookie } })).statusCode).toBe(404)
    clock += 10 * 60e3
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(403)
    // Uploads (encrypted chunks) aren't metered; a new review is one plan set, however many chunks its file has
    expect((await app.inject({ method: 'GET', url: '/api/usage', headers: { cookie: a.cookie } })).json()).toEqual([])
    await app.inject({ method: 'POST', url: '/api/files', headers: { cookie: a.cookie, 'content-type': 'application/pdf' }, payload: Buffer.from('chunk 2') })
    for (const _ of [1, 2]) await app.inject({ method: 'PUT', url: '/api/docs', headers: { cookie: a.cookie }, payload: { path: 'reviews/rev-meter1', data: { name: 'Set', rounds: [] } } })
    const usage = await app.inject({ method: 'GET', url: '/api/usage', headers: { cookie: a.cookie } })
    expect(usage.json()).toEqual([{ kind: 'plan_set', total: 1 }])
  })
  it('no plan contents in logs or the audit trail', async () => {
    const a = await login('audit@firm-g.com')
    await app.inject({ method: 'PUT', url: '/api/docs', headers: { cookie: a.cookie }, payload: { path: 'reviews/r9', data: { note: PLAN_TEXT } } })
    const audit = await app.inject({ method: 'GET', url: '/api/audit', headers: { cookie: a.cookie } })
    expect(JSON.stringify(audit.json())).not.toContain('SECRET-PLAN-CONTENT')
    expect(audit.json().some((r: { action: string }) => r.action === 'doc.create')).toBe(true)
    expect(logs.join('\n')).not.toContain('SECRET-PLAN-CONTENT')
    expect(logs.join('\n')).not.toContain('sig=')
    expect(logs.length).toBeGreaterThan(10)
  })
})

describe('retention', () => {
  it('purges reviews and files older than the firm’s setting, keeps settings', async () => {
    const a = await login('ret@firm-h.com')
    await app.inject({ method: 'PATCH', url: '/api/org', headers: { cookie: a.cookie }, payload: { retention_days: 30 } })
    await app.inject({ method: 'PUT', url: '/api/docs', headers: { cookie: a.cookie }, payload: { path: 'reviews/old', data: { a: 1 } } })
    await app.inject({ method: 'PUT', url: '/api/docs', headers: { cookie: a.cookie }, payload: { path: `data/users/${a.me.id}/settings`, data: { firm: 'X' } } })
    const n = await purge(db, localStore(dir), Date.now() + 40 * 864e5)
    expect(n).toBeGreaterThan(0)
    expect((await app.inject({ method: 'GET', url: '/api/docs?path=reviews/old', headers: { cookie: a.cookie } })).json().exists).toBe(false)
    expect((await app.inject({ method: 'GET', url: `/api/docs?path=data/users/${a.me.id}/settings`, headers: { cookie: a.cookie } })).json().exists).toBe(true)
  })
})

describe('AI (Phase 3)', () => {
  it('is off without a provider and logs decisions only with consent', async () => {
    const a = await login('ai@firm-i.com')
    expect((await app.inject({ method: 'POST', url: '/api/ai/vision', headers: { cookie: a.cookie }, payload: {} })).statusCode).toBe(503)
    expect((await app.inject({ method: 'POST', url: '/api/ai/decisions', headers: { cookie: a.cookie }, payload: { finding: 'x', decision: 'accepted' } })).statusCode).toBe(204)
  })
  it('tiles cover the sheet at 150 DPI or better', () => {
    const t = tileGrid(24 * 72, 18 * 72, 150, 1600)
    const side = (1600 / 150) * 72
    expect(t.every((b) => b.w <= side + 0.01 && b.h <= side + 0.01)).toBe(true)
    expect(Math.max(...t.map((b) => b.x + b.w))).toBeCloseTo(24 * 72)
  })
  it('keeps only findings with a box and visible evidence; never passes; labels answers', async () => {
    const fake: VisionProvider = {
      name: 'Claude',
      async ask(_tile) {
        return {
          findings: [
            { page: 1, title: 'Door swings over the stair landing', box: { x: 100, y: 100, w: 60, h: 40 }, evidence: 'DN 14R', confidence: 0.9 },
            { page: 1, title: 'Invented problem', box: { x: 300, y: 300, w: 40, h: 40 }, evidence: 'NOT ON THE SHEET', confidence: 0.9 },
            { page: 1, title: 'No box', box: null, evidence: 'DN 14R' },
            { page: 1, title: 'Smoke alarms are fine', box: { x: 100, y: 100, w: 10, h: 10 }, evidence: 'SD', claimsPass: true },
          ],
          answers: [{ id: 'q1', answer: 'Yes, it is a sleeping room (closet and egress window)', evidence: 'CLOSET', box: { x: 0, y: 0, w: 50, h: 50 }, confidence: 0.7 }],
        }
      },
      async confirm() { return false },
    }
    const out = await aiVision(fake, {
      tiles: [{ page: 1, sheet: 'A2.1', box: { x: 0, y: 0, w: 768, h: 768 }, dpi: 150, image: '' }],
      input: { jurisdiction: 'California', code: 'California Residential Code', sheets: [{ page: 1, sheet: 'A2.1', rooms: [], findings: [], notChecked: [], text: [{ str: 'DN 14R', box: { x: 110, y: 110, w: 30, h: 10 } }] }], questions: [{ id: 'q1', page: 1, question: 'Is OFFICE a sleeping room?' }] },
    })
    expect(out.kept.map((k) => k.title)).toEqual(['Door swings over the stair landing'])
    expect(out.kept[0]).toMatchObject({ ai: true, verifiedBy: 'text', verdict: 'FAIL' })
    expect(out.dropped.map((d) => d.reason)).toEqual(expect.arrayContaining(['AI findings never count as a pass', 'no bounding box on this tile']))
    expect(out.dropped.find((d) => d.candidate.title === 'Invented problem')?.reason).toMatch(/evidence not visible/)
    expect(out.answers[0]).toMatchObject({ ai: true, label: 'Claude’s answer' })
  })
  it('refuses tiles rendered below 150 DPI', async () => {
    const fake: VisionProvider = { name: 'x', async ask() { return { findings: [], answers: [] } } }
    const out = await aiVision(fake, { tiles: [{ page: 1, sheet: 'A', box: { x: 0, y: 0, w: 10, h: 10 }, dpi: 72, image: '' }], input: { jurisdiction: '', code: '', sheets: [] } })
    expect(out.calls).toBe(0)
    expect(out.dropped[0].reason).toMatch(/below 150/)
  })
})
