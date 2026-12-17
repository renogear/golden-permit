/*
  Pre-submittal correction letter, in the shape a city plan checker's letter takes: numbered comments grouped by
  discipline, then by sheet, each with the code section, what's on the plan and what's required. Then what couldn't
  be checked and why, and the redlined sheets. Real text in the PDF (searchable, copyable), not a picture of a page.
*/
import { jsPDF } from 'jspdf'
import type { Finding, NotChecked, Passed, Review, Status } from './types'
import type { Source } from './pdf'
import { sheetImage } from './report'
import { compareRounds, type Prior } from './rounds'

const DISCIPLINE: Record<string, string> = {
  area: 'Architectural and life safety', width: 'Architectural and life safety', ceiling: 'Architectural and life safety', egress: 'Architectural and life safety',
  hall: 'Architectural and life safety', door: 'Architectural and life safety', stairs: 'Architectural and life safety', smoke: 'Architectural and life safety',
  co: 'Architectural and life safety', rooms: 'Architectural and life safety', attic: 'Architectural and life safety',
  garage: 'Fire separation', vent: 'Mechanical and energy', ventrate: 'Mechanical and energy', vents: 'Mechanical and energy', energy: 'Mechanical and energy',
  waterheater: 'Plumbing', setback: 'Zoning and site', existing: 'Architectural and life safety',
  titleblock: 'Plan submittal', schedule: 'Plan submittal', scale: 'Plan submittal', sheets: 'Plan submittal', codeyear: 'Plan submittal', contents: 'Plan submittal',
  vision: 'Architectural (AI read, to confirm)',
}
const ORDER = ['Plan submittal', 'Zoning and site', 'Architectural and life safety', 'Structural', 'Fire separation', 'Mechanical and energy', 'Plumbing', 'Architectural (AI read, to confirm)', 'General']
const disc = (f: Finding) => (/structural-calcs$/.test(f.id) ? 'Structural' : /calgreen$/.test(f.id) ? 'Mechanical and energy' : DISCIPLINE[f.topic] ?? 'General')
/* The PDF's built-in fonts have no ≈ ≥ ≤: write them out */
const plain = (s: string) => s.replace(/≈\s?/g, 'about ').replace(/≥\s?/g, 'at least ').replace(/≤\s?/g, 'at most ').replace(/→/g, '->').replace(/[^\x00-\xFF’‘“”–—•…×]/g, '')

export type LetterInput = {
  review: Review; source: Source; statuses: Record<string, Status>; setFindings: Finding[]; setPassed: Passed[]; notChecked: NotChecked[]
  checkedAgainst: string; firm?: { firm?: string; license?: string; phone?: string }
  prior?: Prior; round?: number
}

/* One comment, written the way a reviewer writes it */
export function commentText(f: Finding): string {
  const parts = [`${f.title}.`]
  if (f.measured) parts.push(`On the plan: ${f.measured}.`)
  if (f.required) parts.push(`Required: ${f.required}.`)
  parts.push(`${f.code}${f.rule?.edition ? ` (${f.rule.edition})` : ''}.`)
  parts.push(f.verdict === 'NEEDS_REVIEW' ? 'Confirm.' : 'Revise.')
  return parts.join(' ').replace(/\.\./g, '.')
}

