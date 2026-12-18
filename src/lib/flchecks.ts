/* Florida plan-set checks for the most common residential rejection reasons.
   FBC-Building 107.3.5 (minimum plan review criteria, one- and two-family) lists wind requirements and
   "flood hazard areas, flood zones, design flood elevations"; 107.3.4 has the designer of record review and
   approve products regulated by FAC Rule 61G20 before submittal. City rejection lists put missing product
   approvals, wind data and finished floor elevation near the top (Oakland Park; Tampa-area guidance).
   These read the plan text. They never pass something they didn't read: absent data on a set with an
   unreadable sheet is a "needs review", and one uploaded sheet can't show the data is missing from the set. */
import { lines } from './setitems'
import type { Finding, NotChecked, Passed, SheetResult } from './types'

const textOf = (s: SheetResult) => s.items.map((i) => i.str).join('\n').toUpperCase()

const SPEED = /(?:V\s?ULT|ULTIMATE[^\n]{0,30}WIND SPEED|BASIC WIND SPEED|DESIGN WIND SPEED|WIND SPEED|WIND LOAD)[^\n]{0,40}?(\d{3})\s*MPH|\b(\d{3})\s*MPH\b/
const EXPOSURE = /EXPOSURE(?:\s+CATEGORY)?\s*[:=]?\s*([BCD])\b/
const RISK = /RISK\s+CATEGORY\s*[:=]?\s*(IV|III|II|I|[1-4])\b/
const APPROVAL = /\bFL\s?#?\s?\d{3,6}(?:\.\d{1,3})?(?:-R\d+)?\b|\bN\.?O\.?A\.?\s?#?\s?\d{2}-\d{4}\.\d{2}\b|PRODUCT APPROVAL|NOTICE OF ACCEPTANCE/g
/* "ORLANDO, FL 32801" is an address: a five-digit Florida ZIP (32xxx–34xxx) after "FL " with no #, decimal or
   revision suffix is never read as an approval number */
/* Envelope products a Florida reviewer asks approvals for. In one county's residential plan review notes
   (Jan to Jun 2026, 131 entries) 64 mention a product approval: most often siding and ridge or off-ridge
   vents, then roofing, underlayment, soffit, garage doors, windows and exterior doors. */
