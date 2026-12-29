import { ArrowRight, BookOpen, ChevronRight } from 'lucide-react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { getCourseById } from '@/data/courses'
import { useAcademicStore } from '@/stores/academicStore'
import { useAuthStore } from '@/stores/authStore'
import { canAccessCourseLibrary, categoryLibraryUrl, getLibraryCategory, topicLibraryUrl } from './libraryCatalogue'
import { CategoryIcon, LibraryBreadcrumb, MaterialCards, useLibraryMaterials, useLibrarySaved } from './LibraryResources'
import './course-library.css'

export function CourseLibraryPage() {
  const { courseId = '' } = useParams()
  const [params] = useSearchParams()
  const course = getCourseById(courseId)
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const allowed = !!course && canAccessCourseLibrary(course, user, settings)
  const { materials, loading, error, refresh } = useLibraryMaterials(courseId, allowed)
  const { saved, toggleSaved, saveError } = useLibrarySaved()
  if (!course || !allowed) return <div className="panel empty-library"><BookOpen size={30} /><h1>Course library unavailable</h1><p>Course materials follow your level, programme, and semester.</p><Link to="/app/library" className="text-link">Return to library</Link></div>
  const category = getLibraryCategory(course)
  const topicLink = params.get('topic')
  if (topicLink) return <Navigate replace to={topicLibraryUrl(course.id, topicLink)} />
  const courseWide = materials.filter(material => !material.topicId || !course.topics.some(topic => topic.id === material.topicId))
  return <div className="page-enter course-library">
    <LibraryBreadcrumb items={[{ label: category.label, href: categoryLibraryUrl(category.id) }, { label: course.code }]} />
    <div className="page-heading"><div><span className="eyebrow">{course.code} · {course.level} level</span><h1>{course.name}</h1><p>Choose a topic to open its dedicated study page.</p></div></div>
    <section className="panel library-stage-banner"><CategoryIcon category={category} /><div><h2>Course topics</h2><p>{course.topics.length ? `${course.topics.length} topics in study order · ${loading ? 'checking resources' : `${materials.length} published resources`}` : 'Awaiting the course topic outline'}</p></div></section>
    {error && <div className="form-alert" role="alert">{error} <button className="text-link" onClick={refresh}>Reload</button></div>}
    {saveError && <p className="form-alert" role="alert">{saveError}</p>}
    {course.topics.length ? <section className="library-course-list" aria-label="Course topics">{course.topics.map((topic, index) => {
      const topicMaterials = materials.filter(material => material.topicId === topic.id)
      const noteCount = topicMaterials.filter(material => material.kind !== 'document').length
      const documentCount = topicMaterials.length - noteCount
      return <Link className="panel library-stage-card library-topic-card" key={topic.id} to={topicLibraryUrl(course.id, topic.id)}>
        <span className="library-topic-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><div className="library-stage-copy"><h2>{topic.name}</h2><p>{loading ? 'Checking resources…' : error ? 'Resource status unavailable' : noteCount || documentCount ? `${noteCount} ${noteCount === 1 ? 'note' : 'notes'}${documentCount ? ` · ${documentCount} ${documentCount === 1 ? 'document' : 'documents'}` : ''}` : 'No notes published yet'}</p><span>Open topic reader</span></div><ChevronRight size={20} className="library-card-arrow" aria-hidden="true" />
      </Link>
    })}</section> : !loading && <div className="panel empty-library"><BookOpen size={30} /><h2>Topics awaiting publication</h2><p>Topic readers will appear when the course outline is ready.</p></div>}
    {!!courseWide.length && <section><div className="section-heading"><div><h2>Course-wide resources</h2><p>Materials not assigned to an individual topic.</p></div></div><MaterialCards materials={courseWide} saved={saved} onToggle={toggleSaved} /></section>}
    <Link to={categoryLibraryUrl(category.id)} className="text-link library-stage-return">Browse {category.label.toLowerCase()} courses <ArrowRight size={17} /></Link>
  </div>
}
