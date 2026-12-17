/*
  Real-data eval: how much of what cities actually sent back would Golden Permit have caught?

    npm run eval:real                          reads ../gp-private/real, writes ../gp-private/results
    npx tsx eval/real.ts --dir <projects> --out <results>

  Each project folder holds the first-round plan set (PDF), the city's comment letter (PDF or .txt) and project.json:
    { "office": "City of San José, CA", "projectType": "new" | "addition" | "remodel" | "adu" | "new-adu",
      "plans": "optional file name", "letter": "optional file name" }
  Optional labels.json hand-labels comments by number: { "4": "not-checkable", "9": "caught", "12": "missed" }.
  Hand labels win over the automatic ones and are counted separately.

  Each comment is one of:
    caught         a FAIL or NEEDS_REVIEW on a rule the comment is about
    missed         checkable from the drawings, not flagged. Reason: "passed" (we said it passed: the worst case),
                   "not-checked" (we said we couldn't check it), "no-verdict" (the check said nothing),
                   "no-check" (we have no check for it yet)
    not-checkable  can't be answered from the drawings (fees, other agencies, forms)
  Findings that no comment asks about are listed as likely false positives (the city may also have missed them).

  PRIVACY: this repo is public. Results go only to the --out folder, which must be outside the repo, and the console
  prints counts only, with projects numbered instead of named. Never paste the results into the repo, a commit or a PR.
  Matching starts from src/lib/compare.ts's topic words, narrowed to rule ids so set-level checks can be scored.
*/
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { splitComments } from '../src/lib/compare'
import type { ProjectKind } from '../src/lib/types'
import { closeEngine, runPlan } from './engine'
import { outcomes, type Outcome } from './outcomes'

export type Comment = { n: number; text: string; section?: string }
export type Cls = 'caught' | 'missed' | 'not-checkable'
export type MissReason = 'passed' | 'not-checked' | 'no-verdict' | 'no-check'
export type Judged = Comment & { cls: Cls; reason?: MissReason; rules: string[]; labeled?: boolean; by: string[] }

/* ---------- reading the letter ---------- */

const NUMBERED = /^\s*(?:item\s+|comment\s+)?#?(\d{1,3})\s*[.)]\s+(.*)$/i
/** A heading: a short line in capitals with no sentence punctuation ("BUILDING DIVISION", "FIRE DEPARTMENT"). */
const isHeading = (l: string) => l.length <= 60 && /[A-Z]{3}/.test(l) && l === l.toUpperCase() && !/[.:;?]$/.test(l) && !NUMBERED.test(l)

export function splitLetter(raw: string): Comment[] {
  const lines = raw.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const out: Comment[] = []
  let section: string | undefined
  let cur: Comment | null = null
  let expect = 1
  for (const l of lines) {
    const m = l.match(NUMBERED)
    // a new comment only when it's the next number (or a fresh list restarting at 1), so "2022 CRC" mid-sentence doesn't split
    if (m && (Number(m[1]) === expect || Number(m[1]) === 1 || (cur && Number(m[1]) === cur.n + 1))) {
      cur = { n: Number(m[1]), text: m[2], ...(section ? { section } : {}) }
      out.push(cur); expect = cur.n + 1
      continue
    }
    if (isHeading(l)) { section = l; cur = null; continue }
    if (cur) cur.text = `${cur.text} ${l}`
  }
  if (out.length) return out.map((c) => ({ ...c, text: c.text.trim() }))
  return splitComments(raw).map((text, i) => ({ n: i + 1, text }))
}

/* ---------- what each rule sounds like in a letter ---------- */

