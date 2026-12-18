import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Finding, Note, ProjectInfo, ProjectKind, Review, Severity, SheetKind, Status } from '../lib/types'
import { analyzeSet } from '../lib/set'
import { KIND_LABEL } from '../lib/sheets'
import { cachedSegs, type Source } from '../lib/pdf'
import SheetViewer from './SheetViewer'
import { buildReport, saveFile } from '../lib/report'
import { applyJurisdiction, PROJECT_KINDS, SAN_JOSE, type Jurisdiction } from '../lib/city'
import { briefTag, openBrief } from '../lib/brief'
import { logAiDecision } from '../lib/backend'
import { responseLetterPdf, responseRows, missingResponses, type ResponseEntry } from '../lib/response'
import { compare, SAMPLE_COMMENTS } from '../lib/compare'
import { ArrowLeft, AuthorityField, PrintIcon, SealIcon, PlanIcon } from './ui'
import { findingKey, moveReview, patchReview, platform, type SavedDoc, type SavedRef, type Settings } from '../lib/store'
import { claudeReview, visionAvailable } from '../lib/vision'
import type { DocSnap } from '../lib/platform'
import { Assignee, Notes, ProjectDialog, ShortcutHelp } from './Collab'

export type { Prior } from '../lib/rounds'
import { compareRounds, type Prior } from '../lib/rounds'
import { coverage, headline } from '../lib/verdict'
import { DISMISS_REASONS, hasReason, progress, reasonNote } from '../lib/progress'
type Saved = { ref: SavedRef; doc: SavedDoc }

const SEV_LABEL: Record<Severity, string> = { critical: 'Critical', major: 'Major', minor: 'Minor' }

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* storage unavailable */
  }
}

type Props = {
  review: Review
  source: Source
  saved?: Saved
  prior?: Prior
  initialFlash?: string
  initialStatuses?: Record<string, Status>
  onHome: () => void
  onRevision: (file: File, current: { findings: Finding[]; statuses: Record<string, Status>; juris: string; kind: ProjectKind }) => void
  onSavedChange: (saved: Saved) => void
  firm?: Settings
}

const asJuris = (j: unknown): Jurisdiction => (typeof j === 'string' && j.trim() ? j : 'California')
/* Brings the card into view inside whichever panel scrolls */
/* Three panes from 1280px: the list on the left, the sheet in the middle, the selected item on the right. */
const WIDE = '(min-width: 1280px)'
function useWide() {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(WIDE); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) },
    () => window.matchMedia(WIDE).matches,
    () => false,
  )
}

function scrollCardIntoView(id: string) {
  const c = document.getElementById(`f-${id}`)
  if (!c) return
  let p = c.parentElement
  while (p && !(/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight)) p = p.parentElement
  if (!p) return
  // The tab bar and the severity heading stick to the top of the panel and cover that much of it
  const cover = (p.querySelector<HTMLElement>('.panel-tabs')?.offsetHeight ?? 0) + (c.closest('section')?.querySelector<HTMLElement>('.group-h')?.offsetHeight ?? 0)
  const r = c.getBoundingClientRect(), q = p.getBoundingClientRect()
  if (r.top < q.top + cover || r.bottom > q.bottom) p.scrollBy({ top: r.top - q.top - cover - 4, behavior: 'smooth' })
}
/* Switching tabs starts the new list at its top: just under the tab bar, keeping the summary scrolled away if it was */
function resetPanelScroll(e: { currentTarget: HTMLElement }) {
  const panel = e.currentTarget.closest<HTMLElement>('.panel')
  const head = panel?.querySelector<HTMLElement>('.panel-head')
  if (panel && head && panel.scrollTop > head.offsetHeight) panel.scrollTop = head.offsetHeight
}

