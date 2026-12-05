import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { textItems, type RawText } from './pdftext'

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
  const items = textItems(vp.transform, tc.items as RawText[], pdfjs.Util.transform)
  return { width: vp.width, height: vp.height, items }
}

// pdf.js refuses two renders into one canvas at once ("Cannot use the same canvas during
// multiple render() operations"). A newer render of a canvas cancels the older one.
type Task = { cancel: () => void; promise: Promise<unknown> }
const active = new WeakMap<HTMLCanvasElement, Task>()

export async function renderPage(doc: PDFDocumentProxy, n: number, canvas: HTMLCanvasElement, scale: number) {
  const page = await doc.getPage(n)
  const prev = active.get(canvas)
  if (prev) {
    prev.cancel()
    await prev.promise.catch(() => undefined)
  }
  const vp = page.getViewport({ scale })
  canvas.width = Math.floor(vp.width)
  canvas.height = Math.floor(vp.height)
  const task = page.render({ canvas, viewport: vp })
  active.set(canvas, task)
  try {
    await task.promise
  } catch (e) {
    if ((e as { name?: string })?.name === 'RenderingCancelledException') return
    throw e
  } finally {
    if (active.get(canvas) === task) active.delete(canvas)
  }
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