const R = (s: string) => new RegExp(s, 'i')
export const RULE_WORDS: Record<string, RegExp> = {
  'room-area': R(String.raw`(habitable|bed ?room|room).{0,60}(\b70\b|floor area|minimum area)|\b70 ?(sq|square|sf)|R304\.1|R312\.1`),
  'room-width': R(String.raw`minimum (horizontal )?dimension|7 ?(ft|feet|'|’) (wide|minimum|in any)|R304\.2|R312\.2`),
  'ceiling-height': R(String.raw`ceiling height|R305|R313\.1`),
  'ceiling-noted': R(String.raw`ceiling height|R305|R313\.1`),
  'smoke-alarms': R(String.raw`smoke`),
  'co-alarms': /carbon monoxide|\bCO alarm|\bC\.O\. alarm/i,
  'egress-identified': R(String.raw`egress (window|opening)|escape|rescue|E\.?E\.?R\.?O|R310\.1|R319\.1`),
  'egress-size': R(String.raw`egress (window|opening)|escape|rescue|E\.?E\.?R\.?O|net clear (opening|area)|5\.7 ?(sq|sf)|R310\.2\.1|R319\.2\.1`),
  'egress-sill': R(String.raw`sill height|44 ?(in|"|”)|R310\.2\.2|R319\.2\.3`),
  'egress-door': R(String.raw`egress door|exit door|R311\.2|R318\.2`),
  'hall-width': R(String.raw`hall(way)?s?\b.{0,40}(wide|width|3 ?(ft|feet|'))|R311\.6|R318\.6`),
  stairs: R(String.raw`stair|riser|tread|handrail|headroom|R311\.7|R318\.7`),
  'bath-exhaust': R(String.raw`exhaust fan|bath(room)? (fan|exhaust|ventilation)|humidistat|R303\.3|R325\.3`),
  'garage-separation': R(String.raw`garage.{0,60}(separation|gyp|type ?x|self.?clos)|type ?x|R302\.6`),
  'water-heater': R(String.raw`water heater|seismic strap`),
  'crawlspace-vents': R(String.raw`crawl ?space|under-?floor vent|foundation vent|R408`),
  'ventilation-rate': R(String.raw`whole.?house|mechanical ventilation|150\.0\(o\)|ASHRAE 62\.2`),
  scale: R(String.raw`\bscales?\b`),
  titleblock: R(String.raw`title block|signature|signed|wet.?sign|stamp|preparer|designer.?s name|licen[sc]e (no|number)`),
  'window-schedule': R(String.raw`window schedule`),
  'door-schedule': R(String.raw`door schedule`),
  'schedule-row': R(String.raw`(window|door) schedule`),
  'dimension-string': R(String.raw`dimension strings?|fully dimension|overall dimensions?`),
  'code-edition': R(String.raw`code (edition|year|references?)|\b(2013|2016|2019|2022) (CRC|CBC|CMC|CPC|CEC|California)|current code`),
  // the sheet must be the object ("provide a building section"), not where to show something ("on the floor plan")
  'set-contents': R(String.raw`\b(provide|include|submit|add|missing|no)\s+(an?\s+|the\s+)?(complete\s+|exterior\s+|building\s+|cross.?)?(site plan|plot plan|elevations?|sections?\b|foundation plan|framing plan|roof plan|floor plans?)`),
  'energy-docs': R(String.raw`title 24|energy (compliance|calc|report|documentation|forms?)|CF1R|CF2R|HERS|R405|R402`),
  calgreen: R(String.raw`cal ?green`),
  'structural-calcs': R(String.raw`structural calc|engineer(ing)? calc|lateral calc|calculations`),
  'site-dims': R(String.raw`setbacks?|property lines?|front yard|side yard|rear yard`),
  setback: R(String.raw`setbacks?|property lines?|front yard|side yard|rear yard`),
  'area-consistency': R(String.raw`(areas?|square footage|sq\.? ?f(oo)?t(age)?).{0,60}(match|differ|inconsisten|consisten|discrepan|don.?t agree)|(match|differ|inconsisten|discrepan).{0,60}(areas?|square footage)`),
  'site-utilities': R(String.raw`utilit|water (meter|line|service)|sewer (line|lateral|connection)|gas (meter|line)|electric(al)? (service|meter)`),
  'site-drainage': R(String.raw`(site|lot) drainage|grading|drainage (pattern|arrows|plan)|slope away|swale|grade away`),
  'lot-coverage': /lot coverage|impervious|floor area ratio|\bFAR\b/i,
  'roof-drainage': R(String.raw`gutter|downspout|roof drain|scupper`),
  'project-description': R(String.raw`(project|work) description|scope of work|describe the (project|work)`),
  'project-data': R(String.raw`project data|occupancy (group|classification)|construction type|type of construction|(conditioned|living|gross) (floor )?area|(lot|parcel) (size|area)|\bAPN\b`),
  'wind-data': R(String.raw`wind (speed|design|exposure|load)|exposure category`),
  'product-approvals': R(String.raw`product approvals?|\bNOA\b|notice of acceptance`),
  'flood-data': R(String.raw`flood|\bBFE\b|elevation certificate`),
}

