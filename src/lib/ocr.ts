import type { Rect, TextItem } from './types'

/*
  Reads text from photos, scans and screenshots in the browser (Tesseract, LSTM engine).
  Everything is served from the app's own files; nothing is sent anywhere.
*/

const base = () => new URL('ocr/', document.baseURI).href

export type OcrResult = { items: TextItem[]; width: number; height: number; tooSmall: boolean; roomBox: (label: Rect) => Rect | undefined }

/* Find the walls around a room label: march out from the label block until a long dark line. */
function makeRoomBox(gray: Uint8Array, W: number, H: number) {
  const dark = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && gray[y * W + x] < 110
  const runV = (x: number, y: number) => {
    let n = 0
    for (let d = -40; d <= 40; d += 2) if (dark(x, y + d) || dark(x + 1, y + d) || dark(x - 1, y + d)) n++
    return n
  }
  const runH = (x: number, y: number) => {
    let n = 0
    for (let d = -40; d <= 40; d += 2) if (dark(x + d, y) || dark(x + d, y + 1) || dark(x + d, y - 1)) n++
    return n
  }
  const limit = Math.max(W, H) * 0.45
  return (lab: Rect): Rect | undefined => {
    const cx = Math.round(lab.x + lab.w / 2)
    const cy = Math.round(lab.y + lab.h / 2)
    const pad = 4
    let L = -1, R = -1, T = -1, B = -1
    for (let x = Math.round(lab.x) - pad; x > cx - limit; x--) if (dark(x, cy) && runV(x, cy) >= 34) { L = x; break }
    for (let x = Math.round(lab.x + lab.w) + pad; x < cx + limit; x++) if (dark(x, cy) && runV(x, cy) >= 34) { R = x; break }
    for (let y = Math.round(lab.y) - pad; y > cy - limit; y--) if (dark(cx, y) && runH(cx, y) >= 34) { T = y; break }
    for (let y = Math.round(lab.y + lab.h) + pad; y < cy + limit; y++) if (dark(cx, y) && runH(cx, y) >= 34) { B = y; break }
    if (L < 0 || R < 0 || T < 0 || B < 0) return undefined
    const w = R - L, h = B - T
    if (w < lab.w || h < lab.h || w > W * 0.6 || h > H * 0.6) return undefined
    const inset = Math.max(4, Math.min(w, h) * 0.04)
    return { x: L + inset, y: T + inset, w: w - 2 * inset, h: h - 2 * inset }
  }
}

export async function ocrImage(url: string, onProgress?: (p: number) => void): Promise<OcrResult> {
  const img = new Image()
  img.src = url
  await img.decode()
  const W = img.naturalWidth
  const H = img.naturalHeight
  // Small images: upscale before reading, then map coordinates back
  const k = W < 1800 ? Math.min(3, 2400 / W) : 1
  const c = document.createElement('canvas')
  c.width = Math.round(W * k)
  c.height = Math.round(H * k)
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(img, 0, 0, c.width, c.height)

  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('eng', 1, {
    workerPath: `${base()}worker-shim.js`,
    workerBlobURL: false,
    langPath: `${base()}lang`,
    corePath: base(),
    cacheMethod: 'none',
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.(m.progress)
    },
  })
  try {
    await worker.setParameters({ tessedit_pageseg_mode: '11' as never, preserve_interword_spaces: '1' })
    const res = await worker.recognize(c, {}, { blocks: true })
    const items: TextItem[] = []
    type Line = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }
    for (const b of res.data.blocks ?? [])
      for (const p of b.paragraphs)
        for (const l of p.lines as Line[]) {
          const t = l.text.trim()
          if (!t || l.confidence < 35) continue
          items.push({ str: t, x: l.bbox.x0 / k, y: l.bbox.y0 / k, w: (l.bbox.x1 - l.bbox.x0) / k, h: (l.bbox.y1 - l.bbox.y0) / k })
        }
    const meaningful = items.filter((i) => /[A-Za-z]{3,}/.test(i.str)).length
    // grayscale copy at original size for wall finding
    const g = document.createElement('canvas')
    g.width = W
    g.height = H
    const gctx = g.getContext('2d', { willReadFrequently: true })!
    gctx.fillStyle = '#fff'
    gctx.fillRect(0, 0, W, H)
    gctx.drawImage(img, 0, 0)
    const px = gctx.getImageData(0, 0, W, H).data
    const gray = new Uint8Array(W * H)
    for (let i = 0, j = 0; i < px.length; i += 4, j++) gray[j] = (px[i] * 3 + px[i + 1] * 6 + px[i + 2]) / 10
    return { items, width: W, height: H, tooSmall: meaningful < 6, roomBox: makeRoomBox(gray, W, H) }
  } finally {
    await worker.terminate()
  }
}
