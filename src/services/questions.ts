import { getCourseById } from '@/data/courses'
import { supabase } from '@/lib/backend'
import { courseAccess, ACCESS_MESSAGES } from './access'
import { readAcademic } from './academic'
import { getStoredUser } from './auth'
import type { Question } from '@/types/question'
import { questionsForMode, type QuestionMode } from '@/lib/questionFormats'

export async function loadQuestions(courseId: string, mode: QuestionMode = 'exam'): Promise<Question[]> {
  const course = getCourseById(courseId)
  if (!course) throw new Error('Course not found.')
  const access = courseAccess(course, getStoredUser(), await readAcademic())
  if (access !== 'available') throw new Error(ACCESS_MESSAGES[access])
  if (supabase) {
    // The database checks enrolment and semester again. Never fall back to bundled data.
    const { data, error } = await supabase.from('question_banks').select('questions').eq('course_id', courseId).single()
    if (error || !data) throw new Error('This question bank is unavailable for your account.')
    return questionsForMode(course, data.questions as Question[], mode)
  }
  // Vite removes this branch, including all local question imports, in production.
  if (import.meta.env.DEV) {
    const moduleMap = import.meta.glob<Record<string, unknown>>('../data/questions/*.ts')
    const loader = moduleMap['../data/questions/' + courseId + '.ts']
    if (!loader) return []
    const mod = await loader()
    const questions = (mod[courseId] ?? mod.default ?? []) as Question[]
    return questionsForMode(course, questions, mode).map((q, index) => ({ ...q, topicId: q.topicId ?? course.topics.find(t => index >= t.startIdx && index < t.endIdx)?.id }))
  }
  throw new Error('Question storage is not configured.')
}
export function getQuestionSlice(questions: Question[], startIdx: number, endIdx: number): Question[] {
  return questions.slice(startIdx, endIdx)
}
