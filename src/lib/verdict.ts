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

export type ReportVerdict = { cls: 'ok' | 'warn' | 'bad'; title: string; detail: string }

/** The exported report's verdict box. Written for a reader who didn't do the marking (owner, reviewer). */
export function reportVerdict(o: { total: number; open: number; critical: number; fixed: number; dismissed: number; passed: number; sheets: number }): ReportVerdict {
  if (o.open)
    return {
      cls: o.critical ? 'bad' : 'warn',
      title: `${n(o.open, 'item')} to resolve before submittal`,
      detail: o.critical ? `${n(o.critical, 'critical item')} would likely stop plan approval.` : 'No critical items; the open items are likely correction comments.',
    }
  if (o.total) {
    const marks = [o.fixed ? `${o.fixed} marked fixed` : '', o.dismissed ? `${o.dismissed} marked not an issue` : ''].filter(Boolean).join(' and ')
    return { cls: 'ok', title: 'No open items on this list', detail: `Of ${n(o.total, 'item')} found, ${marks} by the drafter. Fixes are not re-checked until a revised set is uploaded.` }
  }
  return { cls: 'ok', title: 'Nothing flagged in what was checked', detail: `${n(o.passed, 'check')} on ${n(o.sheets, 'sheet')} found nothing to flag.` }
}
