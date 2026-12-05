import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { supabase } from '@/lib/backend'
import { AuthError, updatePassword, authErrorMessage, getPasswordRecoveryState, missingRecoveryMessage, type PasswordRecoveryState } from '@/services/auth'
import { Button } from '@/components/ui/Button'
import { AuthLayout } from './AuthLayout'
import { PasswordInput } from './PasswordInput'
import { resetPasswordSchema } from './validation'

export function ResetPasswordPage() {
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [recovery, setRecovery] = useState<PasswordRecoveryState | { status: 'checking' }>({ status: 'checking' })
  const sessionGeneration = useRef(0)
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<z.infer<typeof resetPasswordSchema>>({ resolver: zodResolver(resetPasswordSchema) })

  useEffect(() => {
    let active = true
    let revision = 0
    const check = async () => {
      const request = ++revision
      setRecovery({ status: 'checking' })
      const result = await getPasswordRecoveryState()
      if (active && request === revision) setRecovery(result)
    }
    void check()
    const subscription = supabase?.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') {
        ++sessionGeneration.current
        ++revision
        reset()
        setRecovery({ status: 'invalid', message: missingRecoveryMessage })
      } else if (event === 'PASSWORD_RECOVERY') {
        queueMicrotask(() => { if (active) void check() })
      }
    })
    return () => { active = false; ++sessionGeneration.current; subscription?.data.subscription.unsubscribe() }
  }, [reset])

  const submit = async ({ password }: z.infer<typeof resetPasswordSchema>) => {
    if (recovery.status !== 'ready') return
    const generation = sessionGeneration.current
    setError('')
    try {
      await updatePassword(password)
      if (generation !== sessionGeneration.current) return
      reset()
      setDone(true)
    }
    catch (error) {
      if (generation !== sessionGeneration.current) return
      if (error instanceof AuthError && ['recovery_session_missing', 'session_not_found', 'session_expired', 'refresh_token_not_found', 'refresh_token_already_used'].includes(error.code ?? '')) {
        reset()
        setRecovery({ status: 'invalid', message: missingRecoveryMessage })
      } else setError(authErrorMessage(error, 'Unable to update your password. Request another reset link and try again.'))
    }
  }
  const title = done ? 'Password updated' : recovery.status === 'checking' ? 'Checking reset link' : recovery.status === 'ready' ? 'Set a new password' : recovery.status === 'error' ? 'Unable to check reset link' : 'Reset link unavailable'
  return <AuthLayout title={title} description={done ? 'Your new password is ready to use.' : recovery.status === 'ready' ? 'Use at least 8 characters.' : undefined}>
    {done ? <Link className="account-link" to="/app/dashboard">Continue to your account</Link> : recovery.status === 'checking' ? <p className="account-status" role="status">Checking your password reset session...</p> : recovery.status !== 'ready' ?
      <div className="account-actions">
        <p className="account-notice" role="alert">{recovery.message}</p>
        {recovery.status === 'error' && <Button fullWidth onClick={() => window.location.reload()}>Try again</Button>}
        {supabase && <Link className="account-link" to="/auth/forgot-password">Request another reset link</Link>}
        <Link className="account-link account-back" to="/auth/signin">Back to log in</Link>
      </div> :
      <form className="account-form" onSubmit={handleSubmit(submit)} noValidate aria-busy={isSubmitting}>
        {error && <p className="account-alert" role="alert">{error}</p>}
        <PasswordInput label="New password" autoComplete="new-password" required readOnly={isSubmitting} error={errors.password?.message} {...register('password')} />
        <PasswordInput label="Confirm new password" autoComplete="new-password" required readOnly={isSubmitting} error={errors.confirm?.message} {...register('confirm')} />
        <Button type="submit" fullWidth loading={isSubmitting} className="account-submit">{isSubmitting ? 'Updating password...' : 'Update password'}</Button>
        <Link className="account-link account-back" to="/auth/forgot-password">Request another reset link</Link>
      </form>}
  </AuthLayout>
}
