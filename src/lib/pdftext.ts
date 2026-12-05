import type { TextItem } from './types'

export type RawText = { str: string; transform: number[]; width: number }

/* Map pdf.js text runs into the page as displayed: handles rotated sheets (CAD plots are often /Rotate 90).
   Shared by the browser reader and the Node evaluation harness. */
export function textItems(vpTransform: number[], runs: RawText[], mul: (a: number[], b: number[]) => number[]): TextItem[] {
  const items: TextItem[] = []
  for (const it of runs) {
    if (!it.str || !it.str.trim()) continue
    const m = mul(vpTransform, it.transform)
    const h = Math.hypot(m[2], m[3])
    const vertical = Math.abs(m[1]) > Math.abs(m[0])
    if (!vertical) {
      const dir = m[0] >= 0 ? 1 : -1
      items.push({ str: it.str, x: dir > 0 ? m[4] : m[4] - it.width, y: m[5] - h, w: it.width, h })
    } else {
      // Text running up (m[1] < 0) or down the sheet
      const up = m[1] < 0
      items.push({ str: it.str, x: m[4] - (up ? h : 0), y: up ? m[5] - it.width : m[5], w: h, h: it.width, vertical: true })
    }
  }
  return items
}
