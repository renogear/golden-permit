# Privacy Policy (DRAFT for counsel review; not in effect)

Written from what the software does today. **[Counsel: CCPA/CPRA and other state-law requirements; whether Golden Permit is a "service provider" to firms.]**

## What we collect
- **Account:** email, name, firm, role; sign-in method (email link, Google or Microsoft).
- **Plan files and reviews you upload:** stored encrypted with a key unique to your firm (AES-256-GCM), itself wrapped by a master key. Files are downloaded only through links that expire in 5 minutes.
- **Usage:** a count of plan sets and AI calls per firm, for billing.
- **Audit log:** who did what (e.g. "uploaded a file", "invited a member"), never plan contents.
- **Logs:** request method, path and status. No request bodies, query strings, cookies or plan contents.
- **Payments:** handled by Stripe. We store the Stripe customer and subscription identifiers, not card numbers.

## Who processes it
- **Hosting and database provider:** **[Counsel: name once chosen]**.
- **Resend:** sends sign-in emails (your email address and the link).
- **Stripe:** payments.
- **Anthropic:** only when the AI second look is turned on and you ask for it; the sheet images for that request are sent to Anthropic's API.

## Retention
Each firm sets a retention period (default 365 days). Plan files and reviews older than that are deleted automatically, and the deletion is logged.

## AI training
Off by default. With a firm admin's explicit consent, whether AI findings were accepted or dismissed is logged to evaluate accuracy. Plans are never used to train shared models without that opt-in.

## Your choices
Firm admins can change retention, remove members and delete reviews. **[Counsel: access/deletion request process and contact.]**
