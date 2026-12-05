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
}

export type Topic =
  | 'area' | 'width' | 'ceiling' | 'smoke' | 'co' | 'egress' | 'titleblock' | 'schedule' | 'scale'
  | 'waterheater' | 'attic' | 'sheets' | 'existing' | 'hall' | 'door' | 'vent' | 'garage' | 'stairs' | 'vision' | 'other'
  | 'setback' | 'vents' | 'codeyear' | 'ventrate'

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
  ai?: boolean
}

export type Passed = { id: string; page: number; title: string; code: string; detail: string; cityRef?: CityRef }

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
