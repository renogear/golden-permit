/* Which code edition a review uses: the one in effect for an application filed today, unless the brief says otherwise. */
import { afterEach, describe, expect, it } from 'vitest'
import { caEditionOn, codeEdition, codeEditionText } from '../src/lib/checks-extra'

const g = globalThis as { __gpToday?: string }
afterEach(() => { delete g.__gpToday })

describe('code edition', () => {
  it('follows the application date: 2019 to 2022, 2022 to 2025, 2025 from 2026 (HSC §18938.5)', () => {
    expect(caEditionOn('2022-12-31')).toBe(2019)
    expect(caEditionOn('2023-01-01')).toBe(2022)
    expect(caEditionOn('2025-12-31')).toBe(2022)
    expect(caEditionOn('2026-01-01')).toBe(2025)
  })

  it('uses today, not the date printed on the plans (a pre-submittal check has not applied yet)', () => {
    g.__gpToday = '2026-12-05'
    const sheets = [{ items: [{ str: 'DATE: 03/14/2025', x: 0, y: 0, w: 10, h: 8 }] }] as never
    expect(codeEdition(sheets).y).toBe(2025)
    expect(codeEditionText(sheets)).toMatch(/2025 California codes/)
    expect(codeEditionText(sheets)).toMatch(/project brief/)
  })
})

import { titleCase } from '../src/lib/engine'
describe('room names', () => {
  it('title-cases words, not the letter after an apostrophe', () => {
    expect(titleCase("OWNER'S SUITE")).toBe("Owner's Suite")
    expect(titleCase('BEDROOM 2')).toBe('Bedroom 2')
    expect(titleCase('WALK-IN CLOSET')).toBe('Walk-In Closet')
  })
})

import { coRequired } from '../src/lib/finalize'
import type { Finding } from '../src/lib/types'
describe('CO alarms: required only with fuel burning or an attached garage', () => {
  const miss = { id: 'p1-r315', page: 1, topic: 'co', severity: 'major', title: 'Carbon monoxide alarm locations are not shown', code: 'CRC R311', measured: 'No CO alarm symbol or note found', why: '', fix: '', regions: [] } as unknown as Finding
  const sheet = (rooms: string[] = []) => [{ findings: [miss], passed: [], rooms: rooms.map((name) => ({ name })) }]
  it('fails when the set shows a gas appliance, quoting it', () => {
    const [s] = coRequired(sheet(), 'WATER HEATER: TANKLESS, GAS, EXTERIOR WALL MOUNTED')
    expect(s.findings[0].verdict).not.toBe('NEEDS_REVIEW')
    expect(s.findings[0].measured).toContain('TANKLESS, GAS')
  })
  it('fails when there is an attached garage, even if all-electric', () => {
    const [s] = coRequired(sheet(['Garage']), 'FUEL: ALL-ELECTRIC')
    expect(s.findings).toHaveLength(1)
    expect(s.findings[0].measured).toContain('attached garage')
  })
  it('is not required for an all-electric home with no garage', () => {
    const [s] = coRequired(sheet(), 'FUEL: ALL-ELECTRIC. HEAT PUMP WATER HEATER')
    expect(s.findings).toHaveLength(0)
    expect(s.passed[0].title).toBe('CO alarms not required')
  })
  it('needs review when the plans say neither', () => {
    const [s] = coRequired(sheet(), 'GARAGE NONE')
    expect(s.findings[0].verdict).toBe('NEEDS_REVIEW')
  })
})

import { SCALE_RE } from '../src/lib/engine'
describe('drawing scale', () => {
  const inches = (s: string) => { const m = s.match(SCALE_RE)!; return m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1]) }
  it('reads 1/4" = 1\'-0" however it is spaced', () => {
    expect(inches('SCALE: 1/4" = 1\'-0"')).toBe(0.25)
    expect(inches('1/ 4"=1\'-0"')).toBe(0.25)
    expect(inches('1 / 8" = 1\'-0"')).toBe(0.125)
    expect(inches('SCALE 3" = 1\'-0"')).toBe(3)
  })
})
