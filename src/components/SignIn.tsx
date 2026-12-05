import { useEffect, useState } from 'react'
import { emailLink, oauthUrl, providers } from '../lib/backend'
import { Brand } from './ui'

/* Sign-in for the Golden Permit backend: email link, plus Google or Microsoft when the server has them configured */
export default function SignIn() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [p, setP] = useState({ google: false, microsoft: false })
  useEffect(() => void providers().then(setP), [])
  return (
    <div className="signin">
      <Brand />
      <h1>Sign in to your firm’s workspace</h1>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setErr(null)
          try {
            const r = await emailLink(email)
            setSent(r.devLink ?? '')
          } catch {
            setErr('That email address didn’t work. Check it and try again.')
          }
        }}
      >
        <label>
          <span>Work email</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@firm.com" autoComplete="email" />
        </label>
        <button className="btn btn-primary" type="submit">
          Email me a sign-in link
        </button>
      </form>
      {sent != null ? (
        <p className="note" role="status">
          Check your email for the link. It works once and expires in 15 minutes.
          {sent ? (
            <>
              {' '}
              Local dev: <a href={sent}>open the sign-in link</a>.
            </>
          ) : null}
        </p>
      ) : null}
      {err ? <p className="note" role="alert">{err}</p> : null}
      {p.google || p.microsoft ? (
        <div className="signin-oauth">
          {p.google ? <a className="btn btn-ghost" href={oauthUrl('google')}>Continue with Google</a> : null}
          {p.microsoft ? <a className="btn btn-ghost" href={oauthUrl('microsoft')}>Continue with Microsoft</a> : null}
        </div>
      ) : null}
    </div>
  )
}
