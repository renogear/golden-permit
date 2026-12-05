/*
  Phase 3: AI that adds without guessing.
  - Runs server-side on sheet tiles rendered at >= 150 DPI, with the structured plan set (rooms, schedules,
    notes, what the rules already found and what they couldn't check) as input.
  - Every AI finding must return a bounding box and the exact text or symbol it relied on.
  - A verifier drops findings without visible evidence: the quoted text must be on the sheet near the box,
    or a second look at the cropped box must confirm it.
  - AI never produces a PASS. Answers to NEEDS REVIEW questions come back labeled as the AI's answer.
*/
export type Box = { x: number; y: number; w: number; h: number }
export type Tile = { page: number; sheet: string; box: Box; dpi: number; image: string /* base64 JPEG */ }
export type PlanSetInput = {
  jurisdiction: string
  code: string
  sheets: { page: number; sheet: string; kind?: string; rooms: string[]; text: { str: string; box: Box }[]; findings: string[]; notChecked: string[] }[]
  questions?: { id: string; page: number; question: string; box?: Box }[]
}
export type Candidate = { page: number; title: string; code?: string; severity?: 'critical' | 'major' | 'minor'; box: Box | null; evidence: string; why?: string; fix?: string; confidence?: number; claimsPass?: boolean }
export type Answer = { id: string; answer: string; evidence: string; box: Box | null; confidence?: number }
export type VisionProvider = {
  name: string
  ask(tile: Tile, input: PlanSetInput): Promise<{ findings: Candidate[]; answers: Answer[] }>
  /* second pass: does the cropped region show what the candidate claims? */
  confirm?(tile: Tile, c: Candidate): Promise<boolean>
}
export type VisionResult = { kept: (Candidate & { ai: true; verdict: 'FAIL' | 'NEEDS_REVIEW'; verifiedBy: 'text' | 'second-look' })[]; dropped: { candidate: Candidate; reason: string }[]; answers: (Answer & { ai: true; label: string })[]; calls: number }

export const MIN_DPI = 150

/* Tiles covering a sheet (in PDF points) with overlap, sized so each renders at `dpi` within maxPx */
export function tileGrid(W: number, H: number, dpi = MIN_DPI, maxPx = 1600, overlap = 0.08): Box[] {
  const side = (maxPx / dpi) * 72 // points per tile side at this DPI
  const step = side * (1 - overlap)
  const out: Box[] = []
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) out.push({ x, y, w: Math.min(side, W - x), h: Math.min(side, H - y) })
  return out
}

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9'"]/g, '')
const inside = (b: Box, t: Box) => b.w > 0 && b.h > 0 && b.x >= t.x - 2 && b.y >= t.y - 2 && b.x + b.w <= t.x + t.w + 2 && b.y + b.h <= t.y + t.h + 2
const near = (a: Box, b: Box, pad: number) => a.x < b.x + b.w + pad && a.x + a.w > b.x - pad && a.y < b.y + b.h + pad && a.y + a.h > b.y - pad

