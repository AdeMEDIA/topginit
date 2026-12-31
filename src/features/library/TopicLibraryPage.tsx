import { ContentSkeleton } from '@/components/ui/ContentSkeleton'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle, Clock3, FileText, Image, Lightbulb, ListChecks, Maximize2, Search } from 'lucide-react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Modal } from '@/components/ui/Modal'
import { getCourseById } from '@/data/courses'
import { courseAccess } from '@/services/access'
import { listTopicFigures, type StudyFigure } from '@/services/materials'
import { useLibraryReadingProgress } from '@/services/libraryReadingProgress'
import { useAcademicStore } from '@/stores/academicStore'
import { useAuthStore } from '@/stores/authStore'
import type { Material } from '@/types/material'
import { canAccessCourseLibrary, categoryLibraryUrl, courseLibraryUrl, getLibraryCategory, topicLibraryUrl } from './libraryCatalogue'
import { HighlightedText, LibraryBreadcrumb, MaterialCards, SaveMaterialButton, useLibraryMaterials, useLibrarySaved } from './LibraryResources'
import { buildTopicReading, catchupPlan, figureCaption, LAYER_LABELS, resolveReadingLayer, type ReadingLayer, type StudyBlock } from './studyNote'
import './course-library.css'

function ReadingBlock({ block, query }: {block: StudyBlock; query: string}) {
  if (block.kind === 'bullets') return <ul>{block.items.map((item, index) => <li key={index}><HighlightedText text={item} query={query}/></li>)}</ul>
  if (block.kind === 'numbers') return <ol>{block.items.map((item, index) => <li key={index}><HighlightedText text={item} query={query}/></li>)}</ol>
  if (block.kind === 'heading') return <h3><HighlightedText text={block.text} query={query}/></h3>
  if (block.kind === 'memory') return <aside className="reading-memory"><Lightbulb size={21} aria-hidden="true"/><div><HighlightedText text={block.text} query={query}/></div></aside>
  if (block.kind === 'source') return null
  return <p><HighlightedText text={block.text} query={query}/></p>
}

