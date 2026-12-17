/*
  Round-over-round comparison: what a revised plan set cleared, what's still flagged, what's new.

  An earlier item counts as CLEARED only if the revision re-checked it: its sheet is in the new upload and was read,
  the check didn't come back "not checked" there, and (for a room item) the room is still labeled. Anything else is
  NOT RE-CHECKED, with the reason. An item missing from the new results is never cleared just because it's missing.
  Set-level items need the whole set: if any sheet from the earlier round is missing, they aren't re-checked.
*/
import { ruleOf } from '../rules'
import type { Finding, NotChecked, Severity, SheetResult } from './types'

/** [title, severity, sheets the item was on ('set' for set-level items)]. Rounds saved before Dec 2026 have no sheets. */
export type PriorItem = [string, Severity, string[]?]
/** sheets: the readable sheets of that round (absent on rounds saved before Dec 2026) */
export type Prior = { n: number; items: Record<string, PriorItem>; sheets?: string[] }
export type Carried = { key: string; title: string; severity: Severity; sheets: string[]; reason?: string }
export type RoundCompare = { cleared: Carried[]; notRechecked: Carried[]; still: Finding[]; fresh: Finding[]; missingSheets: string[]; legacy: boolean }

export const itemKey = (f: Pick<Finding, 'id'>) => f.id.replace(/^p\d+-/, '')
export const sheetLabel = (s: Pick<SheetResult, 'sheetNumber' | 'page'>) => s.sheetNumber ?? `page ${s.page}`
const isSet = (key: string) => key.startsWith('set-')

export function priorItems(findings: Finding[], sheets: SheetResult[]): Record<string, PriorItem> {
  const items: Record<string, PriorItem> = {}
  for (const f of findings) {
    if (f.ai) continue
    const k = itemKey(f)
    const s = isSet(k) ? 'set' : (() => { const sh = sheets.find((x) => x.page === f.page); return sh ? sheetLabel(sh) : `page ${f.page}` })()
    const was = items[k]
    items[k] = [f.title, f.severity, was?.[2] ? [...new Set([...was[2], s])] : [s]]
  }
  return items
}

export const readableSheets = (sheets: SheetResult[]) => sheets.filter((s) => s.readable && !s.tooSmall).map(sheetLabel)

export function priorOf(n: number, findings: Finding[], sheets: SheetResult[]): Prior {
  return { n, items: priorItems(findings, sheets), sheets: readableSheets(sheets) }
}

const sameRule = (key: string) => {
  const { rule, subject } = ruleOf(key)
  return (n: NotChecked) => { const r = ruleOf(n.id); return r.rule === rule && (!subject || !r.subject || r.subject.toLowerCase() === subject.toLowerCase()) }
}
const hasRoom = (s: SheetResult, name: string) => s.rooms.some((r) => r.name.toLowerCase() === name.toLowerCase())
/** room rules carry the room as their subject ("r304-1-Bedroom 2"); set-contents carries a sheet kind, not a room */
const roomOf = (key: string) => (isSet(key) ? '' : ruleOf(key).subject)

/** Why this item on this sheet wasn't re-checked, or null if it was. */
function whyNotOnSheet(key: string, label: string, now: SheetResult[]): string | null {
  const s = now.find((x) => sheetLabel(x) === label)
  if (!s) return `${label} isn’t in this upload`
  if (!s.readable || s.tooSmall) return `${label} couldn’t be read`
  const nc = (s.notChecked ?? []).find(sameRule(key))
  if (nc) return `Couldn’t be checked on ${label}: ${nc.reason}`
  const room = roomOf(key)
  if (room && !hasRoom(s, room)) return `${room} isn’t labeled on ${label} any more, so it couldn’t be checked`
  return null
}

function whyNotSet(key: string, prior: Prior, missing: string[], now: SheetResult[], setNotChecked: NotChecked[]): string | null {
  if (missing.length) return `Needs the whole set: ${missing.join(', ')} ${missing.length > 1 ? 'aren’t' : 'isn’t'} in this upload`
  if (!prior.sheets && readableSheets(now).length < 2) return 'Needs the whole set: only one readable sheet in this upload'
  // a set check that couldn't run covers the whole rule ("set-contents-all" covers "set-contents-section")
  const rule = ruleOf(key).rule
  const nc = setNotChecked.find((n) => ruleOf(n.id).rule === rule)
  return nc ? `Couldn’t be checked on this upload: ${nc.reason}` : null
}

/** Rounds saved before sheet tracking: judge the item across every readable sheet of the new upload. */
function whyNotLegacy(key: string, now: SheetResult[]): string | null {
  const read = now.filter((s) => s.readable && !s.tooSmall)
  if (!read.length) return 'No sheet in this upload could be read'
  const nc = read.flatMap((s) => (s.notChecked ?? []).map((n) => ({ s, n }))).find(({ n }) => sameRule(key)(n))
  if (nc) return `Couldn’t be checked on ${sheetLabel(nc.s)}: ${nc.n.reason}`
  const room = roomOf(key)
  if (room && !read.some((s) => hasRoom(s, room))) return `${room} isn’t labeled in this upload, so it couldn’t be checked`
  return null
}

export function compareRounds(prior: Prior, now: { findings: Finding[]; sheets: SheetResult[]; setNotChecked?: NotChecked[] }): RoundCompare {
  const current = now.findings.filter((f) => !f.ai)
  const nowKeys = new Set(current.map(itemKey))
  const nowLabels = new Set(now.sheets.map(sheetLabel))
  const missingSheets = (prior.sheets ?? []).filter((l) => !nowLabels.has(l))
  const cleared: Carried[] = []
  const notRechecked: Carried[] = []
  let legacy = !prior.sheets
  for (const [key, [title, severity, sheets]] of Object.entries(prior.items)) {
    if (nowKeys.has(key)) continue
    let reason: string | null
    if (isSet(key)) reason = whyNotSet(key, prior, missingSheets, now.sheets, now.setNotChecked ?? [])
    else if (sheets?.length) reason = sheets.map((l) => whyNotOnSheet(key, l, now.sheets)).find((r) => r) ?? null
    else { legacy = true; reason = whyNotLegacy(key, now.sheets) }
    const item = { key, title, severity, sheets: sheets ?? [] }
    if (reason) notRechecked.push({ ...item, reason })
    else cleared.push(item)
  }
  return {
    cleared, notRechecked, missingSheets, legacy,
    still: current.filter((f) => prior.items[itemKey(f)]),
    fresh: current.filter((f) => !prior.items[itemKey(f)]),
  }
}
