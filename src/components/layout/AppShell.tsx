import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Header } from './Header'
import { BottomNav } from './BottomNav'
import { Sidebar } from './Sidebar'
export function AppShell() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return <div className="app-shell"><a href="#main-content" className="skip-link">Skip to content</a><Sidebar /><div className="app-body"><Header /><main id="main-content" tabIndex={-1} className="app-main"><Outlet /></main><footer className="workspace-footer"><span>© {new Date().getFullYear()} TopG</span><span>Practice · Study materials · Results</span></footer></div><BottomNav /></div>
}
