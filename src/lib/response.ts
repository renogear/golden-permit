/* Response to plan check comments.
   Cities want a written response to every comment, saying where and how it was addressed (for example
   Alameda: "Resubmittals without written responses will not be accepted"). This builds that letter from the
   comments pasted on the City comments tab. It's the designer's letter: no Golden Permit branding, and the
   only text written for them is "Revised. See sheet …", offered when they marked the matched items fixed. */
import type { Match } from './compare'
import type { Finding, Status } from './types'

export type ResponseEntry = { text?: string; sheets?: string }
export type ResponseRow = { n: number; comment: string; response: string; sheets: string; suggestedSheets: string }

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))]

export function suggestedSheets(m: Match, sheetOf: (f: Finding) => string) {
  return uniq(m.findings.map(sheetOf)).join(', ')
}

export function draftResponse(m: Match, statuses: Record<string, Status>, sheetOf: (f: Finding) => string): string {
  const fixed = m.findings.filter((f) => statuses[f.id] === 'fixed')
  if (!fixed.length) return ''
  const sheets = uniq(fixed.map(sheetOf))
  return sheets.length ? `Revised. See sheet${sheets.length > 1 ? 's' : ''} ${sheets.join(', ')}.` : 'Revised.'
}

export function responseRows(matches: Match[], entries: Record<string, ResponseEntry>, statuses: Record<string, Status>, sheetOf: (f: Finding) => string): ResponseRow[] {
  return matches.map((m, i) => {
    const e = entries[m.comment] ?? {}
    const suggested = suggestedSheets(m, sheetOf)
    return { n: i + 1, comment: m.comment, response: (e.text ?? draftResponse(m, statuses, sheetOf)).trim(), sheets: (e.sheets ?? suggested).trim(), suggestedSheets: suggested }
  })
}

export const missingResponses = (rows: ResponseRow[]) => rows.filter((r) => !r.response).map((r) => r.n)

export type LetterHead = { project: string; address?: string; permitNo?: string; round?: number; date: string; firm?: { firm?: string; license?: string; phone?: string } }

/** Plain-text form of the letter: the PDF lays out exactly these lines, and tests read them. */
export function responseLetterText(h: LetterHead & { rows: ResponseRow[] }): string {
  const out: string[] = ['Response to plan check comments', '']
  out.push(h.project)
  if (h.address) out.push(h.address)
  const meta = [h.permitNo ? `Permit ${h.permitNo}` : '', h.round && h.round > 1 ? `Resubmittal ${h.round - 1}` : 'Resubmittal', h.date].filter(Boolean)
  out.push(meta.join(' · '), '')
  out.push('Each plan check comment is listed below with our response and the sheet where the change was made. Revised areas are clouded on the drawings.', '')
  for (const r of h.rows) {
    out.push(`${r.n}. ${r.comment}`)
    out.push(r.response ? `Response: ${r.response}` : 'Response needed: not yet written.')
    if (r.sheets) out.push(`Sheet${/,/.test(r.sheets) ? 's' : ''}: ${r.sheets}`)
    out.push('')
  }
  const f = h.firm
  if (f?.firm || f?.license || f?.phone) out.push('Prepared by', [f.firm, f.license ? `License ${f.license}` : '', f.phone].filter(Boolean).join(' · '))
  return out.join('\n')
}

/** The letter as a PDF with real, searchable text. */
export async function responseLetterPdf(h: LetterHead & { rows: ResponseRow[] }): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 56, maxW = W - M * 2
  // The built-in fonts lack some symbols; write them out
  const plain = (s: string) => s.replace(/≈\s?/g, 'about ').replace(/≥\s?/g, 'at least ').replace(/≤\s?/g, 'at most ').replace(/→/g, '->').replace(/[^\x00-\xFF’‘“”–—•…×]/g, '')
  let y = M
  const need = (h2: number) => {
    if (y + h2 > H - M) (doc.addPage(), (y = M))
  }
  const para = (t: string, size = 10.5, style: 'normal' | 'bold' | 'italic' = 'normal', color = 20, gap = 4) => {
    doc.setFont('helvetica', style).setFontSize(size).setTextColor(color)
    const lines = doc.splitTextToSize(plain(t), maxW) as string[]
    for (const l of lines) {
      need(size * 1.35)
      doc.text(l, M, y + size)
      y += size * 1.35
    }
    y += gap
  }
  para('Response to plan check comments', 18, 'bold', 15, 10)
  para(h.project, 12, 'bold', 15, 0)
  if (h.address) para(h.address, 10.5, 'normal', 60, 0)
  para([h.permitNo ? `Permit ${h.permitNo}` : '', h.round && h.round > 1 ? `Resubmittal ${h.round - 1}` : 'Resubmittal', h.date].filter(Boolean).join(' · '), 10.5, 'normal', 60, 14)
  para('Each plan check comment is listed below with our response and the sheet where the change was made. Revised areas are clouded on the drawings.', 10.5, 'normal', 40, 14)
  for (const r of h.rows) {
    need(60)
    doc.setDrawColor(220).line(M, y, W - M, y)
    y += 10
    para(`${r.n}. ${r.comment}`, 10.5, 'italic', 40, 4)
    if (r.response) para(`Response: ${r.response}`, 10.5, 'normal', 15, 2)
    else para('Response needed: not yet written.', 10.5, 'bold', 160, 2)
    if (r.sheets) para(`Sheet${/,/.test(r.sheets) ? 's' : ''}: ${r.sheets}`, 10, 'normal', 80, 8)
    else y += 6
  }
  const f = h.firm
  if (f?.firm || f?.license || f?.phone) {
    y += 8
    para('Prepared by', 10, 'bold', 40, 0)
    para([f.firm, f.license ? `License ${f.license}` : '', f.phone].filter(Boolean).join(' · '), 10, 'normal', 40, 0)
  }
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i).setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(130)
    doc.text(`${h.project} · Response to plan check comments · Page ${i} of ${pages}`, M, H - 28)
  }
  return doc.output('blob')
}
