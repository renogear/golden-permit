/* Rule packs: no "section not mapped" citations, and California-only checks never run under another state's code. */
import { describe, expect, it } from 'vitest'
import { finalize } from '../src/lib/finalize'
import { cite, PACKS } from '../src/rules'
import type { SheetResult } from '../src/lib/types'

const FL = PACKS['fl-fbcr']
const finding = (id: string, title: string) => ({ id, page: 1, topic: 'other', severity: 'major', title, code: 'CRC', why: '', fix: '', regions: [], confidence: 0.8 })
const sheet = () =>
  ({
    page: 1, width: 100, height: 100, kind: 'floor', sheetNumber: 'A1', items: [{ str: 'FLOOR PLAN', x: 0, y: 0, w: 10, h: 8 }], notChecked: [],
    findings: [finding('p1-r408-vents', 'Crawlspace vents are counted at their full face size'), finding('p1-150o-rate', 'Ventilation rate is low')],
    passed: [{ id: 'p1-cpc-507-2', page: 1, title: 'Water heater strapping noted', code: 'CPC 507.2', detail: 'Strapping shown' }],
  }) as unknown as SheetResult

describe('rule packs', () => {
  it('cites the under-floor ventilation ratio at R408.2 where the model code moved it', () => {
    expect(cite('crawlspace-vents', 2019, 'CA').code).toBe('CRC R408.1')
    expect(cite('crawlspace-vents', 2022, 'CA').code).toBe('CRC R408.2')
    expect(cite('crawlspace-vents', 2025, 'CA').code).toBe('CRC R408.2')
    expect(cite('crawlspace-vents', 2023, 'FL', FL).code).toBe('FBC-R R408.2')
    expect(cite('crawlspace-vents', 2026, 'FL', FL).code).toBe('FBC-R R408.2')
  })

  it('never shows "section not mapped" for a Florida office', () => {
    const d = finalize([sheet()], 'Tampa, FL')
    const all = [...d.sheets.flatMap((s) => [...s.findings, ...s.passed, ...s.notChecked]), ...d.setFindings, ...d.setPassed, ...d.setNotChecked]
    expect(all.filter((x) => /not mapped/.test(`${x.code} ${(x as { rule?: { code?: string } }).rule?.code ?? ''}`)).map((x) => x.id)).toEqual([])
  })

  const lists = (juris: string) => {
    const d = finalize([sheet()], juris)
    return {
      findings: [...d.sheets.flatMap((s) => s.findings), ...d.setFindings].map((f) => f.id),
      passed: [...d.sheets.flatMap((s) => s.passed), ...d.setPassed].map((p) => p.id),
      notChecked: Object.fromEntries([...d.sheets.flatMap((s) => s.notChecked), ...d.setNotChecked].map((n) => [n.id, n])),
    }
  }

  it('keeps the Florida vent finding, and moves California-only checks to Not checked with a reason', () => {
    const l = lists('Tampa, FL')
    expect(l.findings).toContain('p1-r408-vents')
    expect(l.findings).not.toContain('p1-150o-rate')
    expect(l.passed.filter((id) => /water-heater|507/.test(id))).toEqual([])
    expect(l.notChecked['p1-150o-rate']?.reason).toMatch(/California/)
    expect(Object.values(l.notChecked).find((n) => /water-heater|507/.test(n.id))?.reason).toMatch(/California/)
  })

  it('leaves California offices untouched', () => {
    const l = lists('Berkeley, CA')
    expect(l.findings).toEqual(expect.arrayContaining(['p1-r408-vents', 'p1-150o-rate']))
    expect(l.passed.some((id) => /water-heater/.test(id))).toBe(true)
    expect(Object.keys(l.notChecked).filter((id) => /150o|507|water-heater/.test(id))).toEqual([])
  })
})
