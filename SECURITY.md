# Security and data handling

## Summary for firms

- **Your plans are yours.**
  - Plan files are encrypted with a key unique to your firm before they're stored. The storage itself only holds unreadable ciphertext.
  - Your firm's key is itself encrypted with a master key that never leaves the server.
- **Only your firm sees your work.**
  - Every request is tied to a signed-in person and their firm, and every database query is limited to that firm.
  - Private reviews are visible only to the person who made them. Team reviews are visible to your firm's members.
  - Viewers can read but not change anything.
- **Downloads are short-lived.** A plan file can only be fetched through a signed link that expires after 5 minutes and is bound to your firm.
- **No plan contents in logs.**
  - Server logs record the method, path and status only: no request bodies, no query strings, no cookies.
  - The audit trail records who did what to which document id, never what the document says.
- **You choose how long we keep it.** Each firm sets a retention period (7 days to 10 years, default 1 year). Reviews and plan files older than that are deleted automatically, and each purge is recorded in the audit log.
- **Your data doesn't train shared models.**
  - AI is off unless enabled on the server.
  - When it's on, a sheet is sent to the AI provider only when someone clicks "Ask Claude".
  - Accept/dismiss decisions on AI findings are kept for evaluation **only if your firm opts in** (`ai_training_consent`). The default is off.
- **Not certified.** This is not a SOC 2 or similar audited system. Ask before relying on it for anything that requires a certification.

## Controls, and where they're tested (`server/app.test.ts`)

| Control | Test |
|---|---|
| Firm A cannot read, list, overwrite or delete firm B's reviews | `tenant isolation › a firm cannot…` |
| Private reviews readable only by their owner inside the firm | `tenant isolation › private reviews…` |
| Viewer can't write; member can't manage people or read the audit log | `tenant isolation › viewers…` |
| Files encrypted at rest (plaintext absent from storage) | `files › are encrypted at rest…` |
| Signed URL: tampered signature refused; another firm can't mint one; expired link refused | same |
| Plan-set uploads metered | same |
| No plan contents or signed-URL signatures in the real request logs or the audit trail | `files › no plan contents in logs…` |
| Retention purge deletes old reviews and files, keeps settings | `retention` |
| AI off without a provider; AI decisions logged only with consent | `AI (Phase 3)` |

## Other measures

- **Magic-link tokens:** single use, 15-minute expiry, stored hashed.
- **Sessions:** 30 days, stored hashed, httpOnly, SameSite=Lax, Secure in production. Removing a member deletes their sessions.
- **OAuth:**
  - The authorization code flow uses PKCE and a state check.
  - The email must be verified by the provider.
  - Identity comes from the provider's userinfo endpoint over TLS.
- **Secrets** come only from the environment. The browser never receives an API key.
- **The SQL `order by` field** is allow-listed to letters and underscores; every value is a bound parameter.

## Known gaps

- No rate limiting.
- No mail provider wired (dev prints links).
- No external penetration test.
- The browser also encrypts files before upload, with a key stored in the review document. That protects stored files from the storage layer but not from anyone who can read the review.
