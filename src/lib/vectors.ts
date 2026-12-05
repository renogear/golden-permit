/* Vector lines from CAD PDFs.
   CAD plots keep walls, dimension lines, door and window symbols as vector paths. This turns a page's
   operator list into straight segments in sheet coordinates (the viewport at scale 1, y down), so findings
   can point at the actual line, not a box around it. Curves (door swings) are skipped.
   pdf.js 5+ packs each path as one Float32Array of commands: 0 moveTo x y, 1 lineTo x y,
   2 curveTo x1 y1 x2 y2 x y, 3 quadraticCurveTo x1 y1 x y, 4 closePath. */
import type { Rect } from './types'

export type Seg = { x1: number; y1: number; x2: number; y2: number; /** line width in sheet units */ w: number; fill: boolean; dash: boolean }

type M = number[] // [a b c d e f]
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
const apply = (m: M, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

export type Ops = Record<string, number>

/** Segments from an operator list. vp is the viewport transform at scale 1. Capped so a huge hatch can't stall the page. */
export function extractSegments(fnArray: number[], argsArray: unknown[], OPS: Ops, vp: M, max = 60000): Seg[] {
  const out: Seg[] = []
  const stack: { ctm: M; lw: number; dash: boolean }[] = []
  let ctm: M = [1, 0, 0, 1, 0, 0]
  let lw = 1, dash = false
  const paintOps = new Set([OPS.stroke, OPS.closeStroke, OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke])
  const fillOps = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke])
  for (let i = 0; i < fnArray.length && out.length < max; i++) {
    const fn = fnArray[i], args = argsArray[i] as unknown[]
    if (fn === OPS.save) stack.push({ ctm, lw, dash })
    else if (fn === OPS.restore) {
      const s = stack.pop()
      if (s) ({ ctm, lw, dash } = s)
    } else if (fn === OPS.transform) ctm = mul(ctm, args as M)
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push({ ctm, lw, dash })
      const m = args?.[0] as M | null
      if (m && m.length === 6) ctm = mul(ctm, Array.from(m))
    } else if (fn === OPS.paintFormXObjectEnd) {
      const s = stack.pop()
      if (s) ({ ctm, lw, dash } = s)
    } else if (fn === OPS.setLineWidth) lw = Number(args?.[0] ?? 1)
    else if (fn === OPS.setDash) dash = Array.isArray(args?.[0]) && (args[0] as number[]).length > 0
    else if (fn === OPS.setGState) {
      for (const [k, v] of (args?.[0] as [string, unknown][]) ?? []) {
        if (k === 'LW') lw = Number(v)
        if (k === 'D') dash = Array.isArray((v as unknown[])?.[0]) && ((v as unknown[])[0] as number[]).length > 0
      }
    } else if (fn === OPS.constructPath) {
      const paint = args?.[0] as number
      if (!paintOps.has(paint)) continue // clipping or no-op paths
      const data = (args?.[1] as (Float32Array | null)[] | undefined)?.[0]
      if (!data) continue
      const full = mul(vp, ctm)
      const scale = Math.sqrt(Math.abs(full[0] * full[3] - full[1] * full[2]))
      const w = Math.max(lw, 0) * scale
      const fill = fillOps.has(paint)
      let cx = 0, cy = 0, sx = 0, sy = 0
      const push = (x1: number, y1: number, x2: number, y2: number) => {
        const [a, b] = apply(full, x1, y1), [c, d] = apply(full, x2, y2)
        if (Math.hypot(c - a, d - b) > 0.05) out.push({ x1: a, y1: b, x2: c, y2: d, w, fill, dash })
      }
      for (let k = 0; k < data.length; ) {
        const op = data[k++]
        if (op === 0) (cx = sx = data[k++]), (cy = sy = data[k++])
        else if (op === 1) {
          const x = data[k++], y = data[k++]
          push(cx, cy, x, y)
          ;(cx = x), (cy = y)
        } else if (op === 2) (k += 4), (cx = data[k++]), (cy = data[k++])
        else if (op === 3) (k += 2), (cx = data[k++]), (cy = data[k++])
        else if (op === 4) {
          push(cx, cy, sx, sy)
          ;(cx = sx), (cy = sy)
        } else break // unknown command: stop reading this path
      }
    }
  }
  return out
}

/* ---------- geometry helpers used to point at things ---------- */

export const isH = (s: Seg, tol = 0.02) => Math.abs(s.y2 - s.y1) <= tol * Math.max(1, Math.abs(s.x2 - s.x1))
export const isV = (s: Seg, tol = 0.02) => Math.abs(s.x2 - s.x1) <= tol * Math.max(1, Math.abs(s.y2 - s.y1))
export const len = (s: Seg) => Math.hypot(s.x2 - s.x1, s.y2 - s.y1)

/** Wall faces: straight lines with a parallel partner one wall-thickness away (3" to 14" at the drawing's
    scale) along at least 9". Pairs separate walls from counters, furniture, dimension and hatch lines,
    which are drawn at the same weight on many CAD plots. */
