import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { CA, cite } from '../src/rules'
import { LANDING_CHECKS, LANDING_EDITION, citeLine } from '../src/lib/landing'

const home = readFileSync('src/components/Home.tsx', 'utf8') + readFileSync('index.html', 'utf8')

describe('landing page checks', () => {
  it('cites the current edition', () => {
    expect(LANDING_EDITION).toBe(Math.max(...Object.keys(CA.editions).map(Number)))
  })
  it('every rule it names is in the rule pack', () => {
    for (const c of LANDING_CHECKS) for (const r of c.rules) expect(r in CA.rules || r in CA.universal, `${c.title}: ${r}`).toBe(true)
  })
  it('code sections come from the pack, not hand-typed (2025: R312, R313, R319, R318, R310, R311)', () => {
    const room = citeLine(LANDING_CHECKS.find((c) => c.title === 'Room size')!)
    expect(room.text).toBe('CRC R312.1, R312.2')
    expect(citeLine(LANDING_CHECKS.find((c) => c.title === 'Smoke and CO alarms')!).text).toBe('CRC R310.3, R311')
    expect(citeLine(LANDING_CHECKS.find((c) => c.title === 'Emergency escape')!).text).toBe('CRC R319.2.1, R319.2.3')
    for (const c of LANDING_CHECKS) for (const r of c.rules) if (CA.rules[r]) expect(citeLine(c).text).toContain(cite(r, LANDING_EDITION, 'CA').code.replace(/^CRC /, ''))
  })
  it('marks draft sections as draft', () => {
    expect(citeLine(LANDING_CHECKS.find((c) => c.title === 'Hallways and exit door')!).draft).toBe(true)
    expect(citeLine(LANDING_CHECKS.find((c) => c.title === 'Room size')!).draft).toBe(false)
  })
  it('lists the plan-set checks added for real comment letters', () => {
    const all = LANDING_CHECKS.flatMap((c) => c.rules)
    for (const r of ['area-consistency', 'site-utilities', 'site-drainage', 'lot-coverage', 'roof-drainage', 'project-description', 'project-data']) expect(all).toContain(r)
  })
  it('Home.tsx and index.html have no hand-typed CRC section numbers and no over-promises', () => {
    expect(home).not.toMatch(/CRC R\d/)
    expect(home).not.toMatch(/every error|submit it <span[^>]*>once|\bonce\b<\/span>|gold seal|seal it/i)
  })
})
