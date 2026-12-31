import { ArrowRight, BookOpen, CheckCircle2, ChevronRight, Clock3, ListChecks, PlayCircle } from 'lucide-react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { getCourseById } from '@/data/courses'
import { useAcademicStore } from '@/stores/academicStore'
import { useAuthStore } from '@/stores/authStore'
import { useLibraryReadingProgress } from '@/services/libraryReadingProgress'
import { courseAccess } from '@/services/access'
import { canAccessCourseLibrary, categoryLibraryUrl, getLibraryCategory, topicLibraryUrl } from './libraryCatalogue'
import { CategoryIcon, LibraryBreadcrumb, MaterialCards, useLibraryMaterials, useLibrarySaved } from './LibraryResources'
import { buildTopicReading, catchupPlan } from './studyNote'
import './course-library.css'

export function CourseLibraryPage() {
  const { courseId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const course = getCourseById(courseId)
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const allowed = !!course && canAccessCourseLibrary(course, user, settings)
  const { materials, loading, error, refresh } = useLibraryMaterials(courseId, allowed)
  const { saved, toggleSaved, saveError } = useLibrarySaved()
  const { completedTopics, readTopics } = useLibraryReadingProgress()
  if (!course || !allowed) return <div className="panel empty-library"><BookOpen size={30} /><h1>Course library unavailable</h1><p>Course materials follow your level, programme, and semester.</p><Link to="/app/library" className="text-link">Return to library</Link></div>
  const category = getLibraryCategory(course)
  const topicLink = params.get('topic')
  if (topicLink) return <Navigate replace to={topicLibraryUrl(course.id, topicLink)} />
  const courseWide = materials.filter(material => !material.topicId || !course.topics.some(topic => topic.id === material.topicId))
  const topics = course.topics.map(topic => {
    const topicMaterials = materials.filter(material => material.topicId === topic.id)
    const reading = buildTopicReading(topicMaterials)
    return { ...topic, reading, documentCount: topicMaterials.filter(material => material.kind === 'document').length, quick: reading.layers.find(layer => layer.id === 'quick'), complete: completedTopics[`${course.id}:${topic.id}`] === true, read: readTopics[`${course.id}:${topic.id}`] === true }
  })
  const publishedTopics = topics.filter(topic => topic.reading.layers.length)
  const quickTopics = topics.filter(topic => topic.quick && topic.quick.minutes > 0).map(topic => ({ ...topic, minutes: topic.quick!.minutes }))
  const completeCount = publishedTopics.filter(topic => topic.complete).length
  const days: 1 | 3 = params.get('plan') === '3' ? 3 : 1
  const plan = catchupPlan(quickTopics, days)
  const canPractice = courseAccess(course, user, settings) === 'available'
  return <div className="page-enter course-library">
    <LibraryBreadcrumb items={[{ label: category.label, href: categoryLibraryUrl(category.id) }, { label: course.code }]} />
    <div className="page-heading"><div><span className="eyebrow">{course.code} · {course.level} level</span><h1>{course.name}</h1><p>Choose a topic or follow an ordered quick-revision plan.</p></div></div>
    <section className="panel library-stage-banner"><CategoryIcon category={category} /><div><h2>Course topics</h2><p>{course.topics.length ? `${course.topics.length} topics in study order · ${loading ? 'checking resources' : `${publishedTopics.length} with notes`}` : 'Awaiting the course topic outline'}</p>{!loading && publishedTopics.length > 0 && <div className="library-review-summary"><span>{completeCount} of {publishedTopics.length} topics reviewed</span><div className="reading-progress" aria-label={`${completeCount} of ${publishedTopics.length} topics reviewed`}><span style={{width:`${completeCount / publishedTopics.length * 100}%`}}/></div></div>}</div></section>
    {error && <div className="form-alert" role="alert">{error} <button className="text-link" onClick={refresh}>Reload</button></div>}
    {saveError && <p className="form-alert" role="alert">{saveError}</p>}
    {!loading && quickTopics.length > 0 && <section className="panel library-catchup" aria-labelledby="catchup-heading"><div className="library-catchup-heading"><span className="library-subject-icon tone-cream"><ListChecks size={25}/></span><div><span className="eyebrow">EXAM CATCH-UP</span><h2 id="catchup-heading">Revise in study order</h2><p>{quickTopics.length} topics with published quick revision · approx. {quickTopics.reduce((sum, topic) => sum + topic.minutes, 0)} min reading only</p></div></div><div className="reading-layer-tabs" aria-label="Catch-up plan length">{([1,3] as const).map(value => <button key={value} type="button" aria-pressed={days === value} onClick={() => setParams(value === 3 ? {plan:'3'} : {}, {replace:true})}>{value} {value === 1 ? 'day' : 'days'}</button>)}</div><div className="catchup-days">{plan.map(day => {
      const unfinished = day.topics.find(topic => !topic.complete)
      const first = unfinished ?? day.topics[0]
      const count = day.topics.filter(topic => topic.complete).length
      return <div className="catchup-day" key={day.day}><div><h3>{days === 1 ? 'Quick revision' : `Day ${day.day}`}</h3><p>{count}/{day.topics.length} reviewed · ~{day.minutes} min</p><ul>{day.topics.map(topic => <li key={topic.id}>{topic.complete ? <CheckCircle2 size={15}/> : <span className="catchup-dot"/>}<Link to={`${topicLibraryUrl(course.id,topic.id)}?mode=catchup&plan=${days}&day=${day.day}&layer=quick`}>{topic.name}</Link></li>)}</ul></div><Link className="reading-practice-button" to={`${topicLibraryUrl(course.id, first.id)}?mode=catchup&plan=${days}&day=${day.day}&layer=quick`}><PlayCircle size={17}/>{unfinished ? count ? 'Continue' : 'Start' : 'Review again'}</Link></div>
    })}</div><p className="catchup-note">Only published quick-revision notes are included; reading estimates exclude diagrams and practice. Mark each topic reviewed when you're ready.</p>{canPractice && <Link className="text-link" to={`/app/practice/${course.id}`}>Practice the course <ArrowRight size={16}/></Link>}</section>}
    {course.topics.length ? <section className="library-course-list" aria-label="Course topics">{topics.map((topic, index) => {
      const hasNotes = topic.reading.layers.length > 0
      return <Link className="panel library-stage-card library-topic-card" key={topic.id} to={topicLibraryUrl(course.id, topic.id)}>
        <span className={'library-topic-number' + (topic.complete ? ' topic-reviewed' : '')} aria-hidden="true">{topic.complete ? <CheckCircle2 size={20}/> : String(index + 1).padStart(2, '0')}</span><div className="library-stage-copy"><h2>{topic.name}</h2><p>{loading ? 'Checking resources…' : error ? 'Resource status unavailable' : hasNotes ? `${topic.quick ? `Quick ~${topic.quick.minutes} min · ` : ''}All notes ~${topic.reading.minutes} min${topic.documentCount ? ` · ${topic.documentCount} ${topic.documentCount === 1 ? 'document' : 'documents'}` : ''}` : topic.documentCount ? `${topic.documentCount} ${topic.documentCount === 1 ? 'document' : 'documents'}` : 'No notes published yet'}</p><span className="topic-status-line">{topic.complete ? <><CheckCircle2 size={14}/> Reviewed</> : topic.read ? <><Clock3 size={14}/> Started</> : 'Open topic reader'}</span></div><ChevronRight size={20} className="library-card-arrow" aria-hidden="true" />
      </Link>
    })}</section> : !loading && <div className="panel empty-library"><BookOpen size={30} /><h2>Topics awaiting publication</h2><p>Topic readers will appear when the course outline is ready.</p></div>}
    {!!courseWide.length && <section><div className="section-heading"><div><h2>Course-wide resources</h2><p>Materials not assigned to an individual topic.</p></div></div><MaterialCards materials={courseWide} saved={saved} onToggle={toggleSaved} /></section>}
    <Link to={categoryLibraryUrl(category.id)} className="text-link library-stage-return">Browse {category.label.toLowerCase()} courses <ArrowRight size={17} /></Link>
  </div>
}
