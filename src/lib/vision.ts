import { codeEdition } from './checks-extra'
import { use as platformCapability, type Sample } from './platform'
import { API, backendOn, me } from './backend'
import { ruleOf } from '../rules'
import { renderPage, type Source } from './pdf'
import type { Finding, Severity, SheetResult } from './types'

/*
  Second look by Claude: the sheet image goes to Claude with what the text rules
  already found, and Claude reports what a plan checker would see in the drawing
  itself (door swings, stairs, symbols, notes the text layer can't place).
  These are marked as Claude's read so nobody mistakes them for measured checks.
*/

export async function visionAvailable(): Promise<boolean> {
  if (backendOn()) return !!(await me())?.ai
  const s = await platformCapability<Sample>('sample')
  if (!s) return false
  try {
    const l = await s.limits()
    return !!l.images
  } catch {
    return false
  }
}

async function sheetBlob(sheet: SheetResult, source: Source): Promise<Blob> {
  const longest = Math.max(sheet.width, sheet.height)
  const scale = Math.min(2.2, 1800 / longest)
  const c = document.createElement('canvas')
  if (source.kind === 'pdf') await renderPage(source.doc, sheet.page, c, scale)
  else {
    c.width = Math.round(sheet.width * scale)
    c.height = Math.round(sheet.height * scale)
    const img = new Image()
    img.src = source.url
    await img.decode()
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(img, 0, 0, c.width, c.height)
  }
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not prepare the sheet image.'))), 'image/jpeg', 0.85))
}

type Raw = { title?: unknown; severity?: unknown; code?: unknown; codeTitle?: unknown; seen?: unknown; why?: unknown; fix?: unknown; box?: unknown }

const str = (v: unknown, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export async function claudeReview(
  sheet: SheetResult,
  source: Source,
  existing: Finding[],
  jurisdiction: string,
  signal?: AbortSignal,
): Promise<Finding[]> {
  if (backendOn()) return serverReview(sheet, source, existing, jurisdiction, signal)
  const sample = await platformCapability<Sample>('sample')
  if (!sample) throw Object.assign(new Error('Claude isn’t available here.'), { code: 'not_granted' })
  const img = await sheetBlob(sheet, source)
  const already = existing.map((f) => `- ${f.code}: ${f.title}`).join('\n') || '- (none)'
  const ctx = codeContext(jurisdiction)
  const prompt = `You are an experienced residential plan checker in ${jurisdiction}, reviewing one sheet of a permit plan set against the ${ctx.code} before it is submitted. ${ctx.sections}

The image is the sheet. Automated text checks already reported:
${already}

Report up to 6 ADDITIONAL problems a city plan checker would likely write a correction comment for, that you can actually see on this sheet. Good examples: a door swinging into a required landing or over a step, a stair without dimensions, a bathroom with no window or exhaust fan noted, a missing smoke alarm symbol in a specific room, notes that contradict dimensions, a room whose label disagrees with its use, unlabeled walls, missing dimensions on a wall. Do not repeat the items above. Do not guess about things that aren't drawn on this sheet; if the sheet is not a floor plan or you cannot read it, return an empty list. Be specific to what is drawn.

Return JSON only, no prose:
{"findings":[{"title":"short plain sentence naming the room or element","severity":"critical|major|minor","code":"CRC section in the edition named above, or 'Plan submittal'","codeTitle":"section title","seen":"what is on the sheet","why":"why a reviewer would flag it, one or two sentences","fix":"what to change, one sentence","box":[x0,y0,x1,y1]}]}
box is the area on the image, as fractions of image width and height from the top-left (0 to 1). Use null if it applies to the whole sheet.`

  const out = (await sample.json(prompt, { images: [img], modelTier: 'complex', signal })) as { findings?: Raw[] } | null
  const list = Array.isArray(out?.findings) ? out!.findings.slice(0, 6) : []
  const W = sheet.width
  const H = sheet.height
  return list.flatMap((r, i) => {
    const title = str(r.title, 140)
    if (!title) return []
    const sev: Severity = r.severity === 'critical' || r.severity === 'major' ? r.severity : 'minor'
    const b = Array.isArray(r.box) && r.box.length === 4 && r.box.every((n) => typeof n === 'number' && n >= 0 && n <= 1) ? (r.box as number[]) : null
    const regions =
      b && b[2] > b[0] && b[3] > b[1]
        ? [{ x: b[0] * W, y: b[1] * H, w: Math.max(18, (b[2] - b[0]) * W), h: Math.max(18, (b[3] - b[1]) * H) }]
        : []
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)
    const f: Finding = {
      id: `p${sheet.page}-ai-${i}-${slug}`,
      topic: 'vision',
      page: sheet.page,
      severity: sev,
      title,
      code: 'Plan check',
      codeTitle: 'Second look by Claude',
      measured: str(r.seen, 300) || undefined,
      why: (str(r.why, 500) || 'Flagged on a visual read of the sheet.') + suggested(str(r.code, 40), ctx),
      fix: str(r.fix, 300) || 'Review this area of the sheet.',
      regions,
      ai: true,
    }
    return [f]
  })
}

/* ---------- Phase 3: server-side vision on tiles (backend mode) ---------- */
const TILE_DPI = 150, TILE_PX = 1600

