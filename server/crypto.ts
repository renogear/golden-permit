/*
  Envelope encryption: each org has its own data key, stored only wrapped (AES-256-GCM) by the master key.
  Files are encrypted with the org key before they reach storage. Signed URLs are HMAC-SHA256 with an expiry.
*/
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export function seal(key: Buffer, data: Buffer): Buffer {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(data), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body])
}
export function open(key: Buffer, blob: Buffer): Buffer {
  const d = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12))
  d.setAuthTag(blob.subarray(12, 28))
  return Buffer.concat([d.update(blob.subarray(28)), d.final()])
}
export const newOrgKey = () => randomBytes(32)
export const wrapKey = (master: Buffer, k: Buffer) => seal(master, k).toString('base64')
export const unwrapKey = (master: Buffer, w: string) => open(master, Buffer.from(w, 'base64'))

export const token = (n = 32) => randomBytes(n).toString('base64url')
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

/* Signed download URL: /api/files/<id>?exp=<unix>&sig=<hmac(id.exp.org)> */
export function signUrl(master: Buffer, id: string, org: string, ttlSec = 300, now = Date.now()) {
  const exp = Math.floor(now / 1000) + ttlSec
  const sig = createHmac('sha256', master).update(`${id}.${exp}.${org}`).digest('base64url')
  return `/api/files/${encodeURIComponent(id)}?exp=${exp}&sig=${sig}`
}
export function checkSig(master: Buffer, id: string, org: string, exp: string, sig: string, now = Date.now()) {
  if (!/^\d+$/.test(exp) || Number(exp) * 1000 < now) return false
  const want = createHmac('sha256', master).update(`${id}.${exp}.${org}`).digest()
  const got = Buffer.from(sig, 'base64url')
  return got.length === want.length && timingSafeEqual(got, want)
}
