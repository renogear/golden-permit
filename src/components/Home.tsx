import { useEffect, useRef, useState } from 'react'
import '@fontsource/geist-mono/400.css'
import '@fontsource/geist-mono/500.css'
import '../landing.css'
import { cloudPath } from '../lib/cloud'
import { Brand } from './ui'
import { openBrief } from '../lib/brief'
import { LANDING_CHECKS, LANDING_EDITION, citeLine } from '../lib/landing'
import { cite } from '../rules'

const YEAR = new Date().getFullYear()
/* Set to a monitored address to show the "Talk to us about intake" and "Tell us your jurisdiction" links. */
const CONTACT_EMAIL = ''

/*
  The sample sheet (public/samples/Sample-Floor-Plan.pdf, a fictional project) in PDF points, 2592 x 1728,
  and the regions the engine marks on it, numbered as the demo review numbers them. Keep in step with the demo.
*/
const SHEET = { w: 2592, h: 1728 }
type Mark = { n: number; review?: boolean; x: number; y: number; w: number; h: number }
const MARKS: Mark[] = [
  { n: 1, x: 520, y: 114, w: 176, h: 120 },
  { n: 4, x: 790, y: 104, w: 236, h: 80 },
  { n: 3, x: 1662, y: 52, w: 674, h: 578 },
  { n: 2, review: true, x: 968, y: 1166, w: 110, h: 52 },
]
const READ_LINES = [
  { x: 529, y: 150, w: 158, h: 9.6 },
  { x: 529, y: 215, w: 149, h: 9.6 },
]
const FAQ: [string, string][] = [
  ['Does this replace city plan check?', 'No. The building department makes the final determination. Golden Permit finds what plan checkers commonly send back so your first submittal is cleaner and you go through fewer rounds.'],
  ['Which codes and cities?', 'You can upload a residential plan set from any U.S. state. Plan-set checks (required sheets, sheet index, schedules, scale, areas that agree) run everywhere. Code checks for one- and two-family homes and ADUs cite the California Residential Code or the Florida Building Code, Residential, in the edition your application date falls under, plus the City of San José’s plan-set checklists. In other states, code checks are listed as not checked until that state’s code is mapped. Project briefs cover all 20,079 U.S. permit offices in the Census Bureau’s permit survey: statewide code editions are verified in 28 states and the District of Columbia (Arkansas, California, Connecticut, Florida, Georgia, Idaho, Indiana, Kentucky, Louisiana, Maine, Maryland, Massachusetts, Michigan, Minnesota, Montana, New Hampshire, New Jersey, New Mexico, New York outside New York City, North Carolina, Ohio, Oregon, Rhode Island, South Carolina, Utah, Virginia, Washington and Wisconsin), and full briefs for San José, Burlington VT, Fort Worth, Dallas and McKinney. Anywhere not yet verified, the brief says so.'],
  ['What is the project brief?', 'A free one-page summary for a project before you draw: the code edition for your application date, rules worth knowing, review timing where we have it, and the zoning numbers you enter. The plan check then uses the brief’s date and setbacks. You can download it to print or share.'],
  ['What files work best?', 'PDFs exported from CAD (AutoCAD, Revit, ArchiCAD, Chief Architect), where the text can be read exactly. Scans and screenshots work too, read with OCR, if they’re sharp.'],
  ['What does it check today?', 'Room sizes, ceiling heights, bedroom escape windows sized from your schedule, hallways and the exit door, smoke and CO alarms, bathroom fans, garage separation, stairs, water heater strapping, crawlspace vent and whole-house ventilation calcs, outdated code references, areas that disagree between sheets, utilities, drainage and lot coverage on the site plan, roof drainage, the cover sheet’s scope and area data, schedules, scale, the title block and whether the set has the sheets the city asks for. Anything it couldn’t check is listed as not checked.'],
  ['Who can see my reviews?', 'Private reviews are visible only to you. When you share one with your team, everyone the app is shared with can open it, add notes and mark items.'],
]

