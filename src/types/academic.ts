import type { User } from './user'
export type Semester = '1st' | '2nd'
export interface AcademicSettings {
  id: 'current'
  sessionName: string
  semester: Semester
  levelSemesters: Partial<Record<User['level'], Semester>>
  revision: number
  updatedAt: string | null
  publishedCourseIds?: string[]
}
export const DEFAULT_ACADEMIC: AcademicSettings = {
  id: 'current', sessionName: '', semester: '1st', levelSemesters: {}, revision: 0, updatedAt: null,
}
