import { describe, expect, it } from 'vitest'
import { compareRounds, priorOf, type Prior } from '../src/lib/rounds'
import type { Finding, NotChecked, SheetResult } from '../src/lib/types'

const sheet = (page: number, sheetNumber: string, o: Partial<SheetResult> = {}): SheetResult => ({
  page, sheetNumber, width: 100, height: 100, rooms: [], findings: [], passed: [], readable: true, items: [], ...o,
})
const room = (name: string) => ({ name, kind: 'sleeping' as const, label: { str: name, x: 0, y: 0, w: 1, h: 1 } })
const finding = (id: string, page: number, title = id): Finding => ({ id, page, topic: 'other', severity: 'major', title, code: '', codeTitle: '', why: '', fix: '', regions: [] })
const nc = (id: string, page: number, reason = 'not given'): NotChecked => ({ id, page, title: id, code: '', reason })

// Round 1: the 5-sheet sample. Bedroom 2 too small on A2.1, smoke alarms on A2.2, no sections in the set.
const r1Sheets = [sheet(1, 'A0.1'), sheet(2, 'A1.1'), sheet(3, 'A2.1', { rooms: [room('Bedroom 2')] }), sheet(4, 'A2.2'), sheet(5, 'A3.1')]
const r1Findings = [finding('p3-r304-1-Bedroom 2', 3, 'Bedroom 2 too small'), finding('p4-r314', 4, 'Smoke alarms not shown'), finding('set-set-contents-section', 1, 'No building sections')]
const prior: Prior = priorOf(1, r1Findings, r1Sheets)

describe('priorOf', () => {
  it('records each item’s sheet, set items as "set", and the round’s readable sheets', () => {
    expect(prior.items['r304-1-Bedroom 2']).toEqual(['Bedroom 2 too small', 'major', ['A2.1']])
    expect(prior.items['set-set-contents-section'][2]).toEqual(['set'])
    expect(prior.sheets).toEqual(['A0.1', 'A1.1', 'A2.1', 'A2.2', 'A3.1'])
  })
})

describe('compareRounds', () => {
  it('a full revision that fixed everything clears everything', () => {
    const sheets = r1Sheets.map((s) => ({ ...s }))
    const c = compareRounds(prior, { findings: [], sheets })
    expect(c.cleared.map((x) => x.key).sort()).toEqual(['r304-1-Bedroom 2', 'r314', 'set-set-contents-section'])
    expect(c.notRechecked).toEqual([])
    expect(c.missingSheets).toEqual([])
  })

  it('items on sheets left out of the revision are not re-checked, never cleared', () => {
    // the revision is only A2.1, with Bedroom 2 enlarged
    const c = compareRounds(prior, { findings: [], sheets: [sheet(1, 'A2.1', { rooms: [room('Bedroom 2')] })] })
    expect(c.missingSheets).toEqual(['A0.1', 'A1.1', 'A2.2', 'A3.1'])
    expect(c.cleared.map((x) => x.key)).toEqual(['r304-1-Bedroom 2'])
    const nr = Object.fromEntries(c.notRechecked.map((x) => [x.key, x.reason]))
    expect(nr['r314']).toMatch(/A2\.2 isn’t in this upload/)
    expect(nr['set-set-contents-section']).toMatch(/whole set/)
  })

  it('a sheet that couldn’t be read re-checks nothing', () => {
    const sheets = r1Sheets.map((s) => (s.sheetNumber === 'A2.2' ? { ...s, readable: false } : { ...s }))
    const c = compareRounds(prior, { findings: [], sheets })
    expect(c.notRechecked.find((x) => x.key === 'r314')?.reason).toMatch(/A2\.2 couldn’t be read/)
  })

  it('a check that came back not-checked on the revision is not re-checked', () => {
    const p = priorOf(1, [finding('p3-r310-sill-Bedroom 2', 3)], [sheet(3, 'A2.1', { rooms: [room('Bedroom 2')] })])
    const sheets = [sheet(3, 'A2.1', { rooms: [room('Bedroom 2')], notChecked: [nc('p3-r310-sill-Bedroom 2', 3, 'The sill height isn’t given')] })]
    const c = compareRounds(p, { findings: [], sheets })
    expect(c.notRechecked[0].reason).toMatch(/sill height isn’t given/)
  })

  it('a room item whose room is no longer labeled is not re-checked', () => {
    const c = compareRounds(prior, { findings: [], sheets: r1Sheets.map((s) => (s.sheetNumber === 'A2.1' ? { ...s, rooms: [room('Office')] } : { ...s })) })
    expect(c.notRechecked.find((x) => x.key === 'r304-1-Bedroom 2')?.reason).toMatch(/Bedroom 2 isn’t labeled on A2\.1/)
  })

  it('a set item the revision’s set checks couldn’t run is not re-checked', () => {
    const c = compareRounds(prior, { findings: [], sheets: r1Sheets.map((s) => ({ ...s })), setNotChecked: [nc('set-set-contents-all', 0, 'One sheet uploaded')] })
    expect(c.notRechecked.find((x) => x.key === 'set-set-contents-section')?.reason).toMatch(/One sheet uploaded/)
  })

  it('still flagged and new work as before', () => {
    const c = compareRounds(prior, { findings: [finding('p3-r304-1-Bedroom 2', 3), finding('p3-r311-6-Hall', 3)], sheets: r1Sheets.map((s) => ({ ...s })) })
    expect(c.still.map((f) => f.id)).toEqual(['p3-r304-1-Bedroom 2'])
    expect(c.fresh.map((f) => f.id)).toEqual(['p3-r311-6-Hall'])
  })

  it('AI findings are left out of the comparison', () => {
    const c = compareRounds(prior, { findings: [{ ...finding('p3-ai-1', 3), ai: true }], sheets: r1Sheets.map((s) => ({ ...s })) })
    expect(c.fresh).toEqual([])
  })

  it('a round saved before sheet tracking is judged across the whole upload, still never cleared without a readable sheet', () => {
    const legacy: Prior = { n: 1, items: { 'r304-1-Bedroom 2': ['Bedroom 2 too small', 'critical'], 'set-set-contents-section': ['No building sections', 'minor'] } }
    const ok = compareRounds(legacy, { findings: [], sheets: [sheet(1, 'A2.1', { rooms: [room('Bedroom 2')] }), sheet(2, 'A3.1')] })
    expect(ok.cleared.map((x) => x.key).sort()).toEqual(['r304-1-Bedroom 2', 'set-set-contents-section'])
    const one = compareRounds(legacy, { findings: [], sheets: [sheet(1, 'A2.1', { readable: false })] })
    expect(one.cleared).toEqual([])
    expect(one.notRechecked).toHaveLength(2)
  })
})
