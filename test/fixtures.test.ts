/* Regression gate: every planted violation is FAIL, NEEDS REVIEW or NOT CHECKED; never PASS or missing. */
import { describe, expect, it } from 'vitest'
import { runAll } from '../eval/fixtures'

describe('fixtures: no silent passes', async () => {
  const r = await runAll()
  for (const f of [...r.fixtures, ...r.synth]) {
    it(f.name, () => {
      expect(f.violations.filter((v) => !v.ok).map((v) => `${v.id}=${v.verdict}`)).toEqual([])
      expect(f.falsePositives).toEqual([])
      expect(f.countProblems).toEqual([])
      expect(f.guardOk).not.toBe(false)
    })
  }
})
