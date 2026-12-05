import { closeEngine, runPlan } from './engine'
import { outcomes } from './outcomes'
const r = await runPlan(process.argv[2], { juris: process.argv[3] })
if (r.derived.guard) console.log('GUARD:', r.derived.guard.message, '|', r.derived.guard.reason)
console.log('EDITION:', r.derived.edition, '| sheets:', r.derived.sheets.map((s) => `${s.sheetNumber ?? s.page}=${s.kind}`).join(' '))
for (const o of outcomes(r)) console.log(o.verdict.padEnd(12), o.rule.padEnd(18), o.subject.slice(0, 15).padEnd(15), o.sheet.slice(0, 14).padEnd(14), o.cited ? '' : 'UNCITED', o.detail.slice(0, 100))
await closeEngine()
