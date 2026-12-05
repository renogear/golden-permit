/*
  Rule packs: requirements as data (thresholds, section numbers per edition, sources, verification status).
  The engine reads thresholds from here and every finding, pass and "not checked" item is cited from here.
  Adding a jurisdiction means adding a pack file, not engine code.
*/
import ca from './ca-crc.json'
import sj from './ca-sanjose.json'
import fl from './fl-fbcr.json'
import type { SheetResult } from '../lib/types'

type Src = { title: string; url: string; status?: string; note?: string }
type PackRule = { title: string; code?: string; params?: Record<string, number>; sections?: Record<string, string>; sources?: string[]; status?: string; verified?: string; note?: string }
export type Pack = { pack: string; jurisdiction: string; state: string; code: string; abbrev: string; edition_note?: string; editions: Record<string, { applies: string; base: string; from?: string; label?: string }>; sources: Record<string, Src>; rules: Record<string, PackRule>; universal: Record<string, PackRule>; ca_only?: Record<string, string> }
export type RuleCite = { id: string; title: string; code: string; edition?: string; section?: string; jurisdiction: string; sources: { title: string; url: string }[]; status: 'verified' | 'draft' | 'universal'; note?: string }

export const PACKS: Record<string, Pack> = { 'ca-crc': ca as Pack, 'fl-fbcr': fl as unknown as Pack }
const BY_STATE: Record<string, Pack> = { CA: PACKS['ca-crc'], FL: PACKS['fl-fbcr'] }
export const CA = PACKS['ca-crc']
export const SAN_JOSE_SOURCES = (sj as { sources: Record<string, Src> }).sources

export const param = (rule: string, key: string, fallback: number) => CA.rules[rule]?.params?.[key] ?? fallback

/* finding / pass / not-checked id -> rule key and subject (room) */
const IDS: [RegExp, string][] = [
  [/^r304-1-(.+)$/, 'room-area'], [/^r304-2-(.+)$/, 'room-width'], [/^r305-missing$/, 'ceiling-noted'], [/^r305$/, 'ceiling-noted'],
  [/^r305-(.+)$/, 'ceiling-height'], [/^r310$/, 'egress-identified'], [/^r310-2-(.+)$/, 'egress-size'], [/^r310-sill-(.+)$/, 'egress-sill'], [/^r314$/, 'smoke-alarms'], [/^r315$/, 'co-alarms'],
  [/^r311-2$/, 'egress-door'], [/^r311-6-(.+)$/, 'hall-width'], [/^r311-7$/, 'stairs'], [/^r303-3$/, 'bath-exhaust'], [/^r302-6$/, 'garage-separation'],
  [/^cpc-507-2$/, 'water-heater'], [/^win$/, 'window-schedule'], [/^door$/, 'door-schedule'], [/^scale$/, 'scale'], [/^titleblock$/, 'titleblock'],
  [/^code-edition$/, 'code-edition'], [/^r408-vents$/, 'crawlspace-vents'], [/^150o-rate$/, 'ventilation-rate'], [/^setback-(.+)$/, 'setback'],
  [/^dimstring-/, 'dimension-string'], [/^sched-(.+)$/, 'schedule-row'], [/^rooms(?:-(.+))?$/, 'rooms-detected'], [/^set-contents-(.+)$/, 'set-contents'],
  [/^energy-docs$/, 'energy-docs'], [/^calgreen$/, 'calgreen'], [/^structural-calcs$/, 'structural-calcs'], [/^site-dims$/, 'site-dims'],
]
export function ruleOf(id: string): { rule: string; subject: string } {
  const suf = id.replace(/^(p\d+|set)-/, '')
  for (const [re, rule] of IDS) {
    const m = suf.match(re)
    if (m) return { rule, subject: m[1] ?? '' }
  }
  // set-level ids carry the rule name itself ("set-dimension-string-3")
  const bare = suf.replace(/-\d+$/, '')
  if (bare in CA.rules || bare in CA.universal) return { rule: bare, subject: '' }
  return { rule: suf, subject: '' }
}
export const isUniversal = (rule: string) => rule in CA.universal && !(rule in CA.rules)

export function cite(rule: string, edition: number, jurisdiction: string, pack: Pack | null = CA): RuleCite {
  if (pack && pack.rules[rule]) {
    const r = pack.rules[rule]
    const ed = String(edition)
    const section = r.sections?.[ed]
    return {
      id: `${pack.pack}/${rule}`, title: r.title, code: `${r.code ?? pack.abbrev}${section ? ' ' + section : ''}`, edition: pack.editions[ed]?.label ? `${r.code ?? pack.code}, ${pack.editions[ed].label}` : `${ed} ${r.code === 'CPC' ? 'California Plumbing Code' : r.code ?? pack.code}`,
      section, jurisdiction, sources: (r.sources ?? []).map((k) => pack.sources[k]).filter(Boolean).map((s) => ({ title: s.title, url: s.url })),
      status: r.status === 'verified' ? 'verified' : 'draft', note: r.note,
    }
  }
  if (pack && pack !== CA && CA.rules[rule]) return { id: `${pack.pack}/${rule}`, title: CA.rules[rule].title, code: `${pack.abbrev}: not in rule pack`, jurisdiction, sources: [], status: 'draft', note: pack.ca_only?.[rule] ?? `No ${pack.abbrev} section is mapped for this check yet` }
  const u = CA.universal[rule]
  return { id: `universal/${rule}`, title: u?.title ?? rule, code: u?.code ?? 'Plan submittal', jurisdiction: 'any', sources: [], status: 'universal' }
}

