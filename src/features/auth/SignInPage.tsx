import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { AuthError, authErrorMessage, signIn } from '@/services/auth'
import { useAuthStore } from '@/stores/authStore'
import { accountPath, nextAccountPath } from '@/lib/authRouting'
import { AuthLayout } from './AuthLayout'
import { PasswordInput } from './PasswordInput'
import { EmailConfirmation } from './EmailConfirmation'
import { signInSchema } from './validation'

type FormData = z.infer<typeof signInSchema>
export function SignInPage() {
  const navigate = useNavigate()
  const { search } = useLocation()
  const next = nextAccountPath(search)
  const { user, isLoaded, setUser, error: sessionError } = useAuthStore()
  const [error, setError] = useState('')
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormData>({ resolver: zodResolver(signInSchema) })

  if (!isLoaded) return <AuthLayout title="Log in"><p role="status" className="account-status">Loading account...</p></AuthLayout>
  if (user && user.id !== 'guest') return <Navigate to={user.onboardingComplete ? next : accountPath('/onboarding', next)} replace />
  const submit = async (data: FormData) => {
    setError('')
    try {
      const profile = await signIn(data.email, data.password)
      setUser(profile)
      navigate(profile.onboardingComplete ? next : accountPath('/onboarding', next), { replace: true })
    } catch (error) {
      if (error instanceof AuthError && error.code === 'email_not_confirmed') setUnconfirmedEmail(data.email)
      else setError(authErrorMessage(error, 'Unable to log in. Please try again.'))
    }
  }
  if (unconfirmedEmail) return <AuthLayout title="Confirm your email" description={<>Check <strong>{unconfirmedEmail}</strong> for your confirmation link.</>}>
    <EmailConfirmation email={unconfirmedEmail} onBack={() => setUnconfirmedEmail('')} backLabel="Back to log in" />
  </AuthLayout>

  return <AuthLayout title="Log in" description="Enter your email and password.">
    <form onSubmit={handleSubmit(submit)} className="account-form" noValidate aria-busy={isSubmitting}>
      {(error || sessionError) && <div className="account-alert" role="alert">{error || sessionError}</div>}
      <Input label="Email address" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" required readOnly={isSubmitting} error={errors.email?.message} {...register('email')} />
      <PasswordInput autoComplete="current-password" required readOnly={isSubmitting} error={errors.password?.message} {...register('password')} />
      <Link to="/auth/forgot-password" className="account-link account-forgot">Forgot password?</Link>
      <Button type="submit" fullWidth loading={isSubmitting} className="account-submit">{isSubmitting ? 'Logging in...' : 'Log in'}</Button>
    </form>
    <p className="account-switch">Don't have an account? <Link className="account-link" to={accountPath('/auth/signup', next)}>Sign up</Link></p>
  </AuthLayout>
}
