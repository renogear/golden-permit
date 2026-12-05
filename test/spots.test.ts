/* Going to the fix: a finding's marks are grouped into spots, and each spot is framed tight enough to read. */
import { describe, expect, it } from 'vitest'
import { focusView, spotsOf } from '../src/lib/marks'
import type { Mark } from '../src/lib/types'

const T = (x: number, y: number, w = 60, h = 6, str = 'X'): Mark => ({ kind: 'text', rect: { x, y, w, h }, str })
const L = (x1: number, y1: number, x2: number, y2: number): Mark => ({ kind: 'line', x1, y1, x2, y2, role: 'wall' })

describe('spots', () => {
  it('groups marks that sit together and keeps far ones apart, first mark first', () => {
    const marks = [T(900, 500, 60, 6, 'BEDROOM 2'), T(100, 100), T(110, 112), L(880, 480, 1000, 480)]
    const s = spotsOf({ marks, regions: [] })
    expect(s).toHaveLength(2)
    expect(s[0].label).toBe('BEDROOM 2') // the spot holding the first mark leads
    expect(s[0].rect.x).toBeLessThanOrEqual(880)
    expect(s[1].rect.y).toBeLessThanOrEqual(100)
  })

  it('a room (label, size and its four walls) is one spot', () => {
    const marks = [T(320, 350, 50, 7, 'BEDROOM 2'), T(320, 361, 50, 6, '8\'-0" x 6\'-6"'), L(300, 300, 444, 300), L(444, 300, 444, 417), L(444, 417, 300, 417), L(300, 417, 300, 300)]
    expect(spotsOf({ marks, regions: [] })).toHaveLength(1)
  })

  it("takes in the finding's own region around a mark (the empty box under a heading)", () => {
    const s = spotsOf({ marks: [T(1516, 214, 40, 6, 'CONSULTANT')], regions: [{ x: 1500, y: 212, w: 198, h: 80 }] })
    expect(s[0].rect.h).toBeGreaterThanOrEqual(80)
  })

  it('falls back to the regions (clouds) when there are no marks', () => {
    expect(spotsOf({ regions: [{ x: 1, y: 1, w: 10, h: 10 }, { x: 900, y: 900, w: 10, h: 10 }] })).toHaveLength(2)
  })
})

describe('focus', () => {
  it('frames one line of text close enough to read, centered', () => {
    const v = focusView({ x: 500, y: 300, w: 80, h: 6 }, 1000, 700)
    expect(6 * v.z).toBeGreaterThanOrEqual(18) // text at least ~18 px tall on screen
    expect(v.tx + (500 + 40) * v.z).toBeCloseTo(500, 0) // centered horizontally
    expect(v.ty + 303 * v.z).toBeGreaterThan(60) // below the stepper
  })
  it('never crops a big spot', () => {
    const v = focusView({ x: 0, y: 0, w: 900, h: 600 }, 1000, 700)
    expect(900 * v.z).toBeLessThanOrEqual(1000)
    expect(600 * v.z).toBeLessThanOrEqual(700)
  })
})
