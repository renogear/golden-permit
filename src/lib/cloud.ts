import type { Rect } from './types'

/* Revision cloud around a rectangle: scallops bulging outward, drawn clockwise. */
export function cloudPath(r: Rect, step?: number): string {
  const s = step ?? Math.max(9, Math.min(36, Math.min(r.w, r.h) / 5))
  const pts: [number, number][] = []
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0)
    const n = Math.max(2, Math.round(len / s))
    for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n])
  }
  const { x, y, w, h } = r
  edge(x, y, x + w, y)
  edge(x + w, y, x + w, y + h)
  edge(x + w, y + h, x, y + h)
  edge(x, y + h, x, y)
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
  for (let i = 1; i <= pts.length; i++) {
    const [px, py] = pts[i - 1]
    const [qx, qy] = pts[i % pts.length]
    const rad = (Math.hypot(qx - px, qy - py) / 2) * 1.12
    d += `A${rad.toFixed(1)} ${rad.toFixed(1)} 0 0 1 ${qx.toFixed(1)} ${qy.toFixed(1)}`
  }
  return d + 'Z'
}

/* Scalloped seal (the logo shape) centred on (cx, cy). */
export function sealPath(cx: number, cy: number, R: number, bump: number, n = 12): string {
  const pts = Array.from({ length: n }, (_, k) => {
    const a = (2 * Math.PI * k) / n - Math.PI / 2
    return [cx + R * Math.cos(a), cy + R * Math.sin(a)]
  })
  let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`
  for (let k = 1; k <= n; k++) {
    const [x, y] = pts[k % n]
    d += `A${bump} ${bump} 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`
  }
  return d + 'Z'
}

export function unionRect(rs: Rect[]): Rect | null {
  if (!rs.length) return null
  const x0 = Math.min(...rs.map((r) => r.x))
  const y0 = Math.min(...rs.map((r) => r.y))
  const x1 = Math.max(...rs.map((r) => r.x + r.w))
  const y1 = Math.max(...rs.map((r) => r.y + r.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
