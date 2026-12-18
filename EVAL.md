# Evaluation

Run it with `npm run eval` (it writes `eval/results/latest.json`). `npm test` is the gate, and it passes only when every fixture has zero silent misses, no false positives on controls, no double counts, and the jurisdiction guard right.

**Verdicts.** A planted violation counts as handled if it comes back FAIL, NEEDS_REVIEW or NOT_CHECKED. It is a **silent miss** if it comes back PASS or with no verdict at all. The target for silent misses is 0.

**Fixtures.**
- The look-alikes of the four real-world fixtures plus `r1b` and `r5` (`test/fixtures/reconstructed/`), and the built-in sample set (`test/fixtures/expectations.json`).
- 50 synthetic variants (`test/fixtures/synth/gen.py`):
  - 10 room-label lexicons × 4 dimension placements
  - note styles: cross-reference, none, symbols with a legend
  - /Rotate 90 sheets
  - PNGs at 150 and 300 DPI read with OCR
  - a Florida plan

## Baseline: Phase 0, Dec 4 (engine as live)

| Set | Fixtures | Planted | FAIL | Needs review | Not checked | PASS | Missing | Silent misses | False positives | Guard wrong | Count problems | Fixtures passing |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Real-world look-alikes + sample | 7 | 17 | 2 | 0 | 0 | 4 | 11 | **15** | 0 | 1 | 8 | 0/7 |
| Synthetic variants | 50 | 198 | 11 | 0 | 0 | 26 | 161 | **187** | 0 | 1 | 0 | 0/50 |

`npm test`: **0 of 57 fixtures pass.**

### By rule (all fixtures)

| Rule | Planted | FAIL | Needs review | Not checked | Silent | Recall (FAIL) |
|---|---|---|---|---|---|---|
| ceiling-height | 1 | 0 | 0 | 0 | 1 | 0% |
| co-alarms | 53 | 2 | 0 | 0 | 51 | 4% |
| egress-size | 50 | 0 | 0 | 0 | 50 | 0% |
| room-area | 56 | 10 | 0 | 0 | 46 | 18% |
| room-width | 1 | 0 | 0 | 0 | 1 | 0% |
| rooms-detected | 1 | 0 | 0 | 0 | 1 | 0% |
| smoke-alarms | 53 | 1 | 0 | 0 | 52 | 2% |

### Correction letters

- **Synthetic letters:** each synthetic plan gets a letter written from its planted violations. The engine would have caught **13.1%** of the issued comments (26 of 198), counting a comment as caught when there's a FAIL on the same topic. 0 comments were judged by the LLM judge, which has no cached answers yet.
- **Real comments, Seattle:** 21,349 cycle comments on 635 single-family/duplex permits. 54% fall on a topic the engine has some check for. That's an **upper bound on topic coverage, not a catch rate**:
  - No plan sets are paired yet (docs/DATA_SOURCES.md).
  - The topic keywords are loose. "sheets" alone matches any mention of a site plan or elevation.
- **Per-rule precision on real letters:** not measurable until paired data exists.

### What the baseline shows

- Room detection is the root failure. In 36 of 40 lexicon variants the bedroom under test isn't found, so area, egress, smoke and CO all go silent together.
- A note passes smoke and CO: the boilerplate, cross-reference, OCR, rotated and Florida variants all PASS.
- The egress size check never fires without a window schedule, and it doesn't say it couldn't check.
- The Florida plan is labeled as checked against California code.
- The sample set double-counts: scale 5×, egress door 3× including on the cover sheet.


## Phases 1–2: Dec 4 (plan-set model, verdicts, rule packs)

| | Baseline | After phases 1–2 |
|---|---|---|
| Fixtures passing (`npm test`) | 0 / 57 | **58 / 58** |
| Planted violations | 215 | **217** |
| Silent misses (PASS or no verdict) | 202 | **0** |
| Caught as FAIL | 13 | **137** |
| Needs review | 0 | **23** |
| Not checked (with a reason) | 0 | **57** |
| False positives on controls | 0 | **0** |
| Jurisdiction guard wrong | 2 | **0** |
| Double counts / pass on a cross-reference | 8 | **0** |
| Synthetic letters: comments caught | 13.1% | **96%** |
| Seattle comments on a checked topic (upper bound) | 54% | **54%** |

### By rule