export function wallFaces(segs: Seg[], ptPerFt: number): Seg[] {
  const min = ptPerFt * 1, lo = ptPerFt * 0.25, hi = ptPerFt * 1.17, overlapMin = ptPerFt * 0.75
  const hs = segs.filter((s) => !s.dash && isH(s) && len(s) >= min).map((s) => ({ s, c: (s.y1 + s.y2) / 2, a: Math.min(s.x1, s.x2), b: Math.max(s.x1, s.x2) }))
  const vs = segs.filter((s) => !s.dash && isV(s) && len(s) >= min).map((s) => ({ s, c: (s.x1 + s.x2) / 2, a: Math.min(s.y1, s.y2), b: Math.max(s.y1, s.y2) }))
  const out = new Set<Seg>()
  for (const group of [hs, vs]) {
    group.sort((p, q) => p.c - q.c)
    for (let i = 0; i < group.length; i++)
      for (let j = i + 1; j < group.length && group[j].c - group[i].c <= hi; j++) {
        const d = group[j].c - group[i].c
        if (d < lo) continue
        if (Math.min(group[i].b, group[j].b) - Math.max(group[i].a, group[j].a) >= overlapMin) (out.add(group[i].s), out.add(group[j].s))
      }
  }
  return [...out]
}

export type Hit = { seg: Seg; at: number }

/** Nearest wall face crossed by a ray from (x, y). */
export function cast(faces: Seg[], x: number, y: number, dir: 'left' | 'right' | 'up' | 'down', maxDist: number): Hit | null {
  let best: Hit | null = null
  for (const s of faces) {
    if (dir === 'left' || dir === 'right') {
      if (!isV(s)) continue
      if (y < Math.min(s.y1, s.y2) || y > Math.max(s.y1, s.y2)) continue
      const d = dir === 'right' ? s.x1 - x : x - s.x1
      if (d > 0.5 && d < maxDist && (!best || d < best.at)) best = { seg: s, at: d }
    } else {
      if (!isH(s)) continue
      if (x < Math.min(s.x1, s.x2) || x > Math.max(s.x1, s.x2)) continue
      const d = dir === 'down' ? s.y1 - y : y - s.y1
      if (d > 0.5 && d < maxDist && (!best || d < best.at)) best = { seg: s, at: d }
    }
  }
  return best
}

export type WallBox = { rect: Rect; walls: Record<'left' | 'right' | 'up' | 'down', Seg> }

/** Lines that can be walls: solid, axis-aligned, at least 2 ft long. Paired faces (double-line walls)
    and single-line partitions both qualify; the stated room size decides which ones bound the room. */
export function wallCandidates(segs: Seg[], ptPerFt: number): Seg[] {
  return segs.filter((s) => !s.dash && (isH(s) || isV(s)) && len(s) >= ptPerFt * 2)
}

