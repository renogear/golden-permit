/*
  Every check the engine reports, reduced to one line: rule, subject (room or set), verdict, sheet.
  Verdicts: FAIL, PASS, NEEDS_REVIEW, NOT_CHECKED. A rule the engine says nothing about is MISSING.
*/
import type { Run } from './engine'

export type Verdict = 'FAIL' | 'PASS' | 'NEEDS_REVIEW' | 'NOT_CHECKED'
export type Outcome = { rule: string; subject: string; verdict: Verdict; sheet: string; detail: string; source: 'deterministic' | 'ai' }

/* finding/pass id suffix -> rule and subject */
const RULES: [RegExp, string][] = [
  [/^r304-1-(.+)$/, 'room-area'], [/^r304-2-(.+)$/, 'room-width'], [/^r305-missing$/, 'ceiling-noted'], [/^r305$/, 'ceiling-noted'],
  [/^r305-(.+)$/, 'ceiling-height'], [/^r310$/, 'egress-identified'], [/^r310-2-(.+)$/, 'egress-size'], [/^r314$/, 'smoke-alarms'], [/^r315$/, 'co-alarms'],
  [/^r311-2$/, 'egress-door'], [/^r311-6-(.+)$/, 'hall-width'], [/^r311-7$/, 'stairs'], [/^r303-3$/, 'bath-exhaust'], [/^r302-6$/, 'garage-separation'],
  [/^cpc-507-2$/, 'water-heater'], [/^win$/, 'window-schedule'], [/^door$/, 'door-schedule'], [/^scale$/, 'scale'], [/^titleblock$/, 'titleblock'],
  [/^code-edition$/, 'code-edition'], [/^r408-vents$/, 'crawlspace-vents'], [/^150o-rate$/, 'ventilation-rate'], [/^setback-(.+)$/, 'setback'],
  [/^dimstring-/, 'dimension-string'], [/^sched-(.+)$/, 'schedule-row'],
]
export function ruleOf(id: string): { rule: string; subject: string } {
  const suf = id.replace(/^p\d+-/, '').replace(/^set-/, 'set-')
  for (const [re, rule] of RULES) {
    const m = suf.match(re)
    if (m) return { rule, subject: m[1] ?? '' }
  }
  return { rule: suf, subject: '' }
}

type WithResults = { results?: { rule: string; subject?: string; verdict: Verdict; detail?: string; ai?: boolean }[] }

export function outcomes(run: Run): Outcome[] {
  const out: Outcome[] = []
  for (const s of run.derived.sheets) {
    const sheet = s.sheetNumber ?? `p${s.page}`
    // Verdict model (Phase 2 on): the engine reports every check with a verdict
    const r = (s as WithResults).results
    if (r) {
      for (const x of r) out.push({ rule: x.rule, subject: x.subject ?? '', verdict: x.verdict, sheet, detail: x.detail ?? '', source: x.ai ? 'ai' : 'deterministic' })
      continue
    }
    if (!s.readable || s.tooSmall) out.push({ rule: '*', subject: '', verdict: 'NOT_CHECKED', sheet, detail: 'sheet could not be read', source: 'deterministic' })
    for (const f of s.findings) out.push({ ...ruleOf(f.id), verdict: 'FAIL', sheet, detail: `${f.title}${f.measured ? ` (${f.measured})` : ''}`, source: f.ai ? 'ai' : 'deterministic' })
    for (const p of s.passed) out.push({ ...ruleOf(p.id), verdict: 'PASS', sheet, detail: `${p.title}: ${p.detail}`, source: 'deterministic' })
  }
  const setR = (run.derived as WithResults).results
  if (setR) for (const x of setR) out.push({ rule: x.rule, subject: x.subject ?? '', verdict: x.verdict, sheet: 'set', detail: x.detail ?? '', source: x.ai ? 'ai' : 'deterministic' })
  for (const f of run.derived.setFindings) out.push({ ...ruleOf(f.id), verdict: 'FAIL', sheet: 'set', detail: f.title, source: 'deterministic' })
  for (const p of run.derived.setPassed) out.push({ ...ruleOf(p.id), verdict: 'PASS', sheet: 'set', detail: `${p.title}: ${p.detail}`, source: 'deterministic' })
  return out
}

/* What the plan set is labeled as checked against (the footnote's claim), for the jurisdiction guard */
export type Labeling = { checkedAgainst: string; guard: boolean }
export function labeling(run: Run): Labeling {
  const g = (run.derived as { guard?: { message: string } }).guard
  return { checkedAgainst: g ? g.message : `California codes`, guard: !!g }
}
