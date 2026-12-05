import type { Course } from '@/types/course'
import type { Question } from '@/types/question'

export type QuestionMode = 'exam' | 'practice' | 'game'

export function questionsForMode(course: Course, bank: Question[], mode: QuestionMode): Question[] {
  if (course.examFormat !== 'true-false') return bank
  const format = mode === 'exam' ? 'true-false' : 'multiple-choice'
  return bank.filter(question => question.format === format)
}

export function gameQuestionCount(course: Course): number {
  return course.gameQuestionCount ?? course.qCount
}
