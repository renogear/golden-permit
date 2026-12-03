import { use, type Sample } from './platform'
import { renderPage, type Source } from './pdf'
import type { Finding, Severity, SheetResult } from './types'

/*
  Second look by Claude: the sheet image goes to Claude with what the text rules
  already found, and Claude reports what a plan checker would see in the drawing
  itself (door swings, stairs, symbols, notes the text layer can't place).
  These are marked as Claude's read so nobody mistakes them for measured checks.
*/

export async function visionAvailable(): Promise<boolean> {
  const s = await use<Sample>('sample')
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
  const sample = await use<Sample>('sample')
  if (!sample) throw Object.assign(new Error('Claude isn’t available here.'), { code: 'not_granted' })
  const img = await sheetBlob(sheet, source)
  const already = existing.map((f) => `- ${f.code}: ${f.title}`).join('\n') || '- (none)'
  const prompt = `You are an experienced residential plan checker in ${jurisdiction}, reviewing one sheet of a permit plan set against the California Residential Code before it is submitted.

The image is the sheet. Automated text checks already reported:
${already}

Report up to 6 ADDITIONAL problems a city plan checker would likely write a correction comment for, that you can actually see on this sheet. Good examples: a door swinging into a required landing or over a step, a stair without dimensions, a bathroom with no window or exhaust fan noted, a missing smoke alarm symbol in a specific room, notes that contradict dimensions, a room whose label disagrees with its use, unlabeled walls, missing dimensions on a wall. Do not repeat the items above. Do not guess about things that aren't drawn on this sheet; if the sheet is not a floor plan or you cannot read it, return an empty list. Be specific to what is drawn.

Return JSON only, no prose:
{"findings":[{"title":"short plain sentence naming the room or element","severity":"critical|major|minor","code":"CRC section, e.g. CRC R311.3, or 'Plan submittal'","codeTitle":"section title","seen":"what is on the sheet","why":"why a reviewer would flag it, one or two sentences","fix":"what to change, one sentence","box":[x0,y0,x1,y1]}]}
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
      code: str(r.code, 40) || 'Plan check',
      codeTitle: str(r.codeTitle, 80) || 'Second look by Claude',
      measured: str(r.seen, 300) || undefined,
      why: str(r.why, 500) || 'Flagged on a visual read of the sheet.',
      fix: str(r.fix, 300) || 'Review this area of the sheet.',
      regions,
      ai: true,
    }
    return [f]
  })
}