| Rule | Planted | FAIL | Needs review | Not checked | Silent |
|---|---|---|---|---|---|
| ceiling-height | 1 | 1 | 0 | 0 | 0 |
| co-alarms | 54 | 51 | 0 | 3 | 0 |
| egress-size | 50 | 0 | 0 | 50 | 0 |
| room-area | 56 | 33 | 22 | 1 | 0 |
| room-width | 1 | 1 | 0 | 0 | 0 |
| rooms-detected | 1 | 0 | 1 | 0 | 0 |
| smoke-alarms | 54 | 51 | 0 | 3 | 0 |

### What changed the numbers

- **Room reading:**
  - The lexicon now covers BR/BED/BDRM + number, OWNER'S/PRIMARY/MASTER SUITE, GUEST ROOM, NURSERY, JADU, ADU BEDROOM, SLEEPING AREA and the (E)/(N) prefixes.
  - A room's size is read under its label, beside it, or from the dimension strings around it. Sizes from dimension strings are marked NEEDS REVIEW when they fall under the minimum.
  - A room label with no size is NEEDS REVIEW. A size under a word we don't recognize is an "unrecognized room", also NEEDS REVIEW.
  - A floor plan with no rooms read is a loud warning, and every room check it blocks is listed as NOT CHECKED.
- **Alarms:**
  - Smoke and CO pass only on symbols that a legend defines, placed room by room: each bedroom plus outside the bedrooms.
  - Boilerplate notes, bare "SD"/"CO", "SD County" and "Mechanical Co." no longer pass.
  - "SEE A2.2" resolves to A2.2. It passes only if A2.2 shows the symbols, and it's NOT CHECKED if A2.2 isn't in the upload.
- **Escape openings:**
  - The window must be marked EGRESS in the schedule to be identified.
  - The size is NOT CHECKED with no schedule. An estimated net clear opening is NEEDS REVIEW, not critical.
  - The grade-floor 5.0 sq ft exception applies on first-floor and one-story plans.
  - Sill height is checked when it's given, and NOT CHECKED when it isn't.
- **Sheet types** come from the title, then the number, then the content, and are shown and correctable in the review. Room checks run only on floor plans.
- **Once per set:** scale, schedules, egress door (never on the cover), ceiling heights, bath fans, code editions and dimension strings each count once and list their sheets.
- **Jurisdiction guard:** a plan naming another state's code, or a permit office outside California, gets "We don’t check … yet". Only universal checks run, and every code check is NOT CHECKED.
- **Rule packs** (`src/rules/ca-crc.json`) hold thresholds and section numbers per edition, with sources and a verified/draft status. Every finding, pass and not-checked item carries its citation.
  - **The 2025 CRC renumbered Chapter 3** (it follows the 2024 IRC): rooms R312, ceilings R313, smoke R310, CO R311, escape openings R319. The engine had been citing the 2022 numbers under a "2025 codes" label. Section numbers not confirmed for 2025 are marked draft in the UI.
- **Most-flagged set items** (from the Dec 2 check library): plan set contents, site plan distances to property lines, Title 24 energy documents, CALGreen notes and structural calculations.

### Top false positives and misses

- **Fixtures:** 0 false positives on controls and 0 silent misses. That's a statement about the fixtures, not real plans.
- **Real-plan precision is still unmeasured.** The weak spots most likely to produce false positives on real sets:
  1. Dimension-string pairing picks the nearest horizontal and vertical string. On dense plans that can be a neighboring room's. These come back NEEDS REVIEW, not FAIL, under the minimum.
  2. Alarm symbols drawn as graphics, not text, can't be placed. That's NEEDS REVIEW, and Phase 3 vision is meant to resolve it.
  3. The grade-floor test reads the sheet title ("first floor", "one-story"), not grade.
  4. Set contents look at sheet types and titles. A combined sheet, such as sections on the elevations sheet, can be missed.
  5. The edition still comes from plan dates when there's no project brief.

## Phase 4: Dec 4 (Florida rule pack)

- **Pack:** `src/rules/fl-fbcr.json`, the Florida Building Code, Residential, statewide. It applies to all 376 Florida permit offices in the authorities list.
- **Edition by application date:**
  - The project brief's date wins; otherwise the latest date on the plans.
  - 8th Edition (2023) for applications first submitted from Dec 31, 2023; 9th Edition (2026) from Dec 31, 2026.
  - The 9th Edition is based on the 2024 IRC, so it inherits the Chapter 3 renumbering. The edition note flags that Miami-Dade and Tampa date the change differently.
