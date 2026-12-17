# UX audit, Dec 17, 2026

**What was tested.** Branch `real-comment-checks` (PR #22), dev build, headless Chrome. I went through upload → processing → review → fix → export → revised set the way a drafter would, with:

| Input | What it is | Time to review |
|---|---|---|
| `public/samples/sample-plan-set.pdf` | 5-sheet vector set | 1.3 s |
| `test/three-sheet-set.pdf` | 3-sheet set | 1.2 s |
| 1-sheet image, 748×484 JPG (`synthetic-test-plan.jpg`) | low-resolution screenshot | 2.7 s, "couldn't read" |
| 1-sheet image, 5040×3360 PNG (Sample-Floor-Plan at 140 dpi) | sharp scan | **20.9 s** (OCR) |
| 26 MB PDF (1 sheet + a 26 MB attachment) | large upload | 1.2 s |
| Phone, 390×844 | sample set | 1.3 s |

**How the problems are ranked:** by what each one costs a drafter.
- **Trust** costs the most. If the tool calls something cleared and it isn't, the firm loses a plan-check round (weeks).
- **Rework and extra clicks** cost minutes on every project.
- **Polish** costs credibility.

Every claim cites `file:line` on PR #22 or a screenshot in `docs/ux-audit/`. Anything I couldn't reproduce on screen says so.

## What already works

- Reading is fast on vector PDFs: about 1.2 s from drop to the first finding, with one click and a file pick.
- Each finding shows what's on the plan, what's required, the code section with its edition and source, and the fix. Draft citations say "Citation not yet verified".
- The unreadable-image state is clear and tells the drafter what to do: "Upload a sharper image… or the PDF exported from CAD" (`10-low-res-image.jpg`).
- The Not checked tab says why each check couldn't run, per room (`05-mark-fixed-sealed-toast.jpg`, right panel).
- Contrast: I measured every text node on the landing page and the review panel. One 11 px badge is at 4.45:1; everything else passes AA. A `prefers-reduced-motion` rule exists.
- Undo is offered in the toast after Fixed and Not an issue. Keyboard shortcuts exist: `j`/`k`, `f`/`n`, `[`/`]`, `?`.

## Problems, ranked by cost to a drafter

### Trust (fix first)

**1. A revised set "clears" items it never re-checked.** *(missing state, trust)*
- I uploaded a 1-sheet set as the revision of the 5-sheet sample. The result: "4 cleared · 3 still flagged · 3 new", with no warning that 4 sheets were missing (`04-revised-one-sheet.jpg`).
- The cleared list includes "No building sections in this set" and "No reference to structural calculations" (`03-revised-cleared-list.jpg`). On a 1-sheet upload those set checks don't run at all.
- Cause: `Review.tsx:384` counts every earlier item missing from the new results as cleared. It never asks whether that item's sheet was re-read or the check ran.
- Cost: the drafter tells the client the comments are answered and resubmits with them still open.

**2. "Ready to submit" ignores what wasn't checked.** *(unclear wording, trust; from the code, not reproduced on screen)*
- `Review.tsx:368` sets `ready = !unreadable && open.length === 0`, and the card at `Review.tsx:585–588` then says "Ready to submit" or "No likely corrections found · N checks passed".
- Not-checked items don't count, and neither do items the drafter marked "Not an issue". A set with 7 not-checked items and no findings reads as ready.
- This is the closest the app comes to saying the plans comply.

**3. Fixed and dismissed both count as "Cleared before submittal", and Fixed says "Sealed".** *(unclear wording)*
- `Review.tsx:360` counts any non-open status as cleared, so "Not an issue" advances the progress bar exactly like a fix.
- Mark fixed flashes "Sealed: …" (`Review.tsx:319`, `05-mark-fixed-sealed-toast.jpg`). That's the drafter's own unverified report, worded like an approval.
- "Not an issue" asks for no reason, so we learn nothing from it (roadmap C2, A7).

**4. The landing page promises more than we check, and cites old section numbers.** *(copy, trust)*
- The page says "Clear every error before plan check" (`Home.tsx:54`), "See every error on the sheet" (`:125`), "Error → Gold seal" (`:51`) and "Submit it once" (`:246`) (`01-landing-desktop.jpg`).
- On 313 real comments, 12% fall on a topic we check.
- "What it checks today" cites CRC R304, R305, R310, R311, R314 and R315 (`Home.tsx:169–174`). The findings cite the 2025 numbers (R312, R313, R319, R318, R310, R311). A drafter comparing the two sees mismatched citations.
- It also doesn't list #22's checks (utilities, drainage, lot coverage, roof drainage, cover data, areas stated twice).

### Rework and extra clicks

**5. The permit office is never asked.** *(missing state, extra clicks)*
- Every review starts "No permit office chosen · California code" (`02-review-opens-300pct.jpg`). The San José layer and the Florida pack only apply if the drafter finds "Change" afterwards and re-runs.
- One question at upload ("Which office?", with the last one pre-filled) changes which rules run.

**6. The useful exports are hidden; the primary one goes nowhere visible.** *(extra clicks, confusion)*
- The primary "Export report" button saves an HTML report and flashes "Report saved", with no location and no preview (`06-export-report-saved.jpg`).
- The correction list PDF, which is what a firm sends, is in the `⋯` menu next to Bluebeam markups and CSV (`07-export-menu.jpg`). The response letter is under City comments.
- That's five outputs in three places.

**7. Each sheet opens at 300%, and the legend sits on the drawing.** *(extra clicks, confusion)*
- The review opens on A2.1 zoomed so that a third of the sheet shows (`02-review-opens-300pct.jpg`, `09-ocr-image-review.jpg`).
- The drafter has to fit the sheet to get oriented, then zoom back in to each finding.

**8. Processing gives no time estimate and shows nothing until the end.** *(slowness)*
- A sharp scan takes 21 s. The whole time the screen shows the same four generic steps with a bar at about 20% (`08-processing-ocr-5s.jpg`).
- Sheets aren't shown as they're read, and OCR runs on the main thread.
- A 50-sheet image set would look frozen.

**9. The To fix list doesn't lead with what matters most.** *(confusion)*
- "Plan set" items (minor and needs-review, "Whole sheet") come before Critical (`02-review-opens-300pct.jpg`).
- There are no filters by sheet, discipline, severity, or new vs still open.

**10. Each finding card is long and repeats itself.** *(slowness of reading)*
- One card has: the title, a code chip, the code title, a source line with two links, "Read on the plan: 'BEDROOM 2' · confidence 95%", on-the-plan/required, why, how to fix, and three buttons. On a phone one card is taller than the screen (`12-phone-card.jpg`).
- "confidence 95%" is an uncalibrated number (roadmap A7). The quote and highlight already carry the evidence.

### Polish and access

**11. Phone layout.**
- The title truncates ("Sample pla…"), the sheet picker reads "A2.1 · 4 item", and the "City comments" tab is cut to "City" (`11-phone-review.jpg`).
- "Change" and "Add a project brief" are 20 px tall, under WCAG 2.2's 24 px target minimum (2.5.8).
- Reviewing works otherwise: the sheet stays on top and the tabs stick.

**12. Screen-reader and keyboard structure.**
- There's no `main` landmark and no skip link. The first finding is about 12 Tab stops in.
- The ~100 SVG nodes for clouds and balloons need accessible names linked to their findings. **Not verified with a screen reader.**
- Shortcuts are only discoverable from `⋯ → Keyboard shortcuts`.

**13. OCR noise and a rare control in the header.**
- The header shows OCR'd titles unedited ("© 1St Floor & Electrical Plan", "Flogcr Plan").
- A 17-option sheet-type dropdown takes prime header space for a rare correction.

**14. Visual consistency.**
- Gold is the brand, the primary CTA, the "seal", the "Fixed" legend color and the progress bar, so it means both "go" and "done".
- Severity colors are used consistently across legend, chips and clouds. There's no written token file yet (roadmap C5).

## Proposed design direction: "the plan checker's desk"

Calm, document-first, evidence-forward. Three principles:

1. **Honest states instead of celebration.**
   - Wherever a verdict appears, show a coverage meter: checked · likely flagged · needs review · not checked.
   - Never "ready" or "sealed". "Fixed (your mark)" and "Not an issue (your call, with a reason)" stay separate from "cleared by a re-check".
2. **The sheet is the workspace.**
   - Open each sheet fit to view.
   - Selecting a finding zooms to it, and selecting a cloud selects its finding.
   - The list is grouped by severity, with filter chips for sheet, discipline and new/still open.
   - Cards are short: what's on the plan, what's required, the fix, with the source one tap away.
3. **One way out.** A single "Export" opens a resubmittal package. The correction list PDF is the default, with Bluebeam, CSV and the response letter as options, numbered to match the city's letter.

Visual language: keep today's type and colors, add a small token file, and give gold one meaning (the primary action). I'd mock up the review screen, desktop and phone, before building anything. No visual redesign starts until you pick.

## Top 10 fixes (my recommended order)

| # | Fix | Problem | Size |
|---|---|---|---|
| 1 | A revised set clears an item only if its sheet was re-read and the check ran; otherwise "not re-checked", with a missing-sheets warning | 1 | S |
| 2 | Remove "Ready to submit" / "checks passed"; show the coverage meter with the not-checked count | 2 | S |
| 3 | Keep Fixed and Not an issue apart in progress; drop "Sealed"; one-tap reason on Not an issue | 3 | S |
| 4 | Landing copy and citations: no "every error" or "once"; cite from the rule pack; list #22's checks | 4 | S |
| 5 | Ask for the permit office (and project type) at upload, remembering the last one | 5 | M |
| 6 | One Export → resubmittal package dialog, correction list PDF by default | 6 | M |
| 7 | Fit the sheet on open, zoom to the selected finding, move the legend off the drawing | 7 | S |
| 8 | Per-sheet progress with thumbnails and an honest time estimate; OCR in a Web Worker | 8 | L |
| 9 | Severity-first list plus filter chips (sheet, severity, new/still open) | 9 | M |
| 10 | Phone and access pass: truncations, 24 px targets, `main` + skip link, named clouds, shortcuts hint | 11, 12 | M |

Fixes 1–4 are trust and copy fixes that don't change the visual design. I'd do them first whatever direction you pick. 5–10 change the layout, so they wait for your pick.

## Not covered

- A real screen-reader pass (VoiceOver/NVDA).
- Backend mode (`VITE_BACKEND=1`) beyond the billing test.
- Plan sets over 5 sheets: the 26 MB file is a 1-sheet PDF with an attachment, so it tests upload size, not reading time.
- Production landing-page speed: 0.7 s was measured on the dev server.
