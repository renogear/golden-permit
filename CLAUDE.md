# Golden Permit: working notes for Claude sessions

Golden Permit pre-checks residential permit plan sets. An architect or drafter uploads the set before submitting it to the
city. We mark the corrections a plan checker would likely send back, right on the sheets: code section, what's on the plan,
what's required, how to fix it. A firm has to be able to act on the result without double-checking everything.
**Goal: the most accurate pre-check, and the best to use.**

## Commands

```bash
npm ci && npm run setup-ocr   # install; copy the OCR worker, cores and English data into public/ocr
npm run dev                   # app on :5173 (artifact-runtime build)
npm run server                # API on :8787, embedded Postgres (PGlite) + encrypted files in .gp-data
npm run dev:full              # app with /api proxied to the server (VITE_BACKEND=1)
npx tsc -b                    # typecheck
npm run lint                  # oxlint (errors fail CI)
npm test                      # vitest: engine, rule packs, fixtures gate, backend
npm run eval                  # fixture scorecard + letter eval -> eval/results/latest.json
npm run synth                 # regenerate synthetic fixtures (test/fixtures/synth/gen.py; needs reportlab, pypdf, pdftoppm)
```

Browser tests: `test/e2e_*.py`, Python Playwright driving Chrome against the built app served on :8771
(`scripts/e2e.sh` does the setup if present; otherwise see each file's header for its prerequisites).

## Rules for every change

1. **Trust comes first.** A planted violation must come back FAIL, NEEDS_REVIEW or NOT_CHECKED, never PASS or missing.
   - Never pass something the engine didn't read. A keyword, a boilerplate note or a cross-reference is not proof.
   - Estimates are NEEDS_REVIEW.
   - Never tell a user the plans "comply". The building department makes the final determination.
2. **Test first.** Write the fixture (`test/fixtures/synth/gen.py`, always with a complete "control" variant to catch false
   positives) or the unit test first, see it fail, then change the code. Run `npm test` and `npm run eval` before every commit.
3. **Cite everything.** Every finding, pass and not-checked item carries its rule and citation from the rule pack
   (`src/rules/*.json`). Sections not verified against the code text are marked `draft`.
4. **The repo is PUBLIC.** Firm plan sets and city comment letters are private client data.
   - Never commit them, or quote them in code, tests, docs, commits or PRs. Aggregate numbers only.
   - They live in `../gp-private/` (outside the repo). Real-data eval output goes only to `../gp-private/results/`.
5. **Small PRs, one topic each**, on a branch, never pushed to main.
   - UI changes include before/after screenshots at desktop (1440×900) and phone (390×844).
   - Don't commit fixtures whose only change is a timestamp.
6. **Ask first** before backend (`server/`), billing or auth changes, before deleting files, and before any visual redesign
   (propose the direction with screenshots or mockups first).

## How to report after each PR

In plain words: what changed; before/after numbers (tests, fixtures, eval, bundle size, screenshots for UI); what couldn't be
verified; the next best step. When the data and the request disagree, say so.

## Code map

| Area | Files |
|---|---|
| Reading a plan | `src/lib/pdf.ts`, `pdftext.ts` (pdf.js text, rotated sheets), `vectors.ts` (CAD vector lines), `ocr.ts` / `ocrcore.ts` (Tesseract for images) |
| Sheets and the set | `sheets.ts` (sheet type from title/number/content), `set.ts` (`analyzeSet`: whole-set reading, cross-references, count once per set) |
| Checks | `engine.ts` (rooms, schedules, alarms, escape openings: `analyzeSheet`), `checks-extra.ts` (code edition, extras), `setitems.ts` (items real letters flag: utilities, drainage, lot coverage, cover data, areas stated twice), `flchecks.ts` (Florida), `city.ts` (`applyJurisdiction`, San José layer, plan-set contents), `finalize.ts`, `pinpoint.ts` / `marks.ts` (exact marks on the sheet) |
| Rule packs | `src/rules/ca-crc.json` (CRC 2019/2022/2025), `ca-sanjose.json`, `fl-fbcr.json` (FBC-R 8th/9th, all draft), `index.ts` |
| Types | `src/lib/types.ts`: `Finding` (verdict FAIL / NEEDS_REVIEW, `rule: RuleCite`, evidence, marks), `Passed`, `NotChecked` |
| Letters and output | `compare.ts` (match a city letter to findings by topic), `letter.ts` (correction list PDF), `report.ts` / `pdfExport.ts` (report with marked-up sheets), `markups.ts` / `markupExport.ts` (Bluebeam markups, CSV), `response.ts` (response to plan check comments) |
| App | `src/App.tsx`, `src/components/` (`Home` landing, `Review` findings panel, `SheetViewer` pan/zoom/clouds, `Workspace` dashboard/reviews/team, `Collab`, `SignIn`, `ui`) |
| Platform | `src/lib/platform.ts` (artifact runtime) or `backend.ts` (API, with `VITE_BACKEND=1`), `store.ts` (reviews, rounds), `vision.ts` (AI second look via the server) |
| Backend (ask before changing) | `server/` Fastify + Postgres: auth, roles, audit, per-firm encryption, metering, Stripe (off until configured), AI |
| Evaluation | `eval/engine.ts` (runs the app engine in Node), `fixtures.ts` + `score.ts` + `outcomes.ts` (scorecard), `letters.ts` (letter eval), `test/fixtures/expectations.json`, `test/fixtures/synth/` (generator + manifest + outputs), `test/fixtures/reconstructed/` |
| Docs | `README.md`, `ARCHITECTURE.md`, `AUDIT.md` (Dec 4 audit), `EVAL.md` (numbers by date), `SECURITY.md`, `docs/` |

## Current numbers (Dec 17, 2026, branch `real-comment-checks`)

- `npm test`: 161/161. `npm run eval`: 66/66 fixtures (7 look-alikes/sample + 59 synthetic), 0 silent misses, 0 false positives.
- Synthetic letters: 96.5% of comments caught. Real comments (313, partner firms): 12% fall on a topic we check,
  50% could be answered from drawings but had no check, 38% can't be answered from drawings.
- Main JS bundle: ~343 KB.

## Gotchas

- `eval/engine.ts` pins "today" to 2026-12-05 so code-edition results don't drift with the calendar.
- With one uploaded sheet, set-level checks report NOT_CHECKED, never a finding (the item may be on a sheet not uploaded).
- 2025 CRC renumbered Chapter 3 (rooms R312, ceilings R313, smoke R310, CO R311, escape R319): cite from the pack, never inline.
- The synthetic generator stamps the date into each PDF, so `npm run synth` rewrites every fixture. Revert unchanged ones.
