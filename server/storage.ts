/* Object storage behind an interface. Local dev writes encrypted blobs to disk; S3-compatible storage plugs in here. */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export type ObjectStore = { put(key: string, data: Buffer): Promise<void>; get(key: string): Promise<Buffer>; del(key: string): Promise<void> }

export function localStore(dir: string): ObjectStore {
  const p = (k: string) => join(dir, 'objects', k.replace(/[^A-Za-z0-9_.-]/g, '_'))
  return {
    async put(k, d) { await mkdir(join(dir, 'objects'), { recursive: true }); await writeFile(p(k), d) },
    get: (k) => readFile(p(k)),
    del: (k) => rm(p(k), { force: true }),
  }
}
