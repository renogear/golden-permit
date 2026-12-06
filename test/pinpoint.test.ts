/* Pinpointing: underline the exact text a finding read and highlight the drawn line it is about. */
import { describe, expect, it } from 'vitest'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { dimensionLines, roomFromWalls, spanningDims, wallCandidates, type Seg } from '../src/lib/vectors'
import { charRect, dimensionLine, findText, openingNear } from '../src/lib/pinpoint'
import { runPlan, closeEngine } from '../eval/engine'
import type { TextItem } from '../src/lib/types'

const S = (x1: number, y1: number, x2: number, y2: number, fill = false): Seg => ({ x1, y1, x2, y2, w: 0.5, fill, dash: false })
const box = (x: number, y: number, w: number, h: number, fill = false) => [S(x, y, x + w, y, fill), S(x + w, y, x + w, y + h, fill), S(x + w, y + h, x, y + h, fill), S(x, y + h, x, y, fill)]
const T = (str: string, x: number, y: number, w: number, h = 8): TextItem => ({ str, x, y, w, h }) as TextItem
const F = 18 // points per foot at 1/4" = 1'-0"

describe('room finder', () => {
  // A 10 x 12 ft room, single-line walls, with a 5 x 2.5 ft tub drawn inside near the label
  const room = box(100, 100, 10 * F, 12 * F)
  const tub = box(100 + 2 * F, 100 + 4 * F, 5 * F, 2.5 * F)
  const label = { x: 100 + 4 * F, y: 100 + 8 * F, w: 40, h: 8 }

  it('takes the walls that match the stated size, not the fixture nearest the label', () => {
    const wb = roomFromWalls(wallCandidates([...room, ...tub], F), label, F, { w: 10, d: 12 })!
    expect(wb).toBeDefined()
    expect(wb.rect.x).toBeCloseTo(100, 0)
    expect(wb.rect.y).toBeCloseTo(100, 0)
    expect(wb.rect.w / F).toBeCloseTo(10, 1)
    expect(wb.rect.h / F).toBeCloseTo(12, 1)
  })

  it('returns nothing when the drawing does not match the stated size', () => {
    expect(roomFromWalls(wallCandidates(room, F), label, F, { w: 14, d: 16 })).toBeUndefined()
    expect(roomFromWalls(wallCandidates(room, F), label, F, {})).toBeUndefined()
  })

  it('accepts the size in either orientation', () => {
    expect(roomFromWalls(wallCandidates(room, F), label, F, { w: 12, d: 10 })).toBeDefined()
  })

  it('never reaches past a filled wall or swallows another sized room', () => {
    // a 6 ft room behind a filled wall, plus a far line that would make the stated 10 ft
    const near = [...box(100, 100, 6 * F, 8 * F, true), S(100 + 10 * F, 60, 100 + 10 * F, 100 + 10 * F)]
    const lbl = { x: 100 + 2 * F, y: 100 + 3 * F, w: 30, h: 8 }
    expect(roomFromWalls(wallCandidates(near, F), lbl, F, { w: 10, d: 8 }, { hard: new Set(near.filter((s) => s.fill)) })).toBeUndefined()
    const wb = roomFromWalls(wallCandidates(room, F), label, F, { w: 10, d: 12 }, { others: [{ x: 100 + 5 * F, y: 100 + 2 * F }] })
    expect(wb).toBeUndefined()
  })
})

describe('dimension lines', () => {
  const texts = [
    { str: '7\'-6"', ft: 7.5, x: 550, y: 950, w: 20, h: 7 }, // above a 7.5 ft horizontal line
    { str: '8\'-0"', ft: 8, x: 440, y: 870, w: 22, h: 7 }, // horizontal text left of an 8 ft vertical line
    { str: '12\'-0"', ft: 12, x: 700, y: 950, w: 22, h: 7 }, // beside a line that is only 5 ft long: not its dimension
  ]
  const segs = [S(500, 960, 500 + 7.5 * F, 960), S(470, 802, 470, 802 + 8 * F), S(690, 960, 690 + 5 * F, 960)]
  it('pairs each text with the line it labels only when the drawn length matches', () => {
    const d = dimensionLines(segs, texts, F)
    expect(d.map((k) => k.ft).sort()).toEqual([7.5, 8])
  })
  it('gives a room the dimension lines that span it', () => {
    const sp = spanningDims(dimensionLines(segs, texts, F), { x: 540, y: 860, w: 60, h: 10 }, F)
    expect(sp.w?.ft).toBe(7.5)
    expect(sp.d?.ft).toBe(8)
  })
})

describe('text pinpoint', () => {
  it('locates part of a text run', () => {
    const it = T('BEDROOM 2 9\'-0" x 7\'-6"', 100, 100, 200)
    const r = charRect(it, 10, it.str.length)
    expect(r.x).toBeGreaterThan(170)
    expect(r.x + r.w).toBeCloseTo(300, 0)
  })

  it('finds a quote inside the finding region, preferring it over a copy elsewhere', () => {
    const items = [T('2016 CRC R314', 50, 50, 80), T('See 2016 CRC R314 for alarms', 400, 400, 160)]
    const m = findText(items, '2016 CRC R314', [{ x: 390, y: 390, w: 200, h: 30 }])!
    expect(m.kind).toBe('text')
    expect(m.kind === 'text' && m.rect.x).toBeGreaterThan(400)
    expect(m.kind === 'text' && m.str).toBe('2016 CRC R314')
  })

  it('matches whole tokens only (a tag "C" is not the C in "CLG.")', () => {
    const items = [T('9\'-0" CLG.', 100, 100, 40), T('C', 160, 100, 5)]
    const m = findText(items, 'C', [{ x: 90, y: 90, w: 90, h: 30 }])!
    expect(m.kind === 'text' && m.rect.x).toBe(160)
  })

  it('makes no mark when the quote is nowhere in the region', () => {
    expect(findText([T('2016 CRC', 50, 50, 50)], '2016 CRC', [{ x: 400, y: 400, w: 50, h: 20 }])).toBeNull()
  })
})

