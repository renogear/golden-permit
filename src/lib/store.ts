import { use, type Assets, type DB, type DocRef, type User } from './platform'
import type { Finding, ProjectKind, Severity, Status } from './types'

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
  assetId?: string
  /** finding key -> [title, severity] */
  items: Record<string, [string, Severity]>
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
  ai?: Record<string, Finding[]>
  rounds: Round[]
  /** open items in the latest round, kept for the list view */
  open?: number
  total?: number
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

/** Store a plan file. Null when file storage isn't available to this viewer or the file is too large. */
export async function storeFile(file: Blob): Promise<string | undefined> {
  const ctx = await platform()
  if (!ctx?.assets || file.size > 20 * 1024 * 1024) return undefined
  try {
    const a = await ctx.assets.upload(file)
    return a.id
  } catch {
    return undefined
  }
}

export async function fetchFile(assetId: string): Promise<Blob> {
  const res = await fetch(`/_blob/${assetId}`)
  if (!res.ok) throw new Error('The stored plan file could not be opened.')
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

export function roundOf(findings: Finding[], statuses: Record<string, Status>, base: Omit<Round, 'items' | 'open'>): Round {
  const items: Record<string, [string, Severity]> = {}
  for (const f of findings) if (!f.ai) items[findingKey(f)] = [f.title, f.severity]
  const open = findings.filter((f) => !f.ai && (statuses[f.id] ?? 'open') === 'open').length
  return { ...base, items, open }
}
