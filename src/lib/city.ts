import type { CityRef, Finding, NotChecked, Passed, ProjectKind, SheetResult } from './types'
import { finalize } from './finalize'
import type { Guard } from '../rules'

/*
  City layer: the City of San José's own plan-set instructions, cited to page and item.
  Sources (researched from the City's published documents):
   - Form #352, Single-Family, Duplex & Townhouse Projects Plan Set Instructions (version 11/05/2024)
   - Bulletin #211, ADU Building Plan Requirements & Worksheet (version 8/20/2024)
*/

/* The permitting authority is any U.S. permit office (see public/brief.js and authorities.json).
   'California' means no office chosen; only the City of San José has its own rule layer. */
export type Jurisdiction = string
export const SAN_JOSE = 'City of San José, CA'

export const PROJECT_KINDS: { id: ProjectKind; label: string }[] = [
  { id: 'new', label: 'New single-family home' },
  { id: 'addition', label: 'Addition' },
  { id: 'remodel', label: 'Remodel or alteration' },
  { id: 'adu', label: 'ADU' },
  { id: 'new-adu', label: 'New home with ADU' },
]

const SRC = {
  f352: { name: 'San José Form #352, Single-Family Plan Set Instructions (11/05/2024)', url: 'https://sanjoseca.gov/home/showpublisheddocument/107050/638664092003500000' },
  b211: { name: 'San José Bulletin #211, ADU Building Plan Requirements (8/20/2024)', url: 'https://sanjoseca.gov/home/showpublisheddocument/39040' },
}
const ref = (src: keyof typeof SRC, section: string): CityRef => ({ ...SRC[src], section })

export type Derived = { sheets: SheetResult[]; setFindings: Finding[]; setPassed: Passed[]; setNotChecked: NotChecked[]; setNote?: string; guard?: Guard; edition: number; pack?: string; checkedAgainst: string }

/* City layer (San José) on top of the sheets, then the set-level pass: cross-references, count once, jurisdiction guard, citations */
export function applyJurisdiction(base: SheetResult[], jurisdiction: Jurisdiction, kind: ProjectKind): Derived {
  const c = cityLayer(base, jurisdiction, kind)
  const f = finalize(c.sheets, jurisdiction, { cityLayer: jurisdiction === SAN_JOSE })
  return { ...f, setFindings: [...c.setFindings.map((x) => ({ ...x, rule: x.rule ?? { id: `ca-sanjose/${x.id}`, title: x.codeTitle, code: x.code, jurisdiction: SAN_JOSE, sources: x.cityRef ? [{ title: x.cityRef.name, url: x.cityRef.url }] : [], status: 'draft' as const } })), ...f.setFindings], setPassed: [...c.setPassed, ...f.setPassed], setNote: c.setNote }
}

