import type { Course, Topic } from '@/types/course'

const anatomy = { level: '200', semester: '1st', faculty: 'science', department: 'mls', examFormat: 'true-false' } as const

const histologyTopics = [
  ['cell', 'Cell histology', 10],
  ['epithelium', 'Epithelial tissue and glands', 10],
  ['connective', 'Connective tissue', 10],
  ['bone', 'Bone histology', 10],
  ['muscle', 'Muscle tissue', 10],
  ['nervous', 'Nervous tissue', 10],
  ['respiratory', 'Respiratory histology', 8],
  ['digestive', 'Gastrointestinal histology', 8],
  ['liver', 'Liver histology', 8],
  ['renal', 'Renal histology', 8],
] as const

let histologyCount = 0
const topics: Topic[] = histologyTopics.map(([id, name, qCount]) => {
  const startIdx = histologyCount
  histologyCount += qCount
  return { id, name, startIdx, endIdx: histologyCount, qCount }
})

export const ANATOMY_COURSES: Course[] = [
  { ...anatomy, id: 'ana201', code: 'ANA 201', name: 'Anatomy of Upper and Lower Limb', unit: 2, qCount: 0, gameQuestionCount: 0, topics: [], locked: true },
  { ...anatomy, id: 'ana203', code: 'ANA 203', name: 'Basic Histology', unit: 1, qCount: histologyCount, gameQuestionCount: histologyCount, topics },
  { ...anatomy, id: 'ana209', code: 'ANA 209', name: 'General and Systemic Embryology', unit: 2, qCount: 0, gameQuestionCount: 0, topics: [], locked: true },
]
