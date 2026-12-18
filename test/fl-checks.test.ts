/* Florida's most common residential rejection reasons, as plan-set checks:
   wind design data, product approvals for openings, flood zone and floor elevation (FBC-B 107.3.4, 107.3.5). */
import { describe, expect, it } from 'vitest'
import { finalize } from '../src/lib/finalize'
import type { SchedRow, SheetResult } from '../src/lib/types'

const row = (mark: string): SchedRow => ({ mark, wIn: 36, hIn: 60, type: 'SH', size: '3050', rect: { x: 0, y: 0, w: 1, h: 1 } })
const sheet = (page: number, lines: string[], opts: { win?: boolean; readable?: boolean } = {}) =>
  ({
    page, width: 100, height: 100, kind: 'floor', sheetNumber: `A${page}`, readable: opts.readable ?? true, rooms: [], findings: [], passed: [], notChecked: [],
    items: lines.map((str, i) => ({ str, x: 0, y: i * 10, w: 50, h: 8 })),
    schedules: opts.win ? { win: [row('1'), row('2')], door: [] } : undefined,
  }) as unknown as SheetResult

const run = (juris: string, sheets: SheetResult[]) => {
  const d = finalize(sheets, juris)
  const by = (id: string) => ({
    found: d.setFindings.find((x) => x.id === id),
    passed: d.setPassed.find((x) => x.id === id),
    nc: d.setNotChecked.find((x) => x.id === id),
  })
  return { d, wind: by('set-wind-data'), pa: by('set-product-approvals'), flood: by('set-flood-data') }
}

const FULL = ['ULTIMATE DESIGN WIND SPEED (VULT) = 140 MPH', 'EXPOSURE CATEGORY: C', 'RISK CATEGORY II', 'FLOOD ZONE: AE (BFE 9.0 NAVD)', 'FINISHED FLOOR ELEV. = 10.0 NAVD', 'WINDOWS: PGT FL# 239.1, DOORS FL 17499.2']