export async function correctionLetter(x: LetterInput): Promise<Blob> {
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' })
  const PW = 612, PH = 792, M = 54, W = PW - 2 * M
  let y = M
  const keyOf = (f: Finding) => f.id.replace(/^p\d+-/, '')
  const page = (need = 40) => { if (y + need > PH - M) { pdf.addPage(); y = M } }
  const text = (s: string, size = 10, style: 'normal' | 'bold' = 'normal', color: [number, number, number] = [20, 19, 15], indent = 0) => {
    pdf.setFont('helvetica', style); pdf.setFontSize(size); pdf.setTextColor(...color)
    for (const line of pdf.splitTextToSize(plain(s), W - indent) as string[]) { page(size + 4); pdf.text(line, M + indent, y); y += size * 1.35 }
  }
  const gap = (h = 8) => (y += h)

  const p = x.review.project ?? {}
  text('Pre-submittal correction list', 18, 'bold'); gap(4)
  text(`${x.review.name}${p.address ? ` · ${p.address}` : ''}`, 11)
  text([x.firm?.firm && `Prepared by ${x.firm.firm}${x.firm.license ? `, Lic. ${x.firm.license}` : ''}`, `Permit office: ${x.review.jurisdiction === 'California' ? 'not chosen (California code)' : x.review.jurisdiction}`, new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })].filter(Boolean).join(' · '), 9, 'normal', [94, 90, 80])
  text(`${x.checkedAgainst}.`, 9, 'normal', [94, 90, 80])
  gap(6)
  text('These are items a plan reviewer is likely to flag, and items we could not check. This list doesn’t say the plans comply; the building department makes the final determination.', 9, 'normal', [94, 90, 80])
  gap(10)

  const all = [...x.setFindings, ...x.review.sheets.flatMap((s) => s.findings)].filter((f) => (x.statuses[f.id] ?? 'open') === 'open')
  const sheetNo = (pg: number) => (pg ? x.review.sheets.find((s) => s.page === pg)?.sheetNumber ?? `page ${pg}` : 'Plan set')
  if (x.prior) {
    // closed only if this upload re-checked it; an item marked fixed or not-an-issue in this round isn't closed by the city's measure
    const everything = [...x.setFindings, ...x.review.sheets.flatMap((s) => s.findings)]
    const c = compareRounds(x.prior, { findings: everything, sheets: x.review.sheets, setNotChecked: x.notChecked.filter((n) => n.id.startsWith('set-')) })
    text(`Round ${x.round ?? x.prior.n + 1} compared with round ${x.prior.n}: ${c.cleared.length} closed, ${c.still.length} still flagged, ${c.fresh.length} new${c.notRechecked.length ? `, ${c.notRechecked.length} not re-checked` : ''}.`, 10, 'bold'); gap(6)
    if (c.missingSheets.length) { text(`This upload doesn’t include ${c.missingSheets.join(', ')} from round ${x.prior.n}. Items on those sheets and plan-set items weren’t re-checked.`, 9); gap(6) }
  }

  // Numbered comments, by discipline, then by sheet
  let n = 0
  const groups = ORDER.map((d) => [d, all.filter((f) => disc(f) === d)] as const).filter(([, l]) => l.length)
  if (!groups.length) text('No items a reviewer is likely to flag were found.', 11)
  for (const [d, list] of groups) {
    gap(6); page(60); text(d, 13, 'bold'); gap(2)
    const pgOf = (f: Finding) => (f.id.startsWith('set-') ? 0 : f.page)
    const bySheet = [...new Set(list.map(pgOf))].sort((a, b) => a - b)
    for (const pg of bySheet) {
      text(pg ? `Sheet ${sheetNo(pg)}` : 'Plan set', 10, 'bold', [94, 90, 80])
      for (const f of list.filter((f) => pgOf(f) === pg)) {
        n++
        const tag = x.prior ? (x.prior.items[keyOf(f)] ? ' [still open]' : ' [new]') : ''
        page(36)
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10); pdf.setTextColor(20, 19, 15); pdf.text(`${n}.`, M, y)
        const before = y
        y = before
        text(`${commentText(f)}${tag}`, 10, 'normal', [20, 19, 15], 22)
        text(`How to fix: ${f.fix}${f.cityRef ? ` City checklist: ${f.cityRef.name}, ${f.cityRef.section}.` : ''}${f.ai ? ' (Read from the drawing by AI; confirm on the sheet.)' : ''}`, 9, 'normal', [61, 58, 51], 22)
        gap(4)
      }
    }
  }

  // Coverage
  gap(10); page(80); text('Coverage', 13, 'bold'); gap(2)
  const review_ = all.filter((f) => f.verdict === 'NEEDS_REVIEW').length
  const passed = x.setPassed.length + x.review.sheets.reduce((a, s) => a + s.passed.length, 0)
  text(`Checked, nothing flagged: ${passed}. Likely to be flagged: ${all.length - review_}. Needs review: ${review_}. Not checked: ${x.notChecked.length}.`, 10)
  if (x.notChecked.length) {
    gap(4); text('Not checked, and why', 10, 'bold')
    for (const c of x.notChecked) text(`• ${c.title} (${c.page ? `sheet ${sheetNo(c.page)}` : 'plan set'}): ${c.reason}`, 9, 'normal', [61, 58, 51], 8)
  }

  // Redlined sheets
  for (const s of x.review.sheets) {
    if (!s.findings.some((f) => f.regions.length && (x.statuses[f.id] ?? 'open') === 'open')) continue
    pdf.addPage(); y = M
    text(`Sheet ${s.sheetNumber ?? s.page}${s.sheetTitle ? ` · ${s.sheetTitle}` : ''} (redlined)`, 12, 'bold'); gap(4)
    const img = await sheetImage(x.review, x.source, s.page, x.statuses)
    const ratio = s.height / s.width
    const w = W, h = Math.min(PH - y - M, w * ratio)
    pdf.addImage(img, 'JPEG', M, y, h / ratio, h, undefined, 'FAST')
  }
  const total = pdf.getNumberOfPages()
  for (let i = 1; i <= total; i++) {
    pdf.setPage(i); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(94, 90, 80)
    pdf.text(`Golden Permit pre-submittal correction list · ${x.review.name}`, M, PH - 28)
    pdf.text(`Page ${i} of ${total}`, PW - M, PH - 28, { align: 'right' })
  }
  pdf.setProperties({ title: `Pre-submittal correction list: ${x.review.name}`, creator: 'Golden Permit' })
  return pdf.output('blob')
}
