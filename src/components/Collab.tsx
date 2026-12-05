import { useEffect, useRef, useState } from 'react'
import { platform } from '../lib/store'
import type { Note, ProjectInfo } from '../lib/types'

/* People on this app: names are resolved at render time and never stored. */
export function usePeople(ids: string[]) {
  const [names, setNames] = useState<Record<string, string>>({})
  const [me, setMe] = useState<string | null>(null)
  const key = [...new Set(ids)].sort().join(',')
  useEffect(() => {
    let live = true
    void platform().then(async (ctx) => {
      if (!ctx || !live) return
      setMe(ctx.uid)
      const list = key ? key.split(',') : []
      if (!list.length || !ctx.user) return
      const ps = await ctx.user.profiles(list).catch(() => ({}) as Record<string, { name: string }>)
      if (live) setNames(Object.fromEntries(list.map((id) => [id, ps[id]?.name || ''])))
    })
    return () => {
      live = false
    }
  }, [key])
  const nameOf = (id?: string) => (!id ? '' : id === me ? 'You' : names[id] || 'Someone')
  return { nameOf, me }
}

export function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} hr ago`
  const d = Math.round(h / 24)
  return d < 30 ? `${d} day${d > 1 ? 's' : ''} ago` : new Date(t).toLocaleDateString()
}

export function Notes({ notes, onAdd, canWrite }: { notes: Note[]; onAdd: (text: string) => void; canWrite: boolean }) {
  const [text, setText] = useState('')
  const { nameOf } = usePeople(notes.map((n) => n.by ?? '').filter(Boolean))
  return (
    <div className="notes">
      {notes.length ? (
        <ul>
          {notes.map((n, i) => (
            <li key={i}>
              <span className="who">
                {nameOf(n.by) || 'Note'} · {ago(n.at)}
              </span>
              <span className="what">{n.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {canWrite ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const t = text.trim()
            if (!t) return
            onAdd(t.slice(0, 1000))
            setText('')
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note for the team" aria-label="Add a note" maxLength={1000} />
          <button className="btn btn-sm btn-ghost" disabled={!text.trim()}>
            Add
          </button>
        </form>
      ) : null}
    </div>
  )
}

type Person = { id: string; name: string }

export function Assignee({ value, onChange }: { value?: string; onChange: (id: string | undefined) => void }) {
  const [people, setPeople] = useState<Person[] | null>(null)
  const { nameOf } = usePeople(value ? [value] : [])
  const loaded = useRef(false)
  const load = () => {
    if (loaded.current) return
    loaded.current = true
    void platform().then(async (ctx) => {
      const u = ctx?.user as unknown as { search?: (q: string) => Promise<{ id: string; name: string }[]> } | undefined
      const hits = u?.search ? await u.search('').catch(() => []) : []
      const ids = new Set<string>()
      const list: Person[] = []
      for (const h of hits) if (h?.id && !ids.has(h.id)) (ids.add(h.id), list.push({ id: h.id, name: h.name || 'Someone' }))
      if (ctx?.uid && !ids.has(ctx.uid)) list.unshift({ id: ctx.uid, name: 'Me' })
      setPeople(list)
    })
  }
  return (
    <label className="assignee" onFocus={load} onMouseEnter={load}>
      <span>Assigned to</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} aria-label="Assigned to">
        <option value="">No one</option>
        {value && !people?.some((p) => p.id === value) ? <option value={value}>{nameOf(value)}</option> : null}
        {(people ?? []).map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  )
}

const FIELDS: [keyof ProjectInfo, string, string][] = [
  ['address', 'Project address', '123 Main St, San José, CA 95112'],
  ['apn', 'APN / parcel number', '000-00-000'],
  ['owner', 'Owner', 'Property owner'],
  ['preparer', 'Plans prepared by', 'Designer or architect, license #'],
  ['permitNo', 'Permit or plan check #', 'Leave blank before submittal'],
]

export function ProjectDialog({
  name,
  info,
  onSave,
  onClose,
}: {
  name: string
  info: ProjectInfo
  onSave: (name: string, info: ProjectInfo) => void
  onClose: () => void
}) {
  const [n, setN] = useState(name)
  const [v, setV] = useState<ProjectInfo>(info)
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => {
    first.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Project details"
        onSubmit={(e) => {
          e.preventDefault()
          onSave(n.trim() || name, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, (x ?? '').trim()])) as ProjectInfo)
        }}
      >
        <h2>Project details</h2>
        <p className="modal-sub">Shown on the report you send to your client or the city.</p>
        <label>
          <span>Project name</span>
          <input ref={first} value={n} onChange={(e) => setN(e.target.value)} maxLength={120} />
        </label>
        {FIELDS.map(([k, label, ph]) => (
          <label key={k}>
            <span>{label}</span>
            <input value={v[k] ?? ''} placeholder={ph} onChange={(e) => setV({ ...v, [k]: e.target.value })} maxLength={160} />
          </label>
        ))}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary btn-sm">Save</button>
        </div>
      </form>
    </div>
  )
}

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => (e.key === 'Escape' || e.key === '?') && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const rows: [string, string][] = [
    ['J / ↓', 'Next item'],
    ['K / ↑', 'Previous item'],
    ['← / →', 'Previous / next place on the sheet for this item'],
    ['F', 'Mark fixed'],
    ['N', 'Not an issue'],
    ['[ / ]', 'Previous / next sheet'],
    ['0', 'Fit the sheet'],
    ['?', 'Show these shortcuts'],
  ]
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <h2>Keyboard shortcuts</h2>
        <dl className="keys">
          {rows.map(([k, d]) => (
            <div key={k}>
              <dt>
                <kbd>{k}</kbd>
              </dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
        <div className="modal-actions">
          <button className="btn btn-primary btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
