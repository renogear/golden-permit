# The Golden Permit

Pre-check for permit plan sets: reads a plan set (PDF, screenshot or scan) in the browser,
clouds likely corrections on the sheet, ranks them by severity with code section, measurement and fix.
California (CRC 2019/2022/2025, plus San José) and Florida (FBC-R 8th/9th) rule packs; other states get general checks only.

## Run

    npm install
    npm run setup-ocr   # copies the OCR worker, cores and English data into public/ocr
    npm run dev         # app on :5173 (runs on the Claude artifact runtime, no backend needed)

With the backend (sign-in, saved reviews, billing; all optional until configured):

    npm run server      # API on :8787, embedded Postgres and encrypted files in .gp-data
    npm run dev:full    # app on :5173 with /api proxied to the server

## Test

    npm test            # unit tests, backend tests and the fixture gate (no plan may silently pass)
    npm run eval        # fixture scorecard + correction-letter eval -> eval/results/latest.json
    npm run synth       # regenerate the synthetic plans (needs Python with reportlab and pypdf, and poppler)

Browser tests (`test/e2e_*.py`, Playwright with Chrome) run against the built app:

    npx vite build && (cd dist && python3 -m http.server 8771) &
    python3 test/e2e_set.py   # and the other e2e_*.py files

## Code map

- `src/lib/engine.ts` reads one sheet: rooms, schedules, window tags, alarm legends and symbols, and runs the sheet checks
- `src/lib/set.ts`, `finalize.ts` read the set as a whole: sheet types, cross-references, once-per-set checks, jurisdiction guard
- `src/lib/checks-extra.ts`, `flchecks.ts`, `city.ts` code editions, setbacks, ventilation; Florida submittal checks; the San José layer
- `src/rules/*.json` the rule packs: thresholds and section numbers per edition, with sources and verified/draft status
- `src/lib/pdf.ts`, `pdftext.ts`, `vectors.ts`, `ocr.ts` PDF text and vector lines; in-browser OCR for images
- `src/lib/report.ts`, `pdfExport.ts`, `letter.ts`, `response.ts`, `markupExport.ts` exports: report PDF (searchable), correction list, response letter, Bluebeam markups and CSV
- `src/components/` Home, workspace, Review, SheetViewer (pan/zoom, revision clouds)
- `server/` Fastify + Postgres backend (see ARCHITECTURE.md)
- `eval/`, `test/` accuracy evaluation and tests (see EVAL.md)