- **Status: every Florida rule is DRAFT.** I haven't read the FBC-R text for Florida amendments to these sections, so citations show "Citation not yet verified" and they're excluded from verified scoring. The edition dates are verified (Greenberg Traurig, Miami-Dade RER, ICC).
- **Florida energy compliance** (Form R405/R402) is checked at set level. CALGreen and Title 24 are California-only.
- **Fixtures:**
  - The Florida look-alike (`r4`) and the synthetic `florida-pack` now run under the Florida pack, with no guard.
  - New `texas-guard` variant: a 2021 IRC plan in Austin, TX gets the guard, and every code check is NOT CHECKED.
  - **59 of 59 fixtures pass. 0 silent misses.**
- **Target office for data:**
  - Hillsborough County (unincorporated) and the City of Tampa.
  - Why: high volume (2,042 + 815 new single-family homes, Jan–Oct 2026). Tampa runs permits through Accela and publishes a guide to finding permit status and comments there, so pairing plans with comments by Florida public-records request (Ch. 119) looks most practical. Whether Tampa's comments are public without a login still needs checking.
  - Orange County / Orlando is second: Orlando publishes permit data on its open data site.

## Phases 3 and 5: Dec 4 (backend, server-side AI)

Neither phase changes the engine, so the fixture numbers are unchanged: **59 of 59 pass, 0 silent misses**. `npm test` now also runs 13 backend tests, and **all 72 tests pass**. End to end in backend mode (`server` + `dev:full`): sign in → upload the sample set → review → saved review listed; the stored file is ciphertext.

**AI accuracy is unmeasured.** No paid calls are made until a key is added. The verifier is tested with a scripted provider:
- A finding with no box is dropped.
- A "this passes" claim is dropped.
- A quote not visible near its box is dropped.
- Tiles under 150 DPI are refused.
- Answers to NEEDS REVIEW items come back labeled as the AI's answer.

**To measure AI once a key is set:**
1. Run `/api/ai/vision` over the synthetic variants whose alarms are drawn as graphics, and over `three-sheet-set` (legend on E1, symbols as vectors).
2. Score kept findings against the planted violations.
3. Track drop reasons as the hallucination rate.

## Phase 6: Dec 4 (output firms use)

- **Correction list export** (review menu → "Export correction list (PDF)"):
  - Real-text PDF that can be searched and copied.
  - Comments are numbered and grouped by discipline, then by sheet.
  - Each comment is written the way a plan checker writes one: finding, what's on the plan, what's required, the code section and edition, then "Revise." (or "Confirm." for needs-review items), plus how to fix it.
  - A coverage section gives the counts (checked / likely flagged / needs review / not checked) and lists what wasn't checked and why. The redlined sheets are appended.
  - On a revised set it tags each comment new or still open and gives the closed / still open / new counts.
- **Unit test:** the comment wording reads like a reviewer's comment, cites the edition, and never says the plans comply.
- **Round-over-round** (closed, still open, new) already existed in the app and the report. The letter adds it per comment.
- **Fixture and backend numbers unchanged: 74 of 74 tests pass.**

## Dec 5: fixes after merging the stack

- **Jurisdiction guard, plans vs office.** Plans that cite another state's code or give another state's address are now flagged (`set-jurisdiction-match`, NEEDS REVIEW, major). Before this, a California plan checked for a Tampa office ran against Florida rules with no warning. The office's state still decides the code. Covered by the new `test/guard.test.ts`.
- **Office label.** It used to say every non-California office was checked against California code. It now says Florida offices get Florida checks (draft rules), and other states get general checks only.
- **Demo.** The demo now uses the project brief's permit office instead of always using California.
- **Thumbnails.** A newer render of a canvas cancels the older one, which fixes "Cannot use the same canvas during multiple render() operations".
- **Review tabs.** All four tabs fit on one line.
- **`e2e_large_encrypted`.** It was clicking `.saved-open`, a button the app-shell redesign removed. It now opens the review from the current list and asserts the 26 MB file is stored as 3 encrypted parts with no page errors. All six browser tests pass.
- **Numbers: 79 of 79 tests pass** (74 before, plus 5 guard tests). There are no new false positives on the fixtures.
- **Known gap.** The Florida pack has no under-floor ventilation section mapped yet, so that finding shows "FBC-R (section not mapped)".

