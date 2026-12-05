import { useState, useEffect, useCallback, useRef } from 'react'
import type { Question } from '@/types/question'
import type { ExamConfig, ExamResult } from '@/types/exam'
import { shuffle, generateId } from '@/lib/utils'
import { userStorageKey } from '@/services/storage'

export type ExamStatus = 'idle' | 'running' | 'paused' | 'finished'
interface ExamState { questions: Question[]; currentIndex: number; answers: Record<number, string>; flagged: Set<number>; timeLeft: number; elapsed: number; status: ExamStatus; result: ExamResult | null }
interface Draft { signature: string; questions: Question[]; currentIndex: number; answers: Record<number, string>; flagged: number[]; startedAt: number; deadline: number }
export function useExam(config: ExamConfig, allQuestions: Question[]) {
  const signature = JSON.stringify(config)
  const draftKey = userStorageKey('topg_exam_draft')
  const timing = useRef({ startedAt: Date.now(), deadline: Date.now() + config.timeLimit * 60000 })
  const [state, setState] = useState<ExamState>(() => {
    try {
      const draft: Draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null')
      if (draft?.signature === signature && Array.isArray(draft.questions) && draft.questions.length && draft.questions.every(q => allQuestions.some(a => a.question === q.question)) && Number.isFinite(draft.startedAt) && Number.isFinite(draft.deadline)) {
        timing.current = { startedAt: draft.startedAt, deadline: draft.deadline }
        return { questions: draft.questions, currentIndex: Math.max(0, Math.min(draft.currentIndex || 0, draft.questions.length - 1)), answers: draft.answers ?? {}, flagged: new Set(draft.flagged ?? []), timeLeft: Math.max(0, Math.ceil((draft.deadline - Date.now()) / 1000)), elapsed: Math.floor((Date.now() - draft.startedAt) / 1000), status: 'running', result: null }
      }
    } catch { /* A malformed draft should not block a new session. */ }
    return { questions: shuffle([...allQuestions]).slice(0, Math.min(config.questionCount, allQuestions.length)), currentIndex: 0, answers: {}, flagged: new Set<number>(), timeLeft: config.timeLimit * 60, elapsed: 0, status: 'running', result: null }
  })
  useEffect(() => {
    try {
      if (state.status === 'finished') sessionStorage.removeItem(draftKey)
      else sessionStorage.setItem(draftKey, JSON.stringify({ signature, questions: state.questions, currentIndex: state.currentIndex, answers: state.answers, flagged: [...state.flagged], ...timing.current }))
    } catch { /* The exam remains usable when session storage is unavailable. */ }
  }, [signature, draftKey, state.questions, state.currentIndex, state.answers, state.flagged, state.status])
  const finish = useCallback(() => {
    const id = generateId()
    const now = Date.now()
    setState(s => {
      if (s.status === 'finished') return s
      const correct = s.questions.filter((q, i) => s.answers[i] === q.answer).length
      const elapsed = Math.max(0, Math.floor((now - timing.current.startedAt) / 1000))
      const result: ExamResult = { id, courseId: config.courseId, courseCode: config.courseCode, courseName: config.courseName, topicIds: config.topicIds, score: s.questions.length ? Math.round(correct / s.questions.length * 100) : 0, correct, total: s.questions.length, timeTaken: config.mode === 'exam' ? Math.min(config.timeLimit * 60, elapsed) : elapsed, mode: config.mode, answers: { ...s.answers }, questions: s.questions, createdAt: new Date(now).toISOString() }
      return { ...s, status: 'finished', result }
    })
  }, [config])
  useEffect(() => {
    if (state.status !== 'running') return
    const tick = () => {
      const now = Date.now()
      setState(s => ({ ...s, timeLeft: Math.max(0, Math.ceil((timing.current.deadline - now) / 1000)), elapsed: Math.max(0, Math.floor((now - timing.current.startedAt) / 1000)) }))
    }
    tick()
    const timer = window.setInterval(tick, 500)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [state.status])
  useEffect(() => { if (config.mode === 'exam' && state.timeLeft === 0 && state.status === 'running') finish() }, [config.mode, state.timeLeft, state.status, finish])
  const answer = useCallback((letter: string) => setState(s => {
    const q = s.questions[s.currentIndex]
    if (s.status !== 'running' || !q || (config.mode === 'practice' && s.answers[s.currentIndex]) || !q.options.some((_, i) => String.fromCharCode(65 + i) === letter)) return s
    return { ...s, answers: { ...s.answers, [s.currentIndex]: letter } }
  }), [config.mode])
  const goTo = useCallback((index: number) => setState(s => ({ ...s, currentIndex: Math.max(0, Math.min(index, s.questions.length - 1)) })), [])
  const next = useCallback(() => setState(s => ({ ...s, currentIndex: Math.min(s.currentIndex + 1, s.questions.length - 1) })), [])
  const prev = useCallback(() => setState(s => ({ ...s, currentIndex: Math.max(0, s.currentIndex - 1) })), [])
  const toggleFlag = useCallback((index: number) => setState(s => { const flagged = new Set(s.flagged); if (flagged.has(index)) flagged.delete(index); else flagged.add(index); return { ...s, flagged } }), [])
  return { ...state, currentQuestion: state.questions[state.currentIndex] ?? null, progress: state.questions.length ? Object.keys(state.answers).length / state.questions.length * 100 : 0, answer, toggleFlag, goTo, next, prev, finish }
}
