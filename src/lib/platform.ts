import { backendAssets, backendDb, backendOn, backendUser, me } from './backend'
/* Access to the artifact platform (database, people, file storage, Claude).
   Every capability may be missing: locally, signed out, or not granted. Callers get null and degrade. */
type Claude = { use: (name: string) => Promise<unknown> }

const cache = new Map<string, Promise<unknown>>()

function host(): Promise<Claude | null> {
  return new Promise((resolve) => {
    let tries = 0
    const look = () => {
      const c = (window as unknown as { claude?: Claude }).claude
      if (c?.use) return resolve(c)
      if (++tries > 10) return resolve(null)
      window.setTimeout(look, 100)
    }
    look()
  })
}

export function use<T>(name: string): Promise<T | null> {
  // With the Golden Permit backend configured, data, people and files go there instead of the artifact runtime
  if (backendOn()) {
    if (name === 'db') return me().then((m) => (m ? (backendDb as T) : null))
    if (name === 'user') return me().then((m) => (m ? (backendUser as T) : null))
    if (name === 'assets') return me().then((m) => (m && m.role !== 'viewer' ? (backendAssets as T) : null))
    return Promise.resolve(null) // AI goes through the server's /api/ai/vision (see vision.ts)
  }
  if (!cache.has(name)) {
    cache.set(
      name,
      host().then((c) => (c ? c.use(name).catch(() => null) : null)),
    )
  }
  return cache.get(name) as Promise<T | null>
}

/* Minimal types for what this app uses */
export type DocSnap = { id: string; exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean } }
export type QuerySnap = { docs: DocSnap[]; metadata: { fromCache: boolean } }
export type DocRef = {
  id: string
  path: string
  get(): Promise<DocSnap>
  set(d: Record<string, unknown>): Promise<void>
  update(d: Record<string, unknown>): Promise<void>
  delete(): Promise<void>
  onSnapshot(n: (s: DocSnap) => void, e?: (err: { code: string }) => void): () => void
}
export type Query = {
  orderBy(f: string, dir?: 'asc' | 'desc'): Query
  limit(n: number): Query
  onSnapshot(n: (s: QuerySnap) => void, e?: (err: { code: string }) => void): () => void
}
export type Coll = Query & { doc(id?: string): DocRef }
export type DB = { doc(p: string): DocRef; collection(p: string): Coll }
export type User = {
  id(): Promise<string | null>
  me(): Promise<{ id?: string; name?: string; avatar?: string; guest?: boolean }>
  search?(q: string): Promise<{ id: string; name: string; avatar?: string }[]>
  profiles(ids: string[]): Promise<Record<string, { name: string }>>
  can(name: string): Promise<boolean | null>
  canEdit(): Promise<boolean>
}
export type Assets = { upload(b: Blob): Promise<{ id: string; url: string }> }
export type Sample = ((input: string, opts?: Record<string, unknown>) => Promise<{ text: string }>) & {
  json: (input: string, opts?: Record<string, unknown>) => Promise<unknown>
  limits: () => Promise<{ images?: boolean }>
}
