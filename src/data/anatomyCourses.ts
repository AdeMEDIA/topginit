import type { Course, Topic } from '@/types/course'

const anatomy = { level: '200', semester: '1st', faculty: 'science', department: 'mls', examFormat: 'true-false' } as const

const histologyTopics = [
  ['cell', 'Cell histology'],
  ['epithelium', 'Epithelial tissue and glands'],
  ['connective', 'Connective tissue'],
  ['bone', 'Bone histology'],
  ['muscle', 'Muscle tissue'],
  ['nervous', 'Nervous tissue'],
] as const

const questionsPerTopic = 5
const topics: Topic[] = histologyTopics.map(([id, name], index) => ({
  id, name, startIdx: index * questionsPerTopic, endIdx: (index + 1) * questionsPerTopic, qCount: questionsPerTopic,
}))
const histologyCount = topics.length * questionsPerTopic

export const ANATOMY_COURSES: Course[] = [
  { ...anatomy, id: 'ana201', code: 'ANA 201', name: 'Anatomy of Upper and Lower Limb', unit: 2, qCount: 0, gameQuestionCount: 0, topics: [], locked: true },
  { ...anatomy, id: 'ana203', code: 'ANA 203', name: 'Basic Histology', unit: 1, qCount: histologyCount, gameQuestionCount: histologyCount, topics },
  { ...anatomy, id: 'ana209', code: 'ANA 209', name: 'General and Systemic Embryology', unit: 2, qCount: 0, gameQuestionCount: 0, topics: [], locked: true },
]