/* A sheet lying on a table: PDF points to screen, as one affine matrix. */
function axon(scale: number, ox: number, oy: number, deg = 28, squash = 0.56) {
  const t = (deg * Math.PI) / 180
  const a = scale * Math.cos(t), b = scale * Math.sin(t) * squash, c = -scale * Math.sin(t), d = scale * Math.cos(t) * squash
  const p = (u: number, v: number, dy = 0) => `${(ox + a * u + c * v).toFixed(1)},${(oy + b * u + d * v + dy).toFixed(1)}`
  return {
    matrix: (dy = 0) => `matrix(${a.toFixed(5)} ${b.toFixed(5)} ${c.toFixed(5)} ${d.toFixed(5)} ${ox} ${oy + dy})`,
    quad: (u0: number, v0: number, u1: number, v1: number, dy = 0) => [p(u0, v0, dy), p(u1, v0, dy), p(u1, v1, dy), p(u0, v1, dy)].join(' '),
    at: (u: number, v: number, dy = 0) => p(u, v, dy).split(',').map(Number) as [number, number],
  }
}

function Clouds({ only, selected, pad = 12, step = 14, tag = 34, draw }: { only?: number[]; selected?: number; pad?: number; step?: number; tag?: number; draw?: boolean }) {
  return (
    <>
      {MARKS.filter((m) => !only || only.includes(m.n)).map((m, i) => {
        const sel = selected === m.n
        const tx = m.x + m.w + pad + tag * 0.35, ty = m.y - pad - tag * 0.1, hh = tag * 0.88
        return (
          <g key={m.n} className={m.review ? 'lp-review' : 'lp-corr'}>
            {sel ? READ_LINES.map((l) => <g key={l.y}><rect x={l.x - 2} y={l.y - 1} width={l.w + 4} height={l.h + 2} className="lp-hl" /><line x1={l.x} y1={l.y + l.h + 1.5} x2={l.x + l.w} y2={l.y + l.h + 1.5} className="lp-ul" /></g>) : null}
            <path d={cloudPath({ x: m.x - pad, y: m.y - pad, w: m.w + pad * 2, h: m.h + pad * 2 }, step * 2)} className={`lp-cloud${sel ? ' sel' : ''}${draw ? ' lp-draw' : ''}`} pathLength={1} style={draw ? { animationDelay: `${0.4 + i * 0.3}s` } : undefined} />
            <path d={`M${tx} ${ty - hh * 0.62}L${tx + tag / 2} ${ty + hh * 0.38}L${tx - tag / 2} ${ty + hh * 0.38}Z`} className={`lp-delta${sel ? ' sel' : ''}`} strokeWidth={tag * 0.07} />
            <text x={tx} y={ty + hh * 0.27} textAnchor="middle" fontSize={tag * 0.46} className={`lp-delta-n${sel ? ' sel' : ''}`}>{m.n}</text>
          </g>
        )
      })}
    </>
  )
}

function SheetStack() {
  const ax = axon(0.3, 264, 36)
  const layers = [8, 7, 6, 5, 4, 3, 2, 1]
  const [cx, cy] = ax.at(MARKS[0].x + MARKS[0].w + 12, MARKS[0].y + 40)
  return (
    <svg className="lp-stack" viewBox="0 0 1060 640" role="img" aria-label="The sample plan set on a table. Sheet A2.1 is on top, with four revision clouds where Golden Permit marked likely corrections.">
      <defs>
        <filter id="lp-soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="22" /></filter>
        <filter id="lp-contact" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="3" /></filter>
      </defs>
      <polygon points={ax.quad(0, 0, SHEET.w, SHEET.h, 74)} className="lp-shadow" filter="url(#lp-soft)" transform="translate(46 0)" />
      <polygon points={ax.quad(0, 0, SHEET.w, SHEET.h, 42)} className="lp-shadow contact" filter="url(#lp-contact)" />
      {layers.map((i) => <polygon key={i} points={ax.quad(0, 0, SHEET.w, SHEET.h, i * 5)} className={i % 2 ? 'lp-leaf' : 'lp-leaf alt'} />)}
      <g transform={ax.matrix()}>
        <rect width={SHEET.w} height={SHEET.h} fill="#fff" />
        <image href="samples/sample-a21.jpg" width={SHEET.w} height={SHEET.h} />
        <Clouds selected={1} draw />
      </g>
      <polygon points={ax.quad(0, 0, SHEET.w, SHEET.h)} className="lp-edge" />
      <path d={`M${cx} ${cy}L${cx + 56} 78H720`} className="lp-leader lp-draw" pathLength={1} style={{ animationDelay: '1.5s' }} />
      <circle cx={cx} cy={cy} r={3} className="lp-dot" />
    </svg>
  )
}

