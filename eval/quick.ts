import { closeEngine, runPlan } from './engine'
import { outcomes } from './outcomes'
const f = process.argv[2]
const r = await runPlan(f)
for (const o of outcomes(r)) console.log(o.verdict.padEnd(12), o.rule.padEnd(18), o.subject.padEnd(16), o.sheet.padEnd(5), o.detail.slice(0, 90))
await closeEngine()
