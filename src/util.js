export function formatPrice(amount, currency = 'NGN') {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)
}

export function formatPhone(digits) {
  return digits ? `+${digits}` : ''
}

// Database and sign-in errors as plain sentences.
export function friendlyError(err) {
  const msg = err?.message ?? String(err)
  if (/invalid login credentials/i.test(msg)) return 'That email and password don’t match.'
  if (/email not confirmed/i.test(msg)) return 'Please confirm your email first.'
  if (/rate limit|too many/i.test(msg)) return 'Too many tries just now. Please wait a minute and try again.'
  if (/invalid totp|invalid.*code|mfa.*verif/i.test(msg)) return 'That code didn’t work. Check the time on your phone and try the newest code.'
  if (/fetch|network/i.test(msg)) return 'Couldn’t reach the market database. Check your connection and try again.'
  if (/row-level security|permission denied/i.test(msg)) return 'Your account isn’t allowed to do that. Try signing in again.'
  return msg.replace(/^.*?exception:\s*/i, '')
}