/* One piece of the sheet, flat, at the engine's coordinates. */
function Crop({ view, children, label }: { view: string; children?: React.ReactNode; label: string }) {
  return (
    <svg viewBox={view} preserveAspectRatio="xMidYMid slice" role="img" aria-label={label}>
      <image href="samples/sample-a21-calcs.jpg" x={440} y={0} width={680} height={360} />
      {children}
    </svg>
  )
}

function Exploded() {
  const U0 = 470, V0 = 40, U1 = 840, V1 = 300
  const ax = axon(1.2, 0, 0, 30, 0.52)
  const [x0, y0] = ax.at(655, 170)
  const sh = axon(1.2, 440 - x0, 150 - y0, 30, 0.52)
  const gaps = [0, 220, 440]
  const plane = (dy: number, cls: string, inner: React.ReactNode) => (
    <g key={dy} className="lp-lift" style={{ '--lp-d': `${sh.at(U0, V0, dy)[1] - sh.at(U0, V0, 0)[1]}px` } as React.CSSProperties}>
      <polygon points={sh.quad(U0, V0, U1, V1, dy)} className={`lp-plane ${cls}`} />
      <g transform={sh.matrix(dy)}><clipPath id={`lp-c${dy}`}><rect x={U0} y={V0} width={U1 - U0} height={V1 - V0} /></clipPath><g clipPath={`url(#lp-c${dy})`}>{inner}</g></g>
    </g>
  )
  const joins = [[U0, V0], [U1, V0], [U1, V1], [U0, V1], [680, 150]].map(([u, v]) => { const [ax0, ay0] = sh.at(u, v, gaps[0]); const [, ay2] = sh.at(u, v, gaps[2]); return <line key={`${u}-${v}`} x1={ax0} y1={ay0} x2={ax0} y2={ay2} className="lp-join" /> })
  const r408 = cite('crawlspace-vents', LANDING_EDITION, 'CA')
  return (
    <svg className="lp-exploded" data-scrub viewBox="0 0 900 800" role="img" aria-label="Three layers pulled apart: the drawing, the revision cloud Golden Permit adds, and the code section it cites.">
      {plane(gaps[2], 'code', (
        <g className="lp-codeplane">
          <text x={U0 + 22} y={V0 + 44} className="mono" fontSize={15}>{r408.code}</text>
          <text x={U0 + 22} y={V0 + 72} className="mono dim" fontSize={10.5}>{LANDING_EDITION} CALIFORNIA RESIDENTIAL CODE</text>
          <line x1={U0 + 22} y1={V0 + 88} x2={U1 - 22} y2={V0 + 88} />
          <text x={U0 + 22} y={V0 + 118} fontSize={12}>Under-floor ventilation.</text>
          <text x={U0 + 22} y={V0 + 140} fontSize={12}>1 sq ft of net vent area for every</text>
          <text x={U0 + 22} y={V0 + 162} fontSize={12}>150 sq ft of under-floor area.</text>
          <rect x={U0 + 22} y={V0 + 186} width={146} height={34} className="req" />
          <text x={U0 + 32} y={V0 + 208} className="mono red" fontSize={12}>1,428 ÷ 150 = 9.5 SF</text>
        </g>
      ))}
      <g className="lp-fadek">{joins}</g>
      {plane(gaps[1], 'markup', <Clouds only={[1]} selected={1} pad={7} step={5} tag={16} />)}
      {plane(gaps[0], 'sheet', <image href="samples/sample-a21-calcs.jpg" x={440} y={0} width={680} height={360} />)}
      {['Layer 1 · Drawing', 'Layer 2 · Markup', 'Layer 3 · Code'].map((t, k) => { const [lx, ly] = sh.at(U0, V1, gaps[k]); return <text key={t} x={lx - 12} y={ly + 4} textAnchor="end" className={`lp-layer lp-fadek${k === 1 ? ' red' : ''}`}>{t}</text> })}
    </svg>
  )
}

