import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import SignIn from './components/SignIn'
import { backendOn, me, startCheckout } from './lib/backend'
import Home from './components/Home'
import type { Prior } from './components/Review'
import { priorOf } from './lib/rounds'
import { Logo } from './components/ui'
import { AssignedPage, Dashboard, ReviewsPage, SettingsPage, Shell, TeamPage, useWorkspace, type Route } from './components/Workspace'
import type { analyzeSet as AnalyzeSet } from './lib/set'
import type { Source } from './lib/pdf'
import type { Finding, Review, SheetResult, Status } from './lib/types'
import { createReview, fetchFile, findingKey, patchReview, roundOf, storeFile, type SavedDoc, type SavedItem, type SavedRef } from './lib/store'
import { applyJurisdiction } from './lib/city'
import { briefApp } from './lib/brief'
import { guessKind } from './lib/checks-extra'

// The review screen, the PDF reader and OCR load on first use, so the landing page doesn't wait for them
const ReviewView = lazy(() => import('./components/Review'))

type Loaded = { review: Review; source: Source; saved?: { ref: SavedRef; doc: SavedDoc }; prior?: Prior; flash?: string; initialStatuses?: Record<string, Status> }

type State = { screen: 'home'; error?: string | null } | { screen: 'app'; error?: string | null } | { screen: 'processing'; label: string; progress: number } | ({ screen: 'review' } & Loaded)

const MAX_BYTES = 40 * 1024 * 1024

function guessName(fileName: string) {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim()
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : 'Untitled plan'
}

const isPdf = (b: Blob, name: string) => b.type === 'application/pdf' || /\.pdf$/i.test(name)

