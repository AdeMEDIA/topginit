import type { Course } from '@/types/course'
import type { Material } from '@/types/material'
import type { User } from '@/types/user'
import type { AcademicSettings } from '@/types/academic'
import { activeSemester, isEnrolled } from '@/services/access'

export const LIBRARY_CATEGORIES = [
  { id: 'anatomy', label: 'Anatomy', prefixes: ['ANA'], description: 'Structure, histology and development', tone: 'sage' },
  { id: 'biochemistry', label: 'Biochemistry', prefixes: ['BCH'], description: 'Molecules and laboratory reactions', tone: 'lavender' },
  { id: 'physiology', label: 'Physiology', prefixes: ['PIO', 'PHYSL'], description: 'Body systems and their functions', tone: 'cream' },
  { id: 'microbiology', label: 'Microbiology', prefixes: ['MCB'], description: 'Microorganisms and their biology', tone: 'sage' },
  { id: 'medical-laboratory-science', label: 'Medical Laboratory Science', prefixes: ['MLS'], description: 'Laboratory principles and practice', tone: 'lilac' },
  { id: 'biostatistics', label: 'Biostatistics', prefixes: ['STA'], description: 'Data, analysis and interpretation', tone: 'lavender' },
  { id: 'general-studies', label: 'General Studies and Entrepreneurship', prefixes: ['GST', 'ENT'], description: 'General studies, logic and enterprise', tone: 'cream' },
  { id: 'biology', label: 'Biology', prefixes: ['BIO'], description: 'Living organisms and their systems', tone: 'sage' },
  { id: 'chemistry', label: 'Chemistry', prefixes: ['CHM'], description: 'Matter and chemical processes', tone: 'lavender' },
  { id: 'physics', label: 'Physics', prefixes: ['PHY'], description: 'Physical principles and applications', tone: 'cream' },
  { id: 'mathematics', label: 'Mathematics', prefixes: ['MTH', 'MAT'], description: 'Mathematical methods and reasoning', tone: 'lilac' },
  { id: 'computing', label: 'Computing', prefixes: ['COS', 'CSC'], description: 'Computing concepts and applications', tone: 'sage' },
  { id: 'other-subjects', label: 'Other subjects', prefixes: [], description: 'Additional registered subjects', tone: 'sage' },
] as const
export type LibraryCategory = typeof LIBRARY_CATEGORIES[number]
export function getLibraryCategory(course: Course): LibraryCategory {
  const prefix = (course.code.match(/^[a-z]+/i)?.[0] ?? '').toUpperCase()
  return LIBRARY_CATEGORIES.find(category => (category.prefixes as readonly string[]).includes(prefix)) ?? LIBRARY_CATEGORIES[LIBRARY_CATEGORIES.length - 1]
}
export function canAccessCourseLibrary(course: Course, user: User | null, settings: AcademicSettings) {
  return isEnrolled(course, user) && (course.semester === '1st' || activeSemester(settings, user?.level) === '2nd')
}
export function groupLibraryCourses(courses: readonly Course[]) {
  return LIBRARY_CATEGORIES.map(category => ({ category, courses: courses.filter(course => getLibraryCategory(course).id === category.id) }))
    .filter(group => group.courses.length > 0)
}
export function courseLibraryUrl(courseId: string) { return `/app/library/${encodeURIComponent(courseId)}` }
export function categoryLibraryUrl(categoryId: string) { return `/app/library/category/${encodeURIComponent(categoryId)}` }
export function topicLibraryUrl(courseId: string, topicId: string) { return `${courseLibraryUrl(courseId)}/${encodeURIComponent(topicId)}` }
export function materialReaderUrl(material: Material, course?: Course, query?: string) {
  if (!course || !material.topicId || !course.topics.some(topic => topic.id === material.topicId) || material.kind === 'document') return undefined
  return `${topicLibraryUrl(course.id, material.topicId)}${query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}#material-${encodeURIComponent(material.id)}`
}
export function matchesLibraryMaterial(material: Material, search: string, courses: readonly Course[]) {
  const course = courses.find(course => course.id === material.courseId)
  const topic = course?.topics.find(topic => topic.id === material.topicId)
  const text = [material.title, material.description, material.kind === "document" ? "" : material.body, course?.code, course?.name, topic?.name].join(' ').toLowerCase()
  return text.includes(search.trim().toLowerCase()) || text.replace(/\s/g, '').includes(search.trim().toLowerCase().replace(/\s/g, ''))
}
export function filterLibraryMaterials(materials: readonly Material[], filters: { kind: string; course: string; topic: string; query: string; saved: readonly string[] }, courses: readonly Course[]) {
  const { kind, course, topic, query, saved } = filters
  const defaultView = kind === 'all' && course === 'all' && topic === 'all' && !query.trim()
  return materials.filter(material => (!defaultView || !material.courseId) &&
      (kind === 'all' || (kind === 'saved' ? saved.includes(material.id) : material.kind === kind)) &&
      (course === 'all' || (course === 'general' ? !material.courseId : material.courseId === course)) &&
      (topic === 'all' || material.topicId === topic) && matchesLibraryMaterial(material, query, courses))
}

/** Match literal search text safely, without treating user input as regular expression syntax. */
export function textMatches(text: string, query: string): { text: string; match: boolean }[] {
  const term = query.trim()
  if (!term) return [{ text, match: false }]
  const needle = term.toLowerCase(), lower = text.toLowerCase()
  const parts: { text: string; match: boolean }[] = []
  let start = 0, index = lower.indexOf(needle)
  while (index !== -1) {
    if (index > start) parts.push({ text: text.slice(start, index), match: false })
    parts.push({ text: text.slice(index, index + term.length), match: true })
    start = index + term.length
    index = lower.indexOf(needle, start)
  }
  if (start < text.length || !parts.length) parts.push({ text: text.slice(start), match: false })
  return parts
}
export function matchingExcerpt(material: Material, query: string, limit = 180) {
  const text = (material.kind === 'document' ? material.description : material.body || material.description || '').replace(/\s+/g, ' ').trim()
  const needle = query.trim().toLowerCase()
  const index = needle ? text.toLowerCase().indexOf(needle) : -1
  if (index < 0) return undefined
  const start = Math.max(0, index - 55), end = Math.min(text.length, Math.max(index + needle.length + 85, start + limit))
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')
}