/** Every line a ray crosses, nearest first. */
function castAll(lines: Seg[], x: number, y: number, dir: 'left' | 'right' | 'up' | 'down', maxDist: number): Hit[] {
  const out: Hit[] = []
  for (const s of lines) {
    if (dir === 'left' || dir === 'right') {
      if (!isV(s) || y < Math.min(s.y1, s.y2) || y > Math.max(s.y1, s.y2)) continue
      const d = dir === 'right' ? s.x1 - x : x - s.x1
      if (d > 0.5 && d < maxDist) out.push({ seg: s, at: d })
    } else {
      if (!isH(s) || x < Math.min(s.x1, s.x2) || x > Math.max(s.x1, s.x2)) continue
      const d = dir === 'down' ? s.y1 - y : y - s.y1
      if (d > 0.5 && d < maxDist) out.push({ seg: s, at: d })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

/** The room a label sits in, bounded by the lines whose spacing matches the size the plan states for it.
    Three parallel rays per side (a door can let one escape); a wall must be crossed by two of them.
    Fixtures, casework and door swings sit inside rooms too, so the nearest line is not trusted: of all the
    lines crossed, the pair closest to the label whose spacing is within 8% (at least 9 in) of the stated
    dimension wins. With no stated size, or no pair that fits, nothing is returned: a wrong wall is worse than none. */
export function roomFromWalls(
  lines: Seg[], label: Rect, ptPerFt: number, expect?: { w?: number; d?: number },
  guard: { hard?: Set<Seg>; others?: { x: number; y: number }[] } = {},
): WallBox | undefined {
  if (!expect?.w || !expect?.d) return undefined
  const cx = label.x + label.w / 2, cy = label.y + label.h / 2
  const off = ptPerFt * 2, maxDist = ptPerFt * 40
  // candidate walls on one side: positions crossed by at least two of the three rays
  const side = (dir: 'left' | 'right' | 'up' | 'down') => {
    const rays = [-off, 0, off].map((o) => (dir === 'left' || dir === 'right' ? castAll(lines, cx, cy + o, dir, maxDist) : castAll(lines, cx + o, cy, dir, maxDist)))
    const tol = Math.max(1, ptPerFt * 0.05)
    const found: Hit[] = []
    for (const h of rays.flat()) {
      if (found.some((f) => Math.abs(f.at - h.at) <= tol)) continue
      const n = rays.filter((r) => r.some((x) => Math.abs(x.at - h.at) <= tol)).length
      if (n >= 2) found.push(h)
    }
    found.sort((a, b) => a.at - b.at)
    // a double-line wall is a real wall: the room can't extend past it to reach a stated size
    const k = guard.hard ? found.findIndex((h) => guard.hard!.has(h.seg)) : -1
    return (k >= 0 ? found.slice(0, k + 1) : found).slice(0, 12)
  }
  const L = side('left'), R = side('right'), U = side('up'), D = side('down')
  const fits = (span: number, ft: number) => Math.abs(span / ptPerFt - ft) <= Math.max(0.08 * ft, 0.75)
  const pair = (A: Hit[], B: Hit[], ft: number) => {
    let best: [Hit, Hit] | null = null
    for (const a of A) for (const b of B) if (fits(a.at + b.at, ft) && (!best || a.at + b.at < best[0].at + best[1].at)) best = [a, b]
    return best
  }
  const pad = ptPerFt * 0.25
  for (const [across, down] of [[expect.w, expect.d], [expect.d, expect.w]]) {
    const h = pair(L, R, across), v = pair(U, D, down)
    if (!h || !v) continue
    const rect = { x: cx - h[0].at, y: cy - v[0].at, w: h[0].at + h[1].at, h: v[0].at + v[1].at }
    // another room's name inside the box means the box is two rooms
    if (guard.others?.some((p) => p.x > rect.x + pad && p.x < rect.x + rect.w - pad && p.y > rect.y + pad && p.y < rect.y + rect.h - pad)) continue
    return { rect, walls: { left: h[0].seg, right: h[1].seg, up: v[0].seg, down: v[1].seg } }
  }
  return undefined
}

export type DimLine = { text: Rect & { str: string; src?: unknown }; ft: number; seg: Seg; horiz: boolean }

/** Dimension strings paired with the line each one labels, kept only where the line's drawn length at the
    sheet's scale matches the number written on it (within 5%, at least 3 in). A text that sits beside a line
    of the wrong length is not that line's dimension. */
export function dimensionLines(segs: Seg[], texts: (Rect & { str: string; ft: number; src?: unknown })[], ptPerFt: number): DimLine[] {
  const lines = segs.filter((s) => !s.fill && (isH(s) || isV(s)) && len(s) >= ptPerFt * 1.5)
  const out: DimLine[] = []
  for (const t of texts) {
    const cx = t.x + t.w / 2, cy = t.y + t.h / 2, th = Math.min(t.w, t.h)
    const fits = (s: Seg) => Math.abs(len(s) / ptPerFt - t.ft) <= Math.max(0.05 * t.ft, 0.25)
    let best: { s: Seg; d: number } | null = null
    for (const s of lines) {
      if (!fits(s)) continue
      let d: number
      if (isH(s)) {
        if (cx < Math.min(s.x1, s.x2) || cx > Math.max(s.x1, s.x2)) continue
        d = Math.abs(s.y1 - cy)
      } else {
        if (cy < Math.min(s.y1, s.y2) || cy > Math.max(s.y1, s.y2)) continue
        d = Math.max(0, s.x1 - (t.x + t.w), t.x - s.x1) // gap between the text and the line
      }
      if (d <= th * 1.8 && (!best || d < best.d)) best = { s, d }
    }
    if (best) out.push({ text: t, ft: t.ft, seg: best.s, horiz: isH(best.s) })
  }
  return out
}

/** The horizontal and vertical dimension lines that span a room label: the nearest of each whose extent
    covers the label's center, within 25 ft of it. */
export function spanningDims(dims: DimLine[], label: Rect, ptPerFt: number): { w?: DimLine; d?: DimLine } {
  const cx = label.x + label.w / 2, cy = label.y + label.h / 2, reach = ptPerFt * 25
  const pick = (horiz: boolean) =>
    dims
      .filter((k) => k.horiz === horiz)
      .filter((k) => (horiz ? cx >= Math.min(k.seg.x1, k.seg.x2) && cx <= Math.max(k.seg.x1, k.seg.x2) : cy >= Math.min(k.seg.y1, k.seg.y2) && cy <= Math.max(k.seg.y1, k.seg.y2)))
      .map((k) => ({ k, d: horiz ? Math.abs(k.seg.y1 - cy) : Math.abs(k.seg.x1 - cx) }))
      .filter((x) => x.d <= reach)
      .sort((a, b) => a.d - b.d)[0]?.k
  return { w: pick(true), d: pick(false) }
}
