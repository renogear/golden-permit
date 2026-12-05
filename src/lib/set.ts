import type { Seg } from './vectors'
import { analyzeSheet } from './engine'
import type { Finding, Passed, SchedRow, SheetKind, SheetResult } from './types'

/*
  A plan set is read as a whole. Real sets put the smoke alarm legend on the
  electrical sheet, the window schedule on A7 and the water heater note on the
  plumbing or general-notes sheet. A per-sheet "not shown" finding is only kept
  when nothing anywhere in the set covers it.
*/

const NOTE_CHECKS: { suffix: RegExp; re: RegExp; what: string }[] = [
  { suffix: /^r303-3$/, re: /EXHAUST|EXH\.? ?FAN|HUMIDISTAT|\bFAN\b/, what: 'Bathroom exhaust' },
  { suffix: /^r302-6$/, re: /TYPE ?.?X.?|5\/8"? ?(GYP|TYPE)|SELF.?CLOSING/, what: 'Garage separation' },
  { suffix: /^cpc-507-2$/, re: /STRAP|SEISMIC|EARTHQUAKE/, what: 'Water heater strapping' },
  { suffix: /^win$/, re: /WINDOW SCHEDULE/, what: 'Window schedule' },
]

const label = (s: SheetResult) => s.sheetNumber ?? `page ${s.page}`
const textOf = (s: SheetResult) => s.items.map((i) => i.str).join('\n').toUpperCase()

export function readSet(sheets: SheetResult[], reanalyze: (s: SheetResult, ext: { win: SchedRow[]; door: SchedRow[]; from: string }) => SheetResult): SheetResult[] {
  if (sheets.length < 2) return sheets

  // 1. Floor plans without their own schedules use the set's schedule sheet
  const schedSheet = sheets.find((s) => s.schedules && (s.schedules.win.length || s.schedules.door.length))
  let out = sheets
  if (schedSheet) {
    out = sheets.map((s) =>
      s !== schedSheet && s.rooms.length && !s.schedules?.win.length && !s.schedules?.door.length
        ? reanalyze(s, { win: schedSheet.schedules!.win, door: schedSheet.schedules!.door, from: label(schedSheet) })
        : s,
    )
  }

  // 2. "Not shown" findings that another sheet covers become passed checks
  const texts = out.map(textOf)
  return out.map((s, idx) => {
    const keep: Finding[] = []
    const passed: Passed[] = [...s.passed]
    for (const f of s.findings) {
      const suffix = f.id.replace(/^p\d+-/, '')
      const check = NOTE_CHECKS.find((c) => c.suffix.test(suffix))
      const other = check ? out.findIndex((_, j) => j !== idx && check.re.test(texts[j])) : -1
      if (check && other >= 0) passed.push({ id: f.id, page: s.page, title: check.what, code: f.code, detail: `Shown on sheet ${label(out[other])}` })
      else keep.push(f)
    }
    return keep.length === s.findings.length ? s : { ...s, findings: keep, passed }
  })
}

/* Smoke, CO and escape openings are not here: a note on another sheet isn't evidence. finalize.ts resolves those from symbols and cross-references. */
export function analyzeSet(raw: { page: number; width: number; height: number; items: SheetResult['items']; segs?: Seg[] }[], kinds: Record<number, SheetKind> = {}): SheetResult[] {
  const first = raw.map((r) => analyzeSheet(r.page, r.width, r.height, r.items, { kind: kinds[r.page], segs: r.segs }))
  return readSet(first, (s, ext) => {
    const r = raw.find((x) => x.page === s.page)!
    return analyzeSheet(r.page, r.width, r.height, r.items, { ext, kind: kinds[r.page], segs: r.segs })
  })
}
