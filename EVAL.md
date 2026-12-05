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
