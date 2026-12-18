/* Plan-set items that real city comment letters flag often and that the drawings alone can answer.
   Measured on 313 comments from firms' letters (Dec 2026): site plan utilities and drainage, lot coverage,
   roof drainage, the project description and area data on the cover, and the same area stated two ways.
   Like the other set checks, these never pass on something they didn't read, and with one uploaded sheet
   a missing item is "not checked", since it can be on a sheet that wasn't uploaded. */
import type { Finding, NotChecked, Passed, SheetResult, TextItem } from './types'

const textOf = (s: SheetResult) => s.items.map((i) => i.str).join('\n').toUpperCase()
const label = (s: SheetResult) => s.sheetNumber ?? `page ${s.page}`

/** Text items joined into lines: items whose vertical centers are within half a line of each other, left to right. */
export function lines(items: TextItem[]): { str: string; items: TextItem[] }[] {
  const sorted = [...items].filter((i) => i.str.trim()).sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || a.x - b.x)
  const out: { cy: number; h: number; items: TextItem[] }[] = []
  for (const it of sorted) {
    const cy = it.y + it.h / 2
    const row = out.find((r) => Math.abs(r.cy - cy) < Math.max(r.h, it.h) * 0.5)
    if (row) row.items.push(it)
    else out.push({ cy, h: it.h, items: [it] })
  }
  return out.map((r) => {
    const its = r.items.sort((a, b) => a.x - b.x)
    return { str: its.map((i) => i.str.trim()).join(' '), items: its }
  })
}

/* "CONDITIONED AREA: 1,624 SF", "(E) RESIDENCE 1,640 SQ. FT.", "TOTAL LIVING AREA = 2,105 S.F." */
const AREA = /((?:\((?:E|N)\)\s*)?(?:(?:EXISTING|NEW|PROPOSED|TOTAL|ADDED|GROSS|NET|FIRST|SECOND|THIRD|MAIN|UPPER|LOWER|1ST|2ND|3RD)\s+){0,3}(?:RESIDENCE|HOUSE|DWELLING|LIVING|CONDITIONED|HABITABLE|GARAGE|ADU|DECK|BUILDING|FLOOR|LOT|ACCESSORY DWELLING UNIT|PORCH|BASEMENT)(?:\s+(?:AREA|SPACE|SIZE))?)\s*[:=\-–]?\s*([\d,]{2,7}(?:\.\d+)?)\s*(?:SF|S\.F\.?|SQ\.?\s*FT\.?|SQUARE\s+FEET|FT2|FT²)\b/g
const keyOf = (s: string) => s.replace(/\(E\)/, 'EXISTING').replace(/\(N\)/, 'NEW').replace(/[^A-Z0-9 ]/g, ' ').replace(/\b1ST\b/, 'FIRST').replace(/\b2ND\b/, 'SECOND').replace(/\b3RD\b/, 'THIRD').replace(/\s+/g, ' ').trim()

export type AreaMention = { key: string; value: number; quote: string; sheet: SheetResult }
export function areaMentions(sheets: SheetResult[]): AreaMention[] {
  const out: AreaMention[] = []
  for (const s of sheets)
    for (const l of lines(s.items)) {
      const u = l.str.toUpperCase()
      AREA.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = AREA.exec(u))) {
        const value = Number(m[2].replace(/,/g, ''))
        if (!(value >= 20)) continue
        out.push({ key: keyOf(m[1]), value, quote: l.str.substr(m.index, m[0].length).trim(), sheet: s })
      }
    }
  return out
}

const UTIL = /UTILIT(?:Y|IES)|\b(?:GAS|ELECTRIC(?:AL)?|WATER|SEWER|SEPTIC|POWER|PG&E|PG ?& ?E)\b[^\n]{0,30}\b(?:METER|SERVICE|LINE|LATERAL|PANEL|POLE|CONNECTION|TANK|MAIN)\b|JOINT TRENCH|CLEAN ?OUT|\bS\.?S\.?C\.?O\.?\b/
const DRAIN = /DRAIN|DOWNSPOUT|SWALE|SPLASH ?BLOCK|GRADE AWAY|CATCH BASIN|SLOPE AWAY|\d+(?:\.\d+)?\s*%\s*(?:MIN|SLOPE)|FLOW LINE|SURFACE FLOW|DIRECTION OF FLOW|DISPERSION/
const COVER = /LOT COVERAGE|BUILDING COVERAGE|SITE COVERAGE|IMPERVIOUS|PERVIOUS|FLOOR AREA RATIO|\bF\.A\.R\.?\b/
const ROOFDRAIN = /GUTTER|DOWNSPOUT|\bD\.?S\.?\b|SCUPPER|ROOF DRAIN|LEADER|RAIN ?CHAIN|OVERFLOW DRAIN|CONDUCTOR HEAD/
const DESCRIPTION = /PROJECT DESCRIPTION|SCOPE OF WORK|DESCRIPTION OF WORK|PROJECT SCOPE|WORK DESCRIPTION|SCOPE:/
/* A sheet still marked as a working copy. Matched on whole lines so "draft stop", "draft hood" and a
   "preliminary title report" note never count. */
