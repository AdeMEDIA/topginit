import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, BookOpen, LockKeyhole, SlidersHorizontal } from 'lucide-react'
import { COURSES } from '@/data/courses'
import { getResults } from '@/services/db'
import { courseAccess, isEnrolled, activeSemester, ACCESS_LABELS } from '@/services/access'
import { useAcademicStore } from '@/stores/academicStore'
import { useAuthStore } from '@/stores/authStore'
import { CourseTile } from '@/components/ui/CourseTile'

export function PracticePage() {
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const [semester, setSemester] = useState('all')
  const results = getResults()
  const enrolled = COURSES.filter(c => isEnrolled(c, user))
  const matches = enrolled.filter(c => (semester === 'all' || c.semester === semester) &&
    (c.name + ' ' + c.code + ' ' + c.topics.map(t => t.name).join(' ')).toLowerCase().includes(query.toLowerCase().trim()))
  const ready = matches.filter(c => courseAccess(c, user, settings) === 'available')
  const pending = matches.filter(c => courseAccess(c, user, settings) === 'questions-pending')
  const locked = matches.filter(c => courseAccess(c, user, settings) === 'semester-locked')
  return <div className="page-enter space-y-7">
    <div className="page-heading"><div><span className="eyebrow">{user?.level} LEVEL · {activeSemester(settings, user?.level).toUpperCase()} SEMESTER</span><h1>Practice</h1><p>Select a course to practise questions or take a timed test.</p></div><span className="library-count"><BookOpen size={17} /> {enrolled.filter(c => courseAccess(c, user, settings) === 'available').length} available</span></div>
    <div className="library-toolbar"><span className="text-sm font-semibold">My courses</span><div className="library-controls"><div className="library-search"><Search size={17} /><input aria-label="Filter courses" placeholder="Search courses or topics" value={query} onChange={e => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} /></div><label className="semester-filter"><SlidersHorizontal size={16} /><select aria-label="Filter by semester" value={semester} onChange={e => setSemester(e.target.value)}><option value="all">All semesters</option><option value="1st">1st semester</option><option value="2nd">2nd semester</option></select></label></div></div>
    {ready.length > 0 && <section><div className="section-heading"><h2>Available courses <span className="count-pill">{ready.length}</span></h2></div><div className="course-grid">{ready.map(c => { const cr = results.filter(r => r.courseId === c.id); return <CourseTile key={c.id} course={c} attempts={cr.length} score={cr.length ? Math.round(cr.reduce((s, r) => s + r.score, 0) / cr.length) : undefined} /> })}</div></section>}
    {pending.length > 0 && <section><div className="section-heading"><div><h2>Awaiting questions <span className="count-pill">{pending.length}</span></h2><p>These courses are registered for your programme. Question banks have not been published yet.</p></div></div><div className="coming-grid">{pending.map(c => <div className="coming-course" key={c.id}><span className="coming-icon"><BookOpen size={22} /></span><div><strong>{c.code}</strong><p>{c.name === c.code ? 'Course details pending' : c.name}</p><span className="coming-status">Coming soon · Questions pending</span></div></div>)}</div></section>}
    {locked.length > 0 && <section><div className="section-heading"><div><h2>Second semester <LockKeyhole size={16} className="inline ml-1 muted" /></h2><p>The administrator will open these courses when second semester begins.</p></div></div><div className="coming-grid">{locked.map(c => <div className="coming-course semester-locked" key={c.id}><span className="coming-icon"><LockKeyhole size={22} /></span><div><strong>{c.code}</strong><p>{c.name}</p><span className="coming-status">{ACCESS_LABELS['semester-locked']}</span></div></div>)}</div></section>}
    {!matches.length && <div className="panel empty-library"><Search size={30} /><h2>{enrolled.length ? 'No matching courses' : 'No courses published for this programme'}</h2><p>{enrolled.length ? 'Try another course name or semester.' : 'Your registered courses will appear here once they are added.'}</p>{enrolled.length > 0 && <button className="text-link" onClick={() => { setParams({}); setSemester('all') }}>Clear filters</button>}</div>}
    <Link to="/app/library" className="text-link">Browse study materials →</Link>
  </div>
}
