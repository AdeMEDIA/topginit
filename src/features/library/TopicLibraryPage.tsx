import { ContentSkeleton } from '@/components/ui/ContentSkeleton'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle, FileText, Image, Lightbulb, Maximize2 } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Modal } from '@/components/ui/Modal'
import { getCourseById } from '@/data/courses'
import { courseAccess } from '@/services/access'
import { listTopicFigures, type StudyFigure } from '@/services/materials'
import { useAcademicStore } from '@/stores/academicStore'
import { useAuthStore } from '@/stores/authStore'
import type { Material } from '@/types/material'
import { canAccessCourseLibrary, categoryLibraryUrl, courseLibraryUrl, getLibraryCategory, topicLibraryUrl } from './libraryCatalogue'
import { LibraryBreadcrumb, MaterialCards, SaveMaterialButton, useLibraryMaterials, useLibrarySaved } from './LibraryResources'
import { parseStudyNote } from './studyNote'
import './course-library.css'

const isRevision = (note: Material) => /quick revision|revision|recap/i.test(note.title)
function NoteArticle({ note, saved, onToggle }: { note: Material; saved: readonly string[]; onToggle: (id: string) => void }) {
  const revision = isRevision(note)
  const title = note.title.split(/\s+[\u2013\u2014-]\s+/).pop() || note.title
  const blocks = parseStudyNote(note.body)
  return <article id={`material-${note.id}`} className={'panel reading-note ' + (revision ? 'reading-note-revision' : '')}>
    <header className="reading-note-header"><div><span className="eyebrow">{note.kind === 'tip' ? 'Exam tip' : revision ? 'Quick revision' : 'Study notes'} · {Math.max(1, Math.ceil(note.body.split(/\s+/).length / 200))} min read</span><h2>{title}</h2>{note.description && <p>{note.description}</p>}</div><SaveMaterialButton material={note} saved={saved} onToggle={onToggle} /></header>
    <div className="reading-note-body">{blocks.map((block, index) => {
      if (block.kind === 'bullets') return <ul key={index}>{block.items.map((item, number) => <li key={number}>{item}</li>)}</ul>
      if (block.kind === 'numbers') return <ol key={index}>{block.items.map((item, number) => <li key={number}>{item}</li>)}</ol>
      if (block.kind === 'heading') return <h3 key={index}>{block.text}</h3>
      if (block.kind === 'source') return <aside className="reading-source" key={index}><FileText size={16} aria-hidden="true" /><span>{block.text}</span></aside>
      if (block.kind === 'memory') return <aside className="reading-memory" key={index}><Lightbulb size={21} aria-hidden="true" /><div>{block.text}</div></aside>
      return <p key={index}>{block.text}</p>
    })}</div>
  </article>
}