const NOTFINAL = /NOT FOR CONSTRUCTION|NOT FOR PERMIT|FOR REVIEW ONLY|PROGRESS (?:SET|PRINT)|^(?:DRAFT|PRELIMINARY)(?: (?:SET|ONLY|COPY|DRAWINGS?|PLANS?))?$|^(?:DRAFT|PRELIMINARY)\s*[-–:]\s*NOT FOR/
/* Work that adds electrical load, and the calculation reviewers ask for when they see it.
   In one city's 19 residential comment letters (Dec 2026), 8 asked for a load calculation. */
const ADDSLOAD = /HEAT PUMP|MINI[- ]?SPLIT|EV CHARG|ELECTRIC VEHICLE|(?:PANEL|SERVICE)\s+UPGRADE|UPGRADE[^\n]{0,30}(?:PANEL|SERVICE)|SUB-?PANEL|INDUCTION|TANKLESS ELECTRIC|GAS TO ELECTRIC|ALL[- ]ELECTRIC|ENERGY STORAGE|BATTERY/
const LOADCALC = /LOAD CALC|LOAD SUMMARY|SERVICE CALC|PANEL SCHEDULE|NEC 220|CEC 220|ARTICLE 220|DEMAND LOAD|CONNECTED LOAD/
const AREADATA = /\bAREA\b[^\n]{0,40}\d[\d,]*\s*(?:SF|S\.F\.?|SQ\.?\s*FT)|\d[\d,]*\s*(?:SF|S\.F\.?|SQ\.?\s*FT)/