export async function aiVision(p: VisionProvider, body: { tiles: Tile[]; input: PlanSetInput }): Promise<VisionResult> {
  const kept: VisionResult['kept'] = [], dropped: VisionResult['dropped'] = [], answers: VisionResult['answers'] = []
  let calls = 0
  for (const tile of body.tiles) {
    if (tile.dpi < MIN_DPI) { dropped.push({ candidate: { page: tile.page, title: '(tile)', box: null, evidence: '' }, reason: `tile rendered at ${tile.dpi} DPI, below ${MIN_DPI}` }); continue }
    const res = await p.ask(tile, body.input)
    calls++
    const sheet = body.input.sheets.find((s) => s.page === tile.page)
    for (const c of res.findings) {
      if (c.claimsPass) { dropped.push({ candidate: c, reason: 'AI findings never count as a pass' }); continue }
      if (!c.box || !inside(c.box, tile.box)) { dropped.push({ candidate: c, reason: 'no bounding box on this tile' }); continue }
      if (!c.evidence?.trim()) { dropped.push({ candidate: c, reason: 'no quoted text or symbol' }); continue }
      const q = norm(c.evidence)
      const onSheet = !!sheet && q.length >= 2 && sheet.text.some((t) => near(t.box, c.box!, 24) && (norm(t.str).includes(q) || q.includes(norm(t.str))) && norm(t.str).length >= 2)
      let by: 'text' | 'second-look' | null = onSheet ? 'text' : null
      if (!by && p.confirm) { calls++; if (await p.confirm(tile, c)) by = 'second-look' }
      if (!by) { dropped.push({ candidate: c, reason: 'evidence not visible at the box (not in the sheet text, second look did not confirm)' }); continue }
      kept.push({ ...c, ai: true, verdict: (c.confidence ?? 0) >= 0.8 && by === 'text' ? 'FAIL' : 'NEEDS_REVIEW', verifiedBy: by })
    }
    for (const a of res.answers) if (a.evidence?.trim()) answers.push({ ...a, ai: true, label: `${p.name}’s answer` })
  }
  return { kept, dropped, answers, calls }
}

/* Anthropic provider. Only constructed when ANTHROPIC_API_KEY is set; nothing here runs without it. */
export function anthropicProvider(key: string, model = process.env.GP_VISION_MODEL ?? 'claude-opus-4-5'): VisionProvider {
  const call = async (content: unknown[]) => {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 2000, messages: [{ role: 'user', content }] }),
    })
    if (!r.ok) throw Object.assign(new Error(`AI provider error ${r.status}`), { code: 'provider_error' })
    const j = (await r.json()) as { content: { type: string; text?: string }[] }
    const t = j.content.find((c) => c.type === 'text')?.text ?? '{}'
    return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1) || '{}')
  }
  return {
    name: 'Claude',
    async ask(tile, input) {
      const s = input.sheets.find((x) => x.page === tile.page)
      const qs = (input.questions ?? []).filter((q) => q.page === tile.page)
      const prompt = `You review one tile of a permit plan sheet (${s?.sheet ?? tile.page}, a ${s?.kind ?? 'sheet'}) under ${input.code} in ${input.jurisdiction}.
The tile covers sheet points x ${tile.box.x.toFixed(0)}–${(tile.box.x + tile.box.w).toFixed(0)}, y ${tile.box.y.toFixed(0)}–${(tile.box.y + tile.box.h).toFixed(0)}.
Rules already found: ${s?.findings.join('; ') || 'none'}. Could not check: ${s?.notChecked.join('; ') || 'none'}. Rooms read: ${s?.rooms.join(', ') || 'none'}.
Report only problems you can SEE on this tile that a plan checker would write a correction for. Never report that something passes.
For each: "box" in sheet points within the tile, and "evidence" = the exact text or symbol you relied on, copied as printed.
${qs.length ? `Also answer these questions if this tile shows the answer: ${qs.map((q) => `[${q.id}] ${q.question}`).join(' ')}` : ''}
Return JSON only: {"findings":[{"title":"","code":"","severity":"major","box":{"x":0,"y":0,"w":0,"h":0},"evidence":"","why":"","fix":"","confidence":0.0}],"answers":[{"id":"","answer":"","evidence":"","box":null,"confidence":0.0}]}`
      const out = await call([{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: tile.image } }, { type: 'text', text: prompt }])
      return { findings: (out.findings ?? []).map((f: Candidate) => ({ ...f, page: tile.page })), answers: out.answers ?? [] }
    },
    async confirm(tile, c) {
      const out = await call([{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: tile.image } }, { type: 'text', text: `Within sheet box ${JSON.stringify(c.box)} on this tile, is "${c.evidence}" visibly present, supporting: "${c.title}"? Reply JSON {"visible": true|false}.` }])
      return out.visible === true
    },
  }
}
