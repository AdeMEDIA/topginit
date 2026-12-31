import { supabase } from '@/lib/backend'
import { RouterProvider } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { useEffect } from 'react'
import { router } from '@/router'
import { STORAGE_KEYS } from '@/lib/constants'
import { useAcademicStore } from '@/stores/academicStore'
import { useAuthStore } from '@/stores/authStore'
import { useProgressSync } from '@/hooks/useProgressSync'

export default function App() {
  const init = useAuthStore(s => s.init)
  useProgressSync()

  useEffect(() => {
    void init()
    void useAcademicStore.getState().refresh()
    const syncProfile = (event: StorageEvent) => {
      if (event.key === STORAGE_KEYS.USER || event.key === null) void init()
      if (event.key === 'topg_academic_preview' || event.key === null) void useAcademicStore.getState().refresh()
    }
    window.addEventListener('storage', syncProfile)
    const refresh = () => { if (document.visibilityState === 'visible' && navigator.onLine !== false) void useAcademicStore.getState().refresh() }
    const interval = setInterval(refresh, 30000)
    const authSubscription = supabase?.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') void router.navigate('/auth/reset-password')
      queueMicrotask(() => { void init(); void useAcademicStore.getState().refresh() })
    })
    document.addEventListener('visibilitychange', refresh)
    return () => { clearInterval(interval); authSubscription?.data.subscription.unsubscribe(); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('storage', syncProfile) }
  }, [init])

  return <MotionConfig reducedMotion="user"><RouterProvider router={router} /></MotionConfig>
}