export function setItemChecks(sheets: SheetResult[]): { findings: Finding[]; passed: Passed[]; notChecked: NotChecked[] } {
  const findings: Finding[] = [], passed: Passed[] = [], notChecked: NotChecked[] = []
  if (!sheets.length) return { findings, passed, notChecked }
  const many = sheets.length > 1
  const page = sheets[0].page
  const all = sheets.map(textOf).join('\n')
  const nc = (id: string, title: string, reason: string) => notChecked.push({ id, page: 0, title, code: 'Plan submittal', reason })

  // 1. The same area, stated two different ways on two sheets
  const byKey = new Map<string, AreaMention[]>()
  for (const a of areaMentions(sheets)) byKey.set(a.key, [...(byKey.get(a.key) ?? []), a])
  let n = 0
  for (const [key, ms] of byKey) {
    // One mention per sheet and value; flag only when two sheets give different values
    const seen = new Set<string>(), across: AreaMention[] = []
    for (const m of ms) { const k = `${m.sheet.page}:${m.value}`; if (!seen.has(k)) { seen.add(k); across.push(m) } }
    if (!across.some((m) => across.some((o) => o.value !== m.value && o.sheet.page !== m.sheet.page))) continue
    const where = across.map((m) => `${m.value.toLocaleString('en-US')} sq ft on ${label(m.sheet)}`).join(', ')
    findings.push({
      id: `set-area-consistency-${n++}`, page: across[0].sheet.page, topic: 'other', severity: 'minor', confidence: 0.75,
      title: `${key.toLowerCase().replace(/^\w/, (c) => c.toUpperCase())} is given two different ways`, code: 'Plan submittal', codeTitle: 'Project data',
      measured: where, required: 'The same area, stated the same way on every sheet',
      why: 'When the data table and the site or floor plan disagree on an area, the reviewer can’t tell which is right and asks for it to be made consistent before checking anything that depends on it (coverage, FAR, fees).',
      fix: `Confirm the correct ${key.toLowerCase()} and use it on every sheet.`,
      regions: [], evidence: across.map((m) => m.quote),
    })
  }
  if (!findings.length && byKey.size && [...byKey.values()].some((ms) => new Set(ms.map((m) => m.sheet.page)).size > 1))
    passed.push({ id: 'set-area-consistency', page, title: 'Areas agree between sheets', code: 'Plan submittal', detail: [...byKey.entries()].filter(([, ms]) => new Set(ms.map((m) => m.sheet.page)).size > 1).map(([k, ms]) => `${k.toLowerCase()} ${ms[0].value.toLocaleString('en-US')} sq ft`).slice(0, 3).join(', '), confidence: 0.7 })

  // 2. Site plan: utilities, drainage
  const site = sheets.filter((s) => s.kind === 'site')
  const siteRead = site.filter((s) => s.readable)
  const siteItem = (rule: string, title: string, re: RegExp, miss: Omit<Finding, 'id' | 'page' | 'regions' | 'title' | 'code' | 'codeTitle'> & { title: string; codeTitle: string; code?: string }) => {
    if (!site.length) { if (many) nc(`set-${rule}`, title, 'No site plan in this upload'); return }
    if (!siteRead.length) { nc(`set-${rule}`, title, 'The site plan couldn’t be read'); return }
    const st = siteRead.map(textOf).join('\n')
    const m = st.match(re)
    if (m) passed.push({ id: `set-${rule}`, page: siteRead[0].page, title, code: miss.code ?? 'Plan submittal', detail: `Shown on ${siteRead.map(label).join(', ')} (“${m[0].trim().slice(0, 40)}”)`, confidence: 0.6 })
    else findings.push({ ...miss, id: `set-${rule}`, page: siteRead[0].page, code: miss.code ?? 'Plan submittal', regions: [], measured: `Nothing on ${siteRead.map(label).join(', ')} reads as ${title.toLowerCase()}` })
  }
  siteItem('site-utilities', 'Utilities on the site plan', UTIL, {
    topic: 'setback', severity: 'minor', confidence: 0.6, title: 'Site plan doesn’t show the utilities', codeTitle: 'Site plan',
    why: 'Reviewers ask for existing and new gas, electric, water and sewer or septic locations, and whether each is new, relocated or to remain. It was among the most frequent site plan comments in the letters we measured.',
    fix: 'Show the gas and electric meters, water service, sewer lateral or septic system, and label each existing, new or relocated.',
  })
  siteItem('site-drainage', 'Site drainage', DRAIN, {
    topic: 'setback', severity: 'minor', confidence: 0.6, title: 'Site plan doesn’t show drainage', codeTitle: 'Site drainage (grade away from the foundation)',
    why: 'The code requires the lot to drain away from the foundation (a 6-inch fall in the first 10 feet), and reviewers ask to see drainage direction, downspouts and where the water goes.',
    fix: 'Show drainage arrows or slopes away from the house, downspout locations and their discharge (splash blocks, dispersion or area drains).',
  })

  // 3. Lot coverage / impervious area: on any sheet
  if (COVER.test(all)) passed.push({ id: 'set-lot-coverage', page, title: 'Lot coverage or impervious area', code: 'Zoning', detail: `Tabulated (“${all.match(COVER)![0]}”)`, confidence: 0.6 })
  else if (many && (site.length || sheets.some((s) => s.kind === 'cover'))) findings.push({
    id: 'set-lot-coverage', page, topic: 'setback', severity: 'minor', verdict: 'NEEDS_REVIEW', confidence: 0.5, title: 'No lot coverage or impervious area table', code: 'Zoning', codeTitle: 'Project data',
    why: 'Many offices ask for existing and proposed lot coverage or impervious area, in square feet, to check zoning limits and stormwater rules. Not every office requires it, so confirm with yours.',
    fix: 'Add a table of existing and proposed lot coverage (or impervious and pervious area) in square feet, and list the new and replaced impervious area.',
    regions: [],
  })
  // one uploaded sheet: the set-contents note already says the set can't be checked

  // 4. Roof drainage on the roof plan
  const roof = sheets.filter((s) => s.kind === 'roof' && s.readable)
  if (roof.length) {
    const rt = roof.map(textOf).join('\n')
    const m = rt.match(ROOFDRAIN)
    if (m) passed.push({ id: 'set-roof-drainage', page: roof[0].page, title: 'Roof drainage', code: 'Plan submittal', detail: `Shown on ${roof.map(label).join(', ')} (“${m[0]}”)`, confidence: 0.6 })
    else findings.push({
      id: 'set-roof-drainage', page: roof[0].page, topic: 'other', severity: 'minor', confidence: 0.6, title: 'Roof plan doesn’t show gutters or downspouts', code: 'Plan submittal', codeTitle: 'Roof drainage',
      measured: `Nothing on ${roof.map(label).join(', ')} reads as a gutter, downspout, scupper or roof drain`,
      why: 'Reviewers ask where the roof water goes: gutters (with leaf screens in many areas), downspouts, and how they tie into the site drainage.',
      fix: 'Call out gutters and downspouts on the roof plan and show how they connect to the site drainage.', regions: [],
    })
  }

  // 5. Cover sheet: project description and area data
  const cover = sheets.filter((s) => s.kind === 'cover' && s.readable)
  if (cover.length) {
    const ct = cover.map(textOf).join('\n')
    const d = ct.match(DESCRIPTION)
    if (d) passed.push({ id: 'set-project-description', page: cover[0].page, title: 'Project description', code: 'Plan submittal', detail: `On ${cover.map(label).join(', ')}`, confidence: 0.7 })
    else findings.push({
      id: 'set-project-description', page: cover[0].page, topic: 'sheets', severity: 'minor', confidence: 0.7, title: 'Cover sheet has no project description', code: 'Plan submittal', codeTitle: 'Project data',
      why: 'Reviewers ask for a complete description of the scope of work on the first sheet, naming every part of it (an addition, a deck, a garage).',
      fix: 'Add a “Project description” or “Scope of work” block to the cover sheet that lists every part of the work.', regions: [],
    })
    if (AREADATA.test(ct)) passed.push({ id: 'set-project-data', page: cover[0].page, title: 'Area data on the cover', code: 'Plan submittal', detail: `Areas tabulated on ${cover.map(label).join(', ')}`, confidence: 0.6 })
    else findings.push({
      id: 'set-project-data', page: cover[0].page, topic: 'sheets', severity: 'minor', confidence: 0.6, title: 'Cover sheet has no area data', code: 'Plan submittal', codeTitle: 'Project data',
      why: 'Reviewers ask for the existing, new and total areas (house, garage, decks) on the first sheet.',
      fix: 'Add a project data table with existing, new and total area for each part of the work (conditioned space, garage, decks).', regions: [],
    })
  } else if (many && !sheets.some((s) => s.kind === 'cover')) {
    if (!DESCRIPTION.test(all)) findings.push({
      id: 'set-project-description', page, topic: 'sheets', severity: 'minor', verdict: 'NEEDS_REVIEW', confidence: 0.5, title: 'No project description in the set', code: 'Plan submittal', codeTitle: 'Project data',
      why: 'Reviewers ask for a complete description of the scope of work on the first sheet.', fix: 'Add a cover sheet with a project description that lists every part of the work.', regions: [],
    })
  }

  // 5b. An electrical load calculation when the work adds load (heat pump, EV charger, panel or service upgrade)
  const loadHit = sheets.filter((x) => x.readable).map((x) => ({ x, t: x.items.find((i) => ADDSLOAD.test(i.str.toUpperCase())) })).find((h) => h.t)
  if (loadHit) {
    const calc = sheets.find((x) => LOADCALC.test(textOf(x)))
    if (calc) passed.push({ id: 'set-load-calc', page: calc.page, title: 'Electrical load calculation', code: 'Plan submittal', detail: `On ${label(calc)}`, confidence: 0.6 })
    else if (many) findings.push({
      id: 'set-load-calc', page: loadHit.x.page, topic: 'other', severity: 'minor', confidence: 0.6, title: 'No electrical load calculation in the set', code: 'Plan submittal', codeTitle: 'Electrical load calculation',
      measured: `“${loadHit.t!.str.trim()}” on ${label(loadHit.x)}, and no load calculation or panel schedule on any sheet`, required: 'A load calculation showing the service and panels can carry the new load',
      why: 'When the work adds electrical load, reviewers ask for a load calculation to show the existing or upgraded service is large enough, with the panel size and location.',
      fix: 'Add a load calculation (and the panel schedule) for the service and any subpanel, and show the service size and location on the site plan.',
      regions: [], evidence: [loadHit.t!.str.trim()],
    })
    else nc('set-load-calc', 'Electrical load calculation', 'The work adds electrical load, but only one sheet was uploaded. The load calculation may be on another sheet.')
  }

  // 6. Working-copy marks left on a sheet: "DRAFT", "NOT FOR CONSTRUCTION", "PROGRESS SET"
  const readable = sheets.filter((s) => s.readable)
  if (readable.length) {
    const marked: { s: SheetResult; quote: string }[] = []
    for (const s of readable) {
      // One piece of text at a time: joining a line can glue a title-block note to an unrelated dimension beside it
      const hit = s.items.find((i) => NOTFINAL.test(i.str.trim().toUpperCase()))
      if (hit) marked.push({ s, quote: hit.str.trim() })
    }
    if (marked.length) findings.push({
      id: 'set-draft-marks', page: marked[0].s.page, topic: 'sheets', severity: 'minor', confidence: 0.7,
      title: marked.length > 1 ? `${marked.length} sheets are still marked as a draft` : 'A sheet is still marked as a draft', code: 'Plan submittal', codeTitle: 'Submittal basics',
      measured: marked.map((m) => `“${m.quote}” on ${label(m.s)}`).join(', '), required: 'A permit set with no draft, preliminary or not-for-construction marks',
      why: 'Reviewers send back sets that still carry draft or not-for-construction notes, because they can’t tell whether the drawings are final.',
      fix: 'Remove the draft marks and any notes written to the owner before submitting.',
      regions: [], evidence: marked.map((m) => m.quote),
    })
    else passed.push({ id: 'set-draft-marks', page: readable[0].page, title: 'No draft marks', code: 'Plan submittal', detail: `No draft or not-for-construction marks read on ${readable.length === 1 ? label(readable[0]) : `${readable.length} sheets`}`, confidence: 0.6 })
  }
  return { findings, passed, notChecked }
}
