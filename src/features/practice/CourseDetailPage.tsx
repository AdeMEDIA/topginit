import { useState, useEffect } from 'react'
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BookOpen, Timer, CheckSquare, Square } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useAuthStore } from '@/stores/authStore'
import { useAcademicStore } from '@/stores/academicStore'
import { courseAccess } from '@/services/access'
import { CourseAccessNotice } from '@/components/ui/CourseAccessNotice'
import { getCourseById } from '@/data/courses'

export function CourseDetailPage() {
  const { courseId } = useParams<{ courseId: string }>()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const initialTopic = params.get('topic')
  const { user } = useAuthStore()
  const { settings } = useAcademicStore()
  const course = getCourseById(courseId ?? '')
  const [selectedTopics, setSelectedTopics] = useState<string[]>([])
  const [questionCount, setQuestionCount] = useState(20)
  const [timeLimit, setTimeLimit] = useState(20)
  const [mode, setMode] = useState<'exam' | 'practice'>('practice')
  useEffect(() => {
    const availableTopics = course?.topics.map(t => t.id) ?? []
    setSelectedTopics(initialTopic && availableTopics.includes(initialTopic) ? [initialTopic] : availableTopics)
  }, [course, initialTopic])
  if (course && courseAccess(course, user, settings) !== 'available') return <CourseAccessNotice status={courseAccess(course, user, settings)} />
  if (!course) return <div className="panel empty-library"><BookOpen size={30} /><h2>This course isn’t ready yet</h2><p>Explore a course with an available question bank.</p><Link className="text-link" to="/app/practice">Back to practice</Link></div>
  const maxQ = selectedTopics.reduce((sum, id) => sum + (course.topics.find(t => t.id === id)?.qCount ?? 0), 0)
  const count = Math.min(questionCount, maxQ)
  const toggle = (id: string) => setSelectedTopics(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id])
  const start = () => {
    if (!count) return
    navigate('/app/exam/' + course.id + '?' + new URLSearchParams({ topics: selectedTopics.join(','), count: String(count), time: String(timeLimit), mode }))
  }
  return <div className="page-enter"><Link to="/app/practice" className="text-link mb-7"><ArrowLeft size={15} /> Back to practice</Link>
    <div className="page-heading"><div><span className="eyebrow">{course.code} · {course.level} LEVEL · {course.semester.toUpperCase()} SEMESTER</span><h1>{course.name}</h1><p>Select topics, question count, and practice mode.</p></div></div>
    <div className="setup-grid"><section className="panel overflow-hidden"><div className="p-6"><div className="setup-section-title"><span>01</span> Topics</div><div className="flex justify-between items-center"><p className="text-xs muted">{selectedTopics.length} of {course.topics.length} topics selected</p><button className="text-link" onClick={() => setSelectedTopics(selectedTopics.length === course.topics.length ? [] : course.topics.map(t => t.id))}>{selectedTopics.length === course.topics.length ? 'Deselect all' : 'Select all'}</button></div></div>{course.topics.map(topic => <button key={topic.id} className="topic-row" onClick={() => toggle(topic.id)} aria-pressed={selectedTopics.includes(topic.id)}>{selectedTopics.includes(topic.id) ? <CheckSquare size={18} /> : <Square size={18} />}<span>{topic.name}</span><small>{topic.qCount} questions</small></button>)}</section>
    <section className="panel setup-settings"><div className="setup-section-title"><span>02</span> Test settings</div>
      <fieldset className="setup-field"><legend>Mode</legend><div className="mode-choices"><button aria-pressed={mode === 'practice'} className={mode === 'practice' ? 'selected' : ''} onClick={() => setMode('practice')}><BookOpen size={19} /><strong>Practice mode</strong><small>Untimed.<br />Answers after each question.</small></button><button aria-pressed={mode === 'exam'} className={mode === 'exam' ? 'selected' : ''} onClick={() => setMode('exam')}><Timer size={19} /><strong>Timed exam</strong><small>Set a time limit.<br />Answers after submission.</small></button></div></fieldset>
      {course.examFormat === 'true-false' && <p className="setup-note">{mode === 'exam' ? 'True/False questions' : 'Multiple-choice questions'}</p>}
      <fieldset className="setup-field"><legend>Number of questions</legend><div className="number-choices">{[5, 10, 20, 30, 50].map(n => <button key={n} aria-pressed={questionCount === n} className={questionCount === n ? 'selected' : ''} onClick={() => setQuestionCount(n)}>{n}</button>)}</div><p className="setup-note">{maxQ ? count + ' questions from ' + maxQ + ' available in your selected topics.' : 'Select at least one topic to continue.'}</p></fieldset>
      {mode === 'exam' && <fieldset className="setup-field"><legend>Time limit</legend><div className="number-choices">{[10, 15, 20, 30, 45, 60].map(n => <button key={n} aria-pressed={timeLimit === n} className={timeLimit === n ? 'selected' : ''} onClick={() => setTimeLimit(n)}>{n}m</button>)}</div></fieldset>}
      <div className="setup-summary"><span>{count} questions</span><span>{mode === 'practice' ? 'No time limit' : timeLimit + ' minutes'}</span></div>
      <Button fullWidth size="lg" disabled={!count} onClick={start}>Start {mode === 'practice' ? 'practice' : 'exam'} <ArrowRight size={17} /></Button><p className="setup-note text-center">Your session is saved as you go in this tab.</p>
    </section></div>
  </div>
}
