import { describe, expect, it } from 'vitest'
import { coverage, headline, reportVerdict } from '../src/lib/verdict'
import type { Finding } from '../src/lib/types'

const base = { unreadable: false, tooSmall: false, total: 0, open: 0, fixed: 0, dismissed: 0, notChecked: 0 }
const NEVER = /ready to submit|checks passed|every item is cleared|compl(y|ies|iant)|approved|sealed/i

describe('headline', () => {
  it('lists what is open', () => {
    expect(headline({ ...base, total: 7, open: 7 }).title).toBe('7 items to fix before you submit')
    expect(headline({ ...base, total: 1, open: 1 }).title).toBe('1 item to fix before you submit')
  })
  it('all items marked: says they are the drafter’s marks, not re-checked, and counts what wasn’t checked', () => {
    const h = headline({ ...base, total: 7, open: 0, fixed: 5, dismissed: 2, notChecked: 3 })
    expect(h.title).toBe('No open items on our list')
    expect(h.detail).toMatch(/You marked 5 fixed and 2 not an issue/)
    expect(h.detail).toMatch(/upload the revised set/i)
    expect(h.detail).toMatch(/3 checks couldn’t run/)
  })
  it('nothing found: scoped to what was checked, and loud about what wasn’t', () => {
    expect(headline({ ...base, notChecked: 7 }).title).toBe('Nothing flagged in what we could check')
    expect(headline({ ...base, notChecked: 7 }).detail).toMatch(/7 checks couldn’t run/)
    expect(headline({ ...base }).title).toBe('Nothing flagged in what we checked')
  })
  it('never claims the set is ready, passed or compliant, in any state', () => {
    for (const s of [base, { ...base, notChecked: 4 }, { ...base, total: 3, open: 0, fixed: 3 }, { ...base, total: 2, open: 0, dismissed: 2, notChecked: 1 }, { ...base, total: 5, open: 2 }, { ...base, unreadable: true }, { ...base, unreadable: true, tooSmall: true }]) {
      const h = headline(s)
      expect(`${h.title} ${h.detail ?? ''}`).not.toMatch(NEVER)
    }
  })
  it('unreadable sheets keep their messages', () => {
    expect(headline({ ...base, unreadable: true, tooSmall: true }).title).toMatch(/couldn’t read the rooms/)
    expect(headline({ ...base, unreadable: true }).title).toMatch(/couldn’t be read/)
  })
})

describe('coverage', () => {
  const f = (verdict?: 'FAIL' | 'NEEDS_REVIEW', ai = false) => ({ id: 'x', verdict, ai }) as Finding
  it('counts passed, likely flagged, needs review and not checked; AI reads are left out', () => {
    expect(coverage({ passed: 27, findings: [f(), f('FAIL'), f('NEEDS_REVIEW'), f('FAIL', true)], notChecked: 3 })).toEqual({ passed: 27, flagged: 2, review: 1, notChecked: 3, total: 33 })
  })
})

describe('reportVerdict', () => {
  const r = { total: 0, open: 0, critical: 0, fixed: 0, dismissed: 0, passed: 30, sheets: 4 }
  it('open items keep severity', () => {
    expect(reportVerdict({ ...r, total: 5, open: 3, critical: 1 })).toMatchObject({ cls: 'bad', title: '3 items to resolve before submittal' })
    expect(reportVerdict({ ...r, total: 5, open: 1 }).cls).toBe('warn')
  })
  it('all marked: says who marked them and that fixes are not re-checked, never “ready”', () => {
    const v = reportVerdict({ ...r, total: 5, fixed: 4, dismissed: 1 })
    expect(v.title).toBe('No open items on this list')
    expect(v.detail).toContain('4 marked fixed and 1 marked not an issue by the drafter')
    expect(v.detail).toContain('not re-checked')
    expect(`${v.title} ${v.detail}`).not.toMatch(NEVER)
  })
  it('nothing found: scoped to what was checked', () => {
    const v = reportVerdict(r)
    expect(v.title).toBe('Nothing flagged in what was checked')
    expect(`${v.title} ${v.detail}`).not.toMatch(NEVER)
  })
})