/** Can't be answered from the drawings: fees, other agencies, forms, owner paperwork. */
export const NOT_FROM_DRAWINGS = R(String.raw`\bfees?\b|school district|fire (department|marshal|flow)|hydrant|water district|sanitation|sewer district|health department|public works|encroachment|planning (approval|clearance)|zoning (approval|clearance)|\bHOA\b|homeowners.? association|utility company|PG&E|arborist|tree (permit|removal)|geotechnical (report )?review|special inspection agreement|deed restriction|covenant|owner.?builder|workers.? comp|contractor.?s license|business license|application form|permit application|valuation`)

export const matchRules = (text: string) => Object.entries(RULE_WORDS).filter(([, re]) => re.test(text)).map(([r]) => r)

const flagged = (o: Outcome) => o.verdict === 'FAIL' || o.verdict === 'NEEDS_REVIEW'

export function classifyComment(c: Comment, outs: Outcome[], labels: Record<number, Cls> = {}): Judged {
  const rules = matchRules(c.text)
  const on = outs.filter((o) => rules.includes(o.rule))
  const by = [...new Set(on.filter(flagged).map((o) => o.rule))]
  const auto = ((): Pick<Judged, 'cls' | 'reason'> => {
    if (by.length) return { cls: 'caught' }
    if (NOT_FROM_DRAWINGS.test(c.text)) return { cls: 'not-checkable' }
    if (on.some((o) => o.verdict === 'PASS')) return { cls: 'missed', reason: 'passed' }
    if (on.some((o) => o.verdict === 'NOT_CHECKED')) return { cls: 'missed', reason: 'not-checked' }
    if (rules.length) return { cls: 'missed', reason: 'no-verdict' }
    return { cls: 'missed', reason: 'no-check' }
  })()
  const hand = labels[c.n]
  if (hand && hand !== auto.cls) return { ...c, cls: hand, ...(hand === 'missed' ? { reason: auto.reason ?? 'no-check' } : {}), rules, by, labeled: true }
  return { ...c, ...auto, rules, by, ...(hand ? { labeled: true } : {}) }
}

/* ---------- scoring ---------- */

export type RuleStats = { flagged: number; matched: number; passed: number; notChecked: number; commentsCaught: number; commentsMissedPassed: number; commentsMissedNotChecked: number }
export type Counts = { comments: number; caught: number; missedCheckable: number; notCheckable: number; unmatchedFindings: number; handLabeled: number }

