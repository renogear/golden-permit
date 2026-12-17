import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/*
  Words the app must not show: they tell a user the set is done or passed when the engine only knows that the
  drafter marked items, or that the checks it could run found nothing. See docs/UX-AUDIT.md, fix 2.
*/
const BANNED = [/\bSealed\b/, /cleared before submittal/i, /ready to submit/i, /every review is cleared/i, /\bchecks passed\b/i, /every item clear/i, /items cleared/i]
const ALLOWED = [/No checks passed yet/] // empty-state label for the Passed list, not a verdict

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : []
  })
}

describe('user-facing wording', () => {
  it('never claims the set is ready or passed', () => {
    const hits: string[] = []
    for (const f of files('src')) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const l = ALLOWED.reduce((s, a) => s.replace(a, ''), line)
        if (BANNED.some((b) => b.test(l))) hits.push(`${f}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(hits).toEqual([])
  })
})
