// Lists the annotations in a PDF with pdf.js: used by e2e_markups.py
import { readFileSync } from 'fs'
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(process.argv[2])), verbosity: 0 }).promise
const out = []
for (let p = 1; p <= doc.numPages; p++) {
  const page = await doc.getPage(p)
  const [x0, y0, x1, y1] = page.view
  for (const a of await page.getAnnotations())
    out.push({ p, t: a.subtype, c: (a.contentsObj?.str || '').split('\n')[0], inside: a.rect[0] >= x0 - 1 && a.rect[1] >= y0 - 1 && a.rect[2] <= x1 + 1 && a.rect[3] <= y1 + 1, author: a.titleObj?.str })
}
console.log(JSON.stringify({ pages: doc.numPages, annots: out }))
