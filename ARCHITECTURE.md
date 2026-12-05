# Architecture

## Pieces

| Piece | What it is | Where |
|---|---|---|
| **Engine** | Reads a plan set (pdf.js text, Tesseract OCR for images), classifies sheets, reads rooms, schedules and alarm legends, and runs the checks. Pure TypeScript, so the same code runs in the browser and in Node for evaluation. | `src/lib/engine.ts`, `checks-extra.ts`, `sheets.ts`, `set.ts`, `finalize.ts` |
| **Rule packs** | Requirements as data: thresholds, section numbers per edition, sources, verified/draft status. California (CRC 2019/2022/2025, plus the San José layer) and Florida (FBC-R 8th/9th). Any other state gets the jurisdiction guard. | `src/rules/*.json`, `src/rules/index.ts` |
| **App** | React + Vite single-page app: upload, review, rounds, team, notes, the correction-letter export. | `src/` |
| **Backend** | Fastify (TypeScript) API with Postgres, encrypted object storage, sign-in, roles, audit, metering and server-side AI. | `server/` |
| **Evaluation** | Fixtures with expected verdicts, synthetic variants, a letter-matching eval, and a Node runner over the real engine. | `eval/`, `test/` |

## Why this stack

- **Fastify + TypeScript.** One language with the engine, so the server can run the same checks. Fastify is mature, fast, has typed routes, and its built-in pino logger supports redaction. Nothing exotic to hire for or debug.
- **Postgres.** Relational data (firms, members, roles, audit, usage) plus JSON documents for reviews (`docs.data jsonb`). Every customer row carries `org_id`, and every query filters on it.
  - Production: any managed Postgres via `DATABASE_URL`.
  - Local dev and tests: **PGlite**, the same SQL engine embedded in-process. Nothing to install, nothing paid.
- **Object storage behind an interface** (`server/storage.ts`). Local dev writes encrypted blobs to disk; an S3-compatible bucket plugs in the same way. Files are encrypted with a per-firm key **before** they reach storage, so the bucket only ever holds ciphertext.
- **Sign-in.**
  - Email magic links. Local dev prints the link; production needs a mailer passed to `buildApp({ mail })`.
  - Google and Microsoft via OpenID Connect with PKCE, turned on by setting their client IDs.
  - Sessions are random tokens in an httpOnly cookie, stored server-side only as a SHA-256 hash.
- **AI server-side.** The browser never holds an API key. AI calls are metered per firm and off until `ANTHROPIC_API_KEY` is set.

## The app on two runtimes

The app talks to storage through small interfaces (`db`, `user`, `assets` in `src/lib/platform.ts`):
- Built normally, they're the Claude artifact runtime, which is how the live MVP still runs.
- Built with `VITE_BACKEND=1` (or `VITE_API_URL`), they're the backend (`src/lib/backend.ts`). Reviews, rounds, team sharing, notes, assignments, settings and stored files all go to the API, and a sign-in screen guards the workspace.

Every feature works on both. That was checked end to end: sign in → upload → saved review listed.

## Local dev

```
npm install && npm run setup-ocr
npm run server          # API on :8787, embedded Postgres + encrypted files in .gp-data
npm run dev:full        # app on :5173 with /api proxied to the server
npm test                # fixtures gate + backend tests
npm run eval            # fixture scorecard + letter eval -> eval/results/latest.json
```

## Production settings

| Setting | What it's for |
|---|---|
| `NODE_ENV=production` | Secure cookies, no dev magic links |
| `GP_MASTER_KEY` | 32 random bytes, base64; wraps every firm's data key. Required. |
| `DATABASE_URL` | Postgres |
| `GP_APP_URL` | Frontend origin |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `MS_CLIENT_ID` / `MS_CLIENT_SECRET` / `MS_TENANT` | Optional OAuth sign-in |
| `ANTHROPIC_API_KEY` | Optional; turns AI on |

## Billing

`server/billing.ts` meters every plan set (file upload) and AI call into `usage`, and calls a `BillingProvider`. That's a no-op stub until a payment provider is chosen.

## Not built yet

- Production mail delivery: the interface exists, but no provider is wired.
- An S3 driver.
- Rate limiting.
- Live updates use polling (3–4 s) rather than push.
- A per-firm admin screen for retention, consent and the audit log: the API exists, the UI doesn't.
