import type { Finding, Passed, Rect, SheetResult, TextItem } from './types'
import { briefEdition, briefSetbacks } from './brief'

/*
  Checks added Dec 3–4 (first shipped as patches to the built bundle, ported here unchanged in behavior):
  code edition by date, code references cited on the sheet, setbacks against the project brief,
  the crawlspace vent calc (CRC R408) and the whole-house ventilation rate (Title 24 §150.0(o)).
*/

type Add = (f: Omit<Finding, 'page'>) => void
type Pass = (p: Omit<Passed, 'page'>) => void

export const padRect = (t: Rect, p: number): Rect => ({ x: t.x - p, y: t.y - p, w: t.w + 2 * p, h: t.h + 2 * p })

export function boxOf(L: Rect[], p: number): Rect {
  const x = Math.min(...L.map((t) => t.x)), y = Math.min(...L.map((t) => t.y))
  return padRect({ x, y, w: Math.max(...L.map((t) => t.x + t.w)) - x, h: Math.max(...L.map((t) => t.y + t.h)) - y }, p)
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[^a-z'’])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())

/* California code edition: the project brief's application date wins; otherwise the latest date on the plans. */
/* Today's date (ISO). Tests and the eval pin it with globalThis.__gpToday so results don't drift with the calendar. */
export const todayISO = (): string => (globalThis as { __gpToday?: string }).__gpToday ?? new Date().toISOString().slice(0, 10)

/* California edition by application date (HSC §18938.5: the code in effect when the application is filed). */
export const caEditionOn = (iso: string) => (iso >= '2026-01-01' ? 2025 : iso >= '2023-01-01' ? 2022 : 2019)

/* Which California edition the review uses. This is a pre-submittal check: the application hasn't been filed,
   so the edition is the one in effect today. A project that already applied gives its date in the brief.
   (Dates printed on the plans are when they were drawn, not when the application is filed, so they don't decide it.) */
export function codeEdition(_sheets?: Pick<SheetResult, 'items'>[]): { y: number; dated: boolean; brief?: string } {
  const B = briefEdition()
  if (B) return { y: B.y, dated: true, brief: B.dateTxt }
  return { y: caEditionOn(todayISO()), dated: false }
}

export function codeEditionText(sheets?: Pick<SheetResult, 'items'>[]): string {
  const e = codeEdition(sheets)
  if (e.brief) return `Checked against the ${e.y} California codes, going by the ${e.brief} application date in your project brief`
  return `Checked against the ${e.y} California codes, the edition for applications filed today. Already applied under an earlier edition? Add the application date in the project brief`
}

/* A plan set for a new home that also has an ADU */
export function guessKind(sheets?: Pick<SheetResult, 'items'>[]): 'new-adu' | null {
  const t = (sheets || []).map((h) => (h.items || []).map((i) => i.str).join(' ')).join(' ').toUpperCase()
  return /\bADU\b|ACCESSORY DWELLING/.test(t) && /NEW (RESIDENCE|HOUSE|HOME|SINGLE)/.test(t) ? 'new-adu' : null
}

/* A room word used inside a note ("BEDROOM: provide…", or a label heading a paragraph), not a room label */
export function isNoteLabel(e: TextItem, a: TextItem[]): boolean {
  const h = e.h
  let b = 0
  for (const t of a) {
    if (t === e || t.vertical) continue
    const s = t.str.trim()
    if (Math.abs(t.y - e.y) < h * 0.6 && t.x >= e.x + e.w - 1 && t.x < e.x + e.w + h * 3 && /^[:\-–]|^[a-z]/.test(s)) return true
    if (t.y > e.y + h * 0.5 && t.y < e.y + h * 7 && Math.abs(t.x - e.x) < h * 1.5 && s.length > 18) b++
  }
  return b >= 2
}

/* The sheet refers to at least two other sheets by number (A2.2, E1.1…) */
export function refsOtherSheets(a: TextItem[], sheetNo?: string): boolean {
  return a.filter((t) => /^[A-Z]{1,2}\s?\d{1,2}\s?\.\s?\d{1,2}$/.test(t.str.trim()) && t.str.trim().replace(/\s/g, '') !== sheetNo).length >= 2
}

/* Large sheet number in the title-block corner, when there's no SHEET NUMBER label */
export function cornerSheetNo(a: TextItem[], W: number, H: number): string | undefined {
  const c = a.filter((t) => !t.vertical && /^[A-Z]{1,2}-?\d{1,2}(\.\d{1,2})?$/.test(t.str.trim()) && (t.x > W * 0.8 || t.y > H * 0.85))
  c.sort((x, y) => y.h - x.h)
  return c[0] && c[0].h >= 18 ? c[0].str.trim() : undefined
}

/* Window and door tags that carry the size (3050SH, 2868…) */
export function sizeTags(a: TextItem[]): TextItem[] {
  return a.filter((t) => /^\d{4,5}(LS|RS|SC|SH|SL|XO|OX|FX|DH|SKYLT|CSMT|AW|C)?$/.test(t.str.trim().replace(/\s/g, '')))
}

export function extraChecks(page: number, a: TextItem[], o: string, add: Add, pass: Pass) {
  const F = (n: string | number) => Number(String(n).replace(/,/g, ''))

  /* 1. Code editions cited on the sheet */
  const RE = /\b(2016|2019|2022|2025)\s*(?:CALIFORNIA\s+)?(CRC|CBC|CMC|CPC|CEC|CFC|CALGREEN|TITLE[- ]?24|BUILDING ENERGY|ENERGY CODE|RESIDENTIAL CODE|BUILDING CODE|MECHANICAL CODE|PLUMBING CODE|ELECTRICAL CODE)\b(\s*(?:R\d+(?:\.\d+)*|\d{3}(?:\.\d+)*|CHAPTER\s+\d+|CH\.?\s*\d+))?/g
  const H: { t: TextItem; y: number; c: string; ref: string; quote: string }[] = []
  for (const t of a) {
    const u = t.str.toUpperCase()
    let m: RegExpExecArray | null
    RE.lastIndex = 0
    while ((m = RE.exec(u))) {
      const c = m[2].replace(/TITLE[- ]?24|BUILDING ENERGY|ENERGY CODE/, 'Title 24').replace(/RESIDENTIAL CODE/, 'CRC').replace(/BUILDING CODE/, 'CBC').replace(/MECHANICAL CODE/, 'CMC').replace(/PLUMBING CODE/, 'CPC').replace(/ELECTRICAL CODE/, 'CEC')
      H.push({ t, y: Number(m[1]), c, ref: `${m[1]} ${c}${m[3] ? ' ' + m[3].trim().replace(/CHAPTER/, 'Ch.') : ''}`, quote: t.str.substr(m.index, m[0].length).trim() })
    }
  }
  if (H.length) {
    const BQ = briefEdition()
    const N = BQ ? BQ.y : caEditionOn(todayISO())
    const O = H.filter((h) => h.y < N)
    const nw = [...new Set(H.filter((h) => h.y === N).map((h) => `${N} ${h.c}`))]
    const WY = N === 2025
      ? 'Permits applied for from January 1, 2026 through December 31, 2028 are reviewed under the 2025 codes'
      : N === 2019
        ? 'Permits applied for from January 1, 2020 through December 31, 2022 were reviewed under the 2019 codes'
        : 'Permits applied for from January 1, 2023 through December 31, 2025 are reviewed under the 2022 codes'
    if (O.length) {
      const R = [...new Set(O.map((h) => h.ref))]
      const years = [...new Set(O.map((h) => h.y))].sort().join(' and ')
      add({
        id: `p${page}-code-edition`,
        topic: 'codeyear',
        severity: 'minor',
        title: `Notes cite the ${years} codes`,
        code: 'Plan submittal',
        codeTitle: 'Code edition',
        measured: `${R.length > 6 ? R.slice(0, 6).join(', ') + `, and ${R.length - 6} more` : R.join(', ')}.${nw.length ? ` The same sheet cites ${nw.join(', ')}.` : ''}${BQ ? ` Your project brief has an application date of ${BQ.dateTxt}.` : ''}`,
        required: BQ ? `References to the ${N} codes, the edition for your application date` : 'Every reference cites the code edition the permit is reviewed under',
        why: `California adopts new codes every three years, and section numbers move between editions. ${WY}, so a reviewer will ask for current references.`,
        fix: R.length > 3 ? `Change the ${R.length} references to the ${years} codes to the ${N} edition, and check section numbers that moved.` : `Change ${R.join(' and ')} to the ${N} edition.`,
        regions: O.map((h) => padRect(h.t, 5)),
        // the old citations themselves, so they can be underlined exactly
        evidence: [...new Set(O.map((h) => h.quote))],
      })
    } else pass({ id: `p${page}-code-edition`, title: 'Code editions', code: 'Plan submittal', detail: `All references cite ${N}${BQ ? ', the edition for your brief’s application date' : ''}` })
  }

  /* 1b. Setbacks labeled on the sheet vs the zoning minimums in the project brief */
  const SB = briefSetbacks()
  if (SB) {
    type Line = { y: number; x1: number; its: TextItem[]; s: string }
    const L: Line[] = []
    const srt = a.filter((t) => !t.vertical).slice().sort((p, q) => p.y - q.y || p.x - q.x)
    for (const t of srt) {
      const l = L.find((l) => Math.abs(l.y - t.y) < t.h * 0.5 && t.x >= l.x1 - 2 && t.x - l.x1 < t.h * 6)
      if (l) { l.its.push(t); l.s += ' ' + t.str; l.x1 = t.x + t.w } else L.push({ y: t.y, x1: t.x + t.w, its: [t], s: t.str })
    }
    const RA = /(\d{1,3})\s*['’′]\s*(?:-?\s*(\d{1,2})\s*["”″])?\s*(?:MIN\.?\s*)?(FRONT|REAR|STREET SIDE|INTERIOR SIDE|SIDE)\s+(?:YARD\s+)?SETBACK/
    const RB = /(FRONT|REAR|SIDE)\s+(?:YARD\s+)?SETBACK\s*[:=]?\s*(\d{1,3})\s*['’′]\s*(?:-?\s*(\d{1,2})\s*["”″])?/
    type K = 'front' | 'side' | 'rear'
    const G: { k: K; val: number; txt: string; l: Line }[] = []
    for (const l of L) {
      const u = l.s.toUpperCase().replace(/\s+/g, ' ')
      let m = RA.exec(u)
      let w: string, f: number, i: number
      if (m) { w = m[3]; f = +m[1]; i = +(m[2] || 0) } else if ((m = RB.exec(u))) { w = m[1]; f = +m[2]; i = +(m[3] || 0) } else continue
      G.push({ k: /REAR/.test(w) ? 'rear' : /SIDE/.test(w) ? 'side' : 'front', val: f + i / 12, txt: `${f}'-${i}"`, l })
    }
    const fm = (n: number) => {
      let f = Math.floor(n), i = Math.round((n - f) * 12)
      if (i === 12) { f++; i = 0 }
      return `${f}'-${i}"`
    }
    const lab = { front: 'Front', side: 'Side', rear: 'Rear' }
    for (const k of ['front', 'side', 'rear'] as K[]) {
      const mn = SB[k], g = G.filter((g) => g.k === k)
      if (!mn || !g.length) continue
      const bad = g.filter((g) => g.val + 1e-6 < mn)
      if (bad.length) add({
        id: `p${page}-setback-${k}`,
        topic: 'setback',
        severity: 'major',
        title: `${lab[k]} setback is less than the zoning minimum in your brief`,
        code: 'Zoning',
        codeTitle: `${lab[k]} setback`,
        measured: `Sheet shows ${bad.map((b) => b.txt).join(', ')} ${k} setback`,
        required: `At least ${fm(mn)}${SB.district ? ` in ${SB.district}` : ''}, as entered in your project brief`,
        why: `The minimum comes from the zoning numbers you entered in your project brief. If those are right, zoning review will send this back.${SB.ca && k !== 'front' && /adu/.test(SB.kind || '') ? ' If this dimension is for a new-construction ADU, California caps the side and rear setback a city can require at 4 feet (Gov. Code §66314(d)(7)).' : ''}`,
        fix: `Check the dimension and the district standard. If both are right, move the wall to ${fm(mn)} or more, or confirm an exception applies.`,
        regions: bad.map((b) => boxOf(b.l.its, 6)),
      })
      else pass({ id: `p${page}-setback-${k}`, title: `${lab[k]} setback`, code: 'Zoning', detail: `${g.map((g) => g.txt).join(', ')} meets the ${fm(mn)} minimum in your brief` })
    }
  }

  /* 2. Crawlspace vent calc: gross face size vs net free area (CRC R408) */
  const VR = /\((\d+)\)\s*(\d+(?:\.\d+)?)\s*["”″]?\s*[xX×]\s*(\d+(?:\.\d+)?)\s*["”″]?\s*(?:[A-Z.]+\s+)*VENTS?\s*=\s*(\d+(?:\.\d+)?)\s*S\.?\s?F/i
  const QR = /([\d,]+)\s*S\.?\s?F\.?\s*(?:[A-Z]+\s*)?\/\s*150\s*=\s*(\d+(?:\.\d+)?)\s*S\.?\s?F/i
  const C: { n: number; w: number; h: number; got: number; area: number; need: number; name: string; its: TextItem[] }[] = []
  for (const t of a) {
    const m = t.str.match(VR)
    if (!m) continue
    const q = a.filter((r) => r !== t && r.y < t.y && t.y - r.y < t.h * 4 && Math.abs(r.x - t.x) < t.h * 6 && QR.test(r.str)).sort((x, y) => y.y - x.y)[0]
    if (!q) continue
    const qm = q.str.match(QR)!
    const hd = a.filter((r) => r.y < q.y && q.y - r.y < q.h * 2.2 && Math.abs(r.x - q.x) < q.h * 4 && /^[A-Z][A-Z ]{1,20}:$/.test(r.str.trim())).sort((x, y) => y.y - x.y)[0]
    C.push({
      n: F(m[1]), w: F(m[2]), h: F(m[3]), got: F(m[4]), area: F(qm[1]), need: F(qm[2]),
      name: hd ? ((x) => (/^[A-Z]{2,4}$/.test(x) ? x : titleCase(x)))(hd.str.trim().replace(/:$/, '')) : 'Under-floor area',
      its: [t, q, ...(hd ? [hd] : [])],
    })
  }
  if (C.length && !/NET FREE|N\.F\.A|\bNFA\b|NET AREA/.test(o)) {
    const G = C.filter((c) => Math.abs((c.n * c.w * c.h) / 144 - c.got) < 0.2)
    if (G.length) {
      const L = G.map((c) => ({ ...c, face: c.w * c.h, per: (c.need * 144) / c.n })).sort((x, y) => y.per / y.face - x.per / x.face)
      const k = L[0]
      add({
        id: `p${page}-r408-vents`,
        topic: 'vents',
        severity: 'major',
        title: 'Crawlspace vents are counted at their full face size',
        code: 'CRC R408',
        codeTitle: 'Under-floor ventilation',
        measured: L.map((c) => `${c.name}: ${c.n} vents × ${c.w}"×${c.h}" = ${c.got} sq ft gross, ${c.need} sq ft required`).join('. '),
        required: '1 sq ft of net vent area for every 150 sq ft of under-floor area',
        why: `The code counts the net free area of each vent, not its face size, and the 1/4" mesh over the opening blocks part of it. To reach ${k.need} sq ft with ${k.n} vents, each would need ${Math.round(k.per)} of its ${k.face} sq in open (${Math.round((k.per / k.face) * 100)}%). Screened vents this size list far less, so the ${k.name.toLowerCase()} is likely short unless a Class I vapor retarder covers the ground (then 1 sq ft per 1,500 applies).`,
        fix: "Redo the calc with the specified vent's net free area from the manufacturer and add vents to cover the difference, or note a Class I vapor retarder over the ground.",
        regions: L.map((c) => boxOf(c.its, 9)),
        evidence: L.map((c) => c.its[0].str.match(VR)![0].trim()),
      })
    } else pass({ id: `p${page}-r408-vents`, title: 'Crawlspace ventilation', code: 'CRC R408', detail: 'Vent calc shown' })
  }

  /* 3. Whole-house ventilation rate: old 1 cfm/100 sq ft formula */
  const QV = /\(\s*([\d,]+)\s*S\.?\s?F\.?\s*\/\s*100\s*\)\s*\+\s*\[?\s*\(\s*(\d+)\s*\+\s*1\s*\)\s*[xX×*]\s*7\.5\s*\]?\s*=\s*(\d+(?:\.\d+)?)\s*CFM/i
  for (const t of a) {
    const m = t.str.match(QV)
    if (!m) continue
    const A = F(m[1]), B = F(m[2]), was = F(m[3]), q = 0.03 * A + 7.5 * (B + 1)
    const fmm = o.match(/PROVIDES\s+(\d+)\s*CFM/)
    const fan = fmm ? F(fmm[1]) : null
    const ok = fan != null && fan >= q
    const ft = fmm ? a.find((r) => /PROVIDES\s+\d+\s*CFM/i.test(r.str)) : null
    const adu = /\bADU\b|ACCESSORY DWELLING/.test(o)
    add({
      id: `p${page}-150o-rate`,
      topic: 'ventrate',
      severity: ok ? 'minor' : 'major',
      title: 'Ventilation calc uses an old formula',
      code: 'Title 24 §150.0(o)',
      codeTitle: 'Whole-house ventilation',
      measured: `(${A.toLocaleString('en-US')} sq ft ÷ 100) + (${B}+1) × 7.5 = ${Math.round(was)} CFM`,
      required: `With the calc’s own numbers: 0.03 × ${A.toLocaleString('en-US')} + 7.5 × (${B}+1) = ${Math.round(q)} CFM (Equation 150.0-B)`,
      why: `The calc uses 1 cfm per 100 sq ft, from older editions of ASHRAE 62.2. The current Energy Code uses 3 cfm per 100 sq ft.${adu ? ` This project includes an ADU: if the ${A.toLocaleString('en-US')} sq ft covers both units, each dwelling unit needs its own calc, so both numbers would change.` : ''}${ok ? ` The ${fan} CFM fan shown still covers ${Math.round(q)} CFM, so only the calc needs fixing.` : fan != null ? ` The ${fan} CFM fan shown falls short of ${Math.round(q)} CFM.` : ''}`,
      fix: `Redo the calc as 0.03 × floor area + 7.5 × (bedrooms + 1)${adu ? ', once for each dwelling unit' : ''}. With the numbers shown, that is ${Math.round(q)} CFM${ok ? '' : '; size the fan to match'}.`,
      regions: [padRect(t, 9), ...(ft && ft !== t ? [padRect(ft, 9)] : [])],
      evidence: [t.str.match(QV)![0].trim(), ...(ft && ft !== t && !ok ? [ft.str.match(/PROVIDES\s+\d+\s*CFM/i)![0]] : [])],
    })
    break
  }
}
