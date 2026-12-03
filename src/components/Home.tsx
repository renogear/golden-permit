import { useEffect, useRef, useState } from 'react'
import { cloudPath } from '../lib/cloud'
import { Brand, PlayIcon, UploadIcon } from './ui'
import { deleteReview, platform, subscribeReviews, type ListState, type SavedItem } from '../lib/store'

const BED2 = { x: 414, y: 472, w: 150, h: 123 }

export default function Home({ onFile, onDemo, onOpenSaved, error }: { onFile: (f: File) => void; onDemo: () => void; onOpenSaved: (i: SavedItem) => void; error?: string | null }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  return (
    <div
      className="home"
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const f = e.dataTransfer.files?.[0]
        if (f) onFile(f)
      }}
    >
      <nav className="topnav">
        <Brand />
        <button className="btn btn-ghost btn-sm" onClick={() => input.current?.click()}>
          Upload plans
        </button>
      </nav>

      <section className="hero">
        <div>
          <span className="eyebrow">
            <span className="sev sev-critical" style={{ textTransform: 'none', letterSpacing: 0 }}>Redline</span>→ Gold seal, before you submit
          </span>
          <h1>
            Clear every <span className="serif">redline</span> before plan check.
          </h1>
          <p className="lede">
            Upload your plan set. The Golden Permit marks what a plan reviewer would send back, right on the sheet, with the code section, the
            measurement and the fix.
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" onClick={() => input.current?.click()}>
              <UploadIcon /> Upload a plan set
            </button>
            <button className="btn btn-ghost btn-lg" onClick={onDemo}>
              <PlayIcon /> See it catch an error
            </button>
          </div>
          <p className="hero-note">PDF plan sets, screenshots and scans · Saved reviews stay private until you share them</p>
          {error ? (
            <p className="hero-note" style={{ color: 'var(--red)' }} role="alert">
              {error}
            </p>
          ) : null}
          <input
            ref={input}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onFile(f)
              e.target.value = ''
            }}
          />
        </div>

        <div className="proof" aria-label="Example: Bedroom 2 flagged on a floor plan">
          <div className="proof-sheet">
            <img src="samples/synthetic-test-plan.jpg" alt="Floor plan with a revision cloud around Bedroom 2" />
            <svg viewBox="0 0 1224 792" preserveAspectRatio="none" aria-hidden="true">
              <path d={cloudPath(BED2, 13)} className="cloud critical draw" pathLength={1} strokeWidth={3.2} />
              <circle cx={BED2.x + 2} cy={BED2.y + 2} r={13} fill="#C2321F" />
              <text x={BED2.x + 2} y={BED2.y + 6.5} textAnchor="middle" fontSize={13} fontWeight={600} fill="#fff" fontFamily="Geist Sans">
                1
              </text>
            </svg>
          </div>
          <div className="proof-card">
            <span className="sev sev-critical">Critical</span>
            <div className="t">Bedroom 2 is smaller than a habitable room may be</div>
            <dl className="mtable">
              <dt>On the plan</dt>
              <dd className="bad">67.5 sq ft (9'-0" × 7'-6")</dd>
              <dt>Required</dt>
              <dd>70 sq ft minimum</dd>
              <dt>Code</dt>
              <dd>CRC R304.1</dd>
            </dl>
          </div>
        </div>
      </section>

      <SavedList onOpen={onOpenSaved} />

      <section className="strip">
        <div className="strip-in">
          <div>
            <span className="step-n">1</span>
            <h3>Upload the plan set</h3>
            <p>Drop in the PDF you’d submit. Every sheet is read: rooms, dimensions, ceiling heights, schedules and the title block.</p>
          </div>
          <div>
            <span className="step-n">2</span>
            <h3>See every redline on the sheet</h3>
            <p>Likely corrections are clouded where they are, ranked by severity, each with the code section and what it measured.</p>
          </div>
          <div>
            <span className="step-n">3</span>
            <h3>Seal it before you submit</h3>
            <p>Fix each item and mark it cleared. Export a report for your team or client, and submit with fewer rounds of corrections.</p>
          </div>
        </div>
      </section>

      <section className="checks">
        <h2>What it checks today</h2>
        <div className="check-grid">
          {[
            ['Room size', 'Minimum habitable area and width · CRC R304'],
            ['Ceiling height', 'Every habitable room, hall, bath and laundry · CRC R305'],
            ['Emergency escape', 'Each bedroom’s window sized from the schedule · CRC R310'],
            ['Hallways and exit door', 'Hall width and the egress door · CRC R311'],
            ['Bath fans, garage, stairs', 'Exhaust fans, garage fire separation, stair dimensions, water heater straps'],
            ['Smoke alarms', 'Bedrooms, outside sleeping areas · CRC R314'],
            ['CO alarms', 'Outside sleeping areas · CRC R315'],
            ['Submittal basics', 'Scale, schedules, title block and preparer'],
            ['City of San José', 'Form #352 and Bulletin #211 plan-set items, cited to page'],
            ['Plan set contents', 'Cover, site plan, elevations, sections, Title 24'],
            ['Your city’s comments', 'Paste a correction letter to see what it would have caught'],
            ['Resubmittals', 'Upload the revised set to see what was cleared, what’s still open and what’s new'],
            ['Second look by Claude', 'Reads the drawing for what text rules can’t see, clearly marked'],
          ].map(([t, d]) => (
            <div className="check-item" key={t}>
              <b>{t}</b>
              <span>{d}</span>
            </div>
          ))}
        </div>
      </section>

      <footer className="footer">© {new Date().getFullYear()} The Golden Permit · A pre-check for permit submittals. The building department makes the final determination.</footer>
      {over ? <div className="dropzone-overlay">Drop your plan set to start the review</div> : null}
    </div>
  )
}

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} hr ago`
  const d = Math.round(h / 24)
  return d < 30 ? `${d} day${d > 1 ? 's' : ''} ago` : new Date(t).toLocaleDateString()
}

function SavedList({ onOpen }: { onOpen: (i: SavedItem) => void }) {
  const [items, setItems] = useState<SavedItem[]>([])
  const [state, setState] = useState<ListState>('loading')
  const [names, setNames] = useState<Record<string, string>>({})
  const [me, setMe] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'team' | 'private'>('all')

  useEffect(() => subscribeReviews((list, st) => {
    setItems(list)
    setState(st)
  }), [])

  useEffect(() => {
    let live = true
    void platform().then(async (ctx) => {
      if (!ctx || !live) return
      setMe(ctx.uid)
      const ids = [...new Set(items.map((i) => i.doc.createdBy).filter((x): x is string => !!x))]
      if (!ids.length || !ctx.user) return
      const ps = await ctx.user.profiles(ids).catch(() => ({}) as Record<string, { name: string }>)
      if (live) setNames(Object.fromEntries(ids.map((id) => [id, ps[id]?.name || ''])))
    })
    return () => {
      live = false
    }
  }, [items])

  if (state === 'off') return null
  if (state === 'loading' && !items.length) return null
  if (state !== 'slow' && !items.length) return null
  const shown = items.filter((i) => filter === 'all' || i.ref.scope === filter)
  const teamCount = items.filter((i) => i.ref.scope === 'team').length

  return (
    <section className="saved" aria-label="Saved reviews">
      <div className="saved-h">
        <h2>Reviews</h2>
        {teamCount && teamCount < items.length ? (
          <div className="seg" role="tablist">
            {(['all', 'team', 'private'] as const).map((f) => (
              <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All' : f === 'team' ? 'Team' : 'Private'}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {state === 'slow' && !items.length ? <p className="note">Saved reviews can’t be reached right now.</p> : null}
      <ul className="saved-list">
        {shown.map((i) => {
          const last = i.doc.rounds[i.doc.rounds.length - 1]
          const total = i.doc.total ?? Object.keys(last?.items ?? {}).length
          const open = i.doc.open ?? last?.open ?? total
          const by = i.ref.scope === 'team' && i.doc.createdBy ? (i.doc.createdBy === me ? 'You' : names[i.doc.createdBy] || 'Someone') : null
          const canRemove = i.ref.scope === 'private' || i.doc.createdBy === me
          return (
            <li key={i.ref.path}>
              <button className="saved-open" onClick={() => onOpen(i)}>
                <span className={`pill ${open ? 'open' : 'clear'}`}>{open ? `${open} open` : 'Cleared'}</span>
                <span className="saved-main">
                  <b>{i.doc.name}</b>
                  <span>
                    {i.doc.jurisdiction}
                    {i.doc.rounds.length > 1 ? ` · Round ${i.doc.rounds.length}` : ''} · {total} item{total === 1 ? '' : 's'} found · {ago(i.doc.updatedAt)}
                    {by ? ` · ${by}` : ''}
                  </span>
                </span>
                <span className={`scope-tag ${i.ref.scope}`}>{i.ref.scope === 'team' ? 'Team' : 'Private'}</span>
              </button>
              {canRemove ? (
                confirm === i.ref.path ? (
                  <span className="saved-confirm">
                    <button className="btn btn-sm btn-ghost" onClick={() => setConfirm(null)}>
                      Keep
                    </button>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => {
                        setConfirm(null)
                        void deleteReview(i.ref)
                      }}
                    >
                      Remove
                    </button>
                  </span>
                ) : (
                  <button className="saved-x" aria-label={`Remove ${i.doc.name}`} onClick={() => setConfirm(i.ref.path)}>
                    ×
                  </button>
                )
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
