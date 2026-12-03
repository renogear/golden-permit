import { useRef, useState } from 'react'
import { cloudPath } from '../lib/cloud'
import { Brand, PlayIcon, UploadIcon } from './ui'

const BED2 = { x: 414, y: 472, w: 150, h: 123 }

export default function Home({ onFile, onDemo, onOpenApp, signedIn, error }: { onFile: (f: File) => void; onDemo: () => void; onOpenApp: () => void; signedIn: boolean; error?: string | null }) {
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
        <div className="row">
          <button className="btn btn-quiet btn-sm hide-sm" onClick={onDemo}>
            Demo
          </button>
          <button className="btn btn-primary btn-sm" onClick={onOpenApp}>
            {signedIn ? 'Open dashboard' : 'Open the app'}
          </button>
        </div>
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
            ['Smoke and CO alarms', 'Bedrooms and outside sleeping areas · CRC R314, R315'],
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

      <section className="audience">
        <h2>Built for the people who get the correction letter</h2>
        <div className="aud-grid">
          <div>
            <b>Designers and drafters</b>
            <p>Catch the comments you’d get back before the city sees the set. Send clients a report that shows the work was checked.</p>
          </div>
          <div>
            <b>Architects and engineers</b>
            <p>A second set of eyes on the basics — egress, alarms, schedules, sheet contents — so plan check is about the design, not the checklist.</p>
          </div>
          <div>
            <b>Contractors and ADU builders</b>
            <p>Know where a permit stands. Upload the revised set and see what was cleared, what’s still open and what’s new.</p>
          </div>
        </div>
      </section>

      <section className="trust">
        <div>
          <b>Every finding is cited</b>
          <span>Code section, what was measured on your sheet, what’s required and the fix. City checklist items cite page and item number.</span>
        </div>
        <div>
          <b>Your plans stay yours</b>
          <span>Plans are read in your browser. Saved files are encrypted before storage; private reviews are visible only to you.</span>
        </div>
        <div>
          <b>Honest about limits</b>
          <span>A pre-check, not a plan approval. Anything Claude flags from the drawing is labelled so you can confirm it.</span>
        </div>
      </section>

      <section className="faq">
        <h2>Questions</h2>
        {(
          [
            ['Does this replace city plan check?', 'No. The building department makes the final determination. The Golden Permit finds what plan checkers commonly send back so your first submittal is cleaner and you go through fewer rounds.'],
            ['Which codes and cities?', 'The 2025 California Residential Code for one- and two-family homes and ADUs, plus the City of San José’s plan-set checklists, cited to page and item. More cities are being added.'],
            ['What files work best?', 'PDFs exported from CAD (AutoCAD, Revit, ArchiCAD, Chief Architect), where the text can be read exactly. Scans and screenshots work too, read with OCR, if they’re sharp.'],
            ['What does it check today?', 'Room sizes, ceiling heights, bedroom escape windows sized from your schedule, hallways and the exit door, smoke and CO alarms, bathroom fans, garage separation, stairs, water heater strapping, schedules, scale, the title block and whether the set has every sheet the city asks for.'],
            ['Who can see my reviews?', 'Private reviews are visible only to you. When you share one with your team, everyone the app is shared with can open it, add notes and mark items.'],
          ] as [string, string][]
        ).map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>

      <section className="cta">
        <h2>
          Submit it <span className="serif">once</span>.
        </h2>
        <div className="hero-actions">
          <button className="btn btn-gold btn-lg" onClick={() => input.current?.click()}>
            <UploadIcon /> Check a plan set
          </button>
          <button className="btn btn-ghost btn-lg cta-ghost" onClick={onDemo}>
            <PlayIcon /> See it catch an error
          </button>
        </div>
      </section>

      <footer className="footer">© {new Date().getFullYear()} The Golden Permit · A pre-check for permit submittals. The building department makes the final determination.</footer>
      {over ? <div className="dropzone-overlay">Drop your plan set to start the review</div> : null}
    </div>
  )
}

