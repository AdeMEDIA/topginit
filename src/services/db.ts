import { userStorageKey, notifyProgressChanged } from './storage'
import type { ExamResult } from '@/types/exam'
import { STORAGE_KEYS } from '@/lib/constants'

export function saveResult(result: ExamResult): void {
  const results = getResults()
  if (results.some(r => r.id === result.id)) return
  results.push(result)
  localStorage.setItem(userStorageKey(STORAGE_KEYS.RESULTS), JSON.stringify(results))
  notifyProgressChanged()
}

export function getResults(): ExamResult[] {
  try {
    return JSON.parse(localStorage.getItem(userStorageKey(STORAGE_KEYS.RESULTS)) || '[]')
  } catch {
    return []
  }
}

export function getResultsByCourse(courseId: string): ExamResult[] {
  return getResults().filter(r => r.courseId === courseId)
}

interface ProgressEntry {
  completed: number
  correct: number
  total: number
  lastAttempt: string
}

type CourseProgress = Record<string, ProgressEntry>
type AllProgress = Record<string, CourseProgress>

export function getProgress(): AllProgress {
  try {
    return JSON.parse(localStorage.getItem(userStorageKey(STORAGE_KEYS.PROGRESS)) || '{}')
  } catch {
    return {}
  }
}

export function updateProgress(courseId: string, topicId: string, correct: number, total: number): void {
  const all = getProgress()
  if (!all[courseId]) all[courseId] = {}
  const prev = all[courseId][topicId] || { completed: 0, correct: 0, total: 0, lastAttempt: '' }
  all[courseId][topicId] = {
    completed: prev.completed + 1,
    correct: prev.correct + correct,
    total: prev.total + total,
    lastAttempt: new Date().toISOString(),
  }
  localStorage.setItem(userStorageKey(STORAGE_KEYS.PROGRESS), JSON.stringify(all))
  notifyProgressChanged()
}
