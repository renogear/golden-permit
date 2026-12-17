import { backendAssets, backendOn } from './backend'
import { use, type Assets, type DB, type DocRef, type User } from './platform'
import { priorItems, readableSheets, type PriorItem } from './rounds'
import type { Finding, Note, ProjectInfo, ProjectKind, SheetResult, Status } from './types'

/*
  Saved reviews.
  Team reviews live at reviews/<id> and are visible to everyone the app is shared with.
  Private reviews live at data/users/<uid>/<id>, which only that person can read.
  The plan file itself is kept in the app's file storage and re-read when a review is reopened.
*/

export type Scope = 'team' | 'private'

export type Round = {
  n: number
  at: number
  fileName: string
  fileKind: 'pdf' | 'image'
  /** legacy: unencrypted single file */
  assetId?: string
  /** encrypted file, stored in pieces */
  file?: StoredFile
  /** finding key -> [title, severity, sheets it was on] (sheets: rounds saved from Dec 17, 2026) */
  items: Record<string, PriorItem>
  /** the readable sheets of this round (from Dec 17, 2026), so the next round knows what it re-checked */
  sheets?: string[]
  open: number
}

export type SavedDoc = {
  name: string
  jurisdiction: string
  projectKind: ProjectKind
  createdAt: number
  updatedAt: number
  createdBy?: string
  scope: Scope
  statuses: Record<string, Status>
  comments: string
  /** designer's responses to the city comments, keyed by comment text */
  responses?: Record<string, { text?: string; sheets?: string }>
  ai?: Record<string, Finding[]>
  /** keyed by finding key, so they carry across rounds */
  notes?: Record<string, Note[]>
  assignees?: Record<string, string>
  project?: ProjectInfo
  rounds: Round[]
  /** open items in the latest round, kept for the list view */
  open?: number
  total?: number
  /** open items by severity, for lists and the dashboard */
  counts?: { critical: number; major: number; minor: number }
}

export type SavedRef = { id: string; scope: Scope; path: string }
export type SavedItem = { ref: SavedRef; doc: SavedDoc }

/** Stable across rounds and page reordering */
export const findingKey = (f: Pick<Finding, 'id'>) => f.id.replace(/^p\d+-/, '')

export type Ctx = { db: DB; uid: string | null; user: User | null; assets: Assets | null }

let ctxP: Promise<Ctx | null> | null = null
export function platform(): Promise<Ctx | null> {
  if (!ctxP) {
    ctxP = (async () => {
      const db = await use<DB>('db')
      if (!db) return null
      const user = await use<User>('user')
      const uid = user ? await user.id().catch(() => null) : null
      const assets = await use<Assets>('assets')
      return { db, uid, user, assets }
    })()
  }
  return ctxP
}

const pathFor = (scope: Scope, id: string, uid: string | null) => (scope === 'team' ? `reviews/${id}` : `data/users/${uid}/${id}`)

function asDoc(d: Record<string, unknown> | undefined): SavedDoc | null {
  if (!d || typeof d.name !== 'string' || !Array.isArray(d.rounds)) return null
  return d as unknown as SavedDoc
}

export type ListState = 'loading' | 'ready' | 'slow' | 'off'

