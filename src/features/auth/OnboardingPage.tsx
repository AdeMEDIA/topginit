import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { saveStudentDetails, authErrorMessage } from '@/services/auth'
import { activeSemester } from '@/services/access'
import { useAcademicStore } from '@/stores/academicStore'
import { nextAccountPath } from '@/lib/authRouting'
import { Button } from '@/components/ui/Button'
import { FACULTIES } from '@/data/faculties'
import { useAuthStore } from '@/stores/authStore'
import { AuthLayout } from './AuthLayout'
import { LEVELS, studentDetailsSchema } from './validation'

type FormData = z.infer<typeof studentDetailsSchema>
export function OnboardingPage() {
  const navigate = useNavigate()
  const { search } = useLocation()
  const { user, updateUser, logout } = useAuthStore()
  const [error, setError] = useState('')
  const [leaving, setLeaving] = useState(false)
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(studentDetailsSchema),
    defaultValues: { faculty: user?.faculty || '', department: user?.department || '' },
  })
  const faculty = watch('faculty')
  const departments = FACULTIES.find(item => item.id === faculty)?.departments ?? []
  if (!user) return <Navigate to="/auth/signin" replace />

  const submit = async (data: FormData) => {
    setError('')
    const patch = { ...data, semester: activeSemester(useAcademicStore.getState().settings, data.level), onboardingComplete: true }
    try {
      await saveStudentDetails({ ...user, ...patch })
      updateUser(patch)
      navigate(nextAccountPath(search), { replace: true })
    } catch (error) { setError(authErrorMessage(error, 'Unable to save your details. Please try again.')) }
  }
  const leave = async () => {
    setLeaving(true); setError('')
    try { await logout(); navigate('/auth/signin', { replace: true }) }
    catch (error) { setError(authErrorMessage(error, 'Unable to log out. Please try again.')) }
    finally { setLeaving(false) }
  }
  return <AuthLayout title="Student details" description="Select your faculty, department, and current level to see your courses.">
    <form className="account-form" onSubmit={handleSubmit(submit)} noValidate aria-busy={isSubmitting}>
      {error && <p className="account-alert" role="alert">{error}</p>}
      <div className="account-select">
        <label htmlFor="faculty">Faculty</label>
        <select id="faculty" required disabled={isSubmitting || leaving} aria-invalid={!!errors.faculty} aria-describedby={errors.faculty ? 'faculty-error' : undefined} {...register('faculty', { onChange: () => setValue('department', '') })}>
          <option value="">Select faculty</option>
          {FACULTIES.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        {errors.faculty && <p className="account-field-error" id="faculty-error" role="alert">{errors.faculty.message}</p>}
      </div>
      <div className="account-select">
        <label htmlFor="department">Department</label>
        <select id="department" required disabled={!faculty || isSubmitting || leaving} aria-invalid={!!errors.department} aria-describedby={errors.department ? 'department-error' : undefined} {...register('department')}>
          <option value="">{faculty ? 'Select department' : 'Select a faculty first'}</option>
          {departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        {errors.department && <p className="account-field-error" id="department-error" role="alert">{errors.department.message}</p>}
      </div>
      <div className="account-select">
        <label htmlFor="level">Level</label>
        <select id="level" required defaultValue="" disabled={isSubmitting || leaving} aria-invalid={!!errors.level} aria-describedby={errors.level ? 'level-error' : undefined} {...register('level')}>
          <option value="">Select current level</option>
          {LEVELS.map(level => <option key={level} value={level}>{level} Level</option>)}
        </select>
        {errors.level && <p className="account-field-error" id="level-error" role="alert">{errors.level.message}</p>}
      </div>
      <p className="account-hint">Your administrator controls semester access.</p>
      <Button type="submit" fullWidth loading={isSubmitting} disabled={leaving} className="account-submit">{isSubmitting ? 'Saving details...' : 'Save and continue'}</Button>
    </form>
    <p className="account-switch">Signed in as {user.email}<br /><button type="button" className="account-link" disabled={isSubmitting || leaving} onClick={() => void leave()}>{leaving ? 'Logging out...' : 'Log out'}</button></p>
  </AuthLayout>
}
