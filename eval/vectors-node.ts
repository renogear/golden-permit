/* Node reader for vector segments (tests and the evaluation harness); the browser reads them in src/lib/pdf.ts. */
import { extractSegments, type Seg } from '../src/lib/vectors'

export async function pageSegments(bytes: Uint8Array, n: number): Promise<Seg[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise
  const page = await doc.getPage(n)
  const vp = page.getViewport({ scale: 1 })
  const ol = await page.getOperatorList()
  return extractSegments(ol.fnArray, ol.argsArray, pdfjs.OPS as unknown as Record<string, number>, vp.transform)
}
