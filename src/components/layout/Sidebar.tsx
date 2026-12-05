import { Link, NavLink, useNavigate } from 'react-router-dom'
import { LayoutDashboard, BookOpen, Library, Gamepad2, ChartNoAxesCombined, Trophy, Settings2, LogOut, ArrowUpRight, ShieldCheck } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useAcademicStore } from '@/stores/academicStore'
import { activeSemester, canAccessAdministration } from '@/services/access'
import { backendConfigured } from '@/lib/backend'
import { Avatar } from '@/components/ui/Avatar'
import { Brand } from '@/components/ui/Brand'
const NAV = [
  { to: 'dashboard', label: 'Overview', Icon: LayoutDashboard },
  { to: 'practice', label: 'Practice', Icon: BookOpen },
  { to: 'library', label: 'Library', Icon: Library },
  { to: 'analytics', label: 'Performance', Icon: ChartNoAxesCombined },
  { to: 'games', label: 'Challenges', Icon: Gamepad2 },
  { to: 'leaderboard', label: 'Personal bests', Icon: Trophy },
]
export function Sidebar() {
  const { user, logout } = useAuthStore()
  const { settings } = useAcademicStore()
  const navigate = useNavigate()
  return <aside className="app-sidebar"><Brand light />
    <div className="workspace-label"><span className="workspace-icon">F</span><div>FUOYE<small>{user?.level} level · {activeSemester(settings, user?.level)} semester</small></div></div>
    <nav aria-label="Main navigation">{NAV.map(({ to, label, Icon }) => <NavLink key={to} to={'/app/' + to} className={({ isActive }) => 'sidebar-link ' + (isActive ? 'is-active' : '')}><Icon size={19} strokeWidth={1.7} />{label}<span className="nav-indicator" /></NavLink>)}</nav>
    <div className="sidebar-bottom">
      {canAccessAdministration(user, backendConfigured) && <NavLink to="/app/admin" className="sidebar-link"><ShieldCheck size={18} />Administration</NavLink>}
      <NavLink to="/app/settings" className="sidebar-link"><Settings2 size={18} /> Profile & settings</NavLink>
      <button className="sidebar-link" onClick={async () => { await logout(); navigate('/auth/signin', { replace: true }) }}><LogOut size={18} /> Sign out</button>
      <Link className="sidebar-profile" to="/app/profile"><Avatar name={user?.name} size="sm" /><div><strong>{user?.name}</strong><span>{user?.department === 'all' ? 'General studies' : user?.department.toUpperCase()}</span></div><ArrowUpRight size={16} /></Link>
    </div>
  </aside>
}
