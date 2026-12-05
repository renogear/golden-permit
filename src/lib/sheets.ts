import type { SheetKind, TextItem } from './types'

/*
  What a sheet is, from its title, then its number, then its content. Shown to the user, who can correct it.
  Checks that only make sense on a floor plan (room sizes, escape windows) run only on floor plans.
*/
const BY_TITLE: [RegExp, SheetKind][] = [
  [/COVER|TITLE SHEET|GENERAL (NOTES|INFORMATION)|SHEET INDEX/, 'cover'],
  [/SITE PLAN|PLOT PLAN/, 'site'],
  [/REFLECTED CEILING|\bRCP\b/, 'rcp'],
  [/FOUNDATION/, 'foundation'],
  [/FRAMING/, 'framing'],
  [/ROOF PLAN/, 'roof'],
  // a combined "1st floor & electrical plan" is a floor plan
  [/FLOOR PLAN|FLOOR (&|AND) ELECTRICAL|^PLAN$|LEVEL \d+ PLAN/, 'floor'],
  [/ELECTRICAL|LIGHTING PLAN|POWER PLAN/, 'electrical'],
  [/ELEVATION/, 'elevation'],
  [/SECTION/, 'section'],
  [/MECHANICAL|HVAC/, 'mechanical'],
  [/PLUMBING/, 'plumbing'],
  [/TITLE 24|ENERGY|CF1R|CALGREEN/, 'energy'],
  [/STRUCTURAL|SHEAR ?WALL/, 'structural'],
  [/DETAIL/, 'details'],
]
const BY_NUMBER: [RegExp, SheetKind][] = [
  [/^(A0|G|T\d|CS|CV)/, 'cover'], [/^(A1|C\d|L\d|SP)/, 'site'], [/^A2/, 'floor'], [/^A3/, 'elevation'], [/^A4/, 'section'], [/^A[5-9]/, 'details'],
  [/^E/, 'electrical'], [/^M/, 'mechanical'], [/^P/, 'plumbing'], [/^S/, 'structural'], [/^(T24|EN|T-24)/, 'energy'],
]

/* The drawing title when there's no SHEET TITLE label: the largest "…PLAN / ELEVATIONS / SECTIONS" text not in a sheet index */
export function drawingTitle(items: TextItem[]): string | undefined {
  const idx = items.find((i) => /^SHEET INDEX$/i.test(i.str.trim()))
  const c = items.filter((i) => !i.vertical && /(PLAN|ELEVATIONS?|SECTIONS?|DETAILS?)$/i.test(i.str.trim()) && i.str.trim().length < 40 && !(idx && i.y > idx.y && Math.abs(i.x - idx.x) < 200))
  c.sort((a, b) => b.h - a.h)
  return c[0]?.str.trim()
}

export function classifySheet(num: string | undefined, title: string | undefined, sizedRooms: number): SheetKind {
  const t = (title ?? '').toUpperCase()
  for (const [re, k] of BY_TITLE) if (re.test(t)) return k
  const n = (num ?? '').toUpperCase().replace(/[\s-]/g, '')
  for (const [re, k] of BY_NUMBER) if (re.test(n)) return k
  return sizedRooms >= 1 ? 'floor' : 'other'
}

export const KIND_LABEL: Record<SheetKind, string> = {
  cover: 'Cover / general', site: 'Site plan', floor: 'Floor plan', electrical: 'Electrical plan', rcp: 'Reflected ceiling plan', elevation: 'Elevations',
  section: 'Sections', foundation: 'Foundation plan', framing: 'Framing plan', roof: 'Roof plan', mechanical: 'Mechanical', plumbing: 'Plumbing',
  energy: 'Energy (Title 24)', structural: 'Structural', details: 'Details', other: 'Other',
}