describe('line pinpoint', () => {
  it('finds the dimension line a dimension string labels', () => {
    const text = { x: 200, y: 92, w: 30, h: 8 }
    const m = dimensionLine([S(100, 100, 400, 100), S(100, 160, 400, 160), S(205, 40, 205, 90)], text, false)!
    expect(m).toMatchObject({ kind: 'line', role: 'dimension', y1: 100 })
  })

  it('finds a window opening in the wall band next to its tag', () => {
    // exterior wall 6 in thick (faces at y=100 and y=109), glazing lines inside it from x=200 to x=254 (3 ft)
    const faces = [S(50, 100, 500, 100), S(50, 109, 500, 109)]
    const glass = [S(200, 103, 254, 103), S(200, 106, 254, 106)]
    const m = openingNear([...faces, ...glass], faces, { x: 220, y: 120, w: 8, h: 8 }, F)!
    expect(m).toMatchObject({ kind: 'line', role: 'opening' })
    expect(m.kind === 'line' && [m.x1, m.x2]).toEqual([200, 254])
  })
})

describe('window drawn as a box with one glazing line', () => {
  it('uses the full wall thickness, not the glazing line, as the band', () => {
    // vertical wall faces at x=1005 and x=1014 (6 in); window box 1005-1014 from y=704 to 740 with a center line at 1009.5
    const faces = [S(1005, 326, 1005, 866), S(1014, 326, 1014, 866), S(1009.5, 704, 1009.5, 740)]
    const m = openingNear([...faces, S(1005, 704, 1014, 704), S(1005, 740, 1014, 740)], faces, { x: 1025, y: 718, w: 5, h: 6 }, F)!
    expect(m).toMatchObject({ kind: 'line', role: 'opening', y1: 704, y2: 740 })
  })
})

describe('end to end on a CAD-style PDF', () => {
  it('marks a small bedroom by its walls, label and size instead of a cloud', async () => {
    const d = await PDFDocument.create()
    const p = d.addPage([1224, 792])
    const font = await d.embedFont(StandardFonts.Helvetica)
    const H = 792
    const line = (x1: number, y1: number, x2: number, y2: number) => p.drawLine({ start: { x: x1, y: H - y1 }, end: { x: x2, y: H - y2 }, thickness: 0.5, color: rgb(0, 0, 0) })
    // Bedroom 2: 8'-0" x 6'-6" (52 sq ft), drawn to scale with single-line walls
    const [x0, y0, w, h] = [300, 300, 8 * F, 6.5 * F]
    line(x0, y0, x0 + w, y0); line(x0 + w, y0, x0 + w, y0 + h); line(x0 + w, y0 + h, x0, y0 + h); line(x0, y0 + h, x0, y0)
    // a 2 x 3 ft closet box drawn inside
    line(x0 + 5 * F, y0, x0 + 5 * F, y0 + 3 * F); line(x0 + 5 * F, y0 + 3 * F, x0 + w, y0 + 3 * F)
    const text = (s: string, x: number, y: number, size = 8) => p.drawText(s, { x, y: H - y - size, size, font })
    text('BEDROOM 2', x0 + 20, y0 + 50)
    text('8\'-0" x 6\'-6"', x0 + 20, y0 + 61, 6)
    text('FLOOR PLAN', 900, 700, 10)
    text('SCALE: 1/4" = 1\'-0"', 900, 714, 7)
    const file = join(mkdtempSync(join(tmpdir(), 'gp-')), 'cad.pdf')
    writeFileSync(file, await d.save())
    try {
      const run = await runPlan(file, { juris: 'California', kind: 'new' })
      const f = (run.derived as { sheets: { findings: import('../src/lib/types').Finding[] }[] }).sheets[0].findings.find((x) => x.id === 'p1-r304-1-Bedroom 2')!
      expect(f).toBeDefined()
      const walls = f.marks!.filter((m) => m.kind === 'line' && m.role === 'wall')
      expect(walls).toHaveLength(4)
      const xs = walls.flatMap((m) => (m.kind === 'line' ? [m.x1, m.x2] : []))
      expect(Math.min(...xs)).toBeCloseTo(x0, 0)
      expect(Math.max(...xs)).toBeCloseTo(x0 + w, 0) // the room's wall, not the closet's
      const texts = f.marks!.filter((m) => m.kind === 'text').map((m) => (m.kind === 'text' ? m.str : ''))
      expect(texts).toContain('BEDROOM 2')
      expect(texts.some((s) => s.includes('6\'-6"'))).toBe(true)
    } finally {
      await closeEngine()
    }
  }, 60000)
})
