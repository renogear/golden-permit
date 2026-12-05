/* Jurisdiction guard: plans written for one state, checked for a permit office in another, must be flagged. */
import { describe, expect, it } from 'vitest'
import { finalize } from '../src/lib/finalize'
import type { SheetResult } from '../src/lib/types'

const sheet = (...lines: string[]) =>
  ({ page: 1, width: 100, height: 100, kind: 'floor', sheetNumber: 'A1', items: lines.map((str, i) => ({ str, x: 0, y: i * 10, w: 50, h: 8 })), findings: [], passed: [], notChecked: [] }) as unknown as SheetResult

const mismatch = (juris: string, s: SheetResult) => finalize([s], juris).setFindings.find((f) => f.id === 'set-jurisdiction-match')

describe('jurisdiction guard: plans vs permit office', () => {
  it('flags California plans checked for a Florida office', () => {
    const f = mismatch('Tampa, FL', sheet('SAFETY GLAZING PER 2022 CRC R308.4', 'ANYTOWN, CA 90000'))
    expect(f?.verdict).toBe('NEEDS_REVIEW')
    expect(f?.severity).toBe('major')
    expect(f?.measured).toMatch(/California/)
    expect(f?.measured).toMatch(/Tampa, FL/)
  })
  it('flags Florida plans checked for a California office', () => {
    expect(mismatch('Berkeley, CA', sheet('DESIGNED PER THE 2023 FLORIDA BUILDING CODE, RESIDENTIAL'))).toBeTruthy()
  })
  it('flags plans with an out-of-state address', () => {
    expect(mismatch('Berkeley, CA', sheet('123 MAIN ST, ORLANDO, FL 32801'))).toBeTruthy()
  })
  it('stays quiet when plans and office agree, or no office is chosen', () => {
    expect(mismatch('Tampa, FL', sheet('DESIGNED PER THE FLORIDA BUILDING CODE'))).toBeUndefined()
    expect(mismatch('Berkeley, CA', sheet('PER 2022 CRC R310'))).toBeUndefined()
    expect(mismatch('California', sheet('PER THE FLORIDA BUILDING CODE'))).toBeUndefined()
    expect(mismatch('Tampa, FL', sheet('FLOOR PLAN'))).toBeUndefined()
  })
  it('keeps the flag when the office state has no rule pack', () => {
    const d = finalize([sheet('PER 2022 CRC R310')], 'Austin, TX')
    expect(d.guard?.state).toBe('TX')
    expect(d.setFindings.some((f) => f.id === 'set-jurisdiction-match')).toBe(true)
  })
})
