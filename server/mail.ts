/* Sign-in email through Resend's HTTP API (one documented call). Off unless RESEND_API_KEY and MAIL_FROM are set. */
export function resendMailer(apiKey: string, from: string, f: typeof fetch = fetch) {
  return async (to: string, link: string) => {
    const r = await f('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        subject: 'Your Golden Permit sign-in link',
        text: `Sign in to Golden Permit:\n\n${link}\n\nThe link works once and expires in 15 minutes. If you didn't ask for it, ignore this email.`,
      }),
    })
    if (!r.ok) throw new Error(`Mail send failed: ${r.status}`)
  }
}
