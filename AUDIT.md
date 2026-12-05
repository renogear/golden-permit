# Golden Permit audit, Dec 4, 2026

**What was audited.** The repo on branch `sync/live-dec4`, which matches the live artifact's behavior on every plan set tested (see SYNC.md). Code references are `file:line` on that branch.

**How it was measured.** `test/compare_build.cjs` drove the build headless: upload a PDF, then record the verdict, scope line, footnote, every finding on every sheet and the whole Passed list. Outputs are in `test/golden/live-dec4/`.

**The four real-world fixtures are not in the repo.** `test/fixtures/real-world/` doesn't exist on `main` (Dec 2), and there are no other branches. I built look-alikes from your descriptions in `test/fixtures/reconstructed/` (`make.py` regenerates them). **They are reconstructions, not your files.** If you have the originals, add them and they replace these.

## Bottom line

The engine reads text, not drawings, and treats any keyword found on a sheet as proof. That produces three kinds of silent failure, all confirmed on the live build:

1. **A check skips itself when its inputs aren't found, and says nothing.** If no room label matches the lexicon, the smoke, CO and egress checks never run. The result reads as nearly clean (p3: "1 item to fix").
2. **A keyword counts as compliance.** Boilerplate, cross-references, "SD County" and "Mechanical Co." all pass the smoke and CO checks.
3. **Jurisdiction is assumed.** Every plan is checked against California code, and the footnote says so even on a Florida plan.

None of this can be measured today, because no accuracy evaluation exists. Phase 0 has to come first.

## Your seven measured behaviors, reproduced on the live build

