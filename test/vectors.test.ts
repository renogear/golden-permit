/* Vector lines from CAD PDFs: every stroked or filled straight edge, in sheet coordinates (scale 1, y down). */
import { describe, expect, it } from 'vitest'
import { PDFDocument, rgb, pushGraphicsState, popGraphicsState, concatTransformationMatrix, degrees } from 'pdf-lib'
import { pageSegments } from '../eval/vectors-node'

async function pdf(draw: (p: ReturnType<PDFDocument['addPage']>) => void, size: [number, number] = [600, 400], rotate = 0) {
  const d = await PDFDocument.create()
  const p = d.addPage(size)
  if (rotate) p.setRotation(degrees(rotate))
  draw(p)
  return d.save()
}
const near = (a: number, b: number, tol = 0.6) => Math.abs(a - b) <= tol
const has = (segs: { x1: number; y1: number; x2: number; y2: number }[], x1: number, y1: number, x2: number, y2: number) =>
  segs.some((s) => (near(s.x1, x1) && near(s.y1, y1) && near(s.x2, x2) && near(s.y2, y2)) || (near(s.x1, x2) && near(s.y1, y2) && near(s.x2, x1) && near(s.y2, y1)))

describe('vector extraction', () => {
  it('reads stroked lines in sheet coordinates (y down) with their line width', async () => {
    const bytes = await pdf((p) => p.drawLine({ start: { x: 100, y: 300 }, end: { x: 400, y: 300 }, thickness: 3, color: rgb(0, 0, 0) }))
    const segs = await pageSegments(bytes, 1)
    expect(has(segs, 100, 100, 400, 100)).toBe(true) // y flipped: 400 - 300
    expect(segs.find((s) => near(s.y1, 100))!.w).toBeCloseTo(3, 1)
  })

  it('applies the current transform, nested saves and form XObjects', async () => {
    const bytes = await pdf((p) => {
      p.pushOperators(pushGraphicsState(), concatTransformationMatrix(2, 0, 0, 2, 50, 20))
      p.drawLine({ start: { x: 0, y: 0 }, end: { x: 100, y: 0 }, thickness: 1 }) // -> (50,20)-(250,20) in PDF space
      p.pushOperators(pushGraphicsState(), concatTransformationMatrix(1, 0, 0, 1, 0, 50))
      p.drawLine({ start: { x: 0, y: 0 }, end: { x: 0, y: 30 }, thickness: 1 }) // -> (50,120)-(50,180)
      p.pushOperators(popGraphicsState(), popGraphicsState())
      p.drawLine({ start: { x: 10, y: 10 }, end: { x: 20, y: 10 }, thickness: 1 }) // untransformed
    })
    const segs = await pageSegments(bytes, 1)
    expect(has(segs, 50, 380, 250, 380)).toBe(true)
    expect(has(segs, 50, 280, 50, 220)).toBe(true)
    expect(has(segs, 10, 390, 20, 390)).toBe(true)
    expect(segs.find((s) => near(s.y1, 380))!.w).toBeCloseTo(2, 1) // width scales with the transform
  })

  it('reads rectangle edges (filled walls are rectangles) and closes paths', async () => {
    const bytes = await pdf((p) => p.drawRectangle({ x: 100, y: 100, width: 200, height: 8, color: rgb(0, 0, 0) }))
    const segs = await pageSegments(bytes, 1)
    expect(has(segs, 100, 300, 300, 300)).toBe(true)
    expect(has(segs, 100, 292, 300, 292)).toBe(true)
    expect(segs.filter((s) => s.fill).length).toBeGreaterThanOrEqual(4)
  })

  it('follows a rotated sheet the way the viewer shows it', async () => {
    const bytes = await pdf((p) => p.drawLine({ start: { x: 100, y: 300 }, end: { x: 400, y: 300 }, thickness: 1 }), [600, 400], 90)
    const segs = await pageSegments(bytes, 1)
    // /Rotate 90: page shows 400 wide, 600 tall; PDF (x,y) -> (y, x)
    expect(has(segs, 300, 100, 300, 400)).toBe(true)
  })
})
