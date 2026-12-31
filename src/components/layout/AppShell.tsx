import { useEffect } from 'react'
import { Outlet, useLocation, useNavigation } from 'react-router-dom'
import { Header } from './Header'
import { BottomNav } from './BottomNav'
import { Sidebar } from './Sidebar'
import { ContentSkeleton } from '@/components/ui/ContentSkeleton'
export function AppShell() {
  const { pathname } = useLocation()
  const navigation = useNavigation()
  const loading = navigation.state === 'loading' && navigation.location?.pathname !== pathname
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return <div className="app-shell"><a href="#main-content" className="skip-link">Skip to content</a><Sidebar /><div className="app-body"><Header /><main id="main-content" tabIndex={-1} className="app-main">{loading && <ContentSkeleton kind="page" />}<div hidden={loading}><Outlet /></div></main><footer className="workspace-footer"><span>© {new Date().getFullYear()} TopG</span><span>Practice · Study materials · Results</span></footer></div><BottomNav /></div>
}
