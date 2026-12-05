import { useEffect, useState } from 'react'
import { Mail } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { resendConfirmation, authErrorMessage } from '@/services/auth'

export function EmailConfirmation({ email, recentlySent = false, onBack, backLabel }: { email: string; recentlySent?: boolean; onBack: () => void; backLabel: string }) {
  const [seconds, setSeconds] = useState(recentlySent ? 60 : 0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  useEffect(() => {
    if (seconds <= 0) return
    const timer = window.setTimeout(() => setSeconds(value => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [seconds])

  const resend = async () => {
    setLoading(true); setError(''); setSent(false)
    try { await resendConfirmation(email); setSeconds(60); setSent(true) }
    catch (error) { setError(authErrorMessage(error, 'Unable to resend the email. Please try again.')) }
    finally { setLoading(false) }
  }
  return <div className="account-actions">
    <span className="account-email-icon" aria-hidden="true"><Mail size={22} /></span>
    <p className="account-status">Open the confirmation link in your email to activate your account. Check your spam folder if it has not arrived.</p>
    {error && <p className="account-alert" role="alert">{error}</p>}
    {sent && <p className="account-notice" role="status">Confirmation email requested. Please check your inbox.</p>}
    <Button type="button" fullWidth loading={loading} disabled={seconds > 0} className="account-submit" onClick={() => void resend()}>{seconds > 0 ? 'Resend email in ' + seconds + 's' : 'Resend confirmation email'}</Button>
    <button type="button" className="account-link account-back" onClick={onBack}>{backLabel}</button>
  </div>
}
