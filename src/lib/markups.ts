/* Markup export.
   Writes findings into the plan PDF as standard PDF annotations (cloudy Square markups, and Text notes for
   items with no location on the sheet). Bluebeam Revu, Acrobat and pdf.js list these in their markups panels,
   so a firm can work the list in the tool it already uses. Also a CSV of the same list.
   Text never says the plans comply: each item is a likely correction or a "needs review". */
import { PDFDocument, PDFName, PDFString, PDFHexString, PDFArray, type PDFDict } from 'pdf-lib'
import type { Finding, Severity } from './types'

export type Mark = {
  /** 1-based page */
  page: number
  /** PDF user-space rectangle: [x1, y1, x2, y2] */
  rect: [number, number, number, number]
  severity: Severity
  subject: string
  contents: string
  id: string
  /** a sticky note instead of a cloud (items with no location on the sheet) */
  note?: boolean
}

const RGB: Record<Severity, [number, number, number]> = {
  critical: [0.76, 0.2, 0.12],
  major: [0.85, 0.41, 0.04],
  minor: [0.39, 0.45, 0.55],
}

export const SEV_WORD: Record<Severity, string> = { critical: 'Critical', major: 'Major', minor: 'Minor' }

/** The note text for one finding. */
export function markText(f: Finding, n: number | string): string {
  const lines = [`${n}. ${f.title}`, `${f.code}${f.codeTitle ? ` (${f.codeTitle})` : ''} · ${SEV_WORD[f.severity]} · ${f.verdict === 'NEEDS_REVIEW' ? 'Needs review' : 'Likely correction'}`]
  if (f.measured) lines.push(`On the plan: ${f.measured}`)
  if (f.required) lines.push(`Required: ${f.required}`)
  if (f.fix) lines.push(`How to fix: ${f.fix}`)
  if (f.ai) lines.push('Found by AI reading the drawing; confirm it on the sheet.')
  lines.push('From Golden Permit, a pre-submittal check. The building department makes the final determination.')
  return lines.join('\n')
}

function pdfDate(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`
}

/** Text strings as UTF-16 hex so curly quotes, ≥, § and the like survive in every viewer. */
function text(s: string) {
  return PDFHexString.fromText(s)
}

export async function buildMarkupPdf(bytes: Uint8Array | ArrayBuffer, marks: Mark[]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
  const pages = doc.getPages()
  const ctx = doc.context
  const now = pdfDate()
  for (const m of marks) {
    const page = pages[m.page - 1]
    if (!page) continue
    const [x1, y1, x2, y2] = m.rect
    const rect = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]
    const base: Record<string, unknown> = {
      Type: 'Annot',
      Subtype: m.note ? 'Text' : 'Square',
      Rect: rect,
      Contents: text(m.contents),
      T: text('Golden Permit'),
      Subj: text(m.subject),
      NM: PDFString.of(`gp-${m.id}`),
      M: PDFString.of(now),
      CreationDate: PDFString.of(now),
      C: RGB[m.severity],
      CA: 1,
      F: 4, // print
    }
    if (m.note) base.Name = 'Comment'
    else {
      base.Border = [0, 0, 2]
      base.BS = { Type: 'Border', W: 2, S: 'S' }
      base.BE = { S: 'C', I: 1 } // cloudy border, as plan reviewers draw them
      base.IC = [1, 1, 1]
      base.CA = 0.9
    }
    const dict = ctx.obj(base as never) as unknown as PDFDict
    // Interior color reads as "filled" in some viewers; clouds stay unfilled
    if (!m.note) dict.delete(PDFName.of('IC'))
    const ref = ctx.register(dict)
    const node = page.node
    const existing = node.lookup(PDFName.of('Annots'))
    if (existing instanceof PDFArray) existing.push(ref)
    else node.set(PDFName.of('Annots'), ctx.obj([ref]))
  }
  return doc.save({ useObjectStreams: false })
}

export type CsvRow = { f: Finding; n: number | string; sheet: string; status: string }

function cell(v: string) {
  // Spreadsheet apps run cells that start with = + - @ as formulas; prefix them so they show as text
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[",\n']/.test(safe) || safe !== v ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function markupsCsv(rows: CsvRow[]): string {
  const head = ['Number', 'Sheet', 'Page', 'Severity', 'Verdict', 'Title', 'Code', 'On the plan', 'Required', 'How to fix', 'Confidence', 'Status']
  const out = [head.join(',')]
  for (const { f, n, sheet, status } of rows)
    out.push(
      [String(n), sheet, String(f.page || ''), SEV_WORD[f.severity], f.verdict === 'NEEDS_REVIEW' ? 'Needs review' : 'Likely correction', f.title, f.code, f.measured ?? '', f.required ?? '', f.fix, f.confidence != null ? `${Math.round(f.confidence * 100)}%` : '', status]
        .map(cell)
        .join(','),
    )
  return out.join('\n') + '\n'
}