## Dec 5 (later): Florida pack gaps, R408 citation

- **Wrong California citation.** The 2021 IRC made R408.1 "Moisture control" and moved the 1 per 150 net vent-area ratio to R408.2. The pack cited R408.1 for the 2022 and 2025 CRC; it now cites R408.2 (2019 stays R408.1). The sample city-comment letter now says R408.2 too. The rule stays draft until it's checked against the official text.
- **Florida crawlspace vents.** Mapped to FBC-R R408.2 for both editions. The 8th Edition text comes from UpCodes' copy, and the Florida Building Commission's 9th Edition analysis lists no change to R408.1–R408.3. Draft, like the rest of the Florida pack.
- **California-only checks under a Florida office** (Title 24 §150.0(o) ventilation rate, CPC §507.2 water-heater strapping) now go to Not checked with the reason. Before, they were reported as findings or passes cited "FBC-R (section not mapped)". No citation says "section not mapped" anymore. An unmapped check reads "<code>: not in rule pack" and gives the reason.
- **Tests: 83 of 83** (4 new in `test/packs.test.ts`, written first and failing before the fix). No fixture changes, and all 6 browser tests pass with 0 page errors.

## Dec 5: Florida top-rejection checks

New plan-set checks, Florida pack only. All are **draft**: section numbers were read from Palm Beach County's copy of the 8th Edition FBC-Building, because the ICC page wasn't reachable.

| Check | Cite | Passes when | Flags |
|---|---|---|---|
| Wind design data | FBC Building 107.3.5 | wind speed (mph) and exposure category are both read | partial: minor, needs review. None on a readable multi-sheet set: major |
| Product approvals | FBC Building 107.3.4 | FL product approval number, NOA, or "product approval" is read | windows or doors with no approvals: major, needs review (some offices take approvals separately) |
| Flood zone and floor elevation | FBC Building 107.3.5 | a flood zone and an elevation reference are both read | A/V zone with no elevation: major. Partial, or nothing at all: minor, needs review |

With one uploaded sheet, a check that finds nothing reports Not checked, never a finding: the data can be on another sheet.

- **Before / after:** the Florida pack went from 16 to 19 rules. 59 of 59 fixtures pass with 0 silent misses. 101 of 101 unit tests pass (10 new in `test/fl-checks.test.ts`, written first).
- **False positive found and fixed while building this:** the approval pattern read the address "ORLANDO, FL 32801" in `r4-florida` as an approval number, which made a false pass. Five-digit Florida ZIP codes after "FL " are now rejected, and a regression test covers it.
- **Sample 5-sheet set checked as Tampa:** all three checks flag, which is correct because that set is a California plan.
- **Remaining false-positive risk:** "WIND LOAD … 140 MPH" in a general note counts as the wind speed. Approval numbers written in unusual forms will be missed. Neither will be measurable until real Florida sets are tested.

## Dec 16: escape windows from plan tags, grade floor, searchable report