export function scoreProject(comments: Comment[], outs: Outcome[], labels: Record<number, Cls> = {}) {
  const judged = comments.map((c) => classifyComment(c, outs, labels))
  const asked = new Set(judged.flatMap((j) => j.rules))
  const unmatchedFindings = outs.filter((o) => flagged(o) && !asked.has(o.rule)).map((o) => ({ rule: o.rule, verdict: o.verdict, sheet: o.sheet, detail: o.detail }))
  const perRule: Record<string, RuleStats> = {}
  const row = (r: string) => (perRule[r] ??= { flagged: 0, matched: 0, passed: 0, notChecked: 0, commentsCaught: 0, commentsMissedPassed: 0, commentsMissedNotChecked: 0 })
  for (const o of outs) {
    if (o.rule === '*') continue
    const s = row(o.rule)
    if (flagged(o)) { s.flagged++; if (asked.has(o.rule)) s.matched++ }
    else if (o.verdict === 'PASS') s.passed++
    else s.notChecked++
  }
  for (const j of judged) for (const r of j.rules) {
    if (j.cls === 'caught' && j.by.includes(r)) row(r).commentsCaught++
    if (j.reason === 'passed' && outs.some((o) => o.rule === r && o.verdict === 'PASS')) row(r).commentsMissedPassed++
    if (j.reason === 'not-checked' && outs.some((o) => o.rule === r && o.verdict === 'NOT_CHECKED')) row(r).commentsMissedNotChecked++
  }
  const n = (c: Cls) => judged.filter((j) => j.cls === c).length
  const missedReasons: Partial<Record<MissReason, number>> = {}
  for (const j of judged) if (j.reason) missedReasons[j.reason] = (missedReasons[j.reason] ?? 0) + 1
  const counts: Counts = { comments: judged.length, caught: n('caught'), missedCheckable: n('missed'), notCheckable: n('not-checkable'), unmatchedFindings: unmatchedFindings.length, handLabeled: judged.filter((j) => j.labeled).length }
  return { counts, missedReasons, judged, unmatchedFindings, perRule }
}

/* ---------- files ---------- */

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Results hold client data: refuse any folder inside this (public) repo. */
export function safeOutDir(dir: string): string {
  const d = resolve(dir)
  const rel = relative(REPO, d)
  if (rel === '' || (!rel.startsWith('..') && !rel.startsWith(sep) && !/^[A-Za-z]:/.test(rel))) throw new Error(`Refusing to write real-data results inside the repo (${d}). Use ../gp-private/results.`)
  return d
}

const req = createRequire(import.meta.url)
async function pdfText(file: string): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), standardFontDataUrl: join(dirname(req.resolve('pdfjs-dist/package.json')), 'standard_fonts') + '/', verbosity: 0 }).promise
  const pages: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent()
    const rows = new Map<number, { x: number; s: string }[]>()
    for (const it of tc.items as { str: string; transform: number[] }[]) {
      if (!it.str.trim()) continue
      const y = Math.round(it.transform[5] / 3) * 3
      ;(rows.get(y) ?? rows.set(y, []).get(y)!).push({ x: it.transform[4], s: it.str })
    }
    pages.push([...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, r]) => r.sort((a, b) => a.x - b.x).map((t) => t.s).join(' ')).join('\n'))
  }
  await doc.destroy()
  return pages.join('\n')
}

type ProjectJson = { office?: string; projectType?: ProjectKind; plans?: string; letter?: string }
const LETTERISH = /letter|comment|correction|plan.?check/i

function findFiles(dir: string, pj: ProjectJson) {
  const files = readdirSync(dir).filter((f) => !f.startsWith('.'))
  const letter = pj.letter ? join(dir, pj.letter) : files.filter((f) => LETTERISH.test(f) && /\.(pdf|txt)$/i.test(f)).map((f) => join(dir, f))[0]
  const plans = pj.plans ? join(dir, pj.plans) : files.filter((f) => /\.pdf$/i.test(f) && !LETTERISH.test(f)).map((f) => join(dir, f))[0]
  return { letter, plans }
}

