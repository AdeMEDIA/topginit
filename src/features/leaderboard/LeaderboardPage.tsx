import { Link } from 'react-router-dom'
import { Trophy, ArrowUpRight, Medal, Target, Gamepad2 } from 'lucide-react'
import { getResults } from '@/services/db'
import { getGameResults, formatPrize } from '@/services/games'
import { COURSES } from '@/data/courses'
import { useProgressSyncStore } from '@/stores/progressSyncStore'
export function LeaderboardPage() {
  useProgressSyncStore(state => state.revision)
  const results = getResults()
  const games = getGameResults()
  const best = COURSES.map(c => ({ course: c, result: results.filter(r => r.courseId === c.id).sort((a, b) => b.score - a.score)[0] })).filter(r => r.result).sort((a, b) => b.result.score - a.result.score)
  const millionaire = games.filter(g => g.gameId === 'millionaire').sort((a, b) => b.score - a.score)[0]
  const timeAttack = games.filter(g => g.gameId === 'timeattack').sort((a, b) => b.score - a.score)[0]
  return <div className="page-enter space-y-7"><div className="page-heading"><div><h1>Personal bests</h1><p>Your highest course scores and challenge records.</p></div><Trophy size={32} className="text-warning-500" /></div>
    <div className="stats-grid">{[{ icon: Medal, title: 'Highest score', value: results.length ? Math.max(...results.map(r => r.score)) + '%' : '—' }, { icon: Target, title: 'Perfect sessions', value: results.filter(r => r.score === 100).length }, { icon: Gamepad2, title: 'Time attack best', value: timeAttack ? timeAttack.score + ' correct' : '—' }, { icon: Trophy, title: 'Millionaire best', value: millionaire ? formatPrize(millionaire.score) : '—' }].map(({icon: Icon, title, value}) => <div className="stat-card" key={title}><div className="stat-top">{title}<Icon size={17} /></div><strong>{value}</strong></div>)}</div>
    <section className="panel p-6"><div className="section-heading"><h2>Course records</h2><span className="muted text-xs">Your highest score in each course</span></div>{best.length ? <div className="recent-list">{best.map(({course, result}) => <Link to={'/app/result/' + result.id} key={course.id}><span className="recent-course-icon"><Medal size={19} /></span><div><strong>{course.code} · {course.name}</strong><span>{result.correct} of {result.total} correct · {new Date(result.createdAt).toLocaleDateString()}</span></div><span className="score-chip score-good">{result.score}%</span><ArrowUpRight size={17} /></Link>)}</div> : <div className="empty-library"><Trophy size={32} /><h2>No course records yet</h2><p>Complete a session to set your first course record.</p><Link to="/app/practice" className="text-link">Browse courses <ArrowUpRight size={15} /></Link></div>}</section>
    <p className="text-xs muted text-center">These are your personal study records. University-wide rankings are not connected yet.</p>
  </div>
}
