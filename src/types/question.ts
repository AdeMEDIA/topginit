export interface Question {
  format?: 'true-false' | 'multiple-choice'
  topicId?: string
  question: string
  options: string[]
  answer: string
  explanation?: string
}

export type QuestionWithIndex = Question & { originalIndex: number }
