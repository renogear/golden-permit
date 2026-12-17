/*
  The drafter's own marks on a review. "Fixed" and "Not an issue" stay separate: a dismissal is a judgment that the
  finding is wrong or doesn't apply, not a correction, and neither one is re-checked until a revised set is uploaded.
*/
import type { Finding, Note, Status } from './types'

export type Progress = { total: number; open: number; fixed: number; dismissed: number }

export function progress(findings: Finding[], statuses: Record<string, Status>): Progress {
  const of = (f: Finding) => statuses[f.id] ?? 'open'
  const fixed = findings.filter((f) => of(f) === 'fixed').length
  const dismissed = findings.filter((f) => of(f) === 'dismissed').length
  return { total: findings.length, open: findings.length - fixed - dismissed, fixed, dismissed }
}

/** One-tap reasons offered after "Not an issue". Saved as an ordinary note, so they travel with the review and report. */
export const DISMISS_REASONS = ['Shown on another sheet', 'Doesn’t apply to this project', 'Misread the drawing', 'Covered by a note or detail'] as const

const PREFIX = 'Not an issue: '
export const reasonNote = (r: string) => `${PREFIX}${r}`
export const hasReason = (notes: Note[]) => notes.some((n) => n.text.startsWith(PREFIX))
