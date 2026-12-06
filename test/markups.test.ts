/* Markup export: findings become standard PDF annotations that Bluebeam, Acrobat and pdf.js list as markups. */
import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { buildMarkupPdf, markupsCsv, markText, type MarkupMark } from '../src/lib/markups'
import type { Finding } from '../src/lib/types'

async function blankPdf(pages = 2) {
  const d = await PDFDocument.create()
  for (let i = 0; i < pages; i++) d.addPage([1224, 792]) // 17x11 sheet
  return d.save()
}

async function annotsOf(bytes: Uint8Array, page: number) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise
  const p = await doc.getPage(page)
  return p.getAnnotations()
}

const f = (over: Partial<Finding> = {}): Finding => ({
  id: 'p1-r310', page: 1, topic: 'egress', severity: 'major', verdict: 'FAIL', title: 'Bedroom 2 escape window too small', code: 'CRC R310.2.1', codeTitle: 'Emergency escape opening size',
  measured: 'Window W3: 4.2 sq ft net clear', required: '5.7 sq ft net clear', why: 'Each sleeping room needs an escape opening.', fix: 'Use a larger window.', regions: [{ x: 100, y: 100, w: 50, h: 40 }], confidence: 0.9, ...over,
})

describe('markup export', () => {
  it('writes cloud markups with the finding text onto the right pages', async () => {
    const marks: MarkupMark[] = [
      { page: 1, rect: [100, 600, 150, 640], severity: 'major', subject: 'Golden Permit: Major', contents: markText(f(), 1), id: 'p1-r310' },
      { page: 2, rect: [10, 10, 60, 60], severity: 'critical', subject: 'Golden Permit: Critical', contents: '2. Smoke alarm missing', id: 'p2-smoke' },
    ]
    const out = await buildMarkupPdf(await blankPdf(), marks)
    const a1 = await annotsOf(out, 1)
    const a2 = await annotsOf(out, 2)
    expect(a1).toHaveLength(1)
    expect(a1[0].subtype).toBe('Square')
    expect(a1[0].contentsObj.str).toContain('Bedroom 2 escape window too small')
    expect(a1[0].contentsObj.str).toContain('CRC R310.2.1')
    expect(a1[0].titleObj.str).toBe('Golden Permit')
    expect(a1[0].rect.map(Math.round)).toEqual([100, 600, 150, 640])
    expect(a2[0].contentsObj.str).toContain('Smoke alarm missing')
  })

  it('keeps existing annotations and adds notes for findings without a location', async () => {
    const out1 = await buildMarkupPdf(await blankPdf(1), [{ page: 1, rect: [1, 1, 2, 2], severity: 'minor', subject: 's', contents: 'first', id: 'a' }])
    const out2 = await buildMarkupPdf(out1, [{ page: 1, note: true, rect: [20, 760, 40, 780], severity: 'minor', subject: 's', contents: 'set-level item', id: 'b' }])
    const a = await annotsOf(out2, 1)
    expect(a.map((x: { subtype: string }) => x.subtype).sort()).toEqual(['Square', 'Text'])
  })

  it('writes exact marks as grouped Underline and Line markups', async () => {
    const base = { page: 1, severity: 'major' as const, subject: 'Golden Permit: Major', group: 'p1-r304' }
    const marks: MarkupMark[] = [
      { ...base, id: 'p1-r304-m0', contents: '1. Bedroom 2 is under 70 sq ft', rect: [100, 600, 160, 610], quad: [100, 610, 160, 610, 100, 600, 160, 600] },
      { ...base, id: 'p1-r304-m1', contents: '1. (continued) Bedroom 2 is under 70 sq ft', rect: [97, 497, 253, 503], line: [100, 500, 250, 500] },
    ]
    const a = await annotsOf(await buildMarkupPdf(await blankPdf(1), marks), 1)
    const ul = a.find((x: { subtype: string }) => x.subtype === 'Underline')
    const ln = a.find((x: { subtype: string }) => x.subtype === 'Line')
    expect(ul.quadPoints).toBeDefined()
    expect(ul.contentsObj.str).toContain('under 70 sq ft')
    expect(ln.lineCoordinates.map(Math.round)).toEqual([100, 500, 250, 500])
    expect(ln.inReplyTo).toBe(ul.id) // grouped: one item in the markups list
    expect(ln.replyType).toBe('Group')
  })

  it('never says the plans comply, and states the verdict', () => {
    const t = markText(f({ verdict: 'NEEDS_REVIEW' }), 3)
    expect(t).toMatch(/^3\. /)
    expect(t).toContain('Needs review')
    expect(t).not.toMatch(/compl(y|ies|iant)/i)
  })

  it('exports a CSV with one row per finding, quoted safely', () => {
    const csv = markupsCsv([{ f: f({ title: 'Window "W3", too small' }), n: 1, sheet: 'A2.1', status: 'open' }])
    const [head, row] = csv.trim().split('\n')
    expect(head).toBe('Number,Sheet,Page,Severity,Verdict,Title,Code,On the plan,Required,How to fix,Confidence,Status')
    expect(row).toContain('"Window ""W3"", too small"')
    expect(row).toContain('A2.1')
    expect(row).toContain('90%')
  })

  it('neutralises spreadsheet formulas in CSV cells', () => {
    const csv = markupsCsv([{ f: f({ title: '=HYPERLINK("x")' }), n: 1, sheet: 'A1', status: 'open' }])
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
  })
})
