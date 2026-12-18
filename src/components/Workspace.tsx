import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { deleteReview, findingKey, loadSettings, platform, saveSettings, subscribeReviews, type ListState, type SavedItem, type Settings } from '../lib/store'
import { PROJECT_KINDS } from '../lib/city'
import { hasBrief, openBrief } from '../lib/brief'
import type { ProjectKind, Severity, Status } from '../lib/types'
import { ago } from './Collab'
import { CheckUserIcon, GearIcon, GridIcon, ListIcon, MenuIcon, PlayIcon, SearchIcon, UploadIcon, UsersIcon, Wordmark, AuthorityField } from './ui'

export type Route = 'dashboard' | 'reviews' | 'assigned' | 'team' | 'settings'

/* ---------- data ---------- */

export type Me = { id: string | null; name: string; guest?: boolean }

export function useWorkspace() {
  const [items, setItems] = useState<SavedItem[]>([])
  const [state, setState] = useState<ListState>('loading')
  const [me, setMe] = useState<Me | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [settings, setSettingsState] = useState<Settings>({})

  useEffect(
    () =>
      subscribeReviews((list, st) => {
        setItems(list)
        setState(st)
      }),
    [],
  )
  useEffect(() => {
    let live = true
    void platform().then(async (ctx) => {
      if (!live) return
      if (!ctx) return setMe({ id: null, name: '' })
      let prof: { name?: string; guest?: boolean } = {}
      try {
        prof = (await ctx.user?.me()) ?? {}
      } catch {
        /* name unavailable */
      }
      if (live) setMe({ id: ctx.uid, name: prof.name || '', guest: prof.guest })
    })
    void loadSettings().then((s) => live && setSettingsState(s))
    return () => {
      live = false
    }
  }, [])

  const peopleKey = useMemo(() => {
    const ids = new Set<string>()
    for (const i of items) {
      if (i.doc.createdBy) ids.add(i.doc.createdBy)
      Object.values(i.doc.assignees ?? {}).forEach((v) => ids.add(v))
      Object.values(i.doc.notes ?? {}).forEach((ns) => ns.forEach((n) => n.by && ids.add(n.by)))
    }
    return [...ids].sort().join(',')
  }, [items])
  useEffect(() => {
    if (!peopleKey) return
    let live = true
    void platform().then(async (ctx) => {
      if (!ctx?.user) return
      const ids = peopleKey.split(',')
      const ps = await ctx.user.profiles(ids).catch(() => ({}) as Record<string, { name: string }>)
      if (live) setNames(Object.fromEntries(ids.map((id) => [id, ps[id]?.name || ''])))
    })
    return () => {
      live = false
    }
  }, [peopleKey])

  const nameOf = (id?: string) => (!id ? '' : id === me?.id ? 'You' : names[id] || 'Someone')
  const setSettings = async (s: Settings) => {
    setSettingsState(s)
    await saveSettings(s)
  }
  return { items, state, me, nameOf, settings, setSettings }
}
export type WS = ReturnType<typeof useWorkspace>

const countsOf = (i: SavedItem) => {
  const c = i.doc.counts
  if (c) return c
  const last = i.doc.rounds[i.doc.rounds.length - 1]
  const out = { critical: 0, major: 0, minor: 0 }
  for (const [k, [, sev]] of Object.entries(last?.items ?? {})) {
    const st = Object.entries(i.doc.statuses ?? {}).find(([id]) => findingKey({ id }) === k)?.[1] ?? 'open'
    if (st === 'open') out[sev]++
  }
  return out
}
const openOf = (i: SavedItem) => {
  const c = countsOf(i)
  return c.critical + c.major + c.minor
}

