# Data sources for evaluation

The evaluation needs real plan sets **paired with** the correction letters issued on them. Public comment data is plentiful. Public plan sets are not, and pairing them takes a records request. Everything below was checked on Dec 4, 2026.

## Correction comments (public, downloadable)

| Source | What it holds | Pairing with plans | Status |
|---|---|---|---|
| Seattle SDCI **Plan Comments**, `cos-data.seattle.gov/e285-aq8h` (Socrata) | One row per comment: permit number, letter title, review type, cycle, comment text, and a link to the correction letter in SDCI's document library | Best candidate. Seattle says approved construction plans need an individually written request to the SDCI Microfilm Library (SCI_Microfilm@seattle.gov), and other project documents, including comment letters, are in the Seattle Services Portal | Used: 21,349 comments on 635 single-family/duplex permits (`eval/letters.ts`) |
| Seattle **Building Permits**, `76t5-zqzr`, and **Plan Review**, `tqk8-y2z5` | Permit class, description, review cycles | Joins to Plan Comments on permit number | Used for permit class and cycle counts |
| Cincinnati **Building Permits (Combo) w/ Plan Review Comments**, `data.cincinnati-oh.gov/thvx-5mem` | Plan-examiner letter text per permit | Plans through an Ohio public records request | Used in the Dec 2 check library (113,824 comments) |
| Greensboro, NC **Plan Review & Tracking** | Review-point comments; the City's electronic system lets applicants download plans and retrieve comments (mark-ups) | Applicant-side only; ask the City for a public-records extract | Used (limited): 16,625 building/fire/MEP comments |

## Official lists of common corrections (no plans, but they rank what to build)

All are in the Dec 2 check library (`/home/claude/data/work/check_library.csv`, 32 checks ranked by share of comments):
- Los Angeles correction sheets (single-family, R1/R2, adaptive reuse)
- Newport Beach residential (285 items)
- Houston most common comments (109)
- San Antonio developer delays (166)
- Oakland Park, FL rejection reasons (96, cites the FBC)
- Seattle multifamily top mistakes (31)

## Getting paired data

1. **Seattle.** Pick single-family permits from `e285-aq8h` with cycle-1 correction letters, then email SCI_Microfilm@seattle.gov with each permit number and address for the plans. This is a manual, one-request-per-permit process, so start with 20.
2. **Firms in the outreach.** Their own submitted sets plus the letters they got back, under a written data agreement. This is the fastest route, and the pricing idea of free use in exchange for plan and correction data fits it. These are client plans: they need the firm's permission, and they stay out of the repo.
3. **Florida public records (Ch. 119).** Request plans and correction comments for issued single-family permits from the Phase 4 office.

## Terms

- Socrata exports are under each city's open-data terms. Scrape nothing that sits behind a login.
- Plans obtained by records request can carry copyright. Use them for evaluation only, keep them out of the repo, and never use them to train shared models.
