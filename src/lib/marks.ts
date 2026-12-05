/* Shared geometry for exact marks (viewer, report image, Bluebeam export). */
import type { Mark, Rect } from './types'

/** The box a mark occupies, padded. */
export function markBox(m: Mark, pad = 0): Rect {
  if (m.kind === 'text') return { x: m.rect.x - pad, y: m.rect.y - pad, w: m.rect.w + 2 * pad, h: m.rect.h + 2 * pad }
  const x = Math.min(m.x1, m.x2), y = Math.min(m.y1, m.y2)
  return { x: x - pad, y: y - pad, w: Math.abs(m.x2 - m.x1) + 2 * pad, h: Math.abs(m.y2 - m.y1) + 2 * pad }
}
export const markBoxes = (ms: Mark[], pad = 0) => ms.map((m) => markBox(m, pad))

export type Spot = { rect: Rect; label: string }

const gapBetween = (a: Rect, b: Rect) => Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w), a.y - (b.y + b.h), b.y - (a.y + a.h))
const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}
const markLabel = (m: Mark) => (m.kind === 'text' ? m.str : m.role === 'wall' ? 'Walls' : m.role === 'dimension' ? 'Dimension line' : 'Window opening')

/** The places on the sheet a finding is about, in the order to visit them: marks that sit within `gap`
    points of each other form one spot (a room's label, size and walls; a run of notes); the spot holding the
    first mark comes first, then top to bottom. With no marks, each cloud is a spot. */
export function spotsOf(f: { marks?: Mark[]; regions: Rect[] }, gap = 48): Spot[] {
  if (!f.marks?.length) return f.regions.map((r) => ({ rect: r, label: '' }))
  let groups = f.marks.map((m, i) => ({ rect: markBox(m), first: i === 0, label: m.kind === 'text' ? markLabel(m) : '', fallback: markLabel(m) }))
  for (let merged = true; merged; ) {
    merged = false
    outer: for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++)
        if (gapBetween(groups[i].rect, groups[j].rect) <= gap) {
          const a = groups[i], b = groups[j]
          groups[i] = { rect: union(a.rect, b.rect), first: a.first || b.first, label: a.label || b.label, fallback: a.fallback }
          groups.splice(j, 1)
          merged = true
          break outer
        }
  }
  groups = groups.sort((a, b) => Number(b.first) - Number(a.first) || a.rect.y - b.rect.y || a.rect.x - b.rect.x)
  // a spot also takes in the finding's own regions that touch it (the empty box under a heading, the room
  // around its name), unless the region is sheet-sized
  const small = f.regions.filter((r) => r.w <= 600 && r.h <= 400)
  return groups.map((g) => ({ rect: small.filter((r) => gapBetween(r, g.rect) === 0).reduce(union, g.rect), label: g.label || g.fallback }))
}

/** The view (zoom and offset) that puts a spot in the middle of a cw x ch viewer, as close as it fits,
    up to 3x. `bottom` and `top` keep clear of the zoom controls and the place stepper. */
export function focusView(u: Rect, cw: number, ch: number, bottom = 70, top = 60): { z: number; tx: number; ty: number } {
  // at least ~2 ft of drawing (36 pt at 1/4" scale) around the spot, so it's seen in context
  const pad = Math.max(36, Math.max(u.w, u.h) * 0.12)
  const availH = Math.max(80, ch - bottom - top)
  const z = Math.min((cw - 32) / (u.w + 2 * pad), (availH - 16) / (u.h + 2 * pad), 3)
  return { z, tx: cw / 2 - (u.x + u.w / 2) * z, ty: top + availH / 2 - (u.y + u.h / 2) * z }
}
