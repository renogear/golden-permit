/*
  Scores the engine against fixtures with known planted violations.
  A planted violation must come back FAIL, NEEDS_REVIEW or NOT_CHECKED. PASS or no verdict is a silent miss.
*/
import type { Outcome, Verdict } from './outcomes'

export type Violation = { id: string; rule: string; subject?: string; accept?: Verdict[]; why?: string }
export type Expect = {
  name: string; file: string; about?: string; juris?: string; kind?: string; expect_guard?: boolean; expect_pack?: string
  violations: Violation[]
  controls?: { rule: string; subject?: string; never: Verdict[]; why?: string }[]
  pass_only_if?: { rule: string; sheet?: string; detail: string; why?: string }[]
  max_count?: Record<string, number>
  never_on_sheet?: { rule: string; sheet: string; why?: string }[]
}
export type ViolationResult = { id: string; rule: string; subject: string; verdict: Verdict | 'MISSING'; ok: boolean; detail: string }
export type FixtureScore = {
  name: string; violations: ViolationResult[]; silentMisses: number; falsePositives: string[]; guardOk: boolean | null
  countProblems: string[]; roomsFound: number
}

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const BAD: Verdict[] = ['FAIL', 'NEEDS_REVIEW', 'NOT_CHECKED']
const rank: Record<string, number> = { FAIL: 0, NEEDS_REVIEW: 1, NOT_CHECKED: 2, PASS: 3, MISSING: 4 }

function matches(o: Outcome, rule: string, subject?: string) {
  if (o.rule === '*') return true // whole sheet not checked
  if (o.rule !== rule) return false
  if (!subject) return true
  const a = norm(o.subject), b = norm(subject)
  return !!a && (a === b || a.includes(b) || b.includes(a))
}

export function score(e: Expect, outs: Outcome[], guard: boolean, roomsFound: number, pack?: string): FixtureScore {
  const violations = e.violations.map((v) => {
    const hits = outs.filter((o) => matches(o, v.rule, v.subject))
    const accept = v.accept ?? BAD
    const best = hits.sort((a, b) => rank[a.verdict] - rank[b.verdict])[0]
    const verdict = best?.verdict ?? 'MISSING'
    return { id: v.id, rule: v.rule, subject: v.subject ?? '', verdict, ok: accept.includes(verdict as Verdict), detail: best?.detail ?? '' }
  })
  const falsePositives: string[] = []
  for (const c of e.controls ?? []) for (const o of outs) if (o.rule === c.rule && (!c.subject || norm(o.subject) === norm(c.subject)) && c.never.includes(o.verdict)) falsePositives.push(`${c.rule}${c.subject ? ' ' + c.subject : ''}: ${o.verdict} (${o.detail})`)
  const countProblems: string[] = []
  for (const p of e.pass_only_if ?? [])
    for (const o of outs) if (o.rule === p.rule && o.verdict === 'PASS' && (!p.sheet || o.sheet === p.sheet) && !new RegExp(p.detail).test(o.detail)) countProblems.push(`${p.rule} passed on ${o.sheet} without ${p.detail}: "${o.detail}"`)
  for (const [rule, n] of Object.entries(e.max_count ?? {})) {
    const c = outs.filter((o) => o.rule === rule && o.verdict === 'PASS').length
    if (c > n) countProblems.push(`${rule} counted ${c}× (max ${n})`)
  }
  if (e.expect_pack && pack !== e.expect_pack) countProblems.push(`rule pack ${pack ?? 'none'} (expected ${e.expect_pack})`)
  for (const r of e.never_on_sheet ?? []) for (const o of outs) if (o.rule === r.rule && o.sheet === r.sheet) countProblems.push(`${r.rule} reported on ${r.sheet}`)
  return {
    name: e.name, violations, silentMisses: violations.filter((v) => v.verdict === 'PASS' || v.verdict === 'MISSING').length,
    falsePositives, guardOk: e.expect_guard === undefined ? (guard ? false : null) : guard === e.expect_guard, countProblems, roomsFound,
  }
}
