import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { TextItem } from './types'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type Source = { kind: 'pdf'; doc: PDFDocumentProxy } | { kind: 'image'; url: string; width: number; height: number }

export const MAX_PAGES = 60

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  return pdfjs.getDocument({
    data: new Uint8Array(data),
    standardFontDataUrl: new URL('pdfjs/standard_fonts/', document.baseURI).href,
  }).promise
}

export async function readPage(doc: PDFDocumentProxy, n: number) {
  const page = await doc.getPage(n)
  const vp = page.getViewport({ scale: 1 })
  const tc = await page.getTextContent()
  const items: TextItem[] = []
  for (const it of tc.items as Array<{ str: string; transform: number[]; width: number }>) {
    if (!it.str || !it.str.trim()) continue
    const [, , c, d, e, f] = it.transform
    const h = Math.hypot(c, d)
    items.push({ str: it.str, x: e, y: vp.height - f - h, w: it.width, h })
  }
  return { width: vp.width, height: vp.height, items }
}

export async function renderPage(doc: PDFDocumentProxy, n: number, canvas: HTMLCanvasElement, scale: number) {
  const page = await doc.getPage(n)
  const vp = page.getViewport({ scale })
  canvas.width = Math.floor(vp.width)
  canvas.height = Math.floor(vp.height)
  const task = page.render({ canvas, viewport: vp })
  await task.promise
}

export function loadImage(file: Blob): Promise<{ url: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => resolve({ url, width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => reject(new Error('This image could not be opened.'))
    img.src = url
  })
}
