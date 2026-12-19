import { useCallback, useEffect, useState } from 'react'
import AdminHome from './AdminPage.jsx'
import { SITE_URL, supabase } from './supabase.js'
import { friendlyError } from './util.js'

// Signed out after this long without a tap, click or key press.
const IDLE_MS = 30 * 60 * 1000

// Who is at the door: signed out, signed in but not an admin, an admin who
// still has to set up or enter a two-step code, or an admin ready to work.
async function checkAccess(session) {
  if (!session) return { step: 'signin' }
  const { data: profile, error } = await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle()
  if (error) throw error
  if (profile?.role !== 'admin') return { step: 'not-admin', email: session.user.email }
  const { data: factors, error: fErr } = await supabase.auth.mfa.listFactors()
  if (fErr) throw fErr
  const verified = (factors?.totp ?? []).filter((f) => f.status === 'verified')
  if (!verified.length) return { step: 'enroll', email: session.user.email }
  const { data: aal, error: aErr } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (aErr) throw aErr
  if (aal.currentLevel !== 'aal2') return { step: 'verify', email: session.user.email, factorId: verified[0].id }
  return { step: 'ready', email: session.user.email }
}

export default function App() {
  const [access, setAccess] = useState({ step: 'loading' })
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession()
      setAccess(await checkAccess(data.session))
    } catch (err) {
      setError(friendlyError(err))
      setAccess({ step: 'signin' })
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(refresh, 0)
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setAccess({ step: 'signin' })
    })
    return () => {
      clearTimeout(t)
      data.subscription.unsubscribe()
    }
  }, [refresh])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setAccess({ step: 'signin' })
  }, [])

  // Sign out after a while without use, so a forgotten open tab doesn't stay an admin.
  useEffect(() => {
    if (access.step !== 'ready') return undefined
    let timer = setTimeout(signOut, IDLE_MS)
    const reset = () => {
      clearTimeout(timer)
      timer = setTimeout(signOut, IDLE_MS)
    }
    const events = ['pointerdown', 'keydown', 'scroll']
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    return () => {
      clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [access.step, signOut])

  if (access.step === 'ready') return <AdminHome email={access.email} onSignOut={signOut} />

  return (
    <main className="page">
      <h1>Ahiwa admin</h1>
      {access.step === 'loading' && <p className="muted">Opening…</p>}
      {access.step === 'signin' && <SignIn error={error} onDone={refresh} />}
      {access.step === 'not-admin' && (
        <section className="card form">
          <p>You’re signed in as {access.email}, which isn’t an admin account.</p>
          <button type="button" className="btn" onClick={signOut}>
            Sign out
          </button>
        </section>
      )}
      {access.step === 'enroll' && <Enroll email={access.email} onDone={refresh} onSignOut={signOut} />}
      {access.step === 'verify' && <Verify email={access.email} factorId={access.factorId} onDone={refresh} onSignOut={signOut} />}
    </main>
  )
}

function SignIn({ error: startError, onDone }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(startError)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    setBusy(false)
    if (err) return setError(friendlyError(err))
    onDone()
  }
  return (
    <form className="card form" onSubmit={submit}>
      <p className="muted">For Ahiwa admins only. You’ll need your authenticator app for a code after your password.</p>
      <label>
        Email
        <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <label>
        Password
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
      <p className="muted small">
        Forgot your password? Reset it from the <a href={`${SITE_URL}/sell`}>Sell page on the shop site</a>, then come back
        here.
      </p>
    </form>
  )
}

// First time: add Ahiwa to an authenticator app (Google Authenticator,
// Microsoft Authenticator, 1Password and so on) and confirm with a code.
function Enroll({ email, onDone, onSignOut }) {
  const [factor, setFactor] = useState(null) // { id, qr, secret }
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    ;(async () => {
      // clear out any set-up that was started and never finished
      const { data } = await supabase.auth.mfa.listFactors()
      for (const f of data?.all ?? []) {
        if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id })
      }
      const { data: enrolled, error: err } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `Ahiwa admin ${new Date().toISOString().slice(0, 10)}`,
      })
      if (!live) return
      if (err) return setError(friendlyError(err))
      setFactor({ id: enrolled.id, qr: enrolled.totp.qr_code, secret: enrolled.totp.secret })
    })()
    return () => {
      live = false
    }
  }, [])

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() })
    setBusy(false)
    if (err) return setError(friendlyError(err))
    onDone()
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>Set up two-step sign-in</h2>
      <p className="muted">
        Signed in as {email}. Admins need a code from an authenticator app each time they sign in, so a stolen password
        isn’t enough.
      </p>
      <ol className="small">
        <li>Open an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.</li>
        <li>Add an account and scan this code, or type the key below it.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      {factor ? (
        <>
          <img src={factor.qr} alt="Code to scan in your authenticator app" className="mfa-qr" />
          <p className="small">
            Key: <code className="mfa-secret">{factor.secret}</code>
          </p>
        </>
      ) : (
        !error && <p className="muted">Preparing…</p>
      )}
      <label>
        6-digit code
        <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="btn" type="submit" disabled={busy || !factor}>
        {busy ? 'Checking…' : 'Turn on two-step sign-in'}
      </button>
      <button type="button" className="btn btn--ghost btn--small" onClick={onSignOut}>
        Sign out
      </button>
    </form>
  )
}

function Verify({ email, factorId, onDone, onSignOut }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() })
    setBusy(false)
    if (err) return setError(friendlyError(err))
    onDone()
  }
  return (
    <form className="card form" onSubmit={submit}>
      <h2>Enter your code</h2>
      <p className="muted">Signed in as {email}. Open your authenticator app and enter the 6-digit code for Ahiwa.</p>
      <label>
        6-digit code
        <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Checking…' : 'Continue'}
      </button>
      <button type="button" className="btn btn--ghost btn--small" onClick={onSignOut}>
        Sign out
      </button>
    </form>
  )
}
