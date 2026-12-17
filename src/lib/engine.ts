import type { Finding, NotChecked, Passed, Rect, Room, SchedRow, SheetKind, SheetResult, TextItem } from './types'
import { param } from '../rules'
import { classifySheet, drawingTitle } from './sheets'
import { cornerSheetNo, extraChecks, isNoteLabel, refsOtherSheets, sizeTags } from './checks-extra'
import { dimensionLines, roomFromWalls, spanningDims, wallCandidates, wallFaces, type Seg } from './vectors'
import { pinpoint } from './pinpoint'

/*
  Plan reading + code checks.
  Reads the text layer of a sheet (room labels, dimensions, ceiling notes,
  schedules, title block) and runs California Residential Code checks.
  Every finding carries a code reference, what was measured, what is required,
  and where on the sheet it is.
*/

const NE = String.raw`(?:\(?[EN]\)\s*)?` // (E) existing / (N) new prefix
const ROOM_PATTERNS: [RegExp, Room['kind']][] = [
  [new RegExp(String.raw`^${NE}(?:(?:MASTER|PRIMARY|GUEST|OWNER'?S|OWNERS|ADU|JADU|KIDS'?|CHILDREN'?S)\s+)?(?:BED ?ROOM|BEDRM|BDRM|BED RM|SUITE)(?:\s*#?\s*\d+|\s+[A-Z])?$`), 'sleeping'],
  [new RegExp(String.raw`^${NE}(?:BR|BED|BDR)\s*#?\s*\d+$`), 'sleeping'],
  [new RegExp(String.raw`^${NE}(?:NURSERY|GUEST ROOM|GUEST|JADU|BUNK ?ROOM|SLEEPING(?: AREA| ROOM)?)(?:\s*#?\s*\d+|\s+[A-Z])?$`), 'sleeping'],
  [/^(LIVING|FAMILY|DINING|GREAT|BONUS|REC|MEDIA|GAME|FLEX)( ROOM| RM)?$/, 'habitable'],
  [/^(DEN|OFFICE|STUDY|LIBRARY|NOOK|LOFT|PLAYROOM)$/, 'habitable'],
  [/^(KITCHEN|KITCHENETTE)$/, 'kitchen'],
  [/^(MASTER |PRIMARY )?(BATH|BATHROOM|POWDER|POWDER ROOM)\s*\d*$/, 'bath'],
  [/^(LAUNDRY|UTILITY|MUD ROOM|MUDROOM)$/, 'laundry'],
  [/^(HALL|HALLWAY|ENTRY|FOYER|CORRIDOR)$/, 'hall'],
  [/^(CLOSET|W\.?I\.?C\.?|WALK-IN CLOSET|PANTRY|STORAGE|LINEN)$/, 'storage'],
  [/^(GARAGE|CARPORT|MECH|MECHANICAL)$/, 'other'],
]

const DIM_RE = /(\d+)\s*'\s*-?\s*(\d+(?:\.\d+)?)?\s*"?\s*[xX×]\s*(\d+)\s*'\s*-?\s*(\d+(?:\.\d+)?)?\s*"?/
const CLG_RE = /(\d+)\s*'\s*-?\s*(\d+(?:\.\d+)?)?\s*"?\s*(CLG|CEILING|C\.H\.|CLG\.?\s*HT)/i
const FT_ONLY = /^\s*(\d+)\s*'\s*-?\s*(\d+(?:\.\d+)?)?\s*"?\s*$/
// "1/4" = 1'-0"", also written "1/ 4"=1'-0"" (AutoCAD text with a space after the slash)
export const SCALE_RE = /(?:SCALE\s*:?\s*)?(?<![\d/]\s?)\b(\d+)(?:\s*\/\s*(\d+))?\s*"\s*=\s*1\s*'\s*-?\s*0?\s*"?/i

const ft = (f: string, i?: string) => Number(f) + (i ? Number(i) / 12 : 0)
const fmtFt = (v: number) => {
  const f = Math.floor(v + 1e-6)
  const i = Math.round((v - f) * 12)
  return `${f}'-${i}"`
}
const fmtArea = (v: number) => `${Math.round(v * 10) / 10} sq ft`

function roomKind(s: string): Room['kind'] | null {
  const t = s.trim().toUpperCase()
  for (const [re, k] of ROOM_PATTERNS) if (re.test(t)) return k
  return null
}