/** Subscribe to the viewer's private reviews and the team's shared ones. */
export function subscribeReviews(cb: (items: SavedItem[], state: ListState) => void): () => void {
  let stop = false
  const unsubs: (() => void)[] = []
  let team: SavedItem[] = []
  let mine: SavedItem[] = []
  let got = 0
  let needed = 1
  const emit = () => {
    if (stop) return
    const all = [...team, ...mine].sort((a, b) => b.doc.updatedAt - a.doc.updatedAt)
    cb(all, got >= needed ? 'ready' : 'loading')
  }
  const timer = window.setTimeout(() => {
    if (!stop && got < needed) cb([...team, ...mine], 'slow')
  }, 10000)
  platform().then((ctx) => {
    if (stop) return
    if (!ctx) {
      window.clearTimeout(timer)
      cb([], 'off')
      return
    }
    const seen = new Set<string>()
    const settle = (key: string) => {
      if (seen.has(key)) return
      seen.add(key)
      got++
      if (got >= needed) window.clearTimeout(timer)
    }
    if (ctx.uid) needed = 2
    unsubs.push(
      ctx.db
        .collection('reviews')
        .orderBy('updatedAt', 'desc')
        .limit(60)
        .onSnapshot(
          (s) => {
            team = s.docs.flatMap((d) => {
              const doc = asDoc(d.data())
              return doc ? [{ ref: { id: d.id, scope: 'team' as const, path: `reviews/${d.id}` }, doc }] : []
            })
            if (!s.metadata.fromCache) settle('team')
            emit()
          },
          () => {
            settle('team')
            emit()
          },
        ),
    )
    if (ctx.uid) {
      unsubs.push(
        ctx.db
          .collection(`data/users/${ctx.uid}`)
          .onSnapshot(
            (s) => {
              mine = s.docs.flatMap((d) => {
                if (!d.id.startsWith('rev-')) return []
                const doc = asDoc(d.data())
                return doc ? [{ ref: { id: d.id, scope: 'private' as const, path: `data/users/${ctx.uid}/${d.id}` }, doc }] : []
              })
              if (!s.metadata.fromCache) settle('mine')
              emit()
            },
            () => {
              settle('mine')
              emit()
            },
          ),
      )
    }
  })
  return () => {
    stop = true
    window.clearTimeout(timer)
    unsubs.forEach((u) => u())
  }
}

/*
  Plan files are encrypted in the browser (AES-GCM, a fresh key per file) before they are stored.
  The key lives only in the review document, so the stored file is unreadable to anyone who
  can't open the review: a private review's file stays private. Files are stored in pieces
  so a plan set up to the app's 40 MB limit fits under the 20 MB per-file cap.
*/
export type StoredFile = { key: string; type: string; size: number; parts: { id: string; iv: string }[] }

const CHUNK = 12 * 1024 * 1024

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const unb64 = (s: string) => {
  const bin = atob(s.trim())
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export async function storeFile(file: Blob): Promise<StoredFile | undefined> {
  const ctx = await platform()
  if (!ctx?.assets || !crypto?.subtle) return undefined
  try {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
    const raw = await crypto.subtle.exportKey('raw', key)
    const parts: StoredFile['parts'] = []
    for (let off = 0; off < file.size || off === 0; off += CHUNK) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const plain = await file.slice(off, off + CHUNK).arrayBuffer()
      const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain)
      const a = await ctx.assets.upload(new Blob([b64(sealed)], { type: 'text/plain' }))
      parts.push({ id: a.id, iv: b64(iv) })
      if (file.size === 0) break
    }
    return { key: b64(raw), type: file.type || 'application/octet-stream', size: file.size, parts }
  } catch {
    return undefined
  }
}

export async function fetchFile(round: Pick<Round, 'assetId' | 'file'>): Promise<Blob> {
  const fail = () => new Error('The stored plan file could not be opened.')
  if (round.file) {
    const f = round.file
    const key = await crypto.subtle.importKey('raw', unb64(f.key), 'AES-GCM', false, ['decrypt'])
    const pieces: ArrayBuffer[] = []
    for (const p of f.parts) {
      const res = backendOn() ? await backendAssets.fetch(p.id) : await fetch(`/_blob/${p.id}`)
      if (!res.ok) throw fail()
      const sealed = unb64(await res.text())
      pieces.push(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(p.iv) }, key, sealed).catch(() => Promise.reject(fail())))
    }
    return new Blob(pieces, { type: f.type })
  }
  if (!round.assetId) throw new Error('The plan file for this review wasn’t stored. Upload it again to reopen it.')
  const res = backendOn() ? await backendAssets.fetch(round.assetId) : await fetch(`/_blob/${round.assetId}`)
  if (!res.ok) throw fail()
  return res.blob()
}

