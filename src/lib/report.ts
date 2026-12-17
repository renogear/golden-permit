import type { Finding, Note, NotChecked, Passed, Review, Severity, Status } from './types'
import type { Source } from './pdf'
import { renderPage } from './pdf'
import { cloudPath, sealPath } from './cloud'
import { markBox } from './marks'
import { briefFacts } from './brief'
import { codeEditionText } from './checks-extra'
import { compareRounds, type Prior } from './rounds'
import geist500 from '@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff2?inline'
import geist700 from '@fontsource/geist-sans/files/geist-sans-latin-700-normal.woff2?inline'

const COLOR: Record<Severity, string> = { critical: '#C2321F', major: '#D9690B', minor: '#64748B' }
const LABEL: Record<Severity, string> = { critical: 'Critical', major: 'Major', minor: 'Minor' }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export async function sheetImage(review: Review, source: Source, page: number, statuses: Record<string, Status>) {
  const sheet = review.sheets.find((s) => s.page === page)!
  const scale = 1.4
  const c = document.createElement('canvas')
  if (source.kind === 'pdf') {
    await renderPage(source.doc, page, c, scale)
  } else {
    c.width = Math.round(sheet.width * scale)
    c.height = Math.round(sheet.height * scale)
    const img = new Image()
    img.src = source.url
    await img.decode()
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  }
  const ctx = c.getContext('2d')!
  ctx.save()
  ctx.scale(c.width / sheet.width, c.height / sheet.height)
  const u = sheet.width / 1224
  const withRegions = sheet.findings.filter((f) => f.regions.length)
  // One balloon per cloud: findings sharing a cloud show the first open one, else the first fixed one
  const balloon = new Map<string, { st: Status; i: number }>()
  withRegions.forEach((f, i) => {
    const st = statuses[f.id] ?? 'open'
    if (st === 'dismissed') return
    const q = f.marks?.length ? markBox(f.marks[0]) : f.regions[0]
    const key = `${Math.round(q.x)}:${Math.round(q.y)}`
    const cur = balloon.get(key)
    if (!cur || (cur.st !== 'open' && st === 'open')) balloon.set(key, { st, i })
  })
  // Fixed (gold) clouds are drawn first so open ones sit on top
  withRegions.map((f, i) => [f, i] as const).sort((a, b) => Number(statuses[a[0].id] === 'fixed') - Number(statuses[b[0].id] === 'fixed')).forEach(([f, i]) => {
    const st = statuses[f.id] ?? 'open'
    if (st === 'dismissed') return
    const col = st === 'fixed' ? '#E9B824' : COLOR[f.severity]
    // Exact marks: highlight and underline the text, lay a translucent stroke over the wall or line
    for (const m of f.marks ?? []) {
      ctx.globalCompositeOperation = 'multiply'
      ctx.setLineDash(f.severity === 'minor' && st !== 'fixed' && m.kind === 'text' ? [3 * u, 2 * u] : [])
      ctx.strokeStyle = col
      if (m.kind === 'text') {
        const { x, y, w, h } = m.rect
        ctx.globalAlpha = 0.18
        ctx.fillStyle = col
        ctx.fillRect(x - 1, y - 1, w + 2, h + 2)
        ctx.globalAlpha = 1
        ctx.lineWidth = 1.8 * u
        ctx.beginPath()
        ctx.moveTo(x, y + h + Math.max(1, h * 0.12))
        ctx.lineTo(x + w, y + h + Math.max(1, h * 0.12))
        ctx.stroke()
      } else {
        ctx.globalAlpha = 0.6
        ctx.lineWidth = 5 * u
        ctx.lineCap = 'round'
        if (m.role === 'dimension') ctx.setLineDash([6 * u, 3 * u])
        ctx.beginPath()
        ctx.moveTo(m.x1, m.y1)
        ctx.lineTo(m.x2, m.y2)
        ctx.stroke()
        ctx.globalAlpha = 1
      }
      ctx.globalCompositeOperation = 'source-over'
    }
    const shapes = f.marks?.length ? [markBox(f.marks[0])] : f.regions
    shapes.forEach((r, k) => {
      if (!f.marks?.length) {
        const p = new Path2D(cloudPath(r))
        ctx.lineWidth = 2.4 * u
        ctx.strokeStyle = col
        ctx.setLineDash(f.severity === 'minor' && st !== 'fixed' ? [5 * u, 4 * u] : [])
        ctx.globalCompositeOperation = 'multiply'
        ctx.stroke(p)
        ctx.globalCompositeOperation = 'source-over'
      }
      if (k === 0) {
        const key = `${Math.round(r.x)}:${Math.round(r.y)}`
        if (balloon.get(key)?.i !== i) return
        const lead = !!f.marks?.length
        const cx = lead ? r.x - 20 * u : r.x - 9 * u
        const cy = lead ? r.y - 14 * u : r.y + r.h / 2
        if (lead) {
          // a short leader from the balloon to the marked thing
          ctx.setLineDash([])
          ctx.lineWidth = 1.2 * u
          ctx.strokeStyle = col
          ctx.beginPath()
          ctx.moveTo(cx + 7 * u, cy + 7 * u)
          ctx.lineTo(r.x, r.y)
          ctx.stroke()
        }
        if (st === 'fixed') {
          ctx.setLineDash([])
          ctx.fillStyle = '#E9B824'
          ctx.fill(new Path2D(sealPath(cx, cy, 11 * u, 3.6 * u)))
          ctx.beginPath()
          ctx.moveTo(cx - 4.6 * u, cy + 0.2 * u)
          ctx.lineTo(cx - 1.3 * u, cy + 3.5 * u)
          ctx.lineTo(cx + 4.7 * u, cy - 3.1 * u)
          ctx.lineWidth = 1.9 * u
          ctx.lineCap = 'round'
          ctx.lineJoin = 'round'
          ctx.strokeStyle = '#14130F'
          ctx.stroke()
        } else {
          ctx.setLineDash([])
          ctx.beginPath()
          ctx.arc(cx, cy, 10 * u, 0, Math.PI * 2)
          ctx.fillStyle = COLOR[f.severity]
          ctx.fill()
          ctx.fillStyle = '#fff'
          ctx.font = `600 ${Math.round(11 * u)}px Geist Sans, sans-serif`
          ctx.textAlign = 'center'
          ctx.fillText(String(i + 1), cx, cy + 4 * u)
        }
      }
    })
  })
  ctx.restore()
  return c.toDataURL('image/jpeg', 0.86)
}

