/*
  npx tsx eval/letters.ts
  1. Synthetic letters: each synthetic plan gets a correction letter written from its planted violations.
     Reports the share of issued comments the engine would have caught (a FAIL on the same topic).
  2. Real comments: Seattle SDCI plan-review comments on single-family/duplex permits (public data).
     No plan sets are paired, so this measures topic coverage only: the share of real comments on a topic
     the engine has any check for. It is an upper bound on what could be caught, not a catch rate.
*/
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compare } from '../src/lib/compare'
import { closeEngine, runPlan } from './engine'
import { judged } from './judge'
import type { Expect } from './score'

const PHRASE: Record<string, (s: string) => string> = {
  'room-area': (s) => `${s} does not meet the 70 sq ft minimum habitable room area per CRC R304.1. Revise.`,
  'room-width': (s) => `${s}: habitable rooms shall be not less than 7 feet in any horizontal dimension (R304.2).`,
  'egress-size': (s) => `Provide net clear opening dimensions and sill height for the emergency escape and rescue opening in ${s}.`,
  'smoke-alarms': () => 'Show smoke alarm locations in each sleeping room and outside each sleeping area.',
  'co-alarms': () => 'Show carbon monoxide alarm locations outside sleeping areas.',
  'ceiling-height': (s) => `Ceiling height in ${s} is less than 7 feet. Revise per R305.1.`,
  'rooms-detected': () => '',
}

export async function syntheticLetters() {
  const sy = JSON.parse(readFileSync('test/fixtures/synth/out/manifest.json', 'utf8')) as Expect[]
  let issued = 0, caught = 0, judgedN = 0
  for (const m of sy) {
    const letter = m.violations.map((v) => PHRASE[v.rule]?.(v.subject ?? '') ?? '').filter(Boolean)
    const run = await runPlan(join('test/fixtures/synth/out', m.file))
    const findings = [...run.derived.setFindings, ...run.derived.sheets.flatMap((s) => s.findings)]
    for (const r of compare(letter.map((l, i) => `${i + 1}. ${l}`).join('\n'), findings)) {
      issued++
      const viaJudge = r.findings.map((f) => judged(r.comment, `${f.title}: ${f.measured ?? ''}`)).find((j) => j)
      if (viaJudge) judgedN++
      if (viaJudge ? viaJudge.match : r.findings.length > 0) caught++
    }
  }
  await closeEngine()
  return { issued, caught, pct: issued ? Math.round((caught / issued) * 1000) / 10 : 0, judgedByLLM: judgedN }
}

/* Minimal CSV reader for the Seattle export (quoted fields, embedded newlines) */
function* csv(text: string) {
  let row: string[] = [], f = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(f); f = '' }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); yield row; row = []; f = '' }
    else f += c
  }
  if (f || row.length) { row.push(f); yield row }
}

export function seattleCoverage(dir = '/home/claude/data/seattle') {
  const cf = join(dir, 'comments.csv'), mf = join(dir, 'permits_meta.csv')
  if (!existsSync(cf) || !existsSync(mf)) return null
  const sfr = new Set<string>()
  let first = true
  for (const r of csv(readFileSync(mf, 'utf8'))) { if (first) { first = false; continue } if (r[1] === 'Single Family/Duplex') sfr.add(r[0]) }
  const byType: Record<string, { n: number; covered: number }> = {}
  const topicN: Record<string, number> = {}
  let n = 0, covered = 0
  first = true
  for (const r of csv(readFileSync(cf, 'utf8'))) {
    if (first) { first = false; continue }
    if (!sfr.has(r[0]) || !r[6] || /reviewed for conformance with one or more of the following codes/i.test(r[6])) continue
    const [m] = compare(`1. ${r[6].replace(/\s+/g, ' ')}`, [])
    const t = (byType[r[4]] ??= { n: 0, covered: 0 })
    n++; t.n++
    if (m && m.topics.length) { covered++; t.covered++; for (const k of m.topics) topicN[k] = (topicN[k] ?? 0) + 1 }
  }
  return { comments: n, permits: sfr.size, onCheckedTopics: covered, pct: Math.round((covered / n) * 1000) / 10, byReviewType: byType, topics: Object.fromEntries(Object.entries(topicN).sort((a, b) => b[1] - a[1])) }
}

if (process.argv[1]?.endsWith('letters.ts')) {
  const syn = await syntheticLetters()
  const sea = seattleCoverage()
  console.log(JSON.stringify({ synthetic: syn, seattle: sea && { ...sea, byReviewType: Object.fromEntries(Object.entries(sea.byReviewType).sort((a, b) => b[1].n - a[1].n).slice(0, 8)) } }, null, 1))
  writeFileSync('eval/results/letters-baseline.json', JSON.stringify({ synthetic: syn, seattle: sea }, null, 1))
}
