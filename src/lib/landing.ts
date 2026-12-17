/*
  The landing page's "What it checks today" list. Code sections come from the rule pack for the current edition,
  so the page can't drift from what the engine cites; sections not yet verified against the code text say draft.
*/
import { CA, cite } from '../rules'

export const LANDING_EDITION = Math.max(...Object.keys(CA.editions).map(Number))

export type LandingCheck = { title: string; desc: string; rules: string[] }

export const LANDING_CHECKS: LandingCheck[] = [
  { title: 'Code edition by date', desc: 'From the project brief’s application date · code references on the sheet', rules: ['code-edition'] },
  { title: 'Setbacks vs. zoning', desc: 'Setbacks labeled on the site plan against the minimums in your brief', rules: ['setback'] },
  { title: 'Room size', desc: 'Minimum habitable area and width', rules: ['room-area', 'room-width'] },
  { title: 'Ceiling height', desc: 'Habitable rooms, halls, baths and laundry', rules: ['ceiling-height'] },
  { title: 'Emergency escape', desc: 'Each bedroom’s window sized from the schedule, and its sill height', rules: ['egress-size', 'egress-sill'] },
  { title: 'Hallways and exit door', desc: 'Hall width and the egress door', rules: ['hall-width', 'egress-door'] },
  { title: 'Bath fans, garage, stairs', desc: 'Exhaust fans, garage fire separation, stair dimensions, water heater straps', rules: ['bath-exhaust', 'garage-separation', 'stairs', 'water-heater'] },
  { title: 'Smoke and CO alarms', desc: 'Bedrooms and outside sleeping areas', rules: ['smoke-alarms', 'co-alarms'] },
  { title: 'Calcs on the sheet', desc: 'Crawlspace vent area and the whole-house ventilation rate', rules: ['crawlspace-vents', 'ventilation-rate'] },
  { title: 'Areas agree between sheets', desc: 'The same labeled area with a different value on another sheet', rules: ['area-consistency'] },
  { title: 'Site plan', desc: 'Utilities, drainage, distances to property lines, lot coverage', rules: ['site-utilities', 'site-drainage', 'site-dims', 'lot-coverage'] },
  { title: 'Roof drainage', desc: 'Gutters, downspouts or drains on the roof plan', rules: ['roof-drainage'] },
  { title: 'Cover sheet', desc: 'Scope of work and area data', rules: ['project-description', 'project-data'] },
  { title: 'Submittal basics', desc: 'Scale, schedules, title block and preparer', rules: ['scale', 'window-schedule', 'door-schedule', 'titleblock'] },
  { title: 'Plan set contents', desc: 'Cover, site plan, elevations, sections, energy forms, structural calcs', rules: ['set-contents', 'energy-docs', 'structural-calcs'] },
]

/** "CRC R312.1, R312.2" ("" for plan-submittal checks with no code section): the pack's sections for the current edition, the code name written once per run. */
export function citeLine(c: LandingCheck): { text: string; draft: boolean } {
  const cites = c.rules.map((r) => cite(r, LANDING_EDITION, 'CA'))
  const coded = cites.filter((x) => x.status !== 'universal')
  let prev = ''
  const parts = coded.map((x) => {
    const m = x.code.match(/^(CRC|CPC) (.+)$/)
    if (!m) return (prev = '', x.code)
    const s = m[1] === prev ? m[2] : x.code
    prev = m[1]
    return s
  })
  const text = parts.join(', ')
  return { text, draft: coded.some((x) => x.status === 'draft') }
}
