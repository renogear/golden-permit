/* Pinpoint: what exactly is wrong on the sheet.
   For each finding, mark the characters it read (underlined) and, on vector PDFs, the drawn line it is about:
   a room's walls, the dimension line a size labels, the window opening an escape check found.
   Only marks we can stand behind are made; a finding with none keeps its cloud. */
import type { Finding, Mark, Rect, Room, TextItem } from './types'
import { isH, isV, len, type Seg } from './vectors'

/* Helvetica advance widths (per 1000 em) for ASCII: positions characters inside a text run
   well enough to underline part of it ("9'-0" x 7'-6"" inside "BEDROOM 2 9'-0" x 7'-6""). */
const W: Record<string, number> = {}
'0123456789'.split('').forEach((c) => (W[c] = 556))
Object.assign(W, { ' ': 278, '!': 278, '"': 355, '#': 556, $: 556, '%': 889, '&': 667, "'": 191, '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278, ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556, '@': 1015, '[': 278, '\\': 278, ']': 278, _: 556, '’': 222, '”': 333, '“': 333, '×': 584, x: 500, '°': 400 })
'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach((c, i) => (W[c] = [667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611][i]))
'abcdefghijklmnopqrstuvwxyz'.split('').forEach((c, i) => (W[c] = [556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500][i]))
const adv = (c: string) => W[c] ?? 556

/** The rectangle of characters [a, b) inside a text run. */
export function charRect(it: TextItem, a: number, b: number): Rect {
  const s = it.str
  const total = [...s].reduce((t, c) => t + adv(c), 0) || 1
  const before = [...s.slice(0, a)].reduce((t, c) => t + adv(c), 0) / total
  const span = [...s.slice(a, b)].reduce((t, c) => t + adv(c), 0) / total
  return it.vertical ? { x: it.x, y: it.y + it.h * before, w: it.w, h: it.h * span } : { x: it.x + it.w * before, y: it.y, w: it.w * span, h: it.h }
}

const norm = (s: string) => s.toUpperCase().replace(/[’‘]/g, "'").replace(/[”“″]/g, '"').replace(/[×X]/g, 'x').replace(/\s+/g, ' ').trim()
const inside = (p: { x: number; y: number }, r: Rect, pad = 0) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad
const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
const dist2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

/** Where a quoted string sits on the sheet: inside the finding's regions if it's there, else the closest copy. */
export function findText(items: TextItem[], quote: string, near: Rect[]): Mark | null {
  const q = norm(quote)
  if (q.length < 1) return null
  const hits: { it: TextItem; a: number; b: number }[] = []
  for (const it of items) {
    const n = norm(it.str)
    // whole tokens only: tag "C" must not match the C in "CLG.", nor "2016 CRC" the middle of "12016 CRCX"
    const word = (ch: string | undefined) => !!ch && /[A-Z0-9]/.test(ch)
    let i = -1
    for (let k = n.indexOf(q); k >= 0; k = n.indexOf(q, k + 1))
      if (!(word(q[0]) && word(n[k - 1])) && !(word(q[q.length - 1]) && word(n[k + q.length]))) { i = k; break }
    if (i < 0) {
      // the run is part of the quote (quotes can span several runs on one line)
      if (n.length >= 3 && q.includes(n)) hits.push({ it, a: 0, b: it.str.length })
      continue
    }
    // map the index in the normalized string back to the raw string (normalizing only collapses spaces)
    const raw = it.str.toUpperCase().replace(/\s+/g, ' ')
    const lead = it.str.length - it.str.trimStart().length
    i = Math.max(0, i + lead)
    hits.push({ it, a: Math.min(i, raw.length), b: Math.min(i + q.length, it.str.length) })
  }
  if (!hits.length) return null
  const inRegion = hits.filter((h) => near.some((r) => inside(center(h.it), r, Math.max(6, h.it.h))))
  const pool = inRegion.length ? inRegion : near.length ? [] : hits.length === 1 ? hits : []
  if (!pool.length) return null
  const c = near.length ? center(near[0]) : center(pool[0].it)
  const best = pool.sort((p, q2) => dist2(center(p.it), c) - dist2(center(q2.it), c))[0]
  return { kind: 'text', rect: charRect(best.it, best.a, best.b), str: best.it.str.slice(best.a, best.b) }
}

const textMark = (it: TextItem): Mark => ({ kind: 'text', rect: { x: it.x, y: it.y, w: it.w, h: it.h }, str: it.str.trim() })
const wall = (w: [number, number, number, number]): Mark => ({ kind: 'line', x1: w[0], y1: w[1], x2: w[2], y2: w[3], role: 'wall' })

const DIM_ONE = /^\s*\d{1,3}\s*['’′]\s*-?\s*\d{0,2}(\s*\d\/\d)?\s*["”″]?\s*$/

/** The dimension line a dimension string labels: a light line parallel to the text, just beside it,
    running at least the text's length past both sides of its middle. */
export function dimensionLine(segs: Seg[], t: Rect, vertical: boolean): Mark | null {
  const c = center(t), th = vertical ? t.w : t.h, tl = vertical ? t.h : t.w
  let best: { s: Seg; d: number } | null = null
  for (const s of segs) {
    if (vertical ? !isV(s) : !isH(s)) continue
    if (len(s) < tl * 1.1) continue
    const along = vertical ? [Math.min(s.y1, s.y2), Math.max(s.y1, s.y2)] : [Math.min(s.x1, s.x2), Math.max(s.x1, s.x2)]
    const mid = vertical ? c.y : c.x
    if (mid < along[0] || mid > along[1]) continue
    const off = vertical ? Math.abs(s.x1 - c.x) : Math.abs(s.y1 - c.y)
    if (off > th * 1.6) continue
    if (!best || off < best.d) best = { s, d: off }
  }
  return best ? { kind: 'line', x1: best.s.x1, y1: best.s.y1, x2: best.s.x2, y2: best.s.y2, role: 'dimension' } : null
}

/** A window opening near its tag: short lines inside the nearest wall band, parallel to the wall. */
export function openingNear(segs: Seg[], faces: Seg[], tag: Rect, ptPerFt: number): Mark | null {
  const c = center(tag)
  const reach = ptPerFt * 4
  // wall faces near the tag, nearest first; each is tried until one wall band holds glazing
  // (dimension and extension lines outside the wall pair up like faces too, so the nearest isn't trusted)
  const near: { s: Seg; d: number }[] = []
  for (const s of faces) {
    const h = isH(s)
    const [a, b] = h ? [Math.min(s.x1, s.x2), Math.max(s.x1, s.x2)] : [Math.min(s.y1, s.y2), Math.max(s.y1, s.y2)]
    const p = h ? c.x : c.y
    if (p < a - ptPerFt * 3 || p > b + ptPerFt * 3) continue
    const d = h ? Math.abs(s.y1 - c.y) : Math.abs(s.x1 - c.x)
    if (d <= reach) near.push({ s, d })
  }
  near.sort((x, y) => x.d - y.d)
  for (const face of near.slice(0, 6)) {
    const m = openingInBand(segs, faces, face.s, c, ptPerFt)
    if (m) return m
  }
  return null
}

function openingInBand(segs: Seg[], faces: Seg[], face: Seg, c: { x: number; y: number }, ptPerFt: number): Mark | null {
  const h = isH(face)
  const at = h ? face.y1 : face.x1
  const p = h ? c.x : c.y
  // the wall's other face: the farthest parallel face within a wall's thickness that runs past the tag
  // (a glazing line drawn down the middle of the window is parallel and close too, so nearest is wrong)
  const partner = faces
    .filter((s) => s !== face && (h ? isH(s) : isV(s)))
    .filter((s) => { const [a, b] = h ? [Math.min(s.x1, s.x2), Math.max(s.x1, s.x2)] : [Math.min(s.y1, s.y2), Math.max(s.y1, s.y2)]; return p >= a - ptPerFt * 3 && p <= b + ptPerFt * 3 })
    .map((s) => ({ s, d: (h ? s.y1 : s.x1) - at }))
    .filter((x) => Math.abs(x.d) >= ptPerFt * 0.25 && Math.abs(x.d) <= ptPerFt * 1.17)
    .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0]
  if (!partner) return null
  const lo = Math.min(at, at + partner.d), hi = Math.max(at, at + partner.d)
  const glass = segs.filter((s) => {
    if (h ? !isH(s) : !isV(s)) return false
    const off = h ? s.y1 : s.x1
    if (off <= lo + 0.4 || off >= hi - 0.4) return false // strictly inside the band: glazing, not the faces
    const L = len(s)
    if (L < ptPerFt * 1.25 || L > ptPerFt * 12) return false
    const m = h ? (s.x1 + s.x2) / 2 : (s.y1 + s.y2) / 2
    return Math.abs(m - p) <= ptPerFt * 6
  })
  if (!glass.length) return null
  // the glazing run closest to the tag
  const mid0 = (s: Seg) => (h ? (s.x1 + s.x2) / 2 : (s.y1 + s.y2) / 2)
  const g = glass.sort((a, b) => Math.abs(mid0(a) - p) - Math.abs(mid0(b) - p))[0]
  const mid = (lo + hi) / 2
  return h ? { kind: 'line', x1: Math.min(g.x1, g.x2), y1: mid, x2: Math.max(g.x1, g.x2), y2: mid, role: 'opening' } : { kind: 'line', x1: mid, y1: Math.min(g.y1, g.y2), x2: mid, y2: Math.max(g.y1, g.y2), role: 'opening' }
}

const ROOM_TOPICS = new Set(['area', 'width', 'ceiling', 'smoke', 'co', 'egress', 'hall', 'rooms'])

/** Sets f.marks on each finding. */
export function pinpoint(findings: Finding[], ctx: { items: TextItem[]; rooms: Room[]; segs?: Seg[]; faces?: Seg[]; ptPerFt?: number }) {
  const { items, rooms, segs, faces, ptPerFt } = ctx
  for (const f of findings) {
    // only findings placed on the sheet (numbering everywhere counts those; sheet-wide items stay notes)
    if (!f.regions.length) continue
    const marks: Mark[] = []
    const seen = new Set<string>()
    const add = (m: Mark | null) => {
      if (!m) return
      const k = m.kind === 'text' ? `t${m.rect.x.toFixed(1)},${m.rect.y.toFixed(1)},${m.str}` : `l${m.x1.toFixed(1)},${m.y1.toFixed(1)},${m.x2.toFixed(1)},${m.y2.toFixed(1)}`
      if (!seen.has(k)) (seen.add(k), marks.push(m))
    }
    // The room(s) the finding is about
    const fRooms = ROOM_TOPICS.has(f.topic) ? rooms.filter((r) => (r.rect && f.regions.includes(r.rect)) || f.id.endsWith(`-${r.name}`)) : []
    for (const r of fRooms) {
      add(textMark(r.label))
      if ((f.topic === 'area' || f.topic === 'width') && r.sizeItems) r.sizeItems.forEach((it) => add(textMark(it)))
      if ((f.topic === 'area' || f.topic === 'width') && r.dimLines) r.dimLines.forEach(([x1, y1, x2, y2]) => add({ kind: 'line', x1, y1, x2, y2, role: 'dimension' }))
      if (f.topic === 'ceiling' && r.clgItem) add(textMark(r.clgItem))
      if (r.walls) {
        if (f.topic === 'area' || f.topic === 'smoke' || f.topic === 'co') Object.values(r.walls).forEach((w) => add(wall(w)))
        else if (f.topic === 'width' && r.rect) {
          // the narrow direction: the two walls that are too close together
          const narrowAcross = r.rect.w <= r.rect.h ? [r.walls.left, r.walls.right] : [r.walls.up, r.walls.down]
          narrowAcross.forEach((w) => add(wall(w)))
        }
      }
    }
    // The text it quoted
    for (const q of f.evidence ?? []) {
      if (fRooms.some((r) => norm(r.label.str) === norm(q))) continue
      add(findText(items, q, f.regions))
    }
    // Text the finding's own small regions point at (notes, calcs, tags) when it didn't quote any
    if (!marks.some((m) => m.kind === 'text') && !fRooms.length)
      for (const r of f.regions) {
        if (r.h > 140 || r.w > 600) continue // a room or a whole sheet, not a line of text
        items.filter((it) => inside(center(it), r)).slice(0, 4).forEach((it) => add(textMark(it)))
      }
    if (segs?.length) {
      // A dimension string: the line it measures
      for (const m of [...marks]) if (m.kind === 'text' && DIM_ONE.test(m.str)) add(dimensionLine(segs, m.rect, m.rect.h > m.rect.w * 2))
      // An escape window: its opening in the wall, next to its tag
      if (f.topic === 'egress' && faces?.length && ptPerFt)
        for (const m of [...marks]) if (m.kind === 'text' && m.rect.w < ptPerFt * 6 && !fRooms.some((r) => r.label.str === m.str)) add(openingNear(segs, faces, m.rect, ptPerFt))
    }
    // Lead with the thing to change: for an escape window that's the window itself, not the room's name
    if (f.topic === 'egress' && marks.some((m) => m.kind === 'line' && m.role === 'opening')) {
      const isRoomName = (m: Mark) => m.kind === 'text' && fRooms.some((r) => norm(r.label.str) === norm(m.str))
      const rank = (m: Mark) => (m.kind === 'line' && m.role === 'opening' ? 0 : isRoomName(m) ? 3 : m.kind === 'text' && m.rect.w < (ptPerFt ?? 18) * 6 ? 1 : 2)
      marks.sort((a, b) => rank(a) - rank(b))
    }
    if (marks.length) f.marks = marks
  }
}
