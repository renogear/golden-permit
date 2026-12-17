import { setItemChecks } from './setitems'
import type { Finding, NotChecked, Passed, SheetResult } from './types'
import { floridaSetChecks } from './flchecks'
import { CA, cite, editionFor, isUniversal, ruleOf, selectPack, stateName, type Guard } from '../rules'
import { codeEdition, codeEditionText, todayISO } from './checks-extra'
import { briefDate } from './brief'

/*
  The set-level pass, run after every sheet is read:
   1. cross-references resolve to the referenced sheet ("SEE A2.2" passes only if A2.2 shows it; not uploaded = not checked)
   2. a check about the set counts once and lists its sheets
   3. the jurisdiction guard: an office in a state without a rule pack gets universal checks only,
      and plans drawn for a different state than the permit office are flagged
   4. the most-flagged set items (plan set contents, energy documents, CALGreen, structural calcs, site dimensions)
   5. every finding, pass and not-checked item is cited from the rule pack, in the edition that applies
*/
export type Final = { sheets: SheetResult[]; setFindings: Finding[]; setPassed: Passed[]; setNotChecked: NotChecked[]; guard?: Guard; edition: number; pack?: string; checkedAgainst: string }

const label = (s: SheetResult) => s.sheetNumber ?? `page ${s.page}`
const textOf = (s: SheetResult) => s.items.map((i) => i.str).join('\n').toUpperCase()
const ONCE = new Set(['scale', 'window-schedule', 'door-schedule', 'egress-door', 'ceiling-noted', 'bath-exhaust', 'code-edition', 'water-heater', 'dimension-string', 'garage-separation'])

