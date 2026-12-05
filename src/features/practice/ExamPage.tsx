import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { Flag, ChevronLeft, ChevronRight, Clock, CheckCircle2, XCircle, ShieldCheck, ArrowLeft, BookOpen } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Brand } from '@/components/ui/Brand'
import { getCourseById } from '@/data/courses'
import { loadQuestions, getQuestionSlice } from '@/services/questions'
import { saveResult, getResults } from '@/services/db'
import { getGameResults } from '@/services/games'
import { recordActivity } from '@/services/streak'
import { ACHIEVEMENTS, checkAchievements } from '@/data/achievements'
import { useAuthStore } from '@/stores/authStore'
import { useAcademicStore } from '@/stores/academicStore'
import { courseAccess, ACCESS_MESSAGES } from '@/services/access'
import { useExam } from '@/hooks/useExam'
import { formatTime } from '@/lib/utils'
import type { Question } from '@/types/question'
import type { ExamConfig, ExamResult } from '@/types/exam'

function bounded(value: string | null, fallback: number, min: number, max: number) {
  const n = Number(value)
  return value === null || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(min, Math.floor(n)))
}
export function ExamPage() {
  const { courseId } = useParams<{ courseId: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user, updateUser } = useAuthStore()
  const { settings } = useAcademicStore()
  const [session, setSession] = useState<{ questions: Question[]; config: ExamConfig } | null>(null)
  const [error, setError] = useState('')
  const query = searchParams.toString()
  useEffect(() => {
    let active = true
    setSession(null); setError('')
    const course = getCourseById(courseId ?? '')
    if (!course) { setError('Course not found.'); return }
    const access = courseAccess(course, user, settings)
    if (access !== 'available') { setError(ACCESS_MESSAGES[access]); return }
    const params = new URLSearchParams(query)
    const topicIds = [...new Set(params.get('topics')?.split(',').filter(Boolean) ?? [])]
    if (topicIds.some(id => !course.topics.some(t => t.id === id))) { setError('One or more selected topics are unavailable. Please choose your topics again.'); return }
    const mode = params.get('mode') === 'practice' ? 'practice' : 'exam'
    loadQuestions(course.id, mode).then(all => {
      if (!active) return
      const pool = topicIds.length ? topicIds.flatMap(id => {
        if (course.examFormat === 'true-false') return all.filter(q => q.topicId === id)
        const topic = course.topics.find(t => t.id === id)!
        return getQuestionSlice(all, topic.startIdx, topic.endIdx)
      }) : all
      if (!pool.length) { setError('No questions are available for this selection. Please choose another topic.'); return }
      setSession({ questions: pool, config: { courseId: course.id, courseCode: course.code, courseName: course.name, topicIds, questionCount: bounded(params.get('count'), 20, 1, pool.length), timeLimit: bounded(params.get('time'), 20, 1, 180), mode } })
    }).catch(() => { if (active) setError('We couldn’t load this question bank. Check your connection and try again.') })
    return () => { active = false }
  }, [courseId, query, settings, user?.id, user?.level, user?.faculty, user?.department])
  const onFinish = useCallback((result: ExamResult) => {
    const current = useAuthStore.getState().user
    const alreadySaved = getResults().some(r => r.id === result.id)
    saveResult(result)
    let newNames: string[] = []
    if (!alreadySaved) {
      const streak = recordActivity()
      const xp = (current?.xp ?? 0) + result.correct * 10 + 50
      const earned = checkAchievements({ results: getResults(), gameResults: getGameResults(), streak: streak.current, xp }, current?.achievements ?? [])
      updateUser({ xp, coins: (current?.coins ?? 0) + 5, streak: streak.current, lastActive: result.createdAt, achievements: [...(current?.achievements ?? []), ...earned] })
      newNames = earned.map(id => ACHIEVEMENTS.find(a => a.id === id)?.name).filter(Boolean) as string[]
    }
    navigate('/app/result/' + result.id, { replace: true, state: { result, questions: result.questions, newAchievements: newNames } })
  }, [navigate, updateUser])
  const requestedCourse = getCourseById(courseId ?? '')
  const blocked = requestedCourse && courseAccess(requestedCourse, user, settings) !== 'available'
  if (error || blocked) return <div className="min-h-screen flex items-center justify-center p-6"><div className="panel empty-library max-w-md"><BookOpen size={30} /><h1>Practice unavailable</h1><p role="alert">{error || (requestedCourse && ACCESS_MESSAGES[courseAccess(requestedCourse, user, settings)])}</p><Link to="/app/practice" className="text-link"><ArrowLeft size={16} /> Back to practice</Link></div></div>
  if (!session) return <div className="min-h-screen flex items-center justify-center gap-3 text-sm muted" role="status"><span className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />Preparing your questions...</div>
  return <ExamRunner key={courseId + query} {...session} onFinish={onFinish} />
}

