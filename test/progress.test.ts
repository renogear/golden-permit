import { describe, expect, it } from 'vitest'
import { DISMISS_REASONS, hasReason, progress, reasonNote } from '../src/lib/progress'
import type { Finding, Status } from '../src/lib/types'

const f = (id: string) => ({ id }) as Finding
const all = ['a', 'b', 'c', 'd', 'e'].map(f)

describe('progress', () => {
  it('keeps fixed and not-an-issue apart; neither counts as open', () => {
    const s: Record<string, Status> = { a: 'fixed', b: 'fixed', c: 'dismissed', d: 'open' }
    expect(progress(all, s)).toEqual({ total: 5, open: 2, fixed: 2, dismissed: 1 })
  })
  it('no statuses: everything open', () => {
    expect(progress(all, {})).toEqual({ total: 5, open: 5, fixed: 0, dismissed: 0 })
  })
  it('ignores statuses for findings that are no longer in the set', () => {
    expect(progress(all, { zz: 'fixed' })).toMatchObject({ fixed: 0, open: 5 })
  })
})

describe('not-an-issue reasons', () => {
  it('offers a short fixed list, each saved as a plain note', () => {
    expect(DISMISS_REASONS.length).toBeGreaterThanOrEqual(3)
    expect(DISMISS_REASONS.length).toBeLessThanOrEqual(5)
    for (const r of DISMISS_REASONS) expect(reasonNote(r)).toBe(`Not an issue: ${r}`)
  })
  it('includes a misread reason, so wrong findings can be counted', () => {
    expect(DISMISS_REASONS.some((r) => /misread|read wrong|wrong/i.test(r))).toBe(true)
  })
  it('knows when a reason was already given', () => {
    expect(hasReason([])).toBe(false)
    expect(hasReason([{ text: 'Swap to a casement', at: 1 }])).toBe(false)
    expect(hasReason([{ text: reasonNote(DISMISS_REASONS[0]), at: 1 }])).toBe(true)
  })
})
