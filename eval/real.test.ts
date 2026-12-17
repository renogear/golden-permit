import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { classifyComment, matchRules, splitLetter, safeOutDir, scoreProject, runReal } from './real'
import type { Outcome } from './outcomes'

const o = (rule: string, verdict: Outcome['verdict'], detail = ''): Outcome => ({ rule, subject: '', verdict, sheet: 'A1', detail, source: 'deterministic', cited: true })

describe('splitLetter', () => {
  it('joins wrapped lines into one numbered comment and keeps the section heading', () => {
    const txt = `CORRECTION LETTER\nBUILDING DIVISION\n1. Bedroom 2 is under the minimum\nfloor area. Revise.\n2) Show smoke alarms in each\nbedroom.\nPLANNING DIVISION\n3. Pay school impact fees.`
    const c = splitLetter(txt)
    expect(c.map((x) => x.n)).toEqual([1, 2, 3])
    expect(c[0].text).toBe('Bedroom 2 is under the minimum floor area. Revise.')
    expect(c[1].text).toBe('Show smoke alarms in each bedroom.')
    expect(c[0].section).toBe('BUILDING DIVISION')
    expect(c[2].section).toBe('PLANNING DIVISION')
  })
  it('falls back to one comment per line when nothing is numbered', () => {
    expect(splitLetter('Show the scale on each sheet\nProvide a building section').map((x) => x.text)).toEqual(['Show the scale on each sheet', 'Provide a building section'])
  })
  it('does not split on numbers inside a sentence', () => {
    const c = splitLetter('1. Provide 2 smoke alarms per\n2022 CRC R314. Revise.\n2. Show the scale.')
    expect(c).toHaveLength(2)
  })
})

describe('matchRules', () => {
  it('maps comment wording to rule ids', () => {
    expect(matchRules('Habitable rooms need 70 sq ft minimum floor area')).toContain('room-area')
    expect(matchRules('Show carbon monoxide alarm locations')).toContain('co-alarms')
    expect(matchRules('Show carbon monoxide alarm locations')).not.toContain('smoke-alarms')
    expect(matchRules('Show the utility connections (water, sewer, gas) on the site plan')).toContain('site-utilities')
    expect(matchRules('Show gutters and downspouts on the roof plan')).toContain('roof-drainage')
    expect(matchRules('Provide safety glazing at the tub')).toEqual([])
  })
  it('"on the floor plan" names where to show something, not a missing sheet', () => {
    expect(matchRules('Show carbon monoxide alarm locations on the floor plan')).not.toContain('set-contents')
    expect(matchRules('Provide the utilities on the site plan')).not.toContain('set-contents')
    expect(matchRules('Provide a building section through the house')).toContain('set-contents')
    expect(matchRules('Missing exterior elevations')).toContain('set-contents')
    expect(matchRules('Add a roof plan to the set')).toContain('set-contents')
  })
})

describe('classifyComment', () => {
  const outs = [o('room-area', 'FAIL'), o('scale', 'PASS'), o('egress-sill', 'NOT_CHECKED'), o('titleblock', 'FAIL')]
  it('caught: a FAIL or NEEDS_REVIEW on a matching rule', () => {
    expect(classifyComment({ n: 1, text: 'Bedroom 2 is below the 70 sq ft minimum floor area' }, outs)).toMatchObject({ cls: 'caught', rules: ['room-area'] })
  })
  it('missed, and we passed it: the worst case, reported on its own', () => {
    expect(classifyComment({ n: 2, text: 'Show the drawing scale on each sheet' }, outs)).toMatchObject({ cls: 'missed', reason: 'passed' })
  })
  it('missed, and we said not checked', () => {
    expect(classifyComment({ n: 3, text: 'Give the sill height of the escape windows' }, outs)).toMatchObject({ cls: 'missed', reason: 'not-checked' })
  })
  it('missed, no check exists', () => {
    expect(classifyComment({ n: 4, text: 'Provide safety glazing next to the entry door' }, outs)).toMatchObject({ cls: 'missed', reason: 'no-check' })
  })
  it('not checkable from drawings: fees, other agencies', () => {
    expect(classifyComment({ n: 5, text: 'Pay school impact fees before issuance' }, outs).cls).toBe('not-checkable')
    expect(classifyComment({ n: 6, text: 'Obtain a fire flow letter from the water district' }, outs).cls).toBe('not-checkable')
  })
  it('a hand label wins over the automatic one', () => {
    expect(classifyComment({ n: 4, text: 'Provide safety glazing next to the entry door' }, outs, { 4: 'not-checkable' })).toMatchObject({ cls: 'not-checkable', labeled: true })
  })
})

describe('scoreProject', () => {
  it('lists findings no comment asked for as likely false positives', () => {
    const r = scoreProject([{ n: 1, text: 'Bedroom 2 is below the 70 sq ft minimum floor area' }], [o('room-area', 'FAIL'), o('titleblock', 'FAIL'), o('scale', 'PASS')])
    expect(r.counts).toMatchObject({ comments: 1, caught: 1, missedCheckable: 0, notCheckable: 0, unmatchedFindings: 1 })
    expect(r.unmatchedFindings.map((u) => u.rule)).toEqual(['titleblock'])
    expect(r.perRule['room-area']).toMatchObject({ flagged: 1, matched: 1 })
    expect(r.perRule['titleblock']).toMatchObject({ flagged: 1, matched: 0 })
  })
})

describe('safeOutDir', () => {
  it('refuses to write results inside the repo', () => {
    expect(() => safeOutDir(resolve('eval/results'))).toThrow(/inside the repo/)
    expect(() => safeOutDir(resolve('.'))).toThrow(/inside the repo/)
  })
  it('accepts a folder outside the repo', () => {
    const d = mkdtempSync(join(tmpdir(), 'gp-real-'))
    expect(safeOutDir(d)).toBe(d)
  })
})

describe('runReal on the synthetic example project', () => {
  it('scores the example end to end and writes only to the out folder', async () => {
    const out = mkdtempSync(join(tmpdir(), 'gp-real-'))
    const r = await runReal({ dir: resolve('eval/real-example'), out, date: '2026-12-17' })
    expect(r.projects).toHaveLength(1)
    const c = r.overall
    // The example letter is written so each class shows up (see eval/real-example/sample-project/letter.txt)
    expect(c).toMatchObject({ comments: 7, caught: 3, missedCheckable: 2, notCheckable: 2 })
    expect(r.projects[0].missedReasons).toMatchObject({ passed: 1, 'no-check': 1 })
    expect(c.unmatchedFindings).toBeGreaterThan(0)
    const f = join(out, 'real-2026-12-17.json')
    expect(existsSync(f)).toBe(true)
    expect(JSON.parse(readFileSync(f, 'utf8')).overall.comments).toBe(7)
  })
})