export type ReportExtra = { checkedAgainst?: string; notChecked?: NotChecked[]; guard?: { message: string; reason: string }; notes?: Record<string, Note[]>; prior?: Prior; round?: number; setPassed?: Passed[]; firm?: { firm?: string; license?: string; phone?: string } }

const keyOf = (f: Finding) => f.id.replace(/^p\d+-/, '')

export async function buildReport(review: Review, source: Source, statuses: Record<string, Status>, setFindings: Finding[] = [], extra: ReportExtra = {}) {
  const noteHtml = (f: Finding) => {
    const ns = extra.notes?.[keyOf(f)] ?? []
    return ns.length ? `<div class="notes">${ns.map((n) => `<div>“${esc(n.text)}” <span class="muted">${esc(new Date(n.at).toLocaleDateString())}</span></div>`).join('')}</div>` : ''
  }
  const p = review.project ?? {}
  const facts: [string, string | undefined][] = [
    ['Address', p.address],
    ['APN', p.apn],
    ['Owner', p.owner],
    ['Plans by', p.preparer],
    ['Permit #', p.permitNo],
    ['Authority', review.jurisdiction],
    ['Plan file', review.fileName],
    ...briefFacts(),
  ]
  const factHtml = `<dl class="facts">${facts.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v!)}</dd></div>`).join('')}</dl>`
  const all = [...setFindings, ...review.sheets.flatMap((s) => s.findings)]
  const open = all.filter((f) => (statuses[f.id] ?? 'open') === 'open')
  const fixed = all.filter((f) => statuses[f.id] === 'fixed').length
  const date = new Date(review.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
  const sections: string[] = []
  const passedAll = [...(extra.setPassed ?? []), ...review.sheets.flatMap((s) => s.passed)]
  const readable = review.sheets.filter((s) => s.readable)
  const crit = open.filter((f) => f.severity === 'critical').length
  const verdict = !open.length
    ? all.length
      ? { cls: 'ok', h: 'Ready to submit', p: `All ${all.length} items found in this pre-check have been resolved.` }
      : { cls: 'ok', h: 'Nothing a reviewer is likely to flag was found', p: `${passedAll.length} checks passed on ${readable.length} sheet${readable.length === 1 ? '' : 's'}.` }
    : { cls: crit ? 'bad' : 'warn', h: `${open.length} item${open.length > 1 ? 's' : ''} to resolve before submittal`, p: crit ? `${crit} critical item${crit > 1 ? 's' : ''} would likely stop plan approval.` : 'No critical items; the open items are likely correction comments.' }
  const nc = extra.notChecked ?? []
  const review_ = open.filter((f) => f.verdict === 'NEEDS_REVIEW').length
  const summary = `<div class="verdict ${verdict.cls}"><b>${esc(verdict.h)}</b><span>${esc(verdict.p)} ${passedAll.length + all.filter((f) => !f.ai).length} checks run on ${readable.length} of ${review.sheets.length} sheet${review.sheets.length === 1 ? '' : 's'}. <b>${nc.length} could not be checked</b>${nc.length ? ' (listed under Coverage)' : ''}.</span></div>${
    extra.guard ? `<div class="verdict warn"><b>${esc(extra.guard.message)}</b><span>${esc(extra.guard.reason)}. Only plan-completeness checks ran; every code check is listed as not checked.</span></div>` : ''}`
  // Coverage: what was checked, what needs a look, what couldn't be checked and why
  sections.push(`<section><h2>Coverage</h2><div class="counts"><div><b>${passedAll.length}</b><span class="muted">Checked, nothing flagged</span></div><div><b>${open.length - review_}</b><span class="muted">Likely to be flagged</span></div><div><b>${review_}</b><span class="muted">Needs review</span></div><div><b>${nc.length}</b><span class="muted">Not checked</span></div></div>${
    nc.length ? `<table class="appendix"><thead><tr><th>Not checked</th><th>Why</th><th>Code</th></tr></thead><tbody>${nc.map((n) => `<tr><td><b>${esc(n.title)}</b></td><td>${esc(n.reason)}</td><td class="muted">${esc(n.code)}</td></tr>`).join('')}</tbody></table>` : ''}</section>`)
  const index = review.sheets.length > 1
    ? `<section><h2>Sheets checked</h2><table><thead><tr><th>Sheet</th><th>Title</th><th>Open items</th></tr></thead><tbody>${review.sheets
        .map((s) => {
          const n = s.findings.filter((f) => (statuses[f.id] ?? 'open') === 'open').length
          return `<tr><td><b>${esc(s.sheetNumber ?? String(s.page))}</b></td><td>${esc(s.sheetTitle ?? (s.readable ? '' : 'Could not be read'))}</td><td>${s.readable ? (n ? n : '<span class="ok">Clear</span>') : '<span class="muted">Not checked</span>'}</td></tr>`
        })
        .join('')}</tbody></table></section>`
    : ''
  if (extra.prior) {
    // cleared only if this upload re-checked it (src/lib/rounds.ts)
    const { cleared, notRechecked, still, fresh, missingSheets } = compareRounds(extra.prior, { findings: all, sheets: review.sheets, setNotChecked: (extra.notChecked ?? []).filter((n) => n.id.startsWith('set-')) })
    sections.push(
      `<section><h2>Round ${extra.round ?? extra.prior.n + 1} compared with round ${extra.prior.n}</h2><div class="counts"><div><b style="color:#8A6410">${cleared.length}</b><span class="muted">Cleared</span></div><div><b style="color:#D9690B">${still.length}</b><span class="muted">Still flagged</span></div><div><b style="color:#C2321F">${fresh.length}</b><span class="muted">New</span></div>${notRechecked.length ? `<div><b>${notRechecked.length}</b><span class="muted">Not re-checked</span></div>` : ''}</div>${
        missingSheets.length ? `<p class="muted">This upload doesn’t include ${esc(missingSheets.join(', '))} from round ${extra.prior.n}. Items on those sheets and plan-set items weren’t re-checked.</p>` : ''
      }${
        notRechecked.length ? `<p class="muted">Not re-checked (still open until a full set is checked):</p><ul>${notRechecked.map((x) => `<li>${esc(x.title)} <span class="muted">· ${esc(x.reason ?? '')}</span></li>`).join('')}</ul>` : ''
      }${
        cleared.length ? `<p class="muted">Cleared by the revision:</p><ul>${cleared.map((x) => `<li>${esc(x.title)}</li>`).join('')}</ul>` : ''
      }</section>`,
    )
  }
  if (setFindings.length) {
    sections.push(`<section><h2>Plan set</h2><table><tbody>${setFindings.map((f) => `<tr><td class="n">•</td><td><b>${esc(f.title)}</b><div class="muted">${esc(f.code)} · ${esc(f.codeTitle)}${f.cityRef ? ` · ${esc(f.cityRef.name)}, ${esc(f.cityRef.section)}` : ''}</div><div class="fix">How to fix: ${esc(f.fix)}</div>${noteHtml(f)}</td><td><span class="sev" style="color:${COLOR[f.severity]}">${LABEL[f.severity]}</span></td></tr>`).join('')}</tbody></table></section>`)
  }
  for (const s of review.sheets) {
    if (!s.findings.length) continue
    const img = await sheetImage(review, source, s.page, statuses)
    const numbered = s.findings.filter((f) => f.regions.length)
    const rows = s.findings
      .map((f) => {
        const i = numbered.indexOf(f)
        const st = statuses[f.id] ?? 'open'
        const stLabel = st === 'fixed' ? '<span class="ok">Fixed</span>' : st === 'dismissed' ? '<span class="muted">Not an issue</span>' : '<span class="muted">Open</span>'
        return `<tr><td class="n" style="color:${COLOR[f.severity]}">${i >= 0 ? i + 1 : '•'}</td><td><b>${esc(f.title)}</b><div class="muted">${esc(f.code)} · ${esc(f.codeTitle)}${f.rule?.edition ? ` · ${esc(f.rule.edition)}` : ''}${f.rule?.sources[0] ? ` · ${esc(f.rule.sources[0].title)}` : ''}${f.verdict === 'NEEDS_REVIEW' ? ' · <b>Needs review</b>' : ''}${f.ai ? ' · Claude’s read of the drawing, to be confirmed' : ''}</div>${
          f.measured ? `<div>On the plan: ${esc(f.measured)}</div>` : ''
        }${f.required ? `<div>Required: ${esc(f.required)}</div>` : ''}<div class="fix">How to fix: ${esc(f.fix)}</div>${f.cityRef ? `<div class="muted">City checklist: ${esc(f.cityRef.name)}, ${esc(f.cityRef.section)}</div>` : ''}${noteHtml(f)}</td><td><span class="sev" style="color:${COLOR[f.severity]}">${LABEL[f.severity]}</span><br>${stLabel}</td></tr>`
      })
      .join('')
    sections.push(
      `<section><h2>Sheet ${esc(s.sheetNumber ?? String(s.page))}${s.sheetTitle ? ` · ${esc(s.sheetTitle)}` : ''}</h2><img src="${img}" alt="Sheet ${esc(
        s.sheetNumber ?? String(s.page),
      )} with findings marked"><table><thead><tr><th>#</th><th>Finding</th><th>Severity</th></tr></thead><tbody>${rows}</tbody></table></section>`,
    )
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pre-check report · ${esc(review.name)}</title>
<style>@font-face{font-family:GeistR;font-weight:500;src:url(${geist500}) format('woff2')}@font-face{font-family:GeistR;font-weight:700;src:url(${geist700}) format('woff2')}.wm{font-family:GeistR,sans-serif;font-size:21px;letter-spacing:-.045em;line-height:1.1;white-space:nowrap;color:#14130F}.wm-the{font-weight:500;color:#5E5A50}.wm-name{font-weight:700;font-synthesis:none}.wm-i{position:relative;display:inline-block;margin-right:-.03em}.wm-i i{position:absolute;left:.063em;top:.19em;width:.155em;height:.11em;background:#E0A800}body{font:15px/1.55 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;color:#14130F;background:#F6F3EC;margin:0}main{max-width:980px;margin:0 auto;padding:40px 24px;background:#fff}
header{display:flex;align-items:center;gap:10px;border-bottom:1px solid #E6E0D3;padding-bottom:16px}h1{font-size:30px;letter-spacing:-.03em;margin:24px 0 4px}h2{font-size:19px;letter-spacing:-.02em;margin:36px 0 12px}
.muted{color:#5E5A50;font-size:13px}.ok{color:#8A6410;font-weight:600;font-size:13px}.sev{font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.03em}.fix{margin-top:4px;color:#3D3A33}
.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px 18px;margin:16px 0}.facts dt{font-size:11.5px;color:#5E5A50;text-transform:uppercase;letter-spacing:.05em}.facts dd{margin:0;font-weight:600}.notes{margin-top:6px;padding-left:10px;border-left:2px solid #EBD28A;font-size:13.5px}.verdict{display:grid;gap:4px;padding:16px 18px;border-radius:12px;margin:18px 0;border:1px solid}.verdict b{font-size:19px;letter-spacing:-.02em}.verdict.ok{background:#FBF3DA;border-color:#EBD28A}.verdict.bad{background:#FCECE9;border-color:#F2C3BB}.verdict.warn{background:#FDF0E3;border-color:#F0CDA9}.appendix td{padding:7px 6px}.counts{display:flex;gap:12px;margin:18px 0}.counts div{border:1px solid #E6E0D3;border-radius:10px;padding:8px 14px}.counts b{display:block;font-size:22px}
img{width:100%;border:1px solid #E6E0D3;border-radius:6px}table{width:100%;border-collapse:collapse;margin-top:14px}th{text-align:left;font-size:12px;color:#5E5A50;border-bottom:1px solid #D1C9B7;padding:6px}td{vertical-align:top;border-bottom:1px solid #E6E0D3;padding:10px 6px}td.n{font-weight:700;width:28px}
footer{margin-top:40px;color:#5E5A50;font-size:12.5px;border-top:1px solid #E6E0D3;padding-top:14px}@media print{body{background:#fff}main{padding:0}section{break-inside:avoid-page}}</style></head><body><main>
<header><span class="wm"><svg class="wm-mark" viewBox="0 0 32 32" aria-hidden="true" style="width:1.3em;height:1.3em;vertical-align:-0.28em;margin-right:.34em"><path d="M16.00 4.80A3.3 3.3 0 0 1 21.60 6.30A3.3 3.3 0 0 1 25.70 10.40A3.3 3.3 0 0 1 27.20 16.00A3.3 3.3 0 0 1 25.70 21.60A3.3 3.3 0 0 1 21.60 25.70A3.3 3.3 0 0 1 16.00 27.20A3.3 3.3 0 0 1 10.40 25.70A3.3 3.3 0 0 1 6.30 21.60A3.3 3.3 0 0 1 4.80 16.00A3.3 3.3 0 0 1 6.30 10.40A3.3 3.3 0 0 1 10.40 6.30A3.3 3.3 0 0 1 16.00 4.80Z" fill="#E9B824"/><circle cx="16" cy="16" r="6.4" fill="none" stroke="#14130F" stroke-width="1.7"/></svg><span class="wm-name">Golden Perm<span class="wm-i">ı<i></i></span>t</span></span>${
    extra.firm?.firm ? `<span style="margin-left:auto;text-align:right"><b>${esc(extra.firm.firm)}</b><br><span class="muted">${[extra.firm.license && `Lic. ${extra.firm.license}`, extra.firm.phone].filter(Boolean).map((x) => esc(x as string)).join(' · ')}</span></span>` : ''
  }</header>
<h1>Pre-check report: ${esc(review.name)}</h1><div class="muted">${esc(date)}${extra.round && extra.round > 1 ? ` · Round ${extra.round}` : ''}</div>${factHtml}
<div class="counts"><div><b style="color:#C2321F">${open.filter((f) => f.severity === 'critical').length}</b><span class="muted">Critical open</span></div><div><b style="color:#D9690B">${
    open.filter((f) => f.severity === 'major').length
  }</b><span class="muted">Major open</span></div><div><b>${open.filter((f) => f.severity === 'minor').length}</b><span class="muted">Minor open</span></div><div><b style="color:#8A6410">${fixed}</b><span class="muted">Fixed</span></div></div>
${summary}${index}${sections.join('')}${
    passedAll.length
      ? `<section class="appendix"><h2>What was checked and passed</h2><table><tbody>${passedAll
          .map((p) => `<tr><td class="n ok">✓</td><td><b>${esc(p.title)}</b><div class="muted">${esc(p.detail)}${p.page ? ` · sheet ${esc(review.sheets.find((x) => x.page === p.page)?.sheetNumber ?? String(p.page))}` : ''}</div></td><td class="muted">${esc(p.code)}</td></tr>`)
          .join('')}</tbody></table></section>`
      : ''
  }
<footer>${extra.firm?.firm ? `Prepared by ${esc(extra.firm.firm)}${extra.firm.license ? `, Lic. ${esc(extra.firm.license)}` : ''} with Golden Permit. ` : ''}${esc(extra.checkedAgainst ?? codeEditionText(review.sheets))}${extra.guard ? '' : review.jurisdiction === 'City of San José, CA' ? ' and the City of San José plan-set instructions' : ''}. Lists items a plan reviewer is likely to flag and items we could not check; it doesn’t say the plans comply. The building department makes the final determination.</footer></main></body></html>`
}

type DL = { save: (r: { filename: string; data: string | Blob | Uint8Array }) => Promise<unknown> }

export async function saveFile(filename: string, data: string | Blob): Promise<'saved' | 'declined' | 'unavailable'> {
  const claude = (window as unknown as { claude?: { use: (n: string) => Promise<DL | null> } }).claude
  if (claude?.use) {
    const dl = await claude.use('downloads')
    if (!dl) return 'unavailable'
    try {
      await dl.save({ filename, data })
      return 'saved'
    } catch (e) {
      if ((e as { code?: string })?.code === 'declined') return 'declined'
      // Some viewers take bytes but not a Blob
      if (data instanceof Blob) {
        try {
          await dl.save({ filename, data: new Uint8Array(await data.arrayBuffer()) })
          return 'saved'
        } catch (e2) {
          return (e2 as { code?: string })?.code === 'declined' ? 'declined' : 'unavailable'
        }
      }
      return 'unavailable'
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'text/html' }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  return 'saved'
}