- **Escape windows without a schedule.** Many residential plans size each window in its tag on the plan ("3050 SH" = 3'-0" × 5'-0" single hung) instead of a schedule. The engine recognized those tags but never used them, so every bedroom's escape opening came back NOT CHECKED. Now a bedroom's tag gets the same net-clear estimate as a schedule row: NEEDS REVIEW when it's under the minimum, PASS when it's over. Door-style tags with no window type ("3068") are ignored. A tag that doesn't say how the window opens is NOT CHECKED with that reason.
- **Grade-floor exception.** The 5.0 sq ft limit used to apply whenever a sheet's text mentioned "first floor" anywhere, including "see first floor plan" on a second-floor sheet. The sheet title now decides. Without a title, a sheet that names an upper floor gets the stricter 5.7 sq ft.
- **Fixtures:** 5 new synthetic plans (`wintag-*`): three tags too small (hung, slider, fixed) and two big enough (slider, casement) as false-positive controls. The eval printout now marks a fixture as failing on any verdict outside its accepted list, matching `npm test` (it used to count only silent misses).
- **Numbers:** 64 of 64 fixtures pass, 0 silent misses, 0 false positives. Synthetic letters: 96.4% of comments caught. 154 of 154 unit tests pass; all 10 browser tests pass.
- **Report PDF (audit A10).** The pages are still rendered pictures, so they look exactly as before, but each page now carries an invisible text layer. Comments can be searched and copied. `test/e2e_report_text.py` checks that the first finding's title can be extracted from the exported PDF.

## Dec 16: real comment letters (topic coverage) and five new plan-set checks

**Data.** 8 comment letters that two partner firms sent us: 7 responses to city comments from one California firm (Marin County, Mill Valley, Sausalito, San Anselmo, Healdsburg) and one firm's list of comments from South Carolina and Georgia offices. That's 313 comments after removing text that isn't a comment. The plan sets they were written on were **not** included. So this measures **topic coverage** (is there a check for what the city asked?), not the catch rate. The letters stay private and are not in this repo.

**How each comment was labeled** (by hand, one reader, so treat it as a first pass):
- *covered*: an existing check is on the same topic
- *checkable*: a reviewer could answer it from the drawings alone, but there's no check
- *not checkable*: needs another agency, a fee, a form, engineering judgment, a condition of approval or a site visit

| | Comments | Covered | Checkable, no check | Not checkable from drawings |
|---|---|---|---|---|
| Residential | 122 | 15 (12%) | 61 (50%) | 46 (38%) |
| Commercial | 187 | 14 (7%) | 88 (47%) | 85 (45%) |
| All (incl. 4 unclear) | 313 | 29 (9%) | 152 (49%) | 132 (42%) |

- **60% of the comments are on commercial projects.** Firms sent what they had, not only houses.
- **Most frequent residential gaps:** site plan items (utilities, easements, driveway and parking dimensions), grading and drainage, septic and wells, pools and spas, project data (areas, lot coverage), roof drainage, flood notes, and numbers that disagree between sheets.
- **Most frequent commercial gaps:** accessibility (CBC 11B), the code analysis (occupancy, construction type, occupant load), special inspections, and missing trade sheets.

**New checks (any jurisdiction):**

| Check | Flags when | Verdict |
|---|---|---|
| `area-consistency` | the same labeled area (for example "conditioned area") has different values on two sheets | FAIL, minor; quotes both |
| `site-utilities` | a readable site plan shows no gas, electric, water, or sewer or septic | FAIL, minor |
| `site-drainage` | a readable site plan shows no drainage (slopes, downspouts, drains) | FAIL, minor |
| `lot-coverage` | no lot coverage or impervious-area table anywhere in a multi-sheet set | NEEDS REVIEW (not every office requires it) |
| `roof-drainage` | a roof plan shows no gutters, downspouts, scuppers or roof drains | FAIL, minor |
| `project-description`, `project-data` | the cover sheet has no scope-of-work block, or no area data | FAIL, minor |

With no site plan or roof plan uploaded, those checks are NOT CHECKED with the reason; with one sheet uploaded, nothing is flagged as missing from the set.

- **Fixtures:** `set-items-gaps` has every gap planted; `set-items-complete` is the control, where every new check must pass. 66 of 66 fixtures pass, with 0 silent misses and 0 false positives. On the bundled 5-sheet sample set, all seven new items pass.
- **Unit tests:** 161 of 161 pass. This includes the area matcher on a data table where the label and number are separate text pieces, and it never compares different floors.
- **Next data needed:** the plan sets these comments were written on (the first-round submittal). With those, we can measure what fraction of each letter the app catches.

## Dec 18: one city's plan check comments (109 documents) and two new plan-set checks

**Data.** One California city released 109 plan check comment documents (95 PDFs totalling 226 pages, and 14 Word files) on its public records portal. All 109 were read by script. They cover building, fire, electrical and mechanical, planning, solid waste and water review, on both homes and commercial work. The other cities that have answered so far (at least 27) sent permit lists, which hold no review comments. Nothing from the documents is stored in this repo.

**Method.** The same topic-coverage measure as the Seattle comments, so read it the same way: it is an **upper bound on topic coverage, not a catch rate**. Each document was split into requests (a sentence that asks for something), boilerplate repeated across letters was dropped, and each request was matched by keyword to the engine's check topics and to a list of topics it has no check for. No plan sets are paired with these letters. A request about energy forms counts as "on a checked topic" even when it asks for more than the engine checks (for example, that an efficiency value on the form matches the equipment). A random sample of 34 residential requests was read by hand: about one in five was not a real request or was on the wrong topic, so treat every figure as approximate.

| | Documents | Requests | On a topic the engine checks | On a named topic with no check | Unclassified |
|---|---|---|---|---|---|
| Residential, building review | 19 | 188 | 74 (39%) | 80 (43%) | 34 (18%) |
| Other building review (commercial or unclear) | 35 | 361 | 66 (18%) | 230 (64%) | 65 (18%) |
| Other departments | 51 | 607 | 78 (13%) | 373 (61%) | 156 (26%) |
| All | 105 | 1,156 | 218 (19%) | 683 (59%) | 255 (22%) |

4 of the 109 documents had no request left after boilerplate was removed.

- **Residential requests on checked topics, most frequent first:** site plan (property lines, service and meter locations), bath fans and garage and water heater items, cover sheet scope and data, energy forms, smoke and CO alarms, preparer and owner information.
- **Residential requests with no check:** energy details (window values, solar on new construction), equipment installation plans and specifications, electrical load and panels, doors and windows, structural, gas piping.
- **The clearest single gap:** 8 of the 19 residential letters ask for an electrical load calculation, and 8 ask for the service or panel size and location. These were mostly heat pump, panel and remodel permits.
- **This city's mix is mostly commercial.** Only 19 of 109 documents are building review on homes, so the residential figures rest on 19 letters from one city.

**New checks (any jurisdiction):**

| Check | Flags when | Verdict |
|---|---|---|
| `load-calc` | the set mentions work that adds electrical load (heat pump, EV charger, panel or service upgrade, subpanel, battery) and no sheet has a load calculation or panel schedule | FAIL, minor; quotes the trigger. NOT CHECKED when one sheet is uploaded |
| `draft-marks` | a sheet still reads "DRAFT", "PRELIMINARY", "NOT FOR CONSTRUCTION", "PROGRESS SET" or "FOR REVIEW ONLY" | FAIL, minor; quotes the note |

`draft-marks` matches one piece of text at a time, so "draft stop", "draft hood" and "preliminary title report" don't count.

- Unit tests: 209 of 209 pass (6 new).
- Fixtures: 66 of 66 pass, 0 silent misses, 0 false positives, unchanged.
- **Side effect on the demo:** the bundled sample sheet's title block says "Not for construction", so the demo lists 5 items instead of 4. That is the check working.

**Still needed:** the plan sets these letters were written on, to turn topic coverage into a catch rate; and comment letters from cities with more residential work.

## Dec 18: a Florida county's plan review notes, and a per-product approval check

**Data.** A spreadsheet of plan review conditions one Florida county recorded from January to June 2026: 151 entries on 145 permits, 131 residential and 20 commercial. Every entry was read. These are the notes reviewers attach to a permit, so many are informational or administrative, not corrections: of the 131 residential entries, 72 are marked "Information Only" and 10 "Revisions Required". No plan sets are paired. The spreadsheet is not in this repo.

**What the 131 residential entries are about** (an entry can mention more than one topic):

| Topic | Entries |
|---|---|
| Product approval for an exterior product | 64 |
| Signed and sealed drawings or letters | 15 |
| Energy calculations (Form R405) | 10 |
| Site plan or setbacks | 10 |
| Engineer's letter required at final inspection | 8 |
| As-built plans | 8 |
| Scope of work unclear | 5 |
| Smoke alarms or escape openings | 5 |

Within the 64 product approval entries, the products named are ridge, off-ridge or gable vents (31), siding (23), roof covering (6), doors (5), windows (4), underlayment (4), soffit (2) and a garage door (1).

**Why this mattered.** The Florida product approval check only looked at windows and doors, and passed as soon as any approval number appeared on the plans. In this county, windows and doors are 9 of the 64 asks. Vents and siding are 54.

**New check (Florida only): `product-approval-list`.** When a multi-sheet set has a product approval list, each envelope product the plans name (siding, roof vents, roof covering, underlayment, soffit, garage door, windows, exterior doors, skylights) must have an FL or NOA number on the same line. Any that don't are listed in one NEEDS REVIEW item. It cites FBC Building 107.3.4, the same section as the window and door check, marked draft.

- It is a "needs review", not a failure, because this county accepts the approvals on site at the first inspection, and because a number on the next line of a list reads as missing.
- Unit tests: 212 of 212 pass (3 new). Fixtures: 66 of 66 pass, 0 silent misses, 0 false positives, unchanged.
- **Not tested on a real Florida plan set.** The check is written from what reviewers asked for, not from sets they reviewed.
