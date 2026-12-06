export type Rect = { x: number; y: number; w: number; h: number }

export type TextItem = { str: string; x: number; y: number; w: number; h: number; vertical?: boolean }

export type Severity = 'critical' | 'major' | 'minor'

export type Room = {
  name: string
  kind: 'sleeping' | 'habitable' | 'kitchen' | 'bath' | 'laundry' | 'hall' | 'storage' | 'other'
  label: TextItem
  widthFt?: number
  depthFt?: number
  areaSqFt?: number
  ceilingFt?: number
  rect?: Rect
  /** how the room's extent is known: its drawn walls, its stated size, or only a box around its name */
  rectFrom?: 'walls' | 'size' | 'label'
  /** where the size came from: under the label, beside it, or dimension strings near it */
  sizeFrom?: 'label' | 'beside' | 'dimstrings'
  /** the text the size and ceiling height were read from (dimension strings: both) */
  sizeItems?: TextItem[]
  clgItem?: TextItem
  /** inner wall faces, when the vector walls agree with the stated size: [x1, y1, x2, y2] in sheet units */
  walls?: Record<'left' | 'right' | 'up' | 'down', [number, number, number, number]>
  /** the dimension lines the room's size was read from (vector PDFs) */
  dimLines?: [number, number, number, number][]
}

/** Exactly what a finding is about on the sheet: the characters it read, or the drawn line it measured. */
export type Mark =
  | { kind: 'text'; rect: Rect; str: string }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; role: 'wall' | 'dimension' | 'opening' }

export type Topic =
  | 'area' | 'width' | 'ceiling' | 'smoke' | 'co' | 'egress' | 'titleblock' | 'schedule' | 'scale'
  | 'waterheater' | 'attic' | 'sheets' | 'existing' | 'hall' | 'door' | 'vent' | 'garage' | 'stairs' | 'vision' | 'other'
  | 'setback' | 'vents' | 'codeyear' | 'ventrate' | 'rooms' | 'contents' | 'energy'

export type CityRef = { name: string; section: string; url: string }

export type Finding = {
  id: string
  topic: Topic
  cityRef?: CityRef
  page: number
  severity: Severity
  title: string
  code: string
  codeTitle: string
  measured?: string
  required?: string
  why: string
  fix: string
  regions: Rect[]
  /** precise marks (underlined text, highlighted lines); when absent, regions are clouded */
  marks?: Mark[]
  ai?: boolean
  /** FAIL: a reviewer is likely to flag it. NEEDS_REVIEW: found but ambiguous (estimated, or read with low certainty). */
  verdict?: 'FAIL' | 'NEEDS_REVIEW'
  /** 0–1: how sure the reading is (exact text and schedule values high; estimates and nearby-text guesses lower) */
  confidence?: number
  /** the exact text the finding rests on */
  evidence?: string[]
  rule?: RuleCite
}

export type RuleCite = { id: string; title: string; code: string; edition?: string; section?: string; jurisdiction: string; sources: { title: string; url: string }[]; status: 'verified' | 'draft' | 'universal'; note?: string }

/* A check that could not run, and why. Shown and counted; never silently dropped. */
export type NotChecked = { id: string; page: number; title: string; code: string; reason: string; rule?: RuleCite }

export type SheetKind = 'cover' | 'site' | 'floor' | 'electrical' | 'rcp' | 'elevation' | 'section' | 'foundation' | 'framing' | 'roof' | 'mechanical' | 'plumbing' | 'energy' | 'structural' | 'details' | 'other'

export type Passed = { id: string; page: number; title: string; code: string; detail: string; cityRef?: CityRef; rule?: RuleCite; confidence?: number; evidence?: string[]; sheets?: string[] }

export type SchedRow = { mark: string; wIn: number; hIn: number; type: string; size: string; rect: Rect }

export type SheetResult = {
  page: number
  width: number
  height: number
  sheetNumber?: string
  sheetTitle?: string
  scaleFtPerPt?: number
  rooms: Room[]
  findings: Finding[]
  passed: Passed[]
  readable: boolean
  items: TextItem[]
  tooSmall?: boolean
  /** window and door schedules read from this sheet */
  schedules?: { win: SchedRow[]; door: SchedRow[] }
  notChecked?: NotChecked[]
  /** what the sheet is (from its number, title and content); the user can correct it */
  kind?: SheetKind
  /** "SEE A2.2 FOR SMOKE ALARMS": topic -> referenced sheet number */
  xrefs?: { topic: 'smoke' | 'co'; sheet: string; text: string }[]
  /** alarm symbols read from a legend and located on the sheet */
  alarms?: { smoke: number; co: number; legend: boolean; smokeLegend?: string; coLegend?: string }
}

export type Review = {
  id: string
  name: string
  fileName: string
  jurisdiction: string
  createdAt: number
  sheets: SheetResult[]
  demo?: boolean
  projectKind: ProjectKind
  project?: ProjectInfo
}

export type ProjectKind = 'new' | 'addition' | 'remodel' | 'adu' | 'new-adu'

export type Status = 'open' | 'fixed' | 'dismissed'

export type Note = { text: string; at: number; by?: string }

export type ProjectInfo = { address?: string; apn?: string; owner?: string; preparer?: string; permitNo?: string }
