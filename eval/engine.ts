/*
  Runs the app's own engine on a plan file in Node, with no browser:
  PDFs through pdf.js (same text mapping as the app), images through Tesseract (same settings as the app).
*/
import { extractSegments, type Seg } from '../src/lib/vectors'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, extname, join } from 'node:path'
import { analyzeSet } from '../src/lib/set'
import { analyzeSheet } from '../src/lib/engine'
import { applyJurisdiction } from '../src/lib/city'
import { textItems, type RawText } from '../src/lib/pdftext'
import { OCR_PARAMS, ocrLines, ocrScale, type OcrBlock } from '../src/lib/ocrcore'
import type { ProjectKind, SheetResult } from '../src/lib/types'

const req = createRequire(import.meta.url)
const pdfjsDir = dirname(req.resolve('pdfjs-dist/package.json'))

// Pin the review date so results don't drift with the calendar (the code edition depends on it)
;(globalThis as { __gpToday?: string }).__gpToday ??= '2026-12-05'

export type RunOpts = { juris?: string; kind?: ProjectKind; brief?: { edition?: { y: number; date: string; dateTxt: string }; setbacks?: { front: number | null; side: number | null; rear: number | null; district: string; kind?: string; ca: boolean } } }
export type Run = { file: string; sheets: SheetResult[]; derived: ReturnType<typeof applyJurisdiction>; juris: string; kind: ProjectKind }

function withBrief<T>(b: RunOpts['brief'], f: () => Promise<T>): Promise<T> {
  const g = globalThis as unknown as { window?: Record<string, unknown> }
  const had = g.window
  if (b) g.window = { __gpBriefEd: () => b.edition ?? null, __gpBriefSetbacks: () => b.setbacks ?? null }
  return f().finally(() => {
    if (b) g.window = had
  })
}

async function readPdf(file: string) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), standardFontDataUrl: join(pdfjsDir, 'standard_fonts') + '/', verbosity: 0 }).promise
  const raw: { page: number; width: number; height: number; items: SheetResult['items']; segs?: Seg[] }[] = []
  for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
    const page = await doc.getPage(i)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    const ol = await page.getOperatorList()
    const segs = extractSegments(ol.fnArray, ol.argsArray, pdfjs.OPS as unknown as Record<string, number>, vp.transform)
    raw.push({ page: i, width: vp.width, height: vp.height, items: textItems(vp.transform, tc.items as RawText[], pdfjs.Util.transform), segs })
  }
  await doc.cleanup?.()
  return analyzeSet(raw)
}

let worker: Awaited<ReturnType<typeof import('tesseract.js').createWorker>> | null = null
async function readImage(file: string) {
  const { createWorker } = await import('tesseract.js')
  if (!worker) {
    worker = await createWorker('eng', 1, { langPath: join(dirname(req.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int'), cacheMethod: 'none' })
    await worker.setParameters(OCR_PARAMS as never)
  }
  const buf = readFileSync(file)
  // PNG width/height from the IHDR chunk
  const W = buf.readUInt32BE(16), H = buf.readUInt32BE(20)
  const k = ocrScale(W)
  if (k !== 1) throw new Error(`${file}: ${W}px wide; the harness doesn't upscale like the app does. Render at a higher DPI.`)
  const res = await worker.recognize(buf, {}, { blocks: true })
  const items = ocrLines((res.data.blocks ?? []) as unknown as OcrBlock[], k)
  const read = analyzeSheet(1, W, H, items, { units: 'px' })
  const meaningful = items.filter((i) => /[A-Za-z]{3,}/.test(i.str)).length
  // Same rule as the app: an image with no room labels read is not reported as a clean sheet
  return [meaningful < 6 || read.rooms.length === 0 ? { ...read, findings: [], passed: [], readable: false, tooSmall: true } : read]
}

export async function runPlan(file: string, o: RunOpts = {}): Promise<Run> {
  const juris = o.juris ?? 'California', kind = o.kind ?? 'new'
  return withBrief(o.brief, async () => {
    const sheets = extname(file).toLowerCase() === '.pdf' ? await readPdf(file) : await readImage(file)
    return { file, sheets, derived: applyJurisdiction(sheets, juris, kind), juris, kind }
  })
}

export async function closeEngine() {
  if (worker) await worker.terminate()
  worker = null
}
