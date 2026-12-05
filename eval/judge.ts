/*
  Semantic matching of a city's correction comment to an engine finding.
  Tier 1: keyword topics (src/lib/compare.ts), always on.
  Tier 2: an LLM judge with a fixed rubric, read from a cache file. Live calls are off: this project runs
  locally with no paid services until a key is added. To fill the cache, run a judge offline with RUBRIC and
  write { [key]: { match: boolean, why: string } } to eval/cache/judge.json.
*/
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

export const RUBRIC = `You compare one plan-review correction comment with one automated pre-check finding.
Answer match=true only if fixing the finding would resolve the comment, or the finding flags the same missing or
non-compliant item on the same element. Same topic but a different element (another room, another sheet) is false.
A finding that says something could not be checked is false. Reply JSON: {"match": boolean, "why": "<one sentence>"}.`

const CACHE = 'eval/cache/judge.json'
let cache: Record<string, { match: boolean; why: string }> | null = null
export const judgeKey = (comment: string, finding: string) => createHash('sha256').update(RUBRIC + '\u0000' + comment + '\u0000' + finding).digest('hex').slice(0, 24)

export function judged(comment: string, finding: string): { match: boolean; why: string } | null {
  if (!cache) cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {}
  return cache![judgeKey(comment, finding)] ?? null
}