type Assigned = { item: SavedItem; key: string; title: string; severity: Severity; status: Status }
function assignedTo(items: SavedItem[], uid: string | null): Assigned[] {
  if (!uid) return []
  const out: Assigned[] = []
  for (const item of items) {
    const last = item.doc.rounds[item.doc.rounds.length - 1]
    for (const [key, who] of Object.entries(item.doc.assignees ?? {})) {
      if (who !== uid) continue
      const row = last?.items[key]
      if (!row) continue
      const status = Object.entries(item.doc.statuses ?? {}).find(([id]) => findingKey({ id }) === key)?.[1] ?? 'open'
      out.push({ item, key, title: row[0], severity: row[1], status })
    }
  }
  const order = { critical: 0, major: 1, minor: 2 }
  return out.sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || order[a.severity] - order[b.severity])
}

/* ---------- shell ---------- */

const NAV: [Route, string, () => ReactNode][] = [
  ['dashboard', 'Dashboard', GridIcon],
  ['reviews', 'Reviews', ListIcon],
  ['assigned', 'Assigned to me', CheckUserIcon],
  ['team', 'Team', UsersIcon],
  ['settings', 'Settings', GearIcon],
]

export function Shell({
  route,
  go,
  ws,
  onUpload,
  onDemo,
  onLanding,
  children,
}: {
  route: Route
  go: (r: Route) => void
  ws: WS
  onUpload: () => void
  onDemo: () => void
  onLanding: () => void
  children: ReactNode
}) {
  useEffect(() => {
    window.__gpDemo = onDemo
    window.__gpUpload = onUpload
  })
  const [menu, setMenu] = useState(false)
  const mine = assignedTo(ws.items, ws.me?.id ?? null).filter((a) => a.status === 'open').length
  const initials = (ws.me?.name || 'You')
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  return (
    <div className={`shell${menu ? ' menu-open' : ''}`}>
      <aside className="side" aria-label="Main">
        <button className="side-brand" onClick={onLanding} aria-label="Golden Permit">
          <Wordmark />
        </button>
        <button className="btn btn-primary side-new" onClick={onUpload}>
          <UploadIcon /> New review
        </button>
        <button className="side-brief" onClick={openBrief}>
          Project brief
        </button>
        <nav>
          {NAV.map(([r, label, Icon]) => (
            <button
              key={r}
              className={route === r ? 'on' : ''}
              aria-current={route === r ? 'page' : undefined}
              onClick={() => {
                go(r)
                setMenu(false)
              }}
            >
              <Icon />
              <span>{label}</span>
              {r === 'assigned' && mine ? <i>{mine}</i> : null}
              {r === 'reviews' && ws.items.length ? <i className="muted">{ws.items.length}</i> : null}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <button className="side-demo" onClick={onDemo}>
            <PlayIcon /> Try the demo plan
          </button>
          <div className="me">
            <span className="avatar">{initials}</span>
            <span className="me-txt">
              <b>{ws.me?.name || (ws.me?.id ? 'Signed in' : 'Not signed in')}</b>
              <span>{ws.me?.id ? (ws.me.guest ? 'Guest · Claude account' : 'Claude account') : 'Sign in to Claude to save'}</span>
            </span>
          </div>
        </div>
      </aside>
      <div className="main">
        <div className="mobilebar">
          <button className="btn btn-quiet" onClick={() => setMenu(!menu)} aria-label="Menu" aria-expanded={menu}>
            <MenuIcon />
          </button>
          <Wordmark />
          <button className="btn btn-primary btn-sm" onClick={onUpload}>
            New
          </button>
        </div>
        {children}
      </div>
      {menu ? <div className="scrim" onClick={() => setMenu(false)} /> : null}
    </div>
  )
}

/* ---------- pages ---------- */

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function Pill({ n, sev }: { n: number; sev: Severity }) {
  return n ? <span className={`cnt ${sev}`} title={`${n} ${sev}`}><span className="sr-only">{sev} </span>{n}</span> : null
}

function Loading({ state }: { state: ListState }) {
  if (state === 'slow') return <p className="empty-line">Saved reviews can’t be reached right now. They’ll appear when the connection returns.</p>
  return (
    <div className="skel" aria-label="Loading">
      <i />
      <i />
      <i />
    </div>
  )
}

function SignedOut({ onDemo }: { onDemo: () => void }) {
  return (
    <div className="emptybox">
      <b>Sign in to Claude to save reviews</b>
      <p>You can still check plans and export reports. Saving, sharing with your team and history need a signed-in Claude account.</p>
      <button className="btn btn-ghost btn-sm" onClick={onDemo}>
        <PlayIcon /> Try the demo plan
      </button>
    </div>
  )
}

const setupHidden = () => {
  try {
    return localStorage.getItem('gp:setup-hidden') === '1'
  } catch {
    return false
  }
}

function Setup({ ws, onUpload, onDemo, go, demoSeen }: { ws: WS; onUpload: () => void; onDemo: () => void; go: (r: Route) => void; demoSeen: boolean }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem('gp:setup-hidden') === '1'
    } catch {
      return false
    }
  })
  const steps: [string, string, boolean, () => void][] = [
    ['Make a project brief', 'Codes, rules and zoning for your next project', hasBrief(), openBrief],
    ['See it catch an error', 'Open the demo plan: 2 minutes', demoSeen, onDemo],
    ['Check your first plan set', 'Upload the PDF you’d submit', ws.items.length > 0, onUpload],
    ['Add your firm to reports', 'Name and license, printed on every export', !!ws.settings.firm, () => go('settings')],
    ['Bring in your team', 'Share a review so teammates can work on it', ws.items.some((i) => i.ref.scope === 'team'), () => go('team')],
  ]
  const done = steps.filter((s) => s[2]).length
  if (hidden || done === steps.length) return null
  return (
    <section className="card setup">
      <div className="card-h">
        <h2>
          Get set up <span className="muted">· {done} of {steps.length}</span>
        </h2>
        <button
          className="linkish"
          onClick={() => {
            setHidden(true)
            try {
              localStorage.setItem('gp:setup-hidden', '1')
            } catch {
              /* storage unavailable */
            }
          }}
        >
          Hide
        </button>
      </div>
      <div className="setup-bar">
        <i style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="setup-steps">
        {steps.map(([t, d, ok, act]) => (
          <li key={t} className={ok ? 'ok' : ''}>
            <button onClick={act}>
              <span className="ss-dot">{ok ? '✓' : ''}</span>
              <span className="rows-main">
                <b>{t}</b>
                <span>{d}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function Dashboard({ ws, onOpen, onUpload, onDemo, go, demoSeen }: { ws: WS; onOpen: (i: SavedItem) => void; onUpload: () => void; onDemo: () => void; go: (r: Route) => void; demoSeen: boolean }) {
  const { items } = ws
  const active = items.filter((i) => openOf(i) > 0)
  const ready = items.filter((i) => openOf(i) === 0 && i.doc.rounds.length)
  const totals = items.reduce(
    (a, i) => {
      const c = countsOf(i)
      return { critical: a.critical + c.critical, major: a.major + c.major, minor: a.minor + c.minor }
    },
    { critical: 0, major: 0, minor: 0 },
  )
  const attention = [...active].sort((a, b) => countsOf(b).critical - countsOf(a).critical || openOf(b) - openOf(a)).slice(0, 5)
  const mine = assignedTo(items, ws.me?.id ?? null).filter((a) => a.status === 'open')
  const activity = items
    .flatMap((i) =>
      Object.entries(i.doc.notes ?? {}).flatMap(([key, ns]) =>
        ns.map((n) => ({ item: i, n, title: i.doc.rounds[i.doc.rounds.length - 1]?.items[key]?.[0] ?? 'an item' })),
      ),
    )
    .sort((a, b) => b.n.at - a.n.at)
    .slice(0, 6)

  return (
    <div className="page">
      <header className="page-h">
        <div>
          <h1>
            {greeting()}
            {ws.me?.name ? `, ${ws.me.name.split(' ')[0]}` : ''}
          </h1>
          <p>
            {ws.state === 'off'
              ? 'Check a plan set to see what a plan reviewer would send back.'
              : active.length
                ? `${active.length} review${active.length > 1 ? 's' : ''} with open items · ${ready.length} with no open items`
                : items.length
                  ? 'No open items on any review. Fixes are re-checked when you upload the revised set.'
                  : 'Upload your first plan set to get started.'}
          </p>
        </div>
        <div className="page-actions dup">
          <button className="btn btn-ghost" onClick={openBrief}>
            Project brief
          </button>
          <button className="btn btn-ghost" onClick={onDemo}>
            <PlayIcon /> Demo plan
          </button>
          <button className="btn btn-primary" onClick={onUpload}>
            <UploadIcon /> Upload a plan set
          </button>
        </div>
      </header>

      {ws.state !== 'off' ? <Setup ws={ws} onUpload={onUpload} onDemo={onDemo} go={go} demoSeen={demoSeen} /> : null}
      {ws.state === 'off' ? (
        <SignedOut onDemo={onDemo} />
      ) : ws.state !== 'ready' && !items.length ? (
        <Loading state={ws.state} />
      ) : !items.length && !setupHidden() ? null : !items.length ? (
        <div className="emptybox big">
          <b>No reviews yet</b>
          <p>Drop in the PDF you’d submit. Every sheet is read and each likely correction is clouded on the sheet with its code section and the fix.</p>
          <div className="row">
            <button className="btn btn-primary" onClick={onUpload}>
              <UploadIcon /> Upload a plan set
            </button>
            <button className="btn btn-ghost" onClick={onDemo}>
              <PlayIcon /> See it catch an error
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="kpis">
            <div className="kpi">
              <span>Open items</span>
              <b>{totals.critical + totals.major + totals.minor}</b>
              <small>across {active.length} review{active.length === 1 ? '' : 's'}</small>
            </div>
            <div className="kpi crit">
              <span>Critical</span>
              <b>{totals.critical}</b>
              <small>would block approval</small>
            </div>
            <div className="kpi">
              <span>Assigned to you</span>
              <b>{mine.length}</b>
              <small>open items</small>
            </div>
            <div className="kpi gold">
              <span>No open items</span>
              <b>{ready.length}</b>
              <small>all items marked</small>
            </div>
          </div>

          <div className="dash-grid">
            <section className="card">
              <div className="card-h">
                <h2>Needs attention</h2>
                <button className="linkish" onClick={() => go('reviews')}>
                  All reviews
                </button>
              </div>
              {attention.length ? (
                <ul className="rows">
                  {attention.map((i) => {
                    const c = countsOf(i)
                    return (
                      <li key={i.ref.path}>
                        <button onClick={() => onOpen(i)}>
                          <span className="rows-main">
                            <b>{i.doc.name}</b>
                            <span>
                              {i.doc.project?.address || i.doc.jurisdiction} · Round {i.doc.rounds.length} · {ago(i.doc.updatedAt)}
                            </span>
                          </span>
                          <span className="cnts">
                            <Pill n={c.critical} sev="critical" />
                            <Pill n={c.major} sev="major" />
                            <Pill n={c.minor} sev="minor" />
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="empty-line">No open items on any review.</p>
              )}
            </section>

            <section className="card">
              <div className="card-h">
                <h2>Assigned to you</h2>
                {mine.length ? (
                  <button className="linkish" onClick={() => go('assigned')}>
                    See all
                  </button>
                ) : null}
              </div>
              {mine.length ? (
                <ul className="rows">
                  {mine.slice(0, 5).map((a) => (
                    <li key={a.item.ref.path + a.key}>
                      <button onClick={() => onOpen(a.item)}>
                        <span className={`dot ${a.severity}`} />
                        <span className="rows-main">
                          <b>{a.title}</b>
                          <span>{a.item.doc.name}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty-line">Nothing assigned to you. Open an item in a review and choose “Assigned to”.</p>
              )}
            </section>

            <section className="card wide">
              <div className="card-h">
                <h2>Recent activity</h2>
              </div>
              {activity.length ? (
                <ul className="feed">
                  {activity.map((a, k) => (
                    <li key={k}>
                      <button onClick={() => onOpen(a.item)}>
                        <span className="avatar sm">{(ws.nameOf(a.n.by) || '?').slice(0, 1)}</span>
                        <span className="rows-main">
                          <span>
                            <b>{ws.nameOf(a.n.by) || 'Someone'}</b> noted on <b>{a.title}</b> · {a.item.doc.name}
                          </span>
                          <span className="quote">“{a.n.text}”</span>
                        </span>
                        <span className="when">{ago(a.n.at)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="empty-line">Notes your team adds to items will show up here.</p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}

type Sort = 'updated' | 'name' | 'open'

export function ReviewsPage({ ws, onOpen, onUpload }: { ws: WS; onOpen: (i: SavedItem) => void; onUpload: () => void }) {
  const [q, setQ] = useState('')
  const [scope, setScope] = useState<'all' | 'team' | 'private'>('all')
  const [status, setStatus] = useState<'all' | 'open' | 'ready'>('all')
  const [sort, setSort] = useState<Sort>('updated')
  const [confirm, setConfirm] = useState<string | null>(null)
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return ws.items
      .filter((i) => scope === 'all' || i.ref.scope === scope)
      .filter((i) => status === 'all' || (status === 'open' ? openOf(i) > 0 : openOf(i) === 0))
      .filter((i) => !needle || [i.doc.name, i.doc.project?.address, i.doc.project?.owner, i.doc.jurisdiction, i.doc.project?.permitNo].some((v) => v?.toLowerCase().includes(needle)))
      .sort((a, b) => (sort === 'name' ? a.doc.name.localeCompare(b.doc.name) : sort === 'open' ? openOf(b) - openOf(a) : b.doc.updatedAt - a.doc.updatedAt))
  }, [ws.items, q, scope, status, sort])

  return (
    <div className="page">
      <header className="page-h">
        <div>
          <h1>Reviews</h1>
          <p>Every plan set you or your team has checked.</p>
        </div>
        <div className="page-actions dup">
          <button className="btn btn-primary" onClick={onUpload}>
            <UploadIcon /> New review
          </button>
        </div>
      </header>
      {ws.state === 'off' ? (
        <SignedOut onDemo={onUpload} />
      ) : (
        <>
          <div className="toolbar">
            <label className="search">
              <SearchIcon />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, address, owner or permit #" aria-label="Search reviews" />
            </label>
            <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status">
              <option value="all">Any status</option>
              <option value="open">Has open items</option>
              <option value="ready">No open items</option>
            </select>
            <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)} aria-label="Visibility">
              <option value="all">Team and private</option>
              <option value="team">Team</option>
              <option value="private">Private</option>
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
              <option value="updated">Recently updated</option>
              <option value="open">Most open items</option>
              <option value="name">Name</option>
            </select>
          </div>
          {ws.state !== 'ready' && !ws.items.length ? (
            <Loading state={ws.state} />
          ) : !list.length ? (
            <p className="empty-line">{ws.items.length ? 'No reviews match.' : 'No reviews yet. Upload a plan set to start one.'}</p>
          ) : (
            <div className="table" role="table" aria-label="Reviews">
              <div className="tr th" role="row">
                <span role="columnheader">Project</span>
                <span role="columnheader">Open items</span>
                <span role="columnheader">Round</span>
                <span role="columnheader">Updated</span>
                <span role="columnheader">Visibility</span>
                <span />
              </div>
              {list.map((i) => {
                const c = countsOf(i)
                const canRemove = i.ref.scope === 'private' || i.doc.createdBy === ws.me?.id
                return (
                  <div className="tr" role="row" key={i.ref.path}>
                    <button className="td-main" role="cell" onClick={() => onOpen(i)}>
                      <b>{i.doc.name}</b>
                      <span>
                        {i.doc.project?.address ? `${i.doc.project.address} · ` : ''}
                        {i.doc.jurisdiction}
                      </span>
                    </button>
                    <span role="cell" className="cnts">
                      {openOf(i) ? (
                        <>
                          <Pill n={c.critical} sev="critical" />
                          <Pill n={c.major} sev="major" />
                          <Pill n={c.minor} sev="minor" />
                        </>
                      ) : (
                        <span className="ready">No open items</span>
                      )}
                    </span>
                    <span role="cell">{i.doc.rounds.length}</span>
                    <span role="cell" className="muted">
                      {ago(i.doc.updatedAt)}
                      {i.ref.scope === 'team' && i.doc.createdBy ? ` · ${ws.nameOf(i.doc.createdBy)}` : ''}
                    </span>
                    <span role="cell">
                      <span className={`scope-tag ${i.ref.scope}`}>{i.ref.scope === 'team' ? 'Team' : 'Private'}</span>
                    </span>
                    <span role="cell" className="td-x">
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
                              Delete
                            </button>
                          </span>
                        ) : (
                          <button className="saved-x" aria-label={`Delete ${i.doc.name}`} onClick={() => setConfirm(i.ref.path)}>
                            ×
                          </button>
                        )
                      ) : null}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function AssignedPage({ ws, onOpen }: { ws: WS; onOpen: (i: SavedItem) => void }) {
  const [showDone, setShowDone] = useState(false)
  const all = assignedTo(ws.items, ws.me?.id ?? null)
  const list = all.filter((a) => showDone || a.status === 'open')
  return (
    <div className="page">
      <header className="page-h">
        <div>
          <h1>Assigned to me</h1>
          <p>Items your team has handed to you, across every review.</p>
        </div>
      </header>
      {ws.state === 'off' ? (
        <SignedOut onDemo={() => {}} />
      ) : (
        <>
          {all.some((a) => a.status !== 'open') ? (
            <label className="listbar" style={{ padding: '0 0 12px' }}>
              <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show cleared items
            </label>
          ) : null}
          {list.length ? (
            <ul className="rows card">
              {list.map((a) => (
                <li key={a.item.ref.path + a.key}>
                  <button onClick={() => onOpen(a.item)}>
                    <span className={`dot ${a.severity}`} />
                    <span className="rows-main">
                      <b className={a.status !== 'open' ? 'done' : ''}>{a.title}</b>
                      <span>
                        {a.item.doc.name} · {a.item.doc.project?.address || a.item.doc.jurisdiction}
                      </span>
                    </span>
                    <span className={`sev sev-${a.severity}`}>{a.status === 'open' ? a.severity : a.status === 'fixed' ? 'Fixed' : 'Not an issue'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="emptybox">
              <b>Nothing assigned to you</b>
              <p>In a review, open any item and choose a person under “Assigned to”. It shows up here for them.</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}

type Person = { id: string; name: string }

export function TeamPage({ ws }: { ws: WS }) {
  const [people, setPeople] = useState<Person[] | null>(null)
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    void platform().then(async (ctx) => {
      const hits = ctx?.user?.search ? await ctx.user.search('').catch(() => []) : []
      const seen = new Set<string>()
      const list: Person[] = []
      for (const h of hits) if (h?.id && !seen.has(h.id)) (seen.add(h.id), list.push({ id: h.id, name: h.name || 'Someone' }))
      // People who created or worked on reviews, even if search doesn't list them
      for (const i of ws.items) for (const id of [i.doc.createdBy, ...Object.values(i.doc.assignees ?? {})]) if (id && !seen.has(id)) (seen.add(id), list.push({ id, name: ws.nameOf(id) }))
      setPeople(list)
    })
  }, [ws])
  const stats = (id: string) => {
    let open = 0
    let created = 0
    for (const i of ws.items) {
      if (i.doc.createdBy === id && i.ref.scope === 'team') created++
      for (const [k, who] of Object.entries(i.doc.assignees ?? {})) {
        if (who !== id) continue
        const st = Object.entries(i.doc.statuses ?? {}).find(([fid]) => findingKey({ id: fid }) === k)?.[1] ?? 'open'
        if (st === 'open') open++
      }
    }
    return { open, created }
  }
  return (
    <div className="page">
      <header className="page-h">
        <div>
          <h1>Team</h1>
          <p>Everyone this app is shared with can open team reviews, add notes and take assignments.</p>
        </div>
      </header>
      {ws.state === 'off' ? (
        <SignedOut onDemo={() => {}} />
      ) : (
        <>
          <div className="card">
            {people === null ? (
              <Loading state="loading" />
            ) : people.length ? (
              <ul className="people">
                {people.map((p) => {
                  const s = stats(p.id)
                  const nm = p.id === ws.me?.id ? `${ws.me?.name || 'You'} (you)` : p.name
                  return (
                    <li key={p.id}>
                      <span className="avatar">{nm.slice(0, 1).toUpperCase()}</span>
                      <span className="rows-main">
                        <b>{nm}</b>
                        <span>
                          {s.created} team review{s.created === 1 ? '' : 's'} started · {s.open} open item{s.open === 1 ? '' : 's'} assigned
                        </span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="empty-line">No one else has access yet.</p>
            )}
          </div>
          <div className="emptybox" style={{ marginTop: 16, textAlign: 'left' }}>
            <b>Invite someone</b>
            <p>
              Use the Share button for this app in Claude and add your colleague. Give them “Can use” or higher so they can save notes and mark items; viewers can read
              team reviews but not change them. Private reviews stay visible only to the person who made them.
            </p>
          </div>
        </>
      )}
    </div>
  )
}

export function SettingsPage({ ws }: { ws: WS }) {
  const [v, setV] = useState<Settings>(ws.settings)
  const [saved, setSaved] = useState(false)
  useEffect(() => setV(ws.settings), [ws.settings])
  const field = (k: keyof Settings, label: string, ph: string) => (
    <label>
      <span>{label}</span>
      <input value={(v[k] as string) ?? ''} placeholder={ph} onChange={(e) => (setV({ ...v, [k]: e.target.value }), setSaved(false))} maxLength={120} />
    </label>
  )
  return (
    <div className="page narrow">
      <header className="page-h">
        <div>
          <h1>Settings</h1>
          <p>Your account, your firm’s details on reports, and defaults for new reviews.</p>
        </div>
      </header>

      <section className="card form">
        <h2>Account</h2>
        <div className="me big">
          <span className="avatar">{(ws.me?.name || 'Y').slice(0, 1).toUpperCase()}</span>
          <span className="me-txt">
            <b>{ws.me?.name || (ws.me?.id ? 'Signed in' : 'Not signed in')}</b>
            <span>{ws.me?.id ? 'Signed in with your Claude account. Your name comes from Claude.' : 'Sign in to Claude to save reviews and work with your team.'}</span>
          </span>
        </div>
      </section>

      <form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault()
          void ws.setSettings(v).then(() => setSaved(true))
        }}
      >
        <h2>Your firm</h2>
        <p className="muted">Printed at the top of every report you export.</p>
        {field('firm', 'Firm or company name', 'Lopez Design Studio')}
        {field('license', 'License number', 'C-12345')}
        {field('phone', 'Phone or email', '(408) 555-0100')}
        <h2 style={{ marginTop: 18 }}>Defaults for new reviews</h2>
        <label>
          <span>Permitting authority</span>
          <AuthorityField value={v.defaultJurisdiction ?? 'California'} onPick={(j) => (setV({ ...v, defaultJurisdiction: j }), setSaved(false))} />
        </label>
        <label>
          <span>Project type</span>
          <select value={v.defaultKind ?? 'new'} onChange={(e) => (setV({ ...v, defaultKind: e.target.value as ProjectKind }), setSaved(false))}>
            {PROJECT_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <button className="btn btn-primary btn-sm">Save settings</button>
          {saved ? <span className="ok-line">Saved</span> : null}
        </div>
      </form>

      <section className="card form">
        <h2>Privacy</h2>
        <p className="muted">
          Plan files are encrypted in your browser before they’re stored. Private reviews are visible only to you; team reviews to everyone this app is shared with.
          Claude’s second look sends the sheet image to Claude only when you click “Ask Claude”.
        </p>
      </section>
    </div>
  )
}