export function TopicLibraryPage() {
  const { courseId = '', topicId = '' } = useParams()
  const { hash } = useLocation()
  const [params, setParams] = useSearchParams()
  const course = getCourseById(courseId)
  const topic = course?.topics.find(item => item.id === topicId)
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const allowed = !!course && !!topic && canAccessCourseLibrary(course, user, settings)
  const { materials, loading, error, refresh } = useLibraryMaterials(courseId, allowed)
  const { saved, toggleSaved, saveError } = useLibrarySaved()
  const { completedTopics, openTopic, setTopicComplete } = useLibraryReadingProgress()
  const [progressError, setProgressError] = useState('')
  const lastOpened = useRef('')
  const topicMaterials = materials.filter(material => material.topicId === topicId)
  const reading = buildTopicReading(topicMaterials)
  const layer = resolveReadingLayer(reading, params.get('layer'), hash)
  const active = reading.layers.find(item => item.id === layer)
  const query = params.get('q') ?? ''
  const catchup = params.get('mode') === 'catchup'
  const planDays: 1 | 3 = params.get('plan') === '3' ? 3 : 1
  const currentDay = Number(params.get('day')) || 1
  const reviewKey = `${courseId}:${topicId}`
  const complete = completedTopics[reviewKey] === true
  useEffect(() => {
    if (loading || !allowed || !active?.id || !user?.id) return
    const location = hash.startsWith('#material-') && Object.keys(reading.materialLayers).some(id => `#material-${encodeURIComponent(id)}` === hash) ? hash.slice(1) : active.id
    const key = `${user.id}:${courseId}:${topicId}:${location}`
    if (key !== lastOpened.current) {
      try { openTopic(courseId, topicId, location); lastOpened.current = key; setProgressError('') } catch { setProgressError('Reading progress could not be saved. Check your browser storage.') }
    }
    if (hash.startsWith('#material-')) { try { document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' }) } catch { /* malformed fragment */ } }
  }, [loading, allowed, user?.id, courseId, topicId, active?.id, hash, openTopic])
  if (!course || !topic || !allowed) return <div className="panel empty-library"><BookOpen size={30} /><h1>Topic unavailable</h1><p>This topic does not exist or is not included in your registered courses and open semester.</p><Link className="text-link" to={course && canAccessCourseLibrary(course, user, settings) ? courseLibraryUrl(course.id) : '/app/library'}>Back to library</Link></div>
  const category = getLibraryCategory(course)
  const position = course.topics.findIndex(item => item.id === topic.id)
  const quickTopics = course.topics.flatMap(item => {
    const quick = buildTopicReading(materials.filter(material => material.topicId === item.id)).layers.find(layer => layer.id === 'quick')
    return quick && quick.minutes > 0 ? [{...item, minutes:quick.minutes}] : []
  })
  const dayTopics = catchupPlan(quickTopics,planDays).find(day => day.day === currentDay)?.topics ?? []
  const catchupIndex = dayTopics.findIndex(item => item.id === topic.id)
  const inCatchup = catchup && catchupIndex >= 0
  const previous = inCatchup ? dayTopics[catchupIndex - 1] : course.topics[position - 1]
  const next = inCatchup ? dayTopics[catchupIndex + 1] : course.topics[position + 1]
  const courseUrl = courseLibraryUrl(course.id) + (inCatchup && planDays === 3 ? '?plan=3' : '')
  const adjacent = (id: string) => topicLibraryUrl(course.id,id) + (inCatchup ? `?mode=catchup&plan=${planDays}&day=${currentDay}&layer=quick` : '')
  const documents = topicMaterials.filter(material => material.kind === 'document')
  const canPracticeCourse = courseAccess(course, user, settings) === 'available'
  const canPractice = canPracticeCourse && topic.qCount > 0
  const changeLayer = (id: ReadingLayer) => { const updated = new URLSearchParams(params); updated.set('layer', id); setParams(updated, { replace:true }) }
  const toggleReviewed = () => { try { setTopicComplete(courseId,topicId,!complete); setProgressError('') } catch { setProgressError('Review status could not be saved. Check your browser storage.') } }
  return <div className="page-enter course-library topic-reading-page">
    <LibraryBreadcrumb items={[{ label: category.label, href: categoryLibraryUrl(category.id) }, { label: course.code, href: courseLibraryUrl(course.id) }, { label: topic.name }]} />
    <Link to={courseUrl} className="text-link reading-back"><ArrowLeft size={16} /> {inCatchup ? 'Back to catch-up plan' : 'Back to topics'}</Link>
    <header className="reading-hero"><div><span className="eyebrow">{course.code} · Topic {position + 1} of {course.topics.length}</span><h1>{topic.name}</h1><p>{course.name}</p>{reading.minutes > 0 && <span className="reading-estimate"><Clock3 size={15}/> ~{reading.minutes} min total reading</span>}</div><BookOpen size={43} strokeWidth={1.25} aria-hidden="true" /></header>
    {inCatchup && <div className="panel catchup-topic-status"><ListChecks size={23}/><div><strong>{planDays === 3 ? `Catch-up · Day ${currentDay}` : 'Catch-up · 1-day plan'}</strong><p>Topic {catchupIndex + 1} of {dayTopics.length} · {dayTopics.filter(item => completedTopics[`${course.id}:${item.id}`]).length} reviewed</p></div><Link to={courseUrl} className="text-link">Plan <ArrowRight size={16}/></Link></div>}
    {query && <div className="panel library-search-context"><Search size={18}/><span>Searching for <strong>{query}</strong></span><Link className="text-link" to={`/app/library?q=${encodeURIComponent(query)}`}>Back to results</Link></div>}
    {loading && <ContentSkeleton kind="reader" label="Loading topic notes" />}
    {error && <div className="form-alert" role="alert">{error} <button className="text-link" onClick={refresh}>Reload</button></div>}
    {saveError && <p className="form-alert" role="alert">{saveError}</p>}
    {progressError && <p className="form-alert" role="alert">{progressError}</p>}
    {active && <article className="panel reading-note unified-reader" aria-label="Topic study reader">
      <nav className="reading-layer-tabs" aria-label="Reading layers">{reading.layers.map(item => <button type="button" key={item.id} aria-pressed={item.id === layer} onClick={() => changeLayer(item.id)}>{LAYER_LABELS[item.id]}{item.minutes > 0 && <small>~{item.minutes} min</small>}</button>)}</nav>
      <header className="reading-note-header"><div><span className="eyebrow">{inCatchup ? 'EXAM CATCH-UP' : 'STUDY LAYER'}{active.minutes > 0 && ` · ~${active.minutes} min`}</span><h2>{LAYER_LABELS[active.id]}</h2><p>{active.id === 'quick' ? 'Recall the key points before moving to practice or core ideas.' : active.id === 'core' ? 'Read the published core concepts at your own pace.' : 'Additional published detail for this topic.'}</p></div><div className="reading-layer-saves">{active.parts.map(part => <SaveMaterialButton key={part.material.id} material={part.material as Material} saved={saved} onToggle={toggleSaved}/>)}</div></header>
      <div className="reading-note-body">{active.parts.map(part => <section key={part.material.id} id={`material-${part.material.id}`} className="reading-part">
        {active.parts.length > 1 && part.blocks.length > 0 && !/^(?:study notes|core ideas|core concepts|quick revision|revision|recap|summary|deeper reading|deep dive)$/i.test(part.material.title.split(/\s+[\u2013\u2014-]\s+/).pop() ?? "") && <h3>{part.material.title.split(/\s+[\u2013\u2014-]\s+/).pop()}</h3>}
        {part.blocks.map((block, index) => <ReadingBlock block={block} query={query} key={index}/>)}
      </section>)}</div>
      <TopicFigures key={`${course.id}/${topic.id}`} courseId={course.id} topicId={topic.id} embedded />
      {reading.sources.length > 0 && <section className="reading-sources-list" aria-labelledby="topic-sources"><h3 id="topic-sources"><FileText size={17}/> Sources and scope</h3>{reading.sources.map((source,index) => <p key={index}><HighlightedText text={source} query={query}/></p>)}</section>}
      {!reading.layers.some(item => item.id === 'deep') && <p className="reading-layer-note">No separate deeper reading has been published for this topic.</p>}
      <footer className="reading-layer-actions"><button className={'reading-complete-button' + (complete ? ' is-reviewed' : '')} type="button" aria-pressed={complete} onClick={toggleReviewed}><CheckCircle size={19}/>{complete ? 'Reviewed · Undo' : 'Mark topic reviewed'}</button>{layer === 'quick' && reading.layers.some(item => item.id === 'core') && <button className="text-link" type="button" onClick={() => changeLayer('core')}>Read core ideas <ArrowRight size={16}/></button>}</footer>
    </article>}
    {!loading && !error && !active && <><section className="panel empty-library"><BookOpen size={28} /><h2>No study notes published yet</h2><p>Any available diagrams or documents will appear below.</p></section><TopicFigures key={`${course.id}/${topic.id}`} courseId={course.id} topicId={topic.id}/></>}
    {!!documents.length && <section><div className="section-heading"><div><h2>Topic documents</h2><p>Additional published reading.</p></div></div><MaterialCards materials={documents} saved={saved} onToggle={toggleSaved} query={query}/></section>}
    <section className="panel reading-practice"><div><h2>Ready to test your understanding?</h2><p>{canPractice ? 'Practise questions for this topic and review your answers.' : 'Practice questions for this topic are awaiting publication.'}</p></div><div className="reading-practice-actions">{canPractice && <><Link className="reading-practice-button" to={`/app/exam/${course.id}?topics=${encodeURIComponent(topic.id)}&count=${Math.min(3,topic.qCount)}&mode=practice`}><CheckCircle size={18}/> {Math.min(3,topic.qCount)}-question self-check</Link><Link className="text-link" to={`/app/practice/${course.id}?topic=${encodeURIComponent(topic.id)}`}>Practice this topic <ArrowRight size={16}/></Link></>}{reading.layers.some(item => item.id === "quick") && <Link className="text-link" to={`/app/games/revision?course=${encodeURIComponent(course.id)}&topic=${encodeURIComponent(topic.id)}`}>Revision flashcards <ArrowRight size={16}/></Link>}</div></section>
    {inCatchup && !next && <section className="panel reading-practice"><div><h2>{planDays === 3 ? `End of day ${currentDay}` : 'End of the quick-revision sequence'}</h2><p>Check any unfinished topics in your plan, or practise the full course.</p></div>{canPracticeCourse && <Link className="reading-practice-button" to={`/app/practice/${course.id}`}>Practice the course <ArrowRight size={18}/></Link>}<Link className="text-link" to={courseUrl}>Review plan</Link></section>}
    <nav className="reading-pager" aria-label="Adjacent topics">{previous ? <Link className="panel reading-pager-link" to={adjacent(previous.id)}><ArrowLeft size={18} /><span><small>Previous topic</small>{previous.name}</span></Link> : <Link className="panel reading-pager-link" to={courseUrl}><ArrowLeft size={18} /><span><small>Course index</small>{inCatchup ? 'Catch-up plan' : 'All topics'}</span></Link>}{next ? <Link className="panel reading-pager-link next" to={adjacent(next.id)}><span><small>Next topic</small>{next.name}</span><ArrowRight size={18} /></Link> : <Link className="panel reading-pager-link next" to={courseUrl}><span><small>Course index</small>{inCatchup ? 'Catch-up plan' : 'All topics'}</span><ArrowRight size={18} /></Link>}</nav>
  </div>
}

function TopicFigures({ courseId, topicId, embedded = false }: { courseId: string; topicId: string; embedded?: boolean }) {
  const [figures, setFigures] = useState<StudyFigure[]>([])
  const [selected, setSelected] = useState<StudyFigure | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [showAll, setShowAll] = useState(false)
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
  if (!loading && !error && !figures.length) return null
  const visible = showAll ? figures : figures.slice(0,2)
  return <section className={(embedded ? '' : 'panel ') + 'reading-figures inline-reading-figures'} aria-labelledby="topic-figures-heading"><div className="section-heading"><div><h2 id="topic-figures-heading">Diagrams and lecture figures</h2><p>Published figures for this topic. Open any image to view it full size.</p></div><Image size={22} className="muted" aria-hidden="true" /></div>
    {loading && !figures.length && <ContentSkeleton kind="diagram" label="Loading diagrams" />}
    {error && <div className="form-alert" role="alert">{error} <button className="text-link" type="button" disabled={loading} onClick={() => figures.length ? void loadMore() : setRetry(value => value + 1)}>Retry</button></div>}
    {!!visible.length && <div className="figure-grid">{visible.map(figure => <figure key={figure.id}><button aria-label={`Enlarge ${figureCaption(figure.caption)}`} onClick={() => setSelected(figure)}><img loading="lazy" src={figure.src} alt={figureCaption(figure.caption)} /><span><Maximize2 size={16} /></span></button><figcaption>{figureCaption(figure.caption)}</figcaption></figure>)}</div>}
    {!showAll && figures.length > 2 && <button className="text-link mt-4" type="button" onClick={() => setShowAll(true)}>Show {figures.length - 2} more diagrams <ArrowRight size={15}/></button>}
    {hasMore && showAll && <button className="text-link mt-4" type="button" disabled={loading} onClick={() => void loadMore()}>{loading ? 'Loading diagrams…' : 'Load more diagrams'}</button>}
    <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? figureCaption(selected.caption) : 'Lecture figure'} className="max-w-4xl">{selected && <img className="course-figure-enlarged" src={selected.src} alt={figureCaption(selected.caption)} />}</Modal>
  </section>
}