export default function ReviewView({ review, source, saved, prior, initialFlash, initialStatuses, onHome, onRevision, onSavedChange, firm }: Props) {
  const [statuses, setStatuses] = useState<Record<string, Status>>(() => saved?.doc.statuses ?? initialStatuses ?? load(`gp:status:${review.id}`, {}))
  const [juris, setJuris] = useState<Jurisdiction>(() => asJuris(saved?.doc.jurisdiction ?? load(`gp:juris:${review.id}`, review.jurisdiction)))
  const [kind, setKind] = useState<ProjectKind>(() => saved?.doc.projectKind ?? load(`gp:kind:${review.id}`, review.projectKind))
  const [comments, setComments] = useState<string>(() => saved?.doc.comments ?? load(`gp:comments:${review.id}`, ''))
  const [responses, setResponses] = useState<Record<string, ResponseEntry>>(() => saved?.doc.responses ?? load(`gp:responses:${review.id}`, {}))
  const [ai, setAi] = useState<Record<string, Finding[]>>(() => saved?.doc.ai ?? {})
  const [aiState, setAiState] = useState<{ page: number; busy: boolean; error?: string } | null>(null)
  const [canAsk, setCanAsk] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [notes, setNotes] = useState<Record<string, Note[]>>(() => saved?.doc.notes ?? load(`gp:notes:${review.id}`, {}))
  const [assignees, setAssignees] = useState<Record<string, string>>(() => saved?.doc.assignees ?? {})
  const [project, setProject] = useState<ProjectInfo>(() => saved?.doc.project ?? load(`gp:project:${review.id}`, review.project ?? {}))
  const [name, setName] = useState(() => saved?.doc.name ?? load(`gp:name:${review.id}`, review.name))
  const [dialog, setDialog] = useState<'project' | 'keys' | null>(null)
  const [hideCleared, setHideCleared] = useState(false)
  const [uid, setUid] = useState<string | null>(null)
  const reviseInput = useRef<HTMLInputElement>(null)
  const lastLocal = useRef(0)
  const hydrated = useRef(false)
  const [tab, setTab] = useState<'findings' | 'passed' | 'notchecked' | 'city'>('findings')
  // Sheet types the user corrected (PDFs only: images are read in pixels by OCR)
  const [kinds, setKinds] = useState<Record<number, SheetKind>>(() => load(`gp:kinds:${review.id}`, {}))
  const [activeId, setActiveId] = useState<string | null>(null)
  // Phones and tablets: the plan can be hidden so the list gets the whole screen
  const [planMin, setPlanMin] = useState(false)
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null)
  const [menu, setMenu] = useState(false)
  const [editScope, setEditScope] = useState(false)
  const toastTimer = useRef(0)
  const [exporting, setExporting] = useState(false)

  useEffect(() => save(`gp:status:${review.id}`, statuses), [statuses, review.id])
  useEffect(() => save(`gp:juris:${review.id}`, juris), [juris, review.id])
  useEffect(() => save(`gp:kind:${review.id}`, kind), [kind, review.id])
  useEffect(() => save(`gp:kinds:${review.id}`, kinds), [kinds, review.id])
  useEffect(() => save(`gp:comments:${review.id}`, comments), [comments, review.id])
  useEffect(() => save(`gp:responses:${review.id}`, responses), [responses, review.id])
  useEffect(() => save(`gp:notes:${review.id}`, notes), [notes, review.id])
  useEffect(() => save(`gp:project:${review.id}`, project), [project, review.id])
  useEffect(() => save(`gp:name:${review.id}`, name), [name, review.id])

  const read = useMemo(
    () => (Object.keys(kinds).length && source.kind === 'pdf' ? analyzeSet(review.sheets.map((s) => ({ page: s.page, width: s.width, height: s.height, items: s.items, segs: cachedSegs(source.doc, s.page) })), kinds) : review.sheets),
    [review.sheets, kinds, source],
  )
  const withAi = useMemo(() => read.map((s) => (ai[String(s.page)]?.length ? { ...s, findings: [...s.findings, ...ai[String(s.page)]] } : s)), [read, ai])
  const derived = useMemo(() => applyJurisdiction(withAi, juris, kind), [withAi, juris, kind])
  const view: Review = useMemo(() => ({ ...review, name, project, sheets: derived.sheets, jurisdiction: juris, projectKind: kind }), [review, name, project, derived, juris, kind])

  const [page, setPage] = useState(() => [...review.sheets].sort((a, b) => b.findings.length - a.findings.length)[0]?.page ?? 1)
  const sheet = derived.sheets.find((s) => s.page === page) ?? derived.sheets[0]
  const numbers = useMemo(() => new Map(sheet.findings.filter((f) => f.regions.length).map((f, i) => [f.id, i + 1])), [sheet])
  const allFindings = useMemo(() => [...derived.setFindings, ...derived.sheets.flatMap((s) => s.findings)], [derived])

  // After the clouds draw in, fly to the most serious open item
  useEffect(() => {
    const st = statuses
    const first = sheet.findings.find((f) => f.regions.length && (st[f.id] ?? 'open') === 'open')
    if (!first) return
    const t = window.setTimeout(() => setActiveId(first.id), 1500)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet.page, review.id])

  const flash = (msg: string, undo?: () => void) => {
    setToast({ msg, undo })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), undo ? 5000 : 2600)
  }

  useEffect(() => {
    if (initialFlash) flash(initialFlash)
    void visionAvailable().then(setCanAsk)
    void platform().then((c) => setUid(c?.uid ?? null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Saved reviews: write changes (coalesced), and take in teammates' changes live
  const savedPath = saved?.ref.path
  useEffect(() => {
    if (!saved) return
    if (!hydrated.current) {
      hydrated.current = true
      return
    }
    lastLocal.current = Date.now()
    const t = window.setTimeout(() => {
      const fs = [...derived.setFindings, ...derived.sheets.flatMap((s) => s.findings)].filter((f) => !f.ai)
      const open = fs.filter((f) => (statuses[f.id] ?? 'open') === 'open').length
      const sev = (g: Severity) => fs.filter((f) => f.severity === g && (statuses[f.id] ?? 'open') === 'open').length
      const counts = { critical: sev('critical'), major: sev('major'), minor: sev('minor') }
      const body = { statuses, comments, responses, jurisdiction: juris, projectKind: kind, ai, notes, assignees, project, name, open, total: fs.length, counts }
      void patchReview(saved.ref, body)
      onSavedChange({ ref: saved.ref, doc: { ...saved.doc, ...body } })
    }, 700)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statuses, comments, responses, juris, kind, ai, notes, assignees, project, name, savedPath])

  useEffect(() => {
    if (!savedPath) return
    let unsub: (() => void) | undefined
    let stop = false
    void platform().then((ctx) => {
      if (!ctx || stop) return
      unsub = ctx.db.doc(savedPath).onSnapshot(
        (snap: DocSnap) => {
          const d = snap.data() as SavedDoc | undefined
          if (!d || Date.now() - lastLocal.current < 4000) return
          if ((snap.metadata as { hasPendingWrites?: boolean }).hasPendingWrites) return
          setStatuses((cur) => (JSON.stringify(cur) === JSON.stringify(d.statuses ?? {}) ? cur : (d.statuses ?? {})))
          setComments((cur) => (cur === (d.comments ?? '') ? cur : (d.comments ?? '')))
          setAi((cur) => (JSON.stringify(cur) === JSON.stringify(d.ai ?? {}) ? cur : (d.ai ?? {})))
          setNotes((cur) => (JSON.stringify(cur) === JSON.stringify(d.notes ?? {}) ? cur : (d.notes ?? {})))
          setAssignees((cur) => (JSON.stringify(cur) === JSON.stringify(d.assignees ?? {}) ? cur : (d.assignees ?? {})))
          setProject((cur) => (JSON.stringify(cur) === JSON.stringify(d.project ?? {}) ? cur : (d.project ?? {})))
          if (typeof d.name === 'string') setName((cur) => (cur === d.name ? cur : d.name))
        },
        () => {},
      )
    })
    return () => {
      stop = true
      unsub?.()
    }
  }, [savedPath])

  async function toggleShare() {
    if (!saved) return
    setSharing(true)
    try {
      const to = saved.ref.scope === 'team' ? 'private' : 'team'
      const doc = { ...saved.doc, statuses, comments, responses, jurisdiction: juris, projectKind: kind, ai, notes, assignees, project, name, scope: to } as SavedDoc
      const ref = await moveReview(saved.ref, doc, to)
      onSavedChange({ ref, doc })
      flash(to === 'team' ? 'Shared with everyone on this app' : 'Moved to your private reviews')
    } catch (e) {
      flash(e instanceof Error ? e.message : 'That change could not be saved.')
    } finally {
      setSharing(false)
    }
  }

  async function askClaude() {
    if (aiState?.busy) return
    setAiState({ page: sheet.page, busy: true })
    try {
      const found = await claudeReview(sheet, source, sheet.findings.filter((f) => !f.ai), juris)
      setAi((prev) => ({ ...prev, [String(sheet.page)]: found }))
      setAiState({ page: sheet.page, busy: false })
      flash(found.length ? `Claude flagged ${found.length} more item${found.length > 1 ? 's' : ''}` : 'Claude found nothing more on this sheet')
    } catch (e) {
      const code = (e as { code?: string })?.code
      if (code === 'not_granted') setCanAsk(false)
      setAiState({
        page: sheet.page,
        busy: false,
        error: code === 'rate_limited' ? 'Too many requests right now. Try again in a minute.' : code === 'not_granted' ? 'Claude wasn’t allowed to read this sheet.' : 'Claude couldn’t finish reading this sheet. Try again.',
      })
    }
  }

  async function exportLetter() {
    setExporting(true)
    try {
      const { correctionLetter } = await import('../lib/letter')
      const blob = await correctionLetter({ review: view, source, statuses, setFindings: derived.setFindings, setPassed: derived.setPassed, notChecked: notCheckedAll, checkedAgainst: derived.checkedAgainst, firm, prior, round: roundNo })
      const res = await saveFile(`Correction-list-${name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'plan'}.pdf`, blob)
      if (res === 'saved') flash('Correction list saved')
      else if (res === 'unavailable') flash('Saving files isn’t available here')
    } finally {
      setExporting(false)
    }
  }

  // Findings as markups in the plan PDF (Bluebeam, Acrobat), and as a spreadsheet list
  async function exportMarkups(kind: 'pdf' | 'csv') {
    setExporting(true)
    try {
      const m = await import('../lib/markupExport')
      const args = { source, sheets: view.sheets, setFindings: derived.setFindings, statuses }
      const base = name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'plan'
      let res: Awaited<ReturnType<typeof saveFile>>
      let count: number
      if (kind === 'pdf') {
        const out = await m.exportMarkupPdf(args)
        count = out.count
        res = await saveFile(`${base}-markups.pdf`, out.blob)
      } else {
        count = m.openCount(args)
        res = await saveFile(`${base}-issues.csv`, m.exportCsv(args))
      }
      if (res === 'saved') flash(kind === 'pdf' ? `${count} open item${count === 1 ? '' : 's'} saved as markups` : `${count} open item${count === 1 ? '' : 's'} saved as a spreadsheet`)
      else if (res === 'unavailable') flash('Saving files isn’t available here')
    } catch (e) {
      console.warn('Markup export failed', e)
      flash('Couldn’t export the markups from this file')
    } finally {
      setExporting(false)
    }
  }

  const sheetOf = (f: Finding) => (f.page ? derived.sheets.find((x) => x.page === f.page)?.sheetNumber ?? `page ${f.page}` : '')
  async function exportResponse() {
    setExporting(true)
    try {
            const rows = responseRows(matches, responses, statuses, sheetOf)
      const blob = await responseLetterPdf({ project: name, address: project.address, permitNo: project.permitNo, round: roundNo, date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), firm, rows })
      const res = await saveFile(`Response-to-comments-${name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'plan'}.pdf`, blob)
      const miss = missingResponses(rows).length
      if (res === 'saved') flash(miss ? `Response letter saved. ${miss} comment${miss === 1 ? ' still needs' : 's still need'} a response` : 'Response letter saved')
      else if (res === 'unavailable') flash('Saving files isn’t available here')
    } finally {
      setExporting(false)
    }
  }

  async function exportReport() {
    setExporting(true)
    try {
      const html = await buildReport(view, source, statuses, derived.setFindings, { notes, prior, round: roundNo, firm, setPassed: derived.setPassed, notChecked: notCheckedAll, guard: derived.guard, checkedAgainst: derived.checkedAgainst })
      const base = `Golden-Permit-report-${name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'plan'}`
      // A PDF when it renders; the HTML report otherwise
      let pdf: Blob | null = null
      try {
        const { reportPdf } = await import('../lib/pdfExport')
        pdf = await reportPdf(html, { title: `Golden Permit pre-check report: ${name || 'plan set'}` })
      } catch (e) {
        console.warn('PDF export failed', e)
      }
      const res = await saveFile(pdf ? `${base}.pdf` : `${base}.html`, pdf || html)
      if (res === 'saved') flash('Report saved')
      else if (res === 'unavailable') flash('Saving files isn’t available here')
    } finally {
      setExporting(false)
    }
  }

  const setStatus = (f: Finding, s: Status) => {
    const was = statuses[f.id] ?? 'open'
    const to: Status = was === s ? 'open' : s
    setStatuses((prev) => ({ ...prev, [f.id]: to }))
    const undo = () => setStatuses((prev) => ({ ...prev, [f.id]: was }))
    if (f.ai && to !== 'open') void logAiDecision(f.id, to === 'fixed' ? 'accepted' : 'dismissed')
    if (to === 'fixed') {
      flash(`Marked fixed: ${f.title}`, undo)
      const next = sheet.findings.find((x) => x.id !== f.id && x.regions.length && (statuses[x.id] ?? 'open') === 'open')
      window.setTimeout(() => setActiveId(next ? next.id : null), 1000)
    } else if (to === 'dismissed') flash('Marked not an issue', undo)
    else flash('Reopened', undo)
  }


  // Keyboard: J/K move through items, F fixed, N not an issue, [ ] sheets, 0 fit, ? help
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (dialog || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return
      const list = [...derived.setFindings.filter((f) => f.page === 0), ...sheet.findings].filter((f) => !hideCleared || (statuses[f.id] ?? 'open') === 'open')
      const i = list.findIndex((f) => f.id === activeId)
      const go = (f?: Finding) => {
        if (!f) return
        setTab('findings')
        setActiveId(f.id)
        window.setTimeout(() => document.getElementById(`f-${f.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30)
      }
      const k = e.key
      if (k === 'j' || k === 'ArrowDown') go(list[Math.min(list.length - 1, i + 1)] ?? list[0])
      else if (k === 'k' || k === 'ArrowUp') go(list[Math.max(0, i - 1)])
      else if ((k === 'f' || k === 'n') && i >= 0) setStatus(list[i], k === 'f' ? 'fixed' : 'dismissed')
      else if (k === '[' || k === ']') {
        const pages = derived.sheets.map((s) => s.page)
        const at = pages.indexOf(page) + (k === ']' ? 1 : -1)
        if (at >= 0 && at < pages.length) { setActiveId(null); setPage(pages[at]) }
      } else if (k === '0') setActiveId(null)
      else if (k === '?') setDialog('keys')
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const open = allFindings.filter((f) => (statuses[f.id] ?? 'open') === 'open')
  const counts = (sev: Severity) => open.filter((f) => f.severity === sev).length
  const total = allFindings.length
  const prog = progress(allFindings, statuses)
  const cleared = prog.fixed + prog.dismissed
  const unreadable = derived.sheets.every((s) => !s.readable)
  const tooSmall = derived.sheets.some((s) => s.tooSmall)
  const passedAll = useMemo(() => [...derived.setPassed, ...derived.sheets.flatMap((s) => s.passed)], [derived])
  const readSheets = derived.sheets.filter((s) => s.readable).length
  const notCheckedAll = useMemo(() => [...(derived.setNotChecked ?? []), ...derived.sheets.flatMap((s) => s.notChecked ?? [])], [derived])
  const reviewN = open.filter((f) => f.verdict === 'NEEDS_REVIEW').length
  const checksRun = passedAll.length + allFindings.filter((f) => !f.ai).length
  // never "ready" or "passed": no open items means the drafter marked them, and what couldn't be checked is counted (src/lib/verdict.ts)
  const head = headline({
    unreadable, tooSmall, total, open: open.length, notChecked: notCheckedAll.length,
    fixed: allFindings.filter((f) => statuses[f.id] === 'fixed').length, dismissed: allFindings.filter((f) => statuses[f.id] === 'dismissed').length,
  })
  const cov = coverage({ passed: passedAll.length, findings: allFindings, notChecked: notCheckedAll.length })

  const groups: Severity[] = ['critical', 'major', 'minor']
  const diff = useMemo(() => {
    if (!prior) return null
    // an earlier item is cleared only if this upload re-checked it (src/lib/rounds.ts)
    return { ...compareRounds(prior, { findings: allFindings, sheets: derived.sheets, setNotChecked: derived.setNotChecked }), n: prior.n }
  }, [prior, allFindings, derived])
  const roundTag = (f: Finding): 'new' | 'still' | undefined => (!diff || f.ai ? undefined : prior!.items[findingKey(f)] ? 'still' : 'new')
  const roundNo = saved ? saved.doc.rounds.length : prior ? prior.n + 1 : 1
  const matches = useMemo(() => (comments.trim() ? compare(comments, allFindings) : []), [comments, allFindings])
  const caught = matches.filter((m) => m.findings.length).length

  const wide = useWide()
  const inspected = activeId ? allFindings.find((f) => f.id === activeId) : undefined
  const cardFor = (f: Finding, inspect: boolean) => (
    <FindingCard
      key={f.id}
      f={f}
      n={numbers.get(f.id) ?? 0}
      status={statuses[f.id] ?? 'open'}
      active={inspect || activeId === f.id}
      current={wide && !inspect && activeId === f.id}
      inspect={inspect}
      onToggle={() => {
        const was = activeId === f.id
        setActiveId(was ? null : f.id)
        if (!was && f.regions.length) setPlanMin(false)
        if (!was && !inspect) window.setTimeout(() => scrollCardIntoView(f.id), 60)
      }}
      onStatus={(s) => setStatus(f, s)}
      round={roundTag(f)}
      notes={notes[findingKey(f)] ?? []}
      onAddNote={(text) => setNotes((prev) => ({ ...prev, [findingKey(f)]: [...(prev[findingKey(f)] ?? []), { text, at: Date.now(), by: uid ?? undefined }] }))}
      assignee={assignees[findingKey(f)]}
      onAssign={saved ? (id) => setAssignees((prev) => { const n = { ...prev }; if (id) n[findingKey(f)] = id; else delete n[findingKey(f)]; return n }) : undefined}
    />
  )
  const card = (f: Finding) => cardFor(f, false)

  return (
    <div className="review">
      <header className="rbar no-print">
        <button className="btn btn-quiet crumb" onClick={onHome} aria-label="Back to reviews">
          <ArrowLeft />
          <span className="hide-sm">{review.demo ? 'Home' : 'Reviews'}</span>
        </button>
        <span className="sep" />
        <span className="sheet-tag">{sheet.sheetNumber ?? `P${sheet.page}`}</span>
        <div className="rtitle">
          <h1>
            <button className="title-btn" onClick={() => setDialog('project')} title="Edit project details">
              {name}
            </button>
          </h1>
          <div className="meta">
            {project.address ? <span>{project.address} ·</span> : null}
            <span>{((j) => (sheet.sheetTitle ? `${j} · ${sheet.sheetTitle}` : j))(juris === 'California' ? 'No permit office chosen' : juris)}</span>
            {source.kind === 'pdf' && sheet.kind ? (
              <label className="kind-pick" title="What this sheet is. Correct it if we got it wrong: checks follow the sheet type.">
                <span className="sr-only">Sheet type</span>
                <select value={sheet.kind} onChange={(e) => setKinds((k) => ({ ...k, [sheet.page]: e.target.value as SheetKind }))}>
                  {(Object.keys(KIND_LABEL) as SheetKind[]).map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {review.demo ? <span className="chip">Demo plan</span> : null}
          </div>
        </div>
        <div className="spacer" />
        {derived.sheets.length > 1 ? (
          <select
            className="sheet-select show-md"
            value={page}
            onChange={(e) => {
              setActiveId(null)
              setPage(Number(e.target.value))
            }}
            aria-label="Sheet"
          >
            {derived.sheets.map((s) => (
              <option key={s.page} value={s.page}>
                {s.sheetNumber ? `${s.sheetNumber} · ` : `Page ${s.page} · `}
                {s.findings.length} item{s.findings.length === 1 ? '' : 's'}
              </option>
            ))}
          </select>
        ) : null}
        {saved ? (
          <button
            className="savechip hide-sm"
            onClick={toggleShare}
            disabled={sharing}
            title={saved.ref.scope === 'team' ? 'Everyone this app is shared with can open this review. Click to make it private.' : 'Only you can see this review. Click to share it with your team.'}
          >
            <i className={saved.ref.scope} />
            {sharing ? 'Saving…' : saved.ref.scope === 'team' ? 'Shared with team' : 'Private · Share'}
            {roundNo > 1 ? <span className="muted"> · Round {roundNo}</span> : null}
          </button>
        ) : review.demo ? (
          <span className="chip hide-sm hide-md">Demo · not saved</span>
        ) : null}
        <input
          ref={reviseInput}
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) onRevision(f, { findings: allFindings, statuses, juris, kind })
          }}
        />
        <button className="btn btn-ghost btn-sm revise-btn" onClick={() => reviseInput.current?.click()} title="Upload the corrected plan set and see what was cleared">
          <span className="hide-sm">Upload revised set</span>
          <span className="show-sm">Revise</span>
        </button>
        <button className="btn btn-primary btn-sm" onClick={exportReport} disabled={exporting}>
          <PrintIcon />
          <span className="hide-sm">{exporting ? 'Preparing…' : 'Export report'}</span>
        </button>
        <div className="more">
          <button className="btn btn-quiet btn-sm" aria-label="More" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            ⋯
          </button>
          {menu ? (
            <>
              <div className="menu-scrim" onClick={() => setMenu(false)} />
              <div className="menu" role="menu">
                <button role="menuitem" onClick={() => (setMenu(false), void exportLetter())}>
                  Export correction list (PDF)
                </button>
                <button role="menuitem" onClick={() => (setMenu(false), void exportMarkups('pdf'))} title="Your plan PDF with each open item as a markup. Opens in Bluebeam Revu and Acrobat.">
                  Export markups for Bluebeam (PDF)
                </button>
                <button role="menuitem" onClick={() => (setMenu(false), void exportMarkups('csv'))}>
                  Export issue list (CSV)
                </button>
                <button role="menuitem" onClick={() => (setMenu(false), setDialog('project'))}>
                  Project details
                </button>
                <button role="menuitem" onClick={() => (setMenu(false), setEditScope(true))}>
                  Change authority or project type
                </button>
                {saved ? (
                  <button role="menuitem" onClick={() => (setMenu(false), void toggleShare())}>
                    {saved.ref.scope === 'team' ? 'Make private' : 'Share with team'}
                  </button>
                ) : null}
                <button role="menuitem" onClick={() => (setMenu(false), reviseInput.current?.click())}>
                  Upload revised set
                </button>
                <button role="menuitem" onClick={() => (setMenu(false), setDialog('keys'))}>
                  Keyboard shortcuts <kbd>?</kbd>
                </button>
              </div>
            </>
          ) : null}
        </div>
      </header>

      <div className={`rmain no-print${derived.sheets.length > 1 ? ' has-rail' : ''}${planMin ? ' plan-min' : ''}${wide ? ' three' : ''}`}>
        {derived.sheets.length > 1 ? (
          <nav className="rail" aria-label="Sheets">
            <div className="rail-h">Sheets</div>
            {derived.sheets.map((s) => {
              const openHere = s.findings.filter((f) => (statuses[f.id] ?? 'open') === 'open').length
              return (
                <button
                  key={s.page}
                  className={s.page === page ? 'on' : ''}
                  aria-current={s.page === page}
                  onClick={() => {
                    setActiveId(null)
                    setPage(s.page)
                  }}
                >
                  <b>{s.sheetNumber ?? `P${s.page}`}</b>
                  <span>{s.kind ? KIND_LABEL[s.kind] : s.sheetTitle ?? (s.readable ? 'Sheet' : 'Unreadable')}</span>
                  {openHere ? <i className={s.findings.some((f) => f.severity === 'critical' && (statuses[f.id] ?? 'open') === 'open') ? 'crit' : ''}>{openHere}</i> : <i className="ok">✓</i>}
                </button>
              )
            })}
          </nav>
        ) : null}
        <SheetViewer
          sheet={sheet}
          source={source}
          findings={sheet.readable ? sheet.findings.filter((f) => f.regions.length) : []}
          numbers={numbers}
          statuses={statuses}
          activeId={activeId}
          onSelect={(id) => {
            setTab('findings')
            setActiveId(id === activeId ? null : id)
          }}
        />

        <aside className="panel" aria-label="Review">
          <div className="panel-head">
            <h2 className="verdict-h">{head.title}</h2>
            {head.detail ? <p className="verdict-detail">{head.detail}</p> : null}
            {!editScope ? (
              <p className="scope-line">
                {window.__gpAuthLabel?.(juris) ?? (juris === 'California' ? 'California code' : juris)} · {PROJECT_KINDS.find((k) => k.id === kind)?.label}
                {briefTag()}
                {!unreadable ? ` · ${checksRun} checks on ${readSheets} sheet${readSheets === 1 ? '' : 's'}` : ''}
                <button className="linkish" onClick={() => setEditScope(true)}>
                  Change
                </button>
                <button className="linkish" style={{ marginLeft: 14 }} onClick={openBrief}>
                  {briefTag() ? 'Edit project brief' : 'Add a project brief'}
                </button>
              </p>
            ) : null}
            <div className="scope" hidden={!editScope}>
              <label>
                <span className="sr-only">Permitting authority</span>
                <AuthorityField value={juris} onPick={setJuris} />
              </label>
              <label>
                <span className="sr-only">Project type</span>
                <select value={kind} onChange={(e) => setKind(e.target.value as ProjectKind)}>
                  {PROJECT_KINDS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </label>
              <button className="linkish" style={{ alignSelf: 'center' }} onClick={() => setEditScope(false)}>
                Done
              </button>
            </div>
            {derived.guard ? (
              <p className="guard-note" role="note">
                <b>{derived.guard.message}.</b> {derived.guard.reason}. Only plan-completeness checks ran (scale, title block, schedules, rooms read); every code check is listed under Not checked.
              </p>
            ) : null}
            {unreadable ? null : (
              <>
                <div className="sevcounts four">
                  {groups.map((g) => (
                    <div key={g} className={`sevcount ${g}`}>
                      <b>{counts(g)}</b>
                      <span>{SEV_LABEL[g]}</span>
                    </div>
                  ))}
                  <button className={`sevcount notchecked${notCheckedAll.length ? ' has' : ''}`} onClick={() => setTab('notchecked')} title="Checks that couldn’t run, and why">
                    <b>{notCheckedAll.length}</b>
                    <span>Not checked</span>
                  </button>
                </div>
                {cov.total ? (
                  <div className="coverage">
                    <div className="coverage-bar" role="img" aria-label={`Coverage: ${cov.passed} passed, ${cov.flagged} likely flagged, ${cov.review} need review, ${cov.notChecked} not checked`}>
                      {(['passed', 'flagged', 'review', 'notChecked'] as const).map((k) => (cov[k] ? <i key={k} className={`cv-${k}`} style={{ flexGrow: cov[k] }} /> : null))}
                    </div>
                    <p className="coverage-key" aria-hidden="true">
                      <span className="cv-passed">{cov.passed} passed</span>
                      <span className="cv-flagged">{cov.flagged} likely flagged</span>
                      {cov.review ? <span className="cv-review">{cov.review} need review</span> : null}
                      <span className="cv-notChecked">{cov.notChecked} not checked</span>
                    </p>
                  </div>
                ) : null}
                {reviewN ? <p className="review-line">{reviewN} of the open items need{reviewN === 1 ? 's' : ''} a look: found but uncertain (estimated, or read with low confidence).</p> : null}
                {total ? (
                  <div className="cleared">
                    <div className="cleared-row">
                      <span>Your marks</span>
                      <b>
                        {prog.fixed} fixed · {prog.dismissed} not an issue · {prog.open} open
                      </b>
                    </div>
                    <div className="cleared-bar split" role="img" aria-label={`${prog.fixed} marked fixed, ${prog.dismissed} marked not an issue, ${prog.open} open, of ${prog.total}`}>
                      <i className="pg-fixed" style={{ width: `${(prog.fixed / total) * 100}%` }} />
                      <i className="pg-dismissed" style={{ width: `${(prog.dismissed / total) * 100}%` }} />
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>

          <div className="panel-tabs">
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={tab === 'findings'} onClick={(e) => (setTab('findings'), resetPanelScroll(e))}>
                To fix <span className="tab-n">{open.length}</span>
              </button>
              <button role="tab" aria-selected={tab === 'passed'} onClick={(e) => (setTab('passed'), resetPanelScroll(e))}>
                Passed <span className="tab-n">{passedAll.length}</span>
              </button>
              <button role="tab" aria-selected={tab === 'notchecked'} onClick={(e) => (setTab('notchecked'), resetPanelScroll(e))}>
                Not checked <span className={`tab-n${notCheckedAll.length ? ' warn' : ''}`}>{notCheckedAll.length}</span>
              </button>
              <button role="tab" aria-selected={tab === 'city'} onClick={(e) => (setTab('city'), resetPanelScroll(e))}>
                City<span className="hide-xs"> comments</span>
                {matches.length ? (
                  <span className="tab-badge">
                    {caught}/{matches.length}
                  </span>
                ) : null}
              </button>
            </div>
            <button className="plan-toggle" onClick={() => setPlanMin((m) => !m)} aria-label={planMin ? 'Show plan' : 'Hide plan'} title={planMin ? 'Show the plan above the list' : 'Hide the plan to read the list full screen'}>
              <PlanIcon />
              <span className="hide-xs" aria-hidden="true">{planMin ? 'Show plan' : 'Hide plan'}</span>
            </button>
          </div>

          <div className="panel-body">
            {tab === 'findings' ? (
              <>
                {cleared ? (
                  <div className="listbar">
                    <label>
                      <input type="checkbox" checked={hideCleared} onChange={(e) => setHideCleared(e.target.checked)} /> Hide marked items
                    </label>
                  </div>
                ) : null}
                {diff ? (
                  <div className="rounds">
                    <div className="rounds-h">
                      Round {roundNo} vs round {diff.n}
                    </div>
                    <div className="rounds-n">
                      <span className="r-cleared">
                        <b>{diff.cleared.length}</b> cleared
                      </span>
                      <span className="r-still">
                        <b>{diff.still.length}</b> still flagged
                      </span>
                      <span className="r-new">
                        <b>{diff.fresh.length}</b> new
                      </span>
                      {diff.notRechecked.length ? (
                        <span className="r-unchecked">
                          <b>{diff.notRechecked.length}</b> not re-checked
                        </span>
                      ) : null}
                    </div>
                    {diff.missingSheets.length ? (
                      <p className="rounds-warn" role="status">
                        This upload doesn’t include {diff.missingSheets.join(', ')} from round {diff.n}. Items on {diff.missingSheets.length > 1 ? 'those sheets' : 'that sheet'} and plan-set items weren’t re-checked. Upload the full set to check them.
                      </p>
                    ) : null}
                    {diff.notRechecked.length ? (
                      <details open={!diff.cleared.length}>
                        <summary>Not re-checked ({diff.notRechecked.length}): still open until a full set is checked</summary>
                        <ul>
                          {diff.notRechecked.map((x) => (
                            <li key={x.key}>
                              <span className="r-q" aria-hidden="true">?</span>
                              <span>
                                {x.title}
                                <small>{x.reason}</small>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                    {diff.cleared.length ? (
                      <details>
                        <summary>What the revision cleared ({diff.cleared.length})</summary>
                        <ul>
                          {diff.cleared.map((x) => (
                            <li key={x.key}>
                              <SealIconInline /> {x.title}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </div>
                ) : null}
                {unreadable ? (
                  <div className="empty">
                    <b>{tooSmall ? 'No room labels or dimensions could be read. The image is probably too low-resolution, or it isn’t a floor plan.' : 'We couldn’t read text from this sheet.'}</b>
                    <p>
                      {tooSmall
                        ? 'Upload a sharper image (a full-screen screenshot or a scan at 200 dpi or more), or the PDF exported from CAD.'
                        : 'Upload the PDF exported from your CAD software, or a sharper image.'}
                    </p>
                  </div>
                ) : null}

                {derived.setFindings.length ? (
                  <section>
                    <div className="group-h">
                      <span>Plan set</span>
                      <span>{derived.setFindings.length}</span>
                    </div>
                    {derived.setFindings.map(card)}
                  </section>
                ) : null}

                {groups.map((g) => {
                  const list = sheet.findings.filter((f) => f.severity === g && (!hideCleared || (statuses[f.id] ?? 'open') === 'open'))
                  if (!list.length) return null
                  return (
                    <section key={g}>
                      <div className="group-h">
                        <span className={`sev sev-${g}`}>{SEV_LABEL[g]}</span>
                        <span>{list.length}</span>
                      </div>
                      {list.map(card)}
                    </section>
                  )
                })}

                {sheet.readable && sheet.findings.length === 0 ? (
                  <div className="empty">
                    <b>Nothing on this sheet that reviewers commonly send back.</b>
                  </div>
                ) : null}

                {derived.setNote && !unreadable ? <p className="note">{derived.setNote}</p> : null}

                {canAsk && !unreadable ? (
                  <div className="ask">
                    <div>
                      <b>Second look by Claude</b>
                      <span>
                        {ai[String(sheet.page)]
                          ? `Read this sheet: ${ai[String(sheet.page)].length} item${ai[String(sheet.page)].length === 1 ? '' : 's'} added, marked “Claude’s read”. Check them before relying on them.`
                          : 'Reads the drawing itself for what text rules can’t see: door swings, stairs, missing symbols, notes that contradict the dimensions.'}
                      </span>
                      {aiState?.error && aiState.page === sheet.page ? <span className="ask-err">{aiState.error}</span> : null}
                    </div>
                    <button className="btn btn-sm btn-dark" onClick={askClaude} disabled={!!aiState?.busy}>
                      {aiState?.busy ? 'Reading the sheet…' : ai[String(sheet.page)] ? 'Read again' : 'Ask Claude'}
                    </button>
                  </div>
                ) : null}

                <p className="footnote">
                  {derived.checkedAgainst}
                  {!derived.guard && juris === SAN_JOSE ? ' and the City of San José’s plan-set instructions' : ''}. Lists items a plan reviewer is likely to flag
                  and items we could not check. It doesn’t say the plans comply; the building department makes the final determination.
                </p>
              </>
            ) : tab === 'notchecked' ? (
              <div className="passed-tab">
                <p className="city-intro">Checks that couldn’t run on this upload, and why. A reviewer can still flag these, so confirm them yourself.</p>
                {notCheckedAll.length ? (
                  <ul className="passed-list nc-list">
                    {notCheckedAll.map((n) => (
                      <li key={`${n.page}-${n.id}`}>
                        <span className="pl-seal nc-dot" aria-hidden="true">?</span>
                        <span className="pl-main">
                          <b>{n.title}</b>
                          <span>
                            {n.reason}
                            {n.page ? ` · ${derived.sheets.find((x) => x.page === n.page)?.sheetNumber ?? `page ${n.page}`}` : ''}
                          </span>
                        </span>
                        <span className="pl-code">{n.code}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty-line">Every check ran.</p>
                )}
              </div>
            ) : tab === 'passed' ? (
              <div className="passed-tab">
                <p className="city-intro">What Golden Permit checked and found in order, across all {readSheets} readable sheet{readSheets === 1 ? '' : 's'}.</p>
                {passedAll.length ? (
                  <ul className="passed-list">
                    {passedAll.map((p) => (
                      <li key={`${p.page}-${p.id}`}>
                        <span className="pl-seal">
                          <SealIcon />
                        </span>
                        <span className="pl-main">
                          <b>{p.title}</b>
                          <span>
                            {p.detail}
                            {p.sheets?.length ? ` · ${p.sheets.join(', ')}` : p.page ? ` · ${derived.sheets.find((x) => x.page === p.page)?.sheetNumber ?? `page ${p.page}`}` : ''}
                            {p.confidence != null && p.confidence < 0.7 ? ' · estimated' : ''}
                          </span>
                        </span>
                        <span className="pl-code">{p.code}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty-line">No checks passed yet.</p>
                )}
              </div>
            ) : (
              <div className="city">
                <p className="city-intro">
                  Paste the comments from a city correction letter for this plan. Each comment is matched to what Golden Permit found, so you can see what it
                  would have caught before submittal.
                </p>
                <textarea
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  rows={6}
                  placeholder={'1. Show smoke alarm locations in each bedroom.\n2. Provide the designer’s signature on each sheet.'}
                  aria-label="City correction comments"
                />
                <div className="factions">
                  {!comments.trim() ? (
                    <button className="btn btn-sm btn-ghost" onClick={() => setComments(SAMPLE_COMMENTS)}>
                      Try sample comments
                    </button>
                  ) : (
                    <button className="btn btn-sm btn-ghost" onClick={() => setComments('')}>
                      Clear
                    </button>
                  )}
                </div>
                {comments === SAMPLE_COMMENTS ? <p className="note" style={{ margin: '8px 0 0', padding: 0 }}>Sample comments, written for this demo plan.</p> : null}
                {matches.length ? (
                  <>
                    <div className="caught">
                      <span>
                        <b>
                          {caught} of {matches.length}
                        </b>{' '}
                        city comments caught before submittal
                      </span>
                      <div className="cleared-bar">
                        <i style={{ width: `${(caught / matches.length) * 100}%` }} />
                      </div>
                    </div>
                    {(() => {
                      const rows = responseRows(matches, responses, statuses, sheetOf)
                      const miss = missingResponses(rows).length
                      return (
                        <div className="respond-bar">
                          <div>
                            <b>Response letter</b>
                            <span>{miss ? `${rows.length - miss} of ${rows.length} comments answered. Write a response under each one.` : `All ${rows.length} comments answered.`}</span>
                          </div>
                          <button className="btn btn-sm btn-dark" onClick={() => void exportResponse()} disabled={exporting}>
                            Export response letter
                          </button>
                        </div>
                      )
                    })()}
                    <ol className="matches">
                      {matches.map((m, i) => (
                        <li key={i} className={m.findings.length ? 'hit' : 'miss'}>
                          <span className="mark">{m.findings.length ? <SealIcon /> : '–'}</span>
                          <div>
                            <div className="c">{m.comment}</div>
                            {m.findings.length ? (
                              <div className="by">
                                Caught by{' '}
                                {m.findings.slice(0, 3).map((f, k) => (
                                  <button
                                    key={f.id}
                                    className="linkish"
                                    onClick={() => {
                                      setTab('findings')
                                      if (f.page && f.page !== page) setPage(f.page)
                                      setActiveId(f.id)
                                    }}
                                  >
                                    {k ? ', ' : ''}
                                    {f.title}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <div className="by">
                                Not caught. {m.topics.length ? 'This topic isn’t checked on these sheets yet.' : 'Outside what Golden Permit checks today.'}
                              </div>
                            )}
                            {(() => {
                              const row = responseRows([m], responses, statuses, sheetOf)[0]
                              const set = (patch: ResponseEntry) => setResponses((r) => ({ ...r, [m.comment]: { text: row.response, sheets: row.sheets, ...r[m.comment], ...patch } }))
                              return (
                                <div className="respond">
                                  <label>
                                    <span className="sr-only">Response to comment {i + 1}</span>
                                    <textarea rows={2} value={row.response} placeholder="Your response: what changed, and where" onChange={(e) => set({ text: e.target.value })} />
                                  </label>
                                  <label className="respond-sheets">
                                    <span>Sheets</span>
                                    <input value={row.sheets} placeholder={row.suggestedSheets || 'A2.1'} onChange={(e) => set({ sheets: e.target.value })} />
                                  </label>
                                </div>
                              )
                            })()}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : null}
              </div>
            )}
          </div>
          <div className="keys-hint no-print" aria-hidden="true">
            <span><kbd>J</kbd><kbd>K</kbd>next, previous</span>
            <span><kbd>F</kbd>fixed</span>
            <span><kbd>N</kbd>not an issue</span>
            <button className="linkish" tabIndex={-1} onClick={() => setDialog('keys')}>All shortcuts</button>
          </div>
        </aside>
        {wide ? (
          <aside className="inspector" aria-label="Selected item">
            {inspected ? cardFor(inspected, true) : (
              <div className="inspector-empty">
                <b>No item selected</b>
                <p>Pick an item from the list, or click a cloud on the sheet, to see what was read, what the code asks for and how to fix it.</p>
              </div>
            )}
          </aside>
        ) : null}
      </div>

      {dialog === 'project' ? (
        <ProjectDialog
          name={name}
          info={project}
          onClose={() => setDialog(null)}
          onSave={(n, info) => {
            setName(n)
            setProject(info)
            setDialog(null)
            flash('Project details saved')
          }}
        />
      ) : null}
      {dialog === 'keys' ? <ShortcutHelp onClose={() => setDialog(null)} /> : null}
      {toast ? (
        <div className="toast no-print" role="status">
          <span style={{ width: 20, height: 20, display: 'inline-flex' }}>
            <SealIcon />
          </span>
          {toast.msg}
          {toast.undo ? (
            <button
              className="toast-undo"
              onClick={() => {
                toast.undo!()
                setToast(null)
              }}
            >
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function SealIconInline() {
  return (
    <span style={{ width: 18, height: 18, display: 'inline-flex' }}>
      <SealIcon />
    </span>
  )
}

function FindingCard({
  f,
  n,
  status,
  active,
  current,
  inspect,
  onToggle,
  onStatus,
  round,
  notes,
  onAddNote,
  assignee,
  onAssign,
}: {
  notes: Note[]
  onAddNote: (text: string) => void
  assignee?: string
  onAssign?: (id: string | undefined) => void
  f: Finding
  n: number
  status: Status
  active: boolean
  current?: boolean
  inspect?: boolean
  onToggle: () => void
  onStatus: (s: Status) => void
  round?: 'new' | 'still'
}) {
  return (
    <div
      className={`fcard${current ? ' current' : ''}${inspect ? ' inspected' : ''} ${f.severity}${active ? ' active' : ''}${status === 'fixed' ? ' is-fixed' : ''}${status === 'dismissed' ? ' is-dismissed' : ''}`}
      id={inspect ? undefined : `f-${f.id}`}
    >
      <button className="frow" onClick={onToggle} aria-expanded={inspect || current ? undefined : active} aria-current={current ? 'true' : undefined}>
        {status === 'fixed' ? (
          <span style={{ width: 26, height: 26, display: 'inline-flex', flex: 'none' }}>
            <SealIcon />
          </span>
        ) : (
          <span className={`fnum ${f.severity}`}>{f.regions.length ? n : '•'}</span>
        )}
        <span style={{ minWidth: 0 }}>
          <span className="ftitle">{f.title}</span>
          <span className="fmeta">
            <span className="code-chip">
              <b>{f.code}</b>
              {f.codeTitle}
            </span>
            {f.ai ? <span className="ai-tag">Claude’s read</span> : null}
            {f.verdict === 'NEEDS_REVIEW' ? <span className="review-tag">Needs review</span> : null}
            {notes.length ? <span className="note-count">{notes.length} note{notes.length > 1 ? 's' : ''}</span> : null}
            {round === 'new' ? <span className="round-tag new">New this round</span> : round === 'still' ? <span className="round-tag still">Still open</span> : null}
            {!f.regions.length ? <span className="dismissed-tag">{f.page === 0 ? 'Plan set' : 'Whole sheet'}</span> : null}
            {status === 'fixed' ? <span className="sealed">Fixed</span> : status === 'dismissed' ? <span className="dismissed-tag">Not an issue</span> : null}
          </span>
        </span>
      </button>
      {active && !current ? (
        <div className="fdetail">
          {f.rule && f.rule.status !== 'universal' ? (
            <p className="cite-line">
              {f.rule.edition ? `${f.rule.edition}, ${f.rule.section ?? ''}` : f.rule.code}
              {f.rule.sources[0] ? (
                <>
                  {' · '}
                  <a href={f.rule.sources[0].url} target="_blank" rel="noreferrer">
                    {f.rule.sources[0].title}
                  </a>
                </>
              ) : null}
              {f.rule.status === 'draft' ? <span className="draft-tag">Citation not yet verified</span> : null}
            </p>
          ) : null}
          {f.evidence?.length ? <p className="evidence-line">Read on the plan: “{f.evidence.join('”, “')}”{f.confidence != null ? ` · confidence ${Math.round(f.confidence * 100)}%` : ''}</p> : null}
          {f.measured || f.required ? (
            <dl className="mtable">
              {f.measured ? (
                <>
                  <dt>{f.ai ? 'Seen' : 'On the plan'}</dt>
                  <dd className={status === 'open' && f.severity === 'critical' ? 'bad' : ''}>{f.measured}</dd>
                </>
              ) : null}
              {f.required ? (
                <>
                  <dt>Required</dt>
                  <dd>{f.required}</dd>
                </>
              ) : null}
            </dl>
          ) : null}
          <p>{f.why}</p>
          {f.ai ? <p className="ai-note">Found by Claude reading the drawing, not by a measured rule. Confirm it on the sheet before acting on it.</p> : null}
          <div className="fix">
            <b>How to fix</b>
            {f.fix}
          </div>
          {f.cityRef ? (
            <p className="cityref">
              City checklist:{' '}
              <a href={f.cityRef.url} target="_blank" rel="noopener noreferrer">
                {f.cityRef.name}
              </a>
              , {f.cityRef.section}
            </p>
          ) : null}
          {onAssign ? <Assignee value={assignee} onChange={onAssign} /> : null}
          {status === 'dismissed' && !hasReason(notes) ? (
            <div className="why-chips" role="group" aria-label="Why is it not an issue?">
              <span>Why? Saved as a note.</span>
              {DISMISS_REASONS.map((r) => (
                <button key={r} className="chip" onClick={() => onAddNote(reasonNote(r))}>
                  {r}
                </button>
              ))}
            </div>
          ) : null}
          <Notes notes={notes} onAdd={onAddNote} canWrite />
          <div className="factions">
            <button className={`btn btn-sm ${status === 'fixed' ? 'btn-ghost' : 'btn-gold'}`} onClick={() => onStatus('fixed')}>
              {status === 'fixed' ? 'Reopen' : 'Mark fixed'}
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => onStatus('dismissed')}>
              {status === 'dismissed' ? 'Reopen' : 'Not an issue'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