function Dim({ y, to, label, sub, cls = '' }: { y: number; to: number; label: string; sub: string; cls?: string }) {
  const x0 = 8, x1 = 8 + to * 4.9
  return (
    <g className={`lp-dim ${cls}`}>
      <line x1={x0} y1={y - 18} x2={x0} y2={y + 8} className="ext" /><line x1={x1} y1={y - 18} x2={x1} y2={y + 8} className="ext" />
      <line x1={x0 - 10} y1={y} x2={x1 + 10} y2={y} className="lp-grow" />
      <line x1={x0 - 6} y1={y + 6} x2={x0 + 6} y2={y - 6} className="tick" /><line x1={x1 - 6} y1={y + 6} x2={x1 + 6} y2={y - 6} className="tick" />
      <text x={(x0 + x1) / 2} y={y - 10} textAnchor="middle" className="val">{label}</text>
      <text x={(x0 + x1) / 2} y={y + 24} textAnchor="middle" className="sub">{sub}</text>
    </g>
  )
}

function Label({ n, children }: { n: string; children: React.ReactNode }) {
  return <div className="lp-label"><span className="lp-num">{n}</span><span className="lp-caps">{children}</span><i /></div>
}

/* Motion that explains: the three layers pull apart as you scroll to them, and clouds, dimension lines and the
   intake checklist draw when they come into view. Everything is in its final state without JS or with reduced motion. */
function useLandingMotion(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el || typeof IntersectionObserver === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.classList.add('lp-js')
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: 0.35 })
    el.querySelectorAll('[data-io]').forEach((n) => io.observe(n))
    const scrubs = [...el.querySelectorAll<SVGElement>('[data-scrub]')]
    let raf = 0
    const tick = () => {
      raf = 0
      const vh = window.innerHeight
      for (const s of scrubs) {
        const r = s.getBoundingClientRect()
        const k = Math.min(1, Math.max(0, (vh * 0.92 - r.top) / (vh * 0.6)))
        s.style.setProperty('--lp-k', k.toFixed(3))
      }
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(tick) }
    tick()
    window.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on)
    return () => { io.disconnect(); window.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf); el.classList.remove('lp-js') }
  }, [root])
}

