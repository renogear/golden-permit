import type { Finding, Passed, Rect, Room, SchedRow, SheetResult, TextItem } from './types'
import { cornerSheetNo, extraChecks, isNoteLabel, refsOtherSheets, sizeTags } from './checks-extra'

/*
  Plan reading + code checks.
  Reads the text layer of a sheet (room labels, dimensions, ceiling notes,
  schedules, title block) and runs California Residential Code checks.
  Every finding carries a code reference, what was measured, what is required,
  and where on the sheet it is.
*/

const ROOM_PATTERNS: [RegExp, Room['kind']][] = [
  [/^(MASTER |PRIMARY |GUEST )?(BED ?ROOM|BEDRM|BDRM)\s*#?\s*\d*$/, 'sleeping'],
  [/^(LIVING|FAMILY|DINING|GREAT|BONUS|REC|MEDIA)( ROOM| RM)?$/, 'habitable'],
  [/^(DEN|OFFICE|STUDY|LIBRARY|NOOK)$/, 'habitable'],
  [/^(KITCHEN|KITCHENETTE)$/, 'kitchen'],
  [/^(MASTER |PRIMARY )?(BATH|BATHROOM|POWDER|POWDER ROOM)\s*\d*$/, 'bath'],
  [/^(LAUNDRY|UTILITY|MUD ROOM|MUDROOM)$/, 'laundry'],
  [/^(HALL|HALLWAY|ENTRY|FOYER|CORRIDOR)$/, 'hall'],
  [/^(CLOSET|W\.?I\.?C\.?|WALK-IN CLOSET|PANTRY|STORAGE|LINEN)$/, 'storage'],
  [/^(GARAGE|CARPORT|MECH|MECHANICAL)$/, 'other'],
]

const DIM_RE = /(\d+)\s*'\s*-?\s*(\d+(?:\.\d+)?)?\s*"?\s*[xX×]\s*(\d+)\s*'\s*-?\s*(\d+(?:\.\d+)?)?\s*"?/
const CLG_RE = /(\d+)\s*'\s*-?\s*(\d+(?:\.\d+)?)?\s*"?\s*(CLG|CEILING|C\.H\.|CLG\.?\s*HT)/i
const SCALE_RE = /(?:SCALE\s*:?\s*)?\b(\d+)(?:\/(\d+))?\s*"\s*=\s*1\s*'\s*-?\s*0?\s*"?/i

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

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase())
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
const egressOk = (n: { wIn: number; hIn: number; area: number }) => n.wIn >= 20 && n.hIn >= 24 && n.area >= 5.7
const inch = (v: number) => `${Math.round(v * 10) / 10}"`

function rectDist(px: number, py: number, r: Rect) {
  const dx = Math.max(r.x - px, 0, px - (r.x + r.w))
  const dy = Math.max(r.y - py, 0, py - (r.y + r.h))
  return Math.hypot(dx, dy)
}

