# Deploying Golden Permit

The app and the API run as one service: the server serves the built app from `GP_STATIC_DIR` and the API under `/api`. Every optional service (email, Google/Microsoft sign-in, Stripe, AI) is off until its environment variables are set. See `.env.example`.

**Status:** the steps below were run end to end locally (backend-mode build, server serving it, sign-in by magic link, Stripe-gated saving with test keys). The Dockerfile follows the same steps but hasn't been built in a container yet.

## What you need to decide or create first (these cost money or need your accounts)

| Item | Why | Notes |
|---|---|---|
| A domain | Magic links, OAuth and Stripe redirects need a stable URL | Set `GP_APP_URL` to it |
| A host for one container | Runs the app and API | Any platform that runs a Dockerfile with a persistent volume or managed Postgres (e.g. Fly.io, Render, Railway) |
| Postgres | Reviews, users, billing | Managed Postgres via `DATABASE_URL`. Without it the embedded database lives in `GP_DATA_DIR`: put that on a persistent volume and back it up |
| File storage | Encrypted plan files | Today: `GP_DATA_DIR/objects` on the persistent volume. S3-compatible storage plugs into `server/storage.ts` when volume size becomes a limit |
| Resend account + verified sending domain | Email sign-in links | `RESEND_API_KEY`, `MAIL_FROM`. Without it, production email sign-in returns "off" (never a fake "sent") |
| Stripe account | Payment | Create a Product and Price, then a webhook endpoint for `https://<domain>/api/billing/webhook` with events `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted` |
| Google / Microsoft OAuth apps (optional) | One-click sign-in | Redirect URIs: `https://<domain>/api/auth/oauth/google/callback` and `/microsoft/callback` |

## Required environment in production

- `NODE_ENV=production`
- `GP_MASTER_KEY`: 32 random bytes, base64 (`openssl rand -base64 32`). It wraps every firm's encryption key: store it in the host's secret manager and back it up separately. Losing it makes stored plan files unreadable.
- `GP_APP_URL=https://<domain>`
- At least one sign-in method (Resend, or Google/Microsoft).

## How billing works

- A **new review is one plan set**. That's what's metered and, with Stripe on, what uses a credit. Revision rounds of the same review are not charged again. File uploads are not counted (files are stored in encrypted chunks).
- `STRIPE_MODE=payment`: each paid Checkout adds `STRIPE_CREDITS` plan sets. `STRIPE_MODE=subscription`: an active subscription removes the limit.
- `GP_FREE_SETS` plan sets for each new firm (default 1).
- Out of plan sets: the review still opens and can be read, but isn't saved, and a bar offers **Buy plan checks** (firm admins only).
- Webhooks are verified with the signing secret, rejected after 5 minutes, and each Stripe event is applied once (retries are no-ops).
- Pricing (the Price, credits per purchase, free sets) is yours to set; nothing is hard-coded.

## Before launch (not done yet)

- **Content Security Policy:** security headers are on, but CSP is off because pdf.js and OCR use workers and WebAssembly. Add a CSP that allows `'wasm-unsafe-eval'` and `worker-src blob:` and test uploads.
- **Backups:** daily Postgres backups and a copy of `GP_MASTER_KEY` kept apart from them.
- **Legal:** `docs/legal/` has drafts for counsel. Don't publish them as-is.
- **Monitoring:** `GET /api/health` checks the database. Point the platform's health check and an uptime monitor at it.