const ROUTES: Route[] = ['dashboard', 'reviews', 'assigned', 'team', 'settings']
const routeFromHash = (): Route | null => {
  const h = location.hash.replace(/^#\/?/, '') as Route
  return ROUTES.includes(h) ? h : null
}

export default function App() {
  const ws = useWorkspace()
  const [route, setRoute] = useState<Route>(() => routeFromHash() ?? 'dashboard')
  const [state, setState] = useState<State>(() => (routeFromHash() ? { screen: 'app' } : { screen: 'home' }))
  // With the backend on, the workspace needs a signed-in person
  const [signedOut, setSignedOut] = useState(false)
  // The server refused to save a new review: the firm is out of plan checks (billing on)
  const [paywall, setPaywall] = useState(false)
  useEffect(() => { if (backendOn()) void me().then((m) => setSignedOut(!m)) }, [])
  const upload = useRef<HTMLInputElement>(null)
  const decided = useRef(!!routeFromHash())

  // Signed in with saved work: open on the dashboard. Signed out: the landing page.
  useEffect(() => {
    if (decided.current || !ws.me) return
    decided.current = true
    if (ws.me.id) setState((s) => (s.screen === 'home' ? { screen: 'app' } : s))
  }, [ws.me])

  useEffect(() => {
    const on = () => {
      const r = routeFromHash()
      if (r) {
        setRoute(r)
        setState((s) => (s.screen === 'processing' ? s : { screen: 'app' }))
      }
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  const go = (r: Route) => {
    setRoute(r)
    setState({ screen: 'app' })
    try {
      history.replaceState(null, '', `#/${r}`)
    } catch {
      /* sandboxed history */
    }
  }
  const demoSeen = (() => {
    try {
      return localStorage.getItem('gp:demo-seen') === '1'
    } catch {
      return false
    }
  })()
  const backToApp = () => (ws.me?.id ? go(route) : setState({ screen: 'home' }))
  const progress = (label: string, p: number) => setState({ screen: 'processing', label, progress: p })

  /** Read a plan file into sheets. */
  async function analyze(file: Blob, fileName: string): Promise<{ sheets: SheetResult[]; source: Source; kind: 'pdf' | 'image' }> {
    if (file.size > MAX_BYTES) throw new Error('That file is over 40 MB. Export a smaller PDF and try again.')
    if (isPdf(file, fileName)) {
      progress('Opening the plan set…', 0.05)
      const [{ openPdf, readPage, MAX_PAGES }, { analyzeSet }] = await Promise.all([import('./lib/pdf'), import('./lib/set')])
      const doc = await openPdf(await file.arrayBuffer())
      const n = Math.min(doc.numPages, MAX_PAGES)
      const raw: Parameters<typeof AnalyzeSet>[0] = []
      for (let i = 1; i <= n; i++) {
        progress(n > 1 ? `Reading sheet ${i} of ${n}…` : 'Reading the sheet…', 0.1 + (0.85 * (i - 1)) / n)
        const { width, height, items, segs } = await readPage(doc, i)
        raw.push({ page: i, width, height, items, segs })
      }
      progress('Cross-checking the sheets…', 0.97)
      const sheets = analyzeSet(raw)
      progress('Marking up the sheet…', 1)
      await new Promise((r) => setTimeout(r, 300))
      return { sheets, source: { kind: 'pdf', doc }, kind: 'pdf' }
    }
    if (/^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(fileName)) {
      progress('Opening the image…', 0.05)
      const [{ loadImage }, { ocrImage }, { analyzeSheet }] = await Promise.all([import('./lib/pdf'), import('./lib/ocr'), import('./lib/engine')])
      const img = await loadImage(file)
      progress('Reading the drawing…', 0.1)
      const ocr = await ocrImage(img.url, (p) => progress('Reading the drawing…', 0.1 + p * 0.85))
      const read = analyzeSheet(1, img.width, img.height, ocr.items, { units: 'px', roomBox: ocr.roomBox })
      // No room labels read from an image: say so rather than report a clean sheet
      const sheet = ocr.tooSmall || read.rooms.length === 0 ? { ...read, findings: [], passed: [], readable: false, tooSmall: true } : read
      return { sheets: [sheet], source: { kind: 'image', ...img }, kind: 'image' }
    }
    throw new Error('Upload a PDF, PNG or JPEG.')
  }

  const allFindings = (sheets: SheetResult[], juris: string, kind: Review['projectKind']) => {
    const d = applyJurisdiction(sheets, juris as Parameters<typeof applyJurisdiction>[1], kind)
    return [...d.setFindings, ...d.sheets.flatMap((s) => s.findings)]
  }

  async function onFile(file: File) {
    try {
      const { sheets, source, kind } = await analyze(file, file.name)
      const review: Review = { id: `r-${Date.now()}`, name: guessName(file.name), fileName: file.name, jurisdiction: briefApp()?.jurisdiction ?? ws.settings.defaultJurisdiction ?? 'California', createdAt: Date.now(), sheets, projectKind: (briefApp()?.kind as Review['projectKind'] | null) ?? ws.settings.defaultKind ?? guessKind(sheets) ?? 'new' }
      setState({ screen: 'review', review, source })
      // Save in the background: the review is usable right away
      void (async () => {
        const readable = sheets.some((s) => s.readable && !s.tooSmall)
        if (!readable) return
        const stored = await storeFile(file)
        const findings = allFindings(sheets, review.jurisdiction, review.projectKind)
        const doc: Omit<SavedDoc, 'createdBy' | 'updatedAt'> = {
          name: review.name,
          jurisdiction: review.jurisdiction,
          projectKind: review.projectKind,
          createdAt: review.createdAt,
          scope: 'private',
          statuses: {},
          comments: '',
          rounds: [roundOf(findings, {}, { n: 1, at: Date.now(), fileName: file.name, fileKind: kind, file: stored }, sheets)],
          open: findings.filter((f) => !f.ai).length,
          total: findings.filter((f) => !f.ai).length,
          counts: { critical: findings.filter((f) => f.severity === 'critical').length, major: findings.filter((f) => f.severity === 'major').length, minor: findings.filter((f) => f.severity === 'minor').length },
        }
        const ref = await createReview(doc).catch((e: { code?: string }) => {
          if (e?.code === 'payment_required') setPaywall(true)
          return null
        })
        if (!ref) return
        setState((s) => (s.screen === 'review' && s.review.id === review.id ? { ...s, saved: { ref, doc: { ...doc, createdBy: undefined, updatedAt: Date.now(), scope: ref.scope } } } : s))
      })()
    } catch (e) {
      setState({ screen: ws.me?.id ? 'app' : 'home', error: e instanceof Error ? e.message : 'That file could not be read.' })
    }
  }

  async function onOpenSaved(item: SavedItem) {
    try {
      const last = item.doc.rounds[item.doc.rounds.length - 1]
      if (!last) throw new Error('This review has no plan file.')
      progress('Opening the saved review…', 0.04)
      const blob = await fetchFile(last)
      const { sheets, source } = await analyze(blob, last.fileName)
      const prevRound = item.doc.rounds.length > 1 ? item.doc.rounds[item.doc.rounds.length - 2] : undefined
      const review: Review = {
        id: `${item.ref.id}-r${last.n}`,
        name: item.doc.name,
        fileName: last.fileName,
        jurisdiction: item.doc.jurisdiction,
        createdAt: item.doc.createdAt,
        sheets,
        projectKind: item.doc.projectKind,
      }
      setState({ screen: 'review', review, source, saved: item, prior: prevRound ? { n: prevRound.n, items: prevRound.items, sheets: prevRound.sheets } : undefined })
    } catch (e) {
      setState({ screen: ws.me?.id ? 'app' : 'home', error: e instanceof Error ? e.message : 'That review could not be opened.' })
    }
  }

  /** A revised plan set for the review on screen: re-check it and compare with the round before. */
  async function onRevision(file: File, current: { findings: Finding[]; statuses: Record<string, Status>; juris: string; kind: Review['projectKind'] }) {
    if (state.screen !== 'review') return
    const before = state
    try {
      const { sheets, source, kind } = await analyze(file, file.name)
      // what the round on screen flagged, and on which sheets, so the revision can say what it actually re-checked
      const prevPrior = priorOf(0, current.findings, before.review.sheets)
      const prevN = before.saved ? before.saved.doc.rounds.length : (before.prior?.n ?? 0) + 1
      const n = prevN + 1
      // Carry over "Not an issue" decisions; anything previously marked fixed must now prove it
      const dismissed = new Set(current.findings.filter((f) => current.statuses[f.id] === 'dismissed').map(findingKey))
      const next = allFindings(sheets, current.juris, current.kind)
      const statuses: Record<string, Status> = {}
      for (const f of next) if (dismissed.has(findingKey(f))) statuses[f.id] = 'dismissed'
      const baseId = before.saved?.ref.id ?? before.review.id.replace(/-r\d+$/, '')
      const review: Review = {
        ...before.review,
        id: `${baseId}-r${n}`,
        fileName: file.name,
        jurisdiction: current.juris,
        projectKind: current.kind,
        sheets,
        demo: undefined,
      }
      let saved = before.saved
      if (saved) {
        const stored = await storeFile(file)
        const round = roundOf(next, statuses, { n, at: Date.now(), fileName: file.name, fileKind: kind, file: stored }, sheets)
        const doc: SavedDoc = { ...saved.doc, statuses, ai: {}, jurisdiction: current.juris, projectKind: current.kind, rounds: [...saved.doc.rounds, round] }
        const total = Object.keys(round.items).length
        const sevOpen = (g: Finding['severity']) => next.filter((f) => f.severity === g && statuses[f.id] !== 'dismissed').length
        const counts = { critical: sevOpen('critical'), major: sevOpen('major'), minor: sevOpen('minor') }
        doc.open = round.open
        doc.total = total
        doc.counts = counts
        void patchReview(saved.ref, { statuses, ai: {}, jurisdiction: current.juris, projectKind: current.kind, rounds: doc.rounds, open: round.open, total, counts })
        saved = { ref: saved.ref, doc }
      }
      setState({ screen: 'review', review, source, saved, prior: { ...prevPrior, n: prevN }, flash: `Round ${n} checked against round ${prevN}`, initialStatuses: statuses })
    } catch (e) {
      setState({ ...before, flash: e instanceof Error ? e.message : 'That file could not be read.' })
    }
  }

  async function onDemo() {
    try {
      try {
        localStorage.setItem('gp:demo-seen', '1')
      } catch {
        /* storage unavailable */
      }
      progress('Opening the demo plan…', 0.05)
      const res = await fetch('samples/Sample-Floor-Plan.pdf')
      const blob = await res.blob()
      const { sheets, source } = await analyze(blob, 'Sample Floor Plan.pdf')
      setState({
        screen: 'review',
        review: { id: `demo-${Date.now()}`, name: 'Sample Floor Plan', fileName: 'Sample Floor Plan.pdf', jurisdiction: briefApp()?.jurisdiction ?? ws.settings.defaultJurisdiction ?? 'California', createdAt: Date.now(), sheets, demo: true, projectKind: (briefApp()?.kind as Review['projectKind'] | null) ?? 'new-adu' },
        source,
      })
    } catch {
      setState({ screen: ws.me?.id ? 'app' : 'home', error: 'The demo plan could not be opened.' })
    }
  }

  // brief.js hands files and the demo to the app through these
  useEffect(() => {
    window.__gpOnFile = onFile
    window.__gpDemo = onDemo
  })

  if (state.screen === 'processing') {
    return (
      <div className="processing" role="status" aria-live="polite">
        <div className="proc-card">
          <Logo size={44} />
          <h2 style={{ margin: '14px 0 4px', letterSpacing: '-0.03em', fontWeight: 600 }}>{state.label}</h2>
          <div className="proc-bar">
            <i style={{ width: `${Math.round(state.progress * 100)}%` }} />
          </div>
          <ol className="proc-steps">
            {(
              [
                ['Open the file', 0.08],
                ['Read every sheet: rooms, dimensions, schedules, title block', 0.95],
                ['Cross-check the set against the code', 0.99],
                ['Mark up each sheet', 1.01],
              ] as [string, number][]
            ).map(([t, until], i, arr) => {
              const from = i ? arr[i - 1][1] : 0
              const st = state.progress >= until ? 'done' : state.progress >= from ? 'now' : 'next'
              return (
                <li key={t} className={st}>
                  <span className="ps-dot">{st === 'done' ? '✓' : ''}</span>
                  {t}
                </li>
              )
            })}
          </ol>
          <p className="proc-note">Plans are read in your browser. Saved copies are encrypted before storage.</p>
        </div>
      </div>
    )
  }
  if (state.screen === 'review') {
    return (
      <>
      {paywall ? (
        <div className="paywall" role="alert">
          <span>This review isn’t saved: your firm has used its plan checks. You can still read it now.</span>
          <button className="btn btn-sm btn-gold" onClick={() => void startCheckout().catch(() => alert('Only a firm admin can buy plan checks. Ask your admin.'))}>
            Buy plan checks
          </button>
          <button className="btn btn-sm btn-quiet" aria-label="Dismiss" onClick={() => setPaywall(false)}>
            ×
          </button>
        </div>
      ) : null}
      <Suspense fallback={<div className="page" role="status" aria-live="polite">Opening the review…</div>}>
      <ReviewView
        key={state.review.id}
        review={state.review}
        source={state.source}
        saved={state.saved}
        prior={state.prior}
        initialFlash={state.flash}
        initialStatuses={state.initialStatuses}
        onHome={backToApp}
        firm={ws.settings}
        onRevision={onRevision}
        onSavedChange={(saved) => setState((s) => (s.screen === 'review' ? { ...s, saved } : s))}
      />
      </Suspense>
      </>
    )
  }
  const fileInput = (
    <input
      ref={upload}
      type="file"
      accept="application/pdf,image/png,image/jpeg,image/webp"
      className="sr-only"
      aria-hidden="true"
      tabIndex={-1}
      onChange={(e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (f) void onFile(f)
      }}
    />
  )
  if (state.screen === 'app' && signedOut) return <SignIn />
  if (state.screen === 'app') {
    const onUpload = () => upload.current?.click()
    return (
      <Shell route={route} go={go} ws={ws} onUpload={onUpload} onDemo={onDemo} onLanding={() => setState({ screen: 'home' })}>
        {fileInput}
        {state.error ? (
          <div className="banner" role="alert">
            {state.error}
            <button className="linkish" onClick={() => setState({ screen: 'app' })}>
              Dismiss
            </button>
          </div>
        ) : null}
        {route === 'dashboard' ? <Dashboard ws={ws} onOpen={onOpenSaved} onUpload={onUpload} onDemo={onDemo} go={go} demoSeen={demoSeen} /> : null}
        {route === 'reviews' ? <ReviewsPage ws={ws} onOpen={onOpenSaved} onUpload={onUpload} /> : null}
        {route === 'assigned' ? <AssignedPage ws={ws} onOpen={onOpenSaved} /> : null}
        {route === 'team' ? <TeamPage ws={ws} /> : null}
        {route === 'settings' ? <SettingsPage ws={ws} /> : null}
      </Shell>
    )
  }
  return <Home onFile={onFile} onDemo={onDemo} onOpenApp={() => go(ws.me?.id ? 'dashboard' : 'dashboard')} signedIn={!!ws.me?.id} error={state.error} />
}
