# The Golden Permit

Pre-check for permit plan sets: reads a plan set (PDF, screenshot or scan) in the browser,
clouds likely corrections on the sheet, ranks them by severity with code section, measurement and fix.

## Run
    npm install
    npm run setup-ocr   # copies OCR worker, cores and English data into public/ocr
    npm run dev

## Code map
- src/lib/engine.ts   plan reading + California Residential Code checks
- src/lib/city.ts     City of San José layer (Form #352, Bulletin #211) and plan-set contents
- src/lib/compare.ts  match a city correction letter to findings
- src/lib/ocr.ts      in-browser OCR for images + wall finding for room outlines
- src/lib/report.ts   exportable HTML report with marked-up sheets
- src/components/     Home, Review workspace, SheetViewer (pan/zoom, revision clouds)