const PRODUCTS: [string, RegExp][] = [
  ['siding', /SIDING|BOARD (?:&|AND) BATTEN/],
  ['ridge or off-ridge vents', /RIDGE VENT|OFF[- ]?RIDGE|GABLE VENT|ROOF VENT/],
  ['roof covering', /SHINGLE|METAL ROOF|STANDING SEAM|ROOF(?:ING)? (?:TILE|PANEL)/],
  ['roof underlayment', /UNDERLAYMENT/],
  ['soffit', /SOFFIT/],
  ['garage door', /GARAGE DOOR|OVERHEAD DOOR/],
  ['windows', /WINDOW/],
  ['exterior doors', /(?:ENTRY|EXTERIOR|SWING|SLIDING GLASS|FRENCH) DOOR|\bS\.?G\.?D\b/],
  ['skylights', /SKYLIGHT/],
]
const NUMBER = /\bFL\s?#?\s?\d{3,6}(?:\.\d{1,3})?(?:-R\d+)?\b|\bN\.?O\.?A\.?\s?#?\s?\d{2}-\d{4}\.\d{2}\b/
const isZip = (m: string) => /^FL\s\d{5}$/.test(m) && /^FL\s3[2-4]/.test(m)
const ZONE = /FLOOD\s+ZONE\s*[:=]?\s*\(?(AE|AO|AH|A\d*|VE|V\d*|X|D)\b|\bZONE\s+(AE|VE|AO|AH)\b/
const ELEV = /\bB\.?F\.?E\.?\b|\bD\.?F\.?E\.?\b|BASE FLOOD|DESIGN FLOOD|F\.?F\.?E\.?|FINISH(?:ED)? FLOOR ELEV|LOWEST FLOOR|NAVD|NGVD/

export function floridaSetChecks(sheets: SheetResult[]): { findings: Finding[]; passed: Passed[]; notChecked: NotChecked[] } {
  const findings: Finding[] = [], passed: Passed[] = [], notChecked: NotChecked[] = []
  if (!sheets.length) return { findings, passed, notChecked }
  const all = sheets.map(textOf).join('\n')
  const many = sheets.length > 1
  const allRead = sheets.every((s) => s.readable)
  const page = sheets[0].page
  const absent = (verdict?: 'NEEDS_REVIEW') => (allRead ? verdict : 'NEEDS_REVIEW')

  // Wind design data
  const sp = all.match(SPEED), ex = all.match(EXPOSURE), rk = all.match(RISK)
  const speed = sp ? `${sp[1] ?? sp[2]} mph` : '', exposure = ex ? `Exposure ${ex[1]}` : '', risk = rk ? `Risk Category ${rk[1]}` : ''
  const wEvidence = [sp?.[0], ex?.[0], rk?.[0]].filter(Boolean).map((x) => x!.trim()) as string[]
  if (speed && exposure) passed.push({ id: 'set-wind-data', page, title: 'Wind design data shown', code: 'FBC Building', detail: [speed, exposure, risk].filter(Boolean).join(', '), confidence: 0.75, evidence: wEvidence })
  else if (speed || exposure) {
    const missing = [!speed && 'the design wind speed', !exposure && 'the exposure category'].filter(Boolean).join(' and ')
    findings.push({ id: 'set-wind-data', page, topic: 'other', severity: 'minor', verdict: 'NEEDS_REVIEW', title: 'Wind design data is incomplete', code: 'FBC Building', codeTitle: 'Wind requirements', measured: `Found ${[speed, exposure, risk].filter(Boolean).join(', ')}. Not found: ${missing}`, why: 'Florida reviewers check the wind design criteria first: speed, exposure and risk category drive every pressure on the plans.', fix: `Add ${missing} to the design criteria on the cover or structural sheet.`, regions: [], confidence: 0.6, evidence: wEvidence })
  } else if (many) findings.push({ id: 'set-wind-data', page, topic: 'other', severity: 'major', verdict: absent(), title: 'No wind design data in the set', code: 'FBC Building', codeTitle: 'Wind requirements', why: 'Wind design criteria (ultimate design wind speed, exposure and risk category) are required plan review items in Florida and a common reason residential plans are rejected.', fix: 'Add a design criteria block with the ultimate design wind speed, exposure category, risk category and component and cladding pressures.', regions: [], confidence: allRead ? 0.65 : 0.45 })
  else notChecked.push({ id: 'set-wind-data', page: 0, title: 'Wind design data', code: 'FBC Building', reason: 'Only one sheet was uploaded, and it doesn’t show the wind data' })

  // Product approvals for windows and doors
  const approvals = [...new Set((all.match(APPROVAL) ?? []).filter((m) => !isZip(m)))].slice(0, 4)
  const openings = sheets.some((s) => (s.schedules?.win.length ?? 0) + (s.schedules?.door.length ?? 0) > 0) || /WINDOW SCHEDULE|DOOR SCHEDULE/.test(all)
  if (approvals.length) passed.push({ id: 'set-product-approvals', page, title: 'Product approvals referenced', code: 'FBC Building', detail: `${approvals.length} product approval reference${approvals.length === 1 ? '' : 's'} on the plans`, confidence: 0.7, evidence: approvals })
  else if (openings && !many) notChecked.push({ id: 'set-product-approvals', page: 0, title: 'Product approvals', code: 'FBC Building', reason: 'Only one sheet was uploaded, and it doesn’t list product approvals' })
  else if (openings) findings.push({ id: 'set-product-approvals', page, topic: 'schedule', severity: 'major', verdict: 'NEEDS_REVIEW', title: 'Windows and doors have no Florida product approval numbers', code: 'FBC Building', codeTitle: 'Product approval', why: 'Exterior windows, doors and other envelope products need Florida product approval (or a Miami-Dade NOA) reviewed by the designer of record before submittal. Missing or mismatched approvals are a top rejection reason. Some offices accept them submitted separately, so confirm how yours wants them.', fix: 'List the FL product approval number (or NOA) and design pressure for each window and door in the schedules, or attach the approvals the way your permit office asks.', regions: [], confidence: 0.6 })
  else notChecked.push({ id: 'set-product-approvals', page: 0, title: 'Product approvals', code: 'FBC Building', reason: 'No window or door schedule was read, so there were no openings to match approvals to' })

  // Product approvals, product by product: the list exists but leaves out a product the plans name
  if (approvals.length && many) {
    const rows = sheets.flatMap((sh) => lines(sh.items).map((l) => l.str.toUpperCase()))
    const named = PRODUCTS.filter(([, re]) => rows.some((r) => re.test(r)))
    const missing = named.filter(([, re]) => !rows.some((r) => re.test(r) && NUMBER.test(r) && !isZip((r.match(NUMBER) ?? [''])[0]))).map(([n]) => n)
    if (named.length && !missing.length) passed.push({ id: 'set-product-approval-list', page, title: 'Product approval for each envelope product', code: 'FBC Building', detail: `An approval number beside ${named.map(([n]) => n).join(', ')}`, confidence: 0.55 })
    else if (missing.length) findings.push({
      id: 'set-product-approval-list', page, topic: 'schedule', severity: 'minor', verdict: 'NEEDS_REVIEW', confidence: 0.5, title: `No product approval found for ${missing.join(', ')}`, code: 'FBC Building', codeTitle: 'Product approval',
      measured: `The plans name ${missing.join(', ')}, with no FL or NOA number on the same line`, required: 'A Florida product approval or Miami-Dade NOA number for each envelope product',
      why: 'Florida reviewers ask for the product approval of each exterior product, not only windows and doors. Siding and ridge or off-ridge vents are the ones most often left off the list.',
      fix: `Add ${missing.join(', ')} to the product approval list with the FL or NOA number, or confirm the approvals will be on site for the first inspection if your office accepts that.`,
      regions: [], evidence: missing,
    })
  }

  // Flood zone and floor elevation
  const z = all.match(ZONE), el = all.match(ELEV)
  const zone = z ? (z[1] ?? z[2]) : ''
  const sfha = /^(A|V)/.test(zone)
  const fEvidence = [z?.[0], el?.[0]].filter(Boolean).map((x) => x!.trim()) as string[]
  if (zone && el) passed.push({ id: 'set-flood-data', page, title: 'Flood zone and floor elevation shown', code: 'FBC Building', detail: `Flood zone ${zone}, with an elevation reference`, confidence: 0.7, evidence: fEvidence })
  else if (zone && sfha) findings.push({ id: 'set-flood-data', page, topic: 'other', severity: 'major', verdict: absent(), title: `Flood zone ${zone} but no flood or floor elevation`, code: 'FBC Building', codeTitle: 'Flood requirements', measured: `Found: ${z![0].trim()}. Not found: base or design flood elevation, finished floor elevation`, why: 'In a special flood hazard area the plans need the design flood elevation and the lowest floor elevation that meets it.', fix: 'Show the base/design flood elevation, the finished floor (lowest floor) elevation and the datum on the site plan and sections.', regions: [], confidence: 0.65, evidence: fEvidence })
  else if (zone || el) findings.push({ id: 'set-flood-data', page, topic: 'other', severity: 'minor', verdict: 'NEEDS_REVIEW', title: zone ? 'Finished floor elevation not shown' : 'Flood zone not stated', code: 'FBC Building', codeTitle: 'Flood requirements', measured: `Found: ${fEvidence.join(', ')}`, why: 'Florida plan review covers flood zones and design flood elevations, and reviewers commonly ask for the finished floor elevation on the site plan.', fix: zone ? 'Show the finished floor elevation and datum on the site plan.' : 'State the FEMA flood zone (even zone X) on the site plan.', regions: [], confidence: 0.55, evidence: fEvidence })
  else if (many) findings.push({ id: 'set-flood-data', page, topic: 'other', severity: 'minor', verdict: 'NEEDS_REVIEW', title: 'No flood zone or floor elevation in the set', code: 'FBC Building', codeTitle: 'Flood requirements', why: 'Florida plan review covers flood zones and design flood elevations, and reviewers commonly ask for the finished floor elevation on the site plan.', fix: 'State the FEMA flood zone and show the finished floor elevation with its datum on the site plan.', regions: [], confidence: 0.5 })
  else notChecked.push({ id: 'set-flood-data', page: 0, title: 'Flood zone and floor elevation', code: 'FBC Building', reason: 'Only one sheet was uploaded, and it doesn’t show the flood data' })

  return { findings, passed, notChecked }
}
