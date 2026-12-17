/*
  npx tsx eval/gate.ts            check the last `npm run eval` against eval/gate.json; exit 1 if anything dropped
  npx tsx eval/gate.ts --update   raise the floor to the current numbers (do this in the PR that improves them)

  The floor only goes up. A drop in any number fails CI: fixtures, planted violations, passing fixtures,
  FAIL verdicts overall and per rule, and the synthetic-letter catch rate. Silent misses, false positives,
  guard errors and double counts must stay at 0.
  If a change deliberately moves a FAIL to NEEDS_REVIEW, lower gate.json by hand in that PR and say why.
*/
import { readFileSync, writeFileSync } from 'node:fs'

export type RuleRow = { planted: number; fail: number; review: number; notChecked: number; silent: number }
export type Summary = {
  fixtures: number; planted: number; fail: number; needsReview: number; notChecked: number; pass: number; missing: number
  silentMisses: number; falsePositives: number; guardWrong: number; countProblems: number; passingFixtures: number
  rules: Record<string, RuleRow>
}
export type Floor = { fixtures: number; planted: number; fail: number; letterPct: number; rules: Record<string, { planted: number; fail: number }> }

export function floorFrom(s: Summary, letterPct: number): Floor {
  return {
    fixtures: s.fixtures, planted: s.planted, fail: s.fail, letterPct,
    rules: Object.fromEntries(Object.entries(s.rules).sort(([a], [b]) => a.localeCompare(b)).map(([k, r]) => [k, { planted: r.planted, fail: r.fail }])),
  }
}

/** Every way the numbers got worse, in words. Empty means the gate passes. */
export function checkGate(s: Summary, letterPct: number, f: Floor): string[] {
  const out: string[] = []
  if (s.silentMisses) out.push(`${s.silentMisses} silent miss(es): a planted violation came back PASS or with no verdict`)
  if (s.falsePositives) out.push(`${s.falsePositives} false positive(s) on control fixtures`)
  if (s.guardWrong) out.push(`jurisdiction guard wrong on ${s.guardWrong} fixture(s)`)
  if (s.countProblems) out.push(`${s.countProblems} count problem(s) (double counts or a pass on a cross-reference)`)
  if (s.passingFixtures < s.fixtures) out.push(`${s.passingFixtures} of ${s.fixtures} fixtures pass`)
  if (s.fixtures < f.fixtures) out.push(`fixtures dropped from ${f.fixtures} to ${s.fixtures}`)
  if (s.planted < f.planted) out.push(`planted violations dropped from ${f.planted} to ${s.planted}`)
  if (s.fail < f.fail) out.push(`FAIL verdicts dropped from ${f.fail} to ${s.fail}`)
  for (const [rule, r] of Object.entries(f.rules)) {
    const now = s.rules[rule]
    if (!now) { out.push(`rule ${rule} no longer appears in the eval`); continue }
    if (now.planted < r.planted) out.push(`${rule}: planted dropped from ${r.planted} to ${now.planted}`)
    if (now.fail < r.fail) out.push(`${rule}: FAIL dropped from ${r.fail} to ${now.fail}`)
  }
  if (letterPct + 1e-9 < f.letterPct) out.push(`synthetic letter catch rate dropped from ${f.letterPct}% to ${letterPct}%`)
  return out
}

if (process.argv[1]?.endsWith('gate.ts')) {
  const latest = JSON.parse(readFileSync('eval/results/latest.json', 'utf8')) as { summary: { all: Summary } }
  const letters = JSON.parse(readFileSync('eval/results/letters-baseline.json', 'utf8')) as { synthetic: { pct: number } }
  const s = latest.summary.all, pct = letters.synthetic.pct
  if (process.argv.includes('--update')) {
    writeFileSync('eval/gate.json', JSON.stringify(floorFrom(s, pct), null, 1) + '\n')
    console.log('eval/gate.json updated')
  } else {
    const problems = checkGate(s, pct, JSON.parse(readFileSync('eval/gate.json', 'utf8')) as Floor)
    console.log(`eval gate: ${s.passingFixtures}/${s.fixtures} fixtures, ${s.planted} planted, ${s.fail} FAIL, ${s.silentMisses} silent, ${s.falsePositives} false positives, letters ${pct}%`)
    for (const p of problems) console.log('  DROP: ' + p)
    if (problems.length) process.exit(1)
    console.log('eval gate: no drop')
  }
}
