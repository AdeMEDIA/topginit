import { useAcademicStore } from '@/stores/academicStore'
import { courseAccess, activeSemester } from '@/services/access'
import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, BookOpen, Clock3, Target, Flame, Check, Sparkles, ChartNoAxesCombined } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { COURSES } from '@/data/courses'
import { getResults } from '@/services/db'
import { getStreak } from '@/services/streak'
import { localDate } from '@/services/storage'
import { CourseTile } from '@/components/ui/CourseTile'
import { formatTime } from '@/lib/utils'

export function DashboardPage() {
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const semester = activeSemester(settings, user?.level)
  const results = getResults()
  const streak = getStreak()
  const average = results.length ? Math.round(results.reduce((s, r) => s + r.score, 0) / results.length) : 0
  const minutes = Math.round(results.reduce((s, r) => s + r.timeTaken, 0) / 60)
  const courses = COURSES.filter(c => courseAccess(c, user, settings) === 'available').slice(0, 3)
  const recent = [...results].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3)
  const today = localDate()
  const weekStart = new Date()
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7))
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(d.getDate() + i); return { key: localDate(d), label: ['M', 'T', 'W', 'T', 'F', 'S', 'S'][i] } })
  const activeDays = week.filter(d => streak.history.includes(d.key)).length
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const firstName = user?.id === 'guest' ? 'learner' : user?.name.split(' ')[0]
  return <div className="dashboard page-enter">
    <div className="page-heading"><div><h1>{greeting}, {firstName}<span className="heading-dot">.</span></h1><p>Your courses, recent results, and study activity.</p></div><span className="date-label">{new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' })}</span></div>
    <div className="dashboard-top">
      <section className="focus-banner"><div className="focus-copy"><span className="eyebrow"><span className="live-dot" /> {settings.sessionName || 'ACADEMIC SESSION'}</span><h2>{user?.level} level.<br /><em>{semester === '1st' ? 'First semester.' : 'Second semester.'}</em></h2><p>{semester === '1st' ? 'Your first-semester courses and study materials are listed below. Second-semester courses are locked.' : 'Second-semester courses are now open. First-semester courses remain available for revision.'}</p><Link to="/app/practice" className="button-lime">View courses <ArrowRight size={17} /></Link><span className="focus-note">Semester access is managed by your administrator.</span></div><div className="focus-art" aria-hidden="true"><div className="target-circle circle-1" /><div className="target-circle circle-2" /><div className="target-circle circle-3" /><div className="target-center"><ArrowUpRight size={74} strokeWidth={1.2} /></div><span className="target-spark">✳</span><span className="target-label">COURSE<br />PRACTICE</span></div></section>
      <section className="panel weekly-panel"><div className="section-label"><span>Study activity</span><Flame size={18} /></div><div className="weekly-number">{activeDays}<span> / 7 days</span></div><p>{activeDays ? 'Days with completed practice this week.' : 'No practice completed this week.'}</p><div className="week-days">{week.map(day => <div key={day.key}><span className={(streak.history.includes(day.key) ? 'day-complete ' : '') + (day.key === today ? 'day-today' : '')}>{streak.history.includes(day.key) ? <Check size={14} /> : <span />}</span><small>{day.label}</small></div>)}</div><div className="weekly-foot"><span className="live-dot" />{streak.current ? streak.current + '-day study streak' : 'Complete a session to begin'}</div></section>
    </div>
    <section className="stats-grid" aria-label="Your study statistics">{[
      { Icon: BookOpen, label: 'Sessions completed', value: String(results.length).padStart(2, '0'), note: 'Completed practice and timed tests', style: 'blue' },
      { Icon: Target, label: 'Average score', value: results.length ? average + '%' : '—', note: results.length ? 'Across all your practice sessions' : 'No results yet', style: 'green' },
      { Icon: Clock3, label: 'Practice time', value: minutes < 60 ? minutes + ' min' : (minutes / 60).toFixed(1) + ' hrs', note: 'Total time in completed tests', style: 'orange' },
      { Icon: Sparkles, label: 'Experience earned', value: (user?.xp ?? 0).toLocaleString() + ' XP', note: 'Level ' + (Math.floor((user?.xp ?? 0) / 200) + 1) + '', style: 'purple' },
    ].map(({ Icon, label, value, note, style }) => <div className="stat-card" key={label}><div className="stat-top"><span>{label}</span><Icon className={'stat-icon ' + style} size={18} /></div><strong>{value}</strong><small>{note}</small></div>)}</section>
    <section><div className="section-heading"><div><h2>Your courses</h2><p>Available courses for your level and department.</p></div><Link to="/app/practice" className="text-link">Browse courses <ArrowRight size={15} /></Link></div><div className="course-grid">{courses.map(c => { const cr = results.filter(r => r.courseId === c.id); return <CourseTile key={c.id} course={c} attempts={cr.length} score={cr.length ? Math.round(cr.reduce((s, r) => s + r.score, 0) / cr.length) : undefined} /> })}</div>{!courses.length && <div className="panel empty-library"><BookOpen size={28} /><h3>Question banks awaiting publication</h3><p>You can browse your registered courses or read the available study guides.</p><Link className="text-link" to="/app/library">Open library →</Link></div>}</section>
    <div className="dashboard-bottom"><section className="panel recent-panel"><div className="section-heading"><h2>Recent sessions</h2><Link to="/app/analytics" className="text-link">See progress <ArrowUpRight size={15} /></Link></div>{recent.length ? <div className="recent-list">{recent.map(r => <Link to={'/app/result/' + r.id} key={r.id}><span className="recent-course-icon"><BookOpen size={18} /></span><div><strong>{r.courseCode}</strong><span>{r.mode === 'exam' ? 'Timed exam' : 'Practice'} · {r.total} questions · {formatTime(r.timeTaken)}</span></div><span className={'score-chip ' + (r.score >= 50 ? 'score-good' : '')}>{r.score}%</span><ArrowUpRight size={16} /></Link>)}</div> : <div className="empty-recent"><span><ChartNoAxesCombined size={24} strokeWidth={1.5} /></span><div><h3>No completed sessions</h3><p>Your results will appear here after you submit a test.</p></div><Link to="/app/practice" aria-label="Start your first practice"><ArrowUpRight size={20} /></Link></div>}</section><Link to="/app/games/daily" className="daily-card"><div><span className="eyebrow">10 QUESTIONS</span><h3>Daily challenge</h3><p>A new set of course questions each day.</p><span className="text-link">Start challenge <ArrowRight size={16} /></span></div><span className="daily-symbol" aria-hidden="true">✳</span></Link></div>
  </div>
}