export async function createReview(doc: Omit<SavedDoc, 'createdBy' | 'updatedAt'>): Promise<SavedRef | null> {
  const ctx = await platform()
  if (!ctx) return null
  const scope: Scope = doc.scope === 'private' && !ctx.uid ? 'team' : doc.scope
  const id = `rev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  const path = pathFor(scope, id, ctx.uid)
  const body: SavedDoc = { ...doc, scope, createdBy: ctx.uid ?? undefined, updatedAt: Date.now() }
  await ctx.db.doc(path).set(clean(body))
  return { id, scope, path }
}

/* One write at a time per document; bursts are merged into the next write. */
const queues = new Map<string, { running: boolean; pending: Record<string, unknown> | null; waiters: (() => void)[] }>()

export async function patchReview(ref: SavedRef, patch: Partial<SavedDoc>): Promise<void> {
  const ctx = await platform()
  if (!ctx) return
  let q = queues.get(ref.path)
  if (!q) queues.set(ref.path, (q = { running: false, pending: null, waiters: [] }))
  // Maps (statuses, ai) replace wholesale: update() merges nested objects, so a reopened item would linger
  q.pending = { ...(q.pending ?? {}), ...patch, updatedAt: Date.now() }
  const done = new Promise<void>((r) => q!.waiters.push(r))
  if (!q.running) void drain(ctx.db.doc(ref.path), q)
  return done
}

async function drain(ref: DocRef, q: { running: boolean; pending: Record<string, unknown> | null; waiters: (() => void)[] }) {
  q.running = true
  while (q.pending) {
    const body = q.pending
    const waiters = q.waiters
    q.pending = null
    q.waiters = []
    try {
      const snap = await ref.get()
      const cur = snap.exists ? (snap.data() ?? {}) : {}
      await ref.set(clean({ ...cur, ...body }))
    } catch {
      /* surfaced by the caller's state on the next snapshot; keep the queue moving */
    }
    waiters.forEach((w) => w())
  }
  q.running = false
}

export async function moveReview(ref: SavedRef, doc: SavedDoc, scope: Scope): Promise<SavedRef> {
  const ctx = await platform()
  if (!ctx) throw new Error('Saving isn’t available here.')
  if (scope === 'private' && !ctx.uid) throw new Error('Sign in to keep a private copy.')
  const path = pathFor(scope, ref.id, ctx.uid)
  const cur = (await ctx.db.doc(ref.path).get()).data() ?? {}
  await ctx.db.doc(path).set(clean({ ...cur, ...doc, createdBy: (cur.createdBy as string | undefined) ?? ctx.uid ?? undefined, scope, updatedAt: Date.now() }))
  await ctx.db.doc(ref.path).delete()
  return { id: ref.id, scope, path }
}

export async function deleteReview(ref: SavedRef): Promise<void> {
  const ctx = await platform()
  if (!ctx) return
  await ctx.db.doc(ref.path).delete()
}

/** JSON-safe copy: drops undefined values the store would reject */
function clean<T>(v: T): Record<string, unknown> {
  return JSON.parse(JSON.stringify(v)) as Record<string, unknown>
}

export function roundOf(findings: Finding[], statuses: Record<string, Status>, base: Omit<Round, 'items' | 'open' | 'sheets'>, sheets: SheetResult[]): Round {
  const open = findings.filter((f) => !f.ai && (statuses[f.id] ?? 'open') === 'open').length
  return { ...base, items: priorItems(findings, sheets), sheets: readableSheets(sheets), open }
}

/* Per-person settings, private to each viewer */
export type Settings = { firm?: string; license?: string; phone?: string; defaultJurisdiction?: string; defaultKind?: ProjectKind }

export async function loadSettings(): Promise<Settings> {
  const ctx = await platform()
  if (!ctx?.uid) {
    try {
      return JSON.parse(localStorage.getItem('gp:settings') || '{}') as Settings
    } catch {
      return {}
    }
  }
  const snap = await ctx.db.doc(`data/users/${ctx.uid}/settings`).get().catch(() => null)
  return ((snap?.exists && snap.data()) || {}) as Settings
}

export async function saveSettings(s: Settings): Promise<void> {
  const ctx = await platform()
  try {
    localStorage.setItem('gp:settings', JSON.stringify(s))
  } catch {
    /* storage unavailable */
  }
  if (ctx?.uid) await ctx.db.doc(`data/users/${ctx.uid}/settings`).set(clean(s))
}