/* ---------- jurisdiction: what the plans say, what the permit office says ---------- */

const STATES: Record<string, string> = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' }
export const stateName = (s: string) => STATES[s] ?? s

export type PlanJurisdiction = { state?: string; code?: string; evidence?: string }
const CODE_NAMES: [RegExp, string, string][] = [
  [/FLORIDA BUILDING CODE|\bFBC\b/, 'FL', 'the Florida Building Code, Residential'],
  [/CALIFORNIA (RESIDENTIAL|BUILDING) CODE|\b(2016|2019|2022|2025) CRC\b|TITLE 24/, 'CA', 'the California Residential Code'],
  [/NORTH CAROLINA (STATE )?(RESIDENTIAL|BUILDING) CODE/, 'NC', 'the North Carolina Residential Code'],
  [/RESIDENTIAL CODE OF (NEW YORK|OHIO)/, 'NY', 'the state residential code'],
  [/OREGON RESIDENTIAL SPECIALTY CODE|\bORSC\b/, 'OR', 'the Oregon Residential Specialty Code'],
  [/VIRGINIA (UNIFORM STATEWIDE )?(RESIDENTIAL|BUILDING) CODE/, 'VA', 'the Virginia Residential Code'],
]
export function detectPlanJurisdiction(sheets: Pick<SheetResult, 'items'>[]): PlanJurisdiction {
  const text = sheets.map((s) => s.items.map((i) => i.str).join('\n')).join('\n').toUpperCase()
  for (const [re, state, code] of CODE_NAMES) {
    const m = text.match(re)
    if (m && state !== 'CA') return { state, code, evidence: m[0] }
  }
  // An address line: "..., FL 32801" or "ORANGE COUNTY, FL"
  const addr = text.match(/,\s*([A-Z]{2})\s+\d{5}\b/) ?? text.match(/\bCOUNTY,\s*([A-Z]{2})\b/)
  if (addr && STATES[addr[1]] && addr[1] !== 'CA') return { state: addr[1], evidence: addr[0].trim() }
  for (const [re, state, code] of CODE_NAMES) {
    const m = state === 'CA' ? text.match(re) : null
    if (m) return { state: 'CA', code, evidence: m[0] }
  }
  if (addr?.[1] === 'CA') return { state: 'CA', evidence: addr[0].trim() }
  return {}
}

/* The permit office string ('California', 'City of San José, CA', 'Orlando, FL') -> state */
export function officeState(j: string): string | undefined {
  if (!j || j === 'California') return undefined
  const m = j.match(/,\s*([A-Z]{2})$/)
  return m ? m[1] : undefined
}

/* Which edition applies: the project brief's application date, else the latest date on the plans */
export function editionFor(pack: Pack, iso: string | null): string {
  const eds = Object.entries(pack.editions).filter(([, e]) => e.from).sort((a, b) => a[1].from!.localeCompare(b[1].from!))
  if (!eds.length) return ''
  if (!iso) return eds[eds.length - 1][0]
  let pick = eds[0][0]
  for (const [k, e] of eds) if (iso >= e.from!) pick = k
  return pick
}

export type Guard = { state: string; message: string; reason: string }
export type Mismatch = { office: string; officeState: string; planState: string; evidence: string }
/* Which rule pack runs: California or Florida. Any other state gets the guard and universal checks only. */
export function selectPack(juris: string, sheets: Pick<SheetResult, 'items'>[]): { pack: Pack | null; guard?: Guard; plan: PlanJurisdiction; mismatch?: Mismatch } {
  const plan = detectPlanJurisdiction(sheets)
  const office = officeState(juris)
  const state = office ?? plan.state
  // The office's state decides the code, but plans drawn for another state are flagged, never silently re-checked
  const mismatch = office && plan.state && plan.state !== office ? { office: juris, officeState: office, planState: plan.state, evidence: plan.code ? `${plan.evidence} (${plan.code})` : plan.evidence ?? '' } : undefined
  if (!state) return { pack: CA, plan }
  if (BY_STATE[state]) return { pack: BY_STATE[state], plan, mismatch }
  const what = plan.state === state && plan.code ? plan.code : `${stateName(state)} building codes`
  return {
    pack: null, plan, mismatch,
    guard: {
      state,
      message: `We don’t check ${what} yet`,
      reason: office ? `The permit office is in ${stateName(state)}` : plan.code ? `The plans cite ${plan.code}` : `The plans give an address in ${stateName(state)} (“${plan.evidence}”)`,
    },
  }
}
