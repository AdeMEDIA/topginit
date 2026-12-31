import { useState } from 'react'
import { Moon, Sun, Search, ChevronDown } from 'lucide-react'
import { useThemeStore } from '@/stores/themeStore'
import { useAuthStore } from '@/stores/authStore'
import { Avatar } from '@/components/ui/Avatar'
import { Brand } from '@/components/ui/Brand'
import { Link, useLocation, useNavigate } from 'react-router-dom'
const TITLES: Record<string, string> = { dashboard: 'Overview', library: 'Library', admin: 'Administration', practice: 'Practice', analytics: 'Stats', games: 'Games', leaderboard: 'Personal bests', profile: 'My profile', settings: 'Profile & settings', result: 'Results' }
export function Header() {
  const { resolved, toggle } = useThemeStore()
  const { user } = useAuthStore()
  const location = useLocation()
  const section = location.pathname.split('/')[2]
  const isDashboard = section === 'dashboard'
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  return <header className={isDashboard ? 'app-header app-header-home' : 'app-header'}>
    <div className="header-breadcrumb"><span>TopG</span><span>/</span><strong>{TITLES[section] ?? 'TopG'}</strong></div>
    {isDashboard && <div className="header-mobile-brand"><Brand /></div>}
    <form className="header-search" role="search" onSubmit={e => { e.preventDefault(); navigate((section === 'library' ? '/app/library?q=' : '/app/practice?q=') + encodeURIComponent(query.trim())); setQuery('') }}><Search size={17} /><input aria-label={section === 'library' ? 'Search study notes' : 'Search courses'} placeholder={section === 'library' ? 'Search notes...' : 'Find a course...'} value={query} onChange={e => setQuery(e.target.value)} /><kbd>↵</kbd></form>
    <button onClick={toggle} className="icon-button" aria-label={resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>{resolved === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</button>
    <Link className="header-profile" to="/app/profile" aria-label="Open your profile"><Avatar name={user?.name} size="sm" /><ChevronDown size={14} /></Link>
  </header>
}
