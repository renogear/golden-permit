import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Finding, SheetResult, Status } from '../lib/types'
import { cloudPath, sealPath } from '../lib/cloud'
import { focusView, markBox, spotsOf } from '../lib/marks'
import { renderPage, type Source } from '../lib/pdf'
import { FitIcon, MinusIcon, PlusIcon } from './ui'

type View = { z: number; tx: number; ty: number }

type Props = {
  sheet: SheetResult
  source: Source
  findings: Finding[]
  numbers: Map<string, number>
  statuses: Record<string, Status>
  activeId: string | null
  onSelect: (id: string) => void
}

const RENDER_SCALE = 2.5

export default function SheetViewer({ sheet, source, findings, numbers, statuses, activeId, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState<View>({ z: 0.5, tx: 0, ty: 0 })
  const [animating, setAnimating] = useState(false)
  const [drawing, setDrawing] = useState(true)
  const [rendered, setRendered] = useState(false)
  const drag = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean } | null>(null)
  const W = sheet.width
  const H = sheet.height

  // Render the sheet
  useEffect(() => {
    let cancelled = false
    setRendered(false)
    if (source.kind === 'pdf' && canvas.current) {
      renderPage(source.doc, sheet.page, canvas.current, RENDER_SCALE)
        .then(() => !cancelled && setRendered(true))
        .catch(() => !cancelled && setRendered(true))
    } else setRendered(true)
    setDrawing(true)
    const t = setTimeout(() => setDrawing(false), 1400)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [source, sheet.page])

  const animateTo = useCallback((v: View) => {
    setAnimating(true)
    setView(v)
    window.setTimeout(() => setAnimating(false), 480)
  }, [])

  const fit = useCallback(
    (animate = false) => {
      const el = box.current
      if (!el) return
      const cw = el.clientWidth
      const ch = el.clientHeight
      const z = Math.min((cw - 56) / W, (ch - 110) / H)
      const v = { z, tx: (cw - W * z) / 2, ty: Math.max(28, (ch - 70 - H * z) / 2) }
      if (animate) {
        animateTo(v)
      } else setView(v)
    },
    [W, H, animateTo],
  )

  const focusRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    fit()
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => (focusRef.current ? setView(focusView(focusRef.current, el.clientWidth, el.clientHeight)) : fit()))
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit, sheet.page])

  // Go to the fix: each finding's places on the sheet (spots), visited one at a time, framed close enough to read
  const active = findings.find((x) => x.id === activeId)
  const spots = useMemo(() => (active ? spotsOf(active) : []), [active])
  const [spot, setSpot] = useState(0)
  const [arrived, setArrived] = useState(0) // bumps on each arrival, to replay the ring
  useEffect(() => setSpot(0), [activeId])
  const hadActive = useRef(false)
  useEffect(() => {
    if (!activeId) {
      // No item selected (all sealed, or "0"): show the whole sheet again
      focusRef.current = null
      if (hadActive.current) fit(true)
      hadActive.current = false
      return
    }
    hadActive.current = true
    const el = box.current
    const u = spots[Math.min(spot, spots.length - 1)]?.rect
    focusRef.current = u ?? null
    if (!el || !u) return fit(true)
    animateTo(focusView(u, el.clientWidth, el.clientHeight))
    setArrived((n) => n + 1)
  }, [activeId, spot, spots, fit, animateTo])
  const step = useCallback((d: number) => spots.length > 1 && setSpot((k) => (k + d + spots.length) % spots.length), [spots.length])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowRight') { step(1); e.preventDefault() }
      else if (e.key === 'ArrowLeft') { step(-1); e.preventDefault() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step])

  // Wheel: pinch or ctrl to zoom, scroll to pan
  useEffect(() => {
    const el = box.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      setView((v) => {
        if (e.ctrlKey || e.metaKey) {
          const z = Math.min(6, Math.max(0.15, v.z * Math.exp(-e.deltaY * 0.01)))
          const k = z / v.z
          return { z, tx: mx - (mx - v.tx) * k, ty: my - (my - v.ty) * k }
        }
        return { ...v, tx: v.tx - e.deltaX, ty: v.ty - e.deltaY }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const zoomBy = (k: number) => {
    const el = box.current
    if (!el) return
    const cx = el.clientWidth / 2
    const cy = el.clientHeight / 2
    animateTo({ z: Math.min(6, Math.max(0.15, view.z * k)), tx: cx - (cx - view.tx) * k, ty: cy - (cy - view.ty) * k })
  }

  const unit = W / 1224
  const sw = (2.6 * unit) / Math.sqrt(view.z * unit)
  const br = (11 * unit) / Math.sqrt(view.z * unit)

  // A finding with marks is drawn exactly (underlines, highlighted lines); without marks it keeps its cloud
  const clouds = useMemo(
    () =>
      findings.flatMap((f) =>
        f.marks?.length ? [] : f.regions.map((r, i) => ({ key: `${f.id}-${i}`, f, d: cloudPath(r), first: i === 0, r })),
      ),
    [findings],
  )
  const anchors = useMemo(
    () => [
      ...findings.filter((f) => f.marks?.length).map((f) => ({ key: `${f.id}-m`, f, r: markBox(f.marks![0], 0), lead: true })),
      ...clouds.filter((c) => c.first).map((c) => ({ key: c.key, f: c.f, r: c.r, lead: false })),
    ],
    [findings, clouds],
  )
  const stateCls = (f: Finding) => {
    const st = statuses[f.id] ?? 'open'
    return [f.severity, st === 'fixed' && 'fixed', st === 'dismissed' && 'dismissed', activeId && activeId !== f.id && 'dim', activeId === f.id && 'active', drawing && st === 'open' && 'draw']
      .filter(Boolean)
      .join(' ')
  }

  return (
    <div
      ref={box}
      className={`viewer${drag.current?.moved ? ' dragging' : ''}`}
      onPointerDown={(e) => {
        if ((e.target as Element).closest('.vtools')) return
        drag.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false }
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const dx = e.clientX - d.x
        const dy = e.clientY - d.y
        if (!d.moved && Math.hypot(dx, dy) > 4) d.moved = true
        if (d.moved) setView((v) => ({ ...v, tx: d.tx + dx, ty: d.ty + dy }))
      }}
      onPointerUp={(e) => {
        const d = drag.current
        drag.current = null
        if (d && !d.moved) {
          const hit = (document.elementsFromPoint(e.clientX, e.clientY) as Element[]).find((el) => el instanceof SVGElement && el.dataset.fid)
          if (hit) onSelect((hit as SVGElement).dataset.fid!)
        }
      }}
      aria-label={`Sheet ${sheet.sheetNumber ?? sheet.page}`}
      role="region"
    >
      <div
        className={`stage${animating ? ' animating' : ''}`}
        style={{ width: W, height: H, transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.z})`, opacity: rendered ? 1 : 0.4 }}
      >
        {source.kind === 'pdf' ? <canvas ref={canvas} /> : <img src={source.url} alt="" draggable={false} />}
        <svg className="overlay" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          {clouds.map(({ key, f, d }) => {
            const st = statuses[f.id] ?? 'open'
            const cls = [
              'cloud',
              f.severity,
              st === 'fixed' && 'fixed',
              st === 'dismissed' && 'dismissed',
              activeId && activeId !== f.id && 'dim',
              activeId === f.id && 'active',
              drawing && st === 'open' && 'draw',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <path
                key={key}
                d={d}
                className={cls}
                strokeWidth={activeId === f.id ? sw * 1.45 : sw}
                pathLength={drawing && st === 'open' ? 1 : undefined}
                data-fid={f.id}
              />
            )
          })}
          {findings.map((f) =>
            f.marks?.map((m, i) => {
              const cls = stateCls(f)
              const on = activeId === f.id
              if (m.kind === 'text') {
                const { x, y, w, h } = m.rect
                const uy = y + h + Math.max(1, h * 0.12)
                return (
                  <g key={`${f.id}-k${i}`} className={`mark ${cls}`} data-fid={f.id}>
                    <rect className="mark-hl" x={x - 1} y={y - 1} width={w + 2} height={h + 2} rx={1} data-fid={f.id} />
                    <path className="mark-ul" d={`M${x} ${uy} L${x + w} ${uy}`} strokeWidth={on ? sw * 1.1 : sw * 0.8} pathLength={drawing ? 1 : undefined} data-fid={f.id} />
                    <title>{m.str}</title>
                  </g>
                )
              }
              const d = `M${m.x1} ${m.y1} L${m.x2} ${m.y2}`
              return (
                <g key={`${f.id}-k${i}`} className={`mark ${cls} ${m.role}`} data-fid={f.id}>
                  <path className="mark-hit" d={d} strokeWidth={sw * 6} data-fid={f.id} />
                  <path className="mark-line" d={d} strokeWidth={on ? sw * 2.6 : sw * 2} pathLength={drawing ? 1 : undefined} data-fid={f.id} />
                  <title>{m.role === 'wall' ? 'Wall' : m.role === 'dimension' ? 'Dimension line' : 'Window opening'}</title>
                </g>
              )
            }),
          )}
          {(() => {
            const used = new Map<string, number>()
            return anchors.map((c) => {
              const k = `${Math.round(c.r.x)}:${Math.round(c.r.y)}`
              const slot = used.get(k) ?? 0
              used.set(k, slot + 1)
              return { ...c, slot }
            })
          })()
            .map(({ key, f, r, slot, lead }) => {
              const st = statuses[f.id] ?? 'open'
              const n = numbers.get(f.id) ?? 0
              // exact marks: the balloon sits up and to the left of the mark, on a short leader, so it never covers what it points at
              const cx = lead ? r.x - br * 2.2 - slot * br * 2.35 : r.x + 2 + slot * br * 2.35
              const cy = lead ? r.y - br * 1.6 : r.y + 2
              const color = f.severity === 'critical' ? '#AD4338' : f.severity === 'major' ? '#B77932' : '#56605C'
              return (
                <g key={`b-${key}`} className="balloon" data-fid={f.id} opacity={st === 'dismissed' ? 0.25 : activeId && activeId !== f.id ? 0.45 : 1}>
                  {lead && <path className="leader" d={`M${cx + br * 0.7} ${cy + br * 0.7} L${r.x} ${r.y}`} stroke={color} strokeWidth={sw * 0.6} fill="none" />}
                  {st === 'fixed' ? (
                    <g className="seal-pop" key="sealed">
                      <path d={sealPath(cx, cy, br * 1.02, br * 0.33)} fill="#E9B824" stroke="#C9A227" strokeWidth={sw * 0.4} data-fid={f.id} />
                      <path
                        d={`M${cx - br * 0.42} ${cy + br * 0.02} l${br * 0.3} ${br * 0.3} l${br * 0.55} ${-br * 0.6}`}
                        fill="none"
                        stroke="#14130F"
                        strokeWidth={sw * 0.75}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  ) : (
                    <>
                      <path d={`M${cx} ${cy - br * 1.1}L${cx + br * 1.15} ${cy + br * 0.85}L${cx - br * 1.15} ${cy + br * 0.85}Z`} fill={activeId === f.id ? color : '#fff'} stroke={color} strokeWidth={sw * 0.8} strokeLinejoin="round" data-fid={f.id} />
                      <text x={cx} y={cy + br * 0.52} textAnchor="middle" fontSize={br * 0.85} fill={activeId === f.id ? '#fff' : color}>
                        {n}
                      </text>
                    </>
                  )}
                </g>
              )
            })}
          {active && spots[spot] && (() => {
            const r = spots[spot].rect, pad = Math.max(6, 10 / view.z)
            return <rect key={`ring-${arrived}`} className={`spot-ring ${active.severity}`} x={r.x - pad} y={r.y - pad} width={r.w + 2 * pad} height={r.h + 2 * pad} rx={pad} strokeWidth={3 / view.z} />
          })()}
        </svg>
      </div>

      {spots.length > 1 && (
        <div className="spotnav no-print" role="group" aria-label="Places on the sheet for this item">
          <button onClick={() => step(-1)} aria-label="Previous place (shortcut: left arrow)">‹</button>
          <span aria-live="polite">
            <b>{spot + 1}</b> of {spots.length}
            {spots[spot]?.label ? <em>{spots[spot].label.length > 28 ? spots[spot].label.slice(0, 27) + '…' : spots[spot].label}</em> : null}
          </span>
          <button onClick={() => step(1)} aria-label="Next place (shortcut: right arrow)">›</button>
        </div>
      )}

      <div className="legend no-print" aria-hidden="true">
        <span><i style={{ background: '#AD4338' }} />Critical</span>
        <span><i style={{ background: '#B77932' }} />Major</span>
        <span><i style={{ background: '#56605C' }} />Minor</span>
        <span><i style={{ background: '#E9B824' }} />Fixed</span>
      </div>

      <div className="vtools no-print">
        <button onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out"><MinusIcon /></button>
        <span className="zoom">{Math.round(view.z * 100)}%</span>
        <button onClick={() => zoomBy(1.25)} aria-label="Zoom in"><PlusIcon /></button>
        <button onClick={() => { focusRef.current = null; fit(true) }} aria-label="Fit sheet"><FitIcon /></button>
      </div>
    </div>
  )
}
