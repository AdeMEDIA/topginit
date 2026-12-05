import type { Course } from '@/types/course'
import type { User } from '@/types/user'
import type { AcademicSettings } from '@/types/academic'
export type CourseAccess = 'available' | 'semester-locked' | 'questions-pending' | 'not-enrolled'
// Roles come from the server's admin allowlist. Local preview never grants administration.
export function canAccessAdministration(user: User | null, backendConfigured: boolean) {
  return backendConfigured && user?.role === 'admin'
}
export function activeSemester(settings: AcademicSettings, level?: User['level']) {
  return (level && settings.levelSemesters[level]) || settings.semester
}
export function isEnrolled(course: Course, user: User | null) {
  return Boolean(user && user.onboardingComplete && course.level === user.level &&
    (course.faculty === 'all' || course.faculty === user.faculty) &&
    (course.department === 'all' || course.department === user.department))
}
export function courseAccess(course: Course, user: User | null, settings: AcademicSettings): CourseAccess {
  if (!isEnrolled(course, user)) return 'not-enrolled'
  if (course.semester === '2nd' && activeSemester(settings, user?.level) !== '2nd') return 'semester-locked'
  if (course.examFormat === 'true-false' && settings.publishedCourseIds && !settings.publishedCourseIds.includes(course.id)) return 'questions-pending'
  if (course.locked || !course.qCount) return 'questions-pending'
  return 'available'
}
export const ACCESS_LABELS: Record<CourseAccess, string> = {
  available: 'Available', 'semester-locked': 'Second semester locked',
  'questions-pending': 'Awaiting questions', 'not-enrolled': 'Outside your programme',
}
export const ACCESS_MESSAGES: Record<CourseAccess, string> = {
  available: '',
  'semester-locked': 'Second-semester courses open when the administrator activates second semester.',
  'questions-pending': 'Questions have not been published for this course yet.',
  'not-enrolled': 'This course is not included in your registered level and department.',
}
