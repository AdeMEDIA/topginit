import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase, localPreview } from '@/lib/backend'
import { requestPasswordReset, authErrorMessage } from '@/services/auth'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { AuthLayout } from './AuthLayout'
import { emailSchema } from './validation'

const schema = z.object({ email: emailSchema })
export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState('')
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) })
  const submit = async ({ email }: z.infer<typeof schema>) => {
    setError('')
    try { await requestPasswordReset(email); setSentTo(email) }
    catch (error) { setError(authErrorMessage(error, 'Unable to send a reset link. Please try again.')) }
  }
  return <AuthLayout title={sentTo ? 'Check your email' : 'Forgot password?'} description={sentTo ? undefined : 'Enter your account email to request a reset link.'}>
    <div className="account-actions">
      {!supabase ? <p className="account-notice">{localPreview ? 'Email recovery is unavailable in local preview. Use the password you registered with in this browser.' : 'Password recovery is not available yet. Please contact the administrator.'}</p> : sentTo ? <div className="account-notice" role="status"><p>If an account exists for <strong>{sentTo}</strong>, you will receive a password reset link. Check your inbox and spam folder.</p><p>Open the newest link directly from your email in this browser. Each link works once.</p></div> :
        <form className="account-form" onSubmit={handleSubmit(submit)} noValidate aria-busy={isSubmitting}>
          {error && <p className="account-alert" role="alert">{error}</p>}
          <Input type="email" label="Email address" required readOnly={isSubmitting} autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" error={errors.email?.message} {...register('email')} />
          <Button type="submit" fullWidth loading={isSubmitting} className="account-submit">{isSubmitting ? 'Sending link...' : 'Send reset link'}</Button>
        </form>}
      <Link to="/auth/signin" className="account-link account-back"><ArrowLeft size={15} /> Back to log in</Link>
    </div>
  </AuthLayout>
}