export function TopicLibraryPage() {
  const { courseId = '', topicId = '' } = useParams()
  const { hash } = useLocation()
  const course = getCourseById(courseId)
  const topic = course?.topics.find(item => item.id === topicId)
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const allowed = !!course && !!topic && canAccessCourseLibrary(course, user, settings)
  const { materials, loading, error, refresh } = useLibraryMaterials(courseId, allowed)
  const { saved, toggleSaved, saveError } = useLibrarySaved()
  const topicMaterials = materials.filter(material => material.topicId === topicId)
  useEffect(() => {
    if (loading || !allowed || !hash.startsWith('#material-')) return
    try { document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' }) } catch { /* malformed fragment */ }
  }, [loading, allowed, topicId, hash])
  if (!course || !topic || !allowed) return <div className="panel empty-library"><BookOpen size={30} /><h1>Topic unavailable</h1><p>This topic does not exist or is not included in your registered courses and open semester.</p><Link className="text-link" to={course && canAccessCourseLibrary(course, user, settings) ? courseLibraryUrl(course.id) : '/app/library'}>Back to library</Link></div>
  const category = getLibraryCategory(course)
  const position = course.topics.findIndex(item => item.id === topic.id)
  const previous = course.topics[position - 1]
  const next = course.topics[position + 1]
  const notes = topicMaterials.filter(material => material.kind !== 'document').sort((a, b) => Number(isRevision(a)) - Number(isRevision(b)) || a.title.localeCompare(b.title))
  const documents = topicMaterials.filter(material => material.kind === 'document')
  const canPractice = courseAccess(course, user, settings) === 'available' && topic.qCount > 0
  return <div className="page-enter course-library topic-reading-page">
    <LibraryBreadcrumb items={[{ label: category.label, href: categoryLibraryUrl(category.id) }, { label: course.code, href: courseLibraryUrl(course.id) }, { label: topic.name }]} />
    <Link to={courseLibraryUrl(course.id)} className="text-link reading-back"><ArrowLeft size={16} /> Back to topics</Link>
    <header className="reading-hero"><div><span className="eyebrow">{course.code} · Topic {position + 1} of {course.topics.length}</span><h1>{topic.name}</h1><p>{course.name}</p></div><BookOpen size={43} strokeWidth={1.25} aria-hidden="true" /></header>
    <div className="reading-progress" aria-label={`Topic ${position + 1} of ${course.topics.length}`}><span style={{ width: `${(position + 1) / course.topics.length * 100}%` }} /></div>
    {loading && <ContentSkeleton kind="reader" label="Loading topic notes" />}
    {error && <div className="form-alert" role="alert">{error} <button className="text-link" onClick={refresh}>Reload</button></div>}
    {saveError && <p className="form-alert" role="alert">{saveError}</p>}
    {!!notes.length && <div className="reading-notes" aria-label="Study notes and revision materials">{notes.map(note => <NoteArticle key={note.id} note={note} saved={saved} onToggle={toggleSaved} />)}</div>}
    {!loading && !error && !notes.length && <section className="panel empty-library"><BookOpen size={28} /><h2>No study notes published yet</h2><p>Any available diagrams or documents will appear below.</p></section>}
    <TopicFigures key={`${course.id}/${topic.id}`} courseId={course.id} topicId={topic.id} />
    {!!documents.length && <section><div className="section-heading"><div><h2>Topic documents</h2><p>Additional published reading.</p></div></div><MaterialCards materials={documents} saved={saved} onToggle={toggleSaved} /></section>}
    <section className="panel reading-practice"><div><h2>Ready to test your understanding?</h2><p>{canPractice ? 'Practise questions for this topic and review your answers.' : 'Practice questions for this topic are awaiting publication.'}</p></div>{canPractice && <Link className="reading-practice-button" to={`/app/practice/${course.id}?topic=${encodeURIComponent(topic.id)}`}><CheckCircle size={18} /> Practice this topic <ArrowRight size={18} /></Link>}</section>
    <nav className="reading-pager" aria-label="Adjacent topics">{previous ? <Link className="panel reading-pager-link" to={topicLibraryUrl(course.id, previous.id)}><ArrowLeft size={18} /><span><small>Previous topic</small>{previous.name}</span></Link> : <Link className="panel reading-pager-link" to={courseLibraryUrl(course.id)}><ArrowLeft size={18} /><span><small>Course index</small>All topics</span></Link>}{next ? <Link className="panel reading-pager-link next" to={topicLibraryUrl(course.id, next.id)}><span><small>Next topic</small>{next.name}</span><ArrowRight size={18} /></Link> : <Link className="panel reading-pager-link next" to={courseLibraryUrl(course.id)}><span><small>Course index</small>All topics</span><ArrowRight size={18} /></Link>}</nav>
  </div>
}

function TopicFigures({ courseId, topicId }: { courseId: string; topicId: string }) {
  const [figures, setFigures] = useState<StudyFigure[]>([])
  const [selected, setSelected] = useState<StudyFigure | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    listTopicFigures(courseId, topicId, 0).then(page => { if (active) { setFigures(page.items); setHasMore(page.hasMore) } })
      .catch(() => { if (active) setError('Diagrams could not load. Try again.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [courseId, topicId, retry])
  const loadMore = async () => {
    setLoading(true); setError('')
    try { const page = await listTopicFigures(courseId, topicId, figures.length); setFigures(current => [...current, ...page.items]); setHasMore(page.hasMore) }
    catch { setError('More diagrams could not load. Try again.') }
    finally { setLoading(false) }
  }
  return <section className="panel reading-figures" aria-labelledby="topic-figures-heading"><div className="section-heading"><div><h2 id="topic-figures-heading">Diagrams and lecture figures</h2><p>Open an available image to view it at full size.</p></div><Image size={24} className="muted" aria-hidden="true" /></div>
    {loading && !figures.length && <ContentSkeleton kind="diagram" label="Loading diagrams" />}
    {error && <div className="form-alert" role="alert">{error} <button className="text-link" type="button" disabled={loading} onClick={() => figures.length ? void loadMore() : setRetry(value => value + 1)}>Retry</button></div>}
    {!!figures.length && <div className="figure-grid">{figures.map(figure => <figure key={figure.id}><button aria-label={`Enlarge ${figure.caption}`} onClick={() => setSelected(figure)}><img loading="lazy" src={figure.src} alt={figure.caption} /><span><Maximize2 size={16} /></span></button><figcaption>{figure.caption}</figcaption></figure>)}</div>}
    {!loading && !error && !figures.length && <p className="muted reading-figure-empty">No diagrams have been published for this topic.</p>}
    {hasMore && <button className="text-link mt-4" type="button" disabled={loading} onClick={() => void loadMore()}>{loading ? 'Loading diagrams…' : 'Show more diagrams'}</button>}
    <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.caption ?? 'Lecture figure'} className="max-w-4xl">{selected && <img className="course-figure-enlarged" src={selected.src} alt={selected.caption} />}</Modal>
  </section>
}
