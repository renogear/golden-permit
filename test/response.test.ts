/* Response to plan check comments: one numbered response per city comment, with the sheet where it changed. */
import { describe, expect, it } from 'vitest'
import { compare } from '../src/lib/compare'
import { draftResponse, responseRows, responseLetterText, missingResponses } from '../src/lib/response'
import type { Finding } from '../src/lib/types'

const f = (id: string, topic: Finding['topic'], page = 1): Finding => ({ id, page, topic, severity: 'major', title: id, code: 'CRC', codeTitle: '', why: '', fix: '', regions: [] })
const sheetOf = (fd: Finding) => (fd.page === 1 ? 'A2.1' : 'A3.1')

describe('plan check response', () => {
  const findings = [f('p1-smoke', 'smoke'), f('p2-egress', 'egress', 2)]
  const matches = compare('1. Show smoke alarm locations in each bedroom.\n2. Bedroom 2 escape window is undersized.\n3. Provide a soils report.', findings)

  it('drafts a response only for comments whose matched items were marked fixed, never claiming compliance', () => {
    expect(draftResponse(matches[0], { 'p1-smoke': 'fixed' }, sheetOf)).toBe('Revised. See sheet A2.1.')
    expect(draftResponse(matches[1], {}, sheetOf)).toBe('')
    expect(draftResponse(matches[2], {}, sheetOf)).toBe('')
    for (const m of matches) expect(draftResponse(m, { 'p1-smoke': 'fixed', 'p2-egress': 'fixed' }, sheetOf)).not.toMatch(/compl(y|ies|iant)/i)
  })

  it('suggests the sheets from the matched findings, and the user can override response and sheets', () => {
    const rows = responseRows(matches, { [matches[1].comment]: { text: 'Window W3 enlarged to 5.7 sq ft net clear.', sheets: 'A3.1, A5.0' } }, { 'p1-smoke': 'fixed' }, sheetOf)
    expect(rows.map((r) => r.n)).toEqual([1, 2, 3])
    expect(rows[0]).toMatchObject({ response: 'Revised. See sheet A2.1.', sheets: 'A2.1' })
    expect(rows[1]).toMatchObject({ response: 'Window W3 enlarged to 5.7 sq ft net clear.', sheets: 'A3.1, A5.0' })
    expect(rows[2]).toMatchObject({ response: '', sheets: '' })
    expect(missingResponses(rows)).toEqual([3])
  })

  it('writes the letter text with every comment, response and sheet, and flags missing responses', () => {
    const rows = responseRows(matches, {}, { 'p1-smoke': 'fixed' }, sheetOf)
    const t = responseLetterText({ project: 'Smith Residence', address: '1 Main St', permitNo: 'B26-0042', round: 2, date: 'December 5, 2026', rows, firm: { firm: 'Example Design', license: 'C-123' } })
    expect(t).toContain('Response to plan check comments')
    expect(t).toContain('Permit B26-0042')
    expect(t).toContain('1. Show smoke alarm locations in each bedroom.')
    expect(t).toContain('Response: Revised. See sheet A2.1.')
    expect(t).toContain('Response needed')
    expect(t).toContain('Example Design')
    expect(t).not.toMatch(/Golden Permit/)
  })
})
