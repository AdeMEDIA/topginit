import type { Course } from '@/types/course'
import type { Question } from '@/types/question'
import { questionsForMode } from '@/lib/questionFormats'

export function withLocalQuestionCounts(catalog: Course[]): Course[] {
  const banks = import.meta.glob<Record<string, Question[]>>('./questions/*.ts', { eager: true })

  return catalog.map(course => {
    const bank = banks[`./questions/${course.id}.ts`]
    const questions = bank?.[course.id] ?? bank?.default ?? []
    const count = questionsForMode(course, questions, 'exam').length
    if (course.examFormat === 'true-false') {
      return { ...course, qCount: count, locked: count === 0, gameQuestionCount: questionsForMode(course, questions, 'game').length }
    }
    if (count === course.qCount) return course

    return {
      ...course,
      qCount: count,
      locked: count === 0,
      topics: count ? [{ id: 'general', name: 'General Practice', startIdx: 0, endIdx: count, qCount: count }] : [],
    }
  })
}
