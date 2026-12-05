/* Shared geometry for exact marks (viewer, report image, Bluebeam export). */
import type { Mark, Rect } from './types'

/** The box a mark occupies, padded. */
export function markBox(m: Mark, pad = 0): Rect {
  if (m.kind === 'text') return { x: m.rect.x - pad, y: m.rect.y - pad, w: m.rect.w + 2 * pad, h: m.rect.h + 2 * pad }
  const x = Math.min(m.x1, m.x2), y = Math.min(m.y1, m.y2)
  return { x: x - pad, y: y - pad, w: Math.abs(m.x2 - m.x1) + 2 * pad, h: Math.abs(m.y2 - m.y1) + 2 * pad }
}
export const markBoxes = (ms: Mark[], pad = 0) => ms.map((m) => markBox(m, pad))
