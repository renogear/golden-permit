/*
  Every check the engine reports, reduced to one line: rule, subject (room or set), verdict, sheet.
  Verdicts: FAIL, PASS, NEEDS_REVIEW, NOT_CHECKED. A rule the engine says nothing about is MISSING.
*/
import type { Run } from './engine'
import { ruleOf } from '../src/rules'

export type Verdict = 'FAIL' | 'PASS' | 'NEEDS_REVIEW' | 'NOT_CHECKED'
export type Outcome = { rule: string; subject: string; verdict: Verdict; sheet: string; detail: string; source: 'deterministic' | 'ai'; cited: boolean }

export function outcomes(run: Run): Outcome[] {
  const out: Outcome[] = []
  const d = run.derived
  for (const s of d.sheets) {
    const sheet = s.sheetNumber ?? `p${s.page}`
    if (!s.readable || s.tooSmall) out.push({ rule: '*', subject: '', verdict: 'NOT_CHECKED', sheet, detail: 'sheet could not be read', source: 'deterministic', cited: true })
    for (const f of s.findings) out.push({ ...ruleOf(f.id), verdict: f.verdict ?? 'FAIL', sheet, detail: `${f.title}${f.measured ? ` (${f.measured})` : ''}`, source: f.ai ? 'ai' : 'deterministic', cited: !!f.rule })
    for (const p of s.passed) out.push({ ...ruleOf(p.id), verdict: 'PASS', sheet, detail: `${p.title}: ${p.detail}`, source: 'deterministic', cited: !!p.rule })
    for (const n of s.notChecked ?? []) out.push({ ...ruleOf(n.id), verdict: 'NOT_CHECKED', sheet, detail: `${n.title}: ${n.reason}`, source: 'deterministic', cited: !!n.rule })
  }
  for (const f of d.setFindings) out.push({ ...ruleOf(f.id), verdict: f.verdict ?? 'FAIL', sheet: 'set', detail: f.title, source: 'deterministic', cited: !!f.rule })
  for (const p of d.setPassed) out.push({ ...ruleOf(p.id), verdict: 'PASS', sheet: p.sheets?.join(',') ?? 'set', detail: `${p.title}: ${p.detail}`, source: 'deterministic', cited: !!p.rule })
  for (const n of d.setNotChecked ?? []) out.push({ ...ruleOf(n.id), verdict: 'NOT_CHECKED', sheet: 'set', detail: `${n.title}: ${n.reason}`, source: 'deterministic', cited: !!n.rule })
  return out
}

export type Labeling = { checkedAgainst: string; guard: boolean }
export function labeling(run: Run): Labeling {
  const g = run.derived.guard
  return { checkedAgainst: g ? g.message : 'California codes', guard: !!g }
}
