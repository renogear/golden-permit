/*
  The review's headline and coverage. Never says the set is ready, passed or compliant: "no open items" means the
  drafter marked them (not re-checked), and anything that couldn't be checked is counted, not hidden.
*/
import type { Finding } from './types'

export type HeadlineIn = { unreadable: boolean; tooSmall: boolean; total: number; open: number; fixed: number; dismissed: number; notChecked: number }
export type Headline = { title: string; detail?: string }

const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`
const notRun = (k: number) => (k ? ` ${n(k, 'check')} couldn’t run; a plan reviewer can still flag ${k === 1 ? 'it' : 'those'}, so look at Not checked before you submit.` : '')

export function headline(o: HeadlineIn): Headline {
  if (o.unreadable) return { title: o.tooSmall ? 'We couldn’t read the rooms on this image' : 'This sheet couldn’t be read yet' }
  if (o.open) return { title: `${n(o.open, 'item')} to fix before you submit` }
  if (o.total) {
    const marks = [o.fixed ? `${o.fixed} fixed` : '', o.dismissed ? `${o.dismissed} not an issue` : ''].filter(Boolean).join(' and ')
    return { title: 'No open items on our list', detail: `You marked ${marks}. Fixes aren’t re-checked until you upload the revised set.${notRun(o.notChecked)}` }
  }
  return o.notChecked
    ? { title: 'Nothing flagged in what we could check', detail: notRun(o.notChecked).trim() }
    : { title: 'Nothing flagged in what we checked', detail: 'A plan reviewer can still flag items we don’t check yet.' }
}

export type Coverage = { passed: number; flagged: number; review: number; notChecked: number; total: number }

/** What the engine did with every check: passed, likely flagged, needs review, couldn't check. AI reads are separate. */
export function coverage(x: { passed: number; findings: Finding[]; notChecked: number }): Coverage {
  const det = x.findings.filter((f) => !f.ai)
  const review = det.filter((f) => f.verdict === 'NEEDS_REVIEW').length
  const flagged = det.length - review
  return { passed: x.passed, flagged, review, notChecked: x.notChecked, total: x.passed + flagged + review + x.notChecked }
}
