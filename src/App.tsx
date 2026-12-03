import { useState } from 'react'
import Home from './components/Home'
import ReviewView, { type Prior } from './components/Review'
import { Logo } from './components/ui'
import { analyzeSheet } from './lib/engine'
import { analyzeSet } from './lib/set'
import { loadImage, MAX_PAGES, openPdf, readPage, type Source } from './lib/pdf'
import { ocrImage } from './lib/ocr'
import type { Finding, Review, SheetResult, Status } from './lib/types'
import { createReview, fetchFile, findingKey, patchReview, roundOf, storeFile, type SavedDoc, type SavedItem, type SavedRef } from './lib/store'
import { applyJurisdiction } from './lib/city'

type Loaded = { review: Review; source: Source; saved?: { ref: SavedRef; doc: SavedDoc }; prior?: Prior; flash?: string; initialStatuses?: Record<string, Status> }

type State = { screen: 'home'; error?: string | null } | { screen: 'processing'; label: string; progress: number } | ({ screen: 'review' } & Loaded)

const MAX_BYTES = 40 * 1024 * 1024

function guessName(fileName: string) {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim()
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : 'Untitled plan'
}

const isPdf = (b: Blob, name: string) => b.type === 'application/pdf' || /\.pdf$/i.test(name)

export default function App() {
  const [state, setState] = useState<State>({ screen: 'home' })
  const progress = (label: string, p: number) => setState({ screen: 'processing', label, progress: p })

  /** Read a plan file into sheets. */
  async function analyze(file: Blob, fileName: string): Promise<{ sheets: SheetResult[]; source: Source; kind: 'pdf' | 'image' }> {
    if (file.size > MAX_BYTES) throw new Error('That file is over 40 MB. Export a smaller PDF and try again.')
    if (isPdf(file, fileName)) {
      progress('Opening the plan set…', 0.05)
      const doc = await openPdf(await file.arrayBuffer())
      const n = Math.min(doc.numPages, MAX_PAGES)
      const raw: Parameters<typeof analyzeSet>[0] = []
      for (let i = 1; i <= n; i++) {
        progress(n > 1 ? `Reading sheet ${i} of ${n}…` : 'Reading the sheet…', 0.1 + (0.85 * (i - 1)) / n)
        const { width, height, items } = await readPage(doc, i)
        raw.push({ page: i, width, height, items })
      }
      progress('Cross-checking the sheets…', 0.97)
      const sheets = analyzeSet(raw)
      progress('Marking up the sheet…', 1)
      await new Promise((r) => setTimeout(r, 300))
      return { sheets, source: { kind: 'pdf', doc }, kind: 'pdf' }
    }
    if (/^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(fileName)) {
      progress('Opening the image…', 0.05)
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
      const review: Review = { id: `r-${Date.now()}`, name: guessName(file.name), fileName: file.name, jurisdiction: 'California', createdAt: Date.now(), sheets, projectKind: 'new' }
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
          rounds: [roundOf(findings, {}, { n: 1, at: Date.now(), fileName: file.name, fileKind: kind, file: stored })],
        }
        const ref = await createReview(doc).catch(() => null)
        if (!ref) return
        setState((s) => (s.screen === 'review' && s.review.id === review.id ? { ...s, saved: { ref, doc: { ...doc, createdBy: undefined, updatedAt: Date.now(), scope: ref.scope } } } : s))
      })()
    } catch (e) {
      setState({ screen: 'home', error: e instanceof Error ? e.message : 'That file could not be read.' })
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
      setState({ screen: 'review', review, source, saved: item, prior: prevRound ? { n: prevRound.n, items: prevRound.items } : undefined })
    } catch (e) {
      setState({ screen: 'home', error: e instanceof Error ? e.message : 'That review could not be opened.' })
    }
  }

  /** A revised plan set for the review on screen: re-check it and compare with the round before. */
  async function onRevision(file: File, current: { findings: Finding[]; statuses: Record<string, Status>; juris: string; kind: Review['projectKind'] }) {
    if (state.screen !== 'review') return
    const before = state
    try {
      const { sheets, source, kind } = await analyze(file, file.name)
      const prevItems: Record<string, [string, Finding['severity']]> = {}
      for (const f of current.findings) if (!f.ai) prevItems[findingKey(f)] = [f.title, f.severity]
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
        const round = roundOf(next, statuses, { n, at: Date.now(), fileName: file.name, fileKind: kind, file: stored })
        const doc: SavedDoc = { ...saved.doc, statuses, ai: {}, jurisdiction: current.juris, projectKind: current.kind, rounds: [...saved.doc.rounds, round] }
        const total = Object.keys(round.items).length
        doc.open = round.open
        doc.total = total
        void patchReview(saved.ref, { statuses, ai: {}, jurisdiction: current.juris, projectKind: current.kind, rounds: doc.rounds, open: round.open, total })
        saved = { ref: saved.ref, doc }
      }
      setState({ screen: 'review', review, source, saved, prior: { n: prevN, items: prevItems }, flash: `Round ${n} checked against round ${prevN}`, initialStatuses: statuses })
    } catch (e) {
      setState({ ...before, flash: e instanceof Error ? e.message : 'That file could not be read.' })
    }
  }

  async function onDemo() {
    try {
      progress('Opening the demo plan…', 0.05)
      const res = await fetch('samples/synthetic-test-plan.pdf')
      const blob = await res.blob()
      const { sheets, source } = await analyze(blob, 'synthetic-test-plan.pdf')
      setState({
        screen: 'review',
        review: { id: `demo-${Date.now()}`, name: 'Single-family home (demo plan)', fileName: 'synthetic-test-plan.pdf', jurisdiction: 'City of San José, CA', createdAt: Date.now(), sheets, demo: true, projectKind: 'new' },
        source,
      })
    } catch {
      setState({ screen: 'home', error: 'The demo plan could not be opened.' })
    }
  }

  if (state.screen === 'processing') {
    return (
      <div className="processing" role="status" aria-live="polite">
        <div className="proc-card">
          <Logo size={44} />
          <h2 style={{ margin: '14px 0 4px', letterSpacing: '-0.03em', fontWeight: 600 }}>{state.label}</h2>
          <p style={{ margin: 0, color: 'var(--ink-3)' }}>Reading rooms, dimensions, schedules and the title block.</p>
          <div className="proc-bar">
            <i style={{ width: `${Math.round(state.progress * 100)}%` }} />
          </div>
        </div>
      </div>
    )
  }
  if (state.screen === 'review') {
    return (
      <ReviewView
        key={state.review.id}
        review={state.review}
        source={state.source}
        saved={state.saved}
        prior={state.prior}
        initialFlash={state.flash}
        initialStatuses={state.initialStatuses}
        onHome={() => setState({ screen: 'home' })}
        onRevision={onRevision}
        onSavedChange={(saved) => setState((s) => (s.screen === 'review' ? { ...s, saved } : s))}
      />
    )
  }
  return <Home onFile={onFile} onDemo={onDemo} onOpenSaved={onOpenSaved} error={state.error} />
}
