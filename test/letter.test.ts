import { describe, expect, it } from 'vitest'
import { commentText } from '../src/lib/letter'

describe('correction letter wording', () => {
  it('reads like a reviewer’s comment, cites the edition, and never says the plans comply', () => {
    const t = commentText({ id: 'p1-r304-1-Bedroom 2', topic: 'area', page: 1, severity: 'critical', title: 'Bedroom 2 is smaller than a habitable room may be', code: 'CRC R312.1', codeTitle: 'Minimum habitable room area', measured: '67.5 sq ft', required: '70 sq ft minimum', why: '', fix: '', regions: [], rule: { id: 'ca-crc/room-area', title: '', code: 'CRC R312.1', edition: '2025 California Residential Code', jurisdiction: 'California', sources: [], status: 'verified' } })
    expect(t).toBe('Bedroom 2 is smaller than a habitable room may be. On the plan: 67.5 sq ft. Required: 70 sq ft minimum. CRC R312.1 (2025 California Residential Code). Revise.')
    expect(t).not.toMatch(/compl(y|ies|iant)/i)
  })
  it('asks to confirm, not revise, when the item needs review', () => {
    expect(commentText({ id: 'x', topic: 'egress', page: 1, severity: 'major', verdict: 'NEEDS_REVIEW', title: 'Window likely too small', code: 'CRC R319.2.1', codeTitle: '', why: '', fix: '', regions: [] })).toMatch(/Confirm\.$/)
  })
})
