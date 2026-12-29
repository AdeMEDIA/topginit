import { accountPath, nextAccountPath } from '@/lib/authRouting'
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '@/stores/authStore'
import { useAcademicStore } from '@/stores/academicStore'
import { backendConfigured } from '@/lib/backend'
import { COURSES } from '@/data/courses'
import { canAccessAdministration, courseAccess } from '@/services/access'
import { Link } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'

function RouteLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center gap-3 text-sm muted" role="status">
      <span className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
      Loading...
    </div>
  )
}

function AuthGuard() {
  const { user, isLoaded } = useAuthStore()
  const academic = useAcademicStore()
  const location = useLocation()
  const next = location.pathname + location.search + location.hash
  if (!isLoaded) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
    </div>
  )
  if (!user) return <Navigate to={accountPath('/auth/signin', next)} replace />
  if (!user.onboardingComplete) return <Navigate to={accountPath('/onboarding', next)} replace />
  if (academic.error) return <div className="min-h-screen grid place-items-center p-6"><div className="panel empty-library"><h1>Unable to load semester settings</h1><p role="alert">{academic.error}</p><button className="text-link" onClick={() => void academic.refresh()}>Retry</button></div></div>
  if (!academic.ready) return <RouteLoader />
  return <Outlet key={user.id} />
}

function OnboardingGuard() {
  const { user, isLoaded } = useAuthStore()
  const { search } = useLocation()
  const next = nextAccountPath(search)
  if (!isLoaded) return <div className="min-h-screen grid place-items-center" role="status">Loading your profile...</div>
  if (!user) return <Navigate to={accountPath('/auth/signin', next)} replace />
  if (user.onboardingComplete) return <Navigate to={next} replace />
  return <Outlet />
}

function AdminGuard() {
  const { user } = useAuthStore()
  if (!canAccessAdministration(user, backendConfigured)) return <Navigate to="/app/dashboard" replace />
  return <Outlet />
}
function ChallengeGuard() {
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const available = COURSES.filter(c => courseAccess(c, user, settings) === 'available')
  if (!available.length) return <div className="panel empty-library"><h1>Challenges unavailable</h1><p>No question banks have been published for your active semester.</p><Link className="text-link" to="/app/games">Back to challenges</Link></div>
  return <Outlet key={[settings.revision, user?.level, user?.faculty, user?.department].join(':')} />
}

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/app/dashboard" replace /> },
  {
    path: '/auth',
    HydrateFallback: RouteLoader,
    element: <Outlet />,
    children: [
      { path: 'signin',          lazy: async () => ({ Component: (await import('@/features/auth/SignInPage')).SignInPage }) },
      { path: 'signup',          lazy: async () => ({ Component: (await import('@/features/auth/SignUpPage')).SignUpPage }) },
      { path: 'reset-password', lazy: async () => ({ Component: (await import('@/features/auth/ResetPasswordPage')).ResetPasswordPage }) },
      { path: 'forgot-password', lazy: async () => ({ Component: (await import('@/features/auth/ForgotPasswordPage')).ForgotPasswordPage }) },
    ],
  },
  {
    path: '/onboarding',
    HydrateFallback: RouteLoader,
    element: <OnboardingGuard />,
    children: [{ index: true, lazy: async () => ({ Component: (await import('@/features/auth/OnboardingPage')).OnboardingPage }) }],
  },
  {
    path: '/app',
    HydrateFallback: RouteLoader,
    element: <AuthGuard />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true,               element: <Navigate to="/app/dashboard" replace /> },
          { path: 'dashboard',         lazy: async () => ({ Component: (await import('@/features/dashboard/DashboardPage')).DashboardPage }) },
          { path: 'library', lazy: async () => ({ Component: (await import('@/features/library/LibraryPage')).LibraryPage }) },
          { path: 'library/category/:categoryId', lazy: async () => ({ Component: (await import('@/features/library/CategoryLibraryPage')).CategoryLibraryPage }) },
          { path: 'library/:courseId', lazy: async () => ({ Component: (await import('@/features/library/CourseLibraryPage')).CourseLibraryPage }) },
          { path: 'library/:courseId/:topicId', lazy: async () => ({ Component: (await import('@/features/library/TopicLibraryPage')).TopicLibraryPage }) },
          { element: <AdminGuard />, children: [{ path: 'admin', lazy: async () => ({ Component: (await import('@/features/admin/AdminPage')).AdminPage }) }] },
          { path: 'practice',          lazy: async () => ({ Component: (await import('@/features/practice/PracticePage')).PracticePage }) },
          { path: 'practice/:courseId', lazy: async () => ({ Component: (await import('@/features/practice/CourseDetailPage')).CourseDetailPage }) },
          { path: 'games',             lazy: async () => ({ Component: (await import('@/features/games/GamesPage')).GamesPage }) },
          { element: <ChallengeGuard />, children: [
          { path: 'games/millionaire', lazy: async () => ({ Component: (await import('@/features/games/MillionairePage')).MillionairePage }) },
          { path: 'games/daily',       lazy: async () => ({ Component: (await import('@/features/games/DailyChallengePage')).DailyChallengePage }) },
          { path: 'games/timeattack',  lazy: async () => ({ Component: (await import('@/features/games/TimeAttackPage')).TimeAttackPage }) },
          ] },
          { path: 'analytics',         lazy: async () => ({ Component: (await import('@/features/analytics/AnalyticsPage')).AnalyticsPage }) },
          { path: 'leaderboard',       lazy: async () => ({ Component: (await import('@/features/leaderboard/LeaderboardPage')).LeaderboardPage }) },
          { path: 'profile',           lazy: async () => ({ Component: (await import('@/features/profile/ProfilePage')).ProfilePage }) },
          { path: 'settings',          lazy: async () => ({ Component: (await import('@/features/profile/ProfilePage')).ProfilePage }) },
          { path: 'result/:resultId',  lazy: async () => ({ Component: (await import('@/features/practice/ResultPage')).ResultPage }) },
        ],
      },
      // Exam runs full-screen outside the AppShell
      { path: 'exam/:courseId', lazy: async () => ({ Component: (await import('@/features/practice/ExamPage')).ExamPage }) },
    ],
  },
  { path: '*', element: <Navigate to="/auth/signin" replace /> },
])