describe('Florida plan-set checks', () => {
  it('passes each check when the plans show the data, quoting what was read', () => {
    const r = run('Tampa, FL', [sheet(1, FULL, { win: true }), sheet(2, ['FLOOR PLAN'])])
    expect(r.wind.passed?.detail).toMatch(/140 mph/)
    expect(r.wind.passed?.detail).toMatch(/Exposure C/)
    expect(r.pa.passed?.evidence?.join(' ')).toMatch(/FL# 239\.1/)
    expect(r.flood.passed?.detail).toMatch(/AE/)
    expect(r.wind.passed?.rule?.code).toBe('FBC Building 107.3.5')
    expect(r.pa.passed?.rule?.code).toBe('FBC Building 107.3.4')
    expect(r.wind.passed?.rule?.status).toBe('draft')
  })

  it('flags missing wind data as a major likely correction on a readable multi-sheet set', () => {
    const r = run('Tampa, FL', [sheet(1, ['FLOOR PLAN']), sheet(2, ['ELEVATIONS'])])
    expect(r.wind.found?.severity).toBe('major')
    expect(r.wind.found?.verdict ?? 'FAIL').toBe('FAIL')
    expect(r.wind.found?.why).not.toMatch(/compl(y|ies|iant) with/i)
  })

  it('asks for review when wind data is partial, or when a sheet could not be read', () => {
    const partial = run('Tampa, FL', [sheet(1, ['DESIGN WIND SPEED 150 MPH']), sheet(2, ['FLOOR PLAN'])])
    expect(partial.wind.found).toMatchObject({ severity: 'minor', verdict: 'NEEDS_REVIEW' })
    expect(partial.wind.found?.measured).toMatch(/150 mph/)
    expect(partial.wind.found?.measured).toMatch(/exposure category/i)
    const unread = run('Tampa, FL', [sheet(1, ['FLOOR PLAN']), sheet(2, [], { readable: false })])
    expect(unread.wind.found?.verdict).toBe('NEEDS_REVIEW')
  })

  it('flags openings with no product approval numbers for review, since approvals can be submitted separately', () => {
    const r = run('Tampa, FL', [sheet(1, ['WINDOW SCHEDULE'], { win: true }), sheet(2, ['FLOOR PLAN'])])
    expect(r.pa.found).toMatchObject({ severity: 'major', verdict: 'NEEDS_REVIEW' })
    expect(r.pa.found?.why).toMatch(/separately/)
  })

  it('does not mistake an address ZIP code for a product approval number', () => {
    const r = run('Tampa, FL', [sheet(1, ['123 MAIN ST, ORLANDO, FL 32801', 'WINDOW SCHEDULE'], { win: true }), sheet(2, ['TAMPA FL 33602'])])
    expect(r.pa.passed).toBeUndefined()
    expect(r.pa.found?.title).toMatch(/no Florida product approval/)
  })

  it('reads the usual ways approval numbers are written', () => {
    for (const t of ['FL17499.2', 'FL 17499.2', 'FL# 239', 'FL#12345-R3', 'NOA 21-0607.04', 'PRODUCT APPROVAL: SEE SCHEDULE']) {
      const r = run('Tampa, FL', [sheet(1, [t], { win: true }), sheet(2, ['X'])])
      expect(r.pa.passed, t).toBeTruthy()
    }
  })

  it('does not guess product approvals when no openings were read', () => {
    const r = run('Tampa, FL', [sheet(1, ['FLOOR PLAN']), sheet(2, ['ELEVATIONS'])])
    expect(r.pa.found).toBeUndefined()
    expect(r.pa.nc?.reason).toMatch(/window or door/i)
  })

  it('treats flood data by zone: an A/V zone with no elevation is major, nothing at all is a review item', () => {
    const av = run('Tampa, FL', [sheet(1, ['FLOOD ZONE AE']), sheet(2, ['X'])])
    expect(av.flood.found).toMatchObject({ severity: 'major' })
    const none = run('Tampa, FL', [sheet(1, ['FLOOR PLAN']), sheet(2, ['X'])])
    expect(none.flood.found).toMatchObject({ severity: 'minor', verdict: 'NEEDS_REVIEW' })
    const x = run('Tampa, FL', [sheet(1, ['FLOOD ZONE: X', 'F.F.E. 12.50']), sheet(2, ['X'])])
    expect(x.flood.passed).toBeTruthy()
  })

  it('says why when only one sheet was uploaded and the data is not on it', () => {
    const r = run('Tampa, FL', [sheet(1, ['FLOOR PLAN'])])
    expect(r.wind.nc?.reason).toMatch(/one sheet/)
    expect(r.flood.nc?.reason).toMatch(/one sheet/)
    const one = run('Tampa, FL', [sheet(1, ['WINDOW SCHEDULE'], { win: true })])
    expect(one.pa.found).toBeUndefined()
    expect(one.pa.nc?.reason).toMatch(/one sheet/)
  })

  it('never runs for a California office or for a state without a rule pack', () => {
    for (const j of ['Berkeley, CA', 'Austin, TX']) {
      const r = run(j, [sheet(1, ['FLOOR PLAN']), sheet(2, ['X'])])
      expect([r.wind.found, r.wind.passed, r.pa.found, r.flood.found]).toEqual([undefined, undefined, undefined, undefined])
    }
  })

  it('asks for the approval of each envelope product the plans name, not only windows and doors', () => {
    const list = ['PRODUCT APPROVALS', 'WINDOWS: PGT FL# 239.1', 'SHINGLES: GAF FL 10124.1']
    const r = run('Lakeland, FL', [sheet(1, [...FULL, ...list], { win: true }), sheet(2, ['HARDIE LAP SIDING OVER HOUSE WRAP', 'OFF-RIDGE VENTS PER ROOF PLAN', 'DRAFT STOP'])])
    const f = r.d.setFindings.find((x) => x.id === 'set-product-approval-list')!
    expect(f.verdict).toBe('NEEDS_REVIEW')
    expect(f.evidence).toEqual(['siding', 'ridge or off-ridge vents'])
  })
  it('passes when every named product has a number on its line, and stays quiet outside Florida', () => {
    const ok = run('Lakeland, FL', [sheet(1, [...FULL, 'SIDING: JAMES HARDIE FL 13192.2', 'RIDGE VENT: FL 6267.1'], { win: true }), sheet(2, ['FLOOR PLAN'])])
    expect(ok.d.setPassed.map((x) => x.id)).toContain('set-product-approval-list')
    const ca = run('San José, CA', [sheet(1, ['SIDING', 'WINDOWS FL# 239.1']), sheet(2, ['FLOOR PLAN'])])
    expect([...ca.d.setFindings, ...ca.d.setPassed].map((x) => x.id)).not.toContain('set-product-approval-list')
  })
})

describe('Florida product approval list: citation', () => {
  it('cites the same section as the window and door check', () => {
    const r = run('Lakeland, FL', [sheet(1, [...FULL, 'PRODUCT APPROVALS'], { win: true }), sheet(2, ['VINYL SIDING'])])
    expect(r.d.setFindings.find((x) => x.id === 'set-product-approval-list')?.rule?.code).toBe('FBC Building 107.3.4')
  })
})
