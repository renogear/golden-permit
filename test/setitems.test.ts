/* Plan-set items from real comment letters: the same area stated two ways, site plan utilities and drainage, roof drainage, cover data. */
import { describe, expect, it } from 'vitest'
import { areaMentions, setItemChecks } from '../src/lib/setitems'
import type { SheetKind, SheetResult, TextItem } from '../src/lib/types'

const at = (str: string, x: number, y: number): TextItem => ({ str, x, y, w: str.length * 6, h: 10 })
const sheet = (page: number, kind: SheetKind, items: TextItem[]) =>
  ({ page, kind, sheetNumber: `A${page}`, readable: true, width: 1000, height: 800, items, rooms: [], findings: [], passed: [], notChecked: [] }) as unknown as SheetResult

describe('areas stated two ways', () => {
  it('reads a data table whose label and value are separate pieces of text', () => {
    const m = areaMentions([sheet(1, 'cover', [at('CONDITIONED AREA', 0, 100), at('1,624 SF', 200, 101)])])
    expect(m).toMatchObject([{ key: 'CONDITIONED AREA', value: 1624 }])
  })
  it('flags the same area with different values on two sheets, quoting both', () => {
    const r = setItemChecks([sheet(1, 'cover', [at('CONDITIONED AREA: 1,624 SF', 0, 0)]), sheet(2, 'site', [at('CONDITIONED AREA = 1,640 S.F.', 0, 0)])])
    const f = r.findings.find((x) => x.id.startsWith('set-area-consistency'))!
    expect(f.measured).toMatch(/1,624 sq ft on A1.*1,640 sq ft on A2/)
    expect(f.evidence).toHaveLength(2)
  })
  it('does not compare different floors, or two values on one sheet', () => {
    const r = setItemChecks([
      sheet(1, 'cover', [at('FIRST FLOOR AREA: 1,000 SF', 0, 0), at('SECOND FLOOR AREA: 800 SF', 0, 20), at('DECK AREA: 120 SF', 0, 40), at('DECK AREA: 90 SF', 0, 60)]),
      sheet(2, 'floor', [at('1ST FLOOR AREA 1,000 SF', 0, 0)]),
    ])
    expect(r.findings.filter((x) => x.id.startsWith('set-area-consistency'))).toEqual([])
  })
})

describe('site, roof and cover items', () => {
  it('passes what it reads and flags what is missing, never on one uploaded sheet', () => {
    const one = setItemChecks([sheet(1, 'site', [at('PROPERTY LINE', 0, 0)])])
    expect(one.findings.map((f) => f.id)).not.toContain('set-lot-coverage')
    const set = setItemChecks([sheet(1, 'cover', [at('SCOPE OF WORK: NEW DECK', 0, 0)]), sheet(2, 'site', [at('(E) WATER METER', 0, 0)]), sheet(3, 'roof', [at('ROOF PLAN', 0, 0)])])
    expect(set.passed.map((p) => p.id)).toEqual(expect.arrayContaining(['set-site-utilities', 'set-project-description']))
    expect(set.findings.map((f) => f.id)).toEqual(expect.arrayContaining(['set-site-drainage', 'set-roof-drainage', 'set-project-data']))
    expect(set.findings.find((f) => f.id === 'set-lot-coverage')?.verdict).toBe('NEEDS_REVIEW')
  })
  it('says a site check was not run when there is no site plan', () => {
    const r = setItemChecks([sheet(1, 'floor', []), sheet(2, 'elevation', [])])
    expect(r.notChecked.map((n) => n.id)).toEqual(expect.arrayContaining(['set-site-utilities', 'set-site-drainage']))
  })
})

describe('working-copy marks', () => {
  it('flags a sheet that still says DRAFT or NOT FOR CONSTRUCTION, quoting it', () => {
    const r = setItemChecks([sheet(1, 'cover', [at('DRAFT', 400, 10), at('SCOPE OF WORK: NEW DECK', 0, 40)]), sheet(2, 'floor', [at('PRELIMINARY - NOT FOR CONSTRUCTION', 0, 0)])])
    const f = r.findings.find((x) => x.id === 'set-draft-marks')!
    expect(f.title).toBe('2 sheets are still marked as a draft')
    expect(f.evidence).toEqual(['DRAFT', 'PRELIMINARY - NOT FOR CONSTRUCTION'])
  })
  it('does not fire on draft stops, draft hoods or a preliminary title report', () => {
    const r = setItemChecks([sheet(1, 'floor', [at('PROVIDE DRAFT STOPS AT 10 FT O.C.', 0, 0), at('DRAFT HOOD', 0, 20), at('SEE PRELIMINARY TITLE REPORT', 0, 40), at('DRAFTSTOPPING PER R302.12', 0, 60)])])
    expect(r.findings.map((x) => x.id)).not.toContain('set-draft-marks')
    expect(r.passed.map((x) => x.id)).toContain('set-draft-marks')
  })
  it('quotes only the note, not other text on the same line', () => {
    const r = setItemChecks([sheet(1, 'floor', [at("1,428 SF / 150 = 9.5 SF REQ'D", 0, 100), at('Not for construction.', 600, 100)])])
    expect(r.findings.find((x) => x.id === 'set-draft-marks')!.evidence).toEqual(['Not for construction.'])
  })
})

describe('electrical load calculation', () => {
  const hp = at('(N) HEAT PUMP WATER HEATER', 0, 0)
  it('flags a multi-sheet set that adds load and has no load calculation, quoting the trigger', () => {
    const r = setItemChecks([sheet(1, 'cover', [at('SCOPE OF WORK: REPLACE FURNACE', 0, 0)]), sheet(2, 'floor', [hp])])
    expect(r.findings.find((x) => x.id === 'set-load-calc')?.evidence).toEqual(['(N) HEAT PUMP WATER HEATER'])
  })
  it('passes when a load calculation or panel schedule is on any sheet', () => {
    const r = setItemChecks([sheet(1, 'floor', [hp]), sheet(2, 'other' as SheetKind, [at('ELECTRICAL LOAD CALCULATION', 0, 0)])])
    expect(r.passed.map((x) => x.id)).toContain('set-load-calc')
  })
  it('says not checked on one uploaded sheet, and stays silent when nothing adds load', () => {
    expect(setItemChecks([sheet(1, 'floor', [hp])]).notChecked.map((x) => x.id)).toContain('set-load-calc')
    const quiet = setItemChecks([sheet(1, 'floor', [at('KITCHEN', 0, 0)]), sheet(2, 'roof', [at('ROOF PLAN', 0, 0)])])
    expect([...quiet.findings, ...quiet.passed, ...quiet.notChecked].map((x) => x.id)).not.toContain('set-load-calc')
  })
})

