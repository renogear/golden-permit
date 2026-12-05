import type { TextItem } from './types'

type Line = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }
export type OcrBlock = { paragraphs: { lines: Line[] }[] }

export const OCR_PARAMS = { tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' }
export const OCR_MIN_CONFIDENCE = 35
/* Small images are upscaled before reading; coordinates are mapped back by this factor */
export const ocrScale = (W: number) => (W < 1800 ? Math.min(3, 2400 / W) : 1)

/* Tesseract lines -> text items in image pixels. Shared by the browser and the Node harness. */
export function ocrLines(blocks: OcrBlock[], k: number): TextItem[] {
  const items: TextItem[] = []
  for (const b of blocks)
    for (const p of b.paragraphs)
      for (const l of p.lines) {
        const t = l.text.trim()
        if (!t || l.confidence < OCR_MIN_CONFIDENCE) continue
        items.push({ str: t, x: l.bbox.x0 / k, y: l.bbox.y0 / k, w: (l.bbox.x1 - l.bbox.x0) / k, h: (l.bbox.y1 - l.bbox.y0) / k })
      }
  return items
}
