/* Browser side of the markup export: turns findings into PDF-space marks on the uploaded file
   (or on a one-page PDF made from an uploaded image), then writes them with buildMarkupPdf. */
import { PDFDocument } from 'pdf-lib'
import type { Source } from './pdf'
import type { Finding, Rect, SheetResult, Status } from './types'
import { buildMarkupPdf, markText, markupsCsv, SEV_WORD, type MarkupMark, type CsvRow } from './markups'

type Args = { source: Source; sheets: SheetResult[]; setFindings: Finding[]; statuses: Record<string, Status> }

const isOpen = (statuses: Record<string, Status>, f: Finding) => (statuses[f.id] ?? 'open') === 'open'

/** Every open finding in reading order. Located items keep their balloon number on their sheet
    ("A2.1 #3" when the set has several sheets); plan-set items are "Set #1", "Set #2"… */
function ordered({ sheets, setFindings, statuses }: Args) {
  const many = sheets.length > 1
  const out: { f: Finding; n: string; page: number; sheet: string }[] = []
  const first = sheets[0]
  setFindings.filter((f) => isOpen(statuses, f)).forEach((f, i) => out.push({ f, n: `Set #${i + 1}`, page: first?.page ?? 1, sheet: 'Plan set' }))
  for (const s of sheets) {
    const label = s.sheetNumber ?? `Page ${s.page}`
    // Same numbering as the balloons on the sheet: findings with a location, in order
    const balloon = new Map(s.findings.filter((f) => f.regions.length).map((f, i) => [f.id, i + 1]))
    let extra = balloon.size
    for (const f of s.findings.filter((f) => isOpen(statuses, f))) {
      const k = balloon.get(f.id) ?? ++extra
      out.push({ f, n: many ? `${label} #${k}` : String(k), page: s.page, sheet: label })
    }
  }
  return out
}

export function openCount(a: Args) {
  return ordered(a).length
}

async function imagePdf(url: string, w: number, h: number): Promise<Uint8Array> {
  const blob = await (await fetch(url)).blob()
  const doc = await PDFDocument.create()
  let img
  if (blob.type === 'image/jpeg') img = await doc.embedJpg(await blob.arrayBuffer())
  else if (blob.type === 'image/png') img = await doc.embedPng(await blob.arrayBuffer())
  else {
    // WebP and others: redraw as PNG
    const bmp = await createImageBitmap(blob)
    const c = document.createElement('canvas')
    c.width = bmp.width
    c.height = bmp.height
    c.getContext('2d')!.drawImage(bmp, 0, 0)
    const png = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'))
    img = await doc.embedPng(await png.arrayBuffer())
  }
  doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h })
  return doc.save()
}

export async function exportMarkupPdf(a: Args): Promise<{ blob: Blob; count: number }> {
  const list = ordered(a)
  const marks: MarkupMark[] = []
  const notesOnPage = new Map<number, number>()
  let bytes: Uint8Array
  // Sheet coordinates (scale 1, y down) -> PDF user space
  let toPdf: (page: number, r: Rect) => Promise<[number, number, number, number]>
  let notePoint: (page: number, k: number) => Promise<[number, number]>
  let pt: (page: number, x: number, y: number) => Promise<[number, number]>
  if (a.source.kind === 'pdf') {
    const doc = a.source.doc
    bytes = await doc.getData()
    const vps = new Map<number, Awaited<ReturnType<Awaited<ReturnType<typeof doc.getPage>>['getViewport']>>>()
    const vp = async (p: number) => {
      if (!vps.has(p)) vps.set(p, (await doc.getPage(p)).getViewport({ scale: 1 }))
      return vps.get(p)!
    }
    toPdf = async (p, r) => {
      const v = await vp(p)
      const [x1, y1] = v.convertToPdfPoint(r.x, r.y)
      const [x2, y2] = v.convertToPdfPoint(r.x + r.w, r.y + r.h)
      return [x1, y1, x2, y2]
    }
    notePoint = async (p, k) => {
      const v = await vp(p)
      return v.convertToPdfPoint(24, 24 + k * 30) as [number, number]
    }
    pt = async (p, x, y) => (await vp(p)).convertToPdfPoint(x, y) as [number, number]
  } else {
    const { url, width: W, height: H } = a.source
    bytes = await imagePdf(url, W, H)
    toPdf = async (_p, r) => [r.x, H - (r.y + r.h), r.x + r.w, H - r.y]
    notePoint = async (_p, k) => [24, H - 24 - k * 30]
    pt = async (_p, x, y) => [x, H - y]
  }
  for (const { f, n, page } of list) {
    const contents = markText(f, n)
    const subject = `Golden Permit: ${SEV_WORD[f.severity]}`
    const pdfPage = a.source.kind === 'pdf' ? page : 1
    if (f.marks?.length) {
      // exact marks: underline the text, draw along the line; grouped as one item in Bluebeam
      for (const [i, m] of f.marks.entries()) {
        const c = i ? `${n}. (continued) ${f.title}` : contents
        const base = { page: pdfPage, severity: f.severity, subject, contents: c, id: `${f.id}-m${i}`, group: f.id }
        if (m.kind === 'text') {
          const { x, y, w, h } = m.rect
          const [ul, ur, ll, lr] = await Promise.all([pt(pdfPage, x, y), pt(pdfPage, x + w, y), pt(pdfPage, x, y + h), pt(pdfPage, x + w, y + h)])
          const xs = [ul[0], ur[0], ll[0], lr[0]], ys = [ul[1], ur[1], ll[1], lr[1]]
          marks.push({ ...base, rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], quad: [...ul, ...ur, ...ll, ...lr] })
        } else {
          const [a1, a2] = await Promise.all([pt(pdfPage, m.x1, m.y1), pt(pdfPage, m.x2, m.y2)])
          marks.push({ ...base, rect: [Math.min(a1[0], a2[0]) - 3, Math.min(a1[1], a2[1]) - 3, Math.max(a1[0], a2[0]) + 3, Math.max(a1[1], a2[1]) + 3], line: [...a1, ...a2] })
        }
      }
    } else if (f.regions.length) {
      for (const [i, r] of f.regions.entries())
        marks.push({ page: pdfPage, rect: await toPdf(pdfPage, r), severity: f.severity, subject, contents: i ? `${n}. (continued) ${f.title}` : contents, id: `${f.id}-${i}` })
    } else {
      const k = notesOnPage.get(pdfPage) ?? 0
      notesOnPage.set(pdfPage, k + 1)
      const [x, y] = await notePoint(pdfPage, k)
      marks.push({ page: pdfPage, note: true, rect: [x, y - 20, x + 20, y], severity: f.severity, subject, contents, id: f.id })
    }
  }
  const out = await buildMarkupPdf(bytes, marks)
  return { blob: new Blob([out as BlobPart], { type: 'application/pdf' }), count: list.length }
}

export function exportCsv(a: Args): Blob {
  const rows: CsvRow[] = ordered(a).map(({ f, n, sheet }) => ({ f, n, sheet, status: 'Open' }))
  return new Blob([markupsCsv(rows)], { type: 'text/csv' })
}