export function analyzeSheet(page: number, W: number, H: number, rawItems: TextItem[], opts: { units?: 'pt' | 'px'; roomBox?: (label: Rect) => Rect | undefined; ext?: { win: SchedRow[]; door: SchedRow[]; from: string } } = {}): SheetResult {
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

  // Rooms: a room label with its dimension and ceiling notes just below it
  const rooms: Room[] = []
  for (const it of items) {
    const kind = roomKind(it.str)
    if (!kind || it.h < 6 || isNoteLabel(it, items)) continue
    const cx = it.x + it.w / 2
    const near = items
      .filter((o) => o !== it && o.y > it.y - 2 && o.y < it.y + it.h * 3.6 && Math.abs(o.x + o.w / 2 - cx) < Math.max(40, it.w))
      .sort((a, b) => a.y - b.y)
    const dimItem = near.find((o) => DIM_RE.test(o.str))
    const clgItem = near.find((o) => CLG_RE.test(o.str))
    const room: Room = { name: titleCase(it.str.trim()), kind, label: it }
    let bottom = it.y + it.h
    if (dimItem) {
      const m = dimItem.str.match(DIM_RE)!
      room.widthFt = ft(m[1], m[2])
      room.depthFt = ft(m[3], m[4])
      room.areaSqFt = room.widthFt * room.depthFt
      bottom = Math.max(bottom, dimItem.y + dimItem.h)
    }
    if (clgItem) {
      const m = clgItem.str.match(CLG_RE)!
      room.ceilingFt = ft(m[1], m[2])
      bottom = Math.max(bottom, clgItem.y + clgItem.h)
    }
    const cy = (it.y + bottom) / 2
    if (opts.units !== 'px' && scaleFtPerPt && room.widthFt && room.depthFt) {
      const w = room.widthFt / scaleFtPerPt
      const h = room.depthFt / scaleFtPerPt
      room.rect = clampRect({ x: cx - w / 2 + 6, y: cy - h / 2 + 6, w: w - 12, h: h - 12 }, W, H)
    } else {
      const block = { x: Math.min(it.x, dimItem?.x ?? it.x), y: it.y, w: Math.max(it.w, dimItem?.w ?? 0), h: bottom - it.y }
      const found = opts.roomBox?.(block)
      room.rect = clampRect(found ?? pad(block, Math.max(14, it.h * 1.4)), W, H)
    }
    rooms.push(room)
  }

  // Room names also appear on sections and elevations; only a floor plan has rooms to check
  if (!rooms.some((r) => r.areaSqFt != null || r.widthFt != null) && !/FLOOR PLAN/.test(text)) rooms.length = 0

  // Title block: the column holding SHEET / PROJECT labels
  const tbItems = items.filter((i) => /^(SHEET (NUMBER|NO\.?|TITLE)|PROJECT|DRAWN BY|DATE)$/i.test(i.str.trim()))
  let titleBlock: Rect | undefined
  if (tbItems.length) {
    const minX = Math.min(...tbItems.map((i) => i.x)) - 16
    titleBlock = clampRect({ x: minX, y: 40, w: W - minX - 30, h: H - 80 }, W, H)
  }

  const findings: Finding[] = []
  const passed: Passed[] = []
  const habitable = rooms.filter((r) => r.kind === 'sleeping' || r.kind === 'habitable')
  const sleeping = rooms.filter((r) => r.kind === 'sleeping')
  const add = (f: Omit<Finding, 'page'>) => findings.push({ ...f, page })
  const pass = (p: Omit<Passed, 'page'>) => passed.push({ ...p, page })

  // R304.1 minimum habitable room area (kitchens exempt)
  for (const r of habitable) {
    if (r.areaSqFt == null) continue
    if (r.areaSqFt < 70) {
      add({
        id: `p${page}-r304-1-${r.name}`,
        topic: 'area',
        severity: 'critical',
        title: `${r.name} is smaller than a habitable room may be`,
        code: 'CRC R304.1',
        codeTitle: 'Minimum habitable room area',
        measured: `${fmtArea(r.areaSqFt)} (${fmtFt(r.widthFt!)} × ${fmtFt(r.depthFt!)})`,
        required: '70 sq ft minimum',
        why: `Habitable rooms other than kitchens need at least 70 sq ft of floor area. As drawn, ${r.name} is ${fmtArea(70 - r.areaSqFt)} short, and a plan reviewer will send this back.`,
        fix: `Enlarge ${r.name} to at least 70 sq ft (for example, 9'-0" × 7'-10"), or change its use so it is no longer a habitable room.`,
        regions: r.rect ? [r.rect] : [],
      })
    } else {
      pass({ id: `p${page}-r304-1-${r.name}`, title: `${r.name} floor area`, code: 'CRC R304.1', detail: `${fmtArea(r.areaSqFt)}, 70 sq ft required` })
    }
  }

  // R304.2 minimum horizontal dimension
  for (const r of habitable) {
    if (r.widthFt == null || r.depthFt == null) continue
    const min = Math.min(r.widthFt, r.depthFt)
    if (min < 7) {
      add({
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
  const needsCeiling = rooms.filter((r) => ['sleeping', 'habitable', 'kitchen', 'bath', 'laundry', 'hall'].includes(r.kind))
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

  if (sleeping.length) {
    const bedRegions = sleeping.map((r) => r.rect!).filter(Boolean)
    // R314 smoke alarms
    if (!/SMOKE|\bS\.?D\.?\b/.test(text)) {
      const hall = rooms.find((r) => r.kind === 'hall')
      add({
        id: `p${page}-r314`,
        topic: 'smoke',
        severity: 'major',
        title: 'Smoke alarm locations are not shown',
        code: 'CRC R314.3',
        codeTitle: 'Smoke alarm locations',
        measured: 'No smoke alarm symbol or note found',
        required: 'In each sleeping room, outside each sleeping area, and on every story',
        why: 'This is one of the most common correction comments on single-family plans.',
        fix: 'Show smoke alarms in each bedroom and in the hall outside the bedrooms, with a legend.',
        regions: hall?.rect ? [...bedRegions, hall.rect] : bedRegions,
      })
    } else pass({ id: `p${page}-r314`, title: 'Smoke alarms shown', code: 'CRC R314.3', detail: 'Smoke alarm notes found on the sheet' })

    // R315 carbon monoxide alarms
    if (!/CARBON MONOXIDE|\bCO\b|C\.O\./.test(text)) {
      add({
        id: `p${page}-r315`,
        topic: 'co',
        severity: 'major',
        title: 'Carbon monoxide alarm locations are not shown',
        code: 'CRC R315',
        codeTitle: 'Carbon monoxide alarms',
        measured: 'No CO alarm symbol or note found',
        required: 'Outside each sleeping area when the home has a fuel-burning appliance or an attached garage',
        why: 'Required in new homes with gas appliances or an attached garage, and often flagged when not shown.',
        fix: 'Show CO alarms outside each sleeping area, or note that the home is all-electric with no attached garage.',
        regions: bedRegions,
      })
    } else pass({ id: `p${page}-r315`, title: 'CO alarms shown', code: 'CRC R315', detail: 'Carbon monoxide notes found on the sheet' })

    // R310 emergency escape
    if (!/EGRESS|E\.?E\.?R\.?O|EMERGENCY ESCAPE/.test(text)) {
      add({
        id: `p${page}-r310`,
        topic: 'egress',
        severity: 'major',
        title: 'Bedroom emergency escape windows are not identified',
        code: 'CRC R310.1',
        codeTitle: 'Emergency escape and rescue openings',
        measured: `${sleeping.length} bedroom${sleeping.length > 1 ? 's' : ''}, no egress window called out`,
        required: 'Each sleeping room needs an escape opening: 5.7 sq ft net clear, 20" wide, 24" high, sill at 44" max',
        why: 'Reviewers need to see which window serves as each bedroom’s escape opening and its net clear size.',
        fix: 'Tag the egress window in each bedroom and add net clear opening dimensions and sill height to the window schedule.',
        regions: bedRegions,
      })
    } else pass({ id: `p${page}-r310`, title: 'Egress windows identified', code: 'CRC R310.1', detail: 'Escape openings called out' })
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
  if (win.rows.length && sleeping.length) {
    const marks = new Map(win.rows.map((w) => [w.mark, w]))
    const inSched = (i: TextItem) => [win.box, door.box].some((b) => b && i.x >= b.x - 4 && i.x <= b.x + b.w + 4 && i.y >= b.y - 4 && i.y <= b.y + b.h + 4)
    const reach = opts.units === 'px' ? W * 0.04 : 40
    const tagsByRoom = new Map<Room, { w: SchedRow; at: Rect }[]>()
    for (const t of items) {
      const k = t.str.trim().toUpperCase()
      if (!marks.has(k) || inSched(t) || (titleBlock && t.x >= titleBlock.x)) continue
      const cx = t.x + t.w / 2, cy = t.y + t.h / 2
      let best: Room | undefined, bd = Infinity
      for (const r of rooms) if (r.rect) { const d = rectDist(cx, cy, r.rect); if (d < bd) { bd = d; best = r } }
      if (!best || bd > reach) continue
      const list = tagsByRoom.get(best) ?? []
      list.push({ w: marks.get(k)!, at: { x: t.x - t.h, y: t.y - t.h * 0.6, w: t.w + 2 * t.h, h: t.h * 2.2 } })
      tagsByRoom.set(best, list)
    }
    for (const r of sleeping) {
      const tags = tagsByRoom.get(r)
      if (!tags?.length) continue
      const judged = tags.map((t) => ({ ...t, n: netClear(t.w) })).filter((t) => t.n)
      if (!judged.length) continue
      const okOne = judged.find((t) => egressOk(t.n!))
      if (okOne) {
        pass({ id: `p${page}-r310-2-${r.name}`, title: `${r.name} escape window`, code: 'CRC R310.2', detail: `Window ${okOne.w.mark}${schedNote(!extWin)} (${okOne.w.size} ${okOne.w.type.toLowerCase()}) ≈ ${inch(okOne.n!.wIn)} × ${inch(okOne.n!.hIn)} clear, ${okOne.n!.area.toFixed(1)} sq ft` })
        continue
      }
      const t = judged.sort((a, b) => b.n!.area - a.n!.area)[0]
      const n = t.n!
      const fails = [n.wIn < 20 && `width ≈ ${inch(n.wIn)} (20" min)`, n.hIn < 24 && `height ≈ ${inch(n.hIn)} (24" min)`, n.area < 5.7 && `area ≈ ${n.area.toFixed(1)} sq ft (5.7 min)`].filter(Boolean) as string[]
      add({
        id: `p${page}-r310-2-${r.name}`, topic: 'egress', severity: 'critical',
        title: `${r.name}’s window likely can’t serve as an escape opening`,
        code: 'CRC R310.2', codeTitle: 'Emergency escape opening size',
        measured: `Window ${t.w.mark}${schedNote(!extWin)}: ${t.w.size} ${t.w.type.toLowerCase()}. Estimated net clear ${fails.join(', ')}`,
        required: `Net clear opening ≥ 5.7 sq ft, ≥ 20" wide, ≥ 24" high, sill ≤ 44" above the floor`,
        why: `The schedule lists window ${t.w.mark} as a ${t.w.size} ${t.w.type.toLowerCase()}; ${n.basis}, so after the frame it opens to roughly ${inch(n.wIn)} × ${inch(n.hIn)}. That is under the minimum, and it is the only window tagged in ${r.name}. Estimated from the rough size: confirm with the manufacturer’s net clear figures.`,
        fix: `Change window ${t.w.mark} in ${r.name} to a casement, or enlarge it (a 4'-0" × 4'-0" slider opens to about 22" × 44"), and add net clear opening and sill height to the window schedule.`,
        regions: [...(r.rect ? [r.rect] : []), t.at, ...(extWin ? [] : [pad(t.w.rect, 3)])],
      })
    }
  }

  // R311.2 egress door from the door schedule
  if (door.rows.length && rooms.length) {
    const hinged = door.rows.filter((d) => /SWING|HINGED|ENTRY|EXTERIOR|FRONT/.test(d.type) || !/POCKET|SLID|BI-?FOLD|BARN|BYPASS/.test(d.type))
    const okDoor = hinged.find((d) => d.wIn >= 36 && d.hIn >= 80)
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
    add({
      id: `p${page}-titleblock`,
      topic: 'titleblock',
      severity: 'minor',
      title: 'Preparer’s name, signature and date are missing',
      code: 'Plan submittal',
      codeTitle: 'Title block',
      measured: 'Not found in the title block',
      required: 'Name, contact, signature and date of the person who prepared the plans',
      why: 'The most common reason a submittal is sent back before review even starts.',
      fix: 'Add the preparer’s name, license number if any, signature and date to the title block.',
      regions: [titleBlock],
    })
  }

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
  })()

  extraChecks(page, items, text, add, pass)

  const order = { critical: 0, major: 1, minor: 2 }
  findings.sort((a, b) => order[a.severity] - order[b.severity])
  return { page, width: W, height: H, sheetNumber, sheetTitle, scaleFtPerPt, rooms, findings, passed, readable, items, schedules: { win: ownWin.rows, door: ownDoor.rows } }
}
