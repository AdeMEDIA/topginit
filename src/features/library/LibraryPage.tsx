import { ContentSkeleton } from '@/components/ui/ContentSkeleton'
import { Link, useSearchParams } from 'react-router-dom'
import { BookOpen, ChevronRight, Search, X, LibraryBig } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useAcademicStore } from '@/stores/academicStore'
import { COURSES, getCourseById } from '@/data/courses'
import { canAccessCourseLibrary, categoryLibraryUrl, filterLibraryMaterials, groupLibraryCourses } from './libraryCatalogue'
import { CategoryIcon, MaterialCards, useLibraryMaterials, useLibrarySaved } from './LibraryResources'
import './course-library.css'

const KINDS = [{ id: 'all', label: 'All materials' }, { id: 'document', label: 'Documents' }, { id: 'note', label: 'Notes' }, { id: 'tip', label: 'Exam tips' }, { id: 'saved', label: 'Saved' }]
export function LibraryPage() {
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const { materials, loading, error, refresh } = useLibraryMaterials()
  const { saved, toggleSaved, saveError } = useLibrarySaved()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const kind = KINDS.some(option => option.id === params.get('type')) ? params.get('type')! : 'all'
  const course = params.get('course') ?? 'all'
  const topic = params.get('topic') ?? 'all'
  const setFilters = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(patch)) { if (!value || value === 'all') next.delete(key); else next.set(key, value) }
    setParams(next, { replace: true })
  }
  const courses = COURSES.filter(item => canAccessCourseLibrary(item, user, settings))
  const groups = groupLibraryCourses(courses)
  const selectedCourse = getCourseById(course)
  const topics = selectedCourse?.topics.filter(item => materials.some(material => material.courseId === course && material.topicId === item.id)) ?? []
  const filtered = filterLibraryMaterials(materials, { kind, course, topic, query, saved }, courses)
  const defaultView = !query.trim() && course === 'all' && topic === 'all' && kind === 'all'
  const savedCount = materials.filter(material => saved.includes(material.id)).length
  return <div className="page-enter library-home">
    <div className="page-heading"><div><span className="eyebrow">Learning workspace</span><h1>Library</h1><p>Choose a subject, explore its courses and study one topic at a time.</p></div><span className="library-count"><LibraryBig size={18} />{courses.length} courses</span></div>
    <section className="library-intro library-intro-editorial"><div><span className="library-intro-icon"><BookOpen size={27} strokeWidth={1.65} /></span><div><h2>Resources for your courses</h2><p>Browse by subject to find your lecture notes, revision material and diagrams.</p></div></div><span>{groups.length} subject groups</span></section>
    {error && <div className="form-alert flex items-center justify-between gap-3" role="alert">{error}<button className="text-link" onClick={refresh}>Reload</button></div>}
    <section aria-label="Course libraries" className="library-subject-grid">
      {groups.map(({ category, courses: items }) => {
        const count = materials.filter(material => items.some(item => item.id === material.courseId)).length
        const ready = items.filter(item => materials.some(material => material.courseId === item.id)).length
        return <Link key={category.id} className="panel library-subject-card" to={categoryLibraryUrl(category.id)}>
          <CategoryIcon category={category} /><div className="library-subject-copy"><h2>{category.label}</h2><p>{items.length} {items.length === 1 ? 'course' : 'courses'}{!loading && !error && ` · ${ready} with published materials`}</p><span>{items.map(item => item.code).join(' · ')}</span></div><ChevronRight size={19} className="library-card-arrow" aria-hidden="true" />
          {!loading && !error && count > 0 && <span className="library-card-count">{count} resources</span>}
        </Link>
      })}
      {!groups.length && <div className="panel empty-library library-grid-empty"><BookOpen size={30} /><h2>No registered courses</h2><p>Course resources appear here when available for your level and programme.</p></div>}
    </section>
    <section className="library-materials-section" aria-labelledby="other-materials-heading">
      <div className="section-heading"><div><h2 id="other-materials-heading">Other materials</h2><p>General guides and your saved items. Search or filter to find specific course materials.</p></div></div>
      <div className="material-toolbar"><div className="material-tabs" role="group" aria-label="Material type">{KINDS.map(item => <button key={item.id} aria-pressed={kind === item.id} onClick={() => setFilters({ type: item.id })} className={kind === item.id ? 'active' : ''}>{item.label}{item.id === 'saved' && <span>{savedCount}</span>}</button>)}</div>
        <div className="material-filters"><div className="library-search"><Search size={17} /><input aria-label="Search materials" placeholder="Search by course, topic or title" value={query} onChange={event => setFilters({ q: event.target.value })} />{query && <button onClick={() => setFilters({ q: '' })} aria-label="Clear search"><X size={15} /></button>}</div>
          <select aria-label="Filter materials by course" value={course} onChange={event => setFilters({ course: event.target.value, topic: 'all' })}><option value="all">All courses</option><option value="general">General guides</option>{courses.map(item => <option key={item.id} value={item.id}>{item.code}</option>)}</select>
          {topics.length > 0 && <select aria-label="Filter materials by topic" value={topic} onChange={event => setFilters({ topic: event.target.value })}><option value="all">All topics</option>{topics.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.name}</option>)}</select>}
        </div>
      </div>
      {saveError && <p className="form-alert" role="alert">{saveError}</p>}
      {loading ? <ContentSkeleton label="Loading materials" /> : filtered.length ? <MaterialCards materials={filtered} saved={saved} onToggle={toggleSaved} /> : <div className="panel empty-library"><BookOpen size={30} /><h2>{kind === 'saved' ? 'No saved materials' : defaultView ? 'No general materials available' : 'No matching materials'}</h2><p>{kind === 'saved' ? 'Bookmark a note or guide to find it here.' : defaultView ? 'Open a subject above to browse your course resources.' : 'Try a different search or filter.'}</p>{!defaultView && <button className="text-link" onClick={() => setFilters({ q: '', course: 'all', topic: 'all', type: 'all' })}>Clear filters</button>}</div>}
    </section>
  </div>
}