function ExamRunner({ questions, config, onFinish }: { questions: Question[]; config: ExamConfig; onFinish: (result: ExamResult) => void }) {
  const exam = useExam(config, questions)
  const [showSubmit, setShowSubmit] = useState(false)
  const [saveError, setSaveError] = useState('')
  const finishedRef = useRef(false)
  const isPractice = config.mode === 'practice'
  const currentQ = exam.currentQuestion
  const currentAnswer = exam.answers[exam.currentIndex]
  const answered = Object.keys(exam.answers).length
  const unanswered = exam.questions.length - answered
  const submitResult = useCallback(() => {
    if (!exam.result) return
    try { setSaveError(''); onFinish(exam.result) } catch { setSaveError('Your session is complete, but this browser could not save it. Free some browser storage, then retry. Keep this tab open to preserve your answers.') }
  }, [exam.result, onFinish])
  useEffect(() => {
    if (exam.status === 'finished' && exam.result && !finishedRef.current) { finishedRef.current = true; submitResult() }
  }, [exam.status, exam.result, submitResult])
  useEffect(() => {
    if (exam.status !== 'running') return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [exam.status])
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (showSubmit || exam.status !== 'running' || event.altKey || event.ctrlKey || event.metaKey || (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,button,a,[role="dialog"]'))) return
      if (/^[a-d]$/i.test(event.key)) { event.preventDefault(); exam.answer(event.key.toUpperCase()) }
      else if (event.key === 'ArrowRight') { event.preventDefault(); exam.next() }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); exam.prev() }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [exam.answer, exam.next, exam.prev, exam.status, showSubmit])
  if (!currentQ) return null
  return <div className="exam-room">
    <header className="exam-header"><Brand /><div className="exam-header-info"><strong>{config.courseCode} <span className="muted font-normal"> / {isPractice ? 'Practice session' : 'Timed exam'}</span></strong><p>{config.courseName}</p></div><div className={'exam-timer ' + (!isPractice && exam.timeLeft < 120 ? 'low' : '')} role="timer" aria-label={isPractice ? 'Time spent' : 'Time remaining'}><Clock size={17} />{formatTime(isPractice ? exam.elapsed : exam.timeLeft)}</div></header>
    <div className="exam-layout"><div><section className="panel exam-question-panel">
      <div className="question-meta"><span>QUESTION <strong className="text-primary-500">{String(exam.currentIndex + 1).padStart(2, '0')}</strong> OF {String(exam.questions.length).padStart(2, '0')}</span><button onClick={() => exam.toggleFlag(exam.currentIndex)} aria-pressed={exam.flagged.has(exam.currentIndex)} className={exam.flagged.has(exam.currentIndex) ? 'flagged' : ''}><Flag size={14} />{exam.flagged.has(exam.currentIndex) ? 'Flagged for review' : 'Flag for review'}</button></div>
      <h1>{currentQ.question}</h1>
      <div className="exam-options" role="group" aria-label="Answer choices">{currentQ.options.map((option, i) => {
        const letter = String.fromCharCode(65 + i)
        const selected = currentAnswer === letter
        const correct = isPractice && !!currentAnswer && letter === currentQ.answer
        const wrong = isPractice && selected && letter !== currentQ.answer
        return <button key={exam.currentIndex + letter} aria-pressed={selected} className={'exam-option ' + (correct ? 'correct' : wrong ? 'wrong' : selected ? 'selected' : '')} onClick={() => exam.answer(letter)} disabled={exam.status !== 'running' || (isPractice && !!currentAnswer)}><span>{letter}</span><span>{option}</span>{correct && <CheckCircle2 size={18} aria-label="Correct answer" />}{wrong && <XCircle size={18} aria-label="Incorrect answer" />}</button>
      })}</div>
      {isPractice && currentAnswer && <div className="exam-explanation" role="status"><strong>{currentAnswer === currentQ.answer ? 'Correct.' : 'Incorrect. The correct answer is ' + currentQ.answer + '.'}</strong>{currentQ.explanation || 'Review the highlighted answer before moving on.'}</div>}
      <div className="exam-actions"><Button variant="outline" disabled={exam.currentIndex === 0} onClick={exam.prev}><ChevronLeft size={15} />Previous</Button>{exam.currentIndex < exam.questions.length - 1 ? <Button onClick={exam.next}>Next question<ChevronRight size={15} /></Button> : <Button onClick={() => setShowSubmit(true)}>Finish session <CheckCircle2 size={15} /></Button>}</div>
    </section><p className="exam-keyboard-note">Use A–D to choose an answer · Arrow keys to move between questions</p></div>
    <aside><section className="panel exam-navigator"><h2>Your session</h2><p>{answered} of {exam.questions.length} answered</p><div className="exam-progress" role="progressbar" aria-label="Questions answered" aria-valuenow={answered} aria-valuemin={0} aria-valuemax={exam.questions.length}><span style={{ width: exam.progress + '%' }} /></div><div className="question-grid">{exam.questions.map((_, i) => <button key={i} aria-label={'Question ' + (i + 1) + (exam.answers[i] ? ', answered' : ', unanswered') + (exam.flagged.has(i) ? ', flagged' : '')} aria-current={i === exam.currentIndex ? 'step' : undefined} className={(exam.answers[i] ? 'answered ' : '') + (exam.flagged.has(i) ? 'flagged ' : '') + (i === exam.currentIndex ? 'current' : '')} onClick={() => exam.goTo(i)}>{i + 1}</button>)}</div><div className="grid-legend"><span><i className="done" />Answered</span><span><i className="flag" />Flagged</span><span><i />To do</span></div><Button variant="outline" fullWidth onClick={() => setShowSubmit(true)}>Finish session</Button></section><p className="exam-aside-note"><ShieldCheck size={16} />{isPractice ? 'Practice mode has no time limit. Answers appear after each question.' : 'Your timer keeps running if you leave this tab. Answers are submitted when time is up.'}</p></aside></div>
    <Modal open={showSubmit} onClose={() => setShowSubmit(false)} title="Submit answers?"><p className="text-sm muted leading-relaxed mb-4">You’ve answered {answered} of {exam.questions.length} questions.{unanswered > 0 ? ' Unanswered questions will be marked as skipped.' : ' Submit to view your results.'}</p>{exam.flagged.size > 0 && <p className="text-sm text-warning-600 mb-5">{exam.flagged.size} questions are still flagged for review.</p>}<div className="flex gap-3"><Button variant="outline" fullWidth onClick={() => setShowSubmit(false)}>Continue test</Button><Button fullWidth onClick={() => { setShowSubmit(false); exam.finish() }}>Submit answers</Button></div></Modal>
    <Modal open={!!saveError} onClose={() => {}} title="Your results need saving"><p role="alert" className="text-sm muted leading-relaxed mb-4">{saveError}</p><Button fullWidth onClick={submitResult}>Retry saving</Button></Modal>
  </div>
}