export default function Home({ onFile, onDemo, onOpenApp, signedIn, error }: { onFile: (f: File) => void; onDemo: () => void; onOpenApp: () => void; signedIn: boolean; error?: string | null }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useLandingMotion(root)
  useEffect(() => {
    window.__gpDemo = onDemo
    window.__gpUpload = () => input.current?.click()
  })
  const upload = () => input.current?.click()
  const r408 = cite('crawlspace-vents', LANDING_EDITION, 'CA')
  const vent = cite('ventilation-rate', LANDING_EDITION, 'CA')
  const half = Math.ceil(LANDING_CHECKS.length / 2)
  const schedule = (rows: typeof LANDING_CHECKS, start: number) => (
    <div className="lp-schedule-box"><table className="lp-schedule">
      <thead><tr><th>No.</th><th>Check</th><th>Governing section</th><th>Status</th></tr></thead>
      <tbody>
        {rows.map((c, i) => { const line = citeLine(c); return (
          <tr key={c.title}><td className="mono dim">{String(start + i).padStart(2, '0')}</td><td>{c.title}<span>{c.desc}</span></td><td className="mono">{line.text || 'Plan submittal'}</td><td className="mono dim">{line.draft ? 'DRAFT' : line.text ? 'VERIFIED' : '—'}</td></tr>
        ) })}
      </tbody>
    </table></div>
  )

  return (
    <div ref={root}
      className={`home lp${over ? ' lp-over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false) }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) onFile(f) }}
    >
      <nav className="lp-nav">
        <Brand />
        <div className="lp-links"><a href="#lp-product">Product</a><a href="#lp-intake">Intake</a><a href="#lp-coverage">Coverage</a><a href="#lp-notes">Notes</a></div>
        <button className="lp-b" onClick={onOpenApp}>{signedIn ? 'Open dashboard' : 'Open the app'}</button>
      </nav>

      <section className="lp-hero">
        <h1>Catch corrections<br />before plan check.</h1>
        <div className="lp-hero-copy">
          <p className="lp-lede">Upload a residential plan set. Golden Permit clouds what’s missing and what’s likely to come back, right on the sheet. For design firms before they submit and building departments at intake, anywhere in the U.S.</p>
          <div className="lp-actions">
            <button className="lp-b lp-bp" onClick={upload}>Upload a plan set</button>
            <button className="lp-b" onClick={onDemo}>See it catch an error</button>
          </div>
          <button className="lp-text" onClick={openBrief}>Starting a project? Get a free project brief first</button>
          {error ? <p className="lp-note lp-err" role="alert">{error}</p> : null}
          <p className="lp-note">A pre-check, not a permit. The building department makes the final determination.</p>
          <input ref={input} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
        </div>
        <div className="lp-hero-art">
          <SheetStack />
          <aside className="lp-panel">
            <div><span className="mono red">△ 1  Likely correction</span><span className="mono">{r408.code}</span></div>
            <strong>Crawlspace vents are counted at their full face size</strong>
            <p className="mono"><em>Plan</em> 15 × 6"×16" = 10.0 SF gross<br /><em>Req.</em> 9.5 SF net, 1 per 150 SF</p>
          </aside>
        </div>
      </section>

      <section className="lp-doors">
        <div>
          <div className="lp-door-head"><span className="lp-caps">For design firms</span></div>
          <h3>Submit a set that’s ready.</h3>
          <p>Upload the set you’re about to submit. The likely corrections come back clouded on the sheet, each with the reason and the fix.</p>
          <ol><li>Likely corrections, clouded where they are</li><li>Calcs rechecked with your own numbers</li><li>Round two compared against round one</li></ol>
          <button className="lp-arrow" onClick={upload}>Upload a plan set <span aria-hidden="true">→</span></button>
        </div>
        <div>
          <div className="lp-door-head"><span className="lp-caps">For building departments</span><span className="mono dim">In development</span></div>
          <h3>Know a set is complete before you route it.</h3>
          <p>Counter staff, in-house or contract, see in seconds whether a submittal has what it needs, before a plan checker opens it.</p>
          <ol><li>Required sheets present</li><li>Sheet index matches the set</li><li>Energy forms present, on the current code year</li></ol>
          {CONTACT_EMAIL ? <a className="lp-arrow" href={`mailto:${CONTACT_EMAIL}?subject=Intake%20screening`}>Talk to us about intake <span aria-hidden="true">→</span></a> : <a className="lp-arrow" href="#lp-intake">See the intake screen <span aria-hidden="true">↓</span></a>}
        </div>
      </section>

      <section className="lp-sec" id="lp-product">
        <Label n="01">From the sheet to the code</Label>
        <div className="lp-head"><h2>Every mark points to a line on your sheet and a section of the code.</h2><p>Nothing is flagged without showing its work: the line it read, the cloud it drew and the section it cites, in the edition your application date falls under.</p></div>
        <div className="lp-split">
          <ol className="lp-keys">
            <li><span className="lp-num">1</span><div><b>The drawing</b>Sheet A2.1, crawlspace ventilation calc, read as text and lines.</div></li>
            <li><span className="lp-num">2</span><div><b>The markup</b>The cloud, the delta and the two lines it read, placed on the sheet.</div></li>
            <li><span className="lp-num">3</span><div><b>The code</b>{r408.code} from the {LANDING_EDITION} code{r408.status === 'draft' ? ' (section marked draft until verified against the code text)' : ''}.</div></li>
          </ol>
          <Exploded />
        </div>
      </section>

      <section className="lp-sec lp-dark">
        <Label n="02">One review, four moves</Label>
        <div className="lp-head"><h2>From the set you’d submit to the one you will.</h2><p>One sheet, followed from upload to resubmittal.</p></div>
        <div className="lp-frames" data-io>
          <figure><figcaption><span className="mono">01</span>Read</figcaption><div><Crop view="470 40 370 260" label="The crawlspace calc as text is read"><g className="lp-readbox">{[[525, 112, 95], [525, 132, 140], [527, 147, 162], [525, 177, 40], [525, 197, 120], [527, 212, 153]].map(([x, y, w]) => <rect key={y} x={x} y={y} width={w} height={13} />)}</g></Crop></div><p>Text, linework, schedules and calcs, sheet by sheet, in your browser.</p></figure>
          <figure><figcaption><span className="mono">02</span>Mark</figcaption><div><Crop view="470 40 370 260" label="A revision cloud around the vent calc"><Clouds only={[1]} selected={1} pad={7} step={5} tag={15} draw /></Crop></div><p>Each likely correction is clouded where it sits, with the section it cites.</p></figure>
          <figure><figcaption><span className="mono">03</span>Resolve</figcaption><div><Crop view="470 40 370 260" label="The same cloud, marked fixed"><path d={cloudPath({ x: 513, y: 107, w: 190, h: 134 }, 10)} className="lp-fixed" /><circle cx={716} cy={98} r={9} className="lp-fixed-dot" /><path d="M711.5 98.5l3 3 5.5-6" className="lp-fixed-tick" /></Crop></div><p>Mark each one fixed, or not an issue with a reason. Then upload round two.</p></figure>
          <figure><figcaption><span className="mono">04</span>Export</figcaption><div className="lp-exports"><ul><li>Report PDF<span>marked-up sheets, searchable</span></li><li>Bluebeam markups<span>clouds and comments</span></li><li>Issue list<span>CSV</span></li><li>Response letter<span>one reply per city comment</span></li></ul></div><p>In the format your team, client or plan checker asks for.</p></figure>
        </div>
      </section>

      <section className="lp-sec">
        <Label n="03">Measured, not guessed</Label>
        <div className="lp-measured">
          <div><h2>It checks your math, not just your notes.</h2><p>The ventilation calc on this sheet uses a superseded formula. Run with the sheet’s own numbers, the current code asks for 108 CFM, not 61. The 120 CFM fan still covers it, so the fix is one line of the calc.</p><p className="mono dim">{vent.code}<br />Equation 150.0-B</p></div>
          <div>
            <div className="lp-clip"><Crop view="776 84 280 130" label="The whole-house ventilation calc on the sample sheet, clouded"><Clouds only={[4]} pad={5} step={4} tag={11} /></Crop></div>
            <svg className="lp-dims" data-io viewBox="0 0 620 290" role="img" aria-label="Drawn to one scale: 61 CFM as calculated, 108 CFM required, 120 CFM fan shown.">
              <Dim y={52} to={61} label="61 CFM" sub="as calculated · (2,350 ÷ 100) + 5 × 7.5" cls="red" />
              <Dim y={150} to={108} label="108 CFM" sub="required · 0.03 × 2,350 + 7.5 × 5" />
              <Dim y={248} to={120} label="120 CFM" sub="fan shown · still covers it" cls="dim" />
            </svg>
          </div>
        </div>
      </section>

      <section className="lp-sec" id="lp-intake">
        <Label n="04">At the counter</Label>
        <div className="lp-head"><h2>Your completeness checklist, run in seconds.</h2><p>The same reading, pointed at the counter. It answers one question: is this set complete enough to route? No one’s judgment is replaced, and plan check still decides everything else.</p></div>
        <div className="lp-slip">
          <header><b>INTAKE SCREEN</b><span className="mono dim">Sample floor plan · 1 sheet received</span></header>
          <div>
            <ul className="lp-checks" data-io><li className="bad">Required sheets present<span className="mono">1 of 7</span></li><li className="bad">Sheet index matches the set<span className="mono">6 missing</span></li><li>Energy forms present<span className="mono">Referenced</span></li><li className="bad">Current code year<span className="mono">Cites 2016, 2022</span></li></ul>
            <table><tbody>{[['A2.1', '1st floor & electrical plan', true], ['A0.1', 'Cover sheet'], ['A1.1', 'Site plan'], ['A2.2', '2nd floor plan'], ['A3.1', 'Exterior elevations'], ['A4.1', 'Building sections'], ['S1.1', 'Foundation plan']].map(([n, t, ok]) => <tr key={String(n)} className={ok ? 'in' : ''}><td className="mono">{n}</td><td>{t}</td><td>{ok ? 'In the set' : 'Listed in the index, not in the upload'}</td></tr>)}</tbody></table>
          </div>
          <footer><span className="mono red">Not complete</span>Return to the applicant with this list before routing to plan check.</footer>
        </div>
        <p className="lp-note">Design for the intake screen, in development. The sheet list is the sample sheet’s own index.</p>
      </section>

      <section className="lp-sec" id="lp-coverage">
        <Label n="05">Check schedule</Label>
        <div className="lp-head"><h2>What it checks, and where.</h2><p>Plan-set checks run on residential sets from any state. Code checks cite your state’s residential code where we’ve mapped it. The sections shown here are from the {LANDING_EDITION} California Residential Code; draft means a section hasn’t been verified against the code text yet.</p></div>
        <div className="lp-schedules">{schedule(LANDING_CHECKS.slice(0, half), 1)}{schedule(LANDING_CHECKS.slice(half), half + 1)}</div>
        <div className="lp-outside">
          <div><span className="lp-caps">Every U.S. state</span><p>Plan-set checks run on any residential set: required sheets, sheet index, schedules, scale, title block, and areas that agree between sheets. Project briefs cover 20,079 permit offices.</p></div>
          <div><span className="lp-caps">Code checks by state</span><p>California and Florida today, each cited to its own residential code. In other states those checks are listed as not checked, never guessed, until that state’s code is mapped.</p></div>
          <div><span className="lp-caps">Commercial work</span><p>Residential only for now.</p></div>
          {CONTACT_EMAIL ? <a className="lp-b" href={`mailto:${CONTACT_EMAIL}?subject=Our%20jurisdiction`}>Tell us your state →</a> : null}
        </div>
      </section>

      <section className="lp-sec" id="lp-notes">
        <Label n="06">General notes</Label>
        <div className="lp-notes">
          <header><b>APPLY TO EVERY REVIEW</b></header>
          <ol>
            <li>Golden Permit is a pre-check, not a plan approval. The building department makes the final determination.</li>
            <li>Every item cites its code section and edition from the rule pack. Sections not yet verified against the code text are marked draft.</li>
            <li>A check that couldn’t run is listed as not checked, never counted as a pass.</li>
            <li>Uncertain findings are marked needs review. Confirm them on the sheet, or mark them not an issue with a reason.</li>
            <li>Plans are read in your browser. Saved files are encrypted before storage; private reviews are visible only to you.</li>
            <li>Anything Claude flags from the drawing is labelled, so you can confirm it.</li>
          </ol>
        </div>
      </section>

      <section className="lp-sec lp-faq">
        <Label n="07">Questions</Label>
        <div>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </section>

      <section className="lp-sec lp-close">
        <h2>Fewer rounds, on both sides of the counter.</h2>
        <div className="lp-actions"><button className="lp-b lp-bp" onClick={upload}>Upload a plan set <span aria-hidden="true">→</span></button><button className="lp-b" onClick={onDemo}>See it catch an error <span aria-hidden="true">→</span></button></div>
      </section>

      <footer className="lp-foot">© {YEAR} Golden Permit · A pre-check for permit submittals. The building department makes the final determination.</footer>
    </div>
  )
}
