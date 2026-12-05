import type { Finding, Topic } from './types'

/*
  Compare a city's correction comments with what Golden Permit found.
  Each comment is matched by topic to the findings on the plan.
*/

const TOPIC_RES: [Topic, RegExp][] = [
  ['setback', /\bsetbacks?\b|front yard|side yard|rear yard/i],
  ['vents', /crawl ?space|under-?floor|foundation vents?|net free|R408/i],
  ['codeyear', /code (edition|year|references?)|\b(2016|2019) (CRC|CBC|CMC|CPC|CEC|California)|current code/i],
  ['ventrate', /whole.?house|mechanical ventilation|150\.0\(o\)|ventilation (rate|calc)|ASHRAE 62\.2|150\.0-B/i],
  ['area', /\b70\b|minimum (floor )?area|habitable (room )?area|room area|R304\.1|too small|undersized|less than 70/i],
  ['width', /minimum (horizontal )?dimension|R304\.2|7['’]?-?0?["”]? (wide|minimum)/i],
  ['ceiling', /ceiling height|R305/i],
  ['smoke', /smoke/i],
  ['co', /carbon monoxide|\bCO\b/],
  ['egress', /egress|escape|rescue|E\.?E\.?R\.?O|net clear|sill height|R310/i],
  ['titleblock', /signature|signed|wet.?sign|designer|preparer|prepared by|title block|stamp|licen[sc]e/i],
  ['schedule', /window schedule|door schedule|\bschedules?\b/i],
  ['scale', /\bscale\b/i],
  ['waterheater', /water heater|seismic strap|strapping|furnace|F\.?A\.?U|heat pump|mechanical equipment/i],
  ['attic', /attic/i],
  ['vent', /exhaust|bath(room)? fan|humidistat|humidity control|R303\.3|4\.506/i],
  ['garage', /garage.{0,40}(separation|gyp|type ?x)|5\/8"? ?type ?x|R302\.6/i],
  ['stairs', /stair|riser|tread|handrail|headroom|R311\.7/i],
  ['hall', /hall(way)?s? width|R311\.6|hallway/i],
  ['door', /egress door|exit door|door (width|size)|R311\.2|32"? clear|clear width/i],
  ['sheets', /site plan|plot plan|elevations?|cross.?sections?|foundation|framing plan|roof plan|truss|title 24|energy|cover sheet/i],
  ['existing', /\bexisting\b|\(E\)|wall legend|demolition|to be removed/i],
]

export type Match = { comment: string; topics: Topic[]; findings: Finding[] }

export function splitComments(raw: string): string[] {
  return raw
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(\(?\d+[.)]|[-•*]|[A-Z]\.)\s*/, '').trim())
    .filter((l) => l.length > 6)
}

export function compare(raw: string, findings: Finding[]): Match[] {
  return splitComments(raw).map((comment) => {
    const topics = TOPIC_RES.filter(([, re]) => re.test(comment)).map(([t]) => t)
    const hits = findings.filter((f) => topics.includes(f.topic))
    return { comment, topics, findings: hits }
  })
}

export const SAMPLE_COMMENTS = `1. Crawlspace ventilation: base the calculation on the net free area of the specified vents, not their face size (CRC R408.1). Revise.
2. Update code references to the 2022 California codes. Notes still cite the 2016 CRC and CMC.
3. Revise the whole-house mechanical ventilation calculation per Energy Code §150.0(o), Equation 150.0-B, with a separate calculation for the ADU.
4. Provide structural calculations and a foundation plan signed by the engineer of record.
5. Submit the signed CF1R and list the HERS-verified measures on the plans.`
