/* Metering is real; billing is a stub. No payment provider is wired until one is chosen. */
import type { Db } from './db'

export type BillingProvider = { reportUsage(org: string, kind: 'plan_set' | 'ai_call', quantity: number): Promise<void> }
export const noBilling: BillingProvider = { async reportUsage() {} }

export async function meter(db: Db, billing: BillingProvider, org: string, kind: 'plan_set' | 'ai_call', quantity = 1) {
  await db.query('insert into usage (org_id, kind, quantity) values ($1, $2, $3)', [org, kind, quantity])
  await billing.reportUsage(org, kind, quantity)
}
export async function usageSince(db: Db, org: string, since: Date) {
  return db.query<{ kind: string; total: number }>('select kind, sum(quantity)::int as total from usage where org_id = $1 and at >= $2 group by kind', [org, since.toISOString()])
}
