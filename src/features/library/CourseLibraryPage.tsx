import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Image, CheckCircle } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Modal } from '@/components/ui/Modal'
import { getCourseById } from '@/data/courses'
import { activeSemester, isEnrolled } from '@/services/access'
import { canReadMaterial, downloadMaterial, listMaterials, listTopicFigures, type StudyFigure } from '@/services/materials'
import { useAcademicStore } from '@/stores/academicStore'
import { useAuthStore } from '@/stores/authStore'
import type { Material } from '@/types/material'
import './course-library.css'

export function CourseLibraryPage() {
  const { courseId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const course = getCourseById(courseId)
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const allowed = Boolean(course && isEnrolled(course, user) && (course.semester === '1st' || activeSemester(settings, user?.level) === '2nd'))
  const [materials, setMaterials] = useState<Material[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState('')

  useEffect(() => {
    if (!allowed) return
    let active = true
    setMaterials([])
    setLoading(true)
    setError('')
    listMaterials(false, courseId).then(items => {
      if (active) setMaterials(items)
    }).catch(() => { if (active) setError('The course library could not load. Refresh the page to try again.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [allowed, courseId, user?.id])

  const back = <Link to="/app/library" className="text-link"><ArrowLeft size={16} /> Library</Link>
  if (!course || !allowed) return <div className="panel empty-library"><BookOpen size={30} /><h1>Course library unavailable</h1><p>Course materials follow your level, programme, and semester.</p>{back}</div>

  const readable = materials.filter(material => canReadMaterial(material, user, settings))
  const topics = course.topics.filter(topic => readable.some(material => material.topicId === topic.id))
  const chosen = topics.find(topic => topic.id === params.get('topic')) ?? topics[0]
  const position = topics.findIndex(topic => topic.id === chosen?.id)
  const previous = topics[position - 1]
  const next = topics[position + 1]
  const notes = chosen ? readable.filter(material => material.topicId === chosen.id) : readable
  const go = (id: string) => { setError(''); setParams({ topic: id }) }
  const download = async (material: Material) => {
    setDownloading(material.id); setError('')
    try { await downloadMaterial(material) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'This download is unavailable.') }
    finally { setDownloading('') }
  }

  return <div className="page-enter course-library">
    {back}
    <div className="page-heading"><div><span className="eyebrow">{course.code} · {course.level}L · COURSE LIBRARY</span><h1>{course.name}</h1><p>{topics.length ? `${topics.length} topics in study order` : 'Lecture summaries and revision materials'}</p></div></div>
    {loading && <p role="status" className="muted">Loading course materials…</p>}
    {error && <p role="alert" className="form-alert">{error}</p>}
    {!loading && !error && !readable.length && <div className="panel empty-library"><BookOpen size={30} /><h2>No materials have been published yet</h2></div>}
    {!!readable.length && <div className="course-reader-layout">
      {chosen && <nav className="panel course-contents" aria-label="Course topics"><h2>Course topics</h2>{topics.map((topic, index) => <button type="button" key={topic.id} aria-current={topic.id === chosen.id ? 'step' : undefined} onClick={() => go(topic.id)}><span>{index + 1}</span>{topic.name}</button>)}</nav>}
      <section className="panel course-chapter" aria-label={chosen?.name ?? 'Course materials'}>
        {chosen && <header><p className="eyebrow">TOPIC {position + 1} OF {topics.length}</p><h2>{chosen.name}</h2></header>}
        {notes.filter(note => note.kind !== 'document').sort((a, b) => Number(a.title.includes('Quick revision')) - Number(b.title.includes('Quick revision')) || a.title.localeCompare(b.title)).map(note => <article className="course-note" key={note.id}><h3>{chosen && note.title.includes(' · ') ? note.title.slice(note.title.lastIndexOf(' · ') + 3) : note.title}</h3>{note.body.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => paragraph.startsWith('## ') ? <h4 key={index}>{paragraph.slice(3)}</h4> : <p key={index}>{paragraph}</p>)}</article>)}
        {chosen && <TopicFigures key={chosen.id} courseId={courseId} topicId={chosen.id} />}
        {notes.filter(note => note.kind === 'document').map(note => <button className="text-link" key={note.id} disabled={downloading === note.id} onClick={() => void download(note)}>{downloading === note.id ? 'Downloading…' : note.title}</button>)}
        {chosen && <footer className="course-chapter-footer"><Link className="text-link" to={`/app/practice/${course.id}?topic=${encodeURIComponent(chosen.id)}`}><CheckCircle size={16} /> Practise this topic</Link><div>{previous && <button className="text-link" type="button" onClick={() => go(previous.id)}><ArrowLeft size={15} /> Previous</button>}{next && <button className="text-link" type="button" onClick={() => go(next.id)}>Next <ArrowRight size={15} /></button>}</div></footer>}
      </section>
    </div>}
  </div>
}

function TopicFigures({ courseId, topicId }: { courseId: string; topicId: string }) {
  const [figures, setFigures] = useState<StudyFigure[] | null>(null)
  const [selected, setSelected] = useState<StudyFigure | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    setLoading(true); setError('')
    try {
      const page = await listTopicFigures(courseId, topicId, figures?.length ?? 0)
      setFigures(current => [...(current ?? []), ...page.items])
      setHasMore(page.hasMore)
    }
    catch { setError('Figures could not load. Try again.') }
    finally { setLoading(false) }
  }
  return <div className="course-figures"><h3>Lecture figures</h3>
    {!figures && <button className="text-link" type="button" disabled={loading} onClick={() => void load()}><Image size={17} />{loading ? 'Loading figures…' : 'Show figures'}</button>}
    {error && <p role="alert">{error}</p>}
    {figures && (figures.length ? <div className="figure-grid">{figures.map(figure => <figure key={figure.id}><button aria-label={`Enlarge ${figure.caption}`} onClick={() => setSelected(figure)}><img loading="lazy" src={figure.src} alt={figure.caption} /></button><figcaption>{figure.caption}</figcaption></figure>)}</div> : <p className="muted">No figures have been published for this topic.</p>)}
    {hasMore && <button className="text-link mt-4" type="button" disabled={loading} onClick={() => void load()}>{loading ? 'Loading figures…' : 'Show more figures'}</button>}
    <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.caption ?? 'Lecture figure'} className="max-w-4xl">{selected && <img className="course-figure-enlarged" src={selected.src} alt={selected.caption} />}</Modal>
  </div>
}
