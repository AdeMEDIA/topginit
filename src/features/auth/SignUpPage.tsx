import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { signUp, authErrorMessage } from '@/services/auth'
import { useAuthStore } from '@/stores/authStore'
import { accountPath, nextAccountPath } from '@/lib/authRouting'
import { AuthLayout } from './AuthLayout'
import { PasswordInput } from './PasswordInput'
import { EmailConfirmation } from './EmailConfirmation'
import { signUpSchema } from './validation'

type FormData = z.infer<typeof signUpSchema>
export function SignUpPage() {
  const navigate = useNavigate()
  const { search } = useLocation()
  const next = nextAccountPath(search)
  const { user, isLoaded, setUser } = useAuthStore()
  const [error, setError] = useState('')
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const { register, handleSubmit, resetField, formState: { errors, isSubmitting } } = useForm<FormData>({ resolver: zodResolver(signUpSchema) })

  if (!isLoaded) return <AuthLayout title="Create an account"><p role="status" className="account-status">Loading account...</p></AuthLayout>
  if (user && user.id !== 'guest') return <Navigate to={user.onboardingComplete ? next : accountPath('/onboarding', next)} replace />
  const submit = async (data: FormData) => {
    setError('')
    try {
      const profile = await signUp(data.email, data.password, data.name)
      if (!profile) {
        setConfirmationEmail(data.email)
        resetField('password'); resetField('confirm')
        return
      }
      setUser(profile)
      navigate(accountPath('/onboarding', next), { replace: true })
    } catch (error) { setError(authErrorMessage(error, 'Unable to create your account. Please try again.')) }
  }
  if (confirmationEmail) return <AuthLayout title="Check your email" description={<>Check <strong>{confirmationEmail}</strong> for a confirmation link.</>}>
    <EmailConfirmation email={confirmationEmail} recentlySent onBack={() => setConfirmationEmail('')} backLabel="Use a different email" />
    <p className="account-switch">Already confirmed? <Link className="account-link" to={accountPath('/auth/signin', next)}>Log in</Link></p>
  </AuthLayout>

  return <AuthLayout title="Create an account" description="Register with your name and email address.">
    <form onSubmit={handleSubmit(submit)} className="account-form" noValidate aria-busy={isSubmitting}>
      {error && <div className="account-alert" role="alert">{error}</div>}
      <Input label="Full name" autoComplete="name" required readOnly={isSubmitting} error={errors.name?.message} {...register('name')} />
      <Input label="Email address" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" required readOnly={isSubmitting} error={errors.email?.message} {...register('email')} />
      <PasswordInput autoComplete="new-password" required readOnly={isSubmitting} aria-describedby="password-requirement" error={errors.password?.message} {...register('password')} />
      <p className="account-hint" id="password-requirement">At least 8 characters.</p>
      <PasswordInput label="Confirm password" autoComplete="new-password" required readOnly={isSubmitting} error={errors.confirm?.message} {...register('confirm')} />
      <Button type="submit" loading={isSubmitting} fullWidth className="account-submit">{isSubmitting ? 'Creating account...' : 'Create account'}</Button>
    </form>
    <p className="account-switch">Already have an account? <Link className="account-link" to={accountPath('/auth/signin', next)}>Log in</Link></p>
  </AuthLayout>
}