/* "OWNER'S SUITE" -> "Owner's Suite": capitalize words, not letters after an apostrophe */
export function titleCase(s: string) {
  return s.toLowerCase().replace(/(^|[^a-z'’])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())
}

function clampRect(r: Rect, W: number, H: number): Rect {
  const x = Math.max(4, r.x)
  const y = Math.max(4, r.y)
  return { x, y, w: Math.min(W - 4, r.x + r.w) - x, h: Math.min(H - 4, r.y + r.h) - y }
}

function pad(r: Rect, p: number): Rect {
  return { x: r.x - p, y: r.y - p, w: r.w + 2 * p, h: r.h + 2 * p }
}

/* OCR and some CAD exports drop foot marks or use curly quotes: 9-0" x 7-6" -> 9'-0" x 7'-6" */
export function normalize(str: string): string {
  return str
    .replace(/[’‘`´]/g, "'")
    .replace(/[”“″]/g, '"')
    .replace(/(\d+)\s*-\s*(\d+)(?=\s*"?\s*(?:[xX×]|CLG|C\.H|CEIL|$))/g, "$1'-$2")
}


/* ---------- schedules ---------- */

export type MissingRow = { mark: string; type: string; rect: Rect }
const OP_RE = /SLID|SWING|BI-?FOLD|POCKET|CASEMENT|HUNG|FIXED|BARN|FRENCH|AWNING|PICTURE|BYPASS/

function parseSchedule(items: TextItem[], header: RegExp, stopAt: number): { rows: SchedRow[]; box?: Rect; missing: MissingRow[] } {
  const h = items.find((i) => header.test(i.str.trim().toUpperCase()))
  if (!h) return { rows: [], missing: [] }
  const band = items.filter((i) => !i.vertical && i.y > h.y + h.h * 0.5 && i.y < h.y + stopAt && i.x > h.x - Math.max(h.h * 2, h.w * 1.1) && i.x < h.x + Math.max(h.h * 25, h.w * 2.6))
  // group into lines by y
  const lines: TextItem[][] = []
  for (const it of [...band].sort((a, b) => a.y - b.y)) {
    const line = lines.find((l) => Math.abs(l[0].y - it.y) < Math.max(3, it.h * 0.5))
    if (line) line.push(it)
    else lines.push([it])
  }
  const rows: SchedRow[] = []
  const missing: MissingRow[] = []
  let started = false
  const SIZE = `(\\d+)\\s*'\\s*-?\\s*(\\d+)?\\s*"?\\s*[xX×]\\s*(\\d+)\\s*'\\s*-?\\s*(\\d+)?\\s*"?\\s*(.*)$`
  const withMark = new RegExp(`^([A-Z0-9]{1,3})\\s+${SIZE}`)
  const noMark = new RegExp(`^${SIZE}`)
  const strOf = (l: TextItem[]) => [...l].sort((a, b) => a.x - b.x).map((i) => i.str.trim()).join(' ').replace(/\s+/g, ' ')
  for (let li = 0; li < lines.length; li++) {
    const l = lines[li]
    l.sort((a, b) => a.x - b.x)
    const str = strOf(l)
    if (/^MARK\b/i.test(str)) { started = true; continue }
    let m: RegExpMatchArray | null = str.match(withMark)
    if (!m && started) {
      // A size row whose mark was plotted a hair lower, on its own line
      const nm = str.match(noMark)
      const next = lines[li + 1]
      if (nm && next && /^[A-Z0-9]{1,3}$/.test(strOf(next)) && next[0].x < l[0].x) {
        m = [str, strOf(next), nm[1], nm[2], nm[3], nm[4], nm[5]] as unknown as RegExpMatchArray
        li++
      }
    }
    if (!m && started) {
      // A row with a mark and a type but no size
      const mm = str.match(/^([A-Z0-9]{1,3})\s+(.+)$/)
      if (mm && OP_RE.test(mm[2].toUpperCase()) && !/\d+\s*'/.test(mm[2])) {
        const x = Math.min(...l.map((i) => i.x)), y = Math.min(...l.map((i) => i.y))
        missing.push({ mark: mm[1], type: mm[2].trim().toUpperCase(), rect: { x, y, w: Math.max(...l.map((i) => i.x + i.w)) - x, h: Math.max(...l.map((i) => i.y + i.h)) - y } })
        continue
      }
    }
    if (!m) { if (started && rows.length) break; continue }
    started = true
    const x = Math.min(...l.map((i) => i.x)), y = Math.min(...l.map((i) => i.y))
    rows.push({
      mark: m[1], wIn: Number(m[2]) * 12 + Number(m[3] ?? 0), hIn: Number(m[4]) * 12 + Number(m[5] ?? 0),
      type: m[6].trim().toUpperCase(), size: `${m[2]}'-${m[3] ?? 0}" × ${m[4]}'-${m[5] ?? 0}"`,
      rect: { x, y, w: Math.max(...l.map((i) => i.x + i.w)) - x, h: Math.max(...l.map((i) => i.y + i.h)) - y },
    })
  }
  if (!rows.length && !missing.length) return { rows, missing }
  const all = [h, ...rows.map((r) => r.rect), ...missing.map((r) => r.rect)]
  const x0 = Math.min(...all.map((r) => r.x)), y0 = Math.min(...all.map((r) => r.y))
  const box = { x: x0, y: y0, w: Math.max(...all.map((r) => r.x + r.w)) - x0, h: Math.max(...all.map((r) => r.y + r.h)) - y0 }
  return { rows, box, missing }
}

/* Estimated net clear opening from the rough size and operation type.
   Frame allowance ~2" each side; sliders open half the width, hung windows half the height. */
export function netClear(w: SchedRow): { wIn: number; hIn: number; area: number; basis: string } | null {
  const t = w.type
  let cw: number, ch: number, basis: string
  if (/CASEMENT/.test(t)) { cw = w.wIn - 4; ch = w.hIn - 4; basis = 'casement opens full width' }
  else if (/SLID|SLDR|XO|OX|GLIDER/.test(t)) { cw = w.wIn / 2 - 2; ch = w.hIn - 4; basis = 'a slider opens about half its width' }
  else if (/HUNG|S\.?H\.?$|D\.?H\.?$/.test(t)) { cw = w.wIn - 4; ch = w.hIn / 2 - 2; basis = 'a hung window opens about half its height' }
  else if (/FIXED|PICTURE/.test(t)) { cw = 0; ch = 0; basis = 'fixed glass does not open' }
  else return null
  return { wIn: Math.max(0, cw), hIn: Math.max(0, ch), area: Math.max(0, cw) * Math.max(0, ch) / 144, basis }
}
const UPPER_FLOOR = /SECOND FLOOR|2ND FLOOR|UPPER FLOOR|UPPER LEVEL|THIRD FLOOR|3RD FLOOR|LEVEL\s*[2-9]\b|LOFT PLAN/
const GRADE_FLOOR = /FIRST FLOOR|1ST FLOOR|GROUND FLOOR|MAIN FLOOR|BASEMENT|LOWER FLOOR|LOWER LEVEL|LEVEL\s*1\b|ONE-STORY|ONE STORY|SINGLE-STORY|SINGLE STORY|STORIES\s*:?\s*1\b/
/** Whether this floor plan is at (or below) grade, so the 5.0 sq ft escape-opening exception can apply. The sheet title decides;
    without one, the sheet's text must name a grade floor and no upper floor (a sheet showing both floors gets the stricter limit). */
export function isGradeFloor(title: string | undefined, text: string): boolean {
  const t = (title ?? '').toUpperCase()
  if (UPPER_FLOOR.test(t)) return false
  if (GRADE_FLOOR.test(t)) return true
  return GRADE_FLOOR.test(text) && !UPPER_FLOOR.test(text)
}

/** A window size tag on the plan, e.g. "3050 SH" = 3'-0" wide × 5'-0" high, single hung. Door-style tags with no window type are ignored. */
const TAG_TYPES: Record<string, string> = { SH: 'SINGLE HUNG', DH: 'DOUBLE HUNG', SL: 'SLIDER', XO: 'SLIDER', OX: 'SLIDER', LS: 'SLIDER', RS: 'SLIDER', C: 'CASEMENT', CSMT: 'CASEMENT', FX: 'FIXED', AW: 'AWNING' }
export function planWindowTag(t: TextItem): SchedRow | null {
  const m = t.str.replace(/\s/g, '').toUpperCase().match(/^(\d)(\d{1,2})(\d)(\d{1,2})(SH|DH|SL|XO|OX|LS|RS|CSMT|C|FX|AW)$/)
  if (!m) return null
  // Four digits is the usual form (2650); five or six digits means two-digit inches (21050 = 2'-10" × 5'-0"), which is ambiguous: take it only if every inch value is under 12
  const [wf, wi, hf, hi] = [m[1], m[2], m[3], m[4]].map(Number)
  if (wi > 11 || hi > 11 || m[2].length + m[4].length > 2 && !(m[2].length === 2 && m[4].length === 1 || m[2].length === 1 && m[4].length === 2)) return null
  const wIn = wf * 12 + wi, hIn = hf * 12 + hi
  if (wIn < 12 || hIn < 12) return null
  const ftIn = (n: number) => `${Math.floor(n / 12)}'-${n % 12}"`
  return { mark: t.str.trim(), wIn, hIn, type: TAG_TYPES[m[5]], size: `${ftIn(wIn)} × ${ftIn(hIn)}`, rect: { x: t.x, y: t.y, w: t.w, h: t.h } }
}
const inch = (v: number) => `${Math.round(v * 10) / 10}"`

function rectDist(px: number, py: number, r: Rect) {
  const dx = Math.max(r.x - px, 0, px - (r.x + r.w))
  const dy = Math.max(r.y - py, 0, py - (r.y + r.h))
  return Math.hypot(dx, dy)
}

export function analyzeSheet(page: number, W: number, H: number, rawItems: TextItem[], opts: { units?: 'pt' | 'px'; roomBox?: (label: Rect) => Rect | undefined; ext?: { win: SchedRow[]; door: SchedRow[]; from: string }; kind?: SheetKind; segs?: Seg[] } = {}): SheetResult {
  const items = rawItems.map((i) => ({ ...i, str: normalize(i.str) }))
  const text = items.map((i) => i.str).join('\n').toUpperCase()
  const readable = items.filter((i) => i.str.trim().length > 1).length >= 5

  // Scale
  let scaleFtPerPt: number | undefined
  const scaleItem = items.find((i) => SCALE_RE.test(i.str))
  if (scaleItem) {
    const m = scaleItem.str.match(SCALE_RE)!
    const inches = m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1])
    if (inches > 0) scaleFtPerPt = 1 / (inches * 72)
  }
  // Wall faces from the vector lines (CAD PDFs at a stated scale)
  const faces = opts.segs?.length && scaleFtPerPt && opts.units !== 'px' ? wallFaces(opts.segs, 1 / scaleFtPerPt) : undefined
  const wallLines = faces && scaleFtPerPt ? wallCandidates(opts.segs!, 1 / scaleFtPerPt) : undefined

  // Sheet number, title and kind (the user can correct the kind)
  const sheetNumber = (() => {
    const lbl = items.find((i) => /^SHEET (NUMBER|NO\.?)$/i.test(i.str.trim()))
    if (!lbl) return undefined
    const cand = items.filter((i) => i.y > lbl.y && i.y < lbl.y + 60 && Math.abs(i.x - lbl.x) < 30 && /^[A-Z]{1,2}-?\d/.test(i.str.trim()))
    return cand[0]?.str.trim()
  })() ?? cornerSheetNo(items, W, H)
  const sheetTitle = (() => {
    const lbl = items.find((i) => /^SHEET TITLE$/i.test(i.str.trim()))
    if (!lbl) return undefined
    const cand = items.filter((i) => i.y > lbl.y && i.y < lbl.y + 40 && Math.abs(i.x - lbl.x) < 30)
    return cand[0] ? titleCase(cand[0].str.trim()) : undefined
  })() ?? ((t) => (t ? titleCase(t) : undefined))(drawingTitle(items))


  // Rooms: a room label with its dimension and ceiling notes just below it
  const rooms: Room[] = []
  const usedDims = new Set<TextItem>()
  // For the vector room finder: walls drawn filled (poché) can't be skipped, and no box may swallow
  // another room that states its own size (an open-plan "KITCHEN" with no size can sit inside a great room)
  const hardWalls = faces ? new Set(faces.filter((f) => f.fill)) : undefined
  const roomNames = wallLines
    ? items.filter((o) => roomKind(o.str) && o.h >= 6 && items.some((d) => d !== o && DIM_RE.test(d.str) && d.y > o.y - 2 && d.y < o.y + o.h * 3.6 && Math.abs(d.x + d.w / 2 - (o.x + o.w / 2)) < Math.max(40, o.w))).map((o) => ({ it: o, x: o.x + o.w / 2, y: o.y + o.h / 2 }))
    : []
  // Dimension strings paired with the lines they label (vector PDFs at a stated scale)
  const vecDims = wallLines && scaleFtPerPt
    ? dimensionLines(opts.segs!, items.filter((o) => FT_ONLY.test(o.str)).map((o) => { const m = o.str.match(FT_ONLY)!; return { x: o.x, y: o.y, w: o.w, h: o.h, str: o.str, ft: ft(m[1], m[2]), src: o } }), 1 / scaleFtPerPt)
    : []
  for (const it of items) {
    const kind = roomKind(it.str)
    if (!kind || it.h < 6 || isNoteLabel(it, items)) continue
    const cx = it.x + it.w / 2
    const near = items
      .filter((o) => o !== it && o.y > it.y - 2 && o.y < it.y + it.h * 3.6 && Math.abs(o.x + o.w / 2 - cx) < Math.max(40, it.w))
      .sort((a, b) => a.y - b.y)
    const under = near.find((o) => DIM_RE.test(o.str))
    // ...or on the label's line, to its right ("BR 2  10'-0" x 11'-0"")
    const beside = under ? undefined : items.find((o) => o !== it && !o.vertical && Math.abs(o.y - it.y) < it.h * 0.6 && o.x >= it.x + it.w - 1 && o.x - (it.x + it.w) < it.h * 12 && DIM_RE.test(o.str))
    const dimItem = under ?? beside
    if (dimItem) usedDims.add(dimItem)
    const clgItem = near.find((o) => CLG_RE.test(o.str))
    const room: Room = { name: titleCase(it.str.trim()), kind, label: it, clgItem }
    if (dimItem) room.sizeItems = [dimItem]
    let bottom = it.y + it.h
    if (dimItem) {
      const m = dimItem.str.match(DIM_RE)!
      room.widthFt = ft(m[1], m[2])
      room.depthFt = ft(m[3], m[4])
      room.areaSqFt = room.widthFt * room.depthFt
      room.sizeFrom = under ? 'label' : 'beside'
      if (under) bottom = Math.max(bottom, dimItem.y + dimItem.h)
    } else if (kind === 'sleeping' || kind === 'habitable') {
      // ...or a horizontal and a vertical dimension string near the room (no size under the label)
      const lx = it.x + it.w / 2, ly = it.y + it.h / 2
      const hz = items.filter((o) => !o.vertical && FT_ONLY.test(o.str) && Math.abs(o.x + o.w / 2 - lx) < Math.max(it.w, 30) && Math.abs(o.y - ly) > it.h * 2 && Math.abs(o.y - ly) < it.h * 25)
        .sort((a, b) => Math.abs(a.y - ly) - Math.abs(b.y - ly))[0]
      const vt = items.filter((o) => o.vertical && FT_ONLY.test(o.str) && Math.abs(o.y + o.h / 2 - ly) < Math.max(it.w, 30) && Math.abs(o.x - lx) > it.h * 2 && Math.abs(o.x - lx) < it.h * 30)
        .sort((a, b) => Math.abs(a.x - lx) - Math.abs(b.x - lx))[0]
      // On a vector PDF the nearest strings must also measure what they say: each one labels a line of that drawn
      // length. Otherwise the pair is probably a closet or a wall run next to the room, not the room.
      const checked = (o: TextItem) => !vecDims.length || vecDims.some((k) => k.text.src === o)
      if (hz && vt && checked(hz) && checked(vt)) {
        const a = hz.str.match(FT_ONLY)!, b = vt.str.match(FT_ONLY)!
        room.widthFt = ft(a[1], a[2])
        room.depthFt = ft(b[1], b[2])
        room.areaSqFt = room.widthFt * room.depthFt
        room.sizeFrom = 'dimstrings'
        room.sizeItems = [hz, vt]
      } else if (vecDims.length) {
        // ...or the dimension lines drawn across the room, each checked against its drawn length
        const sp = spanningDims(vecDims, it, 1 / scaleFtPerPt!)
        if (sp.w && sp.d) {
          room.widthFt = sp.w.ft
          room.depthFt = sp.d.ft
          room.areaSqFt = room.widthFt * room.depthFt
          room.sizeFrom = 'dimstrings'
          room.sizeItems = [sp.w.text.src as TextItem, sp.d.text.src as TextItem]
          room.dimLines = [sp.w, sp.d].map((k) => [k.seg.x1, k.seg.y1, k.seg.x2, k.seg.y2] as [number, number, number, number])
        }
      }
    }
    if (clgItem) {
      const m = clgItem.str.match(CLG_RE)!
      room.ceilingFt = ft(m[1], m[2])
      bottom = Math.max(bottom, clgItem.y + clgItem.h)
    }
    const cy = (it.y + bottom) / 2
    // Vector walls: the room's real inner wall faces, used only when they agree with the stated size
    const wb = wallLines && scaleFtPerPt ? roomFromWalls(wallLines, it, 1 / scaleFtPerPt, { w: room.widthFt, d: room.depthFt }, { hard: hardWalls, others: roomNames.filter((n) => n.it !== it) }) : undefined
    if (wb && room.widthFt && room.depthFt) {
      room.rect = wb.rect
      room.rectFrom = 'walls'
      const { x, y, w: rw, h: rh } = wb.rect
      room.walls = { left: [x, y, x, y + rh], right: [x + rw, y, x + rw, y + rh], up: [x, y, x + rw, y], down: [x, y + rh, x + rw, y + rh] }
    } else if (opts.units !== 'px' && scaleFtPerPt && room.widthFt && room.depthFt) {
      const w = room.widthFt / scaleFtPerPt
      const h = room.depthFt / scaleFtPerPt
      room.rect = clampRect({ x: cx - w / 2 + 6, y: cy - h / 2 + 6, w: w - 12, h: h - 12 }, W, H)
      room.rectFrom = 'size'
    } else {
      const block = { x: Math.min(it.x, dimItem?.x ?? it.x), y: it.y, w: Math.max(it.w, dimItem?.w ?? 0), h: bottom - it.y }
      const found = opts.roomBox?.(block)
      room.rect = clampRect(found ?? pad(block, Math.max(14, it.h * 1.4)), W, H)
      room.rectFrom = found ? 'walls' : 'label'
    }
    rooms.push(room)
  }

  // Room names also appear on sections and elevations; only a floor plan has rooms to check
  const sheetKind = opts.kind ?? classifySheet(sheetNumber, sheetTitle, rooms.filter((r) => r.areaSqFt != null).length)
  const isFloor = sheetKind === 'floor'
  // Rooms are read on plans (floor, electrical, ceiling); room names on sections and elevations are labels, not rooms
  if (!['floor', 'electrical', 'rcp', 'other'].includes(sheetKind) || (!rooms.some((r) => r.areaSqFt != null || r.widthFt != null) && sheetKind === 'other')) rooms.length = 0

  // Title block: the column holding SHEET / PROJECT labels
  const tbItems = items.filter((i) => /^(SHEET (NUMBER|NO\.?|TITLE)|PROJECT|DRAWN BY|DATE)$/i.test(i.str.trim()))
  let titleBlock: Rect | undefined
  if (tbItems.length) {
    const minX = Math.min(...tbItems.map((i) => i.x)) - 16
    titleBlock = clampRect({ x: minX, y: 40, w: W - minX - 30, h: H - 80 }, W, H)
  }

  const findings: Finding[] = []
  const passed: Passed[] = []
  const notChecked: NotChecked[] = []
  const skip = (id: string, title: string, code: string, reason: string) => notChecked.push({ id: `p${page}-${id}`, page, title, code, reason })
  const floorLike = isFloor
  const habitable = rooms.filter((r) => r.kind === 'sleeping' || r.kind === 'habitable')
  const sleeping = rooms.filter((r) => r.kind === 'sleeping')
  const add = (f: Omit<Finding, 'page'>) => findings.push({ ...f, page })
  const pass = (p: Omit<Passed, 'page'>) => passed.push({ ...p, page })

  // R304.1 minimum habitable room area (kitchens exempt)
  const MIN_AREA = param('room-area', 'min_sqft', 70), MIN_W = param('room-width', 'min_ft', 7)
  // Fuzzy fallback: a room size ("10'-0" x 11'-0"") under a word we don't recognize is still a room. Flag it for review.
  if (isFloor) for (const d of items) {
    if (usedDims.has(d) || !DIM_RE.test(d.str) || d.vertical) continue
    // a schedule row (a mark at the left of the same line) is not a room
    if (items.some((o) => o !== d && Math.abs(o.y - d.y) < d.h * 0.6 && o.x < d.x && /^[A-Z0-9]{1,3}$/.test(o.str.trim()))) continue
    const lab = items.filter((o) => o !== d && !o.vertical && o.y < d.y && d.y - o.y < o.h * 3 && Math.abs(o.x + o.w / 2 - (d.x + d.w / 2)) < Math.max(40, o.w) && /^[A-Z][A-Z' ]{2,24}(\s*#?\s*[A-Z0-9]{1,3})?$/.test(o.str.trim().toUpperCase()) && !roomKind(o.str) && !/SCALE|PLAN|SCHEDULE|NOTE|LEGEND|SHEET|^SIZE$|^MARK$|^TYPE$|REMARKS|^ROOM$|^ITEM$|^VALUE$|DESCRIPTION/.test(o.str.trim().toUpperCase()))
      .sort((a, b) => d.y - a.y - (d.y - b.y))[0]
    if (!lab || isNoteLabel(lab, items)) continue
    const m = d.str.match(DIM_RE)!
    const w = ft(m[1], m[2]), dep = ft(m[3], m[4])
    add({
      id: `p${page}-rooms-${titleCase(lab.str.trim())}`, topic: 'rooms', severity: w * dep < MIN_AREA || Math.min(w, dep) < MIN_W ? 'major' : 'minor', verdict: 'NEEDS_REVIEW', confidence: 0.4,
      title: `Unrecognized room: ${titleCase(lab.str.trim())}`, code: 'Plan reading', codeTitle: 'Rooms read on the floor plan',
      measured: `${d.str.trim()} (${fmtArea(w * dep)})`, required: `If it’s a habitable room: ${MIN_AREA} sq ft and ${MIN_W}'-0" minimum`,
      why: `“${lab.str.trim()}” has a room size under it, but it isn’t a room name we recognize, so room checks (size, alarms, escape window) didn’t run on it.${w * dep < MIN_AREA || Math.min(w, dep) < MIN_W ? ' If it’s a bedroom or other habitable room, it’s also under the minimum size.' : ''}`,
      fix: 'Confirm what the room is. If it’s a bedroom, it needs a smoke alarm and an escape window, and the minimum size applies.',
      regions: [pad({ x: Math.min(lab.x, d.x), y: lab.y, w: Math.max(lab.w, d.w), h: d.y + d.h - lab.y }, 10)], evidence: [lab.str.trim(), d.str.trim()],
    })
  }
  // No rooms read on a floor plan: say so loudly; every room check depends on it
  if (isFloor && !rooms.length) {
    add({
      id: `p${page}-rooms`, topic: 'rooms', severity: 'major', verdict: 'NEEDS_REVIEW', confidence: 0.9,
      title: 'No rooms found on this floor plan', code: 'Plan reading', codeTitle: 'Rooms read on the floor plan',
      measured: 'No room label on this sheet was recognized', required: 'Room names with sizes (or dimensions) on every floor plan',
      why: 'Room size, ceiling height, bedroom alarms and escape windows are all checked room by room. With no rooms read, none of them ran on this sheet.',
      fix: 'Check that room names are text in the PDF (not drawn lines), or that the room names are ones we read. The items below list what could not be checked.',
      regions: [],
    })
    for (const [id, t, c] of [['room-area', 'Room sizes', 'CRC R304'], ['ceiling', 'Ceiling heights', 'CRC R305'], ['r314', 'Smoke alarms', 'CRC R314'], ['r315', 'CO alarms', 'CRC R315'], ['r310', 'Escape openings', 'CRC R310']])
      skip(id, t, c, 'No rooms were found on this floor plan')
  }
  for (const r of isFloor ? habitable : []) {
    if (r.areaSqFt == null) {
      // A room label with no size we can read: flag it for review rather than pass it by
      add({
        id: `p${page}-r304-1-${r.name}`, topic: 'area', severity: r.kind === 'sleeping' ? 'major' : 'minor', verdict: 'NEEDS_REVIEW', confidence: 0.5,
        title: `${r.name}: size not found on the plan`, code: 'CRC R304.1', codeTitle: 'Minimum habitable room area',
        measured: 'No size under or beside the label, and no dimension strings next to it', required: `${MIN_AREA} sq ft minimum, ${MIN_W}'-0" minimum in any direction`,
        why: `${r.name} is a habitable room, so it must be at least ${MIN_AREA} sq ft and ${MIN_W} ft in every direction. The size couldn’t be read, so this needs a look.`,
        fix: `Confirm ${r.name}’s size, and label it under the room name (for example, 10'-0" x 11'-0").`,
        regions: [pad({ x: r.label.x, y: r.label.y, w: r.label.w, h: r.label.h }, Math.max(10, r.label.h))], evidence: [r.label.str],
      })
      continue
    }
    const est = r.sizeFrom === 'dimstrings'
    if (r.areaSqFt < MIN_AREA) {
      add({
        verdict: est ? 'NEEDS_REVIEW' : 'FAIL', confidence: est ? 0.6 : 0.95, evidence: [r.label.str],
        id: `p${page}-r304-1-${r.name}`,
        topic: 'area',
        severity: 'critical',
        title: `${r.name} is smaller than a habitable room may be`,
        code: 'CRC R304.1',
        codeTitle: 'Minimum habitable room area',
        measured: `${fmtArea(r.areaSqFt)} (${fmtFt(r.widthFt!)} × ${fmtFt(r.depthFt!)})${est ? ', from the dimension strings next to the room' : ''}`,
        required: `${MIN_AREA} sq ft minimum`,
        why: `Habitable rooms other than kitchens need at least 70 sq ft of floor area. As drawn, ${r.name} is ${fmtArea(70 - r.areaSqFt)} short, and a plan reviewer will send this back.`,
        fix: `Enlarge ${r.name} to at least 70 sq ft (for example, 9'-0" × 7'-10"), or change its use so it is no longer a habitable room.`,
        regions: r.rect ? [r.rect] : [],
      })
    } else {
      pass({ id: `p${page}-r304-1-${r.name}`, title: `${r.name} floor area`, code: 'CRC R304.1', detail: `${fmtArea(r.areaSqFt)}, ${MIN_AREA} sq ft required${est ? ' (from dimension strings)' : ''}`, confidence: est ? 0.6 : 0.95 })
    }
  }

  // R304.2 minimum horizontal dimension
  for (const r of isFloor ? habitable : []) {
    if (r.widthFt == null || r.depthFt == null) continue
    const min = Math.min(r.widthFt, r.depthFt)
    if (min < MIN_W) {
      add({
        verdict: r.sizeFrom === 'dimstrings' ? 'NEEDS_REVIEW' : 'FAIL', confidence: r.sizeFrom === 'dimstrings' ? 0.6 : 0.95,
        id: `p${page}-r304-2-${r.name}`,
        topic: 'width',
        severity: 'critical',
        title: `${r.name} is narrower than 7 ft`,
        code: 'CRC R304.2',
        codeTitle: 'Minimum horizontal dimension',
        measured: fmtFt(min),
        required: `7'-0" minimum in any direction`,
        why: 'Habitable rooms must be at least 7 ft in every horizontal direction.',
        fix: `Widen ${r.name} to at least 7'-0".`,
        regions: r.rect ? [r.rect] : [],
      })
    }
  }

  // R305.1 ceiling height
  const needsCeiling = (isFloor ? rooms : []).filter((r) => ['sleeping', 'habitable', 'kitchen', 'bath', 'laundry', 'hall'].includes(r.kind))
  const missingClg = needsCeiling.filter((r) => r.ceilingFt == null)
  const lowClg = needsCeiling.filter((r) => r.ceilingFt != null && r.ceilingFt < 7)
  for (const r of lowClg) {
    add({
      id: `p${page}-r305-${r.name}`,
      topic: 'ceiling',
      severity: 'critical',
      title: `${r.name} ceiling is below 7 ft`,
      code: 'CRC R305.1',
      codeTitle: 'Minimum ceiling height',
      measured: fmtFt(r.ceilingFt!),
      required: `7'-0" minimum`,
      why: 'Habitable spaces, hallways, bathrooms and laundry rooms need a ceiling height of at least 7 ft.',
      fix: `Raise the ${r.name} ceiling to at least 7'-0" or show the exception that applies.`,
      regions: r.rect ? [r.rect] : [],
    })
  }
  if (missingClg.length) {
    // Every room lacks a height on a sheet that points to other sheets (an electrical or reflected plan): heights live there
    if (!(missingClg.length === needsCeiling.length && refsOtherSheets(items, cornerSheetNo(items, W, H)))) add({
      id: `p${page}-r305-missing`,
      topic: 'ceiling',
      severity: 'major',
      title: `Ceiling height not noted for ${missingClg.length} room${missingClg.length > 1 ? 's' : ''}`,
      code: 'CRC R305.1',
      codeTitle: 'Minimum ceiling height',
      measured: missingClg.map((r) => r.name).join(', '),
      required: 'Ceiling height shown for every habitable room, hall, bath and laundry',
      why: 'Reviewers cannot confirm the 7 ft minimum without a ceiling height for each room.',
      fix: 'Add a ceiling height note to each room listed.',
      regions: missingClg.map((r) => r.rect!).filter(Boolean),
    })
  } else if (needsCeiling.length) {
    pass({ id: `p${page}-r305`, title: 'Ceiling heights', code: 'CRC R305.1', detail: `Noted for all ${needsCeiling.length} rooms, all 7'-0" or more` })
  }

  // ---------- Alarms (R314 smoke, R315 CO): symbols from a legend, located room by room ----------
  // A general "shall be installed" note, a cross-reference, or the letters SD/CO elsewhere are never a pass.
  const legendRows: TextItem[] = []
  const legendToken = (re: RegExp) => {
    const toks = new Set<string>()
    for (const it of items) {
      const u = it.str.toUpperCase()
      if (!re.test(u)) continue
      const own = u.match(/^\s*([A-Z][A-Z/.]{0,5})\s{2,}/)
      if (own && !/^(NOTE|SEE|ALL|THE|AND|PER)$/.test(own[1])) { toks.add(own[1]); legendRows.push(it); continue }
      const left = items.filter((o) => o !== it && Math.abs(o.y - it.y) < it.h * 0.6 && o.x < it.x && it.x - (o.x + o.w) < it.h * 8 && /^[A-Z][A-Z/.]{0,5}$/.test(o.str.trim()))
        .sort((a, b) => b.x - a.x)[0]
      if (left) { toks.add(left.str.trim().toUpperCase()); legendRows.push(it, left) }
    }
    return toks
  }
  const smokeToks = legendToken(/SMOKE (ALARM|DETECTOR)|SMOKE\/CO|SMOKE AND CARBON MONOXIDE ALARM\b(?!S? SHALL)/)
  const coToks = legendToken(/CARBON MONOXIDE (ALARM|DETECTOR)|\bCO (ALARM|DETECTOR)|SMOKE\/CO/)
  const onLegendRow = (o: TextItem) => legendRows.some((l) => Math.abs(l.y - o.y) < l.h * 0.6)
  const symbolsOf = (toks: Set<string>) => items.filter((o) => toks.has(o.str.trim().toUpperCase()) && !onLegendRow(o))
  const smokeSyms = symbolsOf(smokeToks), coSyms = symbolsOf(coToks)
  const bareSD = smokeToks.size ? [] : items.filter((o) => /^(SD|S\.D\.|SA)$/.test(o.str.trim().toUpperCase()))
  // which room a symbol sits in: inside its outline, else the nearest room label
  const roomAt = (o: TextItem): Room | undefined => {
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2
    const inside = rooms.filter((r) => r.rect && cx >= r.rect.x && cx <= r.rect.x + r.rect.w && cy >= r.rect.y && cy <= r.rect.y + r.rect.h)
    if (inside.length) return inside.sort((a, b) => a.rect!.w * a.rect!.h - b.rect!.w * b.rect!.h)[0]
    let best: Room | undefined, bd = W * 0.12
    for (const r of rooms) { const d = Math.hypot(r.label.x + r.label.w / 2 - cx, r.label.y + r.label.h / 2 - cy); if (d < bd) { bd = d; best = r } }
    return best
  }
  const xrefs: NonNullable<SheetResult['xrefs']> = []
  for (const it of items) {
    const u = it.str.toUpperCase()
    const m = u.match(/SEE\s+(?:SHEET\s+)?([A-Z]{1,2}-?\d{1,2}(?:\.\d{1,2})?)\b/)
    if (!m) continue
    if (/SMOKE/.test(u)) xrefs.push({ topic: 'smoke', sheet: m[1].replace(/\s/g, ''), text: it.str.trim() })
    if (/CARBON MONOXIDE|\bCO\b/.test(u)) xrefs.push({ topic: 'co', sheet: m[1].replace(/\s/g, ''), text: it.str.trim() })
  }
  const noteOf = (re: RegExp) => items.find((i) => re.test(i.str.toUpperCase()) && !legendRows.includes(i))
  // A legend that lists alarms whose symbols are drawn as graphics (no text to locate): found, but can't be placed
  const legendHdr = items.find((i) => /LEGEND/.test(i.str.toUpperCase()))
  const legendLine = (re: RegExp) => legendHdr ? items.find((i) => re.test(i.str.toUpperCase().trim()) && i.y > legendHdr.y && i.y - legendHdr.y < legendHdr.h * 30 && Math.abs(i.x - legendHdr.x) < legendHdr.h * 25) : undefined
  const smokeLegend = smokeToks.size ? undefined : legendLine(/^SMOKE (ALARM|DETECTOR)|SMOKE\/CO/)
  const coLegend = coToks.size ? undefined : legendLine(/^CARBON MONOXIDE|^CO (ALARM|DETECTOR)|SMOKE\/CO/)
  const legendOnly = (what: string, rule: 'r314' | 'r315', code: string, l: TextItem) => add({
    id: `p${page}-${rule}`, topic: rule === 'r314' ? 'smoke' : 'co', severity: 'minor', verdict: 'NEEDS_REVIEW', confidence: 0.5, evidence: [l.str.trim()],
    title: `${what} are in the legend, but their locations couldn’t be read`, code, codeTitle: rule === 'r314' ? 'Smoke alarm locations' : 'Carbon monoxide alarms',
    measured: `Legend: “${l.str.trim().slice(0, 100)}”. The symbols are drawn as graphics, not text`,
    required: rule === 'r314' ? 'In each sleeping room, outside each sleeping area, and on every story' : 'Outside each sleeping area when the home has a fuel-burning appliance or an attached garage',
    why: 'The plan has a legend entry, so the alarms are probably shown, but we can’t yet read where the symbols are. Confirm each bedroom and the hall.',
    fix: 'Confirm the symbols are in each bedroom and outside the sleeping area.', regions: [pad(l, 8)],
  })
  const bedRegions = sleeping.map((r) => r.rect!).filter(Boolean)
  const hall = rooms.find((r) => r.kind === 'hall')

  if (sleeping.length) {
    // R314 smoke alarms
    if (smokeSyms.length) {
      const at = smokeSyms.map((o) => roomAt(o))
      const missing = sleeping.filter((r) => !at.includes(r))
      const outside = at.filter((r) => !r || r.kind !== 'sleeping').length
      const where = [...new Set(at.filter(Boolean).map((r) => r!.name))].join(', ')
      // A bedroom whose edges we only guessed from its name can't be said to have no alarm: the symbol may be inside it
      const unsure = missing.length > 0 && missing.every((r) => r.rectFrom === 'label')
      if (unsure)
        add({
          id: `p${page}-r314`, topic: 'smoke', severity: 'minor', verdict: 'NEEDS_REVIEW', confidence: 0.4, evidence: [...smokeToks].map((t) => `legend: ${t}`),
          title: `Check there’s a smoke alarm in ${missing.map((r) => r.name).join(', ')}`,
          code: 'CRC R314.3', codeTitle: 'Smoke alarm locations',
          measured: `${smokeSyms.length} smoke alarm symbol${smokeSyms.length > 1 ? 's' : ''} found. The edges of ${missing.length > 1 ? 'these rooms' : 'this room'} couldn’t be read from the drawing, so whether one is inside couldn’t be confirmed`,
          required: 'In each sleeping room, outside each sleeping area, and on every story',
          why: 'Each bedroom needs its own smoke alarm. This one needs a look on the sheet.',
          fix: `Confirm a smoke alarm symbol is inside ${missing.map((r) => r.name).join(', ')}.`,
          regions: missing.map((r) => r.rect!).filter(Boolean),
        })
      else if (missing.length || !outside)
        add({
          id: `p${page}-r314`, topic: 'smoke', severity: 'major', confidence: 0.8, evidence: [...smokeToks].map((t) => `legend: ${t}`),
          title: missing.length ? `No smoke alarm shown in ${missing.map((r) => r.name).join(', ')}` : 'No smoke alarm shown outside the bedrooms',
          code: 'CRC R314.3', codeTitle: 'Smoke alarm locations',
          measured: `${smokeSyms.length} smoke alarm symbol${smokeSyms.length > 1 ? 's' : ''} (${[...smokeToks].join(', ')}) found${where ? `, in ${where}` : ''}`,
          required: 'In each sleeping room, outside each sleeping area, and on every story',
          why: 'Each bedroom needs its own smoke alarm, plus one in the area outside the bedrooms. Reviewers check the plan symbol by symbol.',
          fix: `Add a smoke alarm symbol ${missing.length ? `in ${missing.map((r) => r.name).join(', ')}` : 'in the hall outside the bedrooms'}.`,
          regions: missing.length ? missing.map((r) => r.rect!).filter(Boolean) : hall?.rect ? [hall.rect] : bedRegions,
        })
      else pass({ id: `p${page}-r314`, title: 'Smoke alarms shown', code: 'CRC R314.3', detail: `${smokeSyms.length} smoke alarms (legend “${[...smokeToks].join(', ')}”), in ${where}`, confidence: 0.8, evidence: [...smokeToks] })
    } else if (bareSD.length) {
      add({
        id: `p${page}-r314`, topic: 'smoke', severity: 'minor', verdict: 'NEEDS_REVIEW', confidence: 0.5, evidence: bareSD.map((o) => o.str),
        title: 'Smoke alarm marks found without a legend', code: 'CRC R314.3', codeTitle: 'Smoke alarm locations',
        measured: `${bareSD.length} “${bareSD[0].str.trim()}” mark${bareSD.length > 1 ? 's' : ''}, no legend that defines them`,
        required: 'Smoke alarms shown in each sleeping room and outside each sleeping area, with a legend',
        why: 'Without a legend, a reviewer can’t tell that the marks are smoke alarms.', fix: 'Add a legend entry for the smoke alarm symbol.',
        regions: bareSD.map((o) => pad(o, 8)),
      })
    } else if (smokeLegend) legendOnly('Smoke alarms', 'r314', 'CRC R314.3', smokeLegend)
    else if (xrefs.some((x) => x.topic === 'smoke')) {
      const x = xrefs.find((x) => x.topic === 'smoke')!
      skip('r314', 'Smoke alarm locations', 'CRC R314.3', `The plan points to sheet ${x.sheet} (“${x.text}”)`)
    } else {
      const note = noteOf(/SMOKE (ALARM|DETECTOR)/)
      add({
        id: `p${page}-r314`, topic: 'smoke', severity: 'major', confidence: 0.85, evidence: note ? [note.str.trim()] : [],
        title: note ? 'Smoke alarm locations are not shown (only a general note)' : 'Smoke alarm locations are not shown',
        code: 'CRC R314.3', codeTitle: 'Smoke alarm locations',
        measured: note ? `Note only: “${note.str.trim().slice(0, 120)}”. No smoke alarm symbols on the plan` : 'No smoke alarm symbol or note found',
        required: 'In each sleeping room, outside each sleeping area, and on every story',
        why: note ? 'A note that alarms “shall be installed” doesn’t show where they go. Reviewers ask for the locations on the plan.' : 'This is one of the most common correction comments on single-family plans.',
        fix: 'Show smoke alarms in each bedroom and in the hall outside the bedrooms, with a legend.',
        regions: hall?.rect ? [...bedRegions, hall.rect] : bedRegions,
      })
    }

    // R315 carbon monoxide alarms: outside each sleeping area
    const coAt = coSyms.map((o) => roomAt(o))
    const coOut = coAt.filter((r) => !r || r.kind !== 'sleeping')
    // every CO symbol "in a bedroom" only because the bedroom's edges were guessed from its name: can't call it a failure
    const coUnsure = coSyms.length > 0 && !coOut.length && coAt.every((r) => r?.rectFrom === 'label')
    if (coSyms.length && coOut.length) pass({ id: `p${page}-r315`, title: 'CO alarms shown', code: 'CRC R315', detail: `${coSyms.length} CO alarm symbol${coSyms.length > 1 ? 's' : ''} (legend “${[...coToks].join(', ')}”) outside the bedrooms`, confidence: 0.8, evidence: [...coToks] })
    else if (coUnsure)
      add({
        id: `p${page}-r315`, topic: 'co', severity: 'minor', verdict: 'NEEDS_REVIEW', confidence: 0.4, evidence: [...coToks],
        title: 'Check a CO alarm is outside each sleeping area',
        code: 'CRC R315', codeTitle: 'Carbon monoxide alarms',
        measured: `${coSyms.length} CO alarm symbol${coSyms.length > 1 ? 's' : ''} found near bedrooms whose edges couldn’t be read from the drawing`,
        required: 'Outside each sleeping area when the home has a fuel-burning appliance or an attached garage',
        why: 'CO alarms belong in the area outside the bedrooms. Whether these are inside or outside needs a look on the sheet.',
        fix: 'Confirm at least one CO alarm sits outside each sleeping area.',
        regions: coSyms.map((o) => pad({ x: o.x, y: o.y, w: o.w, h: o.h }, 10)),
      })
    else if (!coSyms.length && coLegend) legendOnly('CO alarms', 'r315', 'CRC R315', coLegend)
    else if (!coSyms.length && xrefs.some((x) => x.topic === 'co')) {
      const x = xrefs.find((x) => x.topic === 'co')!
      skip('r315', 'Carbon monoxide alarms', 'CRC R315', `The plan points to sheet ${x.sheet} (“${x.text}”)`)
    } else {
      const note = noteOf(/CARBON MONOXIDE|\bCO (ALARM|DETECTOR)/)
      add({
        id: `p${page}-r315`, topic: 'co', severity: 'major', confidence: 0.8, evidence: note ? [note.str.trim()] : [],
        title: coSyms.length ? 'No CO alarm shown outside the bedrooms' : note ? 'Carbon monoxide alarm locations are not shown (only a general note)' : 'Carbon monoxide alarm locations are not shown',
        code: 'CRC R315', codeTitle: 'Carbon monoxide alarms',
        measured: coSyms.length ? `${coSyms.length} CO symbol${coSyms.length > 1 ? 's' : ''}, all inside bedrooms` : note ? `Note only: “${note.str.trim().slice(0, 120)}”` : 'No CO alarm symbol or note found',
        required: 'Outside each sleeping area when the home has a fuel-burning appliance or an attached garage',
        why: 'Required in new homes with gas appliances or an attached garage, and often flagged when not shown.',
        fix: 'Show CO alarms outside each sleeping area, or note that the home is all-electric with no attached garage.',
        regions: bedRegions,
      })
    }
  } else if (floorLike && rooms.length) {
    skip('r314', 'Smoke alarm locations', 'CRC R314.3', 'No bedrooms were identified on this sheet')
    skip('r315', 'Carbon monoxide alarms', 'CRC R315', 'No bedrooms were identified on this sheet')
  }


  // R311.6 hallway width
  for (const r of rooms.filter((r) => r.kind === 'hall' && /HALL|CORRIDOR/i.test(r.name))) {
    if (r.widthFt == null || r.depthFt == null) continue
    const min = Math.min(r.widthFt, r.depthFt)
    if (min < 3) add({
      id: `p${page}-r311-6-${r.name}`, topic: 'hall', severity: 'critical',
      title: `${r.name} is narrower than 3 ft`, code: 'CRC R311.6', codeTitle: 'Hallways',
      measured: fmtFt(min), required: `3'-0" minimum width`,
      why: 'Hallways in a dwelling must be at least 3 ft wide.',
      fix: `Widen ${r.name} to at least 3'-0" clear.`, regions: r.rect ? [r.rect] : [],
    })
    else pass({ id: `p${page}-r311-6-${r.name}`, title: `${r.name} width`, code: 'CRC R311.6', detail: `${fmtFt(min)}, 3'-0" required` })
  }

  // Window schedule: can each bedroom's tagged window work as an escape opening? (R310.2)
  const stop = H * 0.3
  const ownWin = parseSchedule(items, /^WINDOW SCHEDULE$/, stop)
  const ownDoor = parseSchedule(items, /^DOOR SCHEDULE$/, stop)
  // A schedule on another sheet of the set (often A7) applies to this floor plan
  const extWin = !ownWin.rows.length && !!opts.ext?.win.length
  const win = extWin ? { rows: opts.ext!.win, box: undefined, missing: [] as MissingRow[] } : ownWin
  const door = !ownDoor.rows.length && opts.ext?.door.length ? { rows: opts.ext.door, box: undefined, missing: [] as MissingRow[] } : ownDoor
  const schedNote = (own: boolean) => (own ? '' : ` (schedule on sheet ${opts.ext!.from})`)
  // ---------- Emergency escape openings (R310) ----------
  const EG = { area: param('egress-size', 'min_area', 5.7), grade: param('egress-size', 'grade_area', 5.0), w: param('egress-size', 'min_w_in', 20), h: param('egress-size', 'min_h_in', 24), sill: param('egress-sill', 'max_in', 44) }
  // A grade-floor opening may be 5.0 sq ft. We can't see grade, so a first-floor or one-story plan gets the lower limit and a review flag.
  const gradeFloor = isGradeFloor(sheetTitle, text)
  if (isFloor && sleeping.length) {
    const marked = win.rows.filter((w) => /EGRESS|E\.?E\.?R\.?O/.test(w.type))
    if (marked.length) pass({ id: `p${page}-r310`, title: 'Escape windows identified', code: 'CRC R310.1', detail: `Window${marked.length > 1 ? 's' : ''} ${marked.map((w) => w.mark).join(', ')} marked EGRESS in the schedule${schedNote(!extWin)}`, confidence: 0.9 })
    else if (/EGRESS|E\.?E\.?R\.?O|EMERGENCY ESCAPE/.test(text)) {
      const note = items.find((i) => /EGRESS|E\.?E\.?R\.?O|EMERGENCY ESCAPE/.test(i.str.toUpperCase()))!
      add({
        id: `p${page}-r310`, topic: 'egress', severity: 'minor', verdict: 'NEEDS_REVIEW', confidence: 0.5, evidence: [note.str.trim()],
        title: 'Escape windows are mentioned but not identified', code: 'CRC R310.1', codeTitle: 'Emergency escape and rescue openings',
        measured: `Note: “${note.str.trim().slice(0, 120)}”. No window is marked as the escape opening in a schedule`,
        required: `Each sleeping room needs an escape opening: ${EG.area} sq ft net clear, ${EG.w}" wide, ${EG.h}" high, sill at ${EG.sill}" max`,
        why: 'Reviewers need to see which window serves each bedroom.', fix: 'Mark the escape window for each bedroom in the window schedule (for example, “EGRESS” in remarks).',
        regions: [pad(note, Math.max(8, note.h))],
      })
    } else add({
      id: `p${page}-r310`, topic: 'egress', severity: 'major', confidence: 0.8,
      title: 'Bedroom emergency escape windows are not identified', code: 'CRC R310.1', codeTitle: 'Emergency escape and rescue openings',
      measured: `${sleeping.length} bedroom${sleeping.length > 1 ? 's' : ''}, no egress window called out`,
      required: `Each sleeping room needs an escape opening: ${EG.area} sq ft net clear, ${EG.w}" wide, ${EG.h}" high, sill at ${EG.sill}" max`,
      why: 'Reviewers need to see which window serves as each bedroom’s escape opening and its net clear size.',
      fix: 'Tag the egress window in each bedroom and add net clear opening dimensions and sill height to the window schedule.',
      regions: bedRegions,
    })
  }
  // Size, room by room, from the window tags and the schedule
  // With no schedule, plans often size each window in its tag (“3050 SH” = 3'-0" × 5'-0" single hung)
  const planTags = !win.rows.length ? items.map((t) => ({ t, row: planWindowTag(t) })).filter((x): x is { t: TextItem; row: SchedRow } => !!x.row) : []
  const fromTags = !win.rows.length && planTags.length > 0
  const winNote = (own: boolean) => (fromTags ? ' on the plan' : schedNote(own))
  if (isFloor && sleeping.length && !win.rows.length && !fromTags) for (const r of sleeping) skip(`r310-2-${r.name}`, `${r.name} escape window size`, 'CRC R310.2', 'No window schedule or window size tags in this upload, so the escape opening’s size can’t be checked')
  if (isFloor && (win.rows.length || fromTags) && sleeping.length) {
    const marks = new Map(win.rows.map((w) => [w.mark, w]))
    const tagRow = new Map(planTags.map((p) => [p.t, p.row]))
    const inSched = (i: TextItem) => [win.box, door.box].some((b) => b && i.x >= b.x - 4 && i.x <= b.x + b.w + 4 && i.y >= b.y - 4 && i.y <= b.y + b.h + 4)
    const reach = opts.units === 'px' ? W * 0.04 : 40
    const tagsByRoom = new Map<Room, { w: SchedRow; at: Rect }[]>()
    for (const t of items) {
      const k = t.str.trim().toUpperCase()
      const row = fromTags ? tagRow.get(t) : marks.get(k)
      if (!row || inSched(t) || (titleBlock && t.x >= titleBlock.x)) continue
      const cx = t.x + t.w / 2, cy = t.y + t.h / 2
      let best: Room | undefined, bd = Infinity
      for (const r of rooms) if (r.rect) { const d = rectDist(cx, cy, r.rect); if (d < bd) { bd = d; best = r } }
      if (!best || bd > reach) continue
      const list = tagsByRoom.get(best) ?? []
      list.push({ w: row, at: { x: t.x - t.h, y: t.y - t.h * 0.6, w: t.w + 2 * t.h, h: t.h * 2.2 } })
      tagsByRoom.set(best, list)
    }
    const sillOf = (s: string) => { const m = s.match(/SILL\s*(?:HT\.?|HEIGHT)?\s*[:=@]?\s*(\d+(?:\.\d+)?)\s*(?:"|IN)/); return m ? Number(m[1]) : null }
    const noteSill = sillOf(text)
    for (const r of sleeping) {
      const tags = tagsByRoom.get(r)
      if (!tags?.length) { skip(`r310-2-${r.name}`, `${r.name} escape window size`, 'CRC R310.2', `No window tag was found in ${r.name}`); continue }
      const judged = tags.map((t) => ({ ...t, n: netClear(t.w) })).filter((t) => t.n)
      if (!judged.length) { skip(`r310-2-${r.name}`, `${r.name} escape window size`, 'CRC R310.2', fromTags ? `The window tag in ${r.name} (${tags[0].w.size}${tags[0].w.type ? ' ' + tags[0].w.type.toLowerCase() : ''}) doesn’t say how it opens, so its opening can’t be estimated` : `The schedule doesn’t give the window type, so its opening can’t be estimated`); continue }
      const minArea = gradeFloor ? EG.grade : EG.area
      const fits = (n: { wIn: number; hIn: number; area: number }) => n.wIn >= EG.w && n.hIn >= EG.h && n.area >= minArea
      const okOne = judged.find((t) => fits(t.n!))
      const t = okOne ?? judged.sort((a, b) => b.n!.area - a.n!.area)[0]
      // Sill height: from the window's schedule row, else a general note; otherwise it can't be checked
      const sill = sillOf(t.w.type) ?? noteSill
      if (sill == null) skip(`r310-sill-${r.name}`, `${r.name} escape window sill height`, 'CRC R310.2.2', 'The sill height isn’t given in the window schedule or notes')
      else if (sill > EG.sill) add({ id: `p${page}-r310-sill-${r.name}`, topic: 'egress', severity: 'major', confidence: 0.85, title: `${r.name}’s escape window sill is too high`, code: 'CRC R310.2.2', codeTitle: 'Sill height', measured: `${sill}" above the floor (window ${t.w.mark})`, required: `${EG.sill}" maximum`, why: 'The bottom of the clear opening must be within reach for escape.', fix: `Lower window ${t.w.mark}’s sill to ${EG.sill}" or less.`, regions: [t.at], evidence: [t.w.type] })
      else pass({ id: `p${page}-r310-sill-${r.name}`, title: `${r.name} escape window sill`, code: 'CRC R310.2.2', detail: `${sill}", ${EG.sill}" maximum`, confidence: 0.85 })
      const n = t.n!
      if (okOne) {
        pass({ id: `p${page}-r310-2-${r.name}`, title: `${r.name} escape window`, code: 'CRC R310.2', detail: `Window ${t.w.mark}${winNote(!extWin)} (${t.w.size} ${t.w.type.toLowerCase()}) ≈ ${inch(n.wIn)} × ${inch(n.hIn)} clear, ${n.area.toFixed(1)} sq ft, estimated from the rough size`, confidence: 0.6, evidence: fromTags ? [t.w.mark] : [`${t.w.mark} ${t.w.size} ${t.w.type}`] })
        continue
      }
      const fails = [n.wIn < EG.w && `width ≈ ${inch(n.wIn)} (${EG.w}" min)`, n.hIn < EG.h && `height ≈ ${inch(n.hIn)} (${EG.h}" min)`, n.area < minArea && `area ≈ ${n.area.toFixed(1)} sq ft (${minArea} min${gradeFloor ? ', grade-floor exception' : ''})`].filter(Boolean) as string[]
      // Net clear is estimated from the rough size: a likely problem to confirm, not a measured failure
      add({
        id: `p${page}-r310-2-${r.name}`, topic: 'egress', severity: 'major', verdict: 'NEEDS_REVIEW', confidence: 0.6, evidence: fromTags ? [t.w.mark] : [t.w.mark, `${t.w.mark} ${t.w.size} ${t.w.type}`], // the tag on the plan, then its schedule row (a plan tag is its own evidence)
        title: `${r.name}’s window likely can’t serve as an escape opening`,
        code: 'CRC R310.2', codeTitle: 'Emergency escape opening size',
        measured: `Window ${t.w.mark}${winNote(!extWin)}: ${t.w.size} ${t.w.type.toLowerCase()}. Estimated net clear ${fails.join(', ')}`,
        required: `Net clear opening ≥ ${EG.area} sq ft (${EG.grade} sq ft for a grade-floor opening), ≥ ${EG.w}" wide, ≥ ${EG.h}" high, sill ≤ ${EG.sill}" above the floor`,
        why: `${fromTags ? 'The plan tags' : 'The schedule lists'} window ${t.w.mark} as a ${t.w.size} ${t.w.type.toLowerCase()}; ${n.basis}, so after the frame it opens to roughly ${inch(n.wIn)} × ${inch(n.hIn)}. That is under the minimum, and it is the only window tagged in ${r.name}. Estimated from the rough size: confirm with the manufacturer’s net clear figures.`,
        fix: `Change window ${t.w.mark} in ${r.name} to a casement, or enlarge it (a 4'-0" × 4'-0" slider opens to about 22" × 44"), and ${fromTags ? 'give its net clear opening and sill height in a window schedule' : 'add net clear opening and sill height to the window schedule'}.`,
        regions: [...(r.rect ? [r.rect] : []), t.at, ...(extWin || fromTags ? [] : [pad(t.w.rect, 3)])],
      })
    }
  }

  // R311.2 egress door from the door schedule
  if (door.rows.length && rooms.length) {
    const hinged = door.rows.filter((d) => /SWING|HINGED|ENTRY|EXTERIOR|FRONT/.test(d.type) || !/POCKET|SLID|BI-?FOLD|BARN|BYPASS/.test(d.type))
    const okDoor = hinged.find((d) => d.wIn >= param('egress-door', 'min_w_in', 36) && d.hIn >= param('egress-door', 'min_h_in', 80))
    if (okDoor) pass({ id: `p${page}-r311-2`, title: 'Egress door size', code: 'CRC R311.2', detail: `Door ${okDoor.mark}, ${okDoor.size} ${okDoor.type.toLowerCase()}` })
    else {
      const big = [...door.rows].sort((a, b) => b.wIn - a.wIn)[0]
      add({
        id: `p${page}-r311-2`, topic: 'door', severity: 'major',
        title: 'No door in the schedule is large enough to be the egress door',
        code: 'CRC R311.2', codeTitle: 'Egress door',
        measured: `Largest side-hinged door: ${hinged[0] ? `${[...hinged].sort((a, b) => b.wIn - a.wIn)[0].size}` : 'none'} (largest overall ${big.size})`,
        required: `One side-hinged exit door with ≥ 32" clear width and ≥ 78" clear height (a 3'-0" × 6'-8" door)`,
        why: 'Every dwelling needs at least one side-hinged egress door. A door narrower than 3\'-0" won’t give 32" clear once the door stop and the open door leaf are subtracted.',
        fix: 'Make the main entry a 3\'-0" × 6\'-8" side-hinged door and list it in the door schedule.',
        regions: door.box ? [door.box] : [],
      })
    }
  }


  // Common corrections that show up as missing notes
  const itemRect = (re: RegExp) => {
    const it = items.find((i) => re.test(i.str.toUpperCase()))
    return it ? pad({ x: it.x, y: it.y, w: it.w, h: it.h }, Math.max(10, it.h)) : undefined
  }

  // R303.3 bathroom ventilation + CALGreen 4.506.1 humidity control
  const baths = rooms.filter((r) => r.kind === 'bath')
  if (baths.length) {
    if (!/EXHAUST|EXH\.? ?FAN|\bE\.?F\.?\b|\bFAN\b|HUMIDISTAT/.test(text)) {
      add({
        id: `p${page}-r303-3`, topic: 'vent', severity: 'major',
        title: `Bathroom exhaust fan not shown${baths.length > 1 ? ` (${baths.length} bathrooms)` : ''}`,
        code: 'CRC R303.3', codeTitle: 'Bathroom ventilation',
        measured: 'No exhaust fan symbol or note found',
        required: 'An exhaust fan ducted to the outside in each bathroom with a tub or shower; in new construction, humidity-controlled (CALGreen 4.506.1)',
        why: 'California requires bathrooms with a tub or shower to have an Energy Star exhaust fan ducted outside, humidity-controlled in new homes. Plan checkers ask for it when it isn’t shown.',
        fix: 'Show an exhaust fan in each bathroom and note: “Energy Star exhaust fan ducted to the exterior, humidity-controlled (CALGreen 4.506.1).”',
        regions: baths.map((r) => r.rect!).filter(Boolean),
      })
    } else pass({ id: `p${page}-r303-3`, title: 'Bathroom exhaust', code: 'CRC R303.3', detail: 'Exhaust fan noted' })
  }

  // R302.6 dwelling–garage separation
  const garages = rooms.filter((r) => /GARAGE/i.test(r.name))
  if (garages.length && rooms.some((r) => r.kind === 'habitable' || r.kind === 'sleeping')) {
    if (!/TYPE ?.?X.?|5\/8"? ?(GYP|TYPE)|GYP(SUM)? BOARD|SELF.?CLOSING/.test(text)) {
      add({
        id: `p${page}-r302-6`, topic: 'garage', severity: 'major',
        title: 'Garage separation from the house is not specified',
        code: 'CRC R302.6', codeTitle: 'Dwelling–garage separation',
        measured: 'No gypsum board or door rating note at the garage',
        required: '½" gypsum board on the garage side of shared walls; ⅝" Type X under habitable rooms above; a solid-core or 20-minute, self-closing door to the house',
        why: 'An attached garage must be separated from the house for fire. Reviewers return plans that don’t call out the wall board and the door.',
        fix: 'Add a note at the garage: the gypsum board on shared walls and ceilings, and a self-closing, self-latching 1⅜" solid-core or 20-minute door into the house.',
        regions: garages.map((r) => r.rect!).filter(Boolean),
      })
    } else pass({ id: `p${page}-r302-6`, title: 'Garage separation', code: 'CRC R302.6', detail: 'Separation noted' })
  }

  // R311.7 stairs
  if (/\bSTAIRS?\b|\bSTAIRWAY\b/.test(text) || items.some((i) => /^(UP|DN|DOWN)$/.test(i.str.trim().toUpperCase()))) {
    if (!/RISER|TREAD|\bR\s*=|\bT\s*=/.test(text)) {
      const at = itemRect(/\bSTAIRS?\b|\bSTAIRWAY\b|^UP$|^DN$/)
      add({
        id: `p${page}-r311-7`, topic: 'stairs', severity: 'major',
        title: 'Stair risers and treads are not dimensioned',
        code: 'CRC R311.7', codeTitle: 'Stairways',
        measured: 'Stair shown without riser, tread, headroom or handrail notes',
        required: `Risers 7¾" max, treads 10" min, 6'-8" headroom, 36" width, handrail 34"–38" high`,
        why: 'Reviewers can’t confirm a stair meets the code without riser and tread dimensions; it is one of the most common correction comments on two-story plans.',
        fix: 'Dimension the stair and add a note: “Risers 7¾" max, treads 10" min, 6\'-8" min headroom, handrail 34"–38" above nosings.”',
        regions: at ? [at] : [],
      })
    } else pass({ id: `p${page}-r311-7`, title: 'Stair dimensions', code: 'CRC R311.7', detail: 'Riser and tread noted' })
  }

  // CPC 507.2 water heater seismic strapping
  if (/WATER HEATER|\bW\.?H\.?\b|TANKLESS/.test(text) && !/TANKLESS/.test(text)) {
    if (!/STRAP|SEISMIC|EARTHQUAKE/.test(text)) {
      const at = itemRect(/WATER HEATER|\bW\.?H\.?\b/)
      add({
        id: `p${page}-cpc-507-2`, topic: 'waterheater', severity: 'minor',
        title: 'Water heater seismic strapping not noted',
        code: 'CPC 507.2', codeTitle: 'Seismic provisions',
        measured: 'Water heater shown with no strapping note',
        required: 'Strapped in the upper and lower third of the tank, the lower strap at least 4" above the controls',
        why: 'California requires water heaters to be braced against earthquakes, and reviewers ask for the note when it’s missing.',
        fix: 'Add a note at the water heater: “Seismic straps at the upper and lower ⅓ of the tank; lower strap at least 4" above the controls (CPC 507.2).”',
        regions: at ? [at] : [],
      })
    }
  }


  // Schedule rows that name a window or door but give no size
  for (const [kind, sched] of [['Window', ownWin], ['Door', ownDoor]] as const) {
    for (const mrow of sched.missing) {
      add({
        id: `p${page}-sched-${kind.toLowerCase()}-${mrow.mark}`, topic: 'schedule', severity: 'minor',
        title: `${kind} ${mrow.mark} is in the schedule with no size`,
        code: 'Plan submittal', codeTitle: `${kind} schedule`,
        measured: `${kind} ${mrow.mark}: ${mrow.type.toLowerCase()}, size blank`,
        required: `Every ${kind.toLowerCase()} in the schedule has its width and height`,
        why: `A reviewer can't check clearances${kind === 'Window' ? ', light, ventilation or egress' : ' or egress'} for an opening with no size, so the schedule comes back as incomplete.`,
        fix: `Add the size of ${kind.toLowerCase()} ${mrow.mark} to the ${kind.toLowerCase()} schedule.`,
        regions: [pad(mrow.rect, 4)],
      })
    }
  }

  // Dimension strings: the pieces along a wall should add up to the overall dimension
  const DIMV = /^(\d{1,3})'\s*-\s*(\d{1,2})(?:\s+(\d)\/(\d))?"$/
  const dims = items
    .filter((i) => !i.vertical && DIMV.test(i.str.trim()))
    .map((i) => {
      const m = i.str.trim().match(DIMV)!
      return { it: i, v: Number(m[1]) * 12 + Number(m[2]) + (m[3] ? Number(m[3]) / Number(m[4]) : 0), cx: i.x + i.w / 2, cy: i.y + i.h / 2 }
    })
  const dimRows: (typeof dims)[] = []
  for (const d of [...dims].sort((a, b) => a.cy - b.cy)) {
    const r = dimRows.find((row) => Math.abs(row[0].cy - d.cy) < Math.max(2.5, d.it.h * 0.35))
    if (r) r.push(d)
    else dimRows.push([d])
  }
  const fmtIn = (v: number) => `${Math.floor(v / 12)}'-${Math.round(v % 12)}"`
  const singles = dimRows.filter((r) => r.length === 1).map((r) => r[0])
  for (const row of rooms.length ? dimRows.filter((r) => r.length >= 3) : []) {
    row.sort((a, b) => a.cx - b.cx)
    const x0 = row[0].it.x, x1 = row[row.length - 1].it.x + row[row.length - 1].it.w
    const sum = row.reduce((t, d) => t + d.v, 0)
    const biggest = Math.max(...row.map((d) => d.v))
    const overall = singles
      .filter((o) => o.cx > x0 && o.cx < x1 && o.v > biggest && o.v > sum * 0.8 && o.v < sum * 1.25)
      .sort((a, b) => Math.abs(a.cy - row[0].cy) - Math.abs(b.cy - row[0].cy))[0]
    if (!overall) continue
    // The string must physically run along a wall that long, at the drawing's scale
    if (scaleFtPerPt && opts.units !== 'px') {
      const spanIn = (x1 - x0) * scaleFtPerPt * 12
      if (spanIn < overall.v * 0.55 || spanIn > overall.v * 1.1) continue
    }
    const where = `${row.map((d) => d.it.str.trim()).join(' + ')}`
    if (Math.abs(sum - overall.v) >= 1) {
      const rowRect = { x: x0, y: Math.min(...row.map((d) => d.it.y)), w: x1 - x0, h: Math.max(...row.map((d) => d.it.y + d.it.h)) - Math.min(...row.map((d) => d.it.y)) }
      add({
        id: `p${page}-dimstring-${Math.round(row[0].cy)}`, topic: 'other', severity: 'major',
        title: `A dimension string adds up to ${fmtIn(sum)}, but the wall is ${fmtIn(overall.v)}`,
        code: 'Plan submittal', codeTitle: 'Dimensions',
        measured: `${where} = ${fmtIn(sum)}`,
        required: `Pieces add up to the overall ${overall.it.str.trim()}`,
        why: `The pieces along this wall total ${fmtIn(Math.abs(overall.v - sum))} ${sum < overall.v ? 'less' : 'more'} than the overall dimension. Either a piece was never dimensioned or one of the numbers is wrong, and a plan checker will ask which.`,
        fix: `Find the missing or wrong segment and correct the string so it totals ${overall.it.str.trim()}.`,
        regions: [pad(rowRect, 6), pad({ x: overall.it.x, y: overall.it.y, w: overall.it.w, h: overall.it.h }, 6)],
      })
    } else pass({ id: `p${page}-dimstring-${Math.round(row[0].cy)}`, title: 'Dimension string adds up', code: 'Plan submittal', detail: `${where} = ${overall.it.str.trim()}` })
  }

  // Schedules
  if (rooms.length) {
    const tags = sizeTags(items)
    if (tags.length >= 3 && !/WINDOW SCHEDULE/.test(text)) pass({ id: `p${page}-win`, title: 'Window and door sizes', code: 'Submittal', detail: `Given in the tags on the plan (${tags.length} tags, e.g. ${tags.find((t) => /[A-Z]/.test(t.str))?.str.trim() ?? tags[0].str.trim()})` })
    else if (/WINDOW SCHEDULE/.test(text)) pass({ id: `p${page}-win`, title: 'Window schedule', code: 'Submittal', detail: 'Present on the sheet' })
    else add({ id: `p${page}-win`, topic: 'schedule', severity: 'minor', title: 'No window schedule on this sheet', code: 'Plan submittal', codeTitle: 'Drawing completeness', why: 'Window sizes and types are needed to check egress, light and ventilation.', fix: 'Add a window schedule or reference the sheet where it appears.', regions: [] })
    if (/DOOR SCHEDULE/.test(text)) pass({ id: `p${page}-door`, title: 'Door schedule', code: 'Submittal', detail: 'Present on the sheet' })
  }

  // Scale
  if (scaleFtPerPt || /SCALE\s*:?\s*(AS NOTED|AS SHOWN|N\.?T\.?S\.?|NOT TO SCALE)|\d+\s*["”″]\s*=\s*\d+\s*['’′]/.test(text)) pass({ id: `p${page}-scale`, title: 'Drawing scale stated', code: 'Submittal', detail: scaleItem ? scaleItem.str.trim() : 'Scale noted on the sheet' })
  else if (rooms.length) add({ id: `p${page}-scale`, topic: 'scale', severity: 'minor', title: 'Drawing scale is not stated', code: 'Plan submittal', codeTitle: 'Drawing completeness', why: 'Plans must be drawn to a stated scale so reviewers can measure them.', fix: 'Add the scale under the drawing title, for example 1/4" = 1\'-0".', regions: [] })

  // Title block: preparer
  const tbText = titleBlock ? items.filter((i) => i.x >= titleBlock!.x).map((i) => i.str).join('\n').toUpperCase() : ''
  if (titleBlock && !/PREPARED BY|DESIGNED BY|DESIGNER|ARCHITECT|ENGINEER|LICEN[SC]E|LIC\.|SIGNATURE|STAMP|COUNTY OF|CITY OF|DEVELOPMENT SERVICES|STANDARD PLANS?/.test(tbText)) {
    // Say only what's missing (a dated title block isn't missing its date), and point at where it goes:
    // an empty box under a heading like CONSULTANT or DRAWN BY, else the largest blank space in the title block
    const hasDate = /\b\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{2,4}\b/.test(tbText)
    const tb = items.filter((i) => i.x >= titleBlock!.x && !i.vertical).sort((a, b) => a.y - b.y)
    const gapAfter = (k: number) => (k + 1 < tb.length ? tb[k + 1].y - (tb[k].y + tb[k].h) : 0)
    let k = tb.findIndex((i, n) => /^(CONSULTANT|DRAWN BY|PREPARED BY|DESIGNER|STAMP|SIGNATURE)S?:?$/.test(i.str.trim().toUpperCase()) && gapAfter(n) > i.h * 3)
    if (k < 0 && tb.length > 1) k = tb.slice(0, -1).reduce((best, _i, n) => (gapAfter(n) > gapAfter(best) ? n : best), 0)
    const slot = k >= 0 ? { x: titleBlock.x, y: tb[k].y - 2, w: titleBlock.w, h: Math.min(gapAfter(k) + tb[k].h + 4, 160) } : titleBlock
    const what = hasDate ? 'Preparer’s name and signature' : 'Preparer’s name, signature and date'
    add({
      id: `p${page}-titleblock`,
      topic: 'titleblock',
      severity: 'minor',
      title: `${what} are missing`,
      code: 'Plan submittal',
      codeTitle: 'Title block',
      measured: `Not found in the title block${hasDate ? ' (a date is shown)' : ''}${k >= 0 && /CONSULTANT|DRAWN BY|PREPARED BY|DESIGNER|STAMP|SIGNATURE/i.test(tb[k].str) ? `; the “${tb[k].str.trim()}” box is empty` : ''}`,
      required: 'Name, contact, signature and date of the person who prepared the plans',
      why: 'The most common reason a submittal is sent back before review even starts.',
      fix: `Add the preparer’s name, license number if any${hasDate ? ' and signature' : ', signature and date'} to the title block${k >= 0 ? ' in the marked space' : ''}.`,
      regions: [slot],
      evidence: k >= 0 ? [tb[k].str.trim()] : [],
    })
  }

  extraChecks(page, items, text, add, pass)

  const order = { critical: 0, major: 1, minor: 2 }
  findings.sort((a, b) => order[a.severity] - order[b.severity])
  pinpoint(findings, { items, rooms, segs: opts.units === 'px' ? undefined : opts.segs, faces, ptPerFt: scaleFtPerPt ? 1 / scaleFtPerPt : undefined })
  return { page, width: W, height: H, sheetNumber, sheetTitle, scaleFtPerPt, rooms, findings, passed, readable, items, schedules: { win: ownWin.rows, door: ownDoor.rows }, notChecked, kind: sheetKind, xrefs, alarms: { smoke: smokeSyms.length, co: coSyms.length, legend: smokeToks.size > 0 || coToks.size > 0, smokeLegend: smokeLegend?.str.trim(), coLegend: coLegend?.str.trim() } }
}
