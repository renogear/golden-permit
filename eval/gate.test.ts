import { describe, expect, it } from 'vitest'
import { checkGate, floorFrom, type Floor, type Summary } from './gate'

const base: Summary = {
  fixtures: 66, planted: 253, fail: 164, needsReview: 29, notChecked: 60, pass: 0, missing: 0,
  silentMisses: 0, falsePositives: 0, guardWrong: 0, countProblems: 0, passingFixtures: 66,
  rules: { 'room-area': { planted: 60, fail: 40, review: 20, notChecked: 0, silent: 0 } },
}
const floor: Floor = floorFrom(base, 96.5)

describe('eval gate', () => {
  it('passes when nothing dropped', () => {
    expect(checkGate(base, 96.5, floor)).toEqual([])
  })
  it('passes when numbers improve (more fixtures, more caught)', () => {
    const s = { ...base, fixtures: 67, passingFixtures: 67, planted: 255, fail: 166, rules: { 'room-area': { ...base.rules['room-area'], planted: 62, fail: 42 } } }
    expect(checkGate(s, 97, floor)).toEqual([])
  })
  it('fails on any silent miss', () => {
    expect(checkGate({ ...base, silentMisses: 1 }, 96.5, floor).join()).toMatch(/silent/i)
  })
  it('fails on a false positive on a control', () => {
    expect(checkGate({ ...base, falsePositives: 1 }, 96.5, floor).join()).toMatch(/false positive/i)
  })
  it('fails when a fixture stops passing', () => {
    expect(checkGate({ ...base, passingFixtures: 65 }, 96.5, floor).join()).toMatch(/65 of 66/)
  })
  it('fails when fixtures or planted violations are removed', () => {
    expect(checkGate({ ...base, fixtures: 65, passingFixtures: 65 }, 96.5, floor).join()).toMatch(/fixtures/i)
    expect(checkGate({ ...base, planted: 250 }, 96.5, floor).join()).toMatch(/planted/i)
  })
  it('fails when FAIL count drops, overall or for one rule', () => {
    expect(checkGate({ ...base, fail: 163, needsReview: 30 }, 96.5, floor).join()).toMatch(/FAIL/)
    const s = { ...base, rules: { 'room-area': { ...base.rules['room-area'], fail: 39, review: 21 } } }
    expect(checkGate(s, 96.5, floor).join()).toMatch(/room-area/)
  })
  it('fails when a rule disappears', () => {
    expect(checkGate({ ...base, rules: {} }, 96.5, floor).join()).toMatch(/room-area/)
  })
  it('fails when the letter catch rate drops', () => {
    expect(checkGate(base, 95.9, floor).join()).toMatch(/letter/i)
  })
  it('fails on guard or count problems', () => {
    expect(checkGate({ ...base, guardWrong: 1 }, 96.5, floor).join()).toMatch(/guard/i)
    expect(checkGate({ ...base, countProblems: 2 }, 96.5, floor).join()).toMatch(/count/i)
  })
})
