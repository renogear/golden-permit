/* Window size tags on the plan ("3050 SH") stand in for a window schedule when there isn't one. */
import { describe, expect, it } from 'vitest'
import { netClear, planWindowTag } from '../src/lib/engine'

const tag = (str: string) => planWindowTag({ str, x: 0, y: 0, w: 30, h: 8 })

describe('plan window size tags', () => {
  it('reads feet-and-inches width then height, and the operation', () => {
    expect(tag('3050 SH')).toMatchObject({ wIn: 36, hIn: 60, type: 'SINGLE HUNG' })
    expect(tag('2650CSMT')).toMatchObject({ wIn: 30, hIn: 60, type: 'CASEMENT' })
    expect(tag('4040 XO')).toMatchObject({ wIn: 48, hIn: 48, type: 'SLIDER' })
    expect(tag('21050 C')).toMatchObject({ wIn: 34, hIn: 60 })
  })
  it('ignores door tags, plain numbers and impossible inches', () => {
    expect(tag('3068')).toBeNull()
    expect(tag('2030')).toBeNull()
    expect(tag('31250 SH')).toBeNull() // 12 inches isn't an inch value
  })
  it('estimates the clear opening the same way as a schedule row', () => {
    expect(netClear(tag('2030 SH')!)!.hIn).toBeLessThan(24)
    expect(netClear(tag('4040 XO')!)!.area).toBeGreaterThan(5.7)
    expect(netClear(tag('4040 FX')!)!.area).toBe(0)
  })
})

import { isGradeFloor } from '../src/lib/engine'
describe('grade-floor exception', () => {
  it('goes by the sheet title first', () => {
    expect(isGradeFloor('SECOND FLOOR PLAN', 'SEE FIRST FLOOR PLAN FOR STAIR')).toBe(false)
    expect(isGradeFloor('FIRST FLOOR PLAN', '')).toBe(true)
    expect(isGradeFloor('BASEMENT PLAN', '')).toBe(true)
  })
  it('without a title, a sheet that shows an upper floor gets the stricter limit', () => {
    expect(isGradeFloor(undefined, 'FIRST FLOOR PLAN\nSECOND FLOOR PLAN')).toBe(false)
    expect(isGradeFloor(undefined, 'ONE-STORY RESIDENCE')).toBe(true)
    expect(isGradeFloor(undefined, 'FLOOR PLAN')).toBe(false)
  })
})
