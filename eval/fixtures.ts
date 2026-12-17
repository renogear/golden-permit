/*
  npx tsx eval/fixtures.ts [--json out.json]
  Runs every fixture (reconstructed real-world look-alikes, the sample set, and the synthetic variants) and prints the scorecard.
*/
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { closeEngine, runPlan } from './engine'
import { labeling, outcomes } from './outcomes'
import { score, type Expect, type FixtureScore } from './score'

export async function runAll(): Promise<{ fixtures: FixtureScore[]; synth: FixtureScore[] }> {
  const fx = JSON.parse(readFileSync('test/fixtures/expectations.json', 'utf8')) as Expect[]
  const sy = (JSON.parse(readFileSync('test/fixtures/synth/out/manifest.json', 'utf8')) as Expect[]).map((m) => ({ ...m, file: join('test/fixtures/synth/out', m.file) }))
  const go = async (list: Expect[]) => {
    const out: FixtureScore[] = []
    for (const e of list) {
      const run = await runPlan(e.file, { juris: e.juris, kind: e.kind as never })
      const rooms = run.sheets.reduce((n, s) => n + s.rooms.length, 0)
      out.push(score(e, outcomes(run), labeling(run).guard, rooms, run.derived.pack))
    }
    return out
  }
  const fixtures = await go(fx)
  const synth = await go(sy)
  await closeEngine()
  return { fixtures, synth }
}

export function summarize(all: FixtureScore[]) {
  const v = all.flatMap((f) => f.violations)
  const by = (k: string) => v.filter((x) => x.verdict === k).length
  const rules: Record<string, { planted: number; fail: number; review: number; notChecked: number; silent: number }> = {}
  for (const x of v) {
    const r = (rules[x.rule] ??= { planted: 0, fail: 0, review: 0, notChecked: 0, silent: 0 })
    r.planted++
    if (x.verdict === 'FAIL') r.fail++
    else if (x.verdict === 'NEEDS_REVIEW') r.review++
    else if (x.verdict === 'NOT_CHECKED') r.notChecked++
    else r.silent++
  }
  return {
    fixtures: all.length, planted: v.length, fail: by('FAIL'), needsReview: by('NEEDS_REVIEW'), notChecked: by('NOT_CHECKED'), pass: by('PASS'), missing: by('MISSING'),
    silentMisses: all.reduce((n, f) => n + f.silentMisses, 0), falsePositives: all.reduce((n, f) => n + f.falsePositives.length, 0),
    guardWrong: all.filter((f) => f.guardOk === false).length, countProblems: all.reduce((n, f) => n + f.countProblems.length, 0),
    passingFixtures: all.filter((f) => f.violations.every((v) => v.ok) && !f.falsePositives.length && f.guardOk !== false && !f.countProblems.length).length, rules,
  }
}

if (process.argv[1]?.endsWith('fixtures.ts')) {
  const r = await runAll()
  for (const f of [...r.fixtures, ...r.synth]) {
    const bad = f.violations.filter((v) => !v.ok)
    const flag = bad.length || f.falsePositives.length || f.guardOk === false || f.countProblems.length ? 'FAIL' : 'ok  '
    console.log(`${flag} ${f.name.padEnd(26)} rooms ${String(f.roomsFound).padEnd(3)} silent ${f.silentMisses}  ${bad.map((b) => `${b.id}=${b.verdict}`).join(' ')}${f.guardOk === false ? '  GUARD' : ''}${f.falsePositives.length ? '  FP:' + f.falsePositives.length : ''}${f.countProblems.length ? '  COUNT:' + f.countProblems.length : ''}`)
  }
  const s = { fixtures: summarize(r.fixtures), synth: summarize(r.synth), all: summarize([...r.fixtures, ...r.synth]) }
  console.log(JSON.stringify({ fixtures: { ...s.fixtures, rules: undefined }, synth: { ...s.synth, rules: undefined } }, null, 1))
  const i = process.argv.indexOf('--json')
  if (i > 0) writeFileSync(process.argv[i + 1], JSON.stringify({ ...r, summary: s }, null, 1))
}
