# Sync: live build (Dec 4) → source

The live artifact (`2864c470…`) was ahead of `main` (Dec 2). Building `main` produced the same file name as the live app's original bundle (`index-FGknfmoI.js`), so main's build is the unpatched starting point. A beautified diff against the live bundle (about 55 hunks plus a CSS diff) lists every Dec 3–4 change. Each one is ported by hand into the TypeScript source below.

## Where each change went

| Live change | Source |
|---|---|
| Code edition by date (brief date, else latest date on the plans), footnote and report text | `src/lib/checks-extra.ts` `codeEdition`, `codeEditionText`; used in `Review.tsx`, `report.ts` |
| Checks: code editions cited, setbacks vs brief, crawlspace vent calc (R408), whole-house ventilation rate (§150.0(o)) | `src/lib/checks-extra.ts` `extraChecks`, called at the end of `analyzeSheet` |
| Room word inside a note isn't a room label | `isNoteLabel`, in the room loop of `engine.ts` |
| No "ceiling height missing" on a sheet that only points to other sheets | `refsOtherSheets` and `cornerSheetNo`, in `engine.ts` |
| Window/door sizes given in plan tags; scale "AS NOTED"/NTS; corner sheet number | `sizeTags`, scale regex, `cornerSheetNo`, in `engine.ts` |
| One title-block comment per set; `new-adu` project kind | `src/lib/city.ts` `applyJurisdiction`, `PROJECT_KINDS`; `types.ts` |
| Any of 20,079 permit offices as the authority | `Jurisdiction = string`, `AuthorityField` (`ui.tsx`), used in `Review.tsx` and Settings |
| Project brief: hero link, landing band, sidebar, dashboard, setup step, scope line, uploads use the brief's office and kind | `public/brief.js` (as live), `src/lib/brief.ts` (typed hooks), `Home.tsx`, `Workspace.tsx`, `Review.tsx`, `App.tsx` |
| Report: PDF export, one balloon per cloud, brief facts, wordmark, download fallback for bytes | `src/lib/pdfExport.ts` (was `assets/gppdf-1.js`, now code-split), `report.ts` |
| Landing copy, new hero example, sample letter, compare topics, wordmark with seal mark, card scroll and tab scroll, Done button | `Home.tsx`, `compare.ts`, `ui.tsx`, `Review.tsx`, `index.css`, `index.html` |
| Permit office list | `public/authorities.json`; reproducible with `scripts/build_authorities.py` (rebuilds the published file byte-for-byte from the Census files) |
| New samples | `public/samples/Sample-Floor-Plan.pdf`, `sample-plan-set.pdf`, `sample-sheet-hero.jpg` |

New dependencies: `jspdf` 2.5.2 and `html2canvas` 1.4.1. These are the same versions the live `gppdf-1.js` was built from.

## Verification

`test/compare_build.cjs` runs one plan set through a build and prints the header, verdict, scope line, footnote, tab counts, every expanded finding on every sheet, the whole Passed list and page errors. The live build and this branch's build gave **identical output on all 15 runs**:

- 9 single plan sets: the 6 look-alike fixtures in `test/fixtures/reconstructed/`, `revised-set`, `synthetic-test-plan` and the demo.
- The 5-sheet sample set and `three-sheet-set`.
- The sample set with a California brief (exercises the setback check, title-block dedupe and edition), with a Florida brief, and the demo with a brief.

Live outputs are stored in `test/golden/live-dec4/`. Landing page, brief picker and report export were also checked on both builds: same content, and the PDF report is 4 pages on both.

The repo's own e2e tests against this build:
- `e2e_demo`, `e2e_set`, `e2e_shell`, `e2e_saved_rounds_ai` and `e2e_team` pass. `e2e_team` was updated because the export is now a PDF.
- `e2e_large_encrypted` times out waiting for `.saved-open`. **It fails the same way on `main`**, so it's an existing problem, not this port.

## Not ported

- `samples/esc-plan2.pdf` (39 pages) sits in the live artifact's file list, but nothing references it. It reads as a real plan set, so it's left out of the repo, and removing it from the artifact is your call.
- `pdfjs/wasm/*` sits in the live artifact, but neither build sets `wasmUrl`, so it's unused.