function cityLayer(base: SheetResult[], jurisdiction: Jurisdiction, kind: ProjectKind): { sheets: SheetResult[]; setFindings: Finding[]; setPassed: Passed[]; setNote?: string } {
  if (kind === 'new-adu') kind = 'new'
  const sheets = base.map((s) => ({ ...s, findings: s.findings.map((f) => ({ ...f })), passed: s.passed.map((p) => ({ ...p })) }))
  // A missing preparer block is one comment for the set, not one per sheet
  {
    const T = sheets.filter((s) => s.findings.some((f) => f.topic === 'titleblock'))
    if (T.length > 1) {
      const K = T.slice().sort((a, b) => b.findings.length - a.findings.length)[0]
      T.forEach((s) => { if (s !== K) s.findings = s.findings.filter((f) => f.topic !== 'titleblock') })
      const f = K.findings.find((f) => f.topic === 'titleblock')!
      f.measured = `Not found in the title block on ${T.length} of ${sheets.length} sheets`
      f.fix = (f.fix ? f.fix + ' ' : '') + 'Add it to the title block on every sheet.'
    }
  }
  if (jurisdiction !== SAN_JOSE) return { sheets, setFindings: [], setPassed: [] }

  const adu = kind === 'adu'
  const src = adu ? 'b211' : 'f352'
  const newWork = kind === 'new' || kind === 'addition' || kind === 'adu'
  const existingWork = kind === 'addition' || kind === 'remodel'

  const CITE: Partial<Record<Finding['topic'], CityRef>> = adu
    ? { smoke: ref('b211', 'page 6, item 11'), co: ref('b211', 'page 6, item 12'), ceiling: ref('b211', 'page 8, item 30'), schedule: ref('b211', 'page 4, items 36–37') }
    : {
        smoke: ref('f352', 'page 3, item 56 (smoke alarms)'),
        co: ref('f352', 'page 3, item 57 (carbon monoxide alarms)'),
        ceiling: ref('f352', 'page 5, item 83 (ceiling height)'),
        egress: ref('f352', 'page 5, Rooms, Windows and Egress, items 83–90'),
        area: ref('f352', 'page 5, Rooms, Windows and Egress, items 83–90'),
        width: ref('f352', 'page 5, Rooms, Windows and Egress, items 83–90'),
        schedule: ref('f352', 'page 2, section A-7, items 29 (window schedule) and 30 (door schedule)'),
      }

  for (const s of sheets) {
    for (const f of s.findings) if (CITE[f.topic]) f.cityRef = CITE[f.topic]
    if (!s.rooms.length) continue // the floor-plan items apply to floor plan sheets
    const text = s.items.map((i) => i.str).join('\n').toUpperCase()
    const add = (f: Omit<Finding, 'page' | 'regions'>) => s.findings.push({ ...f, page: s.page, regions: [] })
    const pass = (p: Omit<Passed, 'page'>) => s.passed.push({ ...p, page: s.page })

    if (kind !== 'remodel') {
      if (!/WATER HEATER|\bW\.?H\.?\b|TANKLESS|FURNACE|\bF\.?A\.?U\.?\b|AIR HANDLER|HEAT PUMP/.test(text))
        add({
          id: `p${s.page}-sj-wh`, topic: 'waterheater', severity: 'minor',
          title: 'Water heater and furnace locations are not shown',
          code: 'San José checklist', codeTitle: 'Water heaters and furnaces',
          measured: 'No water heater, furnace or heat pump found on this sheet',
          required: 'Location of each water heater and furnace (or heat pump)',
          why: 'The City’s plan-set instructions ask for these locations so reviewers can check clearances, venting and seismic strapping.',
          fix: 'Show and label the water heater and furnace or heat pump, or reference the mechanical sheet that shows them.',
          cityRef: ref(src, adu ? 'page 11, items 65–68' : 'page 7, Water Heaters, Furnaces and Clothes Dryers, items 114–119'),
        })
      else pass({ id: `p${s.page}-sj-wh`, title: 'Water heater and furnace shown', code: 'San José checklist', detail: 'Found on this sheet' })
    }
    if (newWork) {
      if (!/ATTIC\s*ACC|ATTIC\s*OPEN|SCUTTLE/.test(text))
        add({
          id: `p${s.page}-sj-attic`, topic: 'attic', severity: 'minor',
          title: 'Attic access opening is not shown',
          code: 'San José checklist', codeTitle: 'Attic and under-floor access',
          measured: 'No attic access found on this sheet',
          required: 'An attic access opening where the attic is accessible',
          why: 'The City asks for the attic access location; it is often on the floor plan or the roof plan.',
          fix: 'Show the attic access opening and its size, or reference the sheet that shows it.',
          cityRef: ref(src, adu ? 'page 10, items 59–60' : 'page 6, Ventilation and Access for Attic and Under-Floor, items 108–110'),
        })
      else pass({ id: `p${s.page}-sj-attic`, title: 'Attic access shown', code: 'San José checklist', detail: 'Found on this sheet' })
    }
    if (existingWork) {
      if (!/\bEXIST|\(E\)|\(N\)|NEW WALL|WALL LEGEND|TO BE REMOVED|DEMO/.test(text))
        add({
          id: `p${s.page}-sj-existing`, topic: 'existing', severity: 'major',
          title: 'Existing, new and removed walls are not told apart',
          code: 'San José checklist', codeTitle: 'Floor plans, existing and new',
          measured: 'No wall legend or (E)/(N) labels found',
          required: 'A wall legend, or existing (E), new (N) and removed walls labeled',
          why: 'For additions and alterations, reviewers need to see what is existing and what is new.',
          fix: 'Add a wall legend, or label existing (E), new (N) and removed walls.',
          cityRef: ref(src, adu ? 'page 3, items 20–21' : 'page 1, section A-3, items 13–19'),
        })
    }
    const order = { critical: 0, major: 1, minor: 2 }
    s.findings.sort((a, b) => order[a.severity] - order[b.severity])
  }

  // Plan set contents
  const setFindings: Finding[] = []
  const setPassed: Passed[] = []
  if (sheets.length < 2) {
    return { sheets, setFindings, setPassed, setNote: 'Upload the whole plan set as one PDF to check it has every sheet the City lists (cover, site plan, elevations, sections and more).' }
  }
  const need: [string, string, RegExp, string, boolean][] = adu
    ? [
        ['cover', 'Cover sheet with project data and drawing index', /COVER|TITLE SHEET|PROJECT DATA|GENERAL INFO|INDEX/, 'page 2, items 1–7', true],
        ['site', 'Site plan, drawn to scale', /SITE PLAN|PLOT PLAN/, 'pages 2–3, items 8–18', true],
        ['floor', 'Floor plans, existing and new', /FLOOR PLAN/, 'page 3, items 19–20', true],
        ['elev', 'Exterior elevations', /ELEVATION/, 'page 3, item 22', true],
        ['sect', 'Cross sections in each direction', /SECTION/, 'page 3, item 25', true],
        ['found', 'Foundation and floor framing plans', /FOUNDATION|FRAMING/, 'page 3, item 19', true],
        ['roof', 'Roof framing or truss plan', /ROOF FRAMING|ROOF PLAN|TRUSS/, 'page 3, items 27–30', true],
        ['energy', 'Title 24 energy compliance (CF1R)', /TITLE 24|T-24|ENERGY|CF1R/, 'page 10, items 55–57', true],
      ]
    : [
        ['cover', 'Cover sheet with project data and drawing index', /COVER|TITLE SHEET|PROJECT DATA|GENERAL INFO|INDEX/, 'page 1, section A-1, items 1–7', true],
        ['site', 'Plot (site) plan', /SITE PLAN|PLOT PLAN/, 'page 1, section A-2, items 8–12', kind !== 'remodel'],
        ['floor', 'Floor plans', /FLOOR PLAN/, 'page 1, section A-3, items 13–19', true],
        ['demo', 'Demolition plan', /DEMO/, 'page 1, section A-3, items 13–19', existingWork],
        ['elev', 'Exterior elevations', /ELEVATION/, 'page 1, section A-3, items 13–19', newWork],
        ['sect', 'Typical cross sections', /SECTION/, 'page 1, section A-3, items 13–19', newWork],
        ['found', 'Foundation and framing plans', /FOUNDATION|FRAMING/, 'page 1, section A-3, items 13–20', newWork],
        ['roof', 'Roof framing or truss plans', /ROOF FRAMING|ROOF PLAN|TRUSS/, 'page 2, section A-4, items 21–23', newWork],
        ['energy', 'Title 24 energy documents', /TITLE 24|T-24|ENERGY|CF1R/, 'page 2, Title 24, items 39–42', kind === 'new' || kind === 'addition'],
      ]
  const sheetText = sheets.map((s) => ({ s, t: `${s.sheetTitle ?? ''} ${s.items.filter((i) => i.h >= 9).map((i) => i.str).join(' ')}`.toUpperCase() }))
  for (const [id, label, re, section, applies] of need) {
    if (!applies) continue
    const hit = sheetText.find(({ t }) => re.test(t))
    if (hit) setPassed.push({ id: `set-${id}`, page: 0, title: label, code: 'San José checklist', detail: `Sheet ${hit.s.sheetNumber ?? hit.s.page}`, cityRef: ref(src, section) })
    else
      setFindings.push({
        id: `set-${id}`, page: 0, topic: 'sheets', severity: adu ? 'major' : 'minor',
        title: `${label}: no sheet found`,
        code: 'San José checklist', codeTitle: 'Plan set contents',
        measured: `None of the ${sheets.length} sheets is titled for this`,
        required: adu ? 'Required in an ADU plan set' : 'Listed by the City for this kind of project, as applicable',
        why: 'Missing sheets are a common reason a submittal is returned before review.',
        fix: 'Add this sheet to the set, or note on the cover sheet why it does not apply.',
        regions: [], cityRef: ref(src, section),
      })
  }
  return { sheets, setFindings, setPassed }
}