| # | Condition | Result (look-alike or sample) | Reproduces? |
|---|---|---|---|
| 1 | OWNER'S SUITE 6'-6" wide, BR 2 at 64 sq ft, BED 3 at 63 sq ft | `r1-labels`: found 2 of 5 rooms; "Ceiling heights: Noted for all 2 rooms"; all three bedrooms missed; "2 items to fix" (title block, window schedule) | Yes |
| 2 | Only a boilerplate "SMOKE AND CARBON MONOXIDE ALARMS SHALL BE INSTALLED PER CRC R314 AND R315" | `r1b-boilerplate` (with one detected bedroom): **Smoke alarms shown** and **CO alarms shown** both PASS, "notes found on the sheet" | Yes. In `r1-labels`, with zero bedrooms detected, neither check ran at all (see finding A1). |
| 3 | Bedroom 2 dimensioned only by dimension strings (7'-6" x 8'-0") | `r2-dimstrings`: Bedroom 2 detected, its area never checked, nothing says it couldn't be checked | Yes |
| 4 | Only SLEEPING AREA A and NURSERY, 6'-6" x 8'-0", 6'-8" ceiling | `r3-norooms`: "1 item to fix" (title block), 2 checks total, no warning that no rooms were found | Yes |
| 5 | Florida Building Code, Residential, 8th Ed., Orange County FL | `r4-florida`: "Checked against the 2025 California codes"; scope line "California code"; Smoke and Egress PASS from notes | Yes |
| 6 | Sample A2.1: "SEE A2.2 FOR SMOKE ALARMS" | Sample set: "Smoke alarms shown · Smoke alarm notes found on the sheet · A2.1" PASS | Yes. A2.2 does show 5 SD symbols, so the right answer here is a pass that cites A2.2, not one that cites A2.1. |
| 7 | "33 passed" is inflated | Sample set: Passed 33. Scale counted **5×** (one per sheet, including the cover and elevations). Egress door **3×** (A0.1 cover, A2.1, A2.2). Ceiling heights 2×, window schedule 3×, each dimension string 2×, bathroom exhaust 2×, smoke 2×. Counted once per set, it's 19. | Yes, worse than measured |

## Code-review claims

| Claim | Verdict | Evidence |
|---|---|---|
| Room detection uses anchored regexes | **Confirmed** | `engine.ts:12`: `/^(MASTER \|PRIMARY \|GUEST )?(BED ?ROOM\|BEDRM\|BDRM)\s*#?\s*\d*$/` → `sleeping`. There is no BR, BED, SUITE, OWNER'S, NURSERY, SLEEPING, JADU, ADU BEDROOM or GUEST ROOM. Anything with a suffix ("BEDROOM 2 (E)") fails because of `$`. |
| Dimensions must sit directly under the label | **Confirmed** | `engine.ts:170`: candidates are text items with `y` between the label and 3.6× label height below, and horizontal center within `max(40, label width)`. Dimension strings, side placement and room tags elsewhere are never seen. |
| Smoke/CO are keyword presence anywhere on the sheet | **Confirmed, and worse** | Smoke `engine.ts:303`: `/SMOKE\|\bS\.?D\.?\b/.test(text)`, where `text` is the whole sheet's text. CO `engine.ts:321`: `/CARBON MONOXIDE\|\bCO\b\|C\.O\./`. `r5-sdcounty` ("UNINCORPORATED SD COUNTY", "SMITH MECHANICAL CO.", no alarms anywhere): **both PASS**. The cross-sheet pass (`set.ts:11`, `NOTE_CHECKS`) then clears a finding on any sheet if *any other* sheet's text matches a keyword. |
| Egress ignores the 5.0 sq ft grade-floor exception | **Confirmed** | `egressOk`, `engine.ts:140`: `wIn>=20 && hIn>=24 && area>=5.7`. No story or grade-floor input exists. |
| 44" sill shown as required, never checked | **Confirmed** | The sill appears only in `required:` and `fix:` strings. No sill value is parsed or compared. |
| Net clear estimated from a 2" frame allowance yet marked critical | **Confirmed** | `netClear`, `engine.ts:130`: casement `w-4, h-4`; slider `w/2-2`; hung `h/2-2`. The finding is `severity:'critical'` while its own text says "Estimated from the rough size: confirm with the manufacturer's net clear figures." That is NEEDS REVIEW, not critical. |
| SJ Form #352 cited at 11/05/2024 | **Cited correctly; superseded status unproven** | The cited URL (`…/107050/638664092003500000`) still serves a PDF headed "FORM #352 11/05/2024 SUBJECT TO CHANGE". The city's Bulletins & Forms page still lists 352 under the same title. The unversioned link (`/showpublisheddocument/107050`) failed to fetch, so I couldn't confirm that no newer version exists. Mark it DRAFT until re-checked from a browser. |
| Second look downscales to ~1800 px and needs `window.claude` | **Confirmed** | `vision.ts:25`: `r=Math.min(2.2, 1800/max(w,h))`, JPEG at 0.85, one sheet per call, through `claude.use('sample')`. On a 36" sheet that's about 50 px per inch, so 3/32" text is around 5 px tall: unreadable. |
| DB, storage, users and AI all run through the artifact runtime | **Confirmed** | Settings go to `db.doc('data/users/${uid}/settings')`; reviews and assets go through the runtime's `db` and `assets`; AI goes through `sample`. The bundle has no auth provider, billing or export of data a firm owns. |
| No accuracy evaluation; tests are UI e2e on synthetic PDFs | **Confirmed** | `test/` has 6 Python Playwright scripts against `mock.js`, with fixtures `three-sheet-set.pdf`, `revised-set.pdf` and `synthetic-test-plan.pdf`. They print what they see and have no expected results or asserts, so they can't fail on a wrong answer. `e2e_large_encrypted` failed on `main` too (fixed Dec 5: stale selector). There's no eval harness and no correction-letter data. |

## Additional problems I found

**A1. Gated checks disappear instead of reporting NOT CHECKED.** At `engine.ts:300`, smoke, CO and the egress callout only run `if (g.length)`, where `g` is the list of detected sleeping rooms. Zero detected bedrooms means the most-cited residential corrections vanish from the report. That is what turns p3 into a near-clean result.

**A2. Rooms are discarded wholesale.** `engine.ts:202`: if no detected room has a size and the sheet doesn't contain the words "FLOOR PLAN", the room list is cleared. A floor plan titled "PLAN - LEVEL 1" with unsized labels reports nothing.

**A3. The cross-sheet pass is keyword-only and set-wide.** In `set.ts` (`NOTE_CHECKS`, `readSet`), a CO finding on A2.1 becomes "CO alarms · Shown on sheet A0.1" if the cover's general notes mention carbon monoxide. Bathroom exhaust passes on `\bFAN\b`, and water-heater strapping on `SEISMIC`. The sample shows "Water heater strapping · Shown on sheet A2.1" credited on A2.2.

**A4. The code-edition check passes boilerplate.** "Code editions: All references cite 2025" passed on `r1-labels` from the general note alone. It checks that the citations are consistent, not that the drawings meet anything.

**A5. The edition comes from plan dates, not application date, and defaults silently.** `codeEdition` (`checks-extra.ts`) picks the latest `mm/dd/yyyy` on any sheet. With no date found it falls back to 2025 with `dated:false`, and the footnote still says "Checked against the 2025 California codes" with no caveat. A revision date or a copied detail stamp can pick the edition.

**A6. Severity is inconsistent with certainty.** Estimated egress gets `critical`; a confirmed 60 sq ft bedroom (when found) is in the same tier. A firm can't tell measured from guessed.

**A7. Findings carry a code section but no evidence record.** Findings have `code`, `regions`, and free-text `measured` and `required`. There is no rule id that's stable across sheets (ids are `p${page}-r314`), no edition, no source URL or page, no confidence, and no deterministic-versus-AI flag. Passes carry even less (`title`, `code`, `detail`).

**A8. Rules are code.** Every requirement is an inline literal inside `analyzeSheet` (`engine.ts`), `extraChecks` and `city.ts`. Adding a city means editing the engine. The brief (`brief.js`) is the one place where requirements are data with sources. Its pattern (profile → rows → source URL) is the right starting shape for rule packs.

**A9. The jurisdiction field doesn't drive the rules.** The user can pick any of 20,079 offices, but `city.ts` only branches on `SAN_JOSE`. The demo also ignores the brief's office (`App.tsx` hardcodes `'California'`). Outside California the scope line says "plan checks use California code". That's honest, but it still runs California checks on a Florida plan instead of only universal checks.

**A10. The PDF report has no text layer.** `pdfExport.ts` rasterizes the report with html2canvas. A drafter can't search or copy a comment from it, and tests can only check its size.

## Step 0

Done on `sync/live-dec4`: see SYNC.md. Every Dec 3–4 change is in the source, and the build matches the live app on all 15 comparison runs.

## Recommended order

1. Phase 0 before any fix. The runs in this audit become the first regression expectations. Every planted violation has to end as FAIL or NOT CHECKED.
2. The smallest fixes with the biggest trust gain, in order:
   - NOT CHECKED for gated checks (A1).
   - Notes and cross-references never count as PASS (claims 2 and 6, A3).
   - Jurisdiction guard (claim 5).
   - Count once per set (claim 7).

   None of these need new detection capability.