export async function runReal(o: { dir: string; out: string; date?: string; log?: (s: string) => void }) {
  const out = safeOutDir(o.out)
  const date = o.date ?? new Date().toISOString().slice(0, 10)
  const log = o.log ?? (() => {})
  const dirs = readdirSync(o.dir, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(o.dir, d.name, 'project.json'))).map((d) => d.name).sort()
  const projects = []
  for (const [i, name] of dirs.entries()) {
    const dir = join(o.dir, name)
    const pj = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')) as ProjectJson
    const { letter, plans } = findFiles(dir, pj)
    if (!letter || !plans || !existsSync(letter) || !existsSync(plans)) { log(`project ${i + 1}: skipped (needs a plan set PDF and a comment letter)`); continue }
    const raw = extname(letter).toLowerCase() === '.pdf' ? await pdfText(letter) : readFileSync(letter, 'utf8')
    const labels = existsSync(join(dir, 'labels.json')) ? (JSON.parse(readFileSync(join(dir, 'labels.json'), 'utf8')) as Record<number, Cls>) : {}
    const run = await runPlan(plans, { juris: pj.office, kind: pj.projectType })
    const s = scoreProject(splitLetter(raw), outcomes(run), labels)
    projects.push({ project: name, office: pj.office ?? 'California', projectType: pj.projectType ?? 'new', sheets: run.sheets.length, plans: basename(plans), letter: basename(letter), ...s })
    log(`project ${i + 1}: ${s.counts.comments} comments, ${s.counts.caught} caught, ${s.counts.missedCheckable} missed but checkable (${s.missedReasons.passed ?? 0} we passed), ${s.counts.notCheckable} not checkable, ${s.counts.unmatchedFindings} findings with no matching comment`)
  }
  await closeEngine()
  const overall = projects.reduce<Counts>((a, p) => {
    for (const k of Object.keys(a) as (keyof Counts)[]) a[k] += p.counts[k]
    return a
  }, { comments: 0, caught: 0, missedCheckable: 0, notCheckable: 0, unmatchedFindings: 0, handLabeled: 0 })
  const perRule: Record<string, RuleStats> = {}
  for (const p of projects) for (const [r, s] of Object.entries(p.perRule)) {
    const t = (perRule[r] ??= { flagged: 0, matched: 0, passed: 0, notChecked: 0, commentsCaught: 0, commentsMissedPassed: 0, commentsMissedNotChecked: 0 })
    for (const k of Object.keys(t) as (keyof RuleStats)[]) t[k] += s[k]
  }
  const rate = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : null)
  const rates = {
    catchRateOfCheckable: rate(overall.caught, overall.caught + overall.missedCheckable),
    catchRateOfAll: rate(overall.caught, overall.comments),
    notCheckableShare: rate(overall.notCheckable, overall.comments),
    /** of our FAIL / NEEDS_REVIEW findings, the share some comment asked about: a lower bound on precision */
    matchedFindingShare: rate(Object.values(perRule).reduce((n, s) => n + s.matched, 0), Object.values(perRule).reduce((n, s) => n + s.flagged, 0)),
  }
  const result = { date, overall, rates, projects, perRule }
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, `real-${date}.json`), JSON.stringify(result, null, 1))
  // one line per run, for the catch-rate and false-positive dashboard over time
  appendFileSync(join(out, 'history.jsonl'), JSON.stringify({ date, overall, rates, perRule }) + '\n')
  return result
}

if (process.argv[1]?.endsWith('real.ts')) {
  const arg = (k: string, d: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
  const dir = resolve(arg('--dir', join(REPO, '..', 'gp-private', 'real')))
  const out = safeOutDir(arg('--out', join(REPO, '..', 'gp-private', 'results')))
  if (!existsSync(dir)) { console.error(`No projects folder at ${dir}. Put each project in <dir>/<project>/ (see eval/real-example/).`); process.exit(1) }
  const r = await runReal({ dir, out, log: (s) => console.log(s) })
  console.log(JSON.stringify({ projects: r.projects.length, overall: r.overall, rates: r.rates }, null, 1))
  console.log(`Results written to ${safeOutDir(out)} (outside the repo).`)
}