export function finalize(input: SheetResult[], juris: string, opts: { cityLayer?: boolean } = {}): Final {
  let sheets = input.map((s) => ({ ...s, findings: [...s.findings], passed: [...s.passed], notChecked: [...(s.notChecked ?? [])] }))
  const setFindings: Finding[] = [], setPassed: Passed[] = [], setNotChecked: NotChecked[] = []
  const byNo = new Map(sheets.filter((s) => s.sheetNumber).map((s) => [s.sheetNumber!.replace(/[\s-]/g, ''), s]))

  // 1. Smoke / CO shown on another sheet (by symbols), and cross-references
  for (const [rule, suffix] of [['smoke-alarms', 'r314'], ['co-alarms', 'r315']] as const) {
    const shownOn = sheets.find((s) => s.passed.some((p) => ruleOf(p.id).rule === rule))
    for (const s of sheets) {
      const nc = s.notChecked.find((n) => n.id.endsWith(`-${suffix}`) && /points to sheet/.test(n.reason))
      if (nc) {
        const ref = s.xrefs?.find((x) => x.topic === (rule === 'smoke-alarms' ? 'smoke' : 'co'))
        const target = ref && byNo.get(ref.sheet.replace(/[\s-]/g, ''))
        if (!target) { nc.reason = `${ref ? `On sheet ${ref.sheet}` : 'On another sheet'}, which is not in this upload`; continue }
        const p = target.passed.find((x) => ruleOf(x.id).rule === rule)
        s.notChecked = s.notChecked.filter((x) => x !== nc)
        if (p) s.passed.push({ id: nc.id, page: s.page, title: p.title, code: p.code, detail: `Shown on sheet ${label(target)}: ${p.detail}`, confidence: p.confidence, evidence: [ref!.text] })
        // else: the referenced sheet's own finding covers it
        continue
      }
      // "not shown" on a floor plan while another sheet shows the symbols
      const f = s.findings.find((x) => ruleOf(x.id).rule === rule && /not shown/.test(x.title))
      const legendOn = sheets.find((o) => o !== s && (rule === 'smoke-alarms' ? o.alarms?.smokeLegend : o.alarms?.coLegend))
      if (f && !shownOn && legendOn) {
        const l = rule === 'smoke-alarms' ? legendOn.alarms!.smokeLegend! : legendOn.alarms!.coLegend!
        Object.assign(f, { verdict: 'NEEDS_REVIEW', severity: 'minor', confidence: 0.5, title: `${rule === 'smoke-alarms' ? 'Smoke' : 'CO'} alarms are in the legend on sheet ${label(legendOn)}, but their locations couldn’t be read`, measured: `Legend on ${label(legendOn)}: “${l.slice(0, 100)}”. The symbols are drawn as graphics, not text`, evidence: [l] })
        continue
      }
      if (f && shownOn && shownOn !== s) {
        const p = shownOn.passed.find((x) => ruleOf(x.id).rule === rule)!
        s.findings = s.findings.filter((x) => x !== f)
        s.passed.push({ id: f.id, page: s.page, title: p.title, code: p.code, detail: `Shown on sheet ${label(shownOn)}: ${p.detail}`, confidence: p.confidence })
      }
    }
  }

  // The same "not shown" alarm finding on several sheets is one comment: keep it on the floor plan
  for (const rule of ['smoke-alarms', 'co-alarms']) {
    const withF = sheets.filter((s) => s.findings.some((f) => ruleOf(f.id).rule === rule && /not shown/.test(f.title)))
    const keepOn = withF.find((s) => s.kind === 'floor') ?? withF[0]
    if (withF.length > 1) for (const s of withF) if (s !== keepOn) s.findings = s.findings.filter((f) => !(ruleOf(f.id).rule === rule && /not shown/.test(f.title)))
  }

  // 2. Count once per set
  for (const rule of ONCE) {
    const hits = sheets.flatMap((s) => s.passed.filter((p) => ruleOf(p.id).rule === rule).map((p) => ({ s, p })))
    if (!hits.length) continue
    const groups = new Map<string, typeof hits>()
    for (const h of hits) {
      if (rule === 'egress-door' && h.s.kind === 'cover') continue
      const key = rule === 'dimension-string' ? h.p.detail : rule
      groups.set(key, [...(groups.get(key) ?? []), h])
    }
    sheets = sheets.map((s) => ({ ...s, passed: s.passed.filter((p) => ruleOf(p.id).rule !== rule) }))
    for (const [, g] of groups) {
      const first = g.find((h) => !/^Shown on sheet/.test(h.p.detail)) ?? g[0]
      const on = [...new Set(g.map((h) => label(h.s)))]
      setPassed.push({ ...first.p, id: `set-${ruleOf(first.p.id).rule}${rule === 'dimension-string' ? '-' + setPassed.length : ''}`, detail: first.p.detail.replace(/^Shown on sheet [^:]+: /, ''), sheets: on })
    }
  }

  // 4. Most-flagged set items (universal: they hold in any jurisdiction)
  const all = sheets.map(textOf).join('\n')
  sheets = coRequired(sheets, all)
  const kinds = new Set(sheets.map((s) => s.kind))
  const many = sheets.length > 1
  if (!opts.cityLayer) {
    if (!many) setNotChecked.push({ id: 'set-set-contents-all', page: 0, title: 'Plan set contents', code: 'Plan submittal', reason: 'Only one sheet was uploaded, so the set’s contents can’t be checked' })
    else for (const [k, name] of [['site', 'site plan'], ['floor', 'floor plan'], ['elevation', 'exterior elevations'], ['section', 'building sections']] as const)
      if (!kinds.has(k) && !new RegExp(name.toUpperCase().replace(/S$/, 'S?')).test(all)) setFindings.push({ id: `set-set-contents-${k}`, page: sheets[0].page, topic: 'sheets', severity: 'minor', title: `No ${name} in this set`, code: 'Plan submittal', codeTitle: 'Plan set contents', measured: `Sheets read: ${sheets.map((s) => `${label(s)} (${s.kind ?? 'other'})`).join(', ')}`, why: `A complete submittal includes a ${name}. Reviewers send incomplete sets back before review starts.`, fix: `Add the ${name}, or note on the cover sheet why it doesn’t apply.`, regions: [], confidence: 0.7 })
    const site = sheets.filter((s) => s.kind === 'site')
    if (site.length) {
      const st = site.map(textOf).join('\n')
      if (/PROPERTY LINE|\bP\.?L\.?\b/.test(st) && /\d+\s*'\s*-?\s*\d*\s*"?\s*(SETBACK|FRONT|REAR|SIDE)|SETBACK/.test(st)) setPassed.push({ id: 'set-site-dims', page: site[0].page, title: 'Site plan distances to property lines', code: 'Plan submittal', detail: `Property lines and setback dimensions on ${site.map(label).join(', ')}`, confidence: 0.7 })
      else setFindings.push({ id: 'set-site-dims', page: site[0].page, topic: 'setback', severity: 'major', title: 'Site plan doesn’t dimension the building to the property lines', code: 'Plan submittal', codeTitle: 'Site plan', why: 'Distances from the building to each property line are among the most-flagged items in public correction letters.', fix: 'Dimension the building to every property line and label the required setbacks.', regions: [], confidence: 0.7 })
    } else if (many) setNotChecked.push({ id: 'set-site-dims', page: 0, title: 'Site plan distances to property lines', code: 'Plan submittal', reason: 'No site plan in this upload' })
  }

  // 3. Jurisdiction guard
  const sel = selectPack(juris, sheets)
  const isCA = sel.pack?.state === 'CA'
  const date = briefDate()
  // the edition in effect for an application filed today, unless the brief gives an earlier application date
  const edition = isCA || !sel.pack ? codeEdition(sheets).y : Number(editionFor(sel.pack, briefDate() ?? todayISO()))
  const edLabel = sel.pack && !isCA ? sel.pack.editions[String(edition)]?.label : undefined
  const checkedAgainst = sel.guard
    ? `${sel.guard.message}: only plan-completeness checks ran`
    : isCA ? codeEditionText(sheets)
    : `Checked against the ${sel.pack!.code}, ${edLabel}${date ? `, going by the ${date} application date in your project brief` : ', the edition for applications filed today. Already applied under an earlier edition? Add the application date in the project brief'}`
  if (sel.mismatch) {
    const m = sel.mismatch
    setFindings.push({ id: 'set-jurisdiction-match', page: sheets[0].page, topic: 'other', severity: 'major', verdict: 'NEEDS_REVIEW', title: `These plans look drawn for ${stateName(m.planState)}, not ${stateName(m.officeState)}`, code: 'Plan submittal', codeTitle: 'Permit office', measured: `The plans show “${m.evidence}”. The permit office is ${m.office}`, why: `Each state adopts its own residential code. Plans that cite ${stateName(m.planState)} code or a ${stateName(m.planState)} address won’t match what ${m.office} reviews against, and this check ran against the permit office’s state.`, fix: `Confirm the permit office. If it’s right, update the code references and project address on the plans; if not, change the permit office and check again.`, regions: [], confidence: 0.8, evidence: [m.evidence] })
  }
  if (sel.guard) {
    const reason = `${sel.guard.message}. ${sel.guard.reason}.`
    const keep = <T extends { id: string }>(x: T) => isUniversal(ruleOf(x.id).rule)
    sheets = sheets.map((s) => {
      const out: NotChecked[] = [...s.findings, ...s.passed].filter((x) => !keep(x)).map((x) => ({ id: x.id, page: s.page, title: ('codeTitle' in x && (x as Finding).codeTitle) || x.title, code: `${sel.guard!.state} code: not supported yet`, reason }))
      const prior = s.notChecked.filter((n) => !keep(n)).map((n) => ({ ...n, code: `${sel.guard!.state} code: not supported yet`, reason }))
      return { ...s, findings: s.findings.filter(keep), passed: s.passed.filter(keep), notChecked: [...s.notChecked.filter(keep), ...prior, ...dedupe(out)] }
    })
  } else {
    // Energy documents and CALGreen notes, flagged in most public correction letters (state-specific)
    if (!isCA && sel.pack?.state === 'FL') {
      if (/R405|R402|ENERGYGAUGE|ENERGY CONSERVATION|ENERGY CODE COMPLIANCE/.test(all)) setPassed.push({ id: 'set-energy-docs', page: sheets[0].page, title: 'Energy code compliance referenced', code: 'FBC Energy', detail: 'Florida energy compliance (R405/R402) is referenced in the set', confidence: 0.6 })
      else if (many) setFindings.push({ id: 'set-energy-docs', page: sheets[0].page, topic: 'energy', severity: 'minor', title: 'No Florida energy code compliance in the set', code: 'FBC Energy', codeTitle: 'Energy compliance', why: 'New Florida homes need energy code compliance documentation (Form R405 or R402) with the permit.', fix: 'Add the energy compliance form and its summary to the plans.', regions: [], confidence: 0.5 })
      else setNotChecked.push({ id: 'set-energy-docs', page: 0, title: 'Energy compliance documents', code: 'FBC Energy', reason: 'Only one sheet was uploaded' })
      // Wind data, product approvals, flood zone and floor elevation: Florida's most common rejection reasons
      const fl = floridaSetChecks(sheets)
      setFindings.push(...fl.findings)
      setPassed.push(...fl.passed)
      setNotChecked.push(...fl.notChecked)
    }
    if (isCA && !opts.cityLayer) {
      if (/TITLE 24|T-24|CF1R|ENERGY COMPLIANCE|ENERGY CODE/.test(all)) setPassed.push({ id: 'set-energy-docs', page: sheets[0].page, title: 'Energy compliance documents referenced', code: 'Plan submittal', detail: 'Title 24 energy compliance is referenced in the set', confidence: 0.6 })
      else if (many) setFindings.push({ id: 'set-energy-docs', page: sheets[0].page, topic: 'energy', severity: 'minor', title: 'No Title 24 energy compliance in the set', code: 'Plan submittal', codeTitle: 'Energy compliance', why: 'New homes and additions need the signed CF1R on the plans. Reviewers ask for it when it’s missing.', fix: 'Add the signed CF1R and list the HERS-verified measures on the plans.', regions: [], confidence: 0.6 })
      else setNotChecked.push({ id: 'set-energy-docs', page: 0, title: 'Energy compliance documents', code: 'Plan submittal', reason: 'Only one sheet was uploaded' })
    }
    if (!isCA) { /* CALGreen is California-only */ } else if (/CALGREEN|GREEN BUILDING STANDARDS/.test(all)) setPassed.push({ id: 'set-calgreen', page: sheets[0].page, title: 'CALGreen measures noted', code: 'Plan submittal', detail: 'CALGreen is referenced in the set', confidence: 0.6 })
    else if (many) setFindings.push({ id: 'set-calgreen', page: sheets[0].page, topic: 'other', severity: 'minor', title: 'No CALGreen mandatory measures in the set', code: 'Plan submittal', codeTitle: 'CALGreen', why: 'California requires the CALGreen mandatory measures on new construction plans.', fix: 'Add the CALGreen mandatory measures checklist or notes.', regions: [], confidence: 0.6 })
  }
  // A non-California pack: California checks it has no section for go to Not checked with the reason,
  // never cited as "section not mapped" and never counted as a pass or finding under another state's code
  if (sel.pack && !sel.guard && sel.pack.state !== 'CA') {
    const pk = sel.pack
    const off = (id: string) => { const r = ruleOf(id).rule; return r in CA.rules && !(r in pk.rules) && !isUniversal(r) }
    const why = (id: string) => pk.ca_only?.[ruleOf(id).rule] ?? `No ${pk.abbrev} section is mapped for this check yet, so it wasn’t checked under ${pk.code}`
    const toNc = (x: { id: string; title: string; codeTitle?: string }, page: number): NotChecked => ({ id: x.id, page, title: x.codeTitle || x.title, code: `${pk.abbrev}: not in rule pack`, reason: why(x.id) })
    sheets = sheets.map((s) => ({
      ...s,
      findings: s.findings.filter((f) => !off(f.id)),
      passed: s.passed.filter((p) => !off(p.id)),
      notChecked: [...s.notChecked.filter((n) => !off(n.id)), ...[...s.findings, ...s.passed, ...s.notChecked].filter((x) => off(x.id)).map((x) => toNc(x as Finding, s.page))],
    }))
    for (const list of [setFindings, setPassed] as { id: string; title: string; page: number }[][])
      for (let i = list.length - 1; i >= 0; i--) if (off(list[i].id)) { const [x] = list.splice(i, 1); setNotChecked.push(toNc(x, x.page)) }
  }
  if (!/STRUCTURAL CALC|CALCULATIONS BY|ENGINEER OF RECORD|STRUCTURAL ENGINEER|\bCALCS\b/.test(all) && many && !kinds.has('structural'))
    setFindings.push({ id: 'set-structural-calcs', page: sheets[0].page, topic: 'other', severity: 'minor', verdict: 'NEEDS_REVIEW', title: 'No reference to structural calculations', code: 'Plan submittal', codeTitle: 'Structural', why: 'Most new homes and additions need engineered calculations or a prescriptive-design note. Reviewers ask which applies.', fix: 'Reference the structural calculations (engineer, date) or note that the design is prescriptive under the code.', regions: [], confidence: 0.5 })

  // 4b. Items real comment letters flag often (any jurisdiction): areas that disagree, site utilities and drainage, lot coverage, roof drainage, cover data
  {
    const it = setItemChecks(sheets)
    setFindings.push(...it.findings); setPassed.push(...it.passed); setNotChecked.push(...it.notChecked)
  }

  // 5. Cite everything from the pack, in the edition that applies
  const c = <T extends { id: string; code: string; rule?: unknown }>(x: T, j: string) => {
    const r = cite(ruleOf(x.id).rule, edition, j, sel.pack)
    return { ...x, rule: r, code: sel.guard || (r.status === 'universal' && x.code) ? x.code : r.code }
  }
  const j = sel.guard ? `${sel.guard.state}` : juris
  sheets = sheets.map((s) => ({ ...s, findings: s.findings.map((f) => ({ ...c(f, j), cityRef: f.cityRef })), passed: s.passed.map((p) => c(p, j)), notChecked: s.notChecked.map((n) => c(n, j)) }))
  return { sheets, setFindings: setFindings.map((f) => c(f, j)), setPassed: setPassed.map((p) => c(p, j)), setNotChecked: setNotChecked.map((n) => c(n, j)), guard: sel.guard, edition, pack: sel.pack?.pack, checkedAgainst }
}

function dedupe(list: NotChecked[]) {
  const seen = new Set<string>()
  return list.filter((n) => { const k = ruleOf(n.id).rule + ruleOf(n.id).subject; if (seen.has(k)) return false; seen.add(k); return true })
}

/* CO alarms are required only where the home has a fuel-burning appliance or fireplace, or an attached garage
   that opens to the house (2025 CRC R311.2; 2022 CRC R315.2). A missing CO alarm is a failure only when the set
   shows one of those; with neither shown it needs review; an all-electric note with no garage means none needed. */
export function coRequired<T extends { findings: Finding[]; passed: Passed[]; rooms: { name: string }[] }>(sheets: T[], all: string): T[] {
  const t = all.toUpperCase()
  const fuel = t.match(/[^\n]{0,40}\b(NATURAL GAS|GAS\b(?!\s*(?:METER\s*)?NONE)|FIREPLACE|FURNACE|PROPANE|WOOD[- ]?STOVE|B-VENT)[^\n]{0,30}/)
  const garageRoom = sheets.some((s) => (s.rooms ?? []).some((r) => /GARAGE/i.test(r.name))) || /DOOR BETWEEN (THE )?GARAGE AND|ATTACHED GARAGE/.test(t)
  const garage = garageRoom && !/DETACHED GARAGE/.test(t)
  const allElectric = /ALL[- ]ELECTRIC/.test(t)
  // the phrase around the match, cut at whole words ("WATER HEATER: TANKLESS, GAS, EXTERIOR WALL MOUNTED")
  const phrase = fuel ? fuel[0].replace(/\s+/g, ' ').trim().replace(/^\S*\s/, (m) => (fuel[0].trimStart().startsWith(m.trim()) && /^[\d.]+\s$/.test(m) ? '' : m)).replace(/\s\S*$/, '').replace(/^\d+\.\s*/, '').replace(/[,;:]$/, '') : ''
  const why = fuel ? `the plans show “${phrase}”` : garage ? 'the plans show an attached garage' : ''
  return sheets.map((s) => {
    // a general note promising CO alarms means they're intended: missing locations stay a failure
    const i = s.findings.findIndex((f) => f.topic === 'co' && /not shown|No CO alarm shown/.test(f.title) && !/general note/.test(f.title))
    if (i < 0) return s
    const f = s.findings[i]
    if (why) {
      const findings = [...s.findings]
      findings[i] = { ...f, measured: `${f.measured}. CO alarms are required here: ${why}`, evidence: [...(f.evidence ?? []), ...(fuel ? [phrase] : [])] }
      return { ...s, findings }
    }
    if (allElectric)
      return { ...s, findings: s.findings.filter((_, k) => k !== i), passed: [...s.passed, { id: f.id, page: f.page, title: 'CO alarms not required', code: f.code, detail: 'The plans note an all-electric home and show no attached garage', confidence: 0.7 }] }
    const findings = [...s.findings]
    findings[i] = {
      ...f, verdict: 'NEEDS_REVIEW', severity: 'minor', confidence: 0.5,
      title: 'CO alarms aren’t shown, and the plans don’t say whether they’re required',
      measured: `${f.measured}. No gas appliance, fireplace or attached garage was found in the text, and no “all-electric” note`,
      fix: 'If the home has any gas appliance, fireplace or an attached garage, show CO alarms outside each sleeping area. If it has none, add a note saying so.',
    }
    return { ...s, findings }
  })
}