async function tiles(sheet: SheetResult, source: Source) {
  if (source.kind !== 'pdf') throw Object.assign(new Error('Tiled review needs the PDF; images are read at their own resolution.'), { code: 'not_granted' })
  const full = document.createElement('canvas')
  const k = TILE_DPI / 72
  await renderPage(source.doc, sheet.page, full, k)
  const side = (TILE_PX / TILE_DPI) * 72, step = side * 0.92
  const out: { page: number; sheet: string; box: { x: number; y: number; w: number; h: number }; dpi: number; image: string }[] = []
  for (let y = 0; y < sheet.height; y += step)
    for (let x = 0; x < sheet.width; x += step) {
      const box = { x, y, w: Math.min(side, sheet.width - x), h: Math.min(side, sheet.height - y) }
      const c = document.createElement('canvas')
      c.width = Math.round(box.w * k); c.height = Math.round(box.h * k)
      c.getContext('2d')!.drawImage(full, box.x * k, box.y * k, c.width, c.height, 0, 0, c.width, c.height)
      out.push({ page: sheet.page, sheet: sheet.sheetNumber ?? `P${sheet.page}`, box, dpi: TILE_DPI, image: c.toDataURL('image/jpeg', 0.85).split(',')[1] })
    }
  return out
}

/* The code the AI reviews against, named with its edition, and how its sections are numbered.
   The AI's section numbers are never shown as citations: they appear as a suggestion to confirm. */
function codeContext(jurisdiction: string): { code: string; sections: string } {
  if (jurisdiction.endsWith(', FL')) return { code: 'Florida Building Code, Residential', sections: '' }
  const ed = codeEdition().y
  return {
    code: `${ed} California Residential Code`,
    sections:
      ed >= 2025
        ? 'The 2025 CRC renumbered Chapter 3: smoke alarms R310, carbon monoxide alarms R311, minimum room areas R312, ceiling height R313, means of egress (doors, landings, hallways, stairs) R318, emergency escape openings R319, glazing R324, light and ventilation R325.'
        : 'This edition numbers Chapter 3 as: light and ventilation R303, minimum room areas R304, ceiling height R305, glazing R308, emergency escape openings R310, means of egress R311, smoke alarms R314, carbon monoxide alarms R315.',
  }
}
const suggested = (code: string, ctx: { code: string }) => (code && !/^plan (check|submittal)$/i.test(code) ? ` Claude suggests ${code}; confirm the section in the ${ctx.code} before citing it.` : '')

async function serverReview(sheet: SheetResult, source: Source, existing: Finding[], jurisdiction: string, signal?: AbortSignal): Promise<Finding[]> {
  // NEEDS REVIEW items become questions for the AI; its answers come back labeled as its answers
  const questions = existing.filter((f) => f.verdict === 'NEEDS_REVIEW').slice(0, 8).map((f) => ({ id: f.id, page: sheet.page, question: `${f.title}. ${f.measured ?? ''} Is this a problem a plan reviewer would flag? Quote what you see.`, box: f.regions[0] }))
  const input = {
    jurisdiction, code: `${codeContext(jurisdiction).code}. ${codeContext(jurisdiction).sections}`.trim(),
    sheets: [{ page: sheet.page, sheet: sheet.sheetNumber ?? `P${sheet.page}`, kind: sheet.kind, rooms: sheet.rooms.map((r) => r.name), text: sheet.items.map((i) => ({ str: i.str, box: { x: i.x, y: i.y, w: i.w, h: i.h } })), findings: existing.map((f) => `${f.code}: ${f.title}`), notChecked: (sheet.notChecked ?? []).map((n) => `${n.title}: ${n.reason}`) }],
    questions,
  }
  const r = await fetch(`${API}/api/ai/vision`, { method: 'POST', credentials: 'include', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tiles: await tiles(sheet, source), input }) })
  if (!r.ok) throw Object.assign(new Error('AI review is off on this server.'), { code: r.status === 503 ? 'not_granted' : 'unavailable' })
  const out = (await r.json()) as { kept: { title: string; code?: string; severity?: Severity; box: { x: number; y: number; w: number; h: number }; evidence: string; why?: string; fix?: string; confidence?: number; verdict: 'FAIL' | 'NEEDS_REVIEW'; verifiedBy: string }[]; answers: { id: string; answer: string; evidence: string; label: string; box: { x: number; y: number; w: number; h: number } | null }[] }
  const found: Finding[] = out.kept.map((k, i) => ({
    id: `p${sheet.page}-ai-${i}-${k.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`, topic: 'vision', page: sheet.page, severity: k.severity ?? 'minor',
    title: k.title, code: 'Plan check', codeTitle: 'Claude’s read of the drawing', measured: `Seen: “${k.evidence}” (verified by ${k.verifiedBy === 'text' ? 'the sheet’s text' : 'a second look'})`,
    why: (str(k.why, 500) || 'Flagged on a visual read of the sheet.') + suggested(str(k.code, 40), codeContext(jurisdiction)), fix: str(k.fix, 300) || 'Review this area of the sheet.', regions: [k.box], ai: true, verdict: k.verdict, confidence: k.confidence, evidence: [k.evidence],
  }))
  const answered: Finding[] = out.answers.map((a, i) => {
    const q = existing.find((f) => f.id === a.id)
    return { id: `p${sheet.page}-ai-answer-${i}`, topic: 'vision', page: sheet.page, severity: 'minor', verdict: 'NEEDS_REVIEW', title: `${a.label}: ${q?.title ?? 'review item'}`, code: q ? ruleOf(q.id).rule : 'Plan check', codeTitle: a.label, measured: `${a.answer} (seen: “${a.evidence}”)`, why: 'An AI answer to an item the rules couldn’t settle. It never counts as a pass; confirm it.', fix: q?.fix ?? 'Confirm on the sheet.', regions: a.box ? [a.box] : q?.regions ?? [], ai: true, evidence: [a.evidence] }
  })
  return [...found, ...answered]
}
