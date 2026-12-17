import { useEffect, useRef, useState } from 'react'
import { cloudPath } from '../lib/cloud'
import { Brand, PlayIcon, UploadIcon } from './ui'
import { openBrief } from '../lib/brief'
import { LANDING_CHECKS, LANDING_EDITION, citeLine } from '../lib/landing'
import { cite } from '../rules'

const YEAR = new Date().getFullYear()

/* The crawlspace vent calc on samples/sample-sheet-hero.jpg */
const VENTS = { x: 47, y: 242, w: 414, h: 127 }

export default function Home({ onFile, onDemo, onOpenApp, signedIn, error }: { onFile: (f: File) => void; onDemo: () => void; onOpenApp: () => void; signedIn: boolean; error?: string | null }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  useEffect(() => {
    window.__gpDemo = onDemo
    window.__gpUpload = () => input.current?.click()
  })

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
            <span className="sev sev-critical" style={{ textTransform: 'none', letterSpacing: 0 }}>Error</span>→ Fixed, before you submit
          </span>
          <h1>
            Catch common <span className="serif">corrections</span> before plan check.
          </h1>
          <p className="lede">
            Upload your plan set. Golden Permit marks what a plan reviewer would send back, right on the sheet, with the code section, the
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
          <button className="hero-brief" onClick={openBrief}>
            Starting a project? Get a free project brief first
          </button>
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

        <div className="proof" aria-label="Example: a crawlspace vent calc flagged on a sample floor plan">
          <div className="proof-sheet">
            <img src="samples/sample-sheet-hero.jpg" alt="Part of a sample floor plan, with a cloud around the crawlspace vent calculation" />
            <svg viewBox="0 0 1224 792" preserveAspectRatio="none" aria-hidden="true">
              <path d={cloudPath(VENTS, 13)} className="cloud major draw" pathLength={1} strokeWidth={3.2} />
              <circle cx={VENTS.x - 4} cy={VENTS.y + VENTS.h / 2} r={19} fill="#D9690B" />
              <text x={VENTS.x - 4} y={VENTS.y + VENTS.h / 2 + 6.5} textAnchor="middle" fontSize={19} fontWeight={600} fill="#fff" fontFamily="Geist Sans">
                1
              </text>
            </svg>
          </div>
          <div className="proof-card">
            <span className="sev sev-major">Major</span>
            <div className="t">Crawlspace vents are counted at their full face size</div>
            <dl className="mtable">
              <dt>On the plan</dt>
              <dd className="bad">15 vents × 96 sq in = 10.0 sq ft gross</dd>
              <dt>Required</dt>
              <dd>9.5 sq ft net open area</dd>
              <dt>Code</dt>
              <dd>{cite('crawlspace-vents', LANDING_EDITION, 'CA').code}</dd>
            </dl>
          </div>
        </div>
      </section>

      <section className="strip">
        <div className="strip-in">
          <div>
            <span className="step-n">1</span>
            <h3>Upload the plan set</h3>
            <p>Drop in the PDF you’d submit. We read each sheet: rooms, window tags, alarms, notes, calcs and the title block, and list any check that couldn’t run.</p>
          </div>
          <div>
            <span className="step-n">2</span>
            <h3>See likely corrections on the sheet</h3>
            <p>Likely corrections are clouded where they are, ranked by severity, each with the code section and what it measured. Uncertain ones say needs review.</p>
          </div>
          <div>
            <span className="step-n">3</span>
            <h3>Fix it, then re-check</h3>
            <p>Mark each item fixed, or not an issue with a reason. Upload the revised set to re-check it, and export a report for your team or client.</p>
          </div>
        </div>
      </section>

      <section className="briefband">
        <div className="bb-copy">
          <span className="bb-k">Before you draw</span>
          <h2>Start every project with a free brief</h2>
          <p>
            Pick the permit office and your application date. The brief lists the code edition that applies, the local rules worth knowing and the zoning numbers the check will hold the
            site plan to. Every line links to its source, and anything not yet verified says so.
          </p>
          <button className="btn btn-primary" onClick={openBrief}>
            Make a project brief
          </button>
        </div>
        <div className="bb-card" aria-label="Example project brief">
          <span className="bb-ex">Example</span>
          <b className="bb-addr">Orlando, FL · New single-family home</b>
          <dl>
            <dt>Application</dt>
            <dd>January 5, 2027</dd>
            <dt>Residential code</dt>
            <dd>Florida Building Code, Residential, 9th Edition (2026)</dd>
            <dt>Why</dt>
            <dd>The edition in effect on the application date governs. The 9th Edition starts December 31, 2026.</dd>
          </dl>
          <span className="bb-src">Source: Florida Building Commission; Miami-Dade County notice</span>
        </div>
      </section>

      <section className="checks">
        <h2>What it checks today</h2>
        <p className="checks-note">
          Sections are from the {LANDING_EDITION} California Residential Code; each review cites the edition your application date falls under. <em className="draft-tag">draft</em> means a
          section not yet verified against the code text.
        </p>
        <div className="check-grid">
          {LANDING_CHECKS.map((c) => {
            const line = citeLine(c)
            return (
              <div className="check-item" key={c.title}>
                <b>{c.title}</b>
                <span>
                  {c.desc}
                  {line.text ? ` · ${line.text}` : ''}
                  {line.draft ? <em className="draft-tag">draft</em> : null}
                </span>
              </div>
            )
          })}
          {[
            ['City of San José', 'Form #352 and Bulletin #211 plan-set items, cited to page'],
            ['Your city’s comments', 'Paste a correction letter to see what it would have caught'],
            ['Resubmittals', 'Upload the revised set to see what it cleared, what’s still open, what’s new and what wasn’t re-checked'],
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
            <p>Know where a permit stands. Upload the revised set and see what it cleared, what’s still open, what’s new and what wasn’t re-checked.</p>
          </div>
        </div>
      </section>

      <section className="trust">
        <div>
          <b>Every finding is cited</b>
          <span>Code section, what was measured on your sheet, what’s required and the fix. City checklist items cite page and item number. Sections not yet verified against the code text are marked draft.</span>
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
            ['Does this replace city plan check?', 'No. The building department makes the final determination. Golden Permit finds what plan checkers commonly send back so your first submittal is cleaner and you go through fewer rounds.'],
            ['Which codes and cities?', 'Plan checks use the California Residential Code for one- and two-family homes and ADUs, in the edition your application date falls under, plus the City of San José’s plan-set checklists. Project briefs cover all 20,079 U.S. permit offices in the Census Bureau’s permit survey: statewide code editions are verified in 28 states and the District of Columbia (Arkansas, California, Connecticut, Florida, Georgia, Idaho, Indiana, Kentucky, Louisiana, Maine, Maryland, Massachusetts, Michigan, Minnesota, Montana, New Hampshire, New Jersey, New Mexico, New York outside New York City, North Carolina, Ohio, Oregon, Rhode Island, South Carolina, Utah, Virginia, Washington and Wisconsin), and full briefs for San José, Burlington VT, Fort Worth, Dallas and McKinney. Anywhere not yet verified, the brief says so.'],
            ['What is the project brief?', 'A free one-page summary for a project before you draw: the code edition for your application date, rules worth knowing, review timing where we have it, and the zoning numbers you enter. The plan check then uses the brief’s date and setbacks. You can download it to print or share.'],
            ['What files work best?', 'PDFs exported from CAD (AutoCAD, Revit, ArchiCAD, Chief Architect), where the text can be read exactly. Scans and screenshots work too, read with OCR, if they’re sharp.'],
            ['What does it check today?', 'Room sizes, ceiling heights, bedroom escape windows sized from your schedule, hallways and the exit door, smoke and CO alarms, bathroom fans, garage separation, stairs, water heater strapping, crawlspace vent and whole-house ventilation calcs, outdated code references, areas that disagree between sheets, utilities, drainage and lot coverage on the site plan, roof drainage, the cover sheet’s scope and area data, schedules, scale, the title block and whether the set has the sheets the city asks for. Anything it couldn’t check is listed as not checked.'],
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
          Fewer <span className="serif">rounds</span> of corrections.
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

      <footer className="footer">© {YEAR} Golden Permit · A pre-check for permit submittals. The building department makes the final determination.</footer>
      {over ? <div className="dropzone-overlay">Drop your plan set to start the review</div> : null}
    </div>
  )
}

